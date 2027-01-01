// 把 data/forecast.json 的表反組成官方規格的 API JSON，再轉回來，要和原表一字不差。
import {boot} from "../scripts/lib/engine.mjs"; import test from "node:test"; import assert from "node:assert/strict"; import fs from "fs";
import {table3h, tableWeek, findLocation, lastNight, keepEarly} from "../scripts/lib/forecast.mjs";
import {rain, rainRetry, wind, visibility, stations, nextWord, mm, keepRecent, windGaps} from "../scripts/lib/observe.mjs";
import {warnNames, coldNames, nextWarn} from "../scripts/lib/warn.mjs"; import {nextKeys, airDays, fetchAir} from "../scripts/lib/openmeteo.mjs"; import {cwaFile, getJson} from "../scripts/lib/util.mjs"; import {staleParts, staleAt} from "../scripts/lib/stale.mjs"; import {adjust, offdayLate} from "../scripts/lib/tune.mjs"; import {prune, canRecord} from "../scripts/lib/verify.mjs"; import {addDays} from "../scripts/lib/util.mjs";
const F = JSON.parse(fs.readFileSync(new URL("./fixture-forecast.json", import.meta.url)));
const H = 3600e3, cells = s => s.trim().split(/\s+/).slice(1), iso = ms => new Date(ms + 8 * H).toISOString().slice(0, 19) + "+08:00";
const T0 = Date.parse("2026-12-22T06:00:00+08:00");
const raw = (k, v) => k === "天氣" ? v.replace("天氣圖示，", "") : v.replace(/˚C|%/, "").replace("≤1", "<= 1");
const el = (ElementName, field, vals, time) => ({ElementName, Time: vals.map((v, i) => ({...time(i), ElementValue: [{[field]: v}]}))});
export function api3h(h){
  const tm = cells(h["時間"]).map(t => +t.slice(0, 2)); let ms = T0, prev = null; const at = tm.map(x => { if (prev != null) ms += ((x - prev + 24) % 24) * H; prev = x; return ms; });
  const pt = i => ({DataTime: iso(at[i])}), sp = i => ({StartTime: iso(T0 + 3 * i * H), EndTime: iso(T0 + 3 * (i + 1) * H)});
  return {LocationName: "x", WeatherElement: [el("溫度", "Temperature", cells(h["溫度"]).map(v => raw("", v)), pt), el("體感溫度", "ApparentTemperature", cells(h["體感溫度"]).map(v => raw("", v)), pt),
    el("天氣現象", "Weather", cells(h["天氣狀況"]).map(v => raw("天氣", v)), sp), el("3小時降雨機率", "ProbabilityOfPrecipitation", cells(h["降雨機率"]).map(v => raw("", v)), sp),
    el("風速", "BeaufortScale", cells(h["蒲福風級"]).map(v => raw("", v)), i => ({DataTime: iso(T0 + 3 * i * H)}))]};
}
export function apiWeek(w, skip = 0){
  const sp = i => ({StartTime: iso(T0 + 12 * (i + skip) * H), EndTime: iso(T0 + 12 * (i + skip + 1) * H)}), m = {"天氣狀況": ["天氣現象", "Weather"], "最高溫": ["最高溫度", "MaxTemperature"], "最低溫": ["最低溫度", "MinTemperature"], "降雨機率": ["12小時降雨機率", "ProbabilityOfPrecipitation"], "體感最高溫": ["最高體感溫度", "MaxApparentTemperature"], "體感最低溫": ["最低體感溫度", "MinApparentTemperature"], "蒲福風級": ["風速", "BeaufortScale"]};
  return {LocationName: "x", WeatherElement: Object.entries(m).map(([k, [n, f]]) => el(n, f, cells(w[k]).slice(skip).map(v => raw(k === "天氣狀況" ? "天氣" : "", v)), sp))};
}
const norm = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.trim().split(/\s+/).join(" ")]));
for (const id of Object.keys(F.P)) {
  test(`逐三小時 ${id}`, () => assert.deepEqual(table3h(api3h(F.P[id].h)).h, norm(F.P[id].h)));
  test(`一週 ${id}`, () => assert.deepEqual(tableWeek(apiWeek(F.P[id].w), "2026-12-22", null), norm(F.P[id].w)));
}
test("晚上才抓：今天白天從舊表補，沒有舊表就寫 -，欄位不錯位", () => {
  const w = F.P["6301100"].w, a = apiWeek(w, 1);
  assert.deepEqual(tableWeek(a, "2026-12-22", w), norm(w));
  const n = tableWeek(a, "2026-12-22", null); assert.equal(cells(n["最高溫"])[0], "-"); assert.equal(cells(n["最高溫"]).length, 14);
});
test("壞資料要丟錯", () => { const a = api3h(F.P["6301100"].h); a.WeatherElement.pop(); assert.throws(() => table3h(a)); assert.throws(() => findLocation({Locations: []}, "士林區")); });
test("觀測特殊碼", () => {
  assert.deepEqual(["T", "-98.0", "-99.0", "X", "0.5", null].map(mm), [0, 0, null, null, 0.5, null]);
  const now = Date.now(), ObsTime = {DateTime: iso(now)}, p = v => ({Precipitation: v});
  const r = rain(stations({Station: [{StationId: "C0A980", ObsTime, RainfallElement: {Past10Min: p("0.0"), Past1hr: p("1.5"), Past3hr: p("X")}}]}), {"社子": "C0A98", "天母": "C0A9C"}, now);
  assert.deepEqual(r.st, {"社子": {id: "C0A98", m10: 0, h1: 1.5, h3: null}});
  const M = stations({Station: [{StationId: "1", ObsTime, WeatherElement: {WindSpeed: "3.4", GustInfo: {PeakGustSpeed: "-99"}, VisibilityDescription: "<1", Weather: "陰有霧"}}, {StationId: "2", ObsTime: {DateTime: iso(now - 5 * H)}, WeatherElement: {WindSpeed: "9"}}]});
  assert.deepEqual(wind(M, {a: "1", b: "2"}, now).out, {a: [3, null]}); assert.deepEqual(visibility(M, {a: "1"}, now).out, {a: ["<1", "陰有霧"]});
  assert.deepEqual([null, 0, 0.1, 0.7].map(nextWord), [null, "不會下", "可能下", "會下"]);
});
test("每週調整", () => {
  const T = {rkBike: 1.2, rkHike: 1.1, nopScale: 1, gScale: 1, note: ""}, z = {dry: 0, dryButWet: 0, wet: 0, wetButDry: 0}, S = o => ({weekends: ["a", "b", "c"], bike: {pop: z}, hike: {pop: z}, nopAll: z, gustAll: {gustN: 0, gustBias: null}, ...o});
  assert.deepEqual(adjust(T, S({}), "2026-12-27").changes, []);
  const r = adjust(T, S({nopAll: {dry: 10, dryButWet: 1, wet: 20, wetButDry: 15}, gustAll: {gustN: 30, gustBias: -1.4}}), "2026-12-27");
  assert.equal(r.T.nopScale, 0.9); assert.equal(r.T.gScale, 1.1); assert.match(r.T.note, /1\.0→0\.9/);
  assert.deepEqual(adjust(r.T, S({gustAll: {gustN: 30, gustBias: 2}}), "2027-01-17").changes, []);
  assert.equal(adjust(r.T, S({gustAll: {gustN: 30, gustBias: 2}}), "2027-01-24").T.gScale, 1);
  // 騎車降雨從 1.2 接著調，一次一小格，不會跳回以前的 1.5
  const k = (v, p) => adjust({...T, rkBike: v}, S({bike: {pop: {...z, ...p}}}), "2026-12-27").T.rkBike, light = {dry: 20, dryButWet: 10}, heavy = {wet: 20, wetButDry: 15};
  assert.deepEqual([k(1.2, light), k(1.2, heavy), k(1.4, light), k(1, heavy), k(1.2, {})], [1.3, 1.1, 1.4, 1, 1.2]);
  assert.equal(adjust({...T, gScale: 0.8}, S({gustAll: {gustN: 30, gustBias: 2}}), "2026-12-27").T.gScale, 0.8);
});
test("保留天數", () => {
  const V = prune({p: {"2026-12-01": 1, "2026-12-10": 1}, o: {"2026-12-12 09": 1, "2026-12-08 09": 1, "2026-11-10 09": 1}, w: {"2026-12-01>2026-12-05": 1, "2026-11-01>2026-11-07": 1}}, "2026-12-22");
  assert.deepEqual([Object.keys(V.p), Object.keys(V.o), Object.keys(V.w)], [["2026-12-10"], ["2026-12-12 09"], ["2026-12-01>2026-12-05"]]);
});
test("特報", () => {
  const hz = (...p) => ({hazardConditions: {hazards: p.map(phenomena => ({info: {phenomena, significance: "特報"}}))}});
  const rec = {location: [{locationName: "臺北市", ...hz()}, {locationName: "屏東縣", ...hz("陸上強風")}, {locationName: "澎湖縣", ...hz("陸上強風", "濃霧")}]};
  assert.deepEqual(warnNames(rec, null), ["陸上強風特報", "濃霧特報"]); assert.deepEqual(warnNames(rec, /臺北市/), []);
  assert.throws(() => warnNames({location: []}, null));
  const now = Date.parse("2026-12-22T07:00:00+08:00"), c = e => ({record: [{info: [{headline: "低溫特報", event: "低溫", expires: e}]}]});
  assert.deepEqual([coldNames(c("2026-12-23T00:00:00+08:00"), now), coldNames(c("2026-12-22T01:00:00+08:00"), now), coldNames({record: []}, now)], [["低溫特報"], [], []]);
});
test("接下來 60 分鐘看哪幾格", () => {
  const k = t => nextKeys(Date.parse(`2026-12-22T${t}:00+08:00`)).map(x => x.slice(5));
  assert.deepEqual([k("09:23"), k("09:55"), k("09:05"), k("23:23")], [["12-22T10:00", "12-22T11:00"], ["12-22T11:00"], ["12-22T10:00"], ["12-23T00:00", "12-23T01:00"]]);
});
test("舊的風和能見度只留 2 小時", () => {
  const p = {obs: "2026-12-22T09:10:00+08:00", vis: {at: "09:10", "鞍部": ["<1", "陰有霧"]}}, t = x => Date.parse(`2026-12-22T${x}:00+08:00`);
  assert.equal(keepRecent(p, "vis", t("10:23")), p.vis); assert.equal(keepRecent(p, "vis", t("11:23")), undefined); assert.equal(keepRecent(p, "wd", t("10:23")), undefined); assert.equal(keepRecent(null, "wd", t("10:23")), undefined);
});
test("國家公園檔案下載：單筆物件也要能讀，錯誤訊息不含授權碼", async () => {
  const real = globalThis.fetch, old = process.env.CWA_KEY; process.env.CWA_KEY = "SECRET-X";
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({cwaopendata: {Dataset: {Locations: {Location: {LocationName: "陽明山國家公園遊客中心", WeatherElement: {ElementName: "溫度", Time: {DataTime: "2026-12-22T06:00:00+08:00", ElementValue: {Temperature: "11"}}}}}}}}));
    const l = findLocation(await cwaFile("F-B0053-041"), /陽明山.*遊客中心/); assert.equal(l.WeatherElement[0].Time[0].ElementValue[0].Temperature, "11");
    globalThis.fetch = async () => new Response("no", {status: 404});
    await assert.rejects(cwaFile("F-B0053-041"), e => /404/.test(e.message) && !/SECRET/.test(e.message));
  } finally { globalThis.fetch = real; process.env.CWA_KEY = old ?? ""; }
});
test("太多人在用（429）要等超過一分鐘再放棄，其他錯照舊", async () => {
  const old = globalThis.fetch, run = async (list, host = "api.open-meteo.com", pause = true) => { const waits = []; let n = 0; globalThis.fetch = async () => { const s = list[Math.min(n++, list.length - 1)]; return {ok: s === 200, status: s, text: async () => '{"a":1}'}; };
    let r; try { r = (await getJson(`https://${host}/forecast?k=SECRET`, pause ? {pause: async ms => { waits.push(ms); }} : {})).a; } catch (e) { r = e.message; } return {r, n, sum: waits.reduce((a, b) => a + b, 0)}; };
  try {
    const a = await run([429, 429, 200]); assert.equal(a.r, 1); assert.ok(a.sum > 60e3 && a.sum <= 90e3, `等了 ${a.sum}`);
    const b = await run([429]); assert.equal(b.r, "forecast：HTTP 429"); assert.equal(b.n, 3);
    const c = await run([502, 200]); assert.equal(c.r, 1); assert.equal(c.sum, 3000);
    const e = await run([429], "opendata.cwa.gov.tw"); assert.equal(e.n, 3); assert.equal(e.sum, 9000);
    // 沒指定怎麼等時真的有等：換掉計時器，看它要等多久
    const real = globalThis.setTimeout, got = []; globalThis.setTimeout = (f, ms) => { got.push(ms); return real(f, 0); };
    try { await run([429], undefined, false); } finally { globalThis.setTimeout = real; } assert.deepEqual(got.filter(x => x === 35000), [35000, 35000]);
    const d = await run([404]); assert.equal(d.n, 1); assert.equal(d.sum, 0);
  } finally { globalThis.fetch = old; }
});
test("哪些預報不是今天的", () => {
  const om = {start: "2026-12-22T00:00"}, G = {...F, om, warnAt: "2026-12-22"}, mm = {start: "2026-12-22T00:00"};
  assert.deepEqual(staleParts(G, mm, "2026-12-22"), []);
  assert.deepEqual(staleParts(G, null, "2026-12-22"), ["三模式雨量"]);
  assert.deepEqual(staleParts({...G, om: {start: "2026-12-21T00:00"}}, mm, "2026-12-22"), ["Open-Meteo"]);
  const P = {...F.P, E028: {...F.P.E028, w: {...F.P.E028.w, "日期": "日期 12/21 星期一 12/22 星期二"}}};
  assert.deepEqual(staleParts({...G, P}, mm, "2026-12-22"), ["E028"]);
  assert.deepEqual(staleParts({...G, warn: "", warnAt: "2026-12-21"}, mm, "2026-12-22"), ["特報"]);
  assert.equal(staleParts(G, mm, "2026-12-23").length, 18);
});
test("中午、傍晚要換新的預報", () => {
  const mm = {start: "2026-12-22T00:00"}, G = t => ({...F, om: mm, warnAt: "2026-12-22", P: Object.fromEntries(Object.entries(F.P).map(([k, v]) => [k, {...v, h: {...v.h, "日期": t.d ?? "日期 12/22 星期二 12/23 星期三", "時間": `時間 ${t.h} 99:00`}}]))});
  const n = (h, hour, d) => staleParts(G({h, d}), mm, "2026-12-22", hour).length;
  assert.deepEqual([n("06:00", 7), n("06:00", 11), n("06:00", 12), n("12:00", 12), n("12:00", 17), n("12:00", 18), n("18:00", 21)], [0, 0, 15, 0, 0, 15, 0]);
  assert.equal(n("00:00", 21, "日期 12/23 星期三"), 0); // 半夜前抓到的已經從明天起
  assert.deepEqual([n("00:00", 2), n("00:00", 5), n("00:00", 6), n("00:00", 7), n("03:00", 7)], [0, 0, 15, 15, 15]); // 半夜晚到的排程抓到 0 時起的，早上要換
});
test("對帳只記早上那版：看表從幾點起", () => {
  const T = s => Date.parse(`2026-12-${s}:00+08:00`), f = (start, now) => { const c = canRecord(T(start), T(now)); return [c.p, c.w]; };
  assert.deepEqual(f("24T00:00", "24T02:11"), [false, false]); // 半夜晚到的排程
  assert.deepEqual(f("24T00:00", "24T06:47"), [false, false]); // 早上那版還沒發布，下個小時再記
  assert.deepEqual(f("24T06:00", "24T05:50"), [true, true]);
  assert.deepEqual(f("24T06:00", "24T07:41"), [true, true]);
  assert.deepEqual(f("24T12:00", "24T11:02"), [true, true]);
  assert.deepEqual(f("24T12:00", "24T12:41"), [false, true]); // 只剩半天
  assert.deepEqual(f("25T00:00", "24T23:23"), [false, true]);
});
test("雨量站整批空白時等一下再抓", async () => {
  const now = Date.parse("2026-12-22T08:43:00+08:00"), T = {a: "A1", b: "B1", c: "C1", d: "D1"}, S = (ids, at = "2026-12-22T08:40:00+08:00") => ({Station: ids.map(i => ({StationId: i, ObsTime: {DateTime: at}, RainfallElement: {Past1hr: {Precipitation: 1}}}))});
  const run = async list => { let n = 0; const log = console.log; console.log = () => {}; try { const r = await rainRetry(async () => list[Math.min(n++, list.length - 1)], T, {wait: 1, clock: () => now}); return [n, r.miss.length]; } finally { console.log = log; } };
  const all = S(["A1", "B1", "C1", "D1"]);
  assert.deepEqual(await run([all]), [1, 0]);
  assert.deepEqual(await run([S([]), all]), [2, 0]);
  assert.deepEqual(await run([S(["A1", "B1", "C1", "D1"], "2026-12-22T05:00:00+08:00"), all]), [2, 0]); // 有站但資料停在幾小時前
  assert.deepEqual(await run([{}]), [3, 4]); // 一直空白：試 3 次就放棄
  assert.deepEqual(await run([S(["A1", "B1"])]), [1, 2]); // 剛好一半不等
  const none = {Station: all.Station.map(s => ({...s, RainfallElement: {Past1hr: {Precipitation: -99}}}))}, boom = () => { throw new Error("HTTP 502"); };
  assert.deepEqual(await run([none, all]), [2, 0]); // 站都在、數值全是 -99 也算空白
  let n = 0; const log = console.log; console.log = () => {};
  try { assert.equal((await rainRetry(async () => n++ ? all : boom(), T, {wait: 1, clock: () => now})).miss.length, 0); // 中途斷線也再試
    await assert.rejects(rainRetry(async () => boom(), T, {wait: 1, clock: () => now}), /502/);
    let c = now, k = 0; await rainRetry(async () => { k++; c += 200e3; return {}; }, T, {wait: 1, clock: () => c}); assert.equal(k, 1); // 來源太慢就不再等
  } finally { console.log = log; }
});
test("哪天、幾點由同一個時間算", () => {
  const mm = {start: "2026-12-22T00:00"}, G = {...F, om: mm, warnAt: "2026-12-22"}, at = t => staleAt(G, mm, Date.parse(`2026-12-22T${t}:00+08:00`)).length;
  assert.deepEqual([at("07:41"), at("12:41"), at("18:41")], [0, 15, 15]);
  assert.deepEqual(staleParts({...G, warnMiss: true, omMiss: true, mmMiss: true}, mm, "2026-12-22"), ["特報", "Open-Meteo", "三模式雨量"]);
});
test("重抓時特報失敗：今天的留著、昨天的清掉，都要再試", () => {
  const T = "2026-12-22", Y = "2026-12-21", W = "陸上強風特報", C = "低溫特報", old = {warn: W, warnAt: T, coldAt: T}, f = (...a) => { const r = nextWarn(...a, T); return [r.warn, r.warnAt, r.warnMiss, r.coldAt]; };
  assert.deepEqual(f(old, null, null), [W, T, true, T]);
  assert.deepEqual(f({...old, warnAt: Y}, null, null), ["", Y, true, T]);
  assert.deepEqual(f(old, [], null), ["", T, false, T]); // 解除了就要消失
  assert.deepEqual(f({...old, warn: `${C}、${W}`}, null, []), [W, T, true, T]);
  assert.deepEqual(f({warn: C, warnAt: T, coldAt: Y}, [], null), ["", T, false, Y]);
  // 早上只抓到低溫，下個小時只抓到強風：低溫要留著
  const a = nextWarn(null, null, [C], T); assert.deepEqual([a.warn, a.warnAt, a.warnMiss], [C, null, true]); assert.deepEqual(f(a, [W], null), [`${C}、${W}`, T, false, T]);
});
test("中午才抓：白天那格只剩下午，降雨機率取較高的", () => {
  const w = structuredClone(F.P["6301100"].w), set = (o, v) => ({...o, "降雨機率": ["降雨機率", v, ...cells(o["降雨機率"]).slice(1)].join(" ")});
  const run = (now, old) => { const a = apiWeek(set(w, now)); for (const e of a.WeatherElement) e.Time[0].StartTime = "2026-12-22T12:00:00+08:00"; return cells(tableWeek(a, "2026-12-22", set(w, old))["降雨機率"])[0]; };
  assert.deepEqual([run("10%", "90%"), run("60%", "20%"), run("10%", "-")], ["90%", "60%", "10%"]);
});
test("低溫特報只看臺北市", () => {
  const now = Date.parse("2026-12-22T07:00:00+08:00"), c = area => ({record: [{info: [{headline: "低溫特報", event: "低溫", expires: "2026-12-23T00:00:00+08:00", area}]}]}), T = /[臺台]北市/;
  assert.deepEqual(coldNames(c([{areaDesc: "苗栗縣"}, {areaDesc: "臺北市"}]), now, T), ["低溫特報"]);
  assert.deepEqual(coldNames(c([{areaDesc: "苗栗縣"}, {areaDesc: "新北市"}]), now, T), []);
  assert.deepEqual(coldNames(c(undefined), now, T), ["低溫特報"]);
});
test("空氣品質和紫外線", () => {
  const time = [], us_aqi = []; for (const d of ["23", "24", "25"]) for (let h = 0; h < 24; h++) { time.push(`2026-12-${d}T${String(h).padStart(2, "0")}:00`); us_aqi.push(d === "25" && h > 9 ? null : h === 3 ? 190 : h === 12 ? 82.4 : 50); }
  const uv = {time: ["2026-12-23", "2026-12-24", "2026-12-26"], uv_index_max: [5.05, null, 6.6]};
  // 半夜的高值不算、只有半天的不算、缺的寫 null
  assert.deepEqual(airDays({time, us_aqi}, uv), {"2026-12-23": [82, 5], "2026-12-24": [82, null], "2026-12-26": [null, 7]});
  assert.deepEqual(airDays(null, uv), {"2026-12-23": [null, 5], "2026-12-26": [null, 7]}); assert.throws(() => airDays(null, null));
});
test("空氣和紫外線只抓到一邊：另一邊留舊的，過期的不留", async () => {
  const real = globalThis.fetch, old = {"2026-12-22": [40, 3], "2026-12-23": [56, 5], "2026-12-24": [52, 2]};
  const time = [], us_aqi = []; for (let h = 0; h < 24; h++) { time.push(`2026-12-23T${String(h).padStart(2, "0")}:00`); us_aqi.push(80); }
  const aq = {hourly: {time, us_aqi}}, uv = {daily: {time: ["2026-12-23", "2026-12-24"], uv_index_max: [7, 1]}};
  const mock = (a, u) => { globalThis.fetch = async url => { const j = String(url).includes("air-quality") ? a : u; return j ? new Response(JSON.stringify(j)) : new Response("no", {status: 404}); }; };
  try {
    mock(aq, null); assert.deepEqual(await fetchAir(old), {"2026-12-23": [80, 5], "2026-12-24": [null, 2]});
    mock(null, uv); assert.deepEqual(await fetchAir(old), {"2026-12-23": [56, 7], "2026-12-24": [52, 1]});
    mock(null, uv); assert.deepEqual(await fetchAir(undefined), {"2026-12-23": [null, 7], "2026-12-24": [null, 1]});
    mock(aq, uv); assert.deepEqual(await fetchAir(old), {"2026-12-23": [80, 7], "2026-12-24": [null, 1]});
    mock(null, null); await assert.rejects(fetchAir(old));
  } finally { globalThis.fetch = real; }
});
test("缺風要說得出原因", () => {
  const now = Date.parse("2026-12-22T11:00:00+08:00"), st = (t, v) => ({ObsTime: {DateTime: `2026-12-22T${t}:00+08:00`}, WeatherElement: {WindSpeed: v}});
  const map = new Map([["A", st("10:50", "2.0")], ["B", st("07:00", "2.0")], ["C", st("10:50", "-99")]]), T = {"甲": "A", "乙": "B", "丙": "C", "丁": "D"}, w = wind(map, T, now);
  assert.deepEqual(Object.keys(w.out), ["甲"]); assert.deepEqual(windGaps(map, T, w.out, now), ["乙（資料太舊）", "丙（沒有風速）", "丁（這次沒有這站的資料）"]);
});
test("換新預報時留下昨晚的雨", () => {
  const w = {"日期": "日期 12/23 星期三 12/24 星期四", "降雨機率": "降雨機率 20% 80% 30% 10%"}, p = Array(56).fill(0); p[7] = 1.5; p[8] = 2; p[9] = 9; // 21、24、隔天 3 時：只有前兩格是 18–24 時的雨
  const old = {P: {A: {w}, B: {w: {...w, "降雨機率": "降雨機率 20% - 30% 10%"}}}, om: {start: "2026-12-23T00:00", g: {gd: {p}}}};
  const a = lastNight(old, "2026-12-24"); assert.deepEqual(a, {day: "2026-12-23", p: {A: 80}, om: {gd: 3.5}});
  // 同一天再換版：舊檔已經沒有昨天，要沿用早上留的
  const w2 = {"日期": "日期 12/24 星期四", "降雨機率": "降雨機率 30% 10%"}, next = {P: {A: {w: w2}}, om: {start: "2026-12-24T00:00", g: {gd: {p}}}, last: a};
  assert.deepEqual(lastNight(next, "2026-12-24"), a);
  // 再過一天，前天的不能留
  assert.deepEqual(lastNight(next, "2026-12-25"), {day: "2026-12-24", p: {A: 10}, om: {gd: 3.5}});
  assert.deepEqual(lastNight({P: {}, last: a}, "2026-12-26"), {day: "2026-12-25", p: {}, om: {}});
});
test("陽明山上山：逐三小時的降雨也取士林和陽明山較高的", () => {
  const at = Date.parse("2026-12-22T07:00:00+08:00"), run = (hill, town) => { const D = structuredClone(F);
    for (const [id, v] of [["E028", hill], ["6301100", town]]) for (const t of [D.P[id].h, D.P[id].w]) t["降雨機率"] = t["降雨機率"].replace(/\d+%/g, v + "%");
    const X = boot({DATA: D, MM: null, NOW: null, TUNE: {rkBike: 1.2, rkHike: 1.1, nopScale: 1, gScale: 1}, VERIFY: {p: {}, o: {}, w: {}}}, at), one = (m, k) => X.score(X.PLACES[m].find(p => p.id === k), "2026-12-23", m).d.pop;
    return [one("bike", "up"), one("hike", "qx")]; };
  assert.deepEqual(run(10, 90), [90, 10]); assert.deepEqual(run(90, 10), [90, 90]); assert.deepEqual(run(20, 20), [20, 20]); // 七星山只看陽明山，不能跟著變
});
test("最上面講哪幾天：平常講週末，連假講整段", () => {
  const X = boot(JSON.parse(fs.readFileSync(new URL("./fixture-screen.json", import.meta.url), "utf8")), Date.parse("2026-12-23T09:10:00+08:00"));
  const go = b => { return X.goalDays(Array.from({length: 7}, (_, i) => X.addDay(b, i)).slice(0, X.colN(b))).map(x => +x.slice(5, 7) + "/" + +x.slice(8)).join(" "); };
  // 氣象署一次給七天。[從哪天看, 講哪幾天, 連假叫什麼]。2027 年各種排法：接週五、接週一、春節一週、前後都補、單獨放一天
  for (const [b, want, name] of [["2026-12-28", "1/1 1/2 1/3", "元旦"], ["2027-01-01", "1/1 1/2 1/3", "元旦"], ["2027-01-02", "1/2 1/3", "元旦"], ["2027-01-03", "1/3", "元旦"], ["2027-01-04", "1/9 1/10"],
    ["2027-02-01", "2/4 2/5 2/6 2/7", "春節"], ["2027-02-02", "2/4 2/5 2/6 2/7 2/8", "春節"], ["2027-02-04", "2/4 2/5 2/6 2/7 2/8 2/9 2/10", "春節"], ["2027-02-05", "2/5 2/6 2/7 2/8 2/9 2/10", "春節"], ["2027-02-10", "2/10", "春節"], ["2027-02-11", "2/13 2/14"], ["2027-02-22", "2/27 2/28", "228"], ["2027-02-23", "2/27 2/28 3/1", "228"], ["2027-02-28", "2/28 3/1", "228"], ["2027-03-01", "3/1", "228"],
    ["2027-03-31", "4/3 4/4 4/5 4/6", "清明節"], ["2027-04-26", "4/30 5/1 5/2", "勞動節"], ["2027-06-07", "6/12 6/13"], ["2027-06-09", "6/12 6/13"], ["2027-09-28", "10/2 10/3"], ["2027-10-08", "10/9 10/10 10/11", "國慶"], ["2027-10-20", "10/23 10/24 10/25", "光復節"], ["2027-12-23", "12/24 12/25 12/26", "行憲紀念日"], ["2027-12-29", "12/31 1/1 1/2", "元旦"]]) {
    assert.equal(go(b), want, b); const h = X.holOf(b); assert.equal(h ? h.name : undefined, name, b + " 叫什麼"); }
});
test("12 月還沒補明年的放假日要提醒", () => {
  const X = boot(JSON.parse(fs.readFileSync(new URL("./fixture-screen.json", import.meta.url), "utf8"))), n = (d, O = X.OFFDAY) => offdayLate(O, d).length;
  assert.equal(n("2026-12-27"), 0); assert.equal(n("2027-11-28"), 0); assert.equal(n("2027-12-05", {"2027-12-31": "元旦補假"}), 1); assert.equal(n("2027-12-05", {"2027-12-31": "元旦補假", "2028-02-28": "228"}), 0);
});
// 2027-01-01 使用者：下午打開，今天只剩一格。換新預報時要把早上的時段留下來
test("換版留下今天早上的時段", () => {
  const h = (d, t, wx, pop) => ({"日期": `日期 ${d}`, "時間": `時間 ${t}`, "天氣狀況": `天氣狀況 ${wx.map(x => "天氣圖示，" + x).join(" ")}`, "降雨機率": `降雨機率 ${pop.join(" ")}`});
  // 昨天傍晚那份：昨天 18、21 時，今天 0–18 時
  const a = keepEarly({P: {A: {h: h("12/31 星期四 1/1 星期五", "18:00 19:00", ["陰", "陰", "晴", "晴", "雨", "雨", "多雲", "多雲", "晴"], ["0%", "0%", "0%", "0%", "70%", "70%", "20%", "20%", "-"])}}}, "2027-01-01");
  assert.deepEqual(a, {day: "2027-01-01", P: {A: {3: ["晴", 0], 6: ["雨", 70], 9: ["雨", 70], 12: ["多雲", 20], 15: ["多雲", 20], 18: ["晴", null]}}});
  // 早上那份蓋過昨天的；中午再換版時 6 時那格還在
  const b = keepEarly({early: a, P: {A: {h: h("1/1 星期五", "06:00", ["陰", "陰", "陰", "陰"], ["30%", "30%", "20%", "20%"])}}}, "2027-01-01");
  const c = keepEarly({early: b, P: {A: {h: h("1/1 星期五", "13:00", ["晴", "晴"], ["0%", "0%"])}}}, "2027-01-01");
  assert.deepEqual(c.P.A, {3: ["晴", 0], 6: ["陰", 30], 9: ["陰", 30], 12: ["晴", 0], 15: ["晴", 0], 18: ["晴", null]});
  // 過了半夜：昨天的丟掉
  assert.deepEqual(keepEarly({early: c, P: {}}, "2027-01-02"), {day: "2027-01-02", P: {}});
});
