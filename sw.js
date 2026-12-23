// 山上沒訊號時，顯示上次有網路時看到的那份；有網路一律先抓新的。只存這個網站自己的檔案，不碰別的網站。
// 要停用：把 OFF 改成 true 推上去。不要直接刪檔，看過的手機會一直留著舊的。
const OFF = false;
// 快取是整個網域共用的，名字要帶專案名
const NAME = "ride-hike-weather", WAIT = 5000, HOME = self.registration.scope;
let weak = 0; // 到這個時間為止當作訊號很弱，後面的檔案不用每個都再等 5 秒
const box = () => caches.open(NAME), scripts = html => [...html.matchAll(/<script src="([^"]+)"/g)].map(m => new URL(m[1], HOME).href);
// 整個檔案下載完才算數：訊號弱時常常只到一半
async function get(url){ const r = await fetch(url, {cache: "no-cache"}), c = r.clone(); await r.arrayBuffer(); if (!c.ok) throw Object.assign(new Error(String(c.status)), {res: c}); return c; }
// 快取壞掉或滿了，就當作沒存過，照常走網路
const hit = async url => { try { return await (await box()).match(url); } catch (e) { return undefined; } };
// ?v= 後面是內容的 SHA-1 前 10 碼（pages.yml 加的）。剛部署時可能拿到還沒更新的舊檔，不核對就會一直錯下去
async function right(url, r){ const v = /\.js\?v=([0-9a-f]{10})$/.exec(url); if (!v) return true;
  const h = await crypto.subtle.digest("SHA-1", await r.clone().arrayBuffer()); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("").startsWith(v[1]); }
// 首頁和它要的程式是一組：程式都對了才換首頁，不然會新版面配到舊程式
async function home(){
  const r = await get(HOME), need = scripts(await r.clone().text()), got = [];
  try { await Promise.all(need.map(async u => { if (/\?v=/.test(u) && await hit(u)) return; const x = await get(u); if (!await right(u, x)) throw new Error("程式還沒更新"); got.push([u, x]); })); }
  catch (e) { throw Object.assign(new Error("這一版還沒拿齊"), {res: r}); } // 有舊的就整組用舊的，沒有才給這份
  try {
    const c = await box(), before = await c.match(HOME), keep = [...need, ...(before ? scripts(await before.text()) : [])]; // 上一版留著：可能有一頁正要用
    for (const [u, x] of got) await c.put(u, x);
    await c.put(HOME, r.clone());
    for (const k of await c.keys()) if (/\.js(\?|$)/.test(k.url) && !keep.includes(k.url)) await c.delete(k);
  } catch (e) {} // 存不進去也照樣給新的
  return r;
}
const file = async url => { const r = await get(url); if (await right(url, r)) try { await (await box()).put(url, r.clone()); } catch (e) {} return r; };
// x-old：讓頁面知道這是舊的，要跟使用者講
const old = async url => { const r = await hit(url); if (!r) return null; const h = new Headers(r.headers); h.set("x-old", "1"); return new Response(r.body, {status: r.status, headers: h}); };
async function fresh(url, net){
  let done = false, timer; net.then(() => { done = true; weak = 0; }, () => { done = true; });
  const slow = new Promise(k => { timer = setTimeout(k, Date.now() < weak ? 1500 : WAIT); }).then(async () => { const o = !done && await old(url); if (!o) return net; if (!done) weak = Date.now() + 15000; return o; });
  try { return await Promise.race([net, slow]); }
  catch (e) { const o = await old(url); if (o) return o; if (e.res) return e.res; throw e; }
  finally { clearTimeout(timer); }
}
self.addEventListener("install", e => e.waitUntil((async () => {
  // 第一次打開時頁面已經載完了，補存一份，下次沒網路就能開
  if (!OFF) { await home(); await Promise.all(["fonts/fonts.css", "manifest.json", ...["forecast", "mm", "now", "tune", "verify"].map(n => `data/${n}.json`)].map(f => file(new URL(f, HOME).href).catch(() => {}))); }
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => { if (OFF) { await caches.delete(NAME); await self.registration.unregister(); } else await self.clients.claim(); })()));
if (!OFF) self.addEventListener("fetch", e => {
  const q = e.request, u = new URL(q.url); if (q.method !== "GET" || !u.href.startsWith(HOME)) return;
  const nav = q.mode === "navigate"; if (nav && !/\/(index\.html)?$/.test(u.pathname)) return;
  const url = nav ? HOME : u.href;
  // 已經先給舊的了，晚到的新資料還是要存完
  let keep; e.waitUntil(new Promise(k => { keep = k; }));
  e.respondWith((async () => {
    // 字型和帶版本代號的程式內容不會變，存過就不再下載
    if (/\.woff2$|\.js\?v=/.test(url)) { const c = await hit(url); if (c) { keep(); return c; } }
    const net = nav ? home() : file(url); net.then(keep, keep);
    return fresh(url, net);
  })());
});
