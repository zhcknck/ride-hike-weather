// 氣象署特報名稱，給頁面的 DATA.warn
import {cwa, parseTime} from "./util.mjs";

// null＝全台任何縣市有發布就算，和舊頁面抄的「網頁頂端特報」一致；只看臺北市就改成 /臺北市/
const WHERE = null;

export function warnNames(rec, where){
  const L = rec.location || [];
  if (!L.length) throw new Error("特報沒有縣市清單"); // 沒特報時也會列出所有縣市，空的代表格式變了
  return [...new Set(L.filter(l => !where || where.test(l.locationName)).flatMap(l => (l.hazardConditions && l.hazardConditions.hazards) || [])
    .map(h => h.info).filter(i => i && i.phenomena).map(i => i.phenomena + (i.significance || "")))];
}
// 低溫特報是另一個資料集（CAP 格式），不在上面那份裡。只認還沒過期的
export function coldNames(rec, now){
  const hits = []; (function walk(o){ if (!o || typeof o !== "object") return;
    if (o.expires && !/解除/.test(`${o.headline || ""}${o.event || ""}`) && /低溫/.test(`${o.headline || ""}${o.event || ""}`) && parseTime(o.expires) > now) hits.push(o); Object.values(o).forEach(walk); })(rec);
  return hits.length ? ["低溫特報"] : [];
}
export const fetchWarn = async () => warnNames(await cwa("W-C0033-001"), WHERE);
export const fetchCold = async () => coldNames(await cwa("W-C0033-004"), Date.now());
