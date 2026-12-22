// 評分、文字、版面：從原本的單頁原封不動搬過來，只有「資料從哪來」和鏡頭／雷達的說法改掉。
// 瀏覽器（loader.js）和 node（scripts/lib/engine.mjs）跑的是同一份，對帳和頁面的分數才會一致。
function bootWeather({DATA, MM, NOW, TUNE, VERIFY}){
const WD = "日一二三四五六";
const LB = ["很適合","可以去","勉強","不建議","別去"];
const lvOf = s => s >= 85 ? 0 : s >= 70 ? 1 : s >= 50 ? 2 : s >= 20 ? 3 : 4;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const mx = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);
const mn = (a, b) => a == null ? b : b == null ? a : Math.min(a, b);
// 台北時間的「現在」；測試時可設 window.__T
const nowMs = () => (typeof window !== "undefined" && window.__T) || Date.now();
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
const hm = x => { const m = Math.round(x * 60); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

// ---- Open-Meteo 逐三小時雨量（mm）和陣風（m/s） ----
const BFT = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
const bft = v => v == null ? null : BFT.filter(x => v >= x).length;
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
// 前一晚 18 時到當天 6 時的雨量
function omNight(P, iso){
  const a = omDay(P, addDay(iso, -1)), b = omDay(P, iso); if (!a || !b) return null;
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
  const to = P.name.split("→").pop(), c = Math.cos((w.deg - P.dir) * Math.PI / 180), wt = `${w.name} ${w.b} 級`;
  if (w.b <= 2) return {...w, t: `${w.mix ? "風向不定" : wt}，風不大，來回差不多`, sh: "風小，來回差不多", lv: 0};
  if (w.mix) return {...w, t: `風 ${w.b} 級，風向一天裡會變，去回都可能碰到逆風`, sh: `風向會變（${w.b} 級）`, lv: 1};
  if (Math.abs(c) < 0.4) return {...w, t: `${wt}，河堤上主要是側風，${w.b >= 4 ? "握穩把手" : "影響不大"}`, sh: `側風（${wt}）`, lv: w.b >= 4 ? 1 : 0};
  if (c > 0) return {...w, t: `${wt}，去${to}逆風、回程順風：出去慢慢騎，回來輕鬆`, sh: `去程逆風、回程順風（${wt}）`, lv: 0};
  return {...w, t: `${wt}，去${to}順風、回程逆風：去程別騎太快，留體力回來`, sh: `回程逆風（${wt}）`, lv: w.b >= 4 ? 2 : 1, back: w.b >= 4};
}
// 某個 3 小時格的風對去程是逆、順還是側；2 級以下算風小，不標。和 headwind 用同一組門檻
function legWind(P, iso, h){
  const O = DATA.om, G0 = O && O.g; if (P.dir == null || !G0 || !O.start) return "";
  const G = P.wg && G0[P.wg] && G0[P.wg].d ? G0[P.wg] : G0.tpe; if (!G || !G.w || !G.d) return "";
  const i = (daysBetween(O.start.slice(0, 10), iso) * 24 + Math.floor(h / 3) * 3 - (Number(O.start.slice(11, 13)) || 0)) / 3, w = G.w[i], d = G.d[i];
  if (w == null || d == null || bft(w) <= 2) return "";
  const c = Math.cos((d - P.dir) * Math.PI / 180); return Math.abs(c) < 0.4 ? "側風" : c > 0 ? "去逆" : "去順";
}
// 天黑前回來：日落減來回時間（爬山再留半小時，林間比較早暗）；騎車回程逆風 4 級以上多算半小時
function lastGo(P, iso, mode){
  if (!P.rt) return null; const bike = mode === "bike", [, ss] = sun(iso, ...P.ll), hw = bike ? headwind(P, iso) : null, rt = P.rt + (hw && hw.back ? 0.5 : 0);
  const t = Math.floor((ss - rt - (bike ? 0 : 0.5)) * 6) / 6, t0 = tp(nowMs()), hrs = x => (x % 1 ? x.toFixed(1) : String(x)) + " 小時";
  return {t, hm: hm(t), late: iso === t0.iso && t0.h > t,
    txt: bike ? `天黑前騎回士林：最晚 ${hm(t)} 出發（來回約 ${hrs(rt)}${hw && hw.back ? "，回程逆風多算半小時" : ""}）` : `天黑前下山：最晚 ${hm(t)} 從登山口出發（來回約 ${hrs(rt)}，日落前留半小時）`};
}
// 山頂展望：陽明山的山先看 900 百帕濕度（約七星山頂高）估山頂在不在雲裡，其他看氣象署天氣晴／多雲／陰；不含空汙
function viewOf(P, iso){
  const [sr, ss] = sun(iso, ...P.ll), t0 = tp(nowMs()), lo = Math.max(sr, iso === t0.iso ? t0.h : 0);
  if (P.hi) { const o = (omDay(P, iso) || []).filter(x => x.h + 3 > lo && x.h < ss && x.f != null);
    if (o.length) { const n97 = o.filter(x => x.f >= 97).length, n90 = o.filter(x => x.f >= 90).length;
      if (n97 * 2 >= o.length) return {lv: 2, t: "山頂多半在雲裡，看不到風景", sh: "山頂在雲裡"};
      if (n90 * 2 >= o.length || n97) return {lv: 1, t: "山頂雲多，有時看得到、有時被雲蓋住", sh: "山頂雲多"}; } }
  const H = SRC[P.src] && SRC[P.src].h && SRC[P.src].h[iso], c = H ? H.filter(x => x.h + 3 > lo && x.h < ss).map(x => x.wx || "") : [];
  const dw = (dayOf(P, iso) || {}).wx || "", W = c.length ? c : /晴|雲|陰|雨/.test(dw) ? [dw] : [];
  if (!W.length) return null;
  if (W.some(x => /雨|雷/.test(x))) return {lv: 2, t: "有雨，看不到什麼風景", sh: "有雨，展望差"};
  const sn = W.filter(x => /晴/.test(x)).length, ov = W.filter(x => /陰/.test(x)).length;
  if (sn * 2 >= W.length) return {lv: 0, t: "天氣晴，看得遠", sh: "展望好"};
  if (ov * 2 > W.length) return {lv: 2, t: "陰天，遠方灰濛濛", sh: "陰天，展望差"};
  return {lv: 1, t: "多雲，看得到但不算清楚", sh: "展望普通"};
}
// 展開裡的一小塊：騎車看逆風順風、最晚出發；爬山看最晚上山、山頂展望
function adHtml(P, iso){
  const L = [], bike = mode === "bike", t0 = tp(nowMs());
  if (iso === t0.iso && t0.h >= sun(iso, ...P.ll)[1]) return "";
  if (bike) { const hw = headwind(P, iso); if (hw) L.push(["風向", hw.t, hw.lv >= 2 ? "wn" : ""]); }
  else { const v = viewOf(P, iso); if (v) L.push(["展望", v.t, v.lv === 0 ? "gd" : ""]); }
  const g = lastGo(P, iso, mode);
  if (g) L.push(["出發", g.late ? `今天已過最晚出發時間 ${g.hm}，現在出發會摸黑${bike ? "騎回來" : "下山"}` : g.txt, g.late ? "bd" : ""]);
  return L.length ? `<ul class="ad">${L.map(([k, t, c]) => `<li><b>${k}</b><span${c ? ` class="${c}"` : ""}>${esc(t)}</span></li>`).join("")}</ul>` : "";
}

// ---- 路線 ----
const CWA = id => /^E/.test(id) ? `https://www.cwa.gov.tw/V8/C/L/NatPark/NatPark.html?PID=${id}` : `https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=${id}`;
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
function nowWet(P){
  if (!(nowAge() <= 3)) return false;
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
  if (ag >= 1) d.oldFrom = fd;
  if (ag >= 2) Object.assign(d, {backup: true, pop: null, popN: null, popPrevN: null, pop3: null, pop3To: null, rainTxt: false, wind: null, wx: "備用資料"});
  return d;
}
function dayOf0(P, iso){
  const W = SRC[P.src] && SRC[P.src].w, x = W && W[iso]; if (!x) return null;
  const B = P.base && SRC[P.base].w ? SRC[P.base].w[iso] : null;
  const prevI = addDay(iso, -1), pv = W[prevI], pb = B ? SRC[P.base].w[prevI] : null;
  // 山比預報點高：每高 100 公尺約冷 0.6°C，P.dT 是步道平均高度換算的差
  const T = v => v == null ? v : v + (P.dT || 0);
  return {wx: x.wx[0], wxN: x.wx[1], max: T(x.max[0]), min: T(x.min[0]), amax: T(x.amax[0]), amin: T(x.amin[0]), wind: x.wind[0],
    pop: B ? mx(x.pop[0], B.pop[0]) : x.pop[0], popN: x.pop[1], popPrevN: pv ? (pb ? mx(pv.pop[1], pb.pop[1]) : pv.pop[1]) : null,
    rainTxt: /雨/.test(x.wx[0] + (B ? B.wx[0] : "")), ...pop3(P, iso)};
}
// 一週預報沒給降雨機率時，改用逐三小時表白天那幾格的最高值
function pop3(P, iso){
  const H = SRC[P.src] && SRC[P.src].h, b = H && H[iso]; if (!b) return {};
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
    const call = pop != null ? (pop >= 50 ? 1 : pop <= 20 ? 0 : null) : rk == null ? null : rk >= (bike ? 40 : 20) ? 1 : rk <= (bike ? 20 : 5) ? 0 : null;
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
  return `最近 ${days} 天猜對率：好不好去 ${c("sHit")}・下雨 ${c("rHit")}・陣風 ${c("gHit")}${b != null && Math.abs(b) >= 1 ? `・模式陣風平均${b > 0 ? "多" : "少"}估 ${Math.abs(b)} 級` : ""}`;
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
    if (m == null) { if (d.rainTxt) nadd(`降雨機率查不到，預報「${d.wx}」`, brief ? W(40, 20) : W(60, 35), brief ? "可能有短暫雨" : "可能下雨", 1);
      else nadd(bike ? "降雨機率查不到，無法確認路面" : "降雨機率查不到", W(35, 10), "降雨查不到", 1); }
    else if (m >= 2) nadd(`降雨機率查不到，模式估${hr}雨 ${m} mm${d.rainTxt ? `，預報「${d.wx}」` : ""}`, W(60, 35), "可能下雨", 1);
    else if (m >= 0.3) nadd(`降雨機率查不到，模式估${hr}零星雨 ${m} mm${d.rainTxt ? `，預報「${d.wx}」` : ""}`, W(40, 20), "可能有短暫雨", 1);
    else if (d.rainTxt) nadd(`降雨機率查不到，預報「${d.wx}」，但模式估${hr}幾乎沒雨（雨多半在晚上或半夜）`, brief ? W(25, 10) : W(30, 15), "可能有零星雨", 1);
    else nadd(`降雨機率查不到，模式估${hr}幾乎沒雨${sunny ? `，預報「${d.wx}」` : ""}`, W(sunny ? 10 : 20, sunny ? 0 : 5), "沒降雨機率", 1);
    cap = Math.min(cap, 84);
  }
  const os = omSpan(P, iso, useW ? st.a : null, useW ? st.z : null), osD = omSpan(P, iso, ...OUT[mode]);
  d.gust = os ? os.g : null; d.mm = osD ? osD.mm : null;
  // 今天：附近氣象站實測陣風比模式大，就用實測
  const wo = iso === tp(nowMs()).iso ? wdNow(P) : null;
  if (wo && wo.g != null && wo.g >= 1 && BFT[wo.g - 1] > (d.gust ?? 0)) { d.gust = BFT[wo.g - 1]; d.gObs = `${wo.name} ${wo.at} 實測`; }
  if (osD && osD.mm >= 10) add(`白天雨量約 ${osD.mm} mm，雨不小`, bike ? 20 : 10, `雨量 ${osD.mm} mm`, 1);
  if (bike) {
    const today = iso === tp(nowMs()).iso;
    const nm = omNight(P, iso);
    if (today && nowWet(P)) { const sw = stNow(P), cw = camOf(P); add(sw && sw.wet ? "雨量站剛有雨，路面濕" : `鏡頭 ${cw ? cw.name + " " + cw.at : ""} 看到路面濕`, 25, "路面濕"); }
    else if (prevWet(P, iso)) {
      // 白天乾（降雨 ≤20%、模式幾乎沒雨），路面中午前會乾，扣輕一點
      const dries = (d.pop ?? (d.mm != null && d.mm < 0.3 ? 0 : 99)) <= 20 && !(d.mm >= 0.3);
      add(`前一晚${d.popPrevN != null && d.popPrevN >= 50 ? `降雨 ${d.popPrevN}%` : `雨量約 ${nm} mm`}，${dries ? "早上路面濕，10 點後大致會乾" : "路面濕"}`, dries ? 15 : 25, dries ? "早上路濕" : "前晚雨，路濕");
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
        add(`前一天${pd != null && pd >= 70 ? `白天降雨 ${pd}%` : "晚上有雨"}，${dries ? "步道早上還濕，中午後好一點" : "步道濕"}${rock ? "（有岩壁，更滑）" : ""}`, (dries ? 8 : 15) + (rock ? 10 : 0), "前一天雨，步道濕");
      }
    }
    windPen(P, iso, d, add, [[8, 90], [7, 60], [6, 40], [5, 15]], [[24.5, 90], [20.8, 60], [17.2, 40], [13.9, 15]]);
    // 結冰看氣溫不看體感：換算後山上最低氣溫 ≤ 1°C 且有雨或濕（或預報寫霜、冰、霰、雪）才算可能結冰
    const wetD = d.rainTxt || (d.pop ?? 0) >= 30 || (d.mm ?? 0) >= 0.3 || (d.popPrevN ?? 0) >= 50 || L.some(x => x[3] && x[1] >= 15), ice = /霜|冰|霰|雪/.test(d.wx || "") || (d.min != null && d.min <= 1 && wetD);
    if (ice) add(`氣溫 ${d.min ?? "–"}°C${/霜|冰|霰|雪/.test(d.wx || "") ? `，預報「${d.wx}」` : "，又有雨或濕"}，山上可能結冰`, 45, "可能結冰");
    else if (d.amin != null && d.amax != null) { const a = (d.amin + d.amax) / 2; add(`體感平均 ${Math.round(a)}°C${a <= 4 ? "，山上很冷、風寒" : ""}`, a <= 4 ? 30 : a <= 8 ? 25 : a <= 12 ? 10 : 0, `體感 ${Math.round(a)}°`); }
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
  if (d.amin != null && d.amin <= (P.kind === "river" ? 12 : 10)) T.push(d.amin <= 8 ? "保暖層＋手套" : "防風外套");
  if ((d.wind != null && d.wind >= 4) || (d.gust != null && d.gust >= (bike ? 10.8 : 13.9))) T.push(bike ? (P.kind === "coast" ? "海邊側風強，靠右放慢、別騎太靠外側" : P.gate ? (hw ? (hw.back ? "關渡河口風大，回程逆風，留體力" : "關渡河口風大，河堤上放慢、握穩把手") : "關渡河口風大，回程可能逆風，留體力") : P.kind === "river" ? "陣風大，河堤上放慢、握穩把手" : "陣風大，下坡減速握穩把手") : "稜線風大，帽子綁好");
  if (bike && (d.rainTxt || (d.pop || 0) >= 30 || r.L.some(([t]) => /路面濕/.test(t)))) T.push("後輪磨平：濕路早煞車、別壓彎");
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
  const pn = pv ? (B ? mx(pv.pop[1], B.pop[1]) : pv.pop[1]) : null, nm = omNight(P, iso);
  return (pn != null && pn >= 50) || (nm != null && nm >= 1);
}
function steady(P, iso, mode){
  const H = SRC[P.src] && SRC[P.src].h, b = H && H[iso]; if (!b) return null; b.iso = iso;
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
  if (best >= 60) return {b, sr, ss, txt: null, wet: `白天都可能下雨，最低也有 ${best}%`, best, part};
  let run = [], cur = [];
  const g2 = mode === "bike" ? 13.9 : 17.2;
  day.forEach((x, i) => { const ok = x.pop <= best + 10 && (x.wind == null || x.wind <= lim) && (x.g == null || x.g < glim || (x.g < g2 && x.wind != null && bft(x.g) - x.wind >= 4));
    if (ok && cur.length && day[i - 1].h + 3 === x.h) cur.push(x); else cur = ok ? [x] : [];
    if (cur.length > run.length) run = cur.slice(); });
  if (!run.length) run = [day.find(x => x.pop === best)];
  const a = Math.max(run[0].from, Math.ceil(sr), Math.ceil(from)), z = Math.min(run[run.length - 1].h + 3, Math.floor(ss));
  const p = Math.max(...run.map(x => x.pop));
  return {b, sr, ss, txt: a < z ? `${a}–${z} 時最穩` : null, p, a, z, part};
}

