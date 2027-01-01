// 每天早、中、晚：氣象署預報＋特報、Open-Meteo、三模式，再記下今天和週末的預測。
// 每一塊各自失敗各自保留舊資料；鄉鎮是一個一個保留，頁面會標出「預報是 X/X 的」。
import {readData, writeData, cwa, cwaFile, report, taipei} from "./lib/util.mjs";
import {TOWNS, PARK, ALL_IDS} from "./lib/places.mjs";
import {findLocation, table3h, tableWeek, lastNight, keepEarly} from "./lib/forecast.mjs";
import {fetchOm, fetchMm, fetchAir} from "./lib/openmeteo.mjs";
import {fetchWarn, fetchCold, nextWarn} from "./lib/warn.mjs";
import {boot, loadAll, predict} from "./lib/engine.mjs";
import {prune, canRecord} from "./lib/verify.mjs";
import {staleAt} from "./lib/stale.mjs";

const now = Date.now(), today = taipei(now).iso, problems = [], old = readData("forecast");
// 每小時的實況會帶 --if-stale 來檢查：氣象署早上、中午、傍晚發了新預報都在這裡補抓
if (process.argv.includes("--if-stale")) { const s = staleAt(old, readData("mm"), now);
  if (!s.length) { console.log("預報是最新的，不用補抓"); process.exit(0); } console.log(`補抓預報，不是最新的：${s.join("、")}`); }
const attempt = async (name, f) => { try { return await f(); } catch (e) { problems.push(`${name}：${e.message}`); return null; } };
const out = {...old, P: {...old.P}, last: lastNight(old, today), early: keepEarly(old, today)};

const groups = [...Object.values(TOWNS).map(g => ({...g, items: Object.entries(g.list)})), {...PARK, items: [[PARK.id, PARK.match]]}];
let start = null;
for (const g of groups) {
  const recs = await attempt(`預報 ${g.d3}/${g.wk}`, () => Promise.all([g.d3, g.wk].map(g.file ? cwaFile : id => cwa(id)))); if (!recs) continue;
  for (const [id, want] of g.items) await attempt(id, () => {
    const h = table3h(findLocation(recs[0], want)), w = tableWeek(findLocation(recs[1], want), today, old.P[id] && old.P[id].w);
    out.P[id] = {h: h.h, w}; start = Math.max(start ?? 0, h.start);
  });
}
// 資料時間＝預報表的第一個時段（API 沒給發布時間）；06:47 抓到的是 06:00 起，和舊頁面一致。
// 半夜前抓到的表從明天 00:00 起，那時寫現在這個小時：頁面拿它當「哪天抓的」，寫成明天會把特報算到明天
if (start) { const t = taipei(Math.min(start, now - now % 36e5)); out.time = `${t.mo}/${t.d} (${"日一二三四五六"[t.wd]}) ${t.hm}`; out.year = t.y; }

// 強風和低溫分開抓，低溫失敗不能連累強風（只有強風影響分數）
const wind = await attempt("特報", fetchWarn);
// 低溫只是顯示，抓不到留紀錄就好，不讓 workflow 變紅蓋過真的故障
const cold = await fetchCold().catch(e => { console.log(`低溫特報：${e.message}`); return null; });
Object.assign(out, nextWarn(old, wind, cold, today));

const om = await attempt("Open-Meteo", fetchOm); if (om) out.om = om;
// 空氣和紫外線只是顯示，抓不到留舊的（照日期存，不會拿錯天），不讓 workflow 變紅
const air = await fetchAir(old.air).catch(e => { console.log(`空氣品質：${e.message}`); return null; }); if (air) out.air = air;
const mm = await attempt("三模式雨量", fetchMm); if (mm) writeData("mm", mm);

// 記下這次誰沒抓到，下個小時才會再試（舊資料的日期仍是今天，光看日期看不出來）
out.omMiss = !om; out.mmMiss = !mm;

const missing = ALL_IDS.filter(id => !out.P[id]); if (missing.length) throw new Error(`少了地點：${missing}`);
// 頁面照 P 的順序列資料來源，固定順序也讓 diff 好讀
out.P = Object.fromEntries(ALL_IDS.map(id => [id, out.P[id]]));
if (start || om || air || wind || mm) writeData("forecast", out);

// 對帳用的預測：一天只記第一次（早上那次），下午手動重跑不能蓋掉，不然等於看著答案改預測
await attempt("記下預測", () => {
  if (!start) throw new Error("今天沒抓到氣象署預報，不記預測");
  const can = canRecord(start, now); if (!can.w) return;
  const all = loadAll(), V = all.VERIFY, r = predict(boot(all));
  if (!V.p[r.iso] && can.p) V.p[r.iso] = r.p;
  for (const [k, v] of Object.entries(r.w)) if (!V.w[k]) V.w[k] = v;
  writeData("verify", prune(V, today));
});
console.log(`預報 ${out.time}，特報「${out.warn}」，Open-Meteo ${out.om && out.om.time}，問題 ${problems.length} 件`);
report(problems);
if (!start && !om && !mm) process.exit(1);
