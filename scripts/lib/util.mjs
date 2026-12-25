import fs from "fs";
import path from "path";
import {fileURLToPath} from "url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = n => path.join(ROOT, "data", `${n}.json`);
export const readData = n => { try { return JSON.parse(fs.readFileSync(file(n), "utf8")); } catch { return null; } };
// 先寫暫存檔再改名：中途被砍也不會留下半個 JSON
export function writeData(n, obj){
  const s = JSON.stringify(obj, null, 1) + "\n"; JSON.parse(s);
  fs.writeFileSync(file(n) + ".tmp", s); fs.renameSync(file(n) + ".tmp", file(n));
}
export const pad = n => String(n).padStart(2, "0");
// 台北時間的各部分（Actions 的機器是 UTC）
export function taipei(ms){
  const d = new Date(ms + 8 * 3600e3);
  return {iso: d.toISOString().slice(0, 10), y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay(), hm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`};
}
// 氣象署的時間有時帶 +08:00 有時不帶，不帶的一律是台北時間
export function parseTime(s){
  const t = String(s || "").trim().replace(" ", "T");
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(t) ? t : (t.length === 16 ? t + ":00" : t) + "+08:00");
}
export const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// 錯誤訊息只印網址的資料集代碼，不印 query：授權碼在 query 裡，repo 公開時 log 任何人都看得到
const label = u => new URL(u).pathname.split("/").pop();
// Open-Meteo 免費版照每分鐘算次數，GitHub 的機器共用網址，別人用太兇我們也會吃 429：等超過一分鐘再試才有用。氣象署不是這樣算，照舊，免得整支超過 10 分鐘被砍
export async function getJson(url, {tries = 3, timeout = 30000, pause = ms => new Promise(r => setTimeout(r, ms))} = {}){
  let last;
  for (let i = 0; i < tries; i++){
    if (i) await pause(last === "HTTP 429" && /open-meteo\.com$/.test(new URL(url).hostname) ? 35000 : 3000 * i);
    try {
      const r = await fetch(url, {signal: AbortSignal.timeout(timeout)});
      if (!r.ok) { last = `HTTP ${r.status}`; if ([401, 403, 404].includes(r.status)) break; continue; }
      return JSON.parse(await r.text());
    } catch (e) { last = e && e.name === "TimeoutError" ? "逾時" : e instanceof SyntaxError ? "回應不是 JSON" : "連線失敗"; }
  }
  throw new Error(`${label(url)}：${last}`);
}
export async function cwa(id, params = {}){
  const key = process.env.CWA_KEY; if (!key) throw new Error("沒有設定 CWA_KEY");
  const q = new URLSearchParams({Authorization: key, format: "JSON", ...params});
  const j = await getJson(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/${id}?${q}`);
  if (String(j.success) !== "true" || !j.records) throw new Error(`${id}：回應沒有 records`);
  return j.records;
}
// 育樂預報（國家公園）不在 datastore API 裡，只有檔案下載；外層是 cwaopendata，單筆時陣列會變成物件
export async function cwaFile(id){
  const key = process.env.CWA_KEY; if (!key) throw new Error("沒有設定 CWA_KEY");
  const j = await getJson(`https://opendata.cwa.gov.tw/fileapi/v1/opendataapi/${id}?${new URLSearchParams({Authorization: key, downloadType: "WEB", format: "JSON"})}`);
  const arr = v => v == null ? [] : Array.isArray(v) ? v : [v], root = j.cwaopendata || j, ds = root.Dataset || root.dataset || root;
  const Location = arr(ds.Locations || ds.locations).flatMap(x => arr(x.Location || x.location));
  if (!Location.length) throw new Error(`${id}：回應沒有 Location`);
  return {Locations: [{Location: Location.map(l => ({...l, WeatherElement: arr(l.WeatherElement).map(e => ({...e, Time: arr(e.Time).map(t => ({...t, ElementValue: arr(t.ElementValue)}))}))}))}]};
}
// 給 workflow 用：部分失敗時照樣 commit 成功的部分，最後一步再讓整個工作變紅
export function report(problems){
  for (const p of problems) console.log(`::warning::${p}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `problems=${problems.length}\n`);
}