// ---- 畫面 ----
let mode = "bike", pick = {bike: "gd", hike: "qx"};
try { const s = JSON.parse(localStorage.getItem("rh3") || "{}"); if (s.mode) mode = s.mode; Object.assign(pick, s.pick || {}); } catch (e) {}
const save = () => { try { localStorage.setItem("rh3", JSON.stringify({mode, pick})); } catch (e) {} };
const curP = () => PLACES[mode].find(p => p.id === pick[mode]) || PLACES[mode][0];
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
// 分數一律寫數字，意思用 LB（全頁統一：很適合/可以去/勉強/不建議/別去）
const SN = (r, u = "") => r.s + u;
// 扣最多的一兩項，換成短理由（第二項要扣到 15 分以上才列）
const whyOf = t => /特報/.test(t) ? "強風特報" : /正在下|雨量站.*下/.test(t) ? "正在下雨" : /模式推估.*可能/.test(t) ? "等下可能下雨" : /模式推估/.test(t) ? "等下會下雨" : /路面濕/.test(t) ? "路面濕" : /步道/.test(t) ? "步道濕" : /霧/.test(t) ? "起霧" : /陣風/.test(t) ? "陣風大" : /^風 /.test(t) ? "風大" : /雨量約.*雨不小/.test(t) ? "雨量大"
  : /結冰/.test(t) ? "可能結冰" : /風寒/.test(t) ? "很冷、風寒" : /體感/.test(t) ? "冷" : /查不到/.test(t) && !/有雨|雨 \d|零星/.test(t) ? "還沒有降雨機率" : +((/降雨機率 (\d+)%/.exec(t) || [])[1] || 0) >= 70 ? "會下雨" : "可能下雨";
