import {addDays, taipei} from "./util.mjs";
// 保留天數照原頁面註解：預測 15 天；實測 8 天、週末的 35 天；週末預測 35 天
export function prune(V, today){
  const age = d => Math.round((Date.parse(today) - Date.parse(d)) / 864e5), wkd = d => [0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay());
  const keep = (o, f) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => f(k)).sort(([a], [b]) => a < b ? -1 : 1));
  return {p: keep(V.p, k => age(k) <= 15), o: keep(V.o, k => { const d = k.slice(0, 10); return age(d) <= (wkd(d) ? 35 : 8); }), w: keep(V.w, k => age(k.split(">")[1]) <= 35)};
}
export {addDays};
// 這次抓到的能不能記進對帳。頁面寫的是「早上給幾分」，所以要等今天 6 時起的表：半夜晚到的排程抓到 0 時起的先不記，早上會再抓。
// 看表從幾點起、不看現在幾點：5 點多就抓到 6 時起的也算，不然之後不會再抓，整天就漏記。中午以後只剩半天，不記今天的（p），週末的（w）照記
export const canRecord = (start, ms) => { const t = taipei(ms), w = start >= Date.parse(`${t.iso}T06:00:00+08:00`); return {w, p: w && t.h < 12}; };
