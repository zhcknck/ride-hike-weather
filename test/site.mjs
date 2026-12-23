// 上線前檢查：不過就不部署，網站停在上一個好的版本。node test/site.mjs
// 程式用固定的測試資料嚴格檢查；線上資料只看有沒有壞，過期不擋，不然來源一故障就連修正都上不了線。
import fs from "fs"; import path from "path";
import {boot} from "../scripts/lib/engine.mjs"; import {ALL_IDS} from "../scripts/lib/places.mjs"; import {ROOT} from "../scripts/lib/util.mjs";
const bad = [], ok = (c, m) => { if (!c) bad.push(m); }, has = f => fs.existsSync(path.join(ROOT, f)), read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
// 錯誤只印檔名：解析錯誤的訊息會帶出內容片段
const json = f => { try { const o = JSON.parse(read(f)); if (!o || typeof o !== "object") throw 0; return o; } catch { bad.push(`${f} 讀不到或不是正常的 JSON`); return null; } };
const attempt = (name, f) => { try { return f(); } catch (e) { bad.push(`${name}：${e.name}`); return null; } };

// 頁面、字型表、圖示清單用到的檔案都在
const urls = (s, dir) => [...s.matchAll(/url\(["']?([^"')]+)/g)].map(m => dir + m[1]), html = read("index.html"), man = json("manifest.json");
const css = has("fonts/fonts.css") ? urls(read("fonts/fonts.css"), "fonts/") : [];
const refs = new Set([...html.matchAll(/(?:src|href)="([^"#?]+)"/g)].map(m => m[1]).concat(urls(html, ""), css, ((man && man.icons) || []).map(i => i.src)).filter(r => !/(^|\/)(https?:|data:)|^\.?\/?$/.test(r)));
refs.add("sw.js"); // loader.js 註冊的，頁面裡沒有連結
for (const f of refs) ok(has(f), `少了檔案 ${f}`);

// 每條路線五天內至少三天算得出分數
const days = (X, from, n) => Array.from({length: n}, (_, i) => X.addDay(from, i)), good = r => r && r.s >= 0 && r.s <= 100;
const each = (X, f) => { for (const mode of ["bike", "hike"]) for (const P of X.PLACES[mode]) f(P, mode); };
const F = json("test/fixture-forecast.json"), TUNE = json("data/tune.json"), V0 = {p: {}, o: {}, w: {}}; let n = 0;
// 基準日用預報的資料時間，它和 year 一定同時更新；用某一區表格的日期，那區在跨年時停更就會拼錯年份
const iso = D => { const [m, d] = D.time.match(/(\d+)\/(\d+)/).slice(1); return `${D.year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`; };
if (F) attempt("app.js 用測試資料算分數", () => { const X = boot({DATA: F, MM: null, NOW: null, TUNE, VERIFY: V0}, Date.parse(iso(F) + "T07:00:00+08:00"));
  each(X, (P, mode) => { n++; const k = days(X, iso(F), 5).filter(d => good(X.score(P, d, mode))).length; ok(k >= 3, `${P.name} 五天只有 ${k} 天有分數`); }); ok(n >= 14, `路線只有 ${n} 條`); });

// 線上資料：檔案沒壞、地點沒少、頁面吃得下
const D = {DATA: json("data/forecast.json"), MM: json("data/mm.json"), NOW: json("data/now.json"), TUNE, VERIFY: json("data/verify.json")};
if (D.DATA) { const P = D.DATA.P || {}, miss = ALL_IDS.filter(id => !(P[id] && P[id].w && P[id].h)); ok(!miss.length, `少了地點 ${miss}`);
  if (!miss.length) attempt("app.js 讀線上資料", () => { const X = boot({...D, VERIFY: D.VERIFY || V0}, Date.parse(iso(D.DATA) + "T07:00:00+08:00")); let k = 0;
    each(X, (p, mode) => { if (days(X, X.addDay(iso(D.DATA), -7), 15).some(d => good(X.score(p, d, mode)))) k++; }); ok(k > 0, "沒有任何路線算得出分數"); }); }

// 授權碼不能跟著網頁出去
for (const f of ["index.html", "app.js", "loader.js", "sw.js", "manifest.json", ...fs.readdirSync(path.join(ROOT, "data")).map(x => "data/" + x)]) ok(!/CWA-[0-9A-F]{8}-|Authorization=/i.test(read(f)), `${f} 裡有像授權碼的字串`);

for (const m of bad) console.log(process.env.GITHUB_ACTIONS ? `::error::${m}` : m);
console.log(`上線檢查：路線 ${n} 條、檔案 ${refs.size} 個，問題 ${bad.length} 件`); process.exit(bad.length ? 1 : 0);
