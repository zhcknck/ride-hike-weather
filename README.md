# 騎車爬山天氣工具

台北騎車（外雙溪→關渡、外雙溪→內湖）和 12 座山的七天天氣評分。純靜態網站，GitHub Pages 部署；資料由 GitHub Actions 抓好存成 `data/*.json`，頁面只讀這些檔。

## 第一次設定

1. **申請氣象署授權碼**（免費）：<https://opendata.cwa.gov.tw/> 註冊登入 →「取得授權碼」。
2. **設定 CWA_KEY**：repo 的 Settings → Secrets and variables → Actions → New repository secret，名稱填 `CWA_KEY`，值貼授權碼。
   或在終端機執行 `gh secret set CWA_KEY`，它會問你要貼什麼（不要把授權碼直接打在指令裡，會留在指令紀錄）。
3. **開 Pages**：Settings → Pages → Source 選 **GitHub Actions**。
4. 手動跑一次「抓預報」和「抓實況」。

授權碼只放在 Secrets，不要寫進任何檔案。程式的錯誤訊息只印資料集代碼，不印網址。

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
| 抓預報 `forecast.yml` | 每天 06:47 | 氣象署鄉鎮與國家公園預報、特報、Open-Meteo、三模式雨量；記下今天和週末的預測 |
| 抓實況 `now.yml` | 每小時 07:23–21:23 | 雨量 20 站、風 10 站、能見度 3 站、下一格雨量；08–18 時記進對帳 |
| 每週調整 `tune.yml` | 每週日 20:37 | 比對最近 4 個週末，偏差明確才調扣分；調過一次要等 4 週 |
| 部署網站 `pages.yml` | 推到 main 或上面三個跑完 | 上線 |

GitHub 的排程常會晚幾分鐘到幾十分鐘，偶爾整次漏跑；「抓實況」每次都會檢查，預報不是今天的就順便補抓。某個來源失敗時保留舊資料、其他照常更新，該次 workflow 會變紅並寄信給你。

## 資料檔

`forecast.json` 預報、`mm.json` 三模式雨量、`now.json` 實況、`verify.json` 對帳（預測 15 天、實測 8 天、週末 35 天）、`tune.json` 扣分旋鈕。

推估的項目（頁面有標）：
- **路面乾濕**：雨量站過去 1 小時有雨＝濕，過去 3 小時有雨＝可能還濕。
- **1 小時內會不會下**：Open-Meteo 每小時一格，取接下來 60 分鐘涵蓋到的格子裡最大的，0.7 mm 以上＝會下，0.1 mm 以上＝可能下。

強風特報沿用舊頁面的看法：全台任何縣市有發布就算（舊頁面抄的是氣象署網頁頂端那排，不分縣市）。只想看臺北，改 `scripts/lib/warn.mjs` 的 `WHERE`。

每週調整的門檻在 `scripts/lib/tune.mjs` 最上面。

## 隱私

頁面沒有追蹤碼、不連第三方（字型自帶）、不存個資；只在你的瀏覽器記住上次選的路線。已設 `noindex`，但**知道網址的人都打得開**。

## 本機測試

```
node --test test/transform.test.mjs
node test/parity.mjs 舊頁面.html     # 和舊版分數逐一比對
python -m http.server 8000           # 開 http://localhost:8000
```

資料來源：中央氣象署開放資料平臺；[Open-Meteo](https://open-meteo.com/)（CC BY 4.0）。字型 Noto Sans TC（SIL OFL 1.1）。
