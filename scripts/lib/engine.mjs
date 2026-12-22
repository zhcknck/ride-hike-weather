// 在 node 裡跑頁面自己的 app.js（算法和頁面完全相同），取代舊頁面 PREDICT-BEGIN～PREDICT-END 那支。
import fs from "fs";
import path from "path";
import vm from "vm";
import {ROOT, readData} from "./util.mjs";

export function boot(data, at){
  // 假的 DOM：程式只會設定屬性、綁事件，回傳一個什麼都接受的物件
  const el = () => new Proxy(function () {}, {get: (t, p) => p === "querySelectorAll" ? () => [] : p === "classList" ? {add() {}, remove() {}, toggle() {}} : p === Symbol.toPrimitive ? () => "" : el(), set: () => true, apply: () => el()});
  const document = {getElementById: () => el(), querySelectorAll: () => [], querySelector: () => el(), createElement: () => el(), addEventListener() {}, body: el(), documentElement: el()};
  const ctx = {document, window: {__T: at, addEventListener() {}}, localStorage: {getItem: () => null, setItem() {}}, console, Date, Math, JSON, Intl, setTimeout, clearTimeout};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "app.js"), "utf8"), ctx);
  return ctx.bootWeather(structuredClone(data));
}
export const loadAll = () => ({DATA: readData("forecast"), MM: readData("mm"), NOW: readData("now"), TUNE: readData("tune"), VERIFY: readData("verify") || {p: {}, o: {}, w: {}}});

// [分數, 降雨機率, 模式陣風級, 雨的扣分合計]；p＝今天，w＝接下來 1–6 天內的週六、週日
export function predict(X){
  const row = r => [r.s, r.d.pop ?? null, r.d.gust != null ? X.bft(r.d.gust) : null, r.L.filter(l => l[3]).reduce((a, l) => a + l[1], 0)];
  const day = D => { const o = {}; for (const mode of ["bike", "hike"]) for (const P of X.PLACES[mode].filter(p => !p.other)) { const r = X.score(P, D, mode); if (r) o[P.id] = row(r); } return o; };
  const iso = X.tp(X.nowMs()).iso, w = {};
  for (let i = 1; i <= 6; i++) { const D = X.addDay(iso, i), wd = X.dobj(D).getUTCDay(); if (wd !== 6 && wd !== 0) continue; const o = day(D); if (Object.keys(o).length) w[`${iso}>${D}`] = o; }
  return {iso, p: day(iso), w};
}
