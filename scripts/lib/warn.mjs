// 氣象署特報名稱，給頁面的 DATA.warn
import {cwa, parseTime} from "./util.mjs";

// 只看臺北市：舊頁面抄的是官網頂端的全台特報，屏東、澎湖強風也會把台北的分數壓到 40 分，使用者決定不沿用
const WHERE = /[臺台]北市/;

export function warnNames(rec, where){
  const L = rec.location || [];
  if (!L.length) throw new Error("特報沒有縣市清單"); // 沒特報時也會列出所有縣市，空的代表格式變了
  return [...new Set(L.filter(l => !where || where.test(l.locationName)).flatMap(l => (l.hazardConditions && l.hazardConditions.hazards) || [])
    .map(h => h.info).filter(i => i && i.phenomena).map(i => i.phenomena + (i.significance || "")))];
}
// 低溫特報是另一個資料集（CAP 格式），不在上面那份裡。只認還沒過期的
export function coldNames(rec, now, where){
  const hits = []; (function walk(o){ if (!o || typeof o !== "object") return;
    if (o.expires && !/解除/.test(`${o.headline || ""}${o.event || ""}`) && /低溫/.test(`${o.headline || ""}${o.event || ""}`) && parseTime(o.expires) > now
      && (!where || !o.area || where.test(JSON.stringify(o.area)))) hits.push(o); // 沒寫地區就當全台
    Object.values(o).forEach(walk); })(rec);
  return hits.length ? ["低溫特報"] : [];
}
// 這次的特報欄位。強風抓失敗時：今天稍早抓到過就留著（中午、傍晚會重抓，不能把還有效的強風弄丟），
// 記 warnMiss 讓下個小時再試；稍早那份是昨天的就清空，留著會誤扣分
export function nextWarn(old, wind, cold, today){
  // 強風、低溫各看各的：這次沒抓到的那種，才用今天稍早抓到的
  const o = old || {}, L = String(o.warn || "").split("、").filter(Boolean), keep = !wind && o.warnAt === today;
  const names = [...(cold || (o.coldAt === today ? L.filter(x => x === "低溫特報") : [])), ...(wind || (keep ? L.filter(x => x !== "低溫特報") : []))];
  return {warn: [...new Set(names)].join("、"), warnAt: wind ? today : o.warnAt ?? null, warnMiss: !wind, coldAt: cold ? today : o.coldAt ?? null};
}
export const fetchWarn = async () => warnNames(await cwa("W-C0033-001"), WHERE);
export const fetchCold = async () => coldNames(await cwa("W-C0033-004"), Date.now(), WHERE);
