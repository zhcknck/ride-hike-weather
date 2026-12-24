import {ALL_IDS} from "./places.mjs";
import {taipei} from "./util.mjs";
// 氣象署早中晚各發一次新預報，逐三小時表會改從 6 時、12 時、18 時起。只抓早上那次的話，晚上看明天用的是半天前的預報
// 6 時也要查：排程半夜晚到會先抓到 0 時起的，日期已經是今天，早上那版就沒人抓（2026-12-24 實例）
// （2026-12-23 實例：週六往關渡早上 40 分，晚上重抓變 0 分）
const slotOf = h => h >= 18 ? 18 : h >= 12 ? 12 : h >= 6 ? 6 : 0;
// 哪些部分不是最新的：一週表第一欄的日期、逐三小時表從幾點起、特報抓到的日期、模式資料的起始日。hour＝現在台北幾點
export function staleParts(F, MM, today, hour = 0){
  const md = `${+today.slice(5, 7)}/${+today.slice(8)}`, first = v => (String(v && v.w && v.w["日期"]).match(/\d+\/\d+/) || [])[0];
  // 逐三小時表已經從明天起（半夜前那次）也算最新
  const old3h = v => { const h = v && v.h, d = (String(h && h["日期"]).match(/\d+\/\d+/) || [])[0], t = (String(h && h["時間"]).match(/(\d+):/) || [])[1]; return d === md && +t < slotOf(hour); };
  const out = ALL_IDS.filter(id => { const v = F && F.P && F.P[id]; return first(v) !== md || old3h(v); });
  if (!(F && F.warnAt === today) || F.warnMiss) out.push("特報");
  if (!(F && F.om && String(F.om.start).startsWith(today)) || F.omMiss) out.push("Open-Meteo");
  if (!(MM && String(MM.start).startsWith(today)) || (F && F.mmMiss)) out.push("三模式雨量");
  return out;
}
// 日期和幾點都從同一個時間算，呼叫的人才不會漏給「幾點」
export const staleAt = (F, MM, ms) => { const t = taipei(ms); return staleParts(F, MM, t.iso, t.h); };
