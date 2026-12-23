// 回頭對答案：過去 60 天「前一天到前三天的模式預報」對上氣象署測站實測。只看預報準不準，不改分數。
// 手動跑，不進排程：node scripts/backtest.mjs。不用授權碼。
// 模式預報來自 Open-Meteo 的歷史預報；實測來自氣象署 CODiS 公開網站（不是正式 API，改版就可能抓不到）。
// 沒比到的：氣象署降雨機率（沒有歷史檔）、好不好去的分數。
import {addDays, taipei} from "./lib/util.mjs";
import {GRID} from "./lib/places.mjs";
const DAYS = 60, WET = 1, today = taipei(Date.now()).iso;
const ST = {"466930": ["竹子湖", "ym", "cwb"], "466910": ["鞍部", "ym", "cwb"], "466920": ["臺北", "tpe", "cwb"], "C0A9C0": ["天母", "tpe", "auto_C0"]};
const BFT = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7], bft = v => BFT.filter(x => v >= x).length;
const day = t => +t.slice(11, 13) >= 9 && +t.slice(11, 13) <= 18; // 每格記的是前 1 小時，合起來就是 08–18 時
const sum = a => a.reduce((x, y) => x + y, 0), pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "－";

const obs = {}, q = Object.keys(ST).flatMap(s => Array.from({length: DAYS}, (_, i) => [s, addDays(today, -1 - i)])); let miss = 0;
await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) { const [s, d] = q.shift();
  try { const r = await fetch("https://codis.cwa.gov.tw/api/station", {method: "POST", signal: AbortSignal.timeout(15000), body: new URLSearchParams({date: `${d}T00:00:00.000+08:00`, type: "report_date", stn_ID: s, stn_type: ST[s][2], more: "", start: `${d}T00:00:00`, end: `${d}T23:59:59`, item: ""})});
    obs[`${s} ${d}`] = (await r.json()).data[0].dts.filter(x => day(x.DataTime)); } catch { miss++; } } }));
const L = [1, 2, 3], keys = ["ym", "tpe"], v = L.flatMap(l => [`precipitation_previous_day${l}`, `wind_gusts_10m_previous_day${l}`]);
const res = await fetch(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${keys.map(k => GRID[k][0])}&longitude=${keys.map(k => GRID[k][1])}&hourly=${v}&past_days=${DAYS + 1}&forecast_days=1&timezone=Asia%2FTaipei&wind_speed_unit=ms`, {signal: AbortSignal.timeout(30000)});
if (!res.ok) throw new Error(`歷史預報抓不到：${res.status}`);
const M = await res.json(), rows = [];
for (const [k, R] of Object.entries(obs)) { const [s, d] = k.split(" "), H = M[keys.indexOf(ST[s][1])].hourly;
  // -9.8 是雨跡，當 0；其他負值是缺測
  const p = R.map(x => x.Precipitation?.Accumulation).filter(x => x != null && (x >= 0 || x === -9.8)).map(x => Math.max(0, x)), g = R.map(x => x.PeakGust?.Maximum).filter(x => x != null && x >= 0);
  if (p.length < 8) continue;
  const ix = H.time.flatMap((t, i) => t.startsWith(d) && day(t) ? [i] : []);
  for (const l of L) { const a = ix.map(i => H[`precipitation_previous_day${l}`][i]), b = ix.map(i => H[`wind_gusts_10m_previous_day${l}`][i]); if (!a.length || a.some(x => x == null)) continue;
    rows.push({s, l, say: sum(a) >= WET, wet: sum(p) >= WET, gd: g.length >= 8 && b.every(x => x != null) ? bft(Math.max(...b)) - bft(Math.max(...g)) : null}); } }
const line = R => { const n = f => R.filter(f).length, g = R.filter(r => r.gd != null);
  return `${R.length} 次，猜對 ${pct(n(r => r.say === r.wet), R.length)}（全猜不會下 ${pct(n(r => !r.wet), R.length)}）；說會下 ${n(r => r.say)} 次沒下 ${n(r => r.say && !r.wet)}；說不會下 ${n(r => !r.say)} 次卻下 ${n(r => !r.say && r.wet)}；陣風平均差 ${g.length ? (sum(g.map(r => r.gd)) / g.length).toFixed(1) : "－"} 級、差 1 級內 ${pct(g.filter(r => Math.abs(r.gd) <= 1).length, g.length)}`; };
console.log(`${addDays(today, -DAYS)} 到 ${addDays(today, -1)}，08–18 時合計 ${WET} mm 以上算下雨；實測沒抓到 ${miss} 天次`);
for (const l of L) { console.log(`提前 ${l} 天：${line(rows.filter(r => r.l === l))}`); for (const s in ST) console.log(`  ${ST[s][0]}：${line(rows.filter(r => r.l === l && r.s === s))}`); }
if (miss > DAYS * 0.4) { console.log("實測缺太多，數字不能用"); process.exit(1); }
