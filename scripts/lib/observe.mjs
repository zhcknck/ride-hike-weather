// 測站觀測 JSON -> 頁面 NOW 的格式
import {parseTime, taipei} from "./util.mjs";
const BFT = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
const bft = v => BFT.filter(x => v >= x).length;
// 雨量特殊碼：T 雨跡、-98 連續 6 小時沒雨 → 0；X 故障、-99 缺值 → 查不到
export const mm = v => { const s = String(v ?? "").trim(); if (s === "T" || Number(s) === -98) return 0; const n = Number(s); return s === "" || Number.isNaN(n) || n < 0 ? null : n; };
const ms = v => { const n = Number(v); return v == null || v === "" || Number.isNaN(n) || n < 0 ? null : n; };
export const stations = (...recs) => new Map(recs.flatMap(r => r.Station || []).map(s => [s.StationId, s]));
export const obsTime = s => parseTime(s.ObsTime && s.ObsTime.DateTime);
const fresh = (s, now, h = 2) => s && Math.abs(now - obsTime(s)) <= h * 3600e3;

export function rain(map, table, now){
  const st = {}; let obs = 0;
  for (const [name, id] of Object.entries(table)) { const s = map.get(id + "0") || map.get(id);
    // 雨量每 10 分鐘一筆，落後超過 1 小時的站當成沒資料，免得把早就停的雨寫成正在下
    if (!fresh(s, now, 1)) continue;
    const E = s.RainfallElement, v = k => mm(E[k] && E[k].Precipitation);
    st[name] = {id, m10: v("Past10Min"), h1: v("Past1hr"), h3: v("Past3hr")}; obs = Math.max(obs, obsTime(s)); }
  return {st, obs};
}
// 氣象署偶爾整批空白（2026-12-24 08:43，半小時後就正常）：等一下再抓，不要空一個小時。一兩站維修很常見，不等
export async function rainRetry(load, table, {tries = 3, wait = 60e3, clock = Date.now} = {}){
  // now.yml 只有 10 分鐘，來源很慢時超過 3 分鐘就不再等
  const names = Object.keys(table), t0 = clock(), last = i => i >= tries || clock() - t0 > 180e3; let why;
  for (let i = 1; ; i++) {
    try { const map = stations(await load()), r = rain(map, table, clock()), miss = names.filter(k => !r.st[k]), blank = names.filter(k => !r.st[k] || r.st[k].h1 == null).length;
      if (blank * 2 <= names.length || last(i)) return {...r, miss, blank};
      const at = Math.max(0, ...[...map.values()].map(s => obsTime(s) || 0)); why = `${blank} 站沒有雨量（收到 ${map.size} 站，最新一筆 ${at ? taipei(at).hm : "沒有時間"}）`;
    } catch (e) { if (last(i)) throw e; why = e.message; }
    console.log(`雨量站：${why}，等一下再抓`); await new Promise(k => setTimeout(k, wait)); }
}
// [風力級, 陣風級]；陣風查不到寫 null
export function wind(map, table, now){
  const out = {}; let at = 0;
  for (const [name, id] of Object.entries(table)) { const s = map.get(id); if (!fresh(s, now)) continue;
    const w = ms(s.WeatherElement.WindSpeed), g = ms(s.WeatherElement.GustInfo && s.WeatherElement.GustInfo.PeakGustSpeed);
    if (w == null) continue; out[name] = [bft(w), g == null ? null : bft(g)]; at = Math.max(at, obsTime(s)); }
  return {out, at};
}
// 缺風的測站各是什麼原因：分得出「站號寫錯」和「測站自己斷線」
export const windGaps = (map, table, out, now) => Object.entries(table).filter(([name]) => !out[name])
  .map(([name, id]) => { const s = map.get(id); return `${name}（${!s ? "這次沒有這站的資料" : !fresh(s, now) ? "資料太舊" : "沒有風速"}）`; });
export function visibility(map, table, now){
  const out = {}; let at = 0;
  for (const [name, id] of Object.entries(table)) { const s = map.get(id); if (!fresh(s, now)) continue;
    const txt = v => { const t = String(v ?? "").trim(); return /^(-99|X|)$/.test(t) ? null : t; };
    const v = txt(s.WeatherElement.VisibilityDescription), x = txt(s.WeatherElement.Weather); if (v == null && x == null) continue;
    out[name] = [v ?? "無觀測", x ?? ""]; at = Math.max(at, obsTime(s)); }
  return {out, at};
}
// 下一格（1 小時）雨量 -> 會下／可能下／不會下。門檻＝頁面三小時格的 2 mm、0.3 mm 除以 3
export const nextWord = v => v == null ? null : v >= 0.7 ? "會下" : v >= 0.1 ? "可能下" : "不會下";
// 上一版 now.json 的 wd／vis，2 小時內才沿用，否則 undefined（寫檔時就不會有這個欄位）
export function keepRecent(prev, k, now){
  const at = prev && prev[k] && prev[k].at && parseTime(`${String(prev.obs).slice(0, 10)}T${prev[k].at}`);
  return at && now - at >= 0 && now - at <= 2 * 3600e3 ? prev[k] : undefined;
}
