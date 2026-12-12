/** Private review renders from actual GLB evaluation in Three.js/Chromium.
 * Env CHROMIUM_PATH optional, PLAYWRIGHT_PATH for local dependency override.
 * Use --clips-only to check all animations without producing PNG files.
 */
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync,statSync,createReadStream} from 'node:fs';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.json':'application/json','.glb':'model/gltf-binary','.png':'image/png'};
const server=createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 const p=resolve(ROOT,'.'+name);
 if(!p.startsWith(ROOT+'/')||!existsSync(p)||!statSync(p).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',mime[extname(p)]||'application/octet-stream');
 createReadStream(p).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
let browser;
try{
 const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1600,height:1200}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/qa/viewer/index.html?manual');
 await page.waitForFunction(()=>window.qaReady||window.qaError,undefined,{timeout:120000});
 const err=await page.evaluate(()=>window.qaError);if(err)throw Error(err);
 const filename=process.argv.includes('--body-only')?'accordion_light':'accordion_hands_light';
 const clips=await page.evaluate(n=>window.qa.loadModel(n),filename);
 const review=await page.evaluate(()=>window.qa.playClips());
 mkdirSync(resolve(ROOT,'review'),{recursive:true});
 if(filename==='accordion_light'){
  writeFileSync(resolve(ROOT,'review/qa-body.png'),Buffer.from(await page.evaluate(()=>window.qa.screenshotBody()),'base64'));
 }else if(!process.argv.includes('--clips-only')){
  const cat=JSON.parse(readFileSync(resolve(ROOT,'data/accordion_exercises.json'),'utf8'));
  const pack=resolve(ROOT,'asset-pack/png/renders');
  for(const dir of ['steps','player'])mkdirSync(resolve(pack,dir),{recursive:true});
  let count=0;
  for(const ex of cat.exercises){
   if(process.argv.includes('--left-only')&&ex.hand!=='left')continue;
   if(process.argv.includes('--right-only')&&ex.hand!=='right')continue;
   for(const goal of ex.steps){
    if(process.argv.includes('--players-only')||(process.argv.includes('--resume')&&existsSync(resolve(pack,'steps',goal.png))))continue;
    const png=await page.evaluate(({goal,ex})=>window.qa.capture(goal,ex,'step'),{goal,ex});
    writeFileSync(resolve(pack,'steps',goal.png),Buffer.from(png,'base64'));count++;
   }
   if(!process.argv.includes('--steps-only')){
   const png=await page.evaluate(ex=>window.qa.capture(ex.steps[0],ex,'player'),ex);
   writeFileSync(resolve(pack,'player',ex.clip.slice(3)+'_player.png'),Buffer.from(png,'base64'));count++;}
   console.log('capture:',ex.clip,count);
  }
 }
 writeFileSync(resolve(ROOT,'review/qa-browser-clips.json'),JSON.stringify({model:filename,modelSha256:createHash('sha256').update(readFileSync(resolve(ROOT,'public/assets/accordion-3d-r1/glb',filename+'.glb'))).digest('hex'),clips:review,consoleErrors:errors},null,2));
 console.log('QA clips:',clips.length,'errors:',errors.length);
 if(errors.length||review.some(x=>x.status==='error'))process.exitCode=1;
}finally{await browser?.close();server.close()}
