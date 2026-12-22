// 把 data/forecast.json 的表反組成官方規格的 API JSON，再轉回來，要和原表一字不差。
import test from "node:test"; import assert from "node:assert/strict"; import fs from "fs";
import {table3h, tableWeek, findLocation} from "../scripts/lib/forecast.mjs";
import {rain, wind, visibility, stations, nextWord, mm} from "../scripts/lib/observe.mjs";
import {warnNames, coldNames} from "../scripts/lib/warn.mjs"; import {adjust} from "../scripts/lib/tune.mjs"; import {prune} from "../scripts/lib/verify.mjs"; import {addDays} from "../scripts/lib/util.mjs";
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
  const T = {rkBike: 1.5, rkHike: 1.1, nopScale: 1, gScale: 1, note: ""}, z = {dry: 0, dryButWet: 0, wet: 0, wetButDry: 0}, S = o => ({weekends: ["a", "b", "c"], bike: {pop: z}, hike: {pop: z}, nopAll: z, gustAll: {gustN: 0, gustBias: null}, ...o});
  assert.deepEqual(adjust(T, S({}), "2026-12-27").changes, []);
  const r = adjust(T, S({nopAll: {dry: 10, dryButWet: 1, wet: 20, wetButDry: 15}, gustAll: {gustN: 30, gustBias: -1.4}}), "2026-12-27");
  assert.equal(r.T.nopScale, 0.9); assert.equal(r.T.gScale, 1.1); assert.match(r.T.note, /1\.0→0\.9/);
  assert.deepEqual(adjust(r.T, S({gustAll: {gustN: 30, gustBias: 2}}), "2027-01-17").changes, []);
  assert.equal(adjust(r.T, S({gustAll: {gustN: 30, gustBias: 2}}), "2027-01-24").T.gScale, 1);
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
