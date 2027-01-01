// 氣象署預報 JSON -> 原頁面用的「整列文字」格式。頁面的 parseWeek / parse3h 完全不用改。
import {parseTime, taipei, addDays, pad} from "./util.mjs";

const WD = "日一二三四五六", H = 3600e3;
const locs = rec => (rec.Locations || rec.locations || []).flatMap(x => x.Location || x.location || []);
export function findLocation(rec, want){
  const hit = locs(rec).filter(l => want instanceof RegExp ? want.test(l.LocationName) : l.LocationName === want);
  if (hit.length !== 1) throw new Error(`地點「${want}」找到 ${hit.length} 筆`);
  return hit[0];
}
const element = (loc, ...names) => { const e = loc.WeatherElement.find(x => names.includes(x.ElementName)); if (!e) throw new Error(`${loc.LocationName} 沒有「${names[0]}」`); return e; };
const series = (el, field) => el.Time.map(t => {
  const ev = Array.isArray(t.ElementValue) ? t.ElementValue.find(v => field in v) : t.ElementValue;
  return {s: parseTime(t.StartTime || t.DataTime), e: t.EndTime ? parseTime(t.EndTime) : null, v: ev ? ev[field] : null};
}).sort((a, b) => a.s - b.s);
// 頁面用空白切格，值裡不能有空白；空值寫「-」（頁面會當成查不到）
const clean = v => { const s = String(v ?? "").replace(/\s+/g, ""); return s === "" || s === "-99" ? "-" : s.replace(/^<=/, "≤"); };
const cel = v => clean(v) === "-" ? "-" : clean(v) + "˚C";
const pct = v => /^\d+$/.test(clean(v)) ? clean(v) + "%" : "-";
const wx = v => "天氣圖示，" + clean(v);
const row = (k, a) => [k, ...a].join(" ");
const dateRow = days => row("日期", days.map(iso => `${+iso.slice(5, 7)}/${+iso.slice(8)} 星期${WD[new Date(iso + "T00:00:00Z").getUTCDay()]}`));

export function table3h(loc){
  const T = series(element(loc, "溫度"), "Temperature"), A = series(element(loc, "體感溫度"), "ApparentTemperature");
  const P = series(element(loc, "3小時降雨機率"), "ProbabilityOfPrecipitation"), X = series(element(loc, "天氣現象"), "Weather"), W = series(element(loc, "風速"), "BeaufortScale");
  // 某格沒有自己的時間點，就用涵蓋它的那一格（天氣是時段、風可能是時間點）
  const at = (a, ms) => a.find(x => x.s === ms) || [...a].reverse().find(x => x.s < ms && (x.e ? x.e > ms : ms - x.s < 3 * H));
  // 頁面的格子一定從 0/3/6… 時起、每 3 小時一格；第一格可能是切到一半的時段
  const first = P[0].s, h0 = taipei(first).h, base = first - (h0 % 3) * H, t0 = T.find(t => t.s >= base);
  const start = t0.s - (taipei(t0.s).h % 3) * H, cells = [];
  for (let ms = start; ; ms += 3 * H) { const p = at(P, ms) || (ms === start ? P.find(x => x.s >= ms && x.s < ms + 3 * H) : null); if (!p) break;
    const f = a => at(a, ms) || a.find(x => x.s > ms && x.s < ms + 3 * H); cells.push({p: p.v, x: f(X)?.v, w: f(W)?.v}); }
  const tm = T.filter(t => t.s >= start), app = new Map(A.map(a => [a.s, a.v]));
  if (!cells.length || !tm.length) throw new Error(`${loc.LocationName} 逐三小時表是空的`);
  if (tm.every(t => cel(t.v) === "-") || cells.every(c => c.x == null)) throw new Error(`${loc.LocationName} 逐三小時表沒有值`);
  return {start: t0.s, h: {
    "日期": dateRow([...new Set(tm.map(t => taipei(t.s).iso))]),
    "時間": row("時間", tm.map(t => `${pad(taipei(t.s).h)}:00`)),
    "溫度": row("溫度", tm.map(t => cel(t.v))),
    "體感溫度": row("體感溫度", tm.map(t => cel(app.get(t.s)))),
    "天氣狀況": row("天氣狀況", cells.map(c => wx(c.x))),
    "降雨機率": row("降雨機率", cells.map(c => pct(c.p))),
    "蒲福風級": row("蒲福風級", cells.map(c => clean(c.w))),
  }};
}

const WEEK = [["天氣狀況", ["天氣現象"], "Weather", wx], ["最高溫", ["最高溫度"], "MaxTemperature", cel], ["最低溫", ["最低溫度"], "MinTemperature", cel],
  ["降雨機率", ["12小時降雨機率"], "ProbabilityOfPrecipitation", pct], ["體感最高溫", ["最高體感溫度"], "MaxApparentTemperature", cel],
  ["體感最低溫", ["最低體感溫度"], "MinApparentTemperature", cel], ["蒲福風級", ["風速"], "BeaufortScale", clean]];
