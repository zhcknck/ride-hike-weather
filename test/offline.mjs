// 沒網路也打得開、有網路一定拿新的、訊號弱先給舊的、版面和程式不會一新一舊。跑法同 screen.mjs。資料用固定的，來源故障不會擋住修正上線
import http from "http"; import {createHash} from "crypto"; import fs from "fs"; import path from "path"; import {createRequire} from "module"; import {ROOT} from "../scripts/lib/util.mjs";
const {chromium} = createRequire(path.resolve(process.env.PW_DIR || ".", "x.js"))("playwright-core");
const TYPE = {".html": "text/html;charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2"};
const FIX = JSON.parse(fs.readFileSync(path.join(ROOT, "test/fixture-screen.json"), "utf8")), KEY = {forecast: "DATA", mm: "MM", now: "NOW", tune: "TUNE", verify: "VERIFY"};
const OFF = /const OFF = true/.test(fs.readFileSync(path.join(ROOT, "sw.js"), "utf8")), sleep = ms => new Promise(k => setTimeout(k, ms));
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? "OK" : "錯", m); };
const b = await chromium.launch({channel: process.env.PW_CHANNEL || "chrome"});
// 和上線時一樣：代號是內容的雜湊。ver 只是讓每一版的內容不同
const js = (n, ver) => Buffer.concat([fs.readFileSync(path.join(ROOT, n)), Buffer.from(n === "app.js" ? `\nwindow.appV="${ver}";` : "")]), code = (n, ver) => createHash("sha1").update(js(n, ver)).digest("hex").slice(0, 10);
// 每個情境自己一台伺服器和瀏覽器。act(檔名) 決定怎麼壞：毫秒數＝晚到、down＝斷線、cut＝傳一半斷掉、hang＝傳一半卡住、503
async function world(name, f){
  const w = {act: () => 0, ver: "1", time: "", sw: null}, live = new Set();
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, "http://x"), n = u.pathname === "/" ? "/index.html" : u.pathname, file = path.join(ROOT, path.normalize(n)), a = w.act(n);
    if (a === "down") return q.socket.destroy(); if (a === 503) { r.writeHead(503); return r.end("壞了"); } if (a > 0) await sleep(a);
    const d = /^\/data\/(\w+)\.json$/.exec(n); if (!fs.existsSync(file)) { r.writeHead(404); return r.end(); }
    let x = fs.readFileSync(file);
    if (d) { const j = structuredClone(FIX[KEY[d[1]]]); if (w.time && d[1] === "forecast") j.om.time = w.time; x = Buffer.from(JSON.stringify(j)); }
    if (n === "/index.html") x = Buffer.from(String(x).replace(/src="(app|loader)\.js"/g, (_, n) => `src="${n}.js?v=${code(n + ".js", w.ver)}"`).replace("<body", `<body data-v="${w.ver}"`));
    if (n === "/app.js") x = js("app.js", w.late || w.ver);
    if (n === "/sw.js" && w.sw) x = Buffer.from(w.sw(String(x)));
    r.writeHead(200, {"content-type": TYPE[path.extname(n)] || "application/octet-stream", "content-length": x.length, "cache-control": "max-age=600"});
    if (a === "cut" || a === "hang") { r.write(x.subarray(0, x.length >> 1)); if (a === "cut") setTimeout(() => q.socket.destroy(), 100); return; } r.end(x); });
  srv.on("connection", s => { live.add(s); s.on("close", () => live.delete(s)); }); await new Promise(k => srv.listen(0, "127.0.0.1", k));
  const url = `http://127.0.0.1:${srv.address().port}/`, c = await b.newContext({timezoneId: "Asia/Taipei"}), p = await c.newPage();
  p.on("pageerror", e => ok(false, `${name}：程式錯 ${e.message}`)); await p.clock.setFixedTime(new Date("2026-12-23T15:30:00+08:00"));
  w.p = p; w.url = url; w.keys = () => p.evaluate(async () => { const o = []; for (const n of await caches.keys()) for (const k of await (await caches.open(n)).keys()) o.push(k.url); return o; });
  w.load = async () => { const t = Date.now(); await p.goto(url, {waitUntil: "commit"}).catch(() => {}); await p.waitForFunction(() => document.querySelectorAll("#list .row").length, null, {timeout: 14000}).catch(() => {});
    const s = await p.evaluate(() => ({n: document.querySelectorAll("#list .row").length, off: !!document.getElementById("off") && !document.getElementById("off").hidden, meta: (document.getElementById("meta") || {}).innerText || "", html: document.body.dataset.v, app: window.appV})).catch(() => ({})); return {...s, s: (Date.now() - t) / 1000}; };
  w.ready = async () => { const s = await w.load(); await p.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 15000}); return s; };
  try { await f(w); } catch (e) { ok(false, `${name}：${e.message.split("\n")[0]}`); }
  await c.close(); live.forEach(s => s.destroy()); srv.close();
}
const all = x => () => x, only = (re, x) => n => re.test(n) ? x : 0;
if (OFF) await world("停用", async w => { // 停用時要能通過這裡，不然急救版推不上去
  w.sw = t => t.replace("const OFF = true", "const OFF = false"); await w.ready(); w.sw = null; await w.p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()); await sleep(1500);
  ok(!(await w.keys()).length, "停用後快取清掉"); const s = await w.load(); ok(s.n > 0 && !s.off, "停用後照常打開"); });
