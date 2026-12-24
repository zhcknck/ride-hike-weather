# CLAUDE.md — ride-hike-weather 專案憲法
last-verified: 2026-12-22
> 定位：個人用的騎車／爬山天氣評分靜態站。評分邏輯從舊單頁原封不動搬來，不是重寫。

## 刻意取捨，不是債
- `app.js` 的評分和舊頁面一致；要改分數先問使用者。版面是「一句結論＋選一條路線每天一條、點了展開＋全部路線的表」：2026-12-23 改成只有表格後，使用者說以前每天一條的好看，所以改回來；週一到週五最上面先講週末是刻意設計，別動。
- 使用者決定和舊頁面不同的兩處（2026-12-22）：特報只看臺北市；路線起點對外只寫「士林」，更細的地名不能進 repo。
- 「剛下過雨、路面濕」只算今天的實況，過了半夜就不扣；昨晚的雨改看預報，`forecast.json` 的 `last` 是換版時留下的昨晚；今天白天乾的話，騎車過 10 點、爬山過中午就不扣（2026-12-24 使用者同意，和舊頁面不同）。
- `data/forecast.json` 用「整列文字」格式：因為 app.js 的 parseWeek/parse3h 吃這個，改格式等於重寫評分。
- `now.json` 的 `radar` 其實是 Open-Meteo 推估，沿用欄位名是為了不動 app.js；`cam` 永遠是空的。
- 不用框架、沒有 npm 相依。

## 測試與部署
- 驗收：`node --test test/transform.test.mjs`；`node test/parity.mjs 舊頁面.html`（不同 0 組；例外：昨晚 21:30 後的實況還有雨時，隔天 00:30 那組會差在路濕，是同意過的差異；`last` 有雨時今天也會差在前一晚的雨；前一晚有雨、今天乾時，騎車過 10 點、爬山過中午會差在不扣路濕）。
- 上線前 pages.yml 會跑單元測試和 `node test/site.mjs`；推送時再跑 `test/screen.mjs`（造各種天氣，逐格找畫面文字的矛盾）和 `test/offline.mjs`（斷網、弱訊號）。不過就不部署。
- `test/screen.mjs` 每次另外跑 40 種亂數天氣（`test/random-weather.mjs`，同一號每次一樣）。找新矛盾：`FROM=1000 RANDOM=100`；重跑某一號：`FROM=12 RANDOM=1 ONLY=亂12`。
- 使用者抓到畫面矛盾：先在 `test/screen.mjs` 補規則、確認抓得到，再修。
- 部署：main 有新 commit 上 GitHub 就上線（pages.yml）；抓資料的 workflow 也會部署。

## 危險區
- repo 可能是公開的：授權碼、姓名、email 都不能進檔案或 log。氣象署授權碼在網址 query 裡，錯誤訊息不能印網址。
- 格點座標（`scripts/lib/places.mjs`）是反推出來的，改了分數就和舊版不同。
- 國家公園預報是 F-B0053-041／039；雨量站官方站號＝舊頁面 5 碼＋尾巴補 0。
