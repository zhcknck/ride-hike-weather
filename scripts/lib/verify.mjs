import {addDays} from "./util.mjs";
// 保留天數照原頁面註解：預測 15 天；實測 8 天、週末的 35 天；週末預測 35 天
export function prune(V, today){
  const age = d => Math.round((Date.parse(today) - Date.parse(d)) / 864e5), wkd = d => [0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay());
  const keep = (o, f) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => f(k)).sort(([a], [b]) => a < b ? -1 : 1));
  return {p: keep(V.p, k => age(k) <= 15), o: keep(V.o, k => { const d = k.slice(0, 10); return age(d) <= (wkd(d) ? 35 : 8); }), w: keep(V.w, k => age(k.split(">")[1]) <= 35)};
}
export {addDays};