else await Promise.all([
  world("斷網", async w => { let s = await w.ready(); ok(s.n > 0 && !s.off, "第一次打開正常"); w.act = all("down"); s = await w.load(); ok(s.n > 0 && s.off, "只開過一次，斷網也打得開，有說是上次的");
    w.act = all(503); s = await w.load(); ok(s.n > 0 && s.off, "伺服器出錯時給上次的");
    w.act = all(0); w.time = "12/31 23:59"; w.ver = "2"; s = await w.load(); ok(/12\/31 23:59/.test(s.meta) && !s.off && s.html === "2" && s.app === "2", "恢復後版面、程式、資料都是新的");
    w.ver = "3"; await w.load(); await sleep(500); const k = await w.keys(); ok(!k.some(x => x.endsWith(code("app.js", "1"))) && k.some(x => x.endsWith("app.js?v=" + code("app.js", "3"))), "太舊的程式有丟掉"); ok(k.every(x => x.startsWith(w.url)), "只存自己的檔案"); }),
  world("正常網路", async w => { await w.ready(); w.act = all(400); await w.load(); await sleep(6000); w.time = "12/31 23:59"; const s = await w.load(); ok(!s.off && /12\/31/.test(s.meta), "網路正常但不快，重新整理不會被當成沒訊號"); }),
  world("很慢", async w => { await w.ready(); w.act = all(7500); w.time = "12/31 23:59"; let s = await w.load(); ok(s.n > 0 && s.off && s.s < 9, `訊號很弱先給舊的（${s.s.toFixed(1)} 秒）`); await sleep(20000); w.act = all("down"); s = await w.load(); ok(/12\/31/.test(s.meta), "晚到的新資料有存起來"); }),
  world("傳一半", async w => { await w.ready(); w.act = only(/json$/, "cut"); let s = await w.load(); ok(s.n > 0 && s.off, "資料傳一半斷掉，給上次的"); w.act = only(/json$/, "hang"); s = await w.load(); ok(s.n > 0 && s.off && s.s < 9, `資料傳一半卡住，給上次的（${s.s.toFixed(1)} 秒）`); }),
  world("改版遇到斷線", async w => { await w.ready(); w.ver = "2"; w.act = only(/app\.js/, "cut"); let s = await w.load(); ok(s.n > 0 && s.html === "1" && s.app === "1", "新程式只到一半：整組用舊的"); w.act = all("down"); s = await w.load(); ok(s.n > 0 && s.html === s.app, "接著斷網也打得開，沒有一新一舊"); }),
  world("改版遇到卡住", async w => { await w.ready(); w.ver = "2"; w.act = only(/app\.js/, "hang"); let s = await w.load(); ok(s.n > 0 && s.html === "1" && s.app === "1", `新程式卡住：整組用舊的（${s.s.toFixed(1)} 秒）`); w.act = all(0); s = await w.load(); ok(s.html === "2" && s.app === "2", "網路好了就換成新的"); }),
  world("剛部署新舊不一", async w => { await w.ready(); w.ver = "2"; w.late = "1"; let s = await w.load(); ok(s.html === "1" && s.app === "1", "程式還沒換好：整組用舊的"); w.late = ""; s = await w.load(); ok(s.html === "2" && s.app === "2", "換好後自己變新的，沒有卡住"); }),
  world("空間滿了", async w => { w.sw = t => "let full=false;self.addEventListener('message',()=>{full=true});const put0=Cache.prototype.put;Cache.prototype.put=function(...a){return full?Promise.reject(new DOMException('滿了','QuotaExceededError')):put0.apply(this,a)};\n" + t; await w.ready(); await w.p.evaluate(() => navigator.serviceWorker.controller.postMessage(1)); await sleep(200); w.ver = "2"; w.time = "12/31 23:59"; const s = await w.load(); ok(s.html === "2" && s.app === "2" && !s.off && /12\/31/.test(s.meta), "存不進去時，有網路還是拿新的"); }),
  world("離線程式自己更新", async w => { await w.ready(); w.ver = "2"; w.sw = t => t + "\n// 新版"; w.act = only(/app\.js/, "cut"); await w.p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()).catch(() => {}); await sleep(1500); w.act = all("down"); const s = await w.load(); ok(s.n > 0 && s.html === "1" && s.app === "1", "更新到一半失敗，舊的還能用"); }),
]);
await b.close(); console.log("問題", bad); process.exit(bad ? 1 : 0);
