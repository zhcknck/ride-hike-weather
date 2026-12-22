// 每週日晚上：最近 4 個週末、提前 2–4 天的預報對上實測，偏差明確才調一小格。
import {readData, writeData, report, taipei} from "./lib/util.mjs";
import {boot, loadAll} from "./lib/engine.mjs";
import {adjust} from "./lib/tune.mjs";
const S = boot(loadAll()).weeklyStats(4), {T, changes} = adjust(readData("tune"), S, taipei(Date.now()).iso);
writeData("tune", T);
console.log(JSON.stringify(S)); console.log(changes.length ? `調整：${changes.join("、")}` : `不用調（週末資料 ${S.weekends.length} 天）`);
report([]);
