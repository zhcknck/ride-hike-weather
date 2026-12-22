// 新舊分數比對：node test/parity.mjs 舊頁面.html
// 舊頁面用它自己的 predict-mjs 小程式跑（--blocks 換成新站的 data/*.json），新站用 engine.mjs，兩邊要一字不差。
import fs from "fs"; import os from "os"; import path from "path"; import {execFileSync} from "child_process";
import {boot, loadAll, predict} from "../scripts/lib/engine.mjs";
import {taipei} from "../scripts/lib/util.mjs";
const src = path.resolve(process.argv[2]), html = fs.readFileSync(src, "utf8"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "parity-"));
fs.writeFileSync(path.join(tmp, "predict.mjs"), html.match(/<script type="text\/plain" id="predict-mjs">\n([\s\S]*?)<\/script>/)[1]);
const D = loadAll(), blocks = path.join(tmp, "blocks.txt");
fs.writeFileSync(blocks, Object.entries(D).map(([k, v]) => `/*${k}-START*/\nconst ${k} = ${JSON.stringify(v)};\n/*${k}-END*/`).join("\n"));
const run = (...a) => execFileSync(process.execPath, [path.join(tmp, "predict.mjs"), src, ...a], {encoding: "utf8"}).trim();
let n = 0, bad = 0; const same = (name, a, b) => { n++; if (a !== b) { bad++; console.log("不同", name, "\n 舊", a, "\n 新", b); } };
const start = Date.parse(D.DATA.om.start + ":00+08:00");
for (let d = 0; d < 6; d++) for (const h of [0.5, 6.8, 9.4, 13, 17.5, 21.4]) {
  const at = start + (d * 24 + h) * 3600e3, X = boot(D, at), r = predict(X), t = taipei(at);
  const now = [`VERIFY.p["${r.iso}"] = ${JSON.stringify(r.p)};`, ...Object.entries(r.w).map(([k, v]) => `VERIFY.w["${k}"] = ${JSON.stringify(v)};`)].join("\n");
  same(`${t.iso} ${t.hm}`, run("--blocks", blocks, "--at", new Date(at).toISOString()), now);
}
same("weekly", run("--blocks", blocks, "weekly", "4"), JSON.stringify(boot(D).weeklyStats(4)));
console.log(`比對 ${n} 組，不同 ${bad} 組`); process.exit(bad ? 1 : 0);
