import {ALL_IDS} from "./places.mjs";
// 哪些部分不是今天的：一週表第一欄的日期、特報抓到的日期、模式資料的起始日
export function staleParts(F, MM, today){
  const md = `${+today.slice(5, 7)}/${+today.slice(8)}`, first = v => (String(v && v.w && v.w["日期"]).match(/\d+\/\d+/) || [])[0];
  const out = ALL_IDS.filter(id => first(F && F.P && F.P[id]) !== md);
  if (!(F && F.warnAt === today)) out.push("特報");
  if (!(F && F.om && String(F.om.start).startsWith(today))) out.push("Open-Meteo");
  if (!(MM && String(MM.start).startsWith(today))) out.push("三模式雨量");
  return out;
}
