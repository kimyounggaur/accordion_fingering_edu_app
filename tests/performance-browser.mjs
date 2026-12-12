import { chromium } from "playwright";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[];page.on("pageerror",err=>errors.push(String(err)));
try{
 await page.goto(pathToFileURL(path.resolve("dist/index.html")).href);
 const metrics=await page.evaluate(async()=>{
   const button=document.querySelector("#digits button"),active=[],idle=[];
   let prev=performance.now(),start=prev,lastInput=-2000;
   const waitMs=+(new URLSearchParams(location.search).get("duration")||60000);
   const key=()=>{button.click();lastInput=performance.now()};
   key();
   await new Promise(resolve=>{
     function tick(t){
       const elapsed=t-start,dt=t-prev;
       if(dt>=0){if(t-lastInput<980)active.push(dt);else idle.push(dt)}
       prev=t;
       if(t-lastInput>=1600)key();
       if(elapsed>=waitMs)resolve();else requestAnimationFrame(tick)
     }
     requestAnimationFrame(tick)
   });
   function stats(values){values.sort((a,b)=>a-b);return {samples:values.length,p50:values[Math.floor(values.length*.5)],p95:values[Math.min(values.length-1,Math.floor(values.length*.95))],max:values.at(-1)}}
   return {active:stats(active),idle:stats(idle),durationMs:waitMs,userAgent:navigator.userAgent,width:innerWidth,height:innerHeight,dpr:devicePixelRatio}
 });
 fs.mkdirSync("review/browser",{recursive:true});
 fs.writeFileSync("review/browser/performance.json",JSON.stringify({metrics,errors,environment:"Headless Chromium; simulated viewport, not hardware mobile"},null,2));
 console.log(JSON.stringify(metrics,null,2));if(errors.length)process.exitCode=1;
}finally{await browser.close()}
