// 評分、文字、版面：從原本的單頁原封不動搬過來，只有「資料從哪來」和鏡頭／雷達的說法改掉。
// 瀏覽器（loader.js）和 node（scripts/lib/engine.mjs）跑的是同一份，對帳和頁面的分數才會一致。
function bootWeather({DATA, MM, NOW, TUNE, VERIFY}){
const WD = "日一二三四五六";
const lvOf = s => s >= 85 ? 0 : s >= 70 ? 1 : s >= 50 ? 2 : s >= 20 ? 3 : 4;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const mx = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);
const mn = (a, b) => a == null ? b : b == null ? a : Math.min(a, b);
// 台北時間的「現在」；測試時可設 window.__T
// FZ：天黑後看「今天」時，把時鐘停在日落前一刻（見 asDay）；realMs 永遠是真的現在
let FZ = null;
const realMs = () => (typeof window !== "undefined" && window.__T) || Date.now(), nowMs = () => FZ ?? realMs();
const tp = ms => { const d = new Date(ms + 8 * 3600e3); return {iso: `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`, h: d.getUTCHours() + d.getUTCMinutes() / 60}; };
const dobj = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDay = (iso, n) => { const d = dobj(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wdn = iso => "週" + WD[dobj(iso).getUTCDay()];
const md = iso => { const [, m, d] = iso.split("-").map(Number); return `${m}/${d}`; };

// ---- 解析氣象署表格列（逐字貼上的文字） ----
const cells = s => String(s || "").trim().split(/\s+/).slice(1);
const num = c => { if (c == null) return null; const m = String(c).match(/-?\d+/); return m ? Number(m[0]) : null; };
const pop = c => c == null || !/\d/.test(c) ? null : num(c);
const wind = c => c == null ? null : /≤\s*1/.test(c) ? 1 : num(c);
const wxc = c => String(c || "").replace(/^天氣圖示，?/, "");
const ASOF = (() => { const m = String(DATA.time).match(/(\d+)\/(\d+)\s*\(.\)\s*(\d+):(\d+)/); if (!m) return null;
  const y = DATA.year, iso = `${y}-${pad(m[1])}-${pad(m[2])}`; return {iso, ms: Date.UTC(y, m[1] - 1, m[2], m[3] - 8, m[4])}; })();
const isoOf = (mo, d) => { const y0 = ASOF ? Number(ASOF.iso.slice(0, 4)) : DATA.year, m0 = ASOF ? Number(ASOF.iso.slice(5, 7)) : mo;
  const y = mo < m0 - 6 ? y0 + 1 : mo > m0 + 6 ? y0 - 1 : y0; return `${y}-${pad(mo)}-${pad(d)}`; };
function parseWeek(w){
  if (!w) return null;
  const ds = [...String(w["日期"] || "").matchAll(/(\d+)\/(\d+)/g)].map(m => isoOf(+m[1], +m[2]));
  const R = k => cells(w[k]);
  const wx = R("天氣狀況").map(wxc), mx_ = R("最高溫").map(num), mn_ = R("最低溫").map(num), pp = R("降雨機率").map(pop),
    ax = R("體感最高溫").map(num), an = R("體感最低溫").map(num), wd = R("蒲福風級").map(wind);
  if (!ds.length || wx.length < ds.length * 2) return null;
  const out = {};
  ds.forEach((iso, i) => { const a = 2 * i, b = 2 * i + 1;
    out[iso] = {wx: [wx[a], wx[b]], max: [mx_[a], mx_[b]], min: [mn_[a], mn_[b]], pop: [pp[a] ?? null, pp[b] ?? null],
      amax: [ax[a], ax[b]], amin: [an[a], an[b]], wind: [wd[a], wd[b]]}; });
  return out;
}
// 逐三小時：25 格天氣/降雨/風，對齊 00/03/…/21；溫度取時段開頭那一格
function parse3h(h){
  if (!h) return null;
  const ds = [...String(h["日期"] || "").matchAll(/(\d+)\/(\d+)/g)].map(m => isoOf(+m[1], +m[2]));
  const tm = cells(h["時間"]), te = cells(h["溫度"]).map(num), fe = cells(h["體感溫度"]).map(num);
  const wx = cells(h["天氣狀況"]).map(wxc), pp = cells(h["降雨機率"]).map(pop), wd = cells(h["蒲福風級"]).map(wind);
  if (!ds.length || !tm.length || tm.length !== te.length || wx.length !== pp.length || pp.length !== wd.length || !pp.length) return null;
  let day = ds[0], prev = -1; const T = {};
  tm.forEach((t, i) => { const hh = num(t); if (hh < prev) day = addDay(day, 1); prev = hh; const k = `${day} ${hh}`; if (!(k in T)) T[k] = [te[i], fe[i]]; });
  const h0 = num(tm[0]), base = Math.floor(h0 / 3) * 3, out = {};
  pp.forEach((p, k) => { const H = base + 3 * k, iso = addDay(ds[0], Math.floor(H / 24)), hh = H % 24;
    const t = T[`${iso} ${hh}`] || (k === 0 ? T[`${ds[0]} ${h0}`] : null) || [null, null];
    (out[iso] = out[iso] || []).push({h: hh, from: k === 0 ? h0 : hh, wx: wx[k], pop: p, wind: wd[k], t: t[0], at: t[1]}); });
  return out;
}
const SRC = {};
for (const [id, v] of Object.entries(DATA.P)) SRC[id] = {w: parseWeek(v.w), h: parse3h(v.h)};
// 每個地點的氣象署資料是哪天抓的：一週表第一天就是抓的那天（某地抓不到時，排程會保留它的舊資料）
const srcDay = id => String(id).split("+").map(i => SRC[i] && SRC[i].w ? Object.keys(SRC[i].w).sort()[0] : null).filter(Boolean).sort()[0] || null;
const daysBetween = (a, b) => Math.round((dobj(b) - dobj(a)) / 864e5);
// 一條路線經過好幾個行政區：降雨機率和風取最高，溫度看第一個區，天氣描述哪一區有雨就用哪一區的
const rainy = a => a.find(x => /雨/.test(x || "")) ?? a[0];
const mxAll = a => a.reduce((x, y) => mx(x, y), null);
function mergeSrc(ids){
  const k = ids.join("+"); if (SRC[k]) return k;
  const S = ids.map(i => SRC[i]).filter(Boolean), m = S[0], out = {w: null, h: null}; SRC[k] = out; if (!m) return k;
  if (m.w) { out.w = {}; for (const [iso, x] of Object.entries(m.w)) { const o = S.map(v => v.w && v.w[iso]).filter(Boolean);
    out.w[iso] = {...x, wx: [0, 1].map(j => rainy(o.map(y => y.wx[j]))), pop: [0, 1].map(j => mxAll(o.map(y => y.pop[j]))), wind: [0, 1].map(j => mxAll(o.map(y => y.wind[j])))}; } }
  if (m.h) { out.h = {}; for (const [iso, b] of Object.entries(m.h)) out.h[iso] = b.map(x => { const o = S.map(v => v.h && v.h[iso] && v.h[iso].find(y => y.h === x.h)).filter(Boolean);
    return {...x, wx: rainy(o.map(y => y.wx)), pop: mxAll(o.map(y => y.pop)), wind: mxAll(o.map(y => y.wind))}; }); }
  return k;
}
// 有起點區（base）的路線：逐三小時的降雨也取兩邊較高的，跟一週表一樣；風和溫度照原本的（2026-12-24 使用者同意）
const HB = {};
function hourOf(P){
  const h = SRC[P.src] && SRC[P.src].h, g = P.base && SRC[P.base] && SRC[P.base].h; if (!h || !g) return h;
  return HB[P.id] = HB[P.id] || Object.fromEntries(Object.entries(h).map(([iso, b]) => [iso, b.map(x => { const y = (g[iso] || []).find(z => z.h === x.h); return y ? {...x, wx: rainy([x.wx, y.wx]), pop: mx(x.pop, y.pop)} : x; })]));
}
// Open-Meteo 多個格點：每格雨量和陣風取最大
function mergeOm(keys){
  const G = DATA.om && DATA.om.g, k = keys.join("+"); if (!G || G[k]) return k;
  const S = keys.map(x => G[x]).filter(Boolean); if (!S.length) return k;
  G[k] = {p: S[0].p.map((_, i) => Math.max(...S.map(v => v.p[i] ?? 0))), g: S[0].g.map((_, i) => Math.max(...S.map(v => v.g[i] ?? 0)))};
  return k;
}

// ---- 日出日落（NOAA 公式，台北時間） ----
function sun(iso, lat, lon){
  const rad = Math.PI / 180, d = dobj(iso), n = Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (n - 1 + 0.5);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec)) / rad;
  const r = (720 - 4 * (lon + ha) - eq) / 60 + 8, s = (720 - 4 * (lon - ha) - eq) / 60 + 8;
  return [r, s];
}
// 今天的白天過完了。分數只看還沒過的時段，天黑後沒有時段可看，所以停在日落前那一刻算，晚上的雨也不能算到白天頭上（2027-01-01 使用者：時間過了也要看得到）
const isDark = (P, iso) => { const t = tp(realMs()); return iso === t.iso && t.h >= sun(iso, ...P.ll)[1]; };
function asDay(P, iso, f){
  if (FZ != null || !isDark(P, iso)) return f();
  const o = NOW; FZ = dobj(iso).getTime() + (sun(iso, ...P.ll)[1] - 8.02) * 36e5; NOW = null;
  try { return f(); } finally { FZ = null; NOW = o; }
}
const hm = x => { const m = Math.round(x * 60); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

// ---- Open-Meteo 逐三小時雨量（mm）和陣風（m/s） ----
const BFT = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
const bft = v => v == null ? null : BFT.filter(x => v >= x).length;
// ---- 風的白話（只管給人看的字，不影響分數；2026-12-26 使用者：「陣風五級根本不知道大不大」）----
// 先寫大不大，旁邊括號寫幾級（2027-01-01 使用者：「有點大那些旁邊括號幾級」）。GW：陣風大不大；AW：平均風大不大（和扣分同一把尺）；TW：時段表的短字；KR：那個大小的時速；FEEL：騎起來、走起來怎樣
const GW = b => b == null ? "風查不到" : b <= 3 ? "風小" : ["有點風", "風有點大", "風大", "風很大", "強風"][b - 4] || "危險強風";
const avgLv = w => w <= 2 ? w : w === 3 ? 4 : w + 2, AW = w => GW(w == null ? null : avgLv(w));
const TW = b => b <= 3 ? "小" : ["有一點", "有點大", "大", "很大", "強風"][b - 4] || "危險";
const KR = ["不到 2", "2–5", "6–11", "12–19", "20–28", "29–38", "39–49", "50–61", "62–74", "75–88", "89–102", "103–117", "118 以上"];
// 時速跟著那個大小的範圍走，不會寫「風很大、時速 62」
const kmh = v => { const k = Math.round(v * 3.6), [a, z] = KR[bft(v)].split("–"); return z ? Math.min(+z, Math.max(+a, k)) : k; };
// 帶級數的寫法：陣風「風大（6級）」，平均風「風大（平均4級）」
const GWL = b => `${GW(b)}（${b}級）`, AWL = w => `${AW(w)}（平均${w}級）`;
const has = w => /強風/.test(w) ? "有" + w : w;
const FEEL = (b, bike) => bike ? (b <= 4 ? "" : b === 5 ? "逆風會變慢，空曠處車頭會被推一下" : b === 6 ? "逆風很吃力，車身會晃" : b === 7 ? "很難騎直線" : "會被吹倒，別騎")
  : b <= 5 ? "" : b === 6 ? "大樹枝會搖，帽子會被吹走" : b === 7 ? "逆風走路很費力" : b === 8 ? "稜線上很難往前走" : "稜線上站不穩，別去";
const WARNG = bike => `陣風可能強到${bike ? "會吹倒車" : "很難往前走"}（8級）`;
// 扣分清單 r.L 裡的字還留著級數（別的程式要靠它認），畫面上列出來時換成白話
const plainWhy = (t, d) => t
  .replace(/^陣風 (\d+) 級（(.+ )實測）$/, (_, b, o) => `${GW(+b)}（${b}級，${o}實測陣風，時速 ${KR[b]} 公里）`)
  .replace(/^陣風 (\d+) 級（\d+ m\/s/, (_, b) => `${GW(+b)}（${b}級，陣風約時速 ${kmh(d.gust)} 公里`)
  .replace(/^風 (\d+) 級$/, (_, b) => `${AW(+b)}（平均${b}級，氣象署說時速 ${KR[b]} 公里）`)
  .replace(/氣象署預報風 (\d+) 級/, (_, b) => `氣象署說${AW(+b)}、平均${b}級`)
  .replace(/最近 \d+ 天模式陣風平均(多|少)估 [\d.]+ 級/, (_, x) => `這裡最近常常估得太${x === "多" ? "大" : "小"}`)
  .replace(/實測風 (\d+) 級、陣風 (\d+) 級/, (_, w, g) => +g >= avgLv(+w) ? `實測${GW(+g)}、${g}級` : `實測${AW(+w)}、平均${w}級`)
  .replace(/實測陣風 (\d+) 級/, (_, b) => `實測${GW(+b)}、${b}級`).replace(/實測風 (\d+) 級/, (_, b) => `實測${AW(+b)}、平均${b}級`)
  .replace("陣風可能到 8 級", "陣風可能到 8級、時速 62 公里以上").replace("不打折", "照扣");
function omDay(P, iso){
  const O = DATA.om, G = O && O.g && P.om && O.g[P.om]; if (!G || !O.start) return null;
  const off = Math.round((dobj(iso) - dobj(O.start.slice(0, 10))) / 864e5), h0 = Number(O.start.slice(11, 13)) || 0, out = [];
  // Open-Meteo 3 小時一格：雨量是「前 3 小時」的合計（例如 09 時那格是 06–09 時的雨），陣風、濕度是那個時間點的值。
  // 這裡每格代表 h 到 h+3 時，所以雨量拿下一格（2026-12-21 稽核修正：原本整個早了 3 小時）
  for (let k = 0; k < G.p.length; k++) { const H = h0 + 3 * k, d = Math.floor(H / 24); if (d === off) out.push({h: H % 24, p: k + 1 < G.p.length ? G.p[k + 1] : null, g: G.g[k], f: G.f ? G.f[k] : null}); }
  return out.length ? out : null;
}
const sum = a => Math.round(a.reduce((s, x) => s + (x.p || 0), 0) * 10) / 10;
// 白天（可再限縮到 a–z 時）的雨量合計和最大陣風
function omSpan(P, iso, a, z){
  const o = omDay(P, iso); if (!o) return null;
  const [sr, ss] = sun(iso, ...P.ll), t0 = tp(nowMs()), from = iso === t0.iso ? t0.h : 0;
  const lo = Math.max(sr, from, a ?? 0), hi = Math.min(ss, z ?? 24), v = o.filter(x => x.h + 3 > lo && x.h < hi);
  if (!v.length) return null;
  return {mm: sum(v), g: Math.max(...v.map(x => x.g)), n: v.length};
}
// 換新預報後就沒有昨天的資料：昨晚的用換版時留下來的（DATA.last，2026-12-24 使用者同意補進分數）
const lastOf = (f, key, iso) => DATA.last && DATA.last.day === iso && key ? String(key).split("+").reduce((m, k) => mx(m, DATA.last[f][k]), null) : null;
// 前一晚 18 時到當天 6 時的雨量
function omNight(P, iso){
  const prev = addDay(iso, -1), a = omDay(P, prev), b = omDay(P, iso), l = a ? null : lastOf("om", P.om, prev); if (!b || !a && l == null) return null;
  if (!a) return Math.round((l + sum(b.filter(x => x.h < 6))) * 10) / 10;
  return sum(a.filter(x => x.h >= 18).concat(b.filter(x => x.h < 6)));
}

// ---- 出門小幫手（不算分，2026-12-21 加）----
// 風向：Open-Meteo 10 公尺平均風 w（m/s）、風向 d（度，風從哪來）。2026-12-22 起每日排程才抓，沒有就不顯示
const DIR8 = ["北", "東北", "東", "東南", "南", "西南", "西", "西北"];
function windDir(P, iso){
  const O = DATA.om, G0 = O && O.g, k = G0 && P.wg && G0[P.wg] && G0[P.wg].d ? P.wg : G0 && G0.tpe && G0.tpe.d ? "tpe" : null;
  if (!k || !O.start) return null; const G = G0[k]; if (!G.w || !G.d) return null;
  const off = daysBetween(O.start.slice(0, 10), iso), h0 = Number(O.start.slice(11, 13)) || 0;
  const [sr, ss] = sun(iso, ...P.ll), t0 = tp(nowMs()), from = iso === t0.iso ? t0.h : 0;
  let u = 0, v = 0, s = 0, n = 0;
  for (let i = 0; i < G.d.length; i++) { const H = h0 + 3 * i, h = H % 24; if (Math.floor(H / 24) !== off || !(h + 3 > Math.max(sr, from) && h < ss)) continue;
    const w = G.w[i], d = G.d[i]; if (w == null || d == null) continue;
    u += w * Math.sin(d * Math.PI / 180); v += w * Math.cos(d * Math.PI / 180); s += w; n++; }
  if (!n) return null;
  const deg = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360, spd = s / n;
  return {deg, spd, b: bft(spd), name: DIR8[Math.round(deg / 45) % 8] + "風", mix: s > 0 && Math.hypot(u, v) / s < 0.5};
}
// 河濱路線去程大致方向 P.dir（度）：風從前面來就是逆風
function headwind(P, iso){
  if (P.dir == null) return null; const w = windDir(P, iso); if (!w) return null;
  const to = P.name.split("→").pop(), c = Math.cos((w.deg - P.dir) * Math.PI / 180), wt = `${w.name}，${AWL(w.b)}`;
  if (w.b <= 2) return {...w, t: `${w.mix ? `風向不定，${AWL(w.b)}` : wt}，來回差不多`, sh: "風小，來回差不多", lv: 0};
  if (w.mix) return {...w, t: `${AWL(w.b)}，風向一天裡會變，去回都可能碰到逆風`, sh: `${AW(w.b)}，風向會變`, lv: 1};
  if (Math.abs(c) < 0.4) return {...w, t: `${wt}，河堤上主要是側風，${w.b >= 4 ? "握穩把手" : "影響不大"}`, sh: `側風（${AW(w.b)}）`, lv: w.b >= 4 ? 1 : 0};
  if (c > 0) return {...w, t: `${wt}，去${to}逆風、回程順風：出去慢慢騎，回來輕鬆`, sh: `去程逆風、回程順風（${AW(w.b)}）`, lv: 0};
  return {...w, t: `${wt}，去${to}順風、回程逆風：去程別騎太快，留體力回來`, sh: `回程逆風（${AW(w.b)}）`, lv: w.b >= 4 ? 2 : 1, back: w.b >= 4};
}
// 某個 3 小時格的風對去程是逆、順還是側；2 級以下算風小；查不到是 null。和 headwind 用同一組門檻
function legWind(P, iso, h){
  const O = DATA.om, G0 = O && O.g; if (P.dir == null || !G0 || !O.start) return null;
  const G = P.wg && G0[P.wg] && G0[P.wg].d ? G0[P.wg] : G0.tpe; if (!G || !G.w || !G.d) return null;
  const i = (daysBetween(O.start.slice(0, 10), iso) * 24 + Math.floor(h / 3) * 3 - (Number(O.start.slice(11, 13)) || 0)) / 3, w = G.w[i], d = G.d[i];
  if (w == null || d == null) return null;
  if (bft(w) <= 2) return "小";
  const c = Math.cos((d - P.dir) * Math.PI / 180); return Math.abs(c) < 0.4 ? "側風" : c > 0 ? "去逆" : "去順";
}
// 天黑前回來：日落減來回時間（爬山再留半小時，林間比較早暗）；騎車回程逆風 4 級以上多算半小時
// 來回幾小時：每個人快慢不同，可以在頁面上自己調（存在手機裡），只影響幾點出門和最晚出發，不影響分數
const rtOf = P => myRt[P.id] ?? P.rt;
function lastGo(P, iso, mode){
  if (!P.rt) return null; const bike = mode === "bike", [, ss] = sun(iso, ...P.ll), hw = bike ? headwind(P, iso) : null, rt = rtOf(P) + (hw && hw.back ? 0.5 : 0);
  const t = Math.floor((ss - rt - (bike ? 0 : 0.5)) * 6) / 6, t0 = tp(nowMs()), hrs = x => (x % 1 ? x.toFixed(1) : String(x)) + " 小時";
  return {t, rt, hm: hm(t), late: iso === t0.iso && t0.h > t,
    txt: bike ? `天黑前騎回士林：最晚 ${hm(t)} 出發（來回約 ${hrs(rt)}${hw && hw.back ? "，回程逆風多算半小時" : ""}）` : `天黑前下山：最晚 ${hm(t)} 從登山口出發（來回約 ${hrs(rt)}，日落前留半小時）`};
}
// 山頂展望：陽明山的山先看 900 百帕濕度（約七星山頂高）估山頂在不在雲裡，其他看氣象署天氣晴／多雲／陰；不含空汙
function viewOf(P, iso, words, sure){
  const [sr, ss] = sun(iso, ...P.ll), t0 = tp(nowMs()), lo = Math.max(sr, iso === t0.iso ? t0.h : 0);
  if (P.hi) { const o = (omDay(P, iso) || []).filter(x => x.h + 3 > lo && x.h < ss && x.f != null);
    if (o.length) { const n97 = o.filter(x => x.f >= 97).length, n90 = o.filter(x => x.f >= 90).length;
      if (n97 * 2 >= o.length) return {lv: 2, t: "山頂多半在雲裡，看不到風景", sh: "山頂在雲裡"};
      if (n90 * 2 >= o.length || n97) return {lv: 1, t: "山頂雲多，有時看得到、有時被雲蓋住", sh: "山頂雲多"}; } }
  // 和時段表用同一份字，不然表上寫「多雲」、這裡寫「天氣晴」
  const W = words.filter(x => /晴|雲|陰|霧/.test(x) || isRain(x)), rn = W.filter(x => isRain(x) && x !== "零星雨").length;
  if (!W.length) return null;
  // 只飄一點點，不能說成看不到風景
  if (!rn && W.includes("零星雨")) return {lv: 1, t: "可能飄點雨，看不看得到要碰運氣"};
  // 「沒雨」的格子也要算進去，不然四格只有一格雨也會變成整天有雨
  if (rn * 2 >= words.filter(x => x !== "–").length) return {lv: 2, t: sure ? "有雨，看不到什麼風景" : "可能下雨，多半看不到風景"};
  if (rn) return {lv: 1, t: sure ? "有時有雨，看不看得到要碰運氣" : "有時可能下雨，看不看得到要碰運氣"};
  const sn = W.filter(x => /晴/.test(x)).length, ov = W.filter(x => /陰/.test(x)).length;
  if (sn * 2 >= W.length) return {lv: 0, t: "天氣晴，看得遠"};
  if (ov * 2 > W.length) return {lv: 2, t: "陰天，遠方灰濛濛"};
  return {lv: 1, t: "多雲，看得到但不算清楚"};
}
// 有強風特報（騎車和高山）、或氣象署平均風不比模式陣風小：模式的陣風偏小，不能寫「風小」「風有點大」這種整段最大的說法
const gustLow = (P, iso, d, cells) => iso === tp(nowMs()).iso && warnToday() && /強風/.test(DATA.warn) && (mode === "bike" || P.hi) || d.wind >= 4 && d.wind >= bft(Math.max(...cells.map(c => c.g ?? 0)));
// 幾點出門最好：把來回時間當一整段，從天亮（今天從現在）試到最晚出發，每半小時一個，挑雨和陣風扣最少的（2026-12-24 使用者要的，不算分）
function goTime(P, iso, st, cells, r){
  const g = lastGo(P, iso, mode); if (!g || g.late) return null;
  const bike = mode === "bike", t0 = tp(nowMs()), now = iso === t0.iso, rn = now ? rainNow(P) : null, all = [];
  // 正在下就 1 小時後再算、前一晚下過雨騎車 10 點後再算：和最穩時段同一套
  const lo = Math.max(sun(iso, ...P.ll)[0], now ? t0.h + (rn && rn.p >= 80 ? 1 : 0) : 0, bike && prevWet(P, iso) ? 10 : 0);
  const pct = c => /%/.test(c.r || "") ? parseInt(c.r) : c.r === "在下" || c.r === "會下" ? 80 : c.r === "剛停" || c.r === "可能下" ? 50 : null;
  for (let s = Math.ceil(lo * 2) / 2; s <= g.t; s += 0.5) { const e = s + g.rt, v = cells.filter(c => c.to > s && c.h < e);
    if (!v.length || v[0].h > s || v[v.length - 1].to < Math.floor(e)) continue;
    const ps = v.map(pct).filter(x => x != null), pop = ps.length ? Math.max(...ps) : null, mm = sum(v), gu = Math.max(0, ...v.map(c => c.g ?? 0));
    const rain = Math.max(pop == null ? 0 : (pop - 10) * (bike ? TUNE.rkBike : 1.1), mm >= 2 ? (bike ? 50 : 35) : mm >= 0.3 ? (bike ? 35 : 20) : 0, 0);
    // 昨晚下過雨、今天乾：扣分說「步道早上還濕，中午後好一點」，這裡就不能叫人一早去
    const wet = s < 12 && r.L.some(([t]) => /步道早上還濕/.test(t)) ? 8 : 0;
    all.push({s, e, pop, mm, est: v.some(c => pct(c) == null), gu, cost: rain + wet + ((bike ? [[20.8, 90], [17.2, 60], [13.9, 40], [10.8, 20], [8, 5]] : [[24.5, 90], [20.8, 60], [17.2, 40], [13.9, 15]]).find(([t]) => gu >= t) || [0, 0])[1]}); }
  if (!all.length) return null;
  // 上面寫了「幾點到幾點最穩」就在那段裡面挑，塞不下整趟才放寬到有碰到的
  // 那段已經開始了就從現在算起：st.a 進位到整點，會漏掉最近的半小時
  const lb = st && now && st.h0 <= t0.h ? lo : st && st.a, inB = st && st.txt ? all.filter(x => x.s >= lb && x.e <= st.z) : [], hitB = st && st.txt ? all.filter(x => x.s < st.z && x.e > st.a) : [], L = inB.length ? inB : hitB.length ? hitB : all;
  // 逐時表 3 小時一格，差不到 3 分的當成一樣好，給一段時間而不是硬挑一個點
  const min = Math.min(...L.map(x => x.cost)); let run = [], cur = [];
  for (const x of L) { cur = x.cost <= min + 3 ? (cur.length && x.s - cur[cur.length - 1].s === 0.5 ? [...cur, x] : [x]) : []; if (cur.length > run.length) run = cur; }
  const a = run[0].s, z = run[run.length - 1].s, pops = run.map(x => x.pop).filter(x => x != null), pop = pops.length ? Math.max(...pops) : null, mm = Math.max(...run.map(x => x.mm)), gu = Math.max(...run.map(x => x.gu));
  const rainT = [pop != null ? `降雨 ${pop}%${pop ? " 以下" : ""}` : "", run.some(x => x.est) ? (mm >= 2 ? "模式估可能下雨" : mm >= 0.3 ? "模式估可能有小雨" : "模式估沒什麼雨") : ""].filter(Boolean).join("、");
  const gOk = gu && !gustLow(P, iso, r.d, cells);
  return `${a === z ? hm(a) : `${hm(a)}–${hm(z)}`} 出發${all.length === 1 ? "還來得及" : run.length === all.length ? "都差不多" : min >= 30 ? "比較好" : "最好"}，那 ${g.rt} 小時${rainT}${gOk ? `、${GWL(bft(gu))}` : ""}`;
}
// 展開裡的一小塊：騎車看逆風順風、幾點出門、最晚出發；爬山看幾點出門、最晚上山、山頂展望
function adHtml(P, iso, d, words, sure, go){
  const L = [], bike = mode === "bike", t0 = tp(nowMs());
  if (isDark(P, iso)) return "";
  // 今天來不及了就不教怎麼騎，只留「已過最晚出發時間」
  if (bike && !tooLate(P, iso, mode)) { const hw = headwind(P, iso), g = d.gust == null ? 0 : bft(d.gust), wn = iso === t0.iso && warnToday() && /強風/.test(DATA.warn);
    // 平均風小、陣風大時不能只寫「風小」，下面還有「風大握穩把手」
    if (hw) L.push(["風向", wn ? `${hw.b <= 2 ? `平均風小（${hw.b}級）` : `${hw.mix ? "" : hw.name + "，"}${AWL(hw.b)}`}，但有強風特報，${WARNG(true)}` : hw.b <= 2 && g >= 5 ? `平均風小（${hw.b}級），但有時${has(GWL(g))}` : hw.b <= 2 && d.wind >= 4 ? `氣象署說${has(AWL(d.wind))}，順風逆風不明顯` : hw.t, hw.lv >= 2 ? "wn" : ""]); }
  else if (!bike) { const v = viewOf(P, iso, words, sure); if (v) L.push(["展望", v.t, v.lv === 0 ? "gd" : ""]);
    // 冷不多扣，改成提醒穿著，和「山上冷」扣分同一條線（2026-12-26 使用者同意）
    const a = d.amin != null && d.amax != null ? (d.amin + d.amax) / 2 : null;
    if (a != null && a <= 12 && !tooLate(P, iso, mode)) L.push(["穿著", `${a <= 4 ? "山上很冷，" : "山上冷，"}要帶保暖層和防風外套${a <= 8 ? "、手套" : ""}`, a <= 4 ? "wn" : ""]); }
  if (go) L.push(["幾點", go, ""]);
  const g = lastGo(P, iso, mode);
  if (g) L.push(["出發", g.late ? `今天已過最晚出發時間 ${g.hm}，現在出發會摸黑${bike ? "騎回來" : "下山"}` : g.txt, g.late ? "bd" : ""]);
  const rt = P.rt ? rtOf(P) : null, my = rt != null && rt !== P.rt;
  return L.length ? `<ul class="ad">${L.map(([k, t, c]) => `<li><b>${k}</b><span${c ? ` class="${c}"` : ""}>${esc(t).replace(/來回約 [\d.]+ 小時/, '<span class="nw">$&</span>')}</span></li>`).join("")}${rt != null ? `<li class="pace"><b>來回</b><span><button type="button" data-rt="-0.5" aria-label="來回少半小時"${rt <= 0.5 ? " disabled" : ""}>−</button><i>${rt} 小時</i><button type="button" data-rt="0.5" aria-label="來回多半小時"${rt >= 8 ? " disabled" : ""}>＋</button><small>${my ? `原本 ${P.rt}` : "調了會重算"}</small></span></li>` : ""}</ul>` : "";
}

// ---- 路線 ----
const CWA = id => /^E/.test(id) ? `https://www.cwa.gov.tw/V8/C/L/NatPark/NatPark.html?PID=${id}` : `https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=${id}`;
const RADAR = "https://www.cwa.gov.tw/V8/C/W/OBS_Radar.html";
const YT = "https://www.youtube.com/channel/UCmfrcmj5PIsAZILkAIDjiLQ/streams", WRA = "https://fhy.wra.gov.tw/fhyv2/monitor/cctvTable";
const PLACES = {
  bike: [
    {id: "gd", dir: 290, wg: "gd", rt: 2, om: DATA.om && DATA.om.g && DATA.om.g.gd ? ["tpe", "gd"] : ["tpe", "ts"], wd: ["社子", "石牌", "天母"], name: "士林→關渡", src: ["6301100", "6301200"], ll: [25.10, 121.50], kind: "river", gate: true, now: ["至善國中", "社子", "關渡"],
      desc: "士林接基隆河、淡水河到關渡。看臺北市士林區＋北投區預報，降雨和風取較高的；關渡河口風常比市區大",
      cams: [["水利署河川影像", WRA]], camNote: "縣市選臺北市，基隆河看「社子島」，「草地尾」只看有沒有在下雨。起點沒有公開鏡頭。"},
    {id: "nh", dir: 115, wg: "nh", rt: 2, om: ["tpe", "nh"], wd: ["社子", "內湖", "松山"], name: "士林→內湖", src: ["6301100", "6300400", "6301000"], ll: [25.08, 121.57], kind: "river", now: ["至善國中", "建國", "內湖"],
      desc: "士林接基隆河，經大直、美堤到內湖。看臺北市士林區＋中山區＋內湖區預報，降雨和風取最高的",
      cams: [["水利署河川影像", WRA]], camNote: "縣市選臺北市，看「圓山抽水站」和「南港成美橋」。起點沒有公開鏡頭。"},
    {id: "xd", other: true, om: "tpe", name: "新店溪", src: "6300500", ll: [25.02, 121.52], kind: "river", now: ["中正橋"], desc: "馬場町、中正橋一帶河濱，看臺北市中正區預報"},
    {id: "ds", other: true, om: "tpe", name: "淡水河・大稻埕", src: "6300600", ll: [25.06, 121.51], kind: "river", now: ["太平國小"], desc: "大稻埕、延平河濱，看臺北市大同區預報"},
    {id: "up", other: true, om: "ym", fog: ["鞍部", "陽明山"], hi: true, name: "陽明山上山", src: "E028", base: "6301100", ll: [25.16, 121.55], kind: "up", now: ["擎天崗", "竹子湖"], desc: "士林上仰德大道到陽明山。降雨取士林和陽明山較高的，風和溫度看陽明山遊客中心",
      cams: [["陽明山國家公園直播", YT]], camNote: "冷水坑、擎天崗、小油坑都在這頁。"},
    {id: "js", other: true, om: "js", name: "北海岸・金山", src: "6502700", ll: [25.22, 121.64], kind: "coast", desc: "台 2 線金山、萬里海岸，看新北市金山區預報。海邊風常比預報大"},
    {id: "ts", other: true, om: "ts", name: "淡水・三芝", src: "6501000", ll: [25.17, 121.44], kind: "coast", desc: "淡水河口到三芝淺水灣，看新北市淡水區預報"},
    {id: "px", other: true, om: "px", name: "平溪・石碇", src: "6502400", ll: [25.03, 121.74], kind: "hill", desc: "106 縣道山路，看新北市平溪區預報。山谷常比預報濕"},
    {id: "gl", other: true, om: "gl", name: "貢寮・福隆", src: "6502600", ll: [25.02, 121.91], kind: "coast", desc: "濱海公路到舊草嶺隧道，看新北市貢寮區預報"},
    {id: "wl", other: true, om: "wl", name: "烏來", src: "6502900", ll: [24.87, 121.55], kind: "hill", desc: "新烏路上烏來，看新北市烏來區預報"}
  ],
  hike: [
    {id: "qx", rt: 3, cn: "七星山", grp: "陽明山區", dT: -3, om: "ym", wd: ["鞍部", "陽明山"], fog: ["鞍部", "陽明山"], hi: true, name: "陽明山・七星山", src: "E028", ll: [25.17, 121.55], kind: "mtn", now: ["擎天崗", "竹子湖"], desc: "看陽明山遊客中心預報，步道平均比遊客中心高約 500 公尺，溫度扣 3°C；山頂風更大",
      cams: [["陽明山國家公園直播", YT]], camNote: "冷水坑、擎天崗、七星山都在這頁。"},
    {id: "dt", rt: 2.5, cn: "大屯山", grp: "陽明山區", dT: -3, near: "qx", camFrom: "qx", om: "ym", wd: ["大屯山", "鞍部"], fog: ["鞍部", "陽明山"], hi: true, name: "陽明山・大屯山", src: "E028", ll: [25.18, 121.52], kind: "mtn", now: ["大屯山"], nowAlt: ["竹子湖"], desc: "看陽明山遊客中心預報，從鞍部或二子坪上到 1092 公尺，溫度扣 3°C。山頂空曠，東北季風很強",
      cams: [["陽明山國家公園直播", YT]], camNote: "大屯山沒有自己的鏡頭，路濕和霧先看冷水坑。"},
    {id: "mt", rt: 3, cn: "面天山", grp: "陽明山區", dT: -3, near: "qx", camFrom: "qx", om: "ym", wd: ["大屯山", "鞍部"], fog: ["鞍部", "陽明山"], hi: true, name: "陽明山・面天山", src: "E028", ll: [25.17, 121.50], kind: "mtn", now: ["大屯山"], nowAlt: ["竹子湖"], desc: "看陽明山遊客中心預報，二子坪上到 977 公尺，溫度扣 3°C。向天池那段土路，雨後泥濘",
      cams: [["陽明山國家公園直播", YT]], camNote: "面天山沒有自己的鏡頭，路濕和霧先看冷水坑。"},
    {id: "sm", rt: 1.5, cn: "紗帽山", grp: "陽明山區", dT: 0, near: "qx", om: ["tpe", "ym"], wd: ["陽明山"], fog: ["陽明山"], name: "陽明山・紗帽山", src: "E028", ll: [25.15, 121.55], kind: "mtn", now: ["陽明山", "菁山里"], nowAlt: ["竹子湖", "天母"], desc: "看陽明山遊客中心預報，高度跟遊客中心差不多（643 公尺）。一路石階，雨後很滑"},
    {id: "xs", rt: 1, cn: "象山", grp: "市區近郊", om: "tpe", wd: ["信義"], fog: ["臺北"], name: "象山・四獸山", src: "6300200", ll: [25.03, 121.58], kind: "mtn", now: ["四獸山"], desc: "看臺北市信義區預報。一路石階，雨後很滑"},
    {id: "ng", rt: 3, cn: "南港山", grp: "市區近郊", dT: -1, near: "xs", om: "nh", wd: ["信義"], fog: ["臺北"], name: "南港山・拇指山", src: ["6300900", "6300200"], ll: [25.03, 121.59], kind: "mtn", now: ["挹翠山莊", "四獸山"], nowAlt: ["四獸山"], desc: "看臺北市南港區＋信義區預報，降雨和風取較高的。374 公尺，比市區冷約 1°C，拇指山頂有岩壁"},
    {id: "jm", rt: 2, cn: "金面山", grp: "市區近郊", om: "nh", wd: ["內湖"], fog: ["臺北"], name: "內湖・金面山", src: "6301000", ll: [25.09, 121.58], kind: "mtn", now: ["金面山"], desc: "看臺北市內湖區預報。剪刀石那段是岩壁，濕了別上"},
    {id: "dl", rt: 3, cn: "大崙頭山", grp: "市區近郊", dT: -2, near: "jm", om: "nh", wd: ["內湖"], fog: ["臺北"], name: "內湖・大崙頭山", src: ["6301100", "6301000"], ll: [25.11, 121.58], kind: "mtn", now: ["溪山里", "至善國中"], nowAlt: ["至善國中", "金面山"], desc: "看臺北市士林區＋內湖區預報，降雨和風取較高的。475 公尺，比市區冷約 2°C，林道多土路"},
    {id: "jt", rt: 1.5, cn: "劍潭山", grp: "市區近郊", dT: 0, near: "tm", om: "tpe", wd: ["社子", "松山"], fog: ["臺北"], name: "士林・劍潭山", src: ["6300400", "6301100"], ll: [25.09, 121.53], kind: "mtn", now: ["劍潭山"], nowAlt: ["太平國小", "至善國中"], desc: "看臺北市中山區＋士林區預報，降雨和風取較高的。153 公尺，石階短，下雨隔天也還好走"},
    {id: "jj", rt: 1.5, cn: "軍艦岩", grp: "市區近郊", dT: 0, near: "tm", om: "tpe", wd: ["石牌", "天母"], fog: ["臺北"], name: "北投・軍艦岩", src: "6301200", ll: [25.12, 121.52], kind: "mtn", now: ["天母"], desc: "看臺北市北投區預報。軍艦岩頂是砂岩，濕了很滑"},
    {id: "tm", rt: 2.5, cn: "天母古道", grp: "市區近郊", om: ["tpe", "ym"], wd: ["天母", "石牌"], fog: ["臺北"], name: "天母古道", src: "6301100", ll: [25.13, 121.54], kind: "mtn", now: ["天母"], desc: "看臺北市士林區預報。一路石階到中山北路七段，雨後很滑"},
    {id: "eg", rt: 3, cn: "二格山", grp: "文山", dT: -3, near: "xs", om: ["tpe", "px"], wd: ["文山"], fog: ["臺北"], name: "文山・二格山", src: "6300800", ll: [24.96, 121.62], kind: "mtn", now: ["指南里", "貓空"], nowAlt: ["四獸山"], desc: "看臺北市文山區預報。677 公尺，比市區冷約 3°C，山頂一段陡坡，雨後泥濘"},
    {id: "xz", other: true, om: "px", name: "平溪・孝子山", src: "6502400", ll: [25.03, 121.74], kind: "mtn", desc: "看新北市平溪區預報。岩壁步道，濕了別上"},
    {id: "cl", other: true, om: "gl", name: "貢寮・草嶺古道", src: "6502600", ll: [25.02, 121.91], kind: "mtn", desc: "看新北市貢寮區預報。埡口東北季風很強"},
    {id: "wh", other: true, om: "wl", name: "烏來山區", src: "6502900", ll: [24.87, 121.55], kind: "mtn", desc: "看新北市烏來區預報"}
  ]
};

for (const L of Object.values(PLACES)) for (const P of L) {
  if (Array.isArray(P.src)) { P.srcs = P.src; P.src = mergeSrc(P.src); }
  if (Array.isArray(P.om)) P.om = mergeOm(P.om);
}
const MAIN = () => PLACES[mode].filter(p => !p.other);
// 出門時段：雨只算這段（騎車 7–17、爬山 7–16 時，再跟日出日落取交集）
const OUT = {bike: [7, 17], hike: [7, 16]};

// ---- 計分（只看白天） ----
// ---- 現在雨況（NOW：雨量站＋白天鏡頭＋雷達） ----
const nowOk = () => typeof NOW !== "undefined" && NOW && NOW.st && NOW.obs;
const nowAge = () => nowOk() ? (nowMs() - new Date(NOW.obs).getTime()) / 36e5 : 99;
// 新加的山：鏡頭和雷達還沒有自己的資料，就借附近那座（camFrom、near）
// 鏡頭：舊格式一條一台 {name, at, road}；新格式一條好幾台 [{name, at, road}, …]。
// 好幾台時：任一台濕就算濕；都看不清才算看不清；否則乾。name 寫「3 台中 2 台乾」這類摘要，list 留每台的結果
const camOf = P => { const c0 = NOW && NOW.cam ? NOW.cam[P.id] || (P.camFrom && NOW.cam[P.camFrom]) || null : null;
  if (!c0 || !Array.isArray(c0)) return c0 || null;
  const L = c0.filter(x => x && x.name); if (!L.length) return null; if (L.length === 1) return L[0];
  const wet = L.filter(x => x.road === "濕").length, dry = L.filter(x => x.road === "乾").length;
  const road = wet ? "濕" : dry ? "乾" : "看不清", at = L.map(x => x.at).filter(Boolean).sort().pop() || "";
  const o = {name: wet ? `${L.length} 台中 ${wet} 台濕` : dry ? `${L.length} 台中 ${dry} 台乾` : `${L.length} 台`, at, road, list: L, n: L.length, nDry: dry, nWet: wet};
  if (L.some(x => x.fog === true)) o.fog = true; else if (L.some(x => x.fog === false)) o.fog = false;
  return o; };
const rdOf = P => NOW && NOW.radar && NOW.radar.next ? NOW.radar.next[P.id] || (P.near && NOW.radar.next[P.near]) || null : null;
function stNow(P){
  if (!P.now || !nowOk()) return null;
  let rs = P.now.map(k => [k, NOW.st[k]]).filter(([, r]) => r);
  // 這座山的雨量站還沒抄到，就先看附近的站
  if (!rs.length && P.nowAlt) rs = P.nowAlt.map(k => [k, NOW.st[k]]).filter(([, r]) => r);
  if (!rs.length) return null;
  const v = (r, f) => r[f] == null ? null : r[f];
  if (rs.some(([, r]) => v(r, "m10") > 0)) return {t: "正在下", c: "r3", wet: 2, rs};
  if (rs.some(([, r]) => v(r, "h1") > 0)) return {t: "剛停", c: "r2", wet: 2, rs};
  if (rs.every(([, r]) => v(r, "m10") == null || v(r, "h1") == null)) return {t: "查不到", c: "rn", wet: 0, rs};
  if (rs.some(([, r]) => v(r, "h3") > 0)) return {t: "沒在下", c: "r1", wet: 1, rs};
  return {t: "沒下", c: "r0", wet: 0, rs};
}
// ---- 起霧 ----
// 能見度字串（「<1」「>30」「21-30」「5.5」「無觀測」）換成公里
const visKm = v => { if (v == null) return null; const s = String(v); if (/^</.test(s)) return 0.5; const m = s.match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
// 今天實測（2 小時內）：測站能見度 ≤1 公里或天氣寫「霧」，或白天鏡頭看到霧
function fogNow(P){
  if (!P.fog || typeof NOW === "undefined" || !NOW || !NOW.obs) return null;
  const t0 = tp(nowMs()), ob = tp(new Date(NOW.obs).getTime()); if (ob.iso !== t0.iso || t0.h - ob.h > 2) return null;
  const V = NOW.vis && NOW.vis.at ? NOW.vis : null, hits = [], seen = [];
  if (V) P.fog.forEach(k => { const r = V[k]; if (!Array.isArray(r)) return; const km = visKm(r[0]), wf = /霧/.test(r[1] || "");
    if (km == null && !r[1]) return; seen.push(k);
    if ((km != null && km <= 1) || wf) hits.push(`${k} ${V.at} ${km != null && km <= 1 ? `能見度${String(r[0]).startsWith("<") ? "不到 1" : " " + r[0]} 公里` : `天氣「${r[1]}」`}`); });
  const cm = P.hi && NOW.day && camOf(P);
  if (cm && "fog" in cm) { seen.push(cm.name); if (cm.fog) hits.push(`鏡頭 ${cm.name} ${cm.at} 看到霧`); }
  return seen.length ? {fog: hits.length > 0, txt: hits.join("、"), seen, at: V ? V.at : cm ? cm.at : ""} : null;
}
// 其他天（和今天還沒到的時段）：Open-Meteo 900 百帕（約 1000 公尺，七星山頂高度）濕度 ≥97% 視為山頂在雲裡
function fogModel(P, iso){
  if (!P.hi) return null; const o = omDay(P, iso); if (!o || !o.some(x => x.f != null)) return null;
  const [sr, ss] = sun(iso, ...P.ll), t0 = tp(nowMs()), from = iso === t0.iso ? t0.h : 0;
  const v = o.filter(x => x.h + 3 > Math.max(sr, from) && x.h < ss && x.f != null); if (!v.length) return null;
  return {n: v.filter(x => x.f >= 97).length, of: v.length};
}
function fogPen(P, iso, d, add, bike){
  if (!P.fog) return;
  const fn = iso === tp(nowMs()).iso ? fogNow(P) : null, fm = fogModel(P, iso);
  const H = SRC[P.src] && SRC[P.src].h && SRC[P.src].h[iso], fx = /霧/.test(d.wx || "") || !!(H && H.some(x => /霧/.test(x.wx || "")));
  const big = bike ? 30 : 25, mid = 15;
  if (fn && fn.fog) add(`起霧：${fn.txt}`, big, `${fn.txt.split(" ")[0] === "鏡頭" ? fn.txt.split(" ")[1] : fn.txt.split(" ")[0]}起霧（實測）`);
  else if (fm && fm.n * 2 >= fm.of) { const ok = fn && !fn.fog; add(`模式估山頂在雲裡（${fm.n}/${fm.of} 個白天時段 900 百帕濕度 ≥97%），可能起霧${ok ? `；${fn.seen.join("、")} ${fn.at} 實測沒霧，扣一半` : ""}`, ok ? 8 : mid, "可能起霧（模式）"); d.fogM = true; }
  else if (fx) add("氣象署預報天氣有霧", mid, "預報有霧");
}
// 現在的雨（NOW 1.5 小時內）：正在下或雷達說會下當成 80%，剛停或雷達說可能下當成 50%
// 特報是今天抓的才算數（昨天的特報可能已經解除）
// 最上面的特報橫幅；「傳給朋友」也用同一句，帶日期才看得出是哪天發的
const warnLine = () => DATA.warn && ASOF && (nowMs() - ASOF.ms) / 36e5 <= 30 ? `${ASOF.iso.slice(5).split("-").map(Number).join("/")} 氣象署特報：${DATA.warn}` : "";
function warnToday(){ return !!(DATA.warn && ASOF && ASOF.iso === tp(nowMs()).iso); }
function rainNow(P){
  if (!nowOk() || !(nowAge() <= 1.5)) return null;
  const s = stNow(P), nx = rdOf(P);
  if (s && s.t === "正在下") return {p: 80, txt: `雨量站${s.rs.filter(([, r]) => r.m10 > 0).map(([k]) => k).join("、")}正在下`, s: "正在下雨"};
  if (nx === "會下") return {p: 80, txt: `模式推估（${NOW.radar.at}）1 小時內會下`, s: "1 小時內會下雨"};
  if (s && s.t === "剛停") return {p: 50, txt: `雨量站${s.rs.filter(([, r]) => r.h1 > 0).map(([k]) => k).join("、")}剛停`, s: "雨剛停"};
  if (nx === "可能下") return {p: 50, txt: `模式推估（${NOW.radar.at}）1 小時內可能下`, s: "1 小時內可能下雨"};
  return null;
}
// 只算今天的：昨晚的雨過了半夜還扣今天，幾小時後又自己消失，分數會跳（2026-12-24 使用者同意）。前一晚的雨由 prevWet 看預報扣，換版後用 DATA.last
function nowWet(P){
  if (!(nowAge() <= 3) || tp(new Date(NOW.obs).getTime()).iso !== tp(nowMs()).iso) return false;
  const s = stNow(P), cm = camOf(P);
  return !!(s && s.wet) || !!(cm && cm.road === "濕");
}
function dayOf(P, iso){
  let d = dayOf0(P, iso);
  // 氣象署的舊資料沒涵蓋到這天：有模式資料就只用模式估（備用資料）
  if (!d) { const f0 = srcDay(P.src); if (!f0 || f0 >= tp(nowMs()).iso || !omSpan(P, iso)) return null;
    d = {wx: "備用資料", wxN: null, max: null, min: null, amax: null, amin: null, wind: null, pop: null, popN: null, popPrevN: null, rainTxt: false}; }
  // 這地點的氣象署資料舊了：1 天標出來；2 天以上（排程連兩天抓不到）就不用它的降雨機率和風，改用模式（Open-Meteo）的雨量陣風當備用
  const fd = [srcDay(P.src), P.base ? srcDay(P.base) : null].filter(Boolean).sort()[0], ag = fd ? daysBetween(fd, tp(nowMs()).iso) : 0;
  // 早上 6:47 才會抓新的：半夜到清晨看昨天傍晚以後那份就是最新的，不用亮黃字
  const last = id => String(id).split("+").every(i => { const h = SRC[i] && SRC[i].h; if (!h) return false; const k = Object.keys(h).sort()[0]; return k > fd || k === fd && h[k][0].from >= 18; });
  if (ag >= 1 && !(ag === 1 && tp(nowMs()).h < 8 && last(P.src) && (!P.base || last(P.base)))) d.oldFrom = fd;
  if (ag >= 2) Object.assign(d, {backup: true, pop: null, popN: null, popPrevN: null, pop3: null, pop3To: null, rainTxt: false, wind: null, wx: "備用資料"});
  return d;
}
function dayOf0(P, iso){
  const W = SRC[P.src] && SRC[P.src].w, x = W && W[iso]; if (!x) return null;
  const B = P.base && SRC[P.base].w ? SRC[P.base].w[iso] : null;
  const prevI = addDay(iso, -1), pv = W[prevI], pb = B ? SRC[P.base].w[prevI] : null;
  // 山比預報點高：每高 100 公尺約冷 0.6°C，P.dT 是步道平均高度換算的差
  const T = v => v == null ? v : v + (P.dT || 0);
  return {wx: x.wx[0], wxT: B ? rainy([x.wx[0], B.wx[0]]) : null, wxN: x.wx[1], max: T(x.max[0]), min: T(x.min[0]), amax: T(x.amax[0]), amin: T(x.amin[0]), wind: x.wind[0],
    pop: B ? mx(x.pop[0], B.pop[0]) : x.pop[0], popN: x.pop[1], popPrevN: pv ? (pb ? mx(pv.pop[1], pb.pop[1]) : pv.pop[1]) : mx(lastOf("p", P.src, prevI), lastOf("p", P.base, prevI)),
    rainTxt: /雨/.test(x.wx[0] + (B ? B.wx[0] : "")), ...pop3(P, iso)};
}
// 一週預報沒給降雨機率時，改用逐三小時表白天那幾格的最高值
function pop3(P, iso){
  const H = hourOf(P), b = H && H[iso]; if (!b) return {};
  const [sr, ss] = sun(iso, ...P.ll), t0 = tp(nowMs()), from = iso === t0.iso ? t0.h : 0;
  const v = b.filter(x => x.h + 3 > Math.max(sr, from) && x.h < ss && x.pop != null);
  if (v.length < (from ? 1 : 2)) return {};
  const last = b[b.length - 1].h + 3;
  return {pop3: Math.max(...v.map(x => x.pop)), pop3To: last < 18 ? last : null};
}
// ---- 多模式比對（第 3 天以後）：三個模式白天雨量分成 沒雨 <0.5、小雨 <3、有雨 ≥3 mm ----
function confOf(P, iso){
  if (typeof MM === "undefined" || !MM || !MM.g || !MM.start) return null;
  const t0 = tp(nowMs()); if (iso < addDay(t0.iso, 2)) return null;
  const keys = String(Array.isArray(P.om) ? P.om.join("+") : P.om || "").split("+").filter(k => MM.g[k]); if (!keys.length) return null;
  const off = Math.round((dobj(iso) - dobj(MM.start.slice(0, 10))) / 864e5), h0 = Number(MM.start.slice(11, 13)) || 0;
  const mm = ["e", "g", "j"].map(m => { let t = 0, n = 0;
    keys.forEach(k => { const a = MM.g[k][m]; if (!a) return; let s = 0, c = 0;
      // 每格雨量是前 3 小時的合計：這格代表 H−3 到 H 時
      a.forEach((v, i) => { const S = h0 + 3 * i - 3, d = Math.floor(S / 24), h = ((S % 24) + 24) % 24; if (d === off && h >= 6 && h < 18 && v != null) { s += v; c++; } });
      if (c) { t = Math.max(t, s); n = c; } });
    return n ? Math.round(t * 10) / 10 : null; });
  if (mm.some(v => v == null)) return null;
  const cl = mm.map(v => v < 0.5 ? 0 : v < 3 ? 1 : 2), sp = Math.max(...cl) - Math.min(...cl);
  return {lv: sp === 0 ? "高" : sp === 1 ? "中" : "低", mm, txt: `ECMWF ${mm[0]}、GFS ${mm[1]}、JMA ${mm[2]} mm`};
}
// ---- 每天對帳：昨天以前的預測 vs 雨量站、測站實測 ----
const isBikeP = P => PLACES.bike.includes(P);
function obsDay(P, D){
  if (typeof VERIFY === "undefined" || !VERIFY || !VERIFY.o) return null;
  let rain = 0, rn = 0, gust = null;
  for (let h = 8; h <= 18; h++) { const o = VERIFY.o[`${D} ${pad(h)}`]; if (!o) continue;
    const pick = ks => (ks || []).map(k => o.st && o.st[k]).filter(v => v != null);
    let v = pick(P.now); if (!v.length) v = pick(P.nowAlt);
    if (v.length) { rain += Math.max(...v); rn++; }
    const g = (P.wd || []).map(k => o.wd && o.wd[k]).filter(x => x != null); if (g.length) gust = Math.max(gust ?? 0, ...g); }
  return rn >= 6 ? {rain: Math.round(rain * 10) / 10, gust} : null;
}
// 一筆預測 [分數, 降雨機率, 模式陣風級, 雨的扣分] 對上那天實測。第 4 欄是 2026-12-21 起才記的，
// 降雨機率查不到（一週預報第四天起）時用它判斷當時算不算「說會下／說不會下」
function hitRow(P, D, x, o){
    const [s, pop, pg, rk] = x, wet = o.rain >= 0.5, bike = isBikeP(P);
    const call = pop != null ? (pop >= 50 ? 1 : pop <= 20 ? 0 : null) : rk == null ? null : rk >= (bike ? 35 : 20) ? 1 : rk <= (bike ? 20 : 5) ? 0 : null;
    const rHit = call == null ? null : call ? wet : !wet;
    const gHit = pg == null || o.gust == null ? null : Math.abs(pg - o.gust) <= 1;
    const good = !wet && (o.gust == null || o.gust < (bike ? 6 : 7)), sHit = s >= 70 ? good : s < 50 ? !good : null;
    return {D, id: P.id, bike, name: P.cn || P.name, s, pop, pg, rain: o.rain, wet, gust: o.gust, call, nop: pop == null, rHit, gHit, sHit, gd: pg != null && o.gust != null ? pg - o.gust : null};
}
// 週間記下的週末預報（VERIFY.w["預報日>週末日"]）對上週末實測；lead 是提前幾天。today：連今天也算（週日晚上排程用，今天 08–18 時已記完）
function wkRows(days, lo, hi, today){
  const W = typeof VERIFY !== "undefined" && VERIFY && VERIFY.w, t0 = tp(nowMs()).iso, rows = []; if (!W) return rows;
  for (const [k, p] of Object.entries(W)) { const [m, D] = k.split(">"); if (!m || !D || (today ? D > t0 : D >= t0) || daysBetween(D, t0) > days) continue;
    const lead = daysBetween(m, D); if (lead < lo || lead > hi) continue;
    for (const P of [...PLACES.bike, ...PLACES.hike]) { const x = p[P.id], o = x && obsDay(P, D); if (o) rows.push({...hitRow(P, D, x, o), lead, m}); } }
  return rows;
}
// 給每週調整排程用：最近 n 個週末、提前 2–4 天的週末預報準不準。
// pop：有降雨機率的（受 rkBike/rkHike 影響）；nop：降雨機率查不到的（受 nopScale 影響）
function weeklyStats(n){
  const R = wkRows(n * 7, 2, 4, true), out = {weekends: [...new Set(R.map(r => r.D))].sort(), tune: {rkBike: TUNE.rkBike, rkHike: TUNE.rkHike, nopScale: TUNE.nopScale, gScale: TUNE.gScale, note: TUNE.note}};
  const rain = L => ({dry: L.filter(r => r.call === 0).length, dryButWet: L.filter(r => r.call === 0 && r.wet).length, wet: L.filter(r => r.call === 1).length, wetButDry: L.filter(r => r.call === 1 && !r.wet).length});
  const gb = L => { const g = L.filter(r => r.gd != null); return {gustN: g.length, gustBias: g.length ? Math.round(g.reduce((a, r) => a + r.gd, 0) / g.length * 10) / 10 : null}; };
  for (const k of ["bike", "hike"]) { const L = R.filter(r => r.bike === (k === "bike"));
    out[k] = {n: L.length, pop: rain(L.filter(r => !r.nop)), nop: rain(L.filter(r => r.nop)), ...gb(L), scoreN: L.filter(r => r.sHit != null).length, scoreHit: L.filter(r => r.sHit).length}; }
  out.nopAll = rain(R.filter(r => r.nop)); out.gustAll = gb(R);
  out.places = [...new Set(R.map(r => r.id))].map(id => { const L = R.filter(r => r.id === id); return {id, name: L[0].name, n: L.length, ...rain(L), ...gb(L)}; });
  return out;
}
function verifyRows(D){
  const p = VERIFY && VERIFY.p && VERIFY.p[D]; if (!p) return [];
  const rows = [];
  for (const P of [...PLACES.bike, ...PLACES.hike]) { const x = p[P.id], o = x && obsDay(P, D); if (!o) continue;
    rows.push(hitRow(P, D, x, o)); }
  return rows;
}
// 最近 n 天（不含今天）的對帳結果
function verifyAll(n){
  const t0 = tp(nowMs()), rows = []; let days = 0;
  for (let i = 1; i <= n; i++) { const r = verifyRows(addDay(t0.iso, -i)); if (r.length) { days++; rows.push(...r); } }
  return {days, rows};
}
// 模式陣風最近 7 天平均多估幾級（至少 5 筆才算）
function gBias(P){
  const g = verifyAll(7).rows.filter(r => r.id === P.id && r.gd != null);
  if (g.length < 5) return null;
  const b = Math.round(g.reduce((s, r) => s + r.gd, 0) / g.length * 10) / 10;
  return b >= 1.5 ? {b, n: g.length, txt: `最近 ${g.length} 天模式陣風平均多估 ${b} 級`} : null;
}
// 模式陣風最近 7 天平均少估幾級（至少 5 筆、少估 1 級以上才算）
function gUnder(P){
  const g = verifyAll(7).rows.filter(r => r.id === P.id && r.gd != null);
  if (g.length < 5) return null;
  const b = Math.round(g.reduce((s, r) => s + r.gd, 0) / g.length * 10) / 10;
  return b <= -1 ? {b, n: g.length, txt: `最近 ${g.length} 天模式陣風平均少估 ${-b} 級`} : null;
}
function verifyText(){
  const {days, rows} = verifyAll(7);
  if (!days) return VERIFY && VERIFY.p && VERIFY.p[tp(nowMs()).iso] ? "對帳：今天的預測已經記下，晚上對完雨量站和陣風，明天起這裡會顯示猜對率。" : "對帳：每天記下預測和實測（雨量站、測站陣風），累積幾天後這裡會顯示猜對幾次。";
  const c = k => { const v = rows.filter(r => r[k] != null); return v.length ? `${Math.round(v.filter(r => r[k]).length / v.length * 100)}%` : "－"; };
  const gd = rows.filter(r => r.gd != null), b = gd.length ? Math.round(gd.reduce((s, r) => s + r.gd, 0) / gd.length * 10) / 10 : null;
  return `最近 ${days} 天猜對率：好不好去 ${c("sHit")}・下雨 ${c("rHit")}・陣風 ${c("gHit")}${b != null && Math.abs(b) >= 1 ? `・陣風預報常比實際${b > 0 ? "大" : "小"}` : ""}`;
}
function score(P, iso, mode){
  const d = dayOf(P, iso); if (!d) return null;
  const L = [], add = (t, p, s, rain) => { if (p > 0) L.push([t, p, s || t, !!rain]); }, bike = mode === "bike";
  const rp = p => p <= 10 ? 0 : Math.min(100, Math.round((p - 10) * (bike ? TUNE.rkBike : TUNE.rkHike)));
  // 逐三小時表涵蓋整個白天（今天只看還沒過的時段）就用它，比一週表的 12 小時一格準
  if (d.pop3 != null && (d.pop3To == null || d.pop == null)) { d.popW = d.pop; d.pop = d.pop3; d.popNote = d.pop3To ? `（只看得到 ${d.pop3To} 時前）` : d.popW != null && d.popW !== d.pop3 ? `（逐三小時；一週表 ${d.popW}%）` : ""; }
  // 逐三小時有一段明顯較乾的時段（至少 3 小時），就照那段算，但分數最多到「勉強，看時段」
  // 今天：雨量站正在下或雷達說 1 小時內會下，就不能只看預報機率
  const nr = iso === tp(nowMs()).iso ? rainNow(P) : null;
  if (nr && (d.pop == null || nr.p > d.pop)) { d.popNote = `（預報 ${d.pop ?? "查不到"}%，但${nr.txt}，當成 ${nr.p}% 算）`; d.pop = nr.p; d.popS = nr.s; }
  const st = steady(P, iso, mode); let cap = 100;
  const useW = !nr && !!(st && st.txt && st.z - st.a >= 3 && d.pop != null && st.p < d.pop);
  // 逐三小時表只到中午前：資料不完整，最多給「可以去」
  if (d.pop3To != null) cap = 84;
  if (useW) {
    add(`降雨機率 ${st.p}%（只算 ${st.a}–${st.z} 時，整天 ${d.pop}%）`, rp(st.p), `降雨 ${st.p}%`, 1);
    if (d.pop - st.p >= 30) cap = 69;
  } else if (d.pop != null) add(`降雨機率 ${d.pop}%${d.popNote || ""}`, rp(d.pop), d.popS || `降雨 ${d.pop}%`, 1);
  else {
    // 只看出門時段（OUT：騎車 7–17、爬山 7–16 時）的模式雨量，半夜的雨不算（2026-12-21：分數太兇）
    const [oa, oz] = OUT[mode], os = omSpan(P, iso, oa, oz), m = os ? os.mm : null, nadd = (t, p, s, r) => add(t, Math.round(p * TUNE.nopScale), s, r);
    const brief = d.rainTxt && /短暫|局部|午後/.test(d.wx || ""), sunny = !d.rainTxt && /晴/.test(d.wx || ""), W = (x, y) => bike ? x : y, hr = `出門時段（${oa}–${oz} 時）`;
    // 說法只有三級，跟扣分一一對應：可能下雨／可能有短暫雨／可能有零星雨
    if (m == null) { if (d.rainTxt) nadd(`降雨機率查不到，預報「${wxOf(d)}」`, brief ? W(35, 20) : W(50, 35), brief ? "可能有短暫雨" : "可能下雨", 1);
      else nadd(bike ? "降雨機率查不到，無法確認路面" : "降雨機率查不到", W(30, 10), "降雨查不到", 1); }
    else if (m >= 2) nadd(`降雨機率查不到，模式估${hr}雨 ${m} mm${d.rainTxt ? `，預報「${wxOf(d)}」` : ""}`, W(50, 35), "可能下雨", 1);
    else if (m >= 0.3) nadd(`降雨機率查不到，模式估${hr}零星雨 ${m} mm${d.rainTxt ? `，預報「${wxOf(d)}」` : ""}`, W(35, 20), "可能有短暫雨", 1);
    else if (d.rainTxt) nadd(`降雨機率查不到，預報「${wxOf(d)}」，但模式估${hr}幾乎沒雨（雨多半在晚上或半夜）`, brief ? W(25, 10) : W(25, 15), "可能有零星雨", 1);
    else nadd(`降雨機率查不到，模式估${hr}幾乎沒雨${sunny ? `，預報「${d.wx}」` : ""}`, W(sunny ? 5 : 15, sunny ? 0 : 5), "沒降雨機率", 1);
    cap = Math.min(cap, 84);
  }
  const os = omSpan(P, iso, useW ? st.a : null, useW ? st.z : null), osD = omSpan(P, iso, ...OUT[mode]);
  d.gust = os ? os.g : null; d.mm = osD ? osD.mm : null;
  // 今天：附近氣象站實測陣風比模式大，就用實測
  const wo = iso === tp(nowMs()).iso ? wdNow(P) : null;
  if (wo && wo.g != null && wo.g >= 1 && BFT[wo.g - 1] > (d.gust ?? 0)) { d.gust = BFT[wo.g - 1]; d.gObs = `${wo.name} ${wo.at} 實測`; }
  if (osD && osD.mm >= 10) add(`白天雨量約 ${osD.mm} mm，雨不小`, bike ? 15 : 10, `雨量 ${osD.mm} mm`, 1);
  if (bike) {
    const today = iso === tp(nowMs()).iso;
    const nm = omNight(P, iso);
    if (today && nowWet(P)) { const sw = stNow(P), cw = camOf(P); add(sw && sw.wet ? "雨量站剛有雨，路面濕" : `鏡頭 ${cw ? cw.name + " " + cw.at : ""} 看到路面濕`, 15, "路面濕"); }
    else if (prevWet(P, iso)) {
      // 白天乾（降雨 ≤20%、模式幾乎沒雨），路面中午前會乾，扣輕一點；今天過了 10 點（爬山過中午）就不扣（2026-12-24 使用者同意）
      const dries = (d.pop ?? (d.mm != null && d.mm < 0.3 ? 0 : 99)) <= 20 && !(d.mm >= 0.3);
      add(`前一晚${d.popPrevN != null && d.popPrevN >= 50 ? `降雨 ${d.popPrevN}%` : `雨量約 ${nm} mm`}，${dries ? "早上路面濕，10 點後大致會乾" : "路面濕"}`, dries ? (today && tp(nowMs()).h >= 10 ? 0 : 8) : 15, dries ? "早上路濕" : "前晚雨，路濕");
    }
    windPen(P, iso, d, add, [[7, 90], [6, 60], [5, 40], [4, 15], [3, 5]], [[20.8, 90], [17.2, 60], [13.9, 40], [10.8, 20], [8, 5]]);
    if (P.kind === "up" && d.amin != null) add(`下坡體感 ${d.amin}°C`, d.amin <= 6 ? 40 : d.amin <= 10 ? 15 : 0, `體感 ${d.amin}°`);
    fogPen(P, iso, d, add, true);
  } else {
    // 今天雨量站剛有雨或鏡頭看到路濕：石階、岩壁會滑
    if (iso === tp(nowMs()).iso && nowWet(P)) { const sw = stNow(P), cw = camOf(P), rock = /岩壁/.test(P.desc || "");
      add(`${sw && sw.wet ? `雨量站${sw.rs.map(([k]) => k).join("、")}剛有雨` : `鏡頭 ${cw ? cw.name + " " + cw.at : ""} 看到路面濕`}，步道濕滑${rock ? "（有岩壁）" : ""}`, rock ? 30 : 20, "步道濕"); }
    else {
      // 前一天白天大雨或前一晚有雨：土路、石階、岩壁隔天還濕
      const W = SRC[P.src] && SRC[P.src].w, pv = W && W[addDay(iso, -1)], pd = pv ? pv.pop[0] : null, rock = /岩壁/.test(P.desc || "");
      if ((pd != null && pd >= 70) || prevWet(P, iso)) {
        const dries = (d.pop ?? (d.mm != null && d.mm < 0.3 ? 0 : 99)) <= 20 && !(d.mm >= 0.3);
        add(`前一天${pd != null && pd >= 70 ? `白天降雨 ${pd}%` : "晚上有雨"}，${dries ? "步道早上還濕，中午後好一點" : "步道濕"}${rock ? "（有岩壁，更滑）" : ""}`, dries && iso === tp(nowMs()).iso && tp(nowMs()).h >= 12 ? 0 : (dries ? 8 : 15) + (rock ? 10 : 0), "前一天雨，步道濕");
      }
    }
    windPen(P, iso, d, add, [[8, 90], [7, 60], [6, 40], [5, 15]], [[24.5, 90], [20.8, 60], [17.2, 40], [13.9, 15]]);
    // 結冰看氣溫不看體感：換算後山上最低氣溫 ≤ 1°C 且有雨或濕（或預報寫霜、冰、霰、雪）才算可能結冰
    const wetD = d.rainTxt || (d.pop ?? 0) >= 30 || (d.mm ?? 0) >= 0.3 || (d.popPrevN ?? 0) >= 50 || L.some(x => x[3] && x[1] >= 15), ice = /霜|冰|霰|雪/.test(d.wx || "") || (d.min != null && d.min <= 1 && wetD);
    if (ice) add(`氣溫 ${d.min ?? "–"}°C${/霜|冰|霰|雪/.test(d.wx || "") ? `，預報「${d.wx}」` : "，又有雨或濕"}，山上可能結冰`, 45, "可能結冰");
    else if (d.amin != null && d.amax != null) { const a = (d.amin + d.amax) / 2; add(`體感平均 ${Math.round(a)}°C${a <= 4 ? "，山上很冷、風寒" : ""}`, a <= 12 ? 10 : 0, `體感 ${Math.round(a)}°`); }
    fogPen(P, iso, d, add, false);
  }
  // 氣象署今天的陸上強風特報：河濱空曠、騎車怕側風，扣比爬山重；爬山只扣高山
  if (warnToday() && /強風/.test(DATA.warn) && iso === tp(nowMs()).iso && (bike || P.hi)) {
    // 陸上強風特報＝氣象署預期陣風可達 8 級：風只扣一次，扣到陣風 8 級的程度（40），風已經扣過的部分不重複扣
    const wp = Math.max(0, ...L.filter(x => /風/.test(x[2])).map(x => x[1])), want = 40;
    add(`氣象署今天發布${DATA.warn}，${bike ? "河濱和空曠地" : "山頂"}陣風可能到 8 級${wp ? `（風已扣 ${wp}，補到 ${want}）` : ""}`, want - wp, "強風特報");
  }
  const tot = L.reduce((s, [, p]) => s + p, 0);
  let s = Math.min(cap, Math.max(0, 100 - tot));
  // 第 3 天以後三個模式雨量差很多：預報不穩，分數往 50 拉
  const cf = confOf(P, iso); d.conf = cf;
  // 只拉「下雨」那部分：冷、風、路濕這些不因為模式不一致而變好或變壞
  // 2026-12-21 改：模式不一致不再把分數往中間拉（看起來很確定又很兇），改成分數旁邊的「可能 X–Y」範圍變寬（rangeOf）
  return {s, lv: lvOf(s), L, tot, d};
}
// 平均風和陣風只扣較重的那一個，不重複扣
// 模式陣風和實測／氣象署風差太多時，陣風只扣一半，並寫出來
function windPen(P, iso, d, add, W, G){
  const pw = d.wind == null ? 0 : (W.find(([t]) => d.wind >= t) || [0, 0])[1];
  let pg = d.gust == null ? 0 : Math.round((G.find(([t]) => d.gust >= t) || [0, 0])[1] * TUNE.gScale);
  // 對帳發現這裡的模式陣風最近反而偏低（平均少估 1 級以上），就不因「比氣象署預報風大」打對折
  const gu = pg > pw && !d.gObs ? gUnder(P) : null;
  const b = bft(d.gust), dbt = pg > pw && !d.gObs && !gu ? gDoubt(P, iso, b, d.wind) : null;
  // 對帳發現這裡的模式陣風常常多估（最近 7 天平均多 1.5 級以上），陣風也只扣一半
  const vb = !dbt && pg > pw && !d.gObs ? gBias(P) : null, dbt2 = dbt || (vb && vb.txt);
  if (dbt2) { pg = Math.max(pw, Math.round(pg / 2)); d.gDoubt = dbt2; }
  // 打過折的模式陣風：短標寫清楚為什麼打折，卡片上用灰字（不影響結論就不嚇人）
  const why2 = dbt ? (/^氣象署預報風 (\d+) 級/.test(dbt) ? `氣象署 ${dbt.match(/(\d+) 級/)[1]} 級` : "實測比模式小") : vb ? "最近常多估" : "";
  // 今天附近測站實測陣風跟模式差不多：不減半，並寫出實測，免得跟前一晚（減半時）的分數對不起來
  const oc = !dbt2 && !d.gObs && pg > pw && iso === tp(nowMs()).iso && d.wind != null && b - d.wind >= 4 ? wdNow(P) : null, ocT = oc ? `${oc.name} ${oc.at} 實測${oc.g != null ? `陣風 ${oc.g}` : `風 ${oc.w}`} 級` : "";
  if (pg > pw || (dbt2 && pg > 0)) add(d.gObs ? `陣風 ${b} 級（${d.gObs}）` : `陣風 ${b} 級（${Math.round(d.gust)} m/s${dbt2 ? `，模式估；${dbt2}，扣一半` : gu ? `，模式估；${gu.txt}，不打折` : ocT ? `，模式估；${ocT}，差不多，不打折` : ""}）`, pg, d.gObs ? `實測陣風 ${b} 級` : dbt2 ? `模式估陣風 ${b} 級，${why2}，已減半` : ocT ? `陣風 ${b} 級，實測${oc.g != null ? `陣風已 ${oc.g}` : `風 ${oc.w}`} 級` : `陣風 ${b} 級`);
  else if (pw > 0) add(`風 ${d.wind} 級`, pw, `風 ${d.wind} 級`);
}
// 實測風（NOW.wd，今天且 2 小時內）優先；沒有就跟氣象署預報風比
function wdNow(P){
  if (!P.wd || typeof NOW === "undefined" || !NOW || !NOW.wd || !NOW.wd.at) return null;
  const t0 = tp(nowMs()), [hh, mm] = String(NOW.wd.at).split(":").map(Number), obs = NOW.obs ? tp(new Date(NOW.obs).getTime()) : null;
  if (!obs || obs.iso !== t0.iso || !(t0.h - (hh + mm / 60) <= 2 && t0.h - (hh + mm / 60) >= -0.5)) return null;
  const rs = P.wd.map(k => [k, NOW.wd[k]]).filter(([, r]) => Array.isArray(r) && r[0] != null);
  if (!rs.length) return null;
  const ref = ([, r]) => Math.max(r[0] + 2, r[1] ?? 0), top = rs.reduce((a, x) => ref(x) > ref(a) ? x : a);
  return {name: top[0], w: top[1][0], g: top[1][1], ref: ref(top), at: NOW.wd.at};
}
function gDoubt(P, iso, b, w){
  if (b == null) return null;
  const o = iso === tp(nowMs()).iso ? wdNow(P) : null;
  if (o) return b - o.ref >= 2 ? `${o.name} ${o.at} 實測風 ${o.w} 級${o.g != null ? `、陣風 ${o.g} 級` : ""}` : null;
  return w != null && b - w >= 4 ? `氣象署預報風 ${w} 級` : null;
}
// 空氣品質（AQI）和紫外線：Open-Meteo 推估，只提醒不扣分。分級照環境部
function airOf(iso){
  const x = DATA.air && DATA.air[iso]; if (!x) return null;
  const [q, u] = x, lv = (v, cut) => cut.filter(c => v > c).length, a = q == null ? null : lv(q, [50, 100, 150, 200, 300]), s = u == null ? null : lv(u, [2, 5, 7, 10]);
  return {t: [a != null ? `空氣${["良好", "普通", "對敏感族群不好", "不健康", "很不健康", "危害健康"][a]}（AQI ${q}）` : "", s != null ? `紫外線${["低", "中", "高", "很高", "危險"][s]}（${u}）` : ""].filter(Boolean),
    tips: [a >= 3 ? "空氣不健康，別劇烈運動" : a === 2 ? "空氣差，過敏或氣喘的人戴口罩" : "", s >= 2 ? "紫外線強，防曬、多帶水" : ""].filter(Boolean)};
}
function tags(P, r, mode, iso){
  const d = r.d, T = [], bike = mode === "bike", hw = bike && iso ? headwind(P, iso) : null;
  if (d.amin != null && d.amin <= (P.kind === "river" ? 12 : 10) && !(!bike && d.amax != null && (d.amin + d.amax) / 2 <= 12)) T.push(d.amin <= 8 ? "保暖層＋手套" : "防風外套");
  if ((d.wind != null && d.wind >= 4) || (d.gust != null && d.gust >= (bike ? 10.8 : 13.9))) T.push(bike ? (P.kind === "coast" ? "海邊側風強，靠右放慢、別騎太靠外側" : P.gate ? (hw ? (hw.back ? "關渡河口風大，回程逆風，留體力" : "關渡河口風大，河堤上放慢、握穩把手") : "關渡河口風大，回程可能逆風，留體力") : P.kind === "river" ? "陣風大，河堤上放慢、握穩把手" : "陣風大，下坡減速握穩把手") : "稜線風大，帽子綁好");
  if (bike && (d.rainTxt || (d.pop || 0) >= 30 || r.L.some(([t]) => /路面濕/.test(t)))) T.push("濕路早煞車、別壓彎");
  if (d.pop != null && d.pop >= 30) T.push("帶雨衣");
  if (!bike && (d.rainTxt || (d.popPrevN || 0) >= 50)) T.push("防滑鞋，石階小心");
  if (d.popN != null && d.popN >= 70) T.push("晚上雨大，早點結束");
  if (r.L.some(([, , s]) => /霧/.test(s || ""))) T.push(bike ? "起霧：開前後燈、下坡放慢" : "起霧：走熟的路、別上岔路、帶頭燈");
  if (iso) T.push(...((airOf(iso) || {}).tips || []));
  return T;
}
// 最穩時段：白天、降雨最低、風最小，連續的格子
// 前一晚下過雨（降雨 ≥50% 或模式雨量 ≥1 mm）
function prevWet(P, iso){
  const W = SRC[P.src] && SRC[P.src].w, pv = W && W[addDay(iso, -1)], B = P.base && SRC[P.base].w ? SRC[P.base].w[addDay(iso, -1)] : null;
  const py = addDay(iso, -1), pn = pv ? (B ? mx(pv.pop[1], B.pop[1]) : pv.pop[1]) : mx(lastOf("p", P.src, py), lastOf("p", P.base, py)), nm = omNight(P, iso);
  return (pn != null && pn >= 50) || (nm != null && nm >= 1);
}
function steady(P, iso, mode){
  const H = hourOf(P), b = H && H[iso]; if (!b) return null; b.iso = iso;
  const [sr, ss] = sun(iso, ...P.ll), lim = mode === "bike" ? 3 : 4, glim = mode === "bike" ? 10.8 : 13.9;
  const o = omDay(P, iso); b.forEach(x => { const m = o && o.find(y => y.h === x.h); x.mm = m ? m.p : null; x.g = m ? m.g : null; });
  // 自行車：前一晚下過雨，早上路還濕，最穩時段從 10 點起算
  // 今天正在下或雷達說 1 小時內會下：最穩時段至少從 1 小時後算
  const t0 = tp(nowMs()), rn = iso === t0.iso ? rainNow(P) : null;
  const from = Math.max(iso === t0.iso ? t0.h + (rn && rn.p >= 80 ? 1 : 0) : 0, mode === "bike" && prevWet(P, iso) ? 10 : 0), last = b[b.length - 1].h + 3;
  const day = b.filter(x => x.h + 3 > Math.max(sr, from) && x.h < ss && x.pop != null);
  const part = last < 18 ? `逐三小時預報只到 ${last} 時。` : "";
  if (!day.length) return {b, sr, ss, txt: null, part};
  const best = Math.min(...day.map(x => x.pop));
  // 只看得到半天、或前面有比較乾的時段沒算進來：只講真的看過的那幾個小時
  if (best >= 60) { const all = last >= Math.min(18, ss) && b.every(x => x.pop == null || x.pop >= best || x.h >= ss || x.h + 3 <= Math.max(sr, iso === t0.iso ? t0.h : 0));
    // 剩不到一小時（夏天第五天只到清早 6 點、傍晚快天黑）就不講這句，免得寫成「6–6 時」
    const a = Math.max(day[0].from, Math.ceil(sr), Math.ceil(from)), z = Math.min(day[day.length - 1].h + 3, Math.floor(ss));
    return {b, sr, ss, txt: null, wet: all || a < z ? `${all ? "白天" : `${a}–${z} 時`}都可能下雨，最低也有 ${best}%` : "", best, part}; }
  let run = [], cur = [];
  const g2 = mode === "bike" ? 13.9 : 17.2;
  day.forEach((x, i) => { const ok = x.pop <= best + 10 && (x.wind == null || x.wind <= lim) && (x.g == null || x.g < glim || (x.g < g2 && x.wind != null && bft(x.g) - x.wind >= 4));
    if (ok && cur.length && day[i - 1].h + 3 === x.h) cur.push(x); else cur = ok ? [x] : [];
    if (cur.length > run.length) run = cur.slice(); });
  if (!run.length) run = [day.find(x => x.pop === best)];
  const a = Math.max(run[0].from, Math.ceil(sr), Math.ceil(from)), z = Math.min(run[run.length - 1].h + 3, Math.floor(ss));
  const p = Math.max(...run.map(x => x.pop));
  return {b, sr, ss, txt: a < z ? `${a}–${z} 時最穩` : null, p, a, z, part, h0: run[0].h};
}

// ---- 畫面 ----
const myRt = {};
let mode = "bike", pick = {bike: "gd", hike: "qx"};
try { const s = JSON.parse(localStorage.getItem("rh3") || "{}"); if (s.mode) mode = s.mode; Object.assign(pick, s.pick || {}); for (const [k, v] of Object.entries(s.rt || {})) if (typeof v === "number" && v >= 0.5 && v <= 8) myRt[k] = v; } catch (e) {}
const save = () => { try { localStorage.setItem("rh3", JSON.stringify({mode, pick, rt: myRt})); } catch (e) {} };
// 表格裡選到的那格；重新打開不記，一律從第一天最好的那條開始
let sel = null, open = false; // open：選到的那天有沒有展開
const curP = () => PLACES[mode].find(p => p.id === (sel && sel.m === mode ? sel.p : pick[mode])) || PLACES[mode][0];
function days(){
  const today = tp(nowMs()).iso, all = new Set();
  Object.values(SRC).forEach(v => v.w && Object.keys(v.w).forEach(k => all.add(k)));
  return [...all].sort().filter(k => k >= today);
}
function bestOf(list, ds){
  let b = null;
  ds.forEach(iso => list.forEach(P => { const r = score(P, iso, mode); if (r && (!b || r.s > b.r.s)) b = {P, iso, r}; }));
  return b;
}
// 分數的意思全頁統一用 LB2：很適合/可以去/勉強/不建議/別去
// 今天（白天快結束就看明天）：這個模式哪條路線最好
function todayIso(ds){
  const t0 = tp(nowMs()), P = curP(), [, ss] = sun(t0.iso, ...P.ll);
  return ds[0] === t0.iso && t0.h < ss - 1.5 ? t0.iso : ds.find(x => x > t0.iso);
}
// 週末日 D：從那週週一（或有資料的第一天）到昨天每天記下的分數（VERIFY.w），最後接上今天現在算的分數
function trend(D, f, live){
  const t0 = tp(nowMs()).iso, sat = dobj(D).getUTCDay() === 6 ? D : addDay(D, -1), pts = [];
  const W = typeof VERIFY !== "undefined" && VERIFY && VERIFY.w;
  for (let m = addDay(sat, -5); m < t0; m = addDay(m, 1)) { const w = W && W[`${m}>${D}`], v = w ? f(w) : null; if (v != null) pts.push(v); }
  if (live != null) pts.push(live);
  const sp = pts.length >= 2 ? Math.max(...pts) - Math.min(...pts) : null;
  return {pts, tag: sp == null ? null : sp <= 15 ? "穩" : "在變"};
}
// 雨的白話：照降雨機率講（≥70% 會下雨、30–69% 可能下雨），不再用扣分多少決定（2026-12-21 稽核：50% 原本寫成「會下雨」）
function rainWord(s, p){
  if (/小時內|正在下|剛停/.test(s) || ["可能下雨", "可能有短暫雨", "可能有零星雨"].includes(s)) return s;
  const q = /降雨 (\d+)%/.exec(s); if (q) return +q[1] >= 70 ? "會下雨" : +q[1] >= 30 ? "可能下雨" : "可能有零星雨";
  if (s === "預報短暫雨") return "可能有短暫雨";
  if (s === "預報有雨") return "預報有雨";
  if (/雨量/.test(s)) return "雨量不小";
  return p >= 40 ? "可能下雨" : "可能有零星雨";
}
// 扣分短標「陣風 5 級」「風 4 級」→ 風有點大、風大：看風多大，不看扣幾分，才會和時段表同一個字
const windW = s => { const g = /陣風 (\d+) 級/.exec(s), a = /風 (\d+) 級/.exec(s); return g ? GW(+g[1]) : a ? AW(+a[1]) : "風大"; };
// 白話主因：把扣分項目換成兩三個字（結論和細節卡用；完整算式在「為什麼是幾分」裡）
function plainCause(x){
  const [t, p, s, rain] = x;
  if (s === "降雨查不到") return "雨況不明";
  if (s === "沒降雨機率") return "還沒有降雨機率";
  if (rain) return rainWord(s, p);
  if (/霧/.test(s)) return "起霧";
  if (/結冰/.test(t)) return "可能結冰";
  if (/下坡體感/.test(t)) return "下坡很冷";
  if (/體感/.test(s)) return /風寒/.test(t) ? "很冷、風寒" : "山上冷";
  if (/路面濕|路濕/.test(s)) return "路面濕";
  if (/步道/.test(t)) return "步道濕";
  if (/強風特報/.test(s)) return "強風";
  if (/風/.test(s)) return /減半/.test(s) ? "風可能偏大" : windW(s);
  return s;
}
// 沒扣什麼分卻被壓到勉強，是因為其他時段有雨；不講的話結論只剩「預報不好」
const capped = r => r.s < 100 - r.tot && r.d.pop != null && (r.d.pop3To == null || r.s < 70);
const capWord = r => `有些時段${r.d.pop >= 70 ? "會" : "可能"}下雨`;
// 有強風特報時風分兩筆扣（陣風、特報補的）：合起來排名次，分開排會輸給雨和冷，結論就漏講風
const isWind = x => /^(有點|強|危險強)?風/.test(plainCause(x));
const windSum = L => L.some(x => x[2] === "強風特報") ? L.map(x => isWind(x) ? [x[0], L.reduce((a, y) => a + (isWind(y) ? y[1] : 0), 0), ...x.slice(2)] : x) : L;
// 「風大」和「強風」是同一件事：統一叫強風（已經到危險強風就叫危險強風）
const causes = (r, n = 2) => [...new Set((capped(r) ? [capWord(r)] : []).concat(windSum(r.L).slice().sort((a, b) => b[1] - a[1]).filter(([, p], i) => p >= (i ? 10 : 5)).map(plainCause)).map((c, i, a) => /^(有點|強)?風/.test(c) && a.includes("危險強風") ? "危險強風" : /^(有點)?風/.test(c) && a.includes("強風") ? "強風" : c))].slice(0, n);
// 主因裡的風旁邊補幾級（causes 本身不帶，比對、合併都靠它）：只有特報的強風照特報說的 8 級
const windLv = (r, c) => { if (!/風/.test(c) || /風寒/.test(c)) return null; const t = r.L.some(x => x[2] === "強風特報"), x = r.L.find(x => x[2] !== "強風特報" && isWind(x)) || [], g = /陣風 (\d+) 級/.exec(x[2] || ""), a = /^風 (\d+) 級/.exec(x[2] || "");
  return c === "強風" && t ? {g: 8} : g ? {g: +g[1]} : a ? {a: +a[1]} : null; };
// L 是好幾天時寫範圍：「風可能偏大（6–7級）」
const lvT = L => { const g = L.filter(x => x && x.g != null).map(x => x.g), a = L.filter(x => x && x.a != null).map(x => x.a), f = v => Math.min(...v) === Math.max(...v) ? v[0] : `${Math.min(...v)}–${Math.max(...v)}`; return g.length || a.length ? `（${[g.length ? f(g) + "級" : "", a.length ? `平均${f(a)}級` : ""].filter(Boolean).join("、")}）` : ""; };
const causesL = (r, n) => causes(r, n).map(c => c + lvT([windLv(r, c)]));
// 最上面的結論：X 是這句原因講到的那幾天，主因裡有這個字的級數合起來寫
const headLv = (t, X) => t.replace(/危險強風|強風|風可能偏大|風有點大|有點風|風很大|風大/g, w => w + lvT(X.filter(x => causes(x.r, x.r.lv >= 3 ? 2 : 1).includes(w)).map(x => windLv(x.r, w))));
// 沒扣到分卻不是 100：講是哪裡還不確定，不能寫「沒什麼問題」
const pending = r => r.s >= 100 - r.tot ? "" : r.d.pop == null ? "還沒有降雨機率" : r.d.pop3To != null ? `${r.d.pop3To} 時後還不確定` : "";
const shortN = P => P.cn || (P.name.includes("→") ? "往" : "") + P.name.split(/→|・/).pop();
const LB2 = ["很適合", "可以去", "勉強", "不建議", "別去"];
// 幾天後的分數還會變：提前 3 天 ±10、4 天以上 ±15，三個模式雨量不一致再 +5（把握度中）或 +10（預報不穩），最多 ±20。只回傳 ±10 以上的
function rangeOf(iso, r){
  const lead = daysBetween(tp(nowMs()).iso, iso), c = r.d.conf;
  const w = Math.min(20, (lead <= 1 ? 0 : lead === 2 ? 5 : lead === 3 ? 10 : 15) + (c && c.lv === "低" ? 10 : c && c.lv === "中" ? 5 : 0));
  return w >= 10 ? {w, lo: Math.max(0, r.s - w), hi: Math.min(100, r.s + w)} : null;
}
// ---- 版面：一句結論 → 一條路線每天一條（點了展開細節）→ 全部路線的表（2026-12-23，使用者說以前每天一條的好看） ----
// 平日放假的日子（人事行政總處辦公日曆表，data.gov.tw/dataset/14718）；每年公布下一年的就補進來，沒補就不標放假，連假也只講週末
const OFFDAY = {"2026-12-25": "行憲紀念日", "2027-01-01": "元旦", "2027-02-04": "小年夜", "2027-02-05": "除夕", "2027-02-08": "春節", "2027-02-09": "春節補假", "2027-02-10": "春節補假", "2027-03-01": "228 補假", "2027-04-05": "清明節", "2027-04-06": "兒童節補假", "2027-04-30": "勞動節補假", "2027-06-09": "端午節", "2027-09-15": "中秋節", "2027-09-28": "教師節", "2027-10-11": "國慶補假", "2027-10-25": "光復節", "2027-12-24": "行憲紀念日補假", "2027-12-31": "元旦補假"};
// 列六天；週一開始就列七天，結論講到的週日才點得到；連假有預報的日子也都要列到
const colN = base => { const h = holOf(base); return Math.max(dow(base) === 1 ? 7 : 6, h ? daysBetween(base, h.z) + 1 : 0); }, WD1 = iso => wdn(iso).slice(-1), dow = iso => dobj(iso).getUTCDay(), isWkd = iso => [6, 0].includes(dow(iso));
// 過了最晚出發時間：分數照舊（天氣沒變差），但不能再亮綠色寫「很適合」，也不推薦
// 沒有來回時間的路線：日落前一個半小時起就算來不及，和最上面改看明天的時間一樣
const tooLate = (P, D, m) => { const g = lastGo(P, D, m), t = tp(realMs()); return g ? g.late : D === t.iso && t.h >= sun(D, ...P.ll)[1] - 1.5; };
const topOf = (m, list, D) => { let b = null; list.forEach(P => { const r = score(P, D, m), late = r && tooLate(P, D, m); if (r && (!b || (b.late && !late) || (b.late === late && r.s > b.r.s))) b = {P, r, D, late}; }); return b; };
const mainOf = m => PLACES[m].filter(p => !p.other);
// 平日放假接著週末、連續 3 天以上才算連假；單獨放一天的不算
const isOff = D => isWkd(D) || !!OFFDAY[D];
function longOff(D){
  if (!isOff(D)) return null; let a = D, z = D;
  while (isOff(addDay(a, -1))) a = addDay(a, -1);
  while (isOff(addDay(z, 1))) z = addDay(z, 1);
  const L = Array.from({length: daysBetween(a, z) + 1}, (_, i) => addDay(a, i)), nm = L.map(x => OFFDAY[x]).filter(Boolean);
  return L.length >= 3 && nm.length ? {z, L, name: (nm.find(x => /春節/.test(x)) || nm[0]).replace(/ ?(連假)?補假$/, "")} : null;
}
// 要下結論的日子：平日看這個週末；週六看六日兩天；週日只看當天。碰到連假就看整段（2026-12-25 使用者同意），只看表上有的日子
const holOf = b => longOff(b) || (dow(b) === 0 ? null : longOff(addDay(b, 6 - dow(b))));
const goalDays = cols => { const b = cols[0], h = holOf(b), L = h ? h.L.filter(D => cols.includes(D)) : []; return L.length ? L : dow(b) === 0 ? [b] : [addDay(b, 6 - dow(b)), addDay(b, 7 - dow(b))]; };
// 前一天再看最準；已經是前一天了就改成出門前
const again = cols => { const eve = addDay(goalDays(cols)[0], -1); return tp(nowMs()).iso >= eve ? "出門前" : wdn(eve); };
// 同一天各條路線差到不同級（可以去／勉強／不建議）：結論要寫出是哪一條，不然像在說每條都一樣
const split = (m, x) => new Set(mainOf(m).map(P => { const r = score(P, x.D, m); return !r || tooLate(P, x.D, m) ? 3 : Math.min(3, Math.max(1, r.lv)); })).size > 1;
const onlyOne = (m, x) => mainOf(m).filter(P => { const r = score(P, x.D, m); return r && r.lv <= 1 && !tooLate(P, x.D, m); }).length === 1;
// 「週六會下雨」；原因是數字開頭就空一格，免得黏成「週六1 小時內會下雨」
const dayCs = (x, c) => wdn(x.D) + (/^\d/.test(c) ? " " : "") + c;
// 一句結論：哪天去、去哪、另一天為什麼不行
function verdict(m, D2){
  const [A, B] = D2.map(D => topOf(m, mainOf(m), D)), day = x => wdn(x.D), nm = x => shortN(x.P).replace(/^往/, ""), at = x => m === "hike" || split(m, x) ? nm(x) : "", cs = x => causes(x.r, x.r.lv >= 3 ? 2 : 1), why = x => headLv(cs(x).join("、"), [x]) || "預報不好",
    say = x => x.r.lv > 1 ? `${x.r.lv === 2 ? at(x) : ""}${LB2[x.r.lv]}，${why(x)}` : onlyOne(m, x) ? `只有${nm(x)}可以去` : `${LB2[x.r.lv]}，${shortN(x.P)}最好`;
  if (A && A.late) return `今天來不及了${B ? `；${day(B)}${say(B)}` : ""}`;
  if (!A || !B) { const x = A || B; if (!x) return "查不到預報"; return D2.length === 1 ? say(x) : `只查得到${day(x)}：${say(x)}`; }
  if (A.r.s >= 70 && B.r.s >= 70) { if (A.P === B.P && onlyOne(m, A) && onlyOne(m, B)) return `兩天都只有${nm(A)}可以去`;
    const h = m === "bike" && (at(A) || at(B)) ? null : B.r.s - A.r.s >= 10 ? B : A.r.s - B.r.s >= 10 ? A : null;
    return h ? `兩天都可以去，${day(h)}${at(h) ? "的" + at(h) : ""}最好` : `兩天都可以去${!at(A) && !at(B) ? "" : A.P === B.P && at(A) && at(B) ? "，" + at(A) + "最好" : `：${day(A)}${at(A) || "都行"}、${day(B)}${at(B) || "都行"}`}`; }
  if (Math.max(A.r.s, B.r.s) >= 70) { const g = A.r.s >= 70 ? A : B, x = g === A ? B : A; return `${day(g)}去${at(g)}；${day(x)}${say(x)}`; }
  if (Math.max(A.r.s, B.r.s) >= 50) { const g = A.r.s >= B.r.s ? A : B, one = x => `${day(x)}${at(x) ? "只能去" + at(x) : "兩條都行"}`;
    // 騎車兩天都勉強、其中一天只有一條勉強：兩天都要講，不然另一天像是完全不行
    if (m === "bike" && A.r.lv === 2 && B.r.lv === 2 && (at(A) || at(B))) return `兩天都勉強，${one(A)}、${one(B)}，${why(g)}`;
    return `兩天都不太理想，${day(g)}${at(g) ? "去" + at(g) : ""}勉強可以，${why(g)}`; }
  // 兩天主因一樣就合起來講，不一樣就各講各的，免得變成「會下雨、可能下雨」
  const a = cs(A), b = cs(B), same = a.filter(c => b.includes(c));
  return `兩天都${A.r.lv === 4 && B.r.lv === 4 ? "別去" : "不建議"}，${a[0] === b[0] ? headLv(same.join("、"), [A, B]) || "預報不好" : `${dayCs(A, headLv(a[0] || "預報不好", [A]))}、${dayCs(B, headLv(b[0] || "預報不好", [B]))}`}`;
}
// 連假：可以去的、勉強的、不行的各講一句；原因只在一處講，不然會變成「可能有短暫雨；…可能下雨」
function longVerdict(m, Ds){
  const top = Ds.map(D => topOf(m, mainOf(m), D)), late = !!(top[0] && top[0].late), Ls = late ? Ds.slice(1) : Ds, X = (late ? top.slice(1) : top).filter(Boolean), pre = late ? "今天來不及了；" : "";
  if (!X.length) return late ? "今天來不及了" : "查不到預報";
  if (Ls.length < 3) { const v = verdict(m, Ls); return pre + (Ls.length === 1 ? wdn(Ls[0]) : late && /^兩天/.test(v) ? "後面" : "") + v; }
  const day = x => wdn(x.D), nm = x => shortN(x.P).replace(/^往/, ""), at = x => m === "hike" || split(m, x) ? nm(x) : "", cs = x => { const c = causes(x.r, x.r.lv >= 3 ? 2 : 1); return c.length ? c : ["預報不好"]; }, best = L => L.reduce((a, b) => b.r.s > a.r.s ? b : a);
  const run = L => L.length >= 3 && daysBetween(L[0], L[L.length - 1]) === L.length - 1 ? `${wdn(L[0])}到${wdn(L[L.length - 1])}` : L.map(wdn).join("、"), who = L => L.length === Ls.length ? `${late ? "後面 " : ""}${L.length} 天都` : run(L.map(x => x.D)), all = L => L.length === Ls.length ? who(L) : "", each = L => "：" + L.map(x => day(x) + (at(x) || "都行")).join("、"), one = L => L.every(x => at(x) === at(L[0]));
  // 每天的主因一樣才合起來講；次要的（路面濕）每天都有也不能拿來代表
  const why = L => { const c = L.map(cs), f = c.map(z => z[0]), same = c[0].filter(k => c.every(z => z.includes(k))), g = [...new Set(f)], n = g.map(k => f.filter(z => z === k).length), k = n.indexOf(Math.max(...n)), wet = f.filter(z => /^(?!正在).*(下雨|短暫雨|零星雨|有雨|雨量不小)$/.test(z)).length; // 「還沒有降雨機率」「雨況不明」不算有雨
    const H = z => headLv(z, L.filter((x, i) => f[i] === z));
    return g.length === 1 ? headLv(same.join("、"), L) : wet === L.length ? headLv(["都有下雨機會", ...same.filter(z => !/雨/.test(z))].join("、"), L) : L.length > 3 ? (n[k] * 2 > L.length ? "多半" + H(g[k]) : wet * 2 > L.length ? "多半有下雨機會" : g.length === 2 ? `有的${H(g[0])}、有的${H(g[1])}` : "每天原因不一樣") : g.map(z => { const d = L.filter((x, i) => f[i] === z); return d.slice(0, -1).map(x => day(x) + "、").join("") + dayCs(d[d.length - 1], H(z)); }).join("，"); };
  const G = X.filter(x => x.r.lv <= 1), M = X.filter(x => x.r.lv === 2), B = X.filter(x => x.r.lv >= 3), no = Ls.filter(D => !X.some(x => x.D === D)), out = [];
  if (G.length) { const b = best(G), o = one(G), far = G.length > 1 && G.every(x => x === b || b.r.s - x.r.s >= 10);
    const ls = !o && (m === "bike" || G.length <= 3); out.push(`${ls ? all(G) : who(G)}可以去${o ? at(G[0]) : ""}${ls ? each(G) : !o ? `，${day(b)}的${at(b)}最好` : far && !(m === "bike" && at(b)) ? `，${day(b)}最好` : ""}`); }
  if (M.length) out.push(`${one(M) ? who(M) : all(M)}勉強可以${one(M) ? at(M[0]) && "去" + at(M[0]) : each(M)}${B.length ? "" : "，" + why(M)}`);
  if (B.length) { const w = why(B); out.push(`${who(B)}${B.every(x => x.r.lv === 4) ? "別去" : "不建議"}${/^週/.test(w) ? "：" : "，"}${w}`); }
  if (no.length) out.push(run(no) + "查不到預報");
  return pre + out.join("；");
}
function headHtml(cols){
  if (!cols.length) return `<p class="k">預報過期了</p>`;
  const t0 = tp(nowMs()).iso, D2 = goalDays(cols), H = holOf(cols[0]), rest = H ? H.L.filter(D => D >= cols[0]) : [], hol = rest.length > 1 && rest.some(D => !isWkd(D)), end = D2[D2.length - 1], w = Math.max(0, ...D2.flatMap(D => ["bike", "hike"].map(m => { const b = topOf(m, mainOf(m), D), g = b && rangeOf(D, b.r); return g ? g.w : 0; })));
  const lab = hol ? `${H.name}連假 ${md(rest[0])}–${md(H.z)}` : D2.length === 1 ? `${D2[0] === t0 ? "今天" : "明天"} ${wdn(D2[0])} ${md(D2[0])}` : `${isWkd(t0) && D2[0] > addDay(t0, 1) ? "下個" : "這個"}週末 ${md(D2[0])}–${md(D2[1])}`;
  return `<p class="k">${lab}</p>${["bike", "hike"].map(m => `<p class="vd"><b>${m === "bike" ? "騎車" : "爬山"}</b><span>${esc((hol ? longVerdict : verdict)(m, D2)).replace(/\d+ (小時內|天)/g, nwr)}</span></p>`).join("")}${hol && cols.includes(end) && end < H.z ? `<p class="hy">${md(addDay(end, 1))} ${addDay(end, 1) === H.z ? "" : "以後"}還沒有預報</p>` : ""}${w ? `<p class="hy">還早，分數可能上下 ${w} 分，${again(cols)}再看會比較準</p>` : ""}`;
}
// 表格列：騎車主路線；爬山只列第一天和週末各自最好的山＋七星山、大屯山。自己從「其他路線」點的那條排在最後
const HOME = {bike: "gd", hike: "qx"};
function rowsOf(m, cols, own = true){
  const L = mainOf(m), get = id => PLACES[m].find(p => p.id === id), mine = own && get(pick[m]), cur = own && sel && sel.m === m && get(sel.p); // 正在看的那條一定留著，調來回時間時才不會從表格消失
  const base = m === "bike" ? L : [...[cols[0], ...goalDays(cols)].map(D => (topOf(m, L, D) || {}).P), get("qx"), get("dt")];
  // 順序固定，不照分數排：按鈕每天換位置會點錯
  return [...new Set([...PLACES[m].filter(p => base.includes(p)), cur, mine].filter(Boolean))];
}
// 選路線的按鈕：和表格同一批路線
function routesHtml(cols){
  return ["bike", "hike"].map(m => `<div role="group" aria-label="${m === "bike" ? "騎車路線" : "爬山路線"}"><span class="k">${m === "bike" ? "騎車" : "爬山"}</span>${rowsOf(m, cols).map(P => `<button type="button" data-m="${m}" data-p="${P.id}" aria-pressed="${sel.m === m && sel.p === P.id}">${esc(shortN(P))}</button>`).join("")}</div>`).join("");
}
// 溫度範圍：有負數就寫「-5 到 -4」，免得變成「-5--4」
const rg = (a, b) => a === b ? `${a ?? "–"}` : (a ?? 0) < 0 || (b ?? 0) < 0 ? `${a ?? "–"} 到 ${b ?? "–"}` : `${a ?? "–"}–${b ?? "–"}`;
const tmpOf = (P, d) => d.min == null && d.max == null ? "溫度查不到" : `${P.dT ? "山上約 " : ""}${rg(d.min, d.max)}°C・體感 ${rg(d.amin, d.amax)}°`;
// 氣象署沒有這天的天氣時老實講；雨由主因和時段表說，這裡再估一次會和它們對不上
// wxT：起點區有雨就寫起點區的，不然會「多雲」又「會下雨」；只給人看，算分照 wx
const wxOf = d => !d.wx || d.wx === "備用資料" ? "沒有天氣預報" : d.wxT || d.wx;
const nwr = '<span class="nw">$&</span>'; // 數字和單位不拆行
const nws = L => L.filter(Boolean).map(x => `<span class="nw">${esc(x)}</span>`).join("・");
// 每天一條：日期、天氣、主因、分數
const dayHtml = (P, D, today) => asDay(P, D, () => dayHtml0(P, D, today)), detailHtml = (P, D, ...a) => asDay(P, D, () => detailHtml0(P, D, ...a));
// 天氣寫「短暫雨」分數卻很高：雨多半在別的時段。不講清楚就像自己打架（週日「多雲短暫雨」100 分）
function dryHint(P, D, r, cs){
  if (!/雨/.test(wxOf(r.d)) || r.lv > 1 || r.d.pop == null || cs.some(c => /雨/.test(c))) return "";
  const st = r.d.backup ? null : steady(P, D, mode), q = st && st.txt && st.p < r.d.pop ? st : null, p = q ? q.p : r.d.pop;
  return p < 30 ? `${q ? `${q.a}–${q.z} 時` : "白天"}降雨 ${p}%` : "";
}
function dayHtml0(P, D, today){
  const r = score(P, D, mode), late = r && tooLate(P, D, mode), on = sel.d === D && open, g = r && rangeOf(D, r);
  return `<button type="button" class="row${late ? " late" : ""}" data-d="${D}" aria-expanded="${on}"><span class="dn"><b>${wdn(D)}</b><span>${md(D)}</span>${D === today ? "<i>今天</i>" : D === addDay(today, 1) ? "<i>明天</i>" : ""}${OFFDAY[D] ? '<i class="off">放假</i>' : ""}</span>`
    + (r ? `<span class="wx"><b>${esc(wxOf(r.d))}</b><span>${nws(tmpOf(P, r.d).split("・"))}</span><span>${nws([...causesL(r, 2), late ? "" : dryHint(P, D, r, causes(r, 2))]) || pending(r) || "沒什麼問題"}</span></span><span class="pt l${late ? "4 late" : r.lv}"><b>${r.s}</b><span>${late ? "來不及" : LB2[r.lv]}</span>${g ? `<i>可能 ${g.lo}–${g.hi}</i>` : ""}</span>`
      : `<span class="wx"><span>這天的預報查不到</span></span><span class="pt na"><b>–</b></span>`) + "</button>";
}
function tableHtml(list, cols){
  const t0 = tp(nowMs()).iso, cell = (m, P, D) => { const r = asDay(P, D, () => score(P, D, m)), late = r && tooLate(P, D, m), on = sel.m === m && sel.p === P.id && sel.d === D;
    return `<td><button type="button" class="c ${late ? "l4 late" : r ? "l" + r.lv : "na"}" data-m="${m}" data-p="${P.id}" data-d="${D}" aria-pressed="${on}" aria-label="${esc(`${shortN(P)} ${wdn(D)} ${OFFDAY[D] ? "放假 " : ""}${r ? `${r.s} 分 ${late ? "今天來不及" : LB2[r.lv]}` : "查不到"}`)}">${r ? r.s : "–"}</button></td>`; };
  return `<h2>全部路線一起比</h2><table${list.length > 7 ? ' class="n8"' : ""}><thead><tr><td></td>${list.map(D => `<th scope="col"${isWkd(D) || OFFDAY[D] ? ' class="we"' : ""}><b>${D === t0 ? "今天" : WD1(D)}</b>${+D.slice(8)}</th>`).join("")}</tr></thead>`
    + ["bike", "hike"].map(m => `<tbody><tr><th class="gh" colspan="${list.length + 1}" scope="rowgroup">${m === "bike" ? "騎車" : "爬山"}</th></tr>${rowsOf(m, cols).map(P => `<tr><th scope="row">${esc(shortN(P))}</th>${list.map(D => cell(m, P, D)).join("")}</tr>`).join("")}</tbody>`).join("")
    + `</table><p class="key"><span><i class="l0"></i>很適合</span><span><i class="l1"></i>可以去</span><span><i class="l2"></i>勉強</span><span><i class="l3"></i>不建議</span><span><i class="l4"></i>別去</span>${list[0] === t0 && ["bike", "hike"].some(m => rowsOf(m, cols).some(P => tooLate(P, t0, m))) ? `<span><i class="late"></i>今天來不及</span>` : ""}</p>`;
}
// 天氣小圖示：晴、晴時多雲、多雲／陰、雨
// 圖案一定配字：光看小圖，晴、多雲、陰分不出來
const ICO = {
  sun: '<svg viewBox="0 0 24 24" class="ic sun"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g></svg>',
  pc: '<svg viewBox="0 0 24 24" class="ic pc"><circle cx="9" cy="9" r="4" fill="var(--y)"/><path d="M8 20h9.5a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.4 1.5A3.3 3.3 0 0 0 8 20z" fill="currentColor"/></svg>',
  cl: '<svg viewBox="0 0 24 24" class="ic cl"><path d="M7 19h10.5a4.5 4.5 0 0 0 .4-9A6 6 0 0 0 6.4 11.5 3.8 3.8 0 0 0 7 19z" fill="currentColor"/></svg>',
  rn: '<svg viewBox="0 0 24 24" class="ic rn"><path d="M7 14.5h10.5a4.2 4.2 0 0 0 .4-8.4A5.7 5.7 0 0 0 6.6 7.8 3.4 3.4 0 0 0 7 14.5z" fill="var(--mute)"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 17.5l-1 3M12.5 17.5l-1 3M17 17.5l-1 3"/></g></svg>'
};
// 和 rainWord 同一把尺：70% 以上才說有雨，不然標題「可能下雨」、下面整排「有雨」
const wxWord = (wx, pop) => /雨|雷/.test(wx || "") || pop >= 60 ? (pop != null && pop < 50 ? (pop < 30 && !/雷/.test(wx) ? "零星雨" : "可能雨") : /雷/.test(wx || "") ? "雷雨" : pop >= 70 ? "有雨" : "可能雨") : (String(wx || "").match(/晴|多雲|陰|霧/) || ["–"])[0];
// 「沒雨」也有雨字，不能當成有雨
const isRain = w => /雨/.test(w) && w !== "沒雨";
const wxCell = w => `${w === "沒雨" || w === "–" ? "" : ICO[isRain(w) ? "rn" : w === "晴" ? "sun" : w === "多雲" ? "pc" : "cl"]}${w}`;
// 白天每 3 小時一欄；天黑和已過的不列。時段表和展望都用這份
// 今天已經過了的時段：新預報只從發布後開始，前面的用當天早一點抓到的那份（DATA.early），再沒有才用模式的。只給人看，不算分
function doneOf(P, iso, d, cells){
  const t = tp(realMs()); if (iso !== t.iso) return {L: [], note: []};
  const [sr, ss] = sun(iso, ...P.ll), E = DATA.early && DATA.early.day === iso ? DATA.early.P : {}, om = omDay(P, iso) || [], L = [], stop = cells.length ? Math.floor(cells[0].h / 3) * 3 : 24,
    ids = [...new Set(`${P.src}${P.base ? "+" + P.base : ""}`.split("+"))], sky = (String(d.wx || "").match(/晴|多雲|陰|霧/) || ["沒雨"])[0];
  for (let h = Math.floor(sr / 3) * 3; h < Math.min(ss, stop); h += 3) {
    const C = d.backup ? [] : ids.map(i => { const x = ((SRC[i] && SRC[i].h && SRC[i].h[iso]) || []).find(y => y.h === h), e = E[i] && E[i][h]; return x || (e ? {wx: e[0], pop: e[1]} : null); }).filter(Boolean);
    const m = om.find(x => x.h === h), pop = mxAll(C.map(x => x.pop));
    L.push({h, to: h + 3, wx: C.length ? wxWord(rainy(C.map(x => x.wx)), pop) : !m || m.p == null ? "–" : m.p >= 2 ? "可能雨" : m.p >= 0.3 ? "小雨" : sky, r: pop != null ? pop + "%" : "–", wet: pop >= 30, g: m ? m.g : null, past: true, est: !C.length, none: !C.length && !m});
  }
  const say = (f, s) => { const x = L.filter(f); return x.length ? [`${x.length === L.length && !cells.length ? "今天" : `${x[0].h}–${x[x.length - 1].to} 時`}${s}`] : []; };
  return {L, note: [...say(c => c.est && !c.none, "沒留到氣象署的預報，用模式估的"), ...say(c => c.none, "沒有留下資料")]};
}
// 今天到目前為止，雨量站真的量到多少：過了的時段寫的是預報，這一句才是實際
function rainToday(P, iso){
  const t = tp(realMs()); if (iso !== t.iso || !P.now || !VERIFY || !VERIFY.o) return "";
  const V = []; for (let h = 8; h <= Math.min(18, t.h); h++) { const o = VERIFY.o[`${iso} ${pad(h)}`], f = ks => (ks || []).map(k => o && o.st && o.st[k]).filter(v => v != null), a = f(P.now), v = a.length ? a : f(P.nowAlt); if (v.length) V.push([h, Math.max(...v)]); }
  const w = V.filter(x => x[1] > 0), a = V.length && V[0][0], z = V.length && V[V.length - 1][0];
  if (w.length) { const q = w.map(x => x[0]); return `雨量站今天量到 ${Math.round(w.reduce((s, x) => s + x[1], 0) * 10) / 10} mm 的雨，${q.length <= 3 ? q.join("、") + " 點前後" : `在 ${q[0]}–${q[q.length - 1]} 點之間`}`; }
  // 中間有漏記的小時就不能說整段都沒下
  return V.length >= 2 && z - a === V.length - 1 ? `雨量站 ${a}–${z} 點都沒量到雨` : "";
}
function cellsOf(st, P, iso, d){
  if (isDark(P, iso)) { const x = doneOf(P, iso, d, []);
    // 分數裡算過的，表上看不出來就寫在下面，和白天同一套說法
    if (d.pop >= 30 && !x.L.some(c => isRain(c.wx))) x.note.unshift(`氣象署說降雨 ${d.pop}%，但模式估白天幾乎沒雨`);
    if (warnToday() && /強風/.test(DATA.warn) && (mode === "bike" || P.hi)) x.note.unshift(`今天有強風特報，${WARNG(mode === "bike")}`);
    return {cells: [], note: x.note, done: x.L, pop: x.L.some(c => c.r !== "–")}; }
  const C = cellsOf0(st, P, iso, d), x = doneOf(P, iso, d, C.cells), t = tp(realMs()), c = x.L.find(y => t.h >= y.h && t.h < y.to), rn = c && rainNow(P);
  // 新預報的起點比現在晚（11 點多抓到 12 點起的）：現在這格也是補的，雨照實況寫
  if (rn && !(/可能/.test(rn.s) && parseInt(c.r) > rn.p)) { c.r = /正在下/.test(rn.s) ? "在下" : /剛停/.test(rn.s) ? "剛停" : /可能/.test(rn.s) ? "可能下" : "會下"; c.wet = true; if (c.r !== "剛停") c.wx = c.r === "可能下" ? "可能雨" : "有雨"; }
  if (c && d.gObs && d.gust > (c.g ?? 0)) c.g = d.gust;
  return {...C, note: [...C.note.map(n => c ? n.replace("，但預報白天幾乎沒雨", "") : n), ...x.note], done: x.L, pop: C.pop || x.L.some(y => y.r !== "–")};
}
function cellsOf0(st, P, iso, d){
  const t0 = tp(nowMs()), now = iso === t0.iso, from = now ? t0.h : 0, bike = mode === "bike", note = [];
  const [sr, ss] = st ? [st.sr, st.ss] : sun(iso, ...P.ll), day = x => x.h + 3 > Math.max(sr, from) && x.h < ss, sky = (String(d.wx || "").match(/晴|多雲|陰|霧/) || ["沒雨"])[0];
  const near = st ? st.b.filter(day).map(x => ({h: x.from, to: x.h + 3, wx: wxWord(x.wx, x.pop), r: x.pop != null ? x.pop + "%" : "–", wet: x.pop >= 30, g: x.g})) : [];
  // 逐三小時預報只到半夜（第四天）就整天用模式的時段；只到中午（中午換版後的第五天）就後面接模式的，免得只剩兩格
  const last = st ? st.b[st.b.length - 1].h + 3 : 0, full = !!st && last >= Math.min(15, st.ss), part = !full && near.length >= 2;
  // 降雨機率就是表上那幾格來的（own）：不能拿去說後面模式的時段
  const own = part && d.pop === d.pop3;
  const est = full ? [] : (omDay(P, iso) || []).filter(x => day(x) && (!part || x.h >= last)).map(x => ({h: x.h, to: x.h + 3, wx: x.p >= 2 ? (d.pop >= 70 && !own && !d.popS ? "有雨" : "可能雨") : x.p >= 0.3 ? "小雨" : sky, p: x.p, g: x.g}));
  const cells = full ? near : part ? near.concat(est) : est, dry = () => !cells.some(c => isRain(c.wx)), mark = (L, w) => { const top = Math.max(0, ...L.map(c => c.p || 0)); L.forEach(c => { if ((c.p || 0) === top) c.wx = w; }); return top; };
  if (est.length && d.pop == null) {
    // 分數看的是整段加起來的雨量：每格都只有一點點、加起來卻算有雨時，雨最多的那格要標出來
    const out = cells.filter(c => c.to > OUT[mode][0] && c.h < OUT[mode][1]);
    if (!out.some(c => isRain(c.wx))) {
      if (d.mm >= 0.3 && out.some(c => c.p > 0)) mark(out, "零星雨");
      else if (d.rainTxt && d.mm != null && d.mm < 0.3 && dry()) note.push(isRain(d.wxN || "") ? "模式估白天幾乎沒雨，雨多半下在晚上" : "氣象署寫有雨，但模式估白天幾乎沒雨"); }
  } else if (est.length && d.pop > 10 && !d.popS && !own) {
    // 分數照氣象署整天的降雨機率扣，這裡畫的是模式：兩邊差太多就照氣象署標在模式雨最多的那格，並寫出來。
    // 今天被「正在下雨」改過的降雨機率（popS）不算氣象署說的
    const none = dry(), w = wxWord(d.wxT || d.wx, d.pop);
    if ((d.pop >= 70 ? !cells.some(c => /有雨|雷雨/.test(c.wx)) : none) && isRain(w)) mark(est, w);
    if (none) note.push(`氣象署說降雨 ${d.pop}%，但模式估白天幾乎沒雨`);
  }
  // 今天現在這格：雨量站、實測陣風、特報都已經算進分數，格子要對得上
  const cur = now ? cells.find(c => t0.h >= c.h && t0.h < c.to) : null, rn = now ? rainNow(P) : null, pre = now && !cur && cells.length > 0 && from < cells[0].h;
  // 模式只說「可能下」、這格預報卻更高：留預報的，別越改越輕
  if (cur && rn && /可能/.test(rn.s) && parseInt(cur.r) > rn.p) { cur.now = true; note.push(rn.s); }
  else if (cur && rn) { cur.r = /正在下/.test(rn.s) ? "在下" : /剛停/.test(rn.s) ? "剛停" : /可能/.test(rn.s) ? "可能下" : "會下"; cur.wet = cur.now = true;
    if (cur.r !== "剛停") cur.wx = cur.r === "可能下" ? "可能雨" : "有雨"; note.push((cur.r === "在下" ? "現在" : "") + rn.s); }
  // 天還沒亮、或預報表的起點比現在晚，表上沒有「現在」這欄，但最新實況已經算進分數：寫在下面，不然結論說在下雨、整排卻沒雨
  else if (pre && rn) note.push(`${/正在下/.test(rn.s) ? "現在" : ""}${rn.s}${dry() ? "，但預報白天幾乎沒雨" : ""}`);
  if (d.gObs && (cur ? d.gust > (cur.g ?? 0) : pre)) { if (cur) { cur.g = d.gust; cur.now = true; } note.push(`附近實測${GWL(bft(d.gust))}`); }
  // 風是照氣象署的平均風扣的，模式陣風卻沒比它大（陣風本來該比平均風大）
  const gs = cells.map(c => bft(c.g)).filter(v => v != null);
  if (d.wind >= 4 && gs.length && Math.max(...gs) <= d.wind) note.push(`氣象署說${AWL(d.wind)}，模式估的陣風偏小`);
  if (now && warnToday() && /強風/.test(DATA.warn) && (bike || P.hi)) note.push(`今天有強風特報，${WARNG(bike)}`);
  if (!full) note.push(part ? `${last} 時後還沒有逐時預報${est.length ? "，用模式估的" : ""}` : d.backup ? "用模式估的" : "這天還沒有逐時預報，用模式估的");
  if (bike) for (const c of cells) { const w = legWind(P, iso, c.h); c.d = w && (w === "小" ? "不明顯" : w.replace(/^去(.)$/, "$1風")); }
  return {cells, note, pop: !!(full || part || cur && rn)};
}
// 一列講一件事
// 表上只寫大不大，這一句說最大的時候騎起來、走起來怎樣；只看還沒過的時段，風不大就不寫
function feelHtml(C, d, bike){
  const V = C.filter(c => c.g != null && !c.old), b = bft(Math.max(0, ...V.map(c => c.g))), T = V.filter(c => bft(c.g) === b), f = FEEL(b, bike); if (!f || !T.length) return "";
  const g = Math.max(...T.map(c => c.g)), run = T.reduce((a, c) => { const l = a[a.length - 1]; if (l && l[1] === c.h) l[1] = c.to; else a.push([c.h, c.to]); return a; }, []), when = T.length === V.length ? "" : run.map(x => x.join("–")).join("、") + " 時";
  const km = d.gObs && g === d.gust ? `附近實測陣風時速 ${KR[b]} 公里` : `${d.gDoubt ? "模式估" : ""}陣風約時速 ${kmh(g)} 公里${d.gDoubt ? "，可能估太大" : ""}`;
  return `
<p class="fl" data-lv="${b}">${when}${GWL(b)}：${f}（${km}）</p>`;
}
function stripHtml({cells: C0, done, note, pop}, P, iso, d){
  const bike = mode === "bike", t = tp(realMs()), now = iso === t.iso, cells = done.concat(C0).map(c => now ? {...c, h: Math.floor(c.h / 3) * 3, old: c.to <= t.h, on: t.h < c.to && t.h >= Math.floor(c.h / 3) * 3} : c), ob = rainToday(P, iso);
  if (!cells.length) return "";
  if (bike) for (const c of cells) if (c.past) { const w = legWind(P, iso, c.h); c.d = w && (w === "小" ? "不明顯" : w.replace(/^去(.)$/, "$1風")); }
  const k = c => `${c.past ? " pa" : ""}${c.old ? " old" : ""}`;
  const row = (t, f, cl = () => "", at = () => "") => `<tr><th scope="row">${t}</th>${cells.map(c => `<td class="${c.old ? "" : cl(c)}${c.now || c.on ? " cur" : ""}${k(c)}"${at(c)}>${f(c)}</td>`).join("")}</tr>`;
  const gl = c => c.g == null ? null : bft(c.g);
  return `<table class="hr"><thead><tr><th scope="col">幾點</th>${cells.map(c => `<th scope="col" class="${c.now || c.on ? "cur" : ""}${k(c)}">${c.h}–${c.to}${now ? `<small>${c.old ? "已過" : c.on ? "現在" : ""}</small>` : ""}</th>`).join("")}</tr></thead><tbody>${row("天氣", c => wxCell(c.wx), c => /有雨|可能雨|小雨|雷雨/.test(c.wx) ? "r" : "")}${pop ? row("降雨", c => c.r || "–", c => c.wet ? "r" : "") : ""}${row("陣風", c => gl(c) == null ? "–" : `${TW(gl(c))}<small>（${gl(c)}級）</small>`, c => gl(c) >= (bike ? 8 : 9) ? "x" : gl(c) >= (bike ? 7 : 8) ? "w" : "", c => gl(c) == null ? "" : ` data-lv="${gl(c)}"`)}${cells.some(c => /風/.test(c.d || "")) ? row("去程", c => c.d ?? "–") : ""}</tbody></table>${feelHtml(cells, d, bike)}${note.length ? `
<p class="lg">${note.map(esc).join("・")}</p>` : ""}${ob ? `
<p class="ob">${esc(ob)}</p>` : ""}`;
}
// 最穩時段怎麼講：比最晚出發還晚就不能推薦（照著去會摸黑）；那段真的包含現在、眼前也沒雨，才寫「現在到」
function bestTime(st, P, iso){
  if (!st || !st.txt) return null;
  const t0 = tp(nowMs()), g = lastGo(P, iso, mode), dry10 = mode === "bike" && st.a === 10 && prevWet(P, iso);
  const on = iso === t0.iso && st.h0 <= t0.h && !dry10 && !rainNow(P), a = on ? t0.h : st.a;
  if (g && a > g.t) return {ok: false, t: `${st.a} 時後才比較穩，但最晚 ${g.hm} 就要出發`};
  return {ok: true, t: on ? `現在到 ${st.z} 時最穩` : st.txt};
}
// 選到的那一格：先講能不能去、幾點去，再放時段和風向；怎麼扣分的收起來
function detailHtml0(P, iso, today, cols){
  const r = score(P, iso, mode), k = `<p class="k">${iso === today ? "今天 " : iso === addDay(today, 1) ? "明天 " : ""}${md(iso)} ${wdn(iso)}</p>`;
  if (!r) return `<div class="dh"><div>${k}<h2>${esc(P.name)}</h2></div></div><p class="v">這天的預報查不到</p>`;
  const d = r.d, st = d.backup ? null : steady(P, iso, mode), [sr, ss] = st ? [st.sr, st.ss] : sun(iso, ...P.ll), T = tags(P, r, mode, iso), air = (airOf(iso) || {t: []}).t;
  const wgs = st && st.txt ? st.b.filter(x => x.h + 3 > st.a && x.h < st.z && x.g != null).map(x => x.g) : [], wg = wgs.length ? Math.max(...wgs, d.gObs ? d.gust : 0) : null, bt = bestTime(st, P, iso), C = cellsOf(st, P, iso, d);
  // 展望只看建議去的那段，沒有就看整個白天
  const inBest = bt && bt.ok ? C.cells.filter(c => c.to > st.a && c.h < st.z) : [], vc = inBest.length ? inBest : C.cells, words = vc.map(c => c.wx),
    sure = vc.some(c => c.wx === "有雨" || c.wx === "雷雨" && parseInt(c.r) >= 70);
  const tmp = tmpOf(P, d);
  const cz = causesL(r, 2).join("、"), go = bt && !bt.ok ? bt.t : bt ? `${bt.t}，降雨 ${st.p}%${st.p ? " 以下" : ""}${wg != null && !gustLow(P, iso, d, C.cells) ? `、${GWL(bft(wg))}` : ""}` : "";
  // 過了最晚出發時間還寫「14–17 時最穩」，等於叫人摸黑
  const late = tooLate(P, iso, mode), vd = r.lv <= 2 && late ? [`今天來不及了，${isDark(P, iso) ? "天黑了" : `天黑前${mode === "bike" ? "騎不回來" : "下不了山"}`}`, cz].filter(Boolean).join("；") : r.lv <= 1 ? go || (cz ? `小問題：${cz}` : pending(r) ? `${pending(r)}，其他都不錯` : "整天都不錯") : r.lv === 2 ? [cz, bt && bt.t + (bt.ok && st.p >= 30 ? `，降雨 ${st.p}%` : "")].filter(Boolean).join("；") : `${late ? `今天來不及了${isDark(P, iso) ? "，天黑了" : ""}；` : ""}${cz}${st && st.wet && !isDark(P, iso) ? "，" + st.wet : ""}`;
  // 週末的分數每天記一次，跳動大就提醒
  const g = rangeOf(iso, r), jump = isWkd(iso) && iso > today && trend(iso, w => w[P.id] ? w[P.id][0] : null, r.s).tag === "在變";
  const note = [d.backup ? "氣象署資料停了，改用模式估" : d.oldFrom ? `這是 ${md(d.oldFrom)} 的預報` : "", g ? `還早，分數可能在 ${g.lo}–${g.hi}` : "", jump ? `這幾天分數跳動大，${again(cols)}再看` : ""].filter(Boolean);
  const gt = r.lv <= 2 ? goTime(P, iso, st, C.cells, r) : null, goT = bt && !bt.ok ? null : gt;
  // 傳給朋友的字：和畫面同一套說法；路線只寫去哪，不寫從哪出發。今天的加上幾點看的，「現在到」晚點讀才不會誤會
  const share = r.lv <= 2 && !late ? [`${shortN(P)} ${md(iso)} ${wdn(iso)}${OFFDAY[iso] ? `・${OFFDAY[iso]}` : ""}${iso === today ? `（${hm(tp(nowMs()).h)} 看的）` : ""}`, `${r.s} 分，${LB2[r.lv]}`, goT && go ? (r.lv === 2 ? cz : "") : vd, [r.lv <= 1 && go && cz ? `小問題：${cz}` : "", wxOf(d), tmp].filter(Boolean).join("・"), goT ? `${goT}` : "", note.join("・"), iso === today ? warnLine() : ""].filter(Boolean).join("\n") : "";
  return `<div class="dh"><div>${k}<h2>${esc(P.name)}</h2></div><p class="sc l${late ? 4 : r.lv}"><span>${late ? "來不及" : LB2[r.lv]}</span><b>${r.s}</b></p></div>${OFFDAY[iso] ? `
<p class="s off">${OFFDAY[iso]}${/補假$/.test(OFFDAY[iso]) ? "" : "放假"}</p>` : ""}
<p class="v">${esc(vd).replace(/降雨 \d+%( 以下)?|\d+ 小時內/g, nwr)}</p>
<p class="s dup">${[r.lv <= 1 && go && cz ? cz : "", wxOf(d), tmp].filter(Boolean).map(x => `<span class="nw">${esc(x)}</span>`).join("・")}</p>${note.length ? `
<p class="s wn">${note.map(x => `<span class="nw">${esc(x)}</span>`).join("・")}</p>` : ""}
${stripHtml(C, P, iso, d)}${iso === today && r.lv <= 2 && !late ? `
<p class="cams"><a href="${RADAR}" target="_blank" rel="noopener noreferrer">出門前看雨雲雷達 ↗</a></p>` : ""}
${r.lv <= 2 ? adHtml(P, iso, d, words, sure, goT) : ""}
${r.lv <= 2 && !late && T.length ? `<p class="tags">${T.map(t => `<span>${esc(t)}</span>`).join("")}</p>` : ""}${share ? `
<button type="button" class="rm" id="sh" data-t="${esc(share)}">傳給朋友</button>
<p class="s shs" id="shS" role="status"></p>` : ""}
<details class="how"><summary>為什麼是 ${r.s} 分</summary>
<ul class="why">${r.L.length ? r.L.map(([t, p]) => `<li${/^風 \d+ 級$/.test(t) ? ` data-aw="${d.wind}"` : ""}><span>${esc(plainWhy(t, d))}</span><b>−${p}</b></li>`).join("") + `<li class="tot"><span>扣分合計</span><b>−${r.tot}</b></li>` : `<li class="ok">沒有扣分</li>`}${r.s < 100 - r.tot ? `<li><span>${r.d.pop3To != null ? `逐三小時預報只到 ${r.d.pop3To} 時，後面不確定` : r.d.pop == null ? "降雨機率查不到" : capWord(r)}，最高只給 ${r.s} 分</span></li>` : ""}</ul>
<p class="sub">日出 ${hm(sr)}・日落 ${hm(ss)}${d.wind != null ? `・平均${AW(d.wind)}（${d.wind}級）` : ""}・晚上${esc(d.wxN || "查不到")}。${air.length ? esc(air.join("・")) + "。" : ""}${P.dT ? `溫度已換算成山上：比預報點高，冷 ${-P.dT}°C。` : ""}${d.mm != null ? `模式估出門時段（${OUT[mode].join("–")} 時）雨量約 ${d.mm} mm。` : ""}晚上降雨${d.popN == null ? "查不到" : ` ${d.popN}%`}。${d.conf ? `三個模式比對：${esc(d.conf.txt)}，把握度${d.conf.lv}${d.conf.lv !== "高" ? "，所以「可能」的範圍放寬" : ""}。` : ""}${st && st.part ? esc(st.part) : ""}${!st ? "氣象署這天沒有逐三小時預報，時段用模式估的雨量和陣風。" : ""}</p>
</details>${P.id !== pick[mode] || rowsOf(mode, cols, false).includes(P) ? "" : `
<button type="button" class="rm" id="rm">把${esc(shortN(P))}從表格拿掉</button>`}`;
}
function render(){
  const $ = id => document.getElementById(id), ds = days(), today = tp(nowMs()).iso, base = todayIso(ds), cols = base ? ds.filter(x => x >= base).slice(0, colN(base)) : [],
    // cols 是結論看的日子；傍晚起結論改看明天，但今天那條和那欄留到半夜
    list = cols.length && cols[0] !== today && ds.includes(today) ? [today, ...cols] : cols;
  // 一打開先選第一天最好的那條；頁面開著、選到的日子過了就換成第一天，路線留著
  if (cols.length && sel && !list.includes(sel.d)) { sel = {...sel, d: cols[0]}; open = false; }
  if (cols.length && !sel) { const b = topOf(mode, MAIN(), cols[0]); sel = {m: mode, p: b ? b.P.id : MAIN()[0].id, d: cols[0]}; }
  const P = curP();
  $("head").innerHTML = headHtml(cols);
  $("tbl").innerHTML = cols.length ? tableHtml(list, cols) : ""; $("tbl").hidden = !cols.length;
  // 細節接在選到的那天下面；先把它移出來，重畫清單時才不會一起被清掉
  const wk = $("wk"), dt = $("dt"), box = $("list"); wk.hidden = !cols.length; wk.append(dt);
  $("routes").innerHTML = cols.length ? routesHtml(cols) : ""; $("wkT").textContent = `${P.name}・${list.length > cols.length ? "今天和" : ""}接下來 ${cols.length} 天`;
  box.innerHTML = cols.length ? list.map(D => dayHtml(P, D, today)).join("") : "";
  // 同一天同一條重畫（調來回時間）時，打開看的扣分不要自己收起來
  const key = cols.length ? `${P.id} ${sel.d}` : "", keepHow = dt.dataset.k === key && !!dt.querySelector(".how[open]");
  dt.innerHTML = cols.length ? detailHtml(P, sel.d, today, cols) : ""; dt.hidden = !cols.length || !open; dt.dataset.k = key;
  if (keepHow && open) dt.querySelector(".how").open = true;
  if (cols.length) box.querySelector(`[data-d="${sel.d}"]`).after(dt);
  // 平日先看週末，現在雨況放下面；六日和放假當天要出門，雨況提到最前面
  ((isWkd(today) || OFFDAY[today]) && list[0] === today ? $("head") : $("info")).after($("now"));
  const age = ASOF ? (nowMs() - ASOF.ms) / 36e5 : 99, mt = $("meta"), t = ASOF ? DATA.time.replace(/\s*\(.\)\s*/, " ") : "查不到";
  mt.className = "meta" + (age > 30 ? " bad" : "");
  // 每日排程連續兩天以上沒更新：頁面最上面明顯提示
  const sd = ASOF ? daysBetween(ASOF.iso, today) : 99, sb = $("stale");
  sb.hidden = sd < 2; if (sd >= 2) sb.textContent = ASOF ? `預報已經 ${sd} 天沒更新（停在 ${md(ASOF.iso)}），分數只能參考。請到 GitHub Actions 看「抓預報」有沒有失敗。` : "預報資料讀不到，分數只能參考。請到 GitHub Actions 看「抓預報」有沒有失敗。";
  // 每一段不拆行，免得「更新」兩個字單獨掉到下一行
  mt.innerHTML = !ds.length ? esc(`預報已過期（氣象署 ${t}）。`) : [`氣象署 ${t} 預報`, DATA.om && DATA.om.time ? `雨量陣風 ${DATA.om.time}` : "", age <= 30 ? "每天早中晚更新" : ASOF ? `已經 ${sd} 天沒更新` : ""].filter(Boolean).map(x => `<span class="nw">${esc(x)}</span>`).join("・");
  // 其他路線：點了就加進表格最後一列
  const chip = (m, p) => `<button type="button" data-m="${m}" data-id="${p.id}" aria-pressed="${m === mode && p.id === P.id}">${esc(p.other ? p.name : shortN(p))}</button>`, group = (t, m, L) => L.length ? `<span class="gh">${esc(t)}</span>${L.map(p => chip(m, p)).join("")}` : "";
  $("chips").innerHTML = group("騎車", "bike", PLACES.bike) + [...new Set(mainOf("hike").map(p => p.grp))].map(g => group("爬山・" + (g || "其他"), "hike", mainOf("hike").filter(p => p.grp === g))).join("") + group("爬山・新北", "hike", PLACES.hike.filter(p => p.other));
  $("place").textContent = P.desc;
  $("vf").textContent = verifyText(); renderFb();
  // 週末預報（週三到週五看到的）準不準
  const wr = wkRows(35, 2, 4), vw = $("vfw"), wkN = new Set(wr.map(r => r.D)).size;
  const pc = k => { const v = wr.filter(r => r[k] != null); return v.length ? `${Math.round(v.filter(r => r[k]).length / v.length * 100)}%` : "－"; };
  vw.hidden = !wr.length; if (wr.length) vw.textContent = `週末預報（提前 2–4 天）猜對率：好不好去 ${pc("sHit")}・下雨 ${pc("rHit")}・陣風 ${pc("gHit")}（${wkN} 天）`;
  $("tuneLi").innerHTML = `<b>每週調整：</b>每週日晚上比對週間看到的週末預報和週末實測，偏差明確才小幅調。現在：騎車降雨每 1% 扣 ${(+TUNE.rkBike).toFixed(1)} 分、爬山 ${(+TUNE.rkHike).toFixed(1)} 分；降雨機率查不到時雨的扣分 ×${(+TUNE.nopScale).toFixed(1)}，陣風扣分 ×${(+TUNE.gScale).toFixed(1)}。${TUNE.note ? esc("最近一次：" + TUNE.note.replace(/平均(多|少)估 [\d.]+ 級/g, (_, x) => `常常估得太${x === "多" ? "大" : "小"}`)) : "還沒調過。"}`;
  const wn = $("warn"); wn.textContent = warnLine(); wn.hidden = !warnLine();
  const cm = $("cams"); cm.hidden = !P.cams; $("info").querySelector("summary").textContent = P.cams ? "路線說明・即時影像" : "路線說明";
  cm.innerHTML = P.cams ? `${P.cams.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join("")}${P.camNote ? esc(P.camNote) : ""}` : "";
  renderNow(cols);
  // 手機跳出分享選單；沒有就複製，再不行就把字列出來給人長按
  const sh = $("sh"); if (sh) sh.onclick = async () => { const text = `${sh.dataset.t}\n${$("off").hidden ? "" : "沒網路時看的，可能是舊資料\n"}${location.href.split(/[?#]/)[0]}`, say = m => { const e = $("shS"); if (e) e.textContent = m; };
    if (navigator.share) { try { await navigator.share({text}); return; } catch (e) { if (/^(Abort|InvalidState)Error$/.test(e.name)) return; } }
    try { await navigator.clipboard.writeText(text); say("複製好了，貼到聊天室就行"); } catch (e) { say(`這個瀏覽器不能自動複製，長按下面的字來複製\n${text}`); } };
  const rm = $("rm"); if (rm) rm.onclick = () => { pick[mode] = HOME[mode]; sel = null; open = false; save(); render(); scrollTo(0, 0); };
  // 選到的那天捲進畫面：已經看得到就不動
  const seeRow = D => { const e = $("list").querySelector(`[data-d="${D}"]`); if (!e) return; const y = e.getBoundingClientRect(); if (y.top < 0 || y.bottom > innerHeight - 200) e.scrollIntoView({behavior: "smooth", block: "start"}); };
  box.querySelectorAll(".row").forEach(b => b.onclick = () => { const D = b.dataset.d, y = b.getBoundingClientRect().top; open = !(open && sel.d === D); sel = {m: mode, p: P.id, d: D}; render();
    const e = $("list").querySelector(`[data-d="${D}"]`); if (!e) return; e.focus({preventScroll: true}); scrollBy(0, e.getBoundingClientRect().top - y); if (open) seeRow(D); });
  $("routes").querySelectorAll("button").forEach(b => b.onclick = () => { const {m, p} = b.dataset; mode = m; sel = {m, p, d: sel.d}; save(); render(); const e = $("routes").querySelector(`[data-m="${m}"][data-p="${p}"]`); if (e) e.focus({preventScroll: true}); });
  // 從表格點：上面換成那條路線，展開那天並捲過去
  document.querySelectorAll("#tbl .c").forEach(c => c.onclick = () => { mode = c.dataset.m; sel = {m: mode, p: c.dataset.p, d: c.dataset.d}; open = true; save(); render(); const on = $("list").querySelector(`[data-d="${sel.d}"]`); if (on) on.focus({preventScroll: true}); seeRow(sel.d); });
  document.querySelectorAll("#dt [data-rt]").forEach(b => b.onclick = () => { const P = curP(), v = Math.min(8, Math.max(0.5, rtOf(P) + +b.dataset.rt)), k = b.dataset.rt;
    if (v === P.rt) delete myRt[P.id]; else myRt[P.id] = v; save(); render(); const n = document.querySelector(`#dt [data-rt="${k}"]`); if (n) n.focus({preventScroll: true}); });
  document.querySelectorAll("#chips button").forEach(x => x.onclick = () => { mode = x.dataset.m; pick[mode] = x.dataset.id; sel = {m: mode, p: x.dataset.id, d: sel ? sel.d : cols[0]}; open = false; save(); $("more").open = false; render(); $("wk").scrollIntoView({behavior: "smooth", block: "start"}); });
}
// 氣象站實測風（NOW.wd，可有可無）：路線附近幾站取最大
function windNow(P){
  if (!P.wd || !NOW.wd || !NOW.wd.at) return null;
  const rs = P.wd.map(k => [k, NOW.wd[k]]).filter(([, r]) => Array.isArray(r) && r[0] != null);
  if (!rs.length) return null;
  const w = Math.max(...rs.map(([, r]) => r[0])), gs = rs.map(([, r]) => r[1]).filter(x => x != null), g = gs.length ? Math.max(...gs) : null;
  const bike = mode === "bike", lv = Math.max(w + 2, g ?? 0), c = lv >= (bike ? 7 : 8) ? "r3" : lv >= (bike ? 6 : 7) ? "r1" : "r0";
  const b = Math.max(g ?? 0, avgLv(w));
  return {b, c, t: g != null && g >= avgLv(w) ? GWL(g) : AWL(w), n: rs.map(([k]) => k).join("、")};
}
function nowLine(P){
  const s = stNow(P), cm = camOf(P), rd = NOW.radar || {}, nx = rdOf(P);
  const stn = s ? s.rs.map(([k]) => k).join("、") : "附近沒有";
  const rain = s ? s : {t: "查不到", c: "rn", wet: 0};
  let road, rc, rsrc;
  if (cm && cm.road === "乾" && rain.wet === 2) { road = "濕"; rc = "r3"; rsrc = `雨量站剛有雨・鏡頭 ${cm.name} ${cm.at} 那時還乾`; }
  else if (cm && (cm.road === "乾" || cm.road === "濕")) { road = cm.road; rc = cm.road === "乾" ? "r0" : "r3"; rsrc = `鏡頭 ${cm.name} ${cm.at}`; }
  else {
    road = rain.wet === 2 ? "濕" : rain.wet === 1 ? "可能還濕" : rain.c === "rn" ? "不確定" : "大致乾";
    rc = rain.wet === 2 ? "r3" : rain.wet === 1 ? "r1" : rain.c === "rn" ? "rn" : "r0";
    rsrc = "推估：雨量站過去 1、3 小時雨量";
  }
  const fg = fogNow(P), wl = windNow(P), nc = nx === "不會下" ? "r0" : nx === "可能下" ? "r1" : nx === "會下" ? "r3" : "rn";
  const bad = rain.wet === 2 || road === "濕" || nx === "會下" ? "r3" : rain.wet || nx === "可能下" || road === "可能還濕" ? "r1" : rain.c === "rn" && !nx ? "rn" : "r0";
  return {bad, nx, road, rain, cm, html: `<li><b class="nn">${esc(P.name)}</b>
<span class="k">現在</span><span class="v ${rain.c}">${rain.t}</span><span class="s">雨量站：${esc(stn)}</span>
<span class="k">${isBikeP(P) ? "路面" : "步道"}</span><span class="v ${rc}">${road}</span><span class="s">${esc(rsrc)}</span>${cm && cm.list ? `
<span class="k"></span><span class="v"></span><span class="s">${cm.list.map(x => esc(`${x.name} ${x.at || ""} ${x.road || "看不清"}`)).join("・")}</span>` : ""}
<span class="k">等下</span><span class="v ${nc}">${nx ? "1 小時內" + nx : "查不到"}</span><span class="s">${rd.at ? `推估：Open-Meteo 下一格雨量（${esc(rd.at)}）` : "模式雨量查不到"}</span>${wl ? `
<span class="k">風</span><span class="v wd ${wl.c}">${wl.t}</span><span class="s">氣象站：${esc(wl.n)} ${esc(NOW.wd.at)}</span>` : ""}${fg ? `
<span class="k">霧</span><span class="v ${fg.fog ? "r1" : "r0"}">${fg.fog ? "有霧" : "沒霧"}</span><span class="s">${esc(fg.fog ? fg.txt : (NOW.vis && NOW.vis.at ? "能見度 " : "鏡頭 ") + fg.seen.join("、") + " " + fg.at)}</span>` : ""}</li>`, wl, fg};
}
function renderNow(cols){
  const box = document.getElementById("now"); box.hidden = !nowOk(); if (!nowOk()) return;
  const tm = document.getElementById("nowTm"), ob = new Date(NOW.obs);
  const mins = Math.round((nowMs() - ob.getTime()) / 6e4);
  const [, mo, dd, hh, mi] = NOW.obs.match(/^\d+-(\d+)-(\d+)T(\d+):(\d+)/).map(Number);
  // 晚上 22 點到早上 6 點之間本來就不抓：看的是昨晚最後一次就講不更新，別像壞掉。3 小時內照舊寫幾小時前，更早就停掉的照舊警告；早上留到 9 點，等第一次更新上線
  const h1 = tp(nowMs()).h, night = mins > 180 && mins < 720 && (h1 >= 20 || h1 < 9) && (hh >= 20 || hh < 5), old = !(mins <= 90);
  tm.className = "tm" + (old && !night ? " old" : "");
  // 超過 3 小時，左邊那行已經寫「幾小時前的，先別參考」，右邊只放時間（不是今天就加日期）
  const ago = mins >= 2880 ? daysBetween(NOW.obs.slice(0, 10), tp(nowMs()).iso) + " 天" : mins >= 120 ? Math.floor(mins / 60) + " 小時" : mins + " 分鐘", notToday = ob.toLocaleDateString("sv", {timeZone: "Asia/Taipei"}) !== tp(nowMs()).iso;
  tm.textContent = (notToday ? `${mo}/${dd} ` : "") + `${pad(hh)}:${pad(mi)}` + (old && mins <= 180 ? `・可能過期（${ago}前）` : "");
  // 摘要和下面清單都只講表格裡有的，不然點象山卻寫「12 座都沒下」
  const show = cols && cols.length ? rowsOf(mode, cols) : MAIN(), Ls = show.map(P => [P, nowLine(P)]), rdN = mode === "bike" ? "路面" : "步道";
  document.getElementById("nowFull").textContent = `${mo}/${dd} ${pad(hh)}:${pad(mi)} 更新・雨量、風、能見度是測站實測；「${rdN}」由雨量站過去 1、3 小時雨量推估，「等下」由 Open-Meteo 下一格雨量推估，都不是親眼看到的。`;
  const sm = document.getElementById("nowSum"), n = Ls.length, CN = "零一二三四五六七八九十";
  const all = n === 2 ? (mode === "bike" ? "兩條" : "兩座") : n > 10 ? `${n} 座` : CN[n] + (mode === "bike" ? "條" : "座");
  const bad = Ls.filter(([, x]) => x.bad === "r3" || x.bad === "r1"), G = (c, t) => `<span class="seg2"><b class="${c}">${t}</b></span>`, S = t => `<span class="seg2">${t}</span>`;
  const short = P => mode === "bike" ? "往" + P.name.split("→").pop() : P.cn || P.name.split("・").pop();
  if (night) sm.innerHTML = G("rn", "半夜不更新，") + G("rn", "早上再看");
  else if (mins > 180) sm.innerHTML = G("rn", `${ago}前的資料，`) + G("rn", "先別參考");
  else if (!bad.length) {
    const nxAll = Ls.every(([, x]) => x.nx === "不會下"), unk = Ls.filter(([, x]) => x.rain.c === "rn");
    const camDry = Ls.every(([, x]) => x.road === "乾"), dry = Ls.every(([, x]) => x.road === "乾" || x.road === "大致乾");
    // 有一條以上看好幾台鏡頭：路面乾後面寫幾台鏡頭看到乾
    const cT = Ls.reduce((a, [, x]) => a + (x.cm ? x.cm.n || 1 : 0), 0), cD = Ls.reduce((a, [, x]) => a + (x.cm ? (x.cm.list ? x.cm.nDry : x.cm.road === "乾" ? 1 : 0) : 0), 0), multi = Ls.some(([, x]) => x.cm && x.cm.list);
    const dryT = rdN + (camDry ? "乾" : "大致乾") + (multi && cT ? `（鏡頭 ${cD}/${cT} 台乾）` : "");
    sm.innerHTML = unk.length === n ? G("rn", "雨量站查不到") + (dry ? "・" + S(dryT) : "")
      : (unk.length ? G("r0", Ls.filter(([, x]) => x.rain.c !== "rn").map(([P]) => short(P)).join("、") + "沒下") + "・" + S(unk.map(([P]) => short(P)).join("、") + "查不到")
      : G("r0", all + "都沒下") + (dry ? "・" + S(dryT) : "")) + (nxAll ? "・" + S("1 小時內不會下") : "");
  } else if (bad.length === n && n > 2 && Ls.every(([, x]) => x.nx === "會下" && (x.rain.wet === 2 || x.road === "濕")))
    sm.innerHTML = G("r3", `${all}都有雨或路濕，1 小時內還會下`);
  // 山多：超過 4 座有狀況就只寫幾座，不一座一座列
  // 山多：超過 4 座有狀況就只寫幾座。只是「等下可能下」的不算「有雨或路濕」（2026-12-21 稽核：原本 12 座都沒下也寫成有雨或路濕）
  else if (bad.length > 4) { const wet = bad.filter(([, x]) => x.rain.wet || x.road === "濕" || x.road === "可能還濕"), soon = bad.filter(e => !wet.includes(e) && (e[1].nx === "會下" || e[1].nx === "可能下"));
    const nxT = L => L.every(([, x]) => x.nx === "會下") ? "1 小時內會下" : "1 小時內可能下";
    sm.innerHTML = !wet.length ? G(bad.some(([, x]) => x.nx === "會下") ? "r3" : "r1", `${all}都沒下${soon.length === n ? `，${nxT(soon)}` : soon.length ? `，${soon.length} 座${nxT(soon)}` : ""}`)
      : G(bad.some(([, x]) => x.bad === "r3") ? "r3" : "r1", `${n} 座裡 ${wet.length} 座有雨或路濕${soon.length ? `，${soon.length} 座等下可能下` : ""}`); }
  else {
    // 狀況一樣的合成一句：「七星山、大屯山、面天山 路濕」
    const st = x => x.rain.wet === 2 ? x.rain.t + (x.rain.t === "剛停" && x.nx === "會下" ? "，等下又會下" : "") : x.road === "濕" ? "路濕" + (x.cm && x.cm.list && x.rain.wet !== 2 ? `（${x.cm.name}）` : "") + (x.nx === "會下" ? "，等下會下" : "") : x.nx === "會下" ? "等下會下" : x.nx === "可能下" ? "等下可能下" : "可能還濕";
    const gs = []; bad.forEach(([P, x]) => { const t = st(x), g = gs.find(g => g.t === t); if (g) { g.P.push(P); if (x.bad === "r3") g.c = "r3"; } else gs.push({t, c: x.bad, P: [P]}); });
    sm.innerHTML = gs.map(g => g.P.length > 1 && g.P.length < n ? `<span class="seg2 gp"><b class="${g.c}">${g.P.map(P => `<span class="nwi">${short(P)}</span>`).join("、")} <span class="nwi">${g.t}</span></b></span>` : G(g.c, `${g.P.length === n && n > 1 ? all + "都" : short(g.P[0]) + " "}${g.t}`)).join("、");
  }
  const windy = mins <= 180 ? Ls.filter(([, x]) => x.wl && x.wl.c !== "r0") : [];
  const foggy = mins <= 180 ? Ls.filter(([, x]) => x.fg && x.fg.fog) : [];
  // 同一區兩座以上都起霧或風大，就寫區名，不一座一座列（例如「陽明山區起霧」）
  const byGrp = (L, f) => { const out = [], used = new Set();
    L.forEach(([P, x]) => { if (used.has(P.id)) return; const same = P.grp ? L.filter(([Q]) => Q.grp === P.grp) : [];
      if (same.length >= 2) { same.forEach(([Q]) => used.add(Q.id)); out.push(f(P.grp, same)); } else { used.add(P.id); out.push(f(short(P), [[P, x]])); } });
    return out.join("、"); };
  if (foggy.length) sm.innerHTML += "・" + byGrp(foggy, (nm) => G("r1", `${nm}起霧`));
  // 每條都風大而且一樣大：「兩條都風大」
  if (windy.length === n && n > 1 && windy.every(([, x]) => x.wl.t === windy[0][1].wl.t)) sm.innerHTML += "・" + G(windy.some(([, x]) => x.wl.c === "r3") ? "r3" : "r1", `${all}都${has(windy[0][1].wl.t)}`);
  else if (windy.length) sm.innerHTML += "・" + byGrp(windy, (nm, L) => { const top = L.reduce((a, b) => b[1].wl.b > a[1].wl.b ? b : a)[1].wl;
    return G(L.some(([, x]) => x.wl.c === "r3") ? "r3" : "r1", `${nm}${has(top.t)}`); });
  // 不自動展開：摘要那行已經說了重點，展開會把今天的卡片擠到下面
  // 過了 3 小時就不列，免得綠字「沒下」被當成現在
  document.getElementById("nowList").innerHTML = mins > 180 ? "" : show.map(P => nowLine(P).html).join("");
}
const NM = {"6301100": "臺北市士林區", "6301200": "臺北市北投區", "6301000": "臺北市內湖區", "6300400": "臺北市中山區", "6300200": "臺北市信義區", "6300500": "臺北市中正區", "6300600": "臺北市大同區", "6300800": "臺北市文山區", "6300900": "臺北市南港區", "E028": "陽明山遊客中心",
  "6502700": "新北市金山區", "6501000": "新北市淡水區", "6502400": "新北市平溪區", "6502600": "新北市貢寮區", "6502900": "新北市烏來區"};
document.getElementById("src").innerHTML = `中央氣象署鄉鎮預報與國家公園預報（一條路線經過幾個區，就把那幾區的降雨機率和風取最高）：${Object.keys(DATA.P).map(id => `<a href="${CWA(id)}">${esc(NM[id] || id)}</a>`).join("、")}。資料時間 ${esc(DATA.time)}。<br>一週表（白天／晚上）和逐三小時表都由程式從氣象署開放資料平臺抓取，早上 6:47 一次，中午、傍晚氣象署發新的再各抓一次，GitHub 忙的時候會晚幾小時。<br>雨量（mm）和陣風來自 <a href="https://open-meteo.com/">Open-Meteo</a>（Weather data by Open-Meteo.com，CC BY 4.0），是數值模式估計，取 ${DATA.om && DATA.om.g ? Object.keys(DATA.om.g).filter(k => !k.includes("+")).length : 0} 個格點；士林→關渡取市區和${DATA.om && DATA.om.g && DATA.om.g.gd ? "關渡" : "淡水河口"}兩格、士林→內湖取市區和內湖兩格，都取較大的。模式陣風比氣象署預報的風大很多，或比附近氣象站實測大一截，陣風只扣一半；今天實測陣風比模式大，就用實測；資料時間 ${esc(DATA.om ? DATA.om.time : "查不到")}。畫面上先寫風小、有點風、風有點大、風大、風很大、強風、危險強風，括號裡是蒲福風級，各是多快寫在「分數怎麼算」。空氣品質（AQI，美國標準，來自 CAMS）和紫外線也是 Open-Meteo 的模式推估。<br>起霧（爬山和陽明山上山才算）：今天看氣象署鞍部、陽明山、臺北站的能見度和天氣欄（每小時抓，能見度 1 公里以下或天氣寫「霧」就算）；其他天看 Open-Meteo 900 百帕濕度（約七星山頂高度，只有陽明山）≥97% 的白天時段過半，或氣象署預報天氣寫「霧」。<br>現在雨況裡的「風」是氣象署臺北市自動站的實測風和陣風（<a href="https://www.cwa.gov.tw/V8/C/W/OBS_County.html?ID=63">縣市測站列表</a>），每小時抓一次。路面乾濕由雨量站過去 1、3 小時雨量推估，「1 小時內會不會下」由 Open-Meteo 下一格（1 小時）雨量推估：0.7 mm 以上算會下、0.1 mm 以上算可能下，兩者都不是鏡頭或雷達實況。<br>降雨機率優先用逐三小時表（今天只看還沒過的時段），沒有才用一週表。一週預報的降雨機率只給前三天。日出日落用公式算，和氣象署差一兩分鐘。`;
// ---- 出門回來，分數準嗎：好不好騎只有去過的人知道，對帳只對得到雨和風。只存在這台手機，不外傳 ----
// 比的是早上記下的分數（VERIFY.p），不是現在畫面上的：出門前看到的是那個
const FB = {}, FBW = {"0": "差不多", "1": "比分數好", "-1": "比分數差"};
// 存之前也再讀一次：開兩個分頁時才不會互相蓋掉
function loadFb(){
  let s, o = {}; try { s = localStorage.getItem("rh3fb"); } catch (e) { return; } // 不讓讀的瀏覽器：留著這次開頁記的
  try { o = JSON.parse(s || "{}") || {}; } catch (e) {}
  Object.keys(FB).forEach(k => delete FB[k]);
  for (const [k, x] of Object.entries(o)) if (/^\d{4}-\d\d-\d\d \w+$/.test(k) && x && typeof x.s === "number" && /^(0|1|-1)$/.test(x.v)) FB[k] = {s: x.s, v: String(x.v)};
}
loadFb();
let fbD = null, fbP = null, fbAll = false;
const placeOf = id => [...PLACES.bike, ...PLACES.hike].find(p => p.id === id);
const fbLines = () => Object.keys(FB).sort().reverse().map(k => { const [d, id] = k.split(" "), P = placeOf(id); return P ? `${md(d)} ${shortN(P)} ${FB[k].s} 分：${FBW[FB[k].v]}` : ""; }).filter(Boolean);
function renderFb(msg = ""){
  const $ = id => document.getElementById(id), t = tp(nowMs()), rec = (VERIFY && VERIFY.p) || {}, ds = [t.iso, addDay(t.iso, -1)], L = fbLines();
  // 中午前多半是在講昨天。今天沒記到分數也不自動換成昨天，不然會記錯天
  if (!ds.includes(fbD)) { fbD = t.h < 12 && rec[ds[1]] ? ds[1] : ds[0]; fbP = null; }
  const p = rec[fbD] || {}, ids = Object.keys(p).filter(placeOf); if (!ids.includes(fbP)) fbP = null;
  const cur = fbP && FB[`${fbD} ${fbP}`], b = (k, v, on, x) => `<button type="button" data-${k}="${v}" aria-pressed="${on}">${esc(x)}</button>`, grp = (l, h) => `<div class="chips" role="group" aria-label="${l}">${h}</div>`;
  const none = !Object.keys(rec).length ? "分數紀錄讀不到，晚點再來。" : fbD !== t.iso ? "昨天早上沒記到分數，這趟沒辦法比。" : t.h < 12 ? "今天的分數還沒記到，晚點再來。" : "今天早上沒記到分數，這趟沒辦法比。";
  $("fbBody").innerHTML = grp("哪一天", ds.map(d => b("d", d, d === fbD, `${d === t.iso ? "今天" : "昨天"} ${md(d)}`)).join(""))
    + (!ids.length ? `<p class="s">${none}</p>` : grp("去了哪", ids.map(id => b("p", id, id === fbP, shortN(placeOf(id)))).join(""))
    + (fbP ? `<p class="v">早上給 ${esc(shortN(placeOf(fbP)))} ${p[fbP][0]} 分，實際去呢？</p>` + grp("實際", ["0", "1", "-1"].map(v => b("v", v, !!cur && cur.v === v, FBW[v])).join("")) : `<p class="s">點你去的那條。只列每天有記分數的，其他路線沒辦法比。</p>`));
  // 這一行不能跟著重畫，報讀軟體才會念
  $("fbS").textContent = msg;
  $("fbLog").innerHTML = L.length ? `<p class="s">記了 ${L.length} 次：${["0", "1", "-1"].map(v => `${FBW[v]} ${Object.values(FB).filter(x => x.v === v).length}`).join("、")}</p><p class="s log">${(fbAll ? L : L.slice(0, 10)).map(esc).join("<br>")}</p><button type="button" class="rm" data-copy="1">複製全部紀錄</button>` : "";
  document.querySelectorAll("#fb button").forEach(x => x.onclick = async () => {
    const {d, p: id, v, copy} = x.dataset, k = `${fbD} ${fbP}`; let m = "";
    if (copy) { try { await navigator.clipboard.writeText(fbLines().join("\n")); m = "複製好了，貼給幫你調分數的人"; } catch (e) { fbAll = true; m = "這個瀏覽器不能自動複製，長按下面的紀錄來複製"; } }
    else if (d) { fbD = d; fbP = null; } else if (id) fbP = id;
    else { // 再按一次同一個就是取消
      const off = x.getAttribute("aria-pressed") === "true"; // 照按下當時看到的決定，別的分頁剛存的不算
      loadFb(); if (off) delete FB[k]; else FB[k] = {s: p[fbP][0], v};
      const still = [tp(nowMs()).iso, addDay(tp(nowMs()).iso, -1)].includes(fbD); // 放著過了兩天才按：那天的按鈕會收掉
      try { localStorage.setItem("rh3fb", JSON.stringify(FB)); m = !FB[k] ? "取消了" : still ? "記下了，再按一次可以取消" : "記下了"; } catch (e) { m = "這個瀏覽器不讓網頁存東西，關掉就會不見"; }
    }
    const q = Object.entries({...x.dataset}).map(([a, z]) => `[data-${a}="${z}"]`).join(""); renderFb(m); const e = document.querySelector("#fb button" + q); if (e) e.focus({preventScroll: true});
  });
}
render();
return {PLACES, score, tp, nowMs, bft, verifyRows, addDay, dobj, weeklyStats, sun, daysBetween, colN, goalDays, holOf, OFFDAY};
}
if (typeof globalThis !== "undefined") globalThis.bootWeather = bootWeather;