// 扣最多的一兩項，連分數：「陣風 7 級 −20・降雨 30% −30」
// 「不要去」時只寫原因，不寫把分數扣光的數字（−100 對人沒意義）
const topA = (r, n = 2) => r.L.slice().sort((a, b) => b[1] - a[1]).filter(([, p], i) => p >= (i ? 10 : 5)).slice(0, n).map(([, p, s]) => r.lv === 4 ? s : `${s} −${p}`);
const topL = (r, n) => topA(r, n).join("・");
const topH = (r, n) => topA(r, n).map(x => `<span class="nw">${esc(x)}</span>`).join("・");
// 一行只寫最大的兩項；其他小項加起來寫「其他 −X」，讓扣分對得起來
const restH = r => { if (r.lv === 4) return ""; const sh = r.L.slice().sort((a, b) => b[1] - a[1]).filter(([, p], i) => p >= (i ? 10 : 5)).slice(0, 2), x = r.tot - sh.reduce((a, [, p]) => a + p, 0); return x > 0 && sh.length ? `・<span class="nw">其他 −${x}</span>` : ""; };
function why(r, skipRain){
  const out = [];
  r.L.slice().sort((a, b) => b[1] - a[1]).forEach(([t, p], i) => { const w = whyOf(t);
    if (p >= (i ? 15 : 10) && out.length < 2 && !out.includes(w) && !(skipRain && w === "可能下雨")) out.push(w); });
  return out.join("・");
}
// 今天（白天快結束就看明天）：這個模式哪條路線最好
function todayIso(ds){
  const t0 = tp(nowMs()), P = curP(), [, ss] = sun(t0.iso, ...P.ll);
  return ds[0] === t0.iso && t0.h < ss - 1.5 ? t0.iso : ds.find(x => x > t0.iso);
}
function todayHtml(ds){
  const iso = todayIso(ds); if (!iso) return "";
  const b = bestOf(MAIN(), [iso]), t0 = tp(nowMs()), lab = iso === t0.iso ? "今天" : "明天";
  if (!b) return `<p class="k">${lab} ${md(iso)} ${wdn(iso)}</p><p class="na">查不到</p>`;
  const st = steady(b.P, iso, mode), P = curP(), mine = P.id !== b.P.id ? score(P, iso, mode) : null;
  const act = mode === "bike" ? "騎車" : "爬山", ok = b.r.s >= 50;
  // 今天的特報放在卡片上（兩個模式都放），扣分那行就不再重複寫特報
  const warn = lab === "今天" && warnToday() ? DATA.warn : "";
  // 標題跟分數等級一致：不要去 → 「今天別騎車，主因」；不太建議 → 「今天不太建議騎車」
  const main = b.r.L.slice().sort((x, y) => y[1] - x[1])[0], why1 = main ? whyOf(main[0]) : "";
  // 卡片的原因那行不重複特報，也不重複標題已經講的主因
  const rL = {...b.r, L: b.r.L.filter(x => !(warn && x[2] === "強風特報") && !(b.r.lv === 4 && x === main))};
  const say = ok ? `<span>${esc(b.P.name)}</span> <span>${LB[b.r.lv]}</span>` : b.r.lv === 4 ? `<span>${lab}別${act}${why1 ? "，" : ""}</span>${why1 ? `<span>${esc(why1)}</span>` : ""}` : `${lab}不建議${act}`;
  // 原因那行用白話（風可能偏大、會下雨），扣幾分和怎麼估的留在每天展開裡
  const cT = causes(rL, 2).filter(c => !(b.r.lv === 4 && main && c === plainCause(main)));
  const J = a => a.filter(Boolean).map(x => `<span${x.length > 16 ? ' class="wr"' : ""}>${x}</span>`).join("・");
  const wi = warn && b.r.L.find(x => x[2] === "強風特報");
  // 出門小幫手：騎車寫逆風順風、爬山寫展望，再加最晚出發（只在可以去的時候）
  const gx = ok ? lastGo(b.P, iso, mode) : null, hx = ok && mode === "bike" ? headwind(b.P, iso) : null, vx = ok && mode === "hike" ? viewOf(b.P, iso) : null;
  const ax = [hx && hx.b >= 3 ? hx.sh : "", vx ? vx.sh : "", gx ? (gx.late ? "已過最晚出發時間" : `最晚 ${gx.hm} 出發`) : ""].filter(Boolean);
  const aq = b.r.lv < 4 ? (airOf(iso) || {tips: []}).tips : [], exH = (ax.length ? `<p class="hint">${J(ax.map(esc))}</p>` : "") + aq.map(x => `<p class="hint">${esc(x)}</p>`).join("");
  const hint = (warn ? (wi ? `<p class="hint"><b class="wa">${esc(warn.split("、").sort((x, y) => /強風/.test(y) - /強風/.test(x)).join("、"))}</b></p>`
      : `<p class="hint">${esc(warn)}（${esc(b.P.cn || (mode === "bike" ? "往" + b.P.name.split("→").pop() : b.P.name.split("・").pop()))}影響不大）</p>`) : "")
    + (cT.length ? `<p class="hint${b.r.lv >= 3 ? " rs" : ""}">${J(cT.map(esc))}</p>` : "")
    + `<p class="hint">${J([ok || b.r.s < 20 ? "" : "最好的是" + esc(b.P.name), ok && !(((bestOf(MAIN(), ds.filter(x => x > iso)) || {r: {s: -1}}).r.s) >= b.r.s) ? `<b class="ok">${lab}是這幾天最好的</b>` : "", st && st.txt && b.r.lv !== 4 ? `<b class="ok">${esc(st.txt)}</b>` : st && st.wet && b.r.lv !== 4 && !(st.best >= (b.r.d.pop ?? 101)) ? esc(st.wet) : ""])}</p>`;
  return `<p class="k">${lab} ${md(iso)} ${wdn(iso)}${iso !== t0.iso ? (t0.h >= sun(t0.iso, ...P.ll)[1] ? "・今天天黑了" : "・今天白天快結束了") : ""}</p>
<div class="tl"><b class="s${b.r.lv}">${SN(b.r)}</b><div><p class="v">${say}</p>
${hint}${exH}
${mine && !(mine.lv === 4 && b.r.lv === 4) ? `<p class="hint">${esc(shortN(P, mode))} <span class="nw">${mine.s} 分・${LB2[mine.lv]}</span>${causes(mine, 2).length ? `（${esc(causes(mine, 2).join("、"))}）` : ""}</p>` : ""}</div>
<button class="go sm" data-p="${b.P.id}" data-d="${iso}" aria-label="看${lab}">›</button></div>`;
}
function heroHtml(ds){
  // 最好的就是今天卡片那天：今天卡片已經講了，這裡改放之後最好的一天，不重複
  // 今天天黑了（今天卡片已換成明天）就不再把今天算進來
  const ti = todayIso(ds); ds = ti ? ds.filter(x => x >= ti) : ds;
  let b = bestOf(MAIN(), ds), after = false;
  if (b && b.iso === ti) { const o = bestOf(MAIN(), ds.filter(x => x !== ti)); if (o) { b = o; after = true; } }
  const K = after ? `<p class="k">${ti === tp(nowMs()).iso ? "今天" : "明天"}之後最好的一天</p>` : null;
  if (!b) return `<p class="k">未來 7 天最佳${mode === "bike" ? "自行車" : "爬山"}窗口</p><p class="dt na">${ds.length ? "查不到" : "預報過期了"}</p>`;
  const st = steady(b.P, b.iso, mode);
  return `${K || `<p class="k">未來 7 天最佳${mode === "bike" ? "自行車" : "爬山"}窗口</p>`}<div class="g"><div>
<p class="dt">${md(b.iso)} ${wdn(b.iso)}</p><p class="rt">${esc(b.P.name)}</p>
<p class="hint">${st && st.txt ? esc(st.txt) + "・" : ""}${esc(b.r.d.wx)}${b.r.d.conf && b.r.d.conf.lv !== "高" ? `・<span class="cf${b.r.d.conf.lv === "低" ? " lo" : ""}">${b.r.d.conf.lv === "低" ? "預報不穩" : "把握度中"}</span>` : ""}</p></div>
<div class="big s${b.r.lv}"><b${b.r.s >= 100 ? ' class="w3"' : ""}>${b.r.s}</b><span>${LB[b.r.lv]}</span></div></div>
<button class="go hb" id="goBest" data-p="${b.P.id}" data-d="${b.iso}">看這天 ›</button>`;
}
// ---- 週末優先：週一到週五打開，最上面是這週六、週日的分數，旁邊一條小走勢 ----
const isWkd = iso => [6, 0].includes(dobj(iso).getUTCDay());
const HIKE_IDS = () => PLACES.hike.filter(p => !p.other).map(p => p.id);
// 週末日 D：從那週週一（或有資料的第一天）到昨天每天記下的分數（VERIFY.w），最後接上今天現在算的分數
function trend(D, f, live){
  const t0 = tp(nowMs()).iso, sat = dobj(D).getUTCDay() === 6 ? D : addDay(D, -1), pts = [];
  const W = typeof VERIFY !== "undefined" && VERIFY && VERIFY.w;
  for (let m = addDay(sat, -5); m < t0; m = addDay(m, 1)) { const w = W && W[`${m}>${D}`], v = w ? f(w) : null; if (v != null) pts.push(v); }
  if (live != null) pts.push(live);
  const sp = pts.length >= 2 ? Math.max(...pts) - Math.min(...pts) : null;
  return {pts, tag: sp == null ? null : sp <= 15 ? "穩" : "在變"};
}
const spark = pts => pts.length < 2 ? "" : `<svg viewBox="0 0 40 16" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" points="${pts.map((v, i) => `${(i * 38 / (pts.length - 1) + 1).toFixed(1)},${(15 - v / 100 * 14).toFixed(1)}`).join(" ")}"/><circle cx="39" cy="${(15 - pts[pts.length - 1] / 100 * 14).toFixed(1)}" r="2" fill="currentColor"/></svg>`;
// 雨的白話：照降雨機率講（≥70% 會下雨、30–69% 可能下雨），不再用扣分多少決定（2026-12-21 稽核：50% 原本寫成「會下雨」）
function rainWord(s, p){
  if (/小時內|正在下|剛停/.test(s) || ["可能下雨", "可能有短暫雨", "可能有零星雨"].includes(s)) return s;
  const q = /降雨 (\d+)%/.exec(s); if (q) return +q[1] >= 70 ? "會下雨" : +q[1] >= 30 ? "可能下雨" : "可能有零星雨";
  if (s === "預報短暫雨") return "可能有短暫雨";
  if (s === "預報有雨") return "預報有雨";
  if (/雨量/.test(s)) return "雨量不小";
  return p >= 40 ? "可能下雨" : "可能有零星雨";
}
// 白話主因：把扣分項目換成兩三個字（週末區塊、今天卡用；細節留在每天展開裡）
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
  if (/風/.test(s)) return /減半/.test(s) ? "風可能偏大" : p >= 40 ? "風很大" : "風大";
  return s;
}
const causes = (r, n = 2) => [...new Set(r.L.slice().sort((a, b) => b[1] - a[1]).filter(([, p], i) => p >= (i ? 10 : 5)).map(plainCause))].slice(0, n);
const shortN = (P, m) => P.cn || (m === "bike" ? "往" + P.name.split("→").pop() : P.name.split("・").pop());
const LB2 = ["很適合", "可以去", "勉強", "不建議", "別去"];
// 幾天後的分數還會變：提前 3 天 ±10、4 天以上 ±15，三個模式雨量不一致再 +5（把握度中）或 +10（預報不穩），最多 ±20。只回傳 ±10 以上的
function rangeOf(iso, r){
  const lead = daysBetween(tp(nowMs()).iso, iso), c = r.d.conf;
  const w = Math.min(20, (lead <= 1 ? 0 : lead === 2 ? 5 : lead === 3 ? 10 : 15) + (c && c.lv === "低" ? 10 : c && c.lv === "中" ? 5 : 0));
  return w >= 10 ? {w, lo: Math.max(0, r.s - w), hi: Math.min(100, r.s + w)} : null;
}
function wfHtml(){
  const t0 = tp(nowMs()).iso; if (isWkd(t0)) return "";
  const sat = addDay(t0, 6 - dobj(t0).getUTCDay()), D2 = [sat, addDay(sat, 1)], tags = []; let wRg = 0;
  const hikeAll = PLACES.hike.filter(p => !p.other), bikeL = ["gd", "nh"].map(id => PLACES.bike.find(p => p.id === id)).filter(Boolean);
  const top = (m, list, D) => { let b = null; list.forEach(P => { const r = score(P, D, m); if (r && (!b || r.s > b.r.s)) b = {P, r, D}; }); return b; };
  // 一句結論：哪天去、去哪、另一天為什麼不行
  const verdict = (m, list) => {
    const [A, B] = D2.map(D => top(m, list, D)), act = m === "bike" ? "騎車" : "爬山";
    const day = x => wdn(x.D), at = x => m === "hike" ? x.P.cn || shortN(x.P, m) : "", why = x => causes(x.r, 1)[0] || "預報不好";
    let t;
    if (!A || !B) { const x = A || B; t = x ? `只查得到${day(x)}：${LB2[x.r.lv]}` : "查不到預報"; }
    else if (A.r.s >= 70 && B.r.s >= 70) { const h = B.r.s - A.r.s >= 10 ? B : A.r.s - B.r.s >= 10 ? A : null;
      t = h ? `兩天都可以去，${day(h)}${at(h) ? "的" + at(h) : ""}最好` : `兩天都可以去${m === "hike" ? (A.P === B.P ? "，" + at(A) + "最好" : `：${day(A)}${at(A)}、${day(B)}${at(B)}`) : ""}`; }
    else if (Math.max(A.r.s, B.r.s) >= 70) { const g = A.r.s >= 70 ? A : B, x = g === A ? B : A;
      t = `${day(g)}去${at(g)}；${day(x)}${LB2[x.r.lv]}，${why(x)}`; }
    else if (Math.max(A.r.s, B.r.s) >= 50) { const g = A.r.s >= B.r.s ? A : B;
      t = `兩天都不太理想，${day(g)}${at(g) ? "去" + at(g) : ""}勉強可以，${why(g)}`; }
    else { const w = [...new Set([why(A), why(B)])]; t = `兩天都${A.r.lv === 4 && B.r.lv === 4 ? "別去" : "不建議"}，${w.join("、")}`; }
    return `<p class="vd"><b>${act}</b><span>${esc(t)}</span></p>`; };
  const cell = (m, P, D) => { const r = score(P, D, m);
    if (!r) return `<span class="c"><b class="na">查不到</b></span>`;
    const T = trend(D, w => w[P.id] ? w[P.id][0] : null, r.s); tags.push(T.tag);
    // 格子窄：原因用最短的說法，最多兩個
    const SH = {"可能有短暫雨": "短暫雨", "可能有零星雨": "零星雨", "可能下雨": "可能下雨", "路面濕": "路濕", "很冷、風寒": "風寒", "風可能偏大": "風偏大"};
    const cz = r.lv >= 3 ? causes(r, 2).map(x => SH[x] || x).join("、") : "", rg = rangeOf(D, r); if (rg) wRg = Math.max(wRg, rg.w);
    return `<button type="button" class="c" data-m="${m}" data-p="${P.id}" data-d="${D}" aria-label="${esc(shortN(P, m) + " " + wdn(D) + " " + r.s + " 分 " + LB2[r.lv])}"><b class="s${r.lv}">${r.s}</b><span class="rt s${r.lv}">${spark(T.pts)}${T.tag ? `<i class="${T.tag === "穩" ? "st" : "ch"}">${T.tag}</i>` : ""}</span><small class="s${r.lv}">${LB2[r.lv]}</small>${cz ? `<small class="cz">${esc(cz)}</small>` : ""}${rg ? `<small class="rg">可能 ${rg.lo}–${rg.hi}</small>` : ""}</button>`; };
  const row = (m, P) => `<span class="nm">${esc(shortN(P, m))}</span>${D2.map(D => cell(m, P, D)).join("")}`;
  // 爬山：週六、週日各自最好的那座＋七星山、大屯山，重複的只列一次
  const hikeL = [...new Set([...D2.map(D => (top("hike", hikeAll, D) || {}).P), ...["qx", "dt"].map(id => hikeAll.find(p => p.id === id))].filter(Boolean))];
  const body = `<span></span>${D2.map(D => `<span class="hd"><b>${wdn(D)}</b>${md(D)}</span>`).join("")}`
    + `<span class="gh">騎車</span>` + bikeL.map(P => row("bike", P)).join("")
    + `<span class="gh">爬山</span>` + hikeL.map(P => row("hike", P)).join("");
  const fri = dobj(t0).getUTCDay() === 5, n = tags.filter(Boolean), ch = n.filter(x => x === "在變").length;
  const sum = !n.length ? "" : ch ? `小線是每天看到的分數。標「在變」的這幾天跳動大，${fri ? "出門前再看一次" : "週五再看"}；「穩」的可以先排。` : "小線是每天看到的分數，這幾天都穩，可以先排。";
  const vB = verdict("bike", bikeL), vH = verdict("hike", hikeAll), G = `<div class="g">${body}</div>`;
  return `<p class="k">這個週末 ${md(D2[0])}–${md(D2[1])}</p>${wRg ? `<p class="hy">還早，分數可能上下 ${wRg} 分，週五再看會比較準</p>` : ""}${vB}${vH}${G}${sum ? `<p class="sm2">${sum}</p>` : ""}`;
}
function weekendHtml(ds){
  // 今天卡片已經講過的那天不再列；今天是週末就只列還沒講到的那天，週日就改列下個週末
  const t0 = tp(nowMs()), skip = new Set([t0.iso, todayIso(ds)]), isW = s => [6, 0].includes(dobj(s).getUTCDay());
  const all = ds.filter(s => isW(s) && !skip.has(s)), wk = all.filter(s => s <= addDay(all[0] || "", dobj(all[0] || t0.iso).getUTCDay() === 6 ? 1 : 0));
  if (!wk.length) return "";
  const same = isW(t0.iso) && wk[0] <= addDay(t0.iso, 1), head = same ? "明天" : isW(t0.iso) ? "下個週末" : "這個週末";
  const rs = wk.map(iso => [iso, bestOf(MAIN(), [iso])]);
  return `<span class="wh">${head}</span>` + rs.map(([iso, b]) => {
    if (!b) return `<span class="wl"><b>${wdn(iso)}</b><span>查不到</span></span>`;
    return `<span class="wl"><b>${wdn(iso)}<small>${md(iso)}</small></b><span>${esc(b.P.name)}</span><b class="s${b.r.lv}">${b.r.s}・${LB[b.r.lv]}</b></span>`; }).join("") +
    (rs.every(([, b]) => !b || b.r.s < 50) ? `<span class="wn">${wkNote(rs, head)}</span>` : "") + bigHtml([...new Set([...ds.filter(x => isW(x) && x !== t0.iso && x >= addDay(wk[0], -1) && x < wk[0]), ...wk])]);
}
// 爬山：週末卡另外直接列陽明山的大山（七星山、大屯山）週六週日行不行，不用點進去找
function bigHtml(wk){
  if (mode !== "hike") return "";
  const L = ["qx", "dt"].map(id => PLACES.hike.find(p => p.id === id)).filter(Boolean).map(P => {
    const cs = wk.map(iso => { const r = score(P, iso, mode); return `${wdn(iso).replace("週", "")} ${r ? `<b class="s${r.lv}">${r.s}・${LB[r.lv]}</b>` : "查不到"}`; });
    return `<span class="wb"><span>${esc(P.cn || P.name.split("・").pop())}</span><span>${cs.join("・")}</span></span>`; });
  return L.length ? `<span class="wbh">大山</span>${L.join("")}` : "";
}
// 週末卡最後一句跟等級一致：都「不要去」就直說原因，叫他改室內；只是不太理想就說看時段
function wkNote(rs, head){
  const bad = rs.filter(([, b]) => b), why = [...new Set(bad.map(([, b]) => { const m = b.r.L.slice().sort((x, y) => y[1] - x[1])[0]; return m ? whyOf(m[0]) : ""; }).filter(Boolean))];
  const who = rs.length > 1 ? "兩天都" : head === "明天" ? "明天也" : "";
  if (bad.length && bad.every(([, b]) => b.r.lv === 4)) return `${who}${why.join("、") || "不適合"}，改室內吧。`;
  return `${who}不太理想${why.length ? `（${why.join("、")}）` : ""}，挑短一點的路線或改室內。`;
}
const mmT = v => v == null ? "–" : v === 0 ? "0" : v < 10 ? v.toFixed(1) : String(Math.round(v));
const gT = v => v == null ? "–" : `<span class="${v >= 13.9 ? "gr" : v >= 10.8 ? "gw" : ""}">${bft(v)}</span>`;
// 展開後的原因：比 plainCause 長一點的白話（還是不寫 mm、m/s、模式名）
function plainLong(x){
  const [t, p, s, rain] = x, n = (re, src) => (re.exec(src || "") || [])[1];
  if (s === "降雨查不到") return "幾天後的預報，還沒有降雨機率";
  if (s === "沒降雨機率") return "幾天後的預報，還沒有降雨機率（估計沒雨）";
  if (rain) { const q = n(/降雨 (\d+)%/, s);
    return /小時內|正在下|剛停/.test(s) ? s : q ? `降雨機率 ${q}%` : rainWord(s, p); }
  if (/霧/.test(s)) return "可能起霧";
  if (/結冰/.test(t)) return "山上可能結冰";
  if (/下坡體感/.test(t)) return `下坡很冷（體感 ${n(/(-?\d+)°C/, t) ?? "低"}°）`;
  if (/體感/.test(s)) return `${/風寒/.test(t) ? "山上很冷、風寒" : "山上冷"}（體感 ${n(/體感 (-?\d+)/, s) ?? "低"}°）`;
  if (/前晚雨|前一晚|晚上有雨/.test(t) && !/步道/.test(t)) return /10 點後/.test(t) ? "前一晚可能下雨，早上路面濕，10 點後會乾" : "前一晚可能下雨，路面可能濕";
  if (/路面濕|路濕/.test(s)) return "路面濕";
  if (/步道/.test(t)) return /前一天/.test(t) ? "下過雨，步道濕" : "步道濕";
  if (/強風特報/.test(s)) return "強風特報：空曠處陣風可能到 8 級";
  if (/風/.test(s)) { const b = n(/風 (\d+) 級/, s); return /減半/.test(s) ? "風可能偏大" : `${p >= 40 ? "風很大" : "風大"}${b ? `（陣風 ${b} 級）` : ""}`; }
  return s;
}
// 天氣小圖示：晴、晴時多雲、多雲／陰、雨
const ICO = {
  sun: '<svg viewBox="0 0 24 24" class="ic sun"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g></svg>',
  pc: '<svg viewBox="0 0 24 24" class="ic pc"><circle cx="9" cy="9" r="4" fill="var(--y)"/><path d="M8 20h9.5a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.4 1.5A3.3 3.3 0 0 0 8 20z" fill="currentColor"/></svg>',
  cl: '<svg viewBox="0 0 24 24" class="ic cl"><path d="M7 19h10.5a4.5 4.5 0 0 0 .4-9A6 6 0 0 0 6.4 11.5 3.8 3.8 0 0 0 7 19z" fill="currentColor"/></svg>',
  rn: '<svg viewBox="0 0 24 24" class="ic rn"><path d="M7 14.5h10.5a4.2 4.2 0 0 0 .4-8.4A5.7 5.7 0 0 0 6.6 7.8 3.4 3.4 0 0 0 7 14.5z" fill="var(--mute)"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 17.5l-1 3M12.5 17.5l-1 3M17 17.5l-1 3"/></g></svg>'
};
const icoOf = (wx, wet) => wet || /雨|雷/.test(wx || "") ? "rn" : /晴/.test(wx || "") ? (/雲|陰/.test(wx || "") ? "pc" : "sun") : "cl";
// 逐三小時：一排時段卡，每格時間、圖示，有雨才標降雨（藍）、風大才標陣風（橘），天黑或已過的淡掉
function stripHtml(st, P, iso, d){
  const t0 = tp(nowMs()), from = iso === t0.iso ? t0.h : 0;
  let cells, rainLab;
  // 逐三小時預報只到半夜（第三、四天常這樣）就改用模式的時段，免得只剩兩格
  if (st && !(st.b[st.b.length - 1].h + 3 >= Math.min(15, st.ss))) st = null;
  if (st) { rainLab = "降雨機率";
    cells = st.b.map(x => ({h: x.from, dk: !(x.h + 3 > Math.max(st.sr, from) && x.h < st.ss), ic: icoOf(x.wx, x.pop >= 60), r: x.pop != null && x.pop >= 30 ? x.pop + "%" : "", g: x.g != null && bft(x.g) >= 6 ? bft(x.g) : null}));
  } else { const o = omDay(P, iso); if (!o) return "";
    const [sr, ss] = sun(iso, ...P.ll); rainLab = "有雨";
    cells = o.map(x => ({h: x.h, dk: !(x.h + 3 > Math.max(sr, from) && x.h < ss), ic: x.p >= 0.3 ? "rn" : icoOf(d.wx && !/雨/.test(d.wx) ? d.wx : "多雲"), r: x.p >= 2 ? "雨" : x.p >= 0.3 ? "小雨" : "", g: x.g != null && bft(x.g) >= 6 ? bft(x.g) : null})); }
  // 今天：雨量站正在下或雷達說 1 小時內會下，現在這格標出來（分數已經照這個扣，格子要對得上）
  const rn = iso === t0.iso ? rainNow(P) : null, cur = rn ? cells.find(c => t0.h >= c.h && t0.h < c.h + 3) : null;
  if (cur) { cur.ic = "rn"; cur.r = /正在下/.test(rn.s) ? "在下" : /剛停/.test(rn.s) ? "剛停" : "推估"; cur.now = true; }
  if (mode === "bike") for (const c of cells) c.d = c.dk ? "" : legWind(P, iso, c.h);
  const anyD = cells.some(c => c.d);
  const anyR = cells.some(c => c.r && !c.dk), anyG = cells.some(c => c.g && !c.dk);
  return `<div class="strip">${cells.map(c => `<div class="${c.dk && !c.now ? "dk" : ""}${c.now ? " nw2" : ""}"><b>${pad(c.h)}</b>${ICO[c.ic]}<span class="r">${c.r}</span><span class="g${c.g ? (c.g >= (mode === "bike" ? 8 : 9) ? " x" : c.g >= (mode === "bike" ? 7 : 8) ? " w" : "") : ""}">${c.g ? c.g + "級" : ""}</span>${anyD ? `<span class="d">${c.d || ""}</span>` : ""}</div>`).join("")}</div>
<p class="lg">每 3 小時一格${st ? "" : "（模式估）"}・${cur ? `現在：${esc(rn.s)}・` : ""}<span class="r">藍：${rainLab}</span>・<span class="g">灰字：陣風級數</span>（<span class="g w">黃</span>偏大、<span class="g x">紅</span>很大）${anyD ? "・去逆、去順：去程逆風、順風" : ""}・淡的是天黑${iso === t0.iso ? "或已過" : ""}${!anyR && !anyG ? "・白天沒雨、風不大" : ""}</p>`;
}
function rowHtml(P, iso, best, today){
  const r = score(P, iso, mode), h = `<div class="dn"><b>${wdn(iso)}</b><span>${md(iso)}</span>${iso === today ? "<i>今天</i>" : ""}</div>`;
  if (!r) return `<details class="row" id="d-${iso}"><summary>${h}<div class="wx na">這天的預報查不到</div><div class="sc na"><b>–</b></div></summary></details>`;
  const d = r.d, st = steady(P, iso, mode), [sr, ss] = st ? [st.sr, st.ss] : sun(iso, ...P.ll), T = tags(P, r, mode, iso);
  const late = iso === today && tp(nowMs()).h >= ss;
  const wgs = st && st.txt ? st.b.filter(x => x.h + 3 > st.a && x.h < st.z && x.g != null).map(x => x.g) : [], wg = wgs.length ? Math.max(...wgs) : null;
  // 溫度範圍：有負數就寫「-5 到 -4」，免得變成「-5--4」
  const rg = (a, b) => a === b ? `${a ?? "–"}` : (a ?? 0) < 0 || (b ?? 0) < 0 ? `${a ?? "–"} 到 ${b ?? "–"}` : `${a ?? "–"}–${b ?? "–"}`;
  const tmp = d.min == null && d.max == null ? "溫度查不到" : `${P.dT ? "山上約 " : ""}${rg(d.min, d.max)}°C・體感 ${rg(d.amin, d.amax)}°`;
  const rgR = rangeOf(iso, r), cz = causes(r, 2), badge = d.backup ? `<span class="nw cf lo">氣象署資料停了，改用模式估</span>` : d.oldFrom ? `<span class="nw cf">預報是 ${md(d.oldFrom)} 的</span>` : rgR ? `<span class="nw cf">還早</span>` : "";
  // 展開：一句結論、最多 3 個原因、時段卡、一行小字、裝備；技術細節收在最下面
  const S = r.L.slice().sort((a, b) => b[1] - a[1]), top3 = S.slice(0, 3), rest = S.slice(top3.length).reduce((a, x) => a + x[1], 0);
  const vd = r.lv <= 1 ? (st && st.txt ? `${st.txt}，降雨 ${st.p}% 以下${wg != null ? `、陣風 ${bft(wg)} 級以下` : ""}` : cz.length ? `小問題：${cz.join("、")}` : "整天都不錯")
    : r.lv === 2 ? `${cz.join("、")}${st && st.txt ? `；${st.txt}` : ""}` : `${cz.join("、")}${st && st.wet ? "，" + st.wet : ""}`;
  return `<details class="row${best ? " best" : ""}" id="d-${iso}"${late ? ' style="opacity:.55"' : ""}><summary>${h}
<div class="wx">${esc(d.wx)}<span class="l2">${tmp}</span><span class="l3">${cz.length ? cz.map(x => `<span class="nw">${esc(x)}</span>`).join("・") : "沒有扣分"}${late ? "・<span class=\"nw\">白天已過</span>" : ""}${badge ? "・" + badge : ""}</span></div>
<div class="sc s${r.lv}"><b>${r.s}</b><span>${LB[r.lv]}</span>${rgR ? `<i class="rg">可能 ${rgR.lo}–${rgR.hi}</i>` : ""}</div></summary>
<div class="ex">
<p class="vd2"><b class="s${r.lv}">${LB[r.lv]}</b><span>${esc(vd)}</span></p>
${rgR ? `<p class="rgn">還早：${daysBetween(today, iso)} 天後的預報常會變，分數可能在 ${rgR.lo}–${rgR.hi}${d.conf && d.conf.lv !== "高" ? "（幾個模式的雨量也不一致）" : ""}。</p>` : ""}
${S.length ? `<ul class="rs">${top3.map(x => `<li><span>${esc(plainLong(x))}</span><b>−${x[1]}</b></li>`).join("")}${rest ? `<li><span>其他</span><b>−${rest}</b></li>` : ""}</ul>` : ""}
${stripHtml(st, P, iso, d)}
${adHtml(P, iso)}
<p class="sm3">日出 ${hm(sr)}・日落 ${hm(ss)}・平均風 ${d.wind ?? "–"} 級・晚上${esc(d.wxN || "查不到")}</p>${(airOf(iso) || {t: []}).t.length ? `
<p class="sm3">${airOf(iso).t.map(x => `<span class="nw">${esc(x)}</span>`).join("・")}</p>` : ""}
${T.length ? `<div class="tags">${T.map(t => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
<details class="how"><summary>怎麼算的</summary>
<ul class="why">${r.L.length ? r.L.map(([t, p]) => `<li><span>${esc(t)}</span><b>−${p}</b></li>`).join("") + `<li class="tot"><span>扣分合計</span><b>−${r.tot}</b></li>` : `<li class="ok">沒有扣分</li>`}${r.s < 100 - r.tot ? `<li><span>${r.d.pop3To != null ? `逐三小時預報只到 ${r.d.pop3To} 時，後面不確定` : r.d.pop == null ? "降雨機率查不到" : "其他時段會下雨"}，最高只給 ${r.s} 分</span></li>` : ""}</ul>
<p class="sub">${P.dT ? `溫度已換算成山上：比預報點高，冷 ${-P.dT}°C。` : ""}${d.mm != null ? `模式估出門時段（${OUT[mode].join("–")} 時）雨量約 ${d.mm} mm。` : ""}晚上降雨${d.popN == null ? "查不到" : ` ${d.popN}%`}。${d.conf ? `三個模式比對：${esc(d.conf.txt)}，把握度${d.conf.lv}${d.conf.lv !== "高" ? "，所以「可能」的範圍放寬" : ""}。` : ""}${st && st.part ? esc(st.part) : ""}${!st ? "氣象署這天沒有逐三小時預報，時段卡用模式估的雨量和陣風。" : ""}</p>
</details>
</div></details>`;
}
function render(){
  const ds = days(), P = curP(), today = tp(nowMs()).iso;
  document.getElementById("bBike").setAttribute("aria-pressed", mode === "bike");
  document.getElementById("bHike").setAttribute("aria-pressed", mode === "hike");
  document.getElementById("hero").innerHTML = heroHtml(ds);
  const td = document.getElementById("today"), th = todayHtml(ds); td.innerHTML = th; td.hidden = !th;
  // 週一到週五：週末區塊放最上面；今天卡、現在雨況收到下面，原本的週末卡和最佳窗口重複的就不顯示
  const wfH = wfHtml(), wf = document.getElementById("wf"), wkd = !!wfH; wf.innerHTML = wfH; wf.hidden = !wkd;
  const nowE = document.getElementById("now"); if (wkd) td.after(nowE); else document.querySelector(".bar").before(nowE);
  const wkH = wkd ? "" : weekendHtml(ds), wkE = document.getElementById("wk"); wkE.innerHTML = wkH; wkE.hidden = !wkH;
  const gb = document.getElementById("goBest"), gbd = gb && gb.dataset ? gb.dataset.d : null; document.getElementById("hero").hidden = wkd && typeof gbd === "string" && isWkd(gbd) && daysBetween(today, gbd) <= 6;
  wf.querySelectorAll("button.c").forEach(c => c.onclick = () => { mode = c.dataset.m; pick[mode] = c.dataset.p; save(); render(); const el = document.getElementById("d-" + c.dataset.d); if (el) { el.open = true; el.scrollIntoView({behavior: "smooth", block: "start"}); } });
  const age = ASOF ? (nowMs() - ASOF.ms) / 36e5 : 99, mt = document.getElementById("meta");
  const t = ASOF ? DATA.time.replace(/\s*\(.\)\s*/, " ") : "查不到";
  mt.className = "meta" + (age > 30 ? " bad" : "");
  // 每日排程連續兩天以上沒更新：頁面最上面明顯提示
  const sd = ASOF ? daysBetween(ASOF.iso, tp(nowMs()).iso) : 99, sb = document.getElementById("stale");
  sb.hidden = sd < 2; if (sd >= 2) sb.textContent = ASOF ? `預報已經 ${sd} 天沒更新（停在 ${md(ASOF.iso)}），分數只能參考。請到 GitHub Actions 看「抓預報」有沒有失敗。` : "預報資料讀不到，分數只能參考。請到 GitHub Actions 看「抓預報」有沒有失敗。";
  // 每一段不拆行，免得「更新」兩個字單獨掉到下一行
  mt.innerHTML = !ds.length ? esc(`預報已過期（氣象署 ${t}）。`) : [`氣象署 ${t} 預報`, DATA.om && DATA.om.time ? `雨量陣風 ${DATA.om.time}` : "", age <= 30 ? "每天 6:47 更新" : ASOF ? `已經 ${sd} 天沒更新` : ""].filter(Boolean).map(x => `<span class="nw">${esc(x)}</span>`).join("・");
  const chip = (p, t) => `<button data-id="${p.id}" aria-pressed="${p.id === P.id}">${esc(t || p.name)}</button>`, oth = PLACES[mode].filter(p => p.other);
  // 山多了按區域分組：陽明山區／市區近郊／文山，按鈕只寫山名
  const gs = [...new Set(MAIN().map(p => p.grp).filter(Boolean))];
  document.getElementById("chips").innerHTML = gs.length > 1 ? gs.map(g => `<span class="gh">${esc(g)}</span>` + MAIN().filter(p => p.grp === g).map(p => chip(p, p.cn)).join("")).join("") : MAIN().map(p => chip(p)).join("");
  const more = document.getElementById("more"); more.hidden = !oth.length; document.getElementById("moreT").textContent = mode === "bike" ? "其他路線" : "其他山（新北）"; if (P.other) more.open = true;
  document.getElementById("chips2").innerHTML = oth.map(p => chip(p)).join("");
  document.getElementById("place").textContent = P.desc;
  document.getElementById("tire").hidden = mode !== "bike";
  document.getElementById("vf").textContent = verifyText(); renderFb();
  // 週末預報（週三到週五看到的）準不準
  const wr = wkRows(35, 2, 4), vw = document.getElementById("vfw"), wkN = new Set(wr.map(r => r.D)).size;
  const pc = k => { const v = wr.filter(r => r[k] != null); return v.length ? `${Math.round(v.filter(r => r[k]).length / v.length * 100)}%` : "－"; };
  vw.hidden = !wr.length; if (wr.length) vw.textContent = `週末預報（提前 2–4 天）猜對率：好不好去 ${pc("sHit")}・下雨 ${pc("rHit")}・陣風 ${pc("gHit")}（${wkN} 天）`;
  document.getElementById("tuneLi").innerHTML = `<b>每週調整：</b>每週日晚上比對週間看到的週末預報和週末實測，偏差明確才小幅調。現在：騎車降雨每 1% 扣 ${(+TUNE.rkBike).toFixed(1)} 分、爬山 ${(+TUNE.rkHike).toFixed(1)} 分；降雨機率查不到時雨的扣分 ×${(+TUNE.nopScale).toFixed(1)}，陣風扣分 ×${(+TUNE.gScale).toFixed(1)}。${TUNE.note ? esc("最近一次：" + TUNE.note) : "還沒調過。"}`;
  const wn = document.getElementById("warn"); wn.textContent = DATA.warn ? `${t.split(" ")[0]} 氣象署特報：${DATA.warn}` : ""; wn.hidden = !DATA.warn || age > 30 || (warnToday() && todayIso(ds) === tp(nowMs()).iso);
  const cm = document.getElementById("cams"); cm.hidden = !P.cams;
  cm.innerHTML = P.cams ? `即時影像：${P.cams.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join("")}${P.camNote ? esc(P.camNote) : ""}` : "";
  const b = bestOf([P], ds);
  renderNow();
  document.getElementById("days").innerHTML = `<h2 class="dh">${esc(P.name)}・未來 ${ds.length} 天</h2>` + ds.map(iso => rowHtml(P, iso, b && b.iso === iso && b.r.s >= 50, today)).join("");
  document.querySelectorAll("button[data-d]:not(.c)").forEach(go => go.onclick = () => { pick[mode] = go.dataset.p; save(); render(); const el = document.getElementById("d-" + go.dataset.d); if (el) { el.open = true; el.scrollIntoView({behavior: "smooth", block: "start"}); } });
  document.querySelectorAll("#chips button, #chips2 button").forEach(x => x.onclick = () => { pick[mode] = x.dataset.id; save(); render(); });
}
// 氣象站實測風（NOW.wd，可有可無）：路線附近幾站取最大
function windNow(P){
  if (!P.wd || !NOW.wd || !NOW.wd.at) return null;
  const rs = P.wd.map(k => [k, NOW.wd[k]]).filter(([, r]) => Array.isArray(r) && r[0] != null);
  if (!rs.length) return null;
  const w = Math.max(...rs.map(([, r]) => r[0])), gs = rs.map(([, r]) => r[1]).filter(x => x != null), g = gs.length ? Math.max(...gs) : null;
  const bike = mode === "bike", lv = Math.max(w + 2, g ?? 0), c = lv >= (bike ? 7 : 8) ? "r3" : lv >= (bike ? 6 : 7) ? "r1" : "r0";
  return {w, g, c, t: `${w} 級${g != null ? `，陣風 ${g} 級` : ""}`, n: rs.map(([k]) => k).join("、")};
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
<span class="k">路面</span><span class="v ${rc}">${road}</span><span class="s">${esc(rsrc)}</span>${cm && cm.list ? `
<span class="k"></span><span class="v"></span><span class="s">${cm.list.map(x => esc(`${x.name} ${x.at || ""} ${x.road || "看不清"}`)).join("・")}</span>` : ""}
<span class="k">等下</span><span class="v ${nc}">${nx ? "1 小時內" + nx : "查不到"}</span><span class="s">${rd.at ? `推估：Open-Meteo 下一格雨量（${esc(rd.at)}）` : "模式雨量查不到"}</span>${wl ? `
<span class="k">風</span><span class="v ${wl.c}">${wl.t}</span><span class="s">氣象站：${esc(wl.n)} ${esc(NOW.wd.at)}</span>` : ""}${fg ? `
<span class="k">霧</span><span class="v ${fg.fog ? "r1" : "r0"}">${fg.fog ? "有霧" : "沒霧"}</span><span class="s">${esc(fg.fog ? fg.txt : (NOW.vis && NOW.vis.at ? "能見度 " : "鏡頭 ") + fg.seen.join("、") + " " + fg.at)}</span>` : ""}</li>`, wl, fg};
}
function renderNow(){
  const box = document.getElementById("now"); box.hidden = !nowOk(); if (!nowOk()) return;
  const tm = document.getElementById("nowTm"), ob = new Date(NOW.obs);
  const mins = Math.round((nowMs() - ob.getTime()) / 6e4);
  const [, mo, dd, hh, mi] = NOW.obs.match(/^\d+-(\d+)-(\d+)T(\d+):(\d+)/).map(Number);
  const old = !(mins <= 90);
  tm.className = "tm" + (old ? " old" : "");
  // 超過 3 小時，左邊那行已經寫「幾小時前的，先別參考」，右邊只放時間（不是今天就加日期）
  const ago = mins >= 2880 ? daysBetween(NOW.obs.slice(0, 10), tp(nowMs()).iso) + " 天" : mins >= 120 ? Math.floor(mins / 60) + " 小時" : mins + " 分鐘", notToday = ob.toLocaleDateString("sv", {timeZone: "Asia/Taipei"}) !== tp(nowMs()).iso;
  tm.textContent = (notToday ? `${mo}/${dd} ` : "") + `${pad(hh)}:${pad(mi)}` + (old && mins <= 180 ? `・可能過期（${ago}前）` : "");
  const Ls = MAIN().map(P => [P, nowLine(P)]);
  document.getElementById("nowFull").textContent = `${mo}/${dd} ${pad(hh)}:${pad(mi)} 更新・雨量、風、能見度是測站實測；「路面」由雨量站過去 1、3 小時雨量推估，「等下」由 Open-Meteo 下一格雨量推估，都不是親眼看到的。`;
  const sm = document.getElementById("nowSum"), n = Ls.length, CN = "零一二三四五六七八九十";
  const all = n === 2 ? "兩條" : n > 10 ? `${n} 座` : CN[n] + (mode === "bike" ? "條" : "座");
  const bad = Ls.filter(([, x]) => x.bad === "r3" || x.bad === "r1"), G = (c, t) => `<span class="seg2"><b class="${c}">${t}</b></span>`, S = t => `<span class="seg2">${t}</span>`;
  const short = P => mode === "bike" ? "往" + P.name.split("→").pop() : P.cn || P.name.split("・").pop();
  if (mins > 180) sm.innerHTML = G("rn", `${ago}前的資料，`) + G("rn", "先別參考");
  else if (!bad.length) {
    const nxAll = Ls.every(([, x]) => x.nx === "不會下"), unk = Ls.filter(([, x]) => x.rain.c === "rn");
    const camDry = Ls.every(([, x]) => x.road === "乾"), dry = Ls.every(([, x]) => x.road === "乾" || x.road === "大致乾");
    // 有一條以上看好幾台鏡頭：路面乾後面寫幾台鏡頭看到乾
    const cT = Ls.reduce((a, [, x]) => a + (x.cm ? x.cm.n || 1 : 0), 0), cD = Ls.reduce((a, [, x]) => a + (x.cm ? (x.cm.list ? x.cm.nDry : x.cm.road === "乾" ? 1 : 0) : 0), 0), multi = Ls.some(([, x]) => x.cm && x.cm.list);
    const dryT = (camDry ? "路面乾" : "路面大致乾") + (multi && cT ? `（鏡頭 ${cD}/${cT} 台乾）` : "");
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
  const wv = ([, x]) => x.wl.g ?? x.wl.w;
  // 每條都風大而且一樣大：「兩條陣風 6 級」
  if (windy.length === n && n > 1 && windy.every(w => wv(w) === wv(windy[0]) && (w[1].wl.g != null) === (windy[0][1].wl.g != null))) sm.innerHTML += "・" + G(windy.some(([, x]) => x.wl.c === "r3") ? "r3" : "r1", `${all}${windy[0][1].wl.g != null ? "陣風 " : "風 "}${wv(windy[0])} 級`);
  else if (windy.length) sm.innerHTML += "・" + byGrp(windy, (nm, L) => { const top = L.reduce((a, b) => (b[1].wl.g ?? b[1].wl.w) > (a[1].wl.g ?? a[1].wl.w) ? b : a)[1].wl;
    return G(L.some(([, x]) => x.wl.c === "r3") ? "r3" : "r1", `${nm}${top.g != null ? "陣風 " + top.g : "風 " + top.w} 級`); });
  // 不自動展開：摘要那行已經說了重點，展開會把今天的卡片擠到下面
  document.getElementById("nowList").innerHTML = Ls.map(([, x]) => x.html).join("");
}
document.getElementById("bBike").onclick = () => { if (mode !== "bike") document.getElementById("more").open = false; mode = "bike"; save(); render(); };
document.getElementById("bHike").onclick = () => { if (mode !== "hike") document.getElementById("more").open = false; mode = "hike"; save(); render(); };
const NM = {"6301100": "臺北市士林區", "6301200": "臺北市北投區", "6301000": "臺北市內湖區", "6300400": "臺北市中山區", "6300200": "臺北市信義區", "6300500": "臺北市中正區", "6300600": "臺北市大同區", "6300800": "臺北市文山區", "6300900": "臺北市南港區", "E028": "陽明山遊客中心",
  "6502700": "新北市金山區", "6501000": "新北市淡水區", "6502400": "新北市平溪區", "6502600": "新北市貢寮區", "6502900": "新北市烏來區"};
document.getElementById("src").innerHTML = `中央氣象署鄉鎮預報與國家公園預報（一條路線經過幾個區，就把那幾區的降雨機率和風取最高）：${Object.keys(DATA.P).map(id => `<a href="${CWA(id)}">${esc(NM[id] || id)}</a>`).join("、")}。資料時間 ${esc(DATA.time)}。<br>一週表（白天／晚上）和逐三小時表都由程式從氣象署開放資料平臺抓取，每天早上 6:47 更新一次。<br>雨量（mm）和陣風來自 <a href="https://open-meteo.com/">Open-Meteo</a>（Weather data by Open-Meteo.com，CC BY 4.0），是數值模式估計，取 ${DATA.om && DATA.om.g ? Object.keys(DATA.om.g).filter(k => !k.includes("+")).length : 0} 個格點；士林→關渡取市區和${DATA.om && DATA.om.g && DATA.om.g.gd ? "關渡" : "淡水河口"}兩格、士林→內湖取市區和內湖兩格，都取較大的。模式陣風比氣象署預報風高 4 級以上，或比附近氣象站實測高 2 級以上，陣風只扣一半；今天實測陣風比模式大，就用實測；資料時間 ${esc(DATA.om ? DATA.om.time : "查不到")}。陣風換算成蒲福風級顯示。空氣品質（AQI，美國標準，來自 CAMS）和紫外線也是 Open-Meteo 的模式推估。<br>起霧（爬山和陽明山上山才算）：今天看氣象署鞍部、陽明山、臺北站的能見度和天氣欄（每小時抓，能見度 1 公里以下或天氣寫「霧」就算）；其他天看 Open-Meteo 900 百帕濕度（約七星山頂高度，只有陽明山）≥97% 的白天時段過半，或氣象署預報天氣寫「霧」。<br>現在雨況裡的「風」是氣象署臺北市自動站的實測風力和陣風級數（<a href="https://www.cwa.gov.tw/V8/C/W/OBS_County.html?ID=63">縣市測站列表</a>），每小時抓一次。路面乾濕由雨量站過去 1、3 小時雨量推估，「1 小時內會不會下」由 Open-Meteo 下一格（1 小時）雨量推估：0.7 mm 以上算會下、0.1 mm 以上算可能下，兩者都不是鏡頭或雷達實況。<br>降雨機率優先用逐三小時表（今天只看還沒過的時段），沒有才用一週表。一週預報的降雨機率只給前三天。日出日落用公式算，和氣象署差一兩分鐘。`;
// ---- 今天準嗎：一鍵回饋，存在舊版網頁自己的資料庫（獨立網站沒有資料庫，這一列不會出現），之後對帳一起看 ----
var FB = {db: null, all: {}, busy: false};
const fbKey = () => `${tp(nowMs()).iso}-${mode}`;
function renderFb(){
  const el = document.getElementById("fb"); if (!FB || !FB.db) { el.hidden = true; return; }
  const iso = tp(nowMs()).iso, cur = FB.all[fbKey()]; el.hidden = false;
  el.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(!!cur && (cur.ok ? "1" : "0") === b.dataset.ok)));
  const L = Object.values(FB.all).filter(x => x && x.d && x.mode === mode && x.d <= iso && daysBetween(x.d, iso) <= 14), n = L.filter(x => x.ok).length;
  document.getElementById("fbS").textContent = (cur ? "記下了，可以改" : "") + (L.length >= 2 ? `${cur ? "・" : ""}最近 2 週你說準 ${n}/${L.length} 次` : "");
}
document.querySelectorAll("#fb button").forEach(b => b.onclick = async () => {
  if (!FB.db || FB.busy) return; const iso = tp(nowMs()).iso, k = fbKey(), ok = b.dataset.ok === "1", prev = FB.all[k];
  if (prev && prev.ok === ok) return;
  const ds = days(), c = todayIso(ds) === iso ? bestOf(MAIN(), [iso]) : null, P = curP(), r = score(P, iso, mode);
  const doc = {d: iso, mode, ok, card: c ? {id: c.P.id, s: c.r.s} : null, pick: r ? {id: P.id, s: r.s} : null, at: new Date().toISOString()};
  FB.all[k] = doc; FB.busy = true; renderFb();
  try { await FB.db.doc("feedback/" + k).set(doc); }
  catch (e) { FB.all[k] = prev; renderFb(); document.getElementById("fbS").textContent = "沒存到，等一下再按一次"; }
  FB.busy = false;
});
if (window.claude && typeof window.claude.use === "function") window.claude.use("db").then(async db => {
  if (!db) return; FB.db = db; renderFb();
  try { const q = await Promise.race([db.collection("feedback").get(), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 10000))]);
    q.docs.forEach(x => { FB.all[x.id] = x.data(); }); } catch (e) {}
  renderFb();
}).catch(() => {});
render();
return {PLACES, score, tp, nowMs, bft, verifyRows, addDay, dobj, weeklyStats, sun, daysBetween};
}
if (typeof globalThis !== "undefined") globalThis.bootWeather = bootWeather;
