// 亂數造天氣給 screen.mjs 用：想得到的情境都寫在 screen.mjs，這裡專抓想不到的組合（2026-12-24 第一次跑就抓到三種矛盾）。
// 同一個號碼每次造出來都一樣，紅了可以重跑同一號。
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pad = n => String(n).padStart(2, "0"), DAY = 864e5, D0 = Date.parse("2026-12-23T00:00:00Z"), iso = t => new Date(t).toISOString().slice(0, 10);
const SKY = ["晴", "多雲", "陰", "晴時多雲", "多雲時陰", "陰時多雲"], WET = ["短暫雨", "陰短暫雨", "雨", "陣雨", "短暫陣雨", "短暫陣雨或雷雨"];

// 測試資料是 12/23 起的七天，整份往後移 k 天：輪到不同星期幾，也會跨年
function shift(txt, k){
  const mv = (mo, d) => new Date(Date.UTC(2026, mo - 1, +d + k));
  const D = JSON.parse(txt.replace(/2026-12-(\d\d)/g, (_, d) => iso(+mv(12, d)))
    .replace(/\b12\/(\d\d)\b( 星期.)?/g, (_, d, w) => { const t = mv(12, d); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}${w ? " 星期" + "日一二三四五六"[t.getUTCDay()] : ""}`; }));
  D.DATA.year = new Date(D0 + k * DAY).getUTCFullYear();
  return D;
}
// 氣象署逐三小時表一天換好幾版，從 0／6／12／18 時起，都是前 36 小時一小時一格、後 60 小時三小時一格：尾巴停在幾點跟著變
export function startAt(D, k, s){
  const t0 = D0 + k * DAY + s * 36e5, H = Array.from({length: 56}, (_, i) => t0 + (i < 36 ? i : 36 + 3 * (i - 36)) * 36e5), md = t => { const x = new Date(t); return [`${x.getUTCMonth() + 1}/${x.getUTCDate()}`, "日一二三四五六"[x.getUTCDay()]]; };
  const hs = H.map(t => pad(new Date(t).getUTCHours()) + ":00"), ds = [...new Set(H.map(iso))].map(x => { const [a, w] = md(Date.parse(x + "T00:00:00Z")); return `${a} 星期${w}`; });
  for (const P of Object.values(D.DATA.P)) if (P.h) { P.h["時間"] = ["時間", ...hs].join(" "); P.h["日期"] = ["日期", ...ds].join(" "); }
  const [a, w] = md(t0); D.DATA.time = `${a} (${w}) ${pad(s)}:00`;
}

// 回傳 {T: 打開頁面的時間, make: 造出那份資料}
// k0：整份再往後移幾天，拿來測指定的連假
export function randomCase(n, FIX, k0 = 0){
  const r = rng(n * 7919), pick = L => L[Math.floor(r() * L.length)], k = k0 + Math.floor(r() * 14), s = pick([0, 6, 6, 12, 12, 18]);
  // 平常看的都是當天的資料，偶爾是舊的；隔天清晨看昨天那份也很常見
  const old = r() < .7 ? 0 : 1 + Math.floor(r() * 4), h = old ? Math.floor(r() * 24) : s + Math.floor(r() * 12), t = D0 + (k + old) * DAY + h * 36e5, today = iso(t), hh = new Date(t).getUTCHours(), T = `${today}T${pad(hh)}:${pick(["05", "20", "35", "50"])}`;
  const make = () => {
    const D = shift(FIX, k); startAt(D, k, s);
    const days = Array.from({length: 12}, () => ({base: pick([0, 10, 20, 30, 50, 70, 90]), gust: pick([3, 5, 8, 11, 14, 18, 22, 26]), sky: pick(SKY), wet: pick(WET)})), at = i => days[Math.max(0, Math.min(11, i))];
    const pop = b => Math.max(0, Math.min(100, b.base + 10 * Math.floor(r() * 5 - 2))), wx = (b, p) => r() < (p >= 30 ? .85 : p >= 20 ? .3 : .05) ? b.wet : b.sky;
    const bft = v => Math.max(1, Math.min(9, Math.round(v / 3.3)));
    for (const P of Object.values(D.DATA.P)) {
      const redo = (H, key, f) => { if (H && H[key]) { const L = H[key].split(" "); H[key] = [L[0], ...L.slice(1).map((v, i) => f(v, i))].join(" "); } };
      // 逐三小時表：天氣和降雨每 3 小時一格，從資料開始那格算起
      const h0 = +P.h["時間"].split(" ")[1].slice(0, 2), b0 = Math.floor(h0 / 3), H = [], three = i => H[i] = H[i] || (() => { const b = at(Math.floor((b0 + i) / 8)), p = pop(b); return {p, w: wx(b, p)}; })();
      redo(P.h, "天氣狀況", (v, i) => "天氣圖示，" + three(i).w); redo(P.h, "降雨機率", (v, i) => three(i).p + "%");
      // 一週表：白天、晚上各一格，後幾天本來就沒有降雨機率（-）
      const W = [], half = i => W[i] = W[i] || (() => { const b = at(Math.floor(i / 2)), p = pop(b); return {p, w: wx(b, p)}; })();
      redo(P.w, "天氣狀況", (v, i) => "天氣圖示，" + half(i).w); redo(P.w, "降雨機率", (v, i) => v === "-" ? v : half(i).p + "%"); redo(P.w, "蒲福風級", (v, i) => { const x = bft(at(Math.floor(i / 2)).gust * (.3 + r() * .4)); return x <= 1 ? "≤1" : x; });
    }
    for (const g of Object.values(D.DATA.om.g)) { const b = i => at(Math.floor(i / 8));
      if (g.p) g.p = g.p.map((v, i) => r() * 100 < b(i).base + 5 ? Math.round(r() * r() * 60) / 10 : 0);
      if (g.g) g.g = g.g.map((v, i) => Math.round(b(i).gust * (.7 + r() * .6) * 10) / 10);
      if (g.w) g.w = g.w.map((v, i) => Math.round(b(i).gust * (.25 + r() * .3) * 10) / 10);
      if (g.f) g.f = g.f.map(() => Math.round(60 + r() * 40)); }
    if (r() < .25) D.DATA.warn = pick(["陸上強風特報", "低溫特報", "低溫特報、陸上強風特報"]), D.DATA.warnAt = pick([today, iso(t - DAY)]);
    // 實況：白天是這個小時的，偶爾停在幾小時前；半夜多半是昨晚最後一次，偶爾有晚到的排程
    const N = D.NOW, back = hh >= 6 && hh <= 21 ? (r() < .8 ? 0 : 1 + Math.floor(r() * 5)) : r() < .2 ? 0 : (hh + 24 - 21) % 24, o = t - back * 36e5, oh = pad(new Date(o).getUTCHours());
    N.obs = `${iso(o)}T${oh}:00:00+08:00`; N.radar.at = oh + ":05"; if (N.wd) N.wd.at = oh + ":00"; if (N.vis) N.vis.at = oh + ":00";
    const rainy = r() < .35;
    for (const s of Object.values(N.st)) { const h1 = rainy && r() < .6 ? Math.round(r() * 80) / 10 : 0; Object.assign(s, {m10: r() < .5 ? Math.round(h1 * r() * 10) / 10 : 0, h1, h3: rainy ? Math.round((h1 + r() * 5) * 10) / 10 : r() < .1 ? 1 : 0}); }
    for (const x in N.radar.next) N.radar.next[x] = pick(rainy ? ["會下", "可能下", "不會下"] : ["不會下", "不會下", "不會下", "可能下"]);
    for (const x in N.wd || {}) if (x !== "at") { const w = Math.floor(r() * 5); N.wd[x] = [w, r() < .15 ? null : Math.min(10, w + 1 + Math.floor(r() * 4))]; }
    for (const x in N.vis || {}) if (x !== "at" && r() < .15) N.vis[x] = ["0.5", "霧"];
    if (r() < .1) delete N.wd; if (r() < .1) delete N.vis;
    // 換版時留下的昨晚
    if (r() < .6) { const p = pick([10, 30, 60, 90]); D.DATA.last = {day: iso(D0 + (k - 1) * DAY), p: Object.fromEntries(Object.keys(D.DATA.P).map(x => [x, p])), om: Object.fromEntries(Object.keys(D.DATA.om.g).map(x => [x, p >= 60 ? 4 : 0]))}; }
    return D;
  };
  return {T, make};
}
