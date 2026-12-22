// 每小時：雨量站、測站風、能見度、下一格雨量，並記進對帳的實測。
import {readData, writeData, cwa, report, taipei, pad} from "./lib/util.mjs";
import {RAIN, WIND, VIS} from "./lib/places.mjs";
import {stations, rain, wind, visibility, nextWord, keepRecent, windGaps} from "./lib/observe.mjs";
import {fetchNextRain} from "./lib/openmeteo.mjs";
import {boot, loadAll} from "./lib/engine.mjs";
import {prune} from "./lib/verify.mjs";

const now = Date.now(), problems = [];
const attempt = async (name, f) => { try { return await f(); } catch (e) { problems.push(`${name}：${e.message}`); return null; } };

const R = await attempt("雨量站", async () => { const r = rain(stations(await cwa("O-A0002-001")), RAIN, now);
  const miss = Object.keys(RAIN).filter(k => !r.st[k]); // 一兩站維修很常見，只留紀錄；缺很多才讓 workflow 變紅
  if (miss.length) { const s = `雨量站缺 ${miss.join("、")}`; if (miss.length > 3) problems.push(s); else console.log(s); }
  if (miss.length > 10) throw new Error("缺一半以上，不更新"); return r; });
if (!R) { report(problems); console.error("雨量站抓不到，保留舊的實況"); process.exit(1); }

const [auto, man] = await Promise.all([attempt("自動站", () => cwa("O-A0001-001")), attempt("有人站", () => cwa("O-A0003-001"))]);
const map = stations(...[auto, man].filter(Boolean)), W = wind(map, WIND, now), V = visibility(map, VIS, now), t = taipei(R.obs);
const next = await attempt("下一格雨量", () => fetchNextRain(now)), radar = {};
if (next) { const {PLACES} = boot(loadAll()); radar.at = taipei(now).hm; radar.next = {};
  for (const P of [...PLACES.bike, ...PLACES.hike]) { const v = String(P.om || "").split("+").map(k => next.mm[k]).filter(x => x != null); if (v.length) radar.next[P.id] = nextWord(Math.max(...v)); } }

// radar 這個欄位名沿用舊頁面（app.js 不用改），內容是模式推估，不是雷達
const N = {obs: `${t.iso}T${t.hm}:00+08:00`, day: t.h >= 6 && t.h < 18, st: R.st, cam: {}, radar};
// 整組抓不到才留上一版，而且只留 2 小時內的：頁面看的是雨量站時間，舊的霧和風一直抄下去會誤扣分
const prev = readData("now"); if (!W.at) N.wd = keepRecent(prev, "wd", now); if (!V.at) N.vis = keepRecent(prev, "vis", now);
if (W.at) N.wd = {at: taipei(W.at).hm, ...W.out}; if (V.at) N.vis = {at: taipei(V.at).hm, ...V.out};
writeData("now", N);

// 對帳實測只記 08–18 時（頁面只看這幾個小時）；同一小時重跑就覆蓋
if (t.h >= 8 && t.h <= 18) { const F = readData("verify") || {p: {}, o: {}, w: {}};
  const k0 = `${t.iso} ${pad(t.h)}`, had = F.o[k0];
  // 陣風查不到時記平均風，沿用舊頁面的記法。同一小時重跑時逐站合併，只抓到一半也不會蓋掉已記的
  F.o[k0] = {st: {...(had && had.st), ...Object.fromEntries(Object.entries(R.st).filter(([, r]) => r.h1 != null).map(([k, r]) => [k, r.h1]))},
    wd: {...(had && had.wd), ...Object.fromEntries(Object.entries(W.out).map(([k, [w, g]]) => [k, g ?? w]))}};
  writeData("verify", prune(F, taipei(now).iso)); }
console.log(`實況 ${N.obs}：雨量 ${Object.keys(R.st).length}/20、風 ${Object.keys(W.out).length}/10、能見度 ${Object.keys(V.out).length}/3，問題 ${problems.length} 件`);
const gaps = windGaps(map, WIND, W.out, now); if (gaps.length) console.log(`缺風：${gaps.join("、")}`);
report(problems);
