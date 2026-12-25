// 每週調整規則。原頁面只寫「偏差明確才小幅調」，沒寫門檻；門檻在這裡定死，要改就改這張表。
const r1 = v => Math.round(v * 10) / 10;
export const RULE = {step: 0.1, minDays: 3, minN: 20, minCalls: 8, wetButDry: 0.6, dryButWet: 0.4, gust: 1,
  range: {rkBike: [1.3, 1.7], rkHike: [0.9, 1.3], nopScale: [0.8, 1.2], gScale: [0.8, 1.2]}};
const NAME = {rkBike: "騎車降雨每 1% 扣分", rkHike: "爬山降雨每 1% 扣分", nopScale: "查不到降雨機率時的倍數", gScale: "陣風扣分倍數"};
// 說會下卻常沒下 → 扣太重（-1）；說不會下卻常下 → 扣太輕（+1）；兩邊都偏就不動
function rainDir(s){
  const over = s.wet >= RULE.minCalls && s.wetButDry / s.wet >= RULE.wetButDry, under = s.dry >= RULE.minCalls && s.dryButWet / s.dry >= RULE.dryButWet;
  return s.wet + s.dry < RULE.minN || over === under ? 0 : over ? -1 : 1;
}
// 12 月還沒有明年的放假日就要提醒：沒補也不會壞，只是連假會悄悄變回只講週末，沒人會發現
export const offdayLate = (OFF, today) => { const y = +today.slice(0, 4) + 1; return today.slice(5, 7) === "12" && !Object.keys(OFF).some(d => d.startsWith(y + "-")) ? [`app.js 的 OFFDAY 還沒有 ${y} 年的放假日，照 README 補上`] : []; };
export function adjust(T, S, today){
  // 調過一次就等 4 週：統計只看預報準不準，不會因為調了旋鈕而變好，
  // 拿同一批週末重複算會一路推到底
  if (T.last && (Date.parse(today) - Date.parse(T.last)) / 864e5 < 28) return {T, changes: []};
  const out = {...T}, changes = [];
  if (S.weekends.length < RULE.minDays) return {T: out, changes};
  const g = S.gustAll, dir = {rkBike: rainDir(S.bike.pop), rkHike: rainDir(S.hike.pop), nopScale: rainDir(S.nopAll),
    gScale: g.gustN >= RULE.minN && Math.abs(g.gustBias) >= RULE.gust ? (g.gustBias > 0 ? -1 : 1) : 0};
  for (const [k, d] of Object.entries(dir)) { const [lo, hi] = RULE.range[k], v = r1(Math.min(hi, Math.max(lo, T[k] + d * RULE.step)));
    if (d && v !== T[k]) { changes.push(`${NAME[k]} ${T[k].toFixed(1)}→${v.toFixed(1)}`); out[k] = v; } }
  if (changes.length) out.last = today, out.note = `${+today.slice(5, 7)}/${+today.slice(8)} ${changes.join("、")}`;
  return {T: out, changes};
}
