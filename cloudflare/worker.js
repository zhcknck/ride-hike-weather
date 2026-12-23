// GitHub 自己的定時不可靠（會遲到、會漏跑，2026-12-23 實測），先用 relay.yml 接力；接力也不行時才用這支，由 Cloudflare 免費定時去按「Run workflow」。
// 這支只會叫 GitHub 開工，不碰氣象資料，也沒有對外網頁。
// 需要一個 Secret：GH_TOKEN（fine-grained 權杖，只開這個 repo 的 Actions 讀寫）。權杖不能寫進這個檔。
const REPO = "zhcknck/ride-hike-weather";
// Triggers 頁要加這三個 cron（UTC，台北時間＝UTC＋8）；這裡只用「第幾分」認是哪一個，所以三個的分鐘不能一樣
const JOBS = {
  47: "forecast.yml", // 47 22 * * *        每天 06:47 抓預報
  41: "now.yml",      // 41 0-13,23 * * *   每小時 07:41–21:41 抓實況（預報漏抓會順便補）
  37: "tune.yml"      // 37 12 * * SUN      每週日 20:37 每週調整（Cloudflare 的數字星期和 GitHub 不同，用 SUN）
};
export default {
  async scheduled(event, env) {
    const file = JOBS[event.cron.split(" ")[0]];
    if (!file) throw new Error(`沒對應到工作：${event.cron}`);
    if (!env.GH_TOKEN) throw new Error("還沒設定 GH_TOKEN");
    for (let i = 0; ; i++) {
      const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${file}/dispatches`, {
        method: "POST",
        headers: {Authorization: `Bearer ${env.GH_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "scheduler", "X-GitHub-Api-Version": "2022-11-28"},
        body: JSON.stringify({ref: "main"})
      });
      if (r.ok) { console.log(`${file} 已觸發`); return; }
      // GitHub 自己出錯才重試；權杖過期或權限不對，重試也沒用
      if (r.status < 500 || i >= 2) throw new Error(`${file} 觸發失敗：HTTP ${r.status}${r.status === 401 ? "（權杖錯誤或過期）" : r.status === 403 || r.status === 404 ? "（權杖沒開這個 repo 的 Actions 讀寫）" : ""}`);
      await new Promise(ok => setTimeout(ok, 2000 * (i + 1)));
    }
  }
};
