# 騎車爬山天氣工具

台北騎車（士林→關渡、士林→內湖）和 12 座山的七天天氣評分。純靜態網站，GitHub Pages 部署；資料由 GitHub Actions 抓好存成 `data/*.json`，頁面只讀這些檔。

## 第一次設定

1. **申請氣象署授權碼**（免費）：<https://opendata.cwa.gov.tw/> 註冊登入 →「取得授權碼」。
2. **設定 CWA_KEY**：repo 的 Settings → Secrets and variables → Actions → New repository secret，名稱填 `CWA_KEY`，值貼授權碼。
   或在終端機執行 `gh secret set CWA_KEY`，它會問你要貼什麼（不要把授權碼直接打在指令裡，會留在指令紀錄）。
3. **開 Pages**：Settings → Pages → Source 選 **GitHub Actions**。
4. 手動跑一次「抓預報」和「抓實況」。

授權碼只放在 Secrets，不要寫進任何檔案。程式的錯誤訊息只印資料集代碼，不印網址。

## 每年補一次放假日

平日放假的日子寫在 `app.js` 的 `OFFDAY`（目前到 2027 年底）。人事行政總處大約每年年中公布下一年的[辦公日曆表](https://data.gov.tw/dataset/14718)，照著補就好，12 月還沒補的話每週日那支會變紅寄信；沒補就不標「放假」，連假也只講週末，分數不受影響。

## 手動觸發

網頁：Actions → 左邊選 workflow → Run workflow。終端機：

```
gh workflow run forecast.yml   # 抓預報
gh workflow run now.yml        # 抓實況
gh workflow run tune.yml       # 每週調整
gh workflow run pages.yml      # 只重新部署
gh workflow run check.yml     # 驗收：抽 20 個數字和氣象署 API 原始回應比對
```

## 排程（台北時間）

| workflow | 時間 | 做什麼 |
|---|---|---|
| 抓預報 `forecast.yml` | 每天 06:47；早上漏跑、中午和傍晚有新預報時，由「抓實況」順便抓 | 氣象署鄉鎮與國家公園預報、特報、Open-Meteo、三模式雨量、空氣品質和紫外線（只顯示不算分）；記下今天和週末的預測 |
| 抓實況 `now.yml` | 每小時 07:41–21:41，接力從 6 點多開始 | 雨量 20 站、風 10 站、能見度 3 站、下一格雨量；08–18 時記進對帳 |
| 每週調整 `tune.yml` | 每週日 20:37 | 比對最近 4 個週末，偏差明確才調扣分；調過一次要等 4 週 |
| 接力 `relay.yml` | 每 55 分鐘一棒 | 06–21 點叫「抓實況」，週日 21 點多叫「每週調整」，再排下一棒 |
| 部署網站 `pages.yml` | 推到 main 或上面三個跑完 | 上線 |

GitHub 的排程常會晚幾分鐘到幾十分鐘，偶爾整次漏跑；「抓實況」每次都會檢查，預報不是今天的、上次有哪一塊沒抓到、或氣象署早上、中午、傍晚發了新的，就順便補抓。雨量站整批空白時會等一分鐘再抓，最多三次。對帳用的「今天的預測」只記早上第一次，不會被後面的蓋掉。某個來源失敗時保留舊資料、其他照常更新，該次 workflow 會變紅並寄信給你；中午、傍晚順便抓的那次失敗不寄信，下個小時再試。

### 接力：補 GitHub 排程的漏跑

GitHub 的排程會遲到也會漏跑（2026-12-23 第一次自己動：06:47 的預報 10:57 才跑，每小時的實況到 13:22 只跑了一次），所以 `relay.yml` 自己接力。免費、不用權杖。

- 等待靠環境 `relay` 的 wait timer（Settings → Environments → relay → Wait timer 55 分鐘）。這個環境不見或等不到 50 分鐘，接力會變紅停下。
- 第一次要手動開始：`gh workflow run relay.yml`。之後斷了，備援排程會重新接上。
- 要停：Actions → 接力 → Disable workflow。

### 接力也不行時才需要：Cloudflare

用 Cloudflare Workers 免費定時去按「Run workflow」。兩邊同時有跑也沒關係，會排隊。

1. **GitHub 權杖**：<https://github.com/settings/personal-access-tokens/new>。Repository access 選 Only select repositories → 只勾 `ride-hike-weather`；Permissions → Repository permissions → **Actions：Read and write**，其他都不要開。
2. **Cloudflare**（免費方案，不用綁卡）：Workers & Pages → 建一個 Worker，把 `cloudflare/worker.js` 整份貼進去 → Deploy。
3. 該 Worker 的 Settings → Variables and Secrets → Add → 類型選 **Secret**，名稱 `GH_TOKEN`，值貼權杖 → Deploy。
4. Settings → Triggers → Cron Triggers，加三個：`47 22 * * *`、`41 0-13,23 * * *`、`37 12 * * SUN`。最慢 15 分鐘生效。

權杖只放在 Cloudflare 的 Secret。到期要重做第 1、3 步；到期後網站會停更，頁面最上面會出現「預報已經幾天沒更新」。

## 資料檔

`forecast.json` 預報（`early` 是今天早一點抓到的時段，只給人看過了的時段，不算分）、`mm.json` 三模式雨量、`now.json` 實況、`verify.json` 對帳（預測 15 天、實測 8 天、週末 35 天）、`tune.json` 扣分旋鈕。

推估的項目（頁面有標）：
- **路面乾濕**：雨量站過去 1 小時有雨＝濕，過去 3 小時有雨＝可能還濕。
- **1 小時內會不會下**：Open-Meteo 每小時一格，取接下來 60 分鐘涵蓋到的格子裡最大的，0.7 mm 以上＝會下，0.1 mm 以上＝可能下。

特報只看臺北市（舊頁面是全台任何縣市有發布就算）。要改範圍，改 `scripts/lib/warn.mjs` 的 `WHERE`。

每週調整的門檻在 `scripts/lib/tune.mjs` 最上面。

想知道預報準不準：`node scripts/backtest.mjs` 會拿過去 60 天的模式預報對氣象署測站實測（不用授權碼、手動跑）。頁面「回頭對答案」那段是 2026-12-23 跑的結果，重跑後要自己改。

## 隱私

頁面沒有追蹤碼、不連第三方（字型自帶）、不存個資；只在你的瀏覽器記住上次選的路線、自己調的來回時間和「出門回來，分數準嗎」的紀錄。「傳給朋友」只在你按下去時，把那天的分數、天氣和網址交給手機的分享選單。已設 `noindex`，但**知道網址的人都打得開**。

## 沒網路時

`sw.js` 會記住上次有網路時看到的那份，山上沒訊號也打得開，最上面會寫「這是上次看到的內容」。有網路一律先抓新的，等超過 5 秒才先給舊的。只存在瀏覽器裡、只存這個網站自己的檔案。

iPhone 的主畫面圖示和 Safari 各存各的：加到主畫面後，要先在有網路時從圖示打開一次。

要停用：把 `sw.js` 裡的 `OFF` 改成 `true` 推上去。不要直接刪檔，看過的手機會一直留著舊的。

## 本機測試

```
node --test test/transform.test.mjs
node test/parity.mjs 舊頁面.html     # 和舊版分數逐一比對
node test/screen.mjs                 # 找畫面前後矛盾（要 playwright-core，寫法看檔頭）
node test/offline.mjs                # 斷網、弱訊號也要打得開（同上）
python -m http.server 8000           # 開 http://localhost:8000
```

資料來源：中央氣象署開放資料平臺；[Open-Meteo](https://open-meteo.com/)（CC BY 4.0）。字型 Noto Sans TC（SIL OFL 1.1）。
