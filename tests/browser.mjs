import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate";
const pw = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
  : await import("playwright");
const executablePath = process.env.CHROMIUM_PATH || undefined;
const browser = await pw.chromium.launch({headless:true, executablePath,
  args:["--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const server=http.createServer((req,res)=>{
  const target=path.resolve("dist", "."+new URL(req.url,"http://localhost").pathname.replace(/\/$/,"/index.html"));
  if(!target.startsWith(path.resolve("dist")+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return}
  const ext=path.extname(target);res.setHeader("Content-Type",{".html":"text/html; charset=utf-8",".json":"application/json",".mjs":"application/javascript",".glb":"model/gltf-binary",".zip":"application/zip"}[ext]||"application/octet-stream");
  fs.createReadStream(target).pipe(res);
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port+"/";
const results=[];
const check=(name, fn)=>Promise.resolve().then(fn).then(()=>{results.push({name,status:"pass"});console.log("PASS",name)},e=>{results.push({name,status:"fail",message:String(e)});console.error("FAIL",name,String(e))});
const reportDir=process.env.BROWSER_REPORT_DIR||"review/browser";
fs.mkdirSync(reportDir,{recursive:true});
const desktop=await browser.newPage({viewport:{width:1366,height:768}});
const errors=[], requests=[];
desktop.on("pageerror",e=>errors.push(String(e)));
desktop.on("request",r=>requests.push(r.url()));
const text=(s)=>desktop.locator(s).textContent();
const select=async(id,value)=>desktop.locator("#"+id).selectOption(value);
const click=async(id)=>desktop.locator("#"+id).click();
async function lesson(id,mode){
 await select("lesson",id);
 if(mode) await select("mode",mode);
 await desktop.waitForTimeout(60);
}
try{
 await desktop.goto(base,{waitUntil:"load"});
 await desktop.waitForFunction(()=>document.querySelectorAll("#digits button").length===7);
 await check("initial 21 lessons, no model request",async()=>{
   assert.equal(await desktop.locator("#lesson option").count(),21);
   assert(!requests.some(x=>x.endsWith(".glb")));
 });
 await select("rendererMode","svg");
 await check("36 note routing and keyboard modifiers",async()=>{
   await lesson("free","match");
   for(const oct of [3,4,5]) for(const sharp of [false,true]) for(let n=1;n<=7;n++){
     if(sharp && [3,7].includes(n))continue;
     const flags={ctrlKey:oct===3,shiftKey:oct===5,altKey:sharp};
     await desktop.evaluate(({flags,n})=>{
       document.body.dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,code:"Digit"+n,...flags}));
       document.body.dispatchEvent(new KeyboardEvent("keyup",{bubbles:true,code:"Digit"+n,...flags}));
     },{flags,n});
     const pc=[0,2,4,5,7,9,11][n-1]+Number(sharp);
     const expected=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][pc]+oct;
     assert((await text("#pitch")).includes(expected), "Expected "+expected+" got "+await text("#pitch"));
   }
 });
 await check("scale spelling and distinct fingers",async()=>{
   await lesson("S-F","melody");
   for(let i=0;i<3;i++)await click("next");
   assert.match(await text("#pitch"),/B♭4|Bb4|A♯4/);
   assert.match(await text("#right"),/4/);
   await click("still");
   await desktop.screenshot({path:path.join(reportDir,"F-major-fourth.png"),fullPage:true});
 });
 await check("left-only counter-bass lesson",async()=>{
   await lesson("L-SC-UP");
   assert.equal(await desktop.locator("#mode").inputValue(),"left");
   assert.match(await text("#right"),/쉼/);
   assert(await desktop.locator("#leftInput").isVisible());
   for(let i=0;i<2;i++)await click("next");
   assert.match(await text("#bass"),/카운터|CB/);
   await click("still");
   await desktop.screenshot({path:path.join(reportDir,"left-counterbass.png"),fullPage:true});
 });
 await check("layout widths and pad size",async()=>{
   for(const [width,height] of [[320,568],[360,800],[390,844],[768,1024],[844,390],[1366,768]]){
     await desktop.setViewportSize({width,height});
     await lesson("free","match");
     const metrics=await desktop.evaluate(()=>({width:document.documentElement.scrollWidth,min:Math.min(...Array.from(document.querySelectorAll("#digits button"), b=>b.getBoundingClientRect().width))}));
     assert(metrics.width<=width+1,JSON.stringify(metrics));
     assert(metrics.min>=43.5,JSON.stringify(metrics));
     await desktop.screenshot({path:path.join(reportDir,width+"x"+height+".png"),fullPage:true});
   }
 });
 await check("offline unpacked HTML in disconnected browser",async()=>{
   const zip=unzipSync(fs.readFileSync("dist/accordion-kit.zip"));
   const tmp=fs.mkdtempSync("/tmp/accordion-offline-");fs.writeFileSync(path.join(tmp,"index.html"),zip["index.html"]);
   const ctx=await browser.newContext({offline:true,viewport:{width:390,height:844}});
   const page=await ctx.newPage();const ext=[],err=[];
   page.on("request",r=>{if(/^https?:/.test(r.url()))ext.push(r.url())});
   page.on("pageerror",e=>err.push(String(e)));
   await page.goto(pathToFileURL(path.join(tmp,"index.html")).href);
   await page.locator("#digits button").nth(0).click();
   assert.match(await page.locator("#pitch").textContent(),/C4/);
   await page.locator("#lesson").selectOption("L-SC-UP");
   assert(await page.locator("#leftInput").isVisible());
   assert.deepEqual(ext,[]);assert.deepEqual(err,[]);
   await ctx.close();fs.rmSync(tmp,{recursive:true,force:true});
 });
 await check("zero unhandled page errors",async()=>assert.deepEqual(errors,[]));
}finally{
 fs.writeFileSync(path.join(reportDir,"results.json"),JSON.stringify({results,errors},null,2));
 await browser.close();server.close();
}
if(results.some(x=>x.status==="fail"))process.exitCode=1;
