// 找畫面前後矛盾：用固定的測試資料造各種天氣和時間，把表格每一格點開，比對同一個畫面上的文字有沒有打架。
// 使用者看到矛盾就在這裡補一條規則。要 playwright-core 和一個瀏覽器：
//   PW_DIR=裝 playwright-core 的資料夾 PW_CHANNEL=chrome（或 msedge） node test/screen.mjs
import http from "http"; import fs from "fs"; import path from "path"; import {createRequire} from "module"; import {ROOT} from "../scripts/lib/util.mjs";
const {chromium} = createRequire(path.resolve(process.env.PW_DIR || ".", "x.js"))("playwright-core");
const FIX = fs.readFileSync(path.join(ROOT, "test/fixture-screen.json"), "utf8"), TYPE = {".html": "text/html;charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { const f = path.join(ROOT, path.normalize(new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")));
  if (!f.startsWith(path.resolve(ROOT)) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": TYPE[path.extname(f)] || "application/octet-stream"}); r.end(fs.readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const url = `http://127.0.0.1:${srv.address().port}/`;
const b = await chromium.launch({channel: process.env.PW_CHANNEL || "chrome"}), bad = {}; let n = 0;
const slots=(D,f)=>{for(const p of Object.values(D.DATA.P)){const H=p.h,h0=+H["時間"].split(" ")[1].slice(0,2),base=Math.floor(h0/3)*3,one=(k,g)=>{const L=H[k].split(" ");H[k]=[L[0],...L.slice(1).map((v,i)=>{const t=base+3*i,r=f(Math.floor(t/24),t%24);return g(r)??v})].join(" ")};one("天氣狀況",r=>r.wx&&"天氣圖示，"+r.wx);one("降雨機率",r=>r.pop!=null?r.pop+"%":null)}return D};
const week=(x,pop,wx)=>JSON.parse(JSON.stringify(x).replace(/\b\d+%/g,pop).replace(/天氣圖示，[^\s"]+/g,"天氣圖示，"+wx));
const M={原樣:D=>D,
 下午才乾:D=>slots(D,(k,h)=>h>=6&&h<15?{pop:40,wx:"短暫雨"}:{pop:10,wx:"多雲"}),
 下午才雨:D=>slots(D,(k,h)=>h>=15&&h<18?{pop:50,wx:"短暫雨"}:{pop:10,wx:"晴"}),
 早上雨:D=>slots(D,(k,h)=>h>=6&&h<12?{pop:60,wx:"短暫雨"}:{pop:20,wx:"多雲"}),中間小雨:D=>slots(D,(k,h)=>h>=15&&h<18?{pop:40,wx:"多雲"}:{pop:10,wx:"多雲"}),
 整天晴:D=>slots(D,()=>({pop:0,wx:"晴"})),整天雨:D=>slots(D,()=>({pop:90,wx:"雨"})),
 實測大風:D=>{for(const k in D.NOW.wd)if(k!=="at")D.NOW.wd[k]=[5,8];return D},
 模式大風:D=>{for(const g of Object.values(D.DATA.om.g))if(g.g)g.g=g.g.map(()=>12),g.w&&(g.w=g.w.map(()=>2));return D},
 // 整週都改掉，用來測兩天都不行、只有一條路線能去
 全週雨:D=>{D.DATA=week(D.DATA,"90%","陰短暫雨");for(const g of Object.values(D.DATA.om.g))if(g.g)g.g=g.g.map((v,i)=>new Date(Date.parse(D.DATA.om.start+":00Z")+i*108e5).toISOString().slice(0,10)==="2026-12-26"?22:3),g.p=g.p.map(()=>4);return D},
 只關渡大風:D=>{D.DATA=week(D.DATA,"0%","晴");for(const [k,g] of Object.entries(D.DATA.om.g))if(g.g)g.g=g.g.map(()=>k==="gd"||k==="ts"?22:3),g.p=g.p.map(()=>0),g.w&&(g.w=g.w.map(()=>2));return D},
 整天飄一點雨:D=>{for(const g of Object.values(D.DATA.om.g))g.p=g.p.map(()=>0.2);return D},模式沒雨:D=>{D.DATA=week(D.DATA,"-","陰短暫雨");for(const g of Object.values(D.DATA.om.g))g.p=g.p.map(()=>0);return D},
 白天寫雨晚上沒雨:D=>{D.DATA=JSON.parse(JSON.stringify(D.DATA).replace(/天氣狀況 [^"]+/g,s=>{let i=0;return s.replace(/天氣圖示，\S+/g,()=>"天氣圖示，"+(i++%2?"多雲":"陰短暫雨"))}).replace(/\b\d+%/g,"-"));for(const g of Object.values(D.DATA.om.g))g.p=g.p.map(()=>0);return D},
 特報又路濕:D=>{D.DATA=week(D.DATA,"20%","陰");D.DATA.warn="陸上強風特報";for(const g of Object.values(D.DATA.om.g))if(g.g)g.g=g.g.map(()=>18),g.w&&(g.w=g.w.map(()=>2));D.NOW.wd={at:D.NOW.wd&&D.NOW.wd.at};for(const s of Object.values(D.NOW.st))Object.assign(s,{m10:0,h1:0,h3:9});return D},
 特報:D=>{D.DATA.warn="陸上強風特報";return D},
 會下:D=>{for(const k in D.NOW.radar.next)D.NOW.radar.next[k]="會下";return D},可能下:D=>{for(const k in D.NOW.radar.next)D.NOW.radar.next[k]="可能下";return D},
 正在下:D=>{for(const s of Object.values(D.NOW.st))Object.assign(s,{m10:2,h1:5,h3:9});return D},剛停:D=>{for(const s of Object.values(D.NOW.st))Object.assign(s,{m10:0,h1:3,h3:9});return D}};
const J=[["白天寫雨晚上沒雨","2026-12-23T09:10"],["整天飄一點雨","2026-12-26T08:10"],["整天飄一點雨","2026-12-23T09:10"],["模式沒雨","2026-12-23T09:10"],["特報又路濕","2026-12-23T09:10"]];for(const m of ["全週雨","只關渡大風"])for(const T of ["2026-12-25T09:00","2026-12-26T09:00","2026-12-26T15:20","2026-12-27T09:00"])J.push([m,T]);for(const m of Object.keys(M))for(const T of ["2026-12-23T09:10","2026-12-23T14:35"])J.push([m,T]);for(const T of ["2026-12-23T07:00","2026-12-23T12:30","2026-12-23T15:05","2026-12-23T15:50","2026-12-24T18:00","2026-12-25T09:00","2026-12-26T09:00","2026-12-26T14:30","2026-12-26T15:50","2026-12-27T10:00","2026-12-27T15:20"])J.push(["原樣",T]);
J.push(["早上雨","2026-12-23T11:30"],["可能下","2026-12-23T11:30"],["原樣","2026-12-25T11:30"]);
const add=(k,w)=>(bad[k]=bad[k]||[]).push(w);
const run=async(m,T)=>{const p=await b.newPage({viewport:{width:320,height:844},timezoneId:"Asia/Taipei"});p.on("pageerror",e=>add("程式錯 "+e.message,m+T));const D=M[m](JSON.parse(FIX));const h=+T.slice(11,13);if(D.NOW&&T.startsWith("2026-12-23"))D.NOW.obs=T.slice(0,14)+"00:00+08:00",D.NOW.radar.at=T.slice(11);
 for(const [f,k] of [["forecast","DATA"],["now","NOW"],["mm","MM"],["tune","TUNE"],["verify","VERIFY"]])await p.route(`**/data/${f}.json`,r=>r.fulfill({json:D[k]}));await p.clock.setFixedTime(new Date(T+":00+08:00"));await p.goto(url,{waitUntil:"networkidle"});
 const R=await p.evaluate(()=>{const out=[],q=s=>document.querySelector(s),cs=[...document.querySelectorAll("#tbl .c")].map(c=>[c.dataset.m,c.dataset.p,c.dataset.d]);
  for(const [m,i,d] of cs){const c=q(`#tbl .c[data-m="${m}"][data-p="${i}"][data-d="${d}"]`);c.click();const row={};document.querySelectorAll(".hr tr").forEach(r=>row[r.children[0].innerText]=[...r.children].slice(1).map(x=>x.innerText.trim()));const ad={};document.querySelectorAll(".ad li").forEach(l=>ad[l.children[0].innerText]=l.children[1].innerText);
   out.push({id:m+" "+i+" "+d,cls:q(`#tbl .c[data-m="${m}"][data-p="${i}"][data-d="${d}"]`).className,sc:q("#dt .sc").innerText.replace(/\s+/g," "),v:q("#dt .v").innerText,s:[...document.querySelectorAll("#dt .s")].map(x=>x.innerText).join(" "),row,ad,tags:q(".tags")?.innerText||"",lg:q(".lg")?.innerText||"",dryIco:[...document.querySelectorAll(".hr td")].some(x=>x.innerText.trim()==="沒雨"&&x.querySelector(".rn")),why:q(".why").textContent,sub:q("#dt .how .sub").textContent.split("。")[0],whyL:[...document.querySelectorAll(".why li:not(.tot)")].filter(l=>l.children[1]).map(l=>[l.children[0].innerText||l.children[0].textContent,+l.children[1].textContent.replace(/\D/g,"")]),clip:[...document.querySelectorAll(".hr td,.hr th")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.innerText)})}
  return {out,head:q("#head").innerText.replace(/\s+/g," ")}});
 const hm=x=>{const y=x&&x.match(/最晚(?:出發時間)? (\d+):(\d+)/);return y?+y[1]+y[2]/60:null},now=h+ +T.slice(14)/60;
 if(/預報不好|undefined|NaN|null/.test(R.head))add("結論沒說清楚",m+T+R.head);
 // 同一天騎車兩條路線差一級以上（可以去／勉強／不建議），結論沒寫是哪條，等於說兩條都一樣
 const bh=(R.head.match(/騎車\s*(.*?)\s*爬山/)||[])[1]||"",lvG=c=>Math.max(1,+c.match(/\bl(\d)/)[1]),mix={};for(const o of R.out)if(o.id.startsWith("bike")){const d=o.id.split(" ")[2];(mix[d]=mix[d]||new Set).add(Math.min(3,lvG(o.cls)))}
 for(const [d,s] of Object.entries(mix)){const k="日一二三四五六"[new Date(d+"T00:00:00Z").getUTCDay()];if(s.size<2||!s.has(1)&&!s.has(2)||!/[六日]/.test(k)||!R.head.includes(+d.slice(5,7)+"/"+ +d.slice(8)))continue;const part=bh.split(/[；、，：]/).find(x=>x.includes("週"+k))||bh;if(!/關渡|內湖/.test(part)&&!/不建議|別去|來不及/.test(part))add("只有一條能去卻沒說哪條",m+" "+T+" "+bh);if(s.has(1)&&/最好/.test(bh)&&!/只有/.test(bh))add("只有一條能去卻說最好",m+" "+T+" "+bh)}
 for(const L of R.head.split(/騎車|爬山/).slice(1)){const c=L.split(/[\s；，、]/).filter(x=>/雨|風|濕|霧|冷/.test(x));if(new Set(c).size<c.length&&/^\s*兩天都(別去|不建議)/.test(L))add("主因重複",m+" "+T+L);if(c.filter(x=>/^(會|可能).*下雨$|^可能有.*雨$/.test(x)).length>1)add("結論會下又可能下",m+" "+T+L);if(c.includes("強風")&&c.some(x=>/^風/.test(x)))add("主因兩個都是風",m+" "+T+L)}
 for(const o of R.out){n++;const w=`${m} ${T.slice(5)} ${o.id}：${o.sc}｜${o.v}｜${JSON.stringify(o.ad)}｜${JSON.stringify(o.row["天氣"]||"")}`,last=hm(o.ad["出發"]),bt=o.v.match(/(\d+)–(\d+) 時最穩/),wx=(o.row["天氣"]||[]).map(x=>x==="沒雨"?"無":x),g=(o.row["陣風"]||[]).map(x=>+x.replace("級","")),vw=o.ad["展望"]||"";
  if(bt&&last!=null&&+bt[1]>last)add("最穩比最晚出發還晚",w);if(/來不及/.test(o.v+o.sc)&&(/最穩/.test(o.v)||/很適合|可以去/.test(o.sc)||!/l4/.test(o.cls)))add("來不及卻推薦",w);
  if(/^有雨/.test(vw)&&!wx.some(x=>/雨/.test(x)))add("展望有雨、表上沒雨",w);if(o.dryIco)add("沒雨卻畫下雨",w);const c0=(o.row["降雨"]||[])[0]||"",go=o.v.match(/現在到 (\d+) 時最穩(?:，降雨 (\d+)%)?/);if(go&&(/下/.test(c0)||(parseInt(c0)>(go[2]?+go[2]:30))))add("叫人現在去、眼前卻有雨",w+c0);if(/會下雨/.test(o.v)&&!wx.some(x=>/有雨|雷雨/.test(x))&&!/1 小時/.test(o.v))add("說會下、表上只是可能",w);if(/天氣晴/.test(vw)&&!wx.some(x=>/晴/.test(x)))add("展望晴、表上沒晴",w);if(/陰天/.test(vw)&&!wx.some(x=>/陰/.test(x)))add("展望陰、表上沒陰",w);
  if(/風不大/.test(o.ad["風向"]||"")&&(/風大/.test(o.tags)||Math.max(...g)>=6))add("風不大又風大",w+o.tags+g);if(/風很大|強風/.test(o.v)&&Math.max(0,...g)<6&&!/特報|實測/.test(o.lg))add("說風大、表上風小",w+g);
  if(/沒有扣分/.test(o.why)&&!/最高只給/.test(o.why)&&!/100/.test(o.sc))add("沒扣分卻不是 100",w);if(/–/.test(wx.join()))add("天氣空白",w);if(/undefined|NaN|null/.test(JSON.stringify(o)))add("壞字",w);if(/\bl[34]\b/.test(o.cls)&&o.tags)add("叫人別去又教帶什麼",w+o.tags);const pen=[...o.whyL].map(([a,p])=>[/風/.test(a)&&!/風寒/.test(a),p]),wd=pen.filter(x=>x[0]).reduce((a,x)=>a+x[1],0);if(/\bl[34]\b/.test(o.cls)&&!/來不及/.test(o.sc)&&wd>=30&&pen.every(x=>x[0]||x[1]<wd)&&!/風/.test(o.v))add("風扣最多卻沒講風",w+wd);if(/^有雨/.test(vw)&&/可能有短暫雨/.test(o.v+o.s)&&!wx.some(x=>/有雨|小雨|雷雨/.test(x)))add("只飄一點雨、展望說看不到",w);if(/雨多半下在晚上/.test(o.lg)&&!/晚上[^。]*雨/.test(o.sub))add("說晚上下雨、晚上預報沒雨",w+o.sub);if(!o.row["降雨"]&&wx.length&&/可能有.*雨|可能下雨|會下雨/.test(o.v+o.s)&&!wx.some(x=>/雨/.test(x))&&!/幾乎沒雨/.test(o.lg))add("說可能有雨、表上全沒雨",w+o.s);if(/來不及/.test(o.sc)&&o.ad["風向"])add("來不及還教怎麼騎",w);if(o.clip.length)add("裁字",w+o.clip);
  if(/停了/.test(o.s)&&(o.row["降雨"]||[]).some(x=>/%/.test(x)))add("說停用還列舊降雨",w);if(/會下雨/.test(o.lg)&&(o.row["降雨"]||[]).some(x=>x==="可能下"))add("會下又可能下",w);}
 await p.close()};
const q=J.slice();await Promise.all([1,2,3,4,5,6].map(async()=>{while(q.length)await run(...q.shift())}));await b.close();srv.close();
console.log("情境",J.length,"格",n);for(const [k,L] of Object.entries(bad))console.log("矛盾",k,L.length,"\n  "+L.slice(0,3).join("\n  "));console.log("矛盾種類",Object.keys(bad).length);// 一格都沒點到也算沒過
process.exit(Object.keys(bad).length||n<1000?1:0);
