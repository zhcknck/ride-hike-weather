import {getJson, taipei} from "./util.mjs";
import {GRID} from "./places.mjs";
const KEYS = Object.keys(GRID);
const base = `latitude=${KEYS.map(k => GRID[k][0])}&longitude=${KEYS.map(k => GRID[k][1])}&timezone=Asia%2FTaipei&wind_speed_unit=ms`;
const API = "https://api.open-meteo.com/v1/forecast?";
const r1 = v => v == null ? null : Math.round(v * 10) / 10;
const stamp = () => { const t = taipei(Date.now()); return `${t.mo}/${t.d} ${t.hm}`; };
const list = j => { if (!Array.isArray(j) || j.length !== KEYS.length) throw new Error("Open-Meteo：格點數不對"); return j; };
const full = (a, name) => { if (!Array.isArray(a) || a.length < 48 || a.filter(v => v != null).length < a.length * 0.8) throw new Error(`Open-Meteo：${name} 缺值太多`); return a.map(r1); };

// 每 3 小時一格、7 天 56 格：p 雨量、g 陣風、f 900 百帕濕度、w 平均風、d 風向
export async function fetchOm(){
  const j = list(await getJson(`${API}${base}&hourly=precipitation,wind_gusts_10m,relative_humidity_900hPa,wind_speed_10m,wind_direction_10m&temporal_resolution=hourly_3&forecast_days=7`));
  const g = {};
  KEYS.forEach((k, i) => { const h = j[i].hourly; g[k] = {p: full(h.precipitation, "雨量"), g: full(h.wind_gusts_10m, "陣風"), f: full(h.relative_humidity_900hPa, "濕度"), w: full(h.wind_speed_10m, "風速"), d: full(h.wind_direction_10m, "風向")}; });
  return {time: stamp(), start: j[0].hourly.time[0], g};
}
// 三模式雨量：e ECMWF、g GFS、j JMA
export async function fetchMm(){
  const M = {e: "ecmwf_ifs025", g: "gfs_seamless", j: "jma_seamless"};
  const j = list(await getJson(`${API}${base}&hourly=precipitation&temporal_resolution=hourly_3&models=${Object.values(M)}&forecast_days=7`));
  const g = {};
  KEYS.forEach((k, i) => { g[k] = {}; for (const [s, m] of Object.entries(M)) { const a = j[i].hourly[`precipitation_${m}`];
    if (!Array.isArray(a) || a.filter(v => v != null).length < 24) throw new Error(`Open-Meteo：${m} 沒有雨量`); g[k][s] = a.map(r1); } });
  return {start: j[0].hourly.time[0], time: stamp(), g};
}
// 空氣品質和紫外線：整個台北看一點就夠（空氣模式一格約 40 公里）。只顯示不算分。回傳 {日期: [AQI, 紫外線]}，查不到是 null
export function airDays(aq, uv){
  const d = {}, H = {};
  (aq && aq.time || []).forEach((t, i) => { const h = +t.slice(11, 13), v = aq.us_aqi[i]; if (h >= 7 && h <= 17 && v != null) (H[t.slice(0, 10)] = H[t.slice(0, 10)] || []).push(v); });
  for (const [k, v] of Object.entries(H)) if (v.length >= 6) d[k] = [Math.round(Math.max(...v)), null]; // 最後一天常只有半天，不拿來當整天
  (uv && uv.time || []).forEach((k, i) => { const v = uv.uv_index_max[i]; if (v != null) d[k] = [d[k] ? d[k][0] : null, Math.round(v)]; });
  if (!Object.keys(d).length) throw new Error("Open-Meteo：沒有空氣品質和紫外線");
  return d;
}
// 兩邊只抓到一邊時，沒抓到的那邊（0 空氣、1 紫外線）照日期補回舊的，不能用空的蓋掉
export function keepSide(d, old, i){
  const from = Object.keys(d).sort()[0];
  for (const [k, v] of Object.entries(old || {})) if (k >= from && v[i] != null) { d[k] = d[k] || [null, null]; d[k][i] ??= v[i]; }
  return d;
}
export async function fetchAir(old){
  const at = `latitude=${GRID.tpe[0]}&longitude=${GRID.tpe[1]}&timezone=Asia%2FTaipei&forecast_days=7`, ok = r => r.status === "fulfilled" ? r.value : null;
  const [a, u] = await Promise.allSettled([getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&hourly=us_aqi`), getJson(`${API}${at}&daily=uv_index_max`)]);
  const d = airDays((ok(a) || {}).hourly, (ok(u) || {}).daily);
  [a, u].forEach((r, i) => { if (r.status === "rejected") { console.log(`${["空氣品質", "紫外線"][i]}沒抓到，留舊的：${r.reason.message}`); keepSide(d, old, i); } });
  return d;
}
// 每格是「前 1 小時」的雨量：11:00 那格＝10–11 時。接下來 60 分鐘會跨兩格，重疊不到 10 分鐘的不算
export function nextKeys(ms){
  const H = 3600e3, end = (Math.floor(ms / H) + 1) * H;
  return [end, end + H].filter(e => Math.min(e, ms + H) - Math.max(e - H, ms) >= 10 * 60e3).map(e => { const t = taipei(e); return `${t.iso}T${t.hm}`; });
}
export async function fetchNextRain(ms){
  const j = list(await getJson(`${API}${base}&hourly=precipitation&forecast_days=2`)), at = nextKeys(ms).map(k => j[0].hourly.time.indexOf(k)).filter(i => i >= 0);
  if (!at.length) throw new Error("Open-Meteo：找不到下一格");
  return {mm: Object.fromEntries(KEYS.map((k, q) => { const v = at.map(i => j[q].hourly.precipitation[i]).filter(x => x != null); return [k, v.length ? Math.max(...v) : null]; }))};
}
