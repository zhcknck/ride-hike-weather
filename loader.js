// 讀 data/*.json 再交給 app.js 畫面。評分邏輯不在這裡。
(() => {
  const get = async (name, need) => {
    try {
      const r = await fetch(`data/${name}.json`, {cache: "no-cache"});
      if (!r.ok) throw new Error(`${name} ${r.status}`);
      if (r.headers.get("x-old")) document.getElementById("off").hidden = false;
      return await r.json();
    } catch (e) { if (need) throw e; return null; }
  };
  const t0 = Date.now();
  // 加入主畫面後 iPhone 會把頁面凍在背景，重新打開不會自己重抓；離開超過 20 分鐘就重載，免得「現在雨況」是舊的
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - t0 > 20 * 60e3) location.reload(); });
  Promise.all([get("forecast", true), get("mm"), get("now"), get("tune", true), get("verify")])
    .then(([DATA, MM, NOW, TUNE, VERIFY]) => bootWeather({DATA, MM, NOW, TUNE, VERIFY: VERIFY || {p: {}, o: {}, w: {}}}))
    .catch(e => { const s = document.getElementById("stale"); s.hidden = false; s.textContent = "預報資料讀不到，請檢查網路後重新整理。"; console.error(e); });
  // 沒訊號時顯示上次那份（sw.js）。不支援或被關掉就跟以前一樣
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  addEventListener("online", () => { if (!document.getElementById("off").hidden) location.reload(); });
})();