// 一週表：每天固定兩格（白天 6–18、晚上 18–6）。today 之前的不要。
// 下午才抓時今天白天那格已經不在 API 裡：從上一版 old 補同一天的，沒有才寫「-」，否則整列會錯位
export function tableWeek(loc, today, old){
  const slot = ms => { const t = taipei(ms); return t.h < 6 ? addDays(t.iso, -1) + "n" : t.iso + (t.h < 18 ? "d" : "n"); };
  // 中午抓的，今天白天那格可能只剩下午：降雨機率取早上那版和這版較高的，不然早上下過雨、明天步道濕會看不出來
  const half = (k, x, v) => { const t = taipei(x.s), o = k === "降雨機率" && t.iso === today && t.h > 6 && t.h < 18 ? oldCell(old, k, t.iso, "d") : null; return parseInt(o) > (parseInt(v) || 0) ? o : v; };
  const cols = WEEK.map(([k, names, field, f]) => { const m = new Map(); series(element(loc, ...names), field).forEach(x => m.set(slot(x.s), half(k, x, f(x.v)))); return [k, m]; });
  const days = [...new Set([...cols[0][1].keys()].map(k => k.slice(0, 10)))].filter(d => d >= today).sort();
  // 最後一天只有白天或只有晚上也沒關係，缺的格子照樣補「-」
  if (days.length < 5) throw new Error(`${loc.LocationName} 一週表只有 ${days.length} 天`);
  if (cols[1][1].size < 8 || [...cols[1][1].values()].every(v => v === "-")) throw new Error(`${loc.LocationName} 一週表沒有溫度`);
  const w = {"日期": dateRow(days)};
  for (const [k, m] of cols) w[k] = row(k, days.flatMap(d => ["d", "n"].map(s => m.get(d + s) ?? oldCell(old, k, d, s) ?? (k === "天氣狀況" ? "天氣圖示，-" : "-"))));
  return w;
}
function oldCell(w, k, iso, s){
  if (!w || !w[k]) return null;
  const i = [...w["日期"].matchAll(/(\d+)\/(\d+)/g)].findIndex(m => +m[1] === +iso.slice(5, 7) && +m[2] === +iso.slice(8));
  return i < 0 ? null : w[k].trim().split(/\s+/).slice(1)[2 * i + (s === "n" ? 1 : 0)] ?? null;
}
// 新預報從今天開始，昨晚的雨就不見了，早上看不出路還濕：換版前從舊檔留下昨晚（18 時後）的降雨機率 p 和模式雨量 om
export function lastNight(old, today){
  const day = addDays(today, -1), keep = old.last && old.last.day === day ? old.last : {p: {}, om: {}}, p = {...keep.p}, om = {...keep.om};
  for (const [id, v] of Object.entries(old.P || {})) { const n = parseInt(v && v.w ? oldCell(v.w, "降雨機率", day, "n") : null); if (n >= 0) p[id] = n; }
  // 雨量是「前 3 小時」合計：21 時和 24 時那兩格合起來才是 18–24 時
  const G = old.om && old.om.start && old.om.g, i = G ? Math.round((Date.parse(day + "T21:00Z") - Date.parse(old.om.start + "Z")) / (3 * H)) : -1;
  if (i >= 0) for (const [k, g] of Object.entries(G)) if (g.p && g.p[i] != null && g.p[i + 1] != null) om[k] = Math.round((g.p[i] + g.p[i + 1]) * 10) / 10;
  return {day, p, om};
}
// 新預報只從發布後開始，今天早上的時段就不見了：換版前把舊檔裡今天的格子留下來，頁面才看得到整個今天（只給人看，不算分）。
// {day, P: {地點: {時段起點: [天氣, 降雨機率]}}}；同一格以後來那版為準
export function keepEarly(old, today){
  const keep = old.early && old.early.day === today ? old.early.P : {}, P = {...keep};
  for (const [id, v] of Object.entries(old.P || {})) { const h = v && v.h; if (!h) continue;
    const c = k => String(h[k] || "").trim().split(/\s+/).slice(1), ds = [...String(h["日期"]).matchAll(/(\d+)\/(\d+)/g)].findIndex(m => +m[1] === +today.slice(5, 7) && +m[2] === +today.slice(8)), h0 = parseInt(c("時間")[0]);
    if (ds < 0 || !(h0 >= 0)) continue;
    const X = c("天氣狀況"), R = c("降雨機率"), o = {...keep[id]}, base = Math.floor(h0 / 3) * 3 - 24 * ds;
    X.forEach((x, i) => { const H = base + 3 * i, w = x.replace(/^天氣圖示，?/, ""), p = parseInt(R[i]); if (H >= 3 && H <= 18 && w !== "-") o[H] = [w, p >= 0 ? p : null]; });
    if (Object.keys(o).length) P[id] = o; }
  return {day: today, P};
}
