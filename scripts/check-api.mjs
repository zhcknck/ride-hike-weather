// 驗收用：隨機抽 20 個數字（溫度、降雨機率、風級），拿 data/forecast.json 對氣象署 API 原始回應。
// 故意不用 lib/forecast.mjs 的轉換，免得同一個錯兩邊一起錯。先跑「抓預報」再馬上跑這支。
import {readData, cwa, cwaFile} from "./lib/util.mjs";
import {TOWNS, PARK} from "./lib/places.mjs";
const F = readData("forecast"), pool = [], cells = s => s.trim().split(/\s+/).slice(1);
const hour = s => String(s).slice(0, 13).replace(" ", "T");
for (const g of [...Object.values(TOWNS).map(t => ({...t, items: Object.entries(t.list)})), {...PARK, items: [[PARK.id, PARK.match]]}]) {
  const [a, b] = await Promise.all([g.d3, g.wk].map(g.file ? cwaFile : id => cwa(id)));
  for (const [id, want] of g.items) { const at = r => r.Locations[0].Location.find(l => want instanceof RegExp ? want.test(l.LocationName) : l.LocationName === want);
    const raw = (l, el, f) => new Map(l.WeatherElement.find(e => e.ElementName === el).Time.map(t => [hour(t.StartTime || t.DataTime), t.ElementValue[0][f]]));
    const {h, w} = F.P[id], [mo, d] = h["日期"].match(/(\d+)\/(\d+)/).slice(1).map(Number); let ms = Date.UTC(F.year, mo - 1, d), prev = -1;
    const T = raw(at(a), "溫度", "Temperature"), te = cells(h["溫度"]);
    const first = +cells(h["時間"])[0].slice(0, 2);
    cells(h["時間"]).forEach((t, i) => { const x = +t.slice(0, 2); if (x < prev) ms += 864e5; prev = x; pool.push(["溫度", id, new Date(ms + x * 36e5).toISOString().slice(0, 13), te[i], T]); });
    const base = Date.UTC(F.year, mo - 1, d) + Math.floor(first / 3) * 3 * 36e5, P = raw(at(a), "3小時降雨機率", "ProbabilityOfPrecipitation"), W = raw(at(a), "風速", "BeaufortScale");
    cells(h["降雨機率"]).forEach((v, i) => { const k = new Date(base + i * 108e5).toISOString().slice(0, 13); pool.push(["降雨機率", id, k, v, P], ["風級", id, k, cells(h["蒲福風級"])[i], W]); });
    const X = raw(at(b), "最高溫度", "MaxTemperature"), D0 = w["日期"].match(/(\d+)\/(\d+)/), dd = Date.UTC(F.year, +D0[1] - 1, +D0[2]);
    cells(w["最高溫"]).forEach((v, i) => pool.push(["一週最高溫", id, new Date(dd + (6 + 12 * i) * 36e5).toISOString().slice(0, 13), v, X])); }
}
const kinds = ["溫度", "降雨機率", "風級", "一週最高溫"], num = v => (String(v).match(/\d+|-\d+/) || ["-"])[0]; let ok = 0, n = 0;
for (let i = 0; n < 20 && i < 2000; i++) { const L = pool.filter(p => p[0] === kinds[n % 4]), [k, id, t, v, M] = L[Math.floor(Math.random() * L.length)]; if (!M.has(t)) continue;
  const r = M.get(t), same = num(v) === num(r); n++; ok += same; console.log(`${same ? "一致" : "不同"} ${k} ${id} ${t}時 頁面 ${v} API ${r}`); }
console.log(`${ok}/${n} 一致`); process.exit(ok === 20 ? 0 : 1);
