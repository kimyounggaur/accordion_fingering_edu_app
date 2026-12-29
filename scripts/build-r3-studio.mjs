import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(appRoot, 'src/r3-studio');
const vendor = path.join(appRoot, 'vendor/three');
// One file shows both the skin and the plain grey hands.
const expected = [{id:'skin', name:'accordion_hands_realistic_right.glb'}];

export async function buildR3Studio({outDir='dist', assetDir='assets/r3', includeOffline=true} = {}) {
  const target = path.resolve(appRoot, outDir, 'r3');
  fs.mkdirSync(target, {recursive:true});
  const {exercises} = JSON.parse(fs.readFileSync(path.join(source, 'exercises.json'), 'utf8'));
  if(exercises.length!==13 || exercises.reduce((sum,ex)=>sum+ex.steps.length,0)!==68) {
    throw new Error('R3 verified exercise catalogue has changed.');
  }
  const {sha256:digests} = JSON.parse(fs.readFileSync(path.resolve(appRoot, assetDir, 'r4-manifest.json'), 'utf8'));
  const singles = JSON.parse(fs.readFileSync(path.join(source, '..', 'r4-clips.json'), 'utf8'));
  if (new Set(singles.map(s=>s.clip)).size!==singles.length ||
      !['left','right'].every(hand=>singles.some(s=>s.hand===hand))) {
    throw new Error('Invalid R4 single-press catalogue.');
  }
  const models = expected.map(asset => {
    const bytes = fs.readFileSync(path.resolve(appRoot, assetDir, asset.name));
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    if (digests[asset.name]!==sha256) throw new Error('R4 asset SHA256 mismatch: '+asset.name);
    const json = JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    const clips = new Set(json.animations.map(clip=>clip.name));
    if (!clips.has('Bellows_Open') || !exercises.every(ex=>clips.has(ex.clip))) throw new Error('R3 verified clips missing.');
    if (!singles.every(s=>clips.has(s.clip)) || json.asset.extras?.revision!=='accordion-3d-r4') {
      throw new Error('R4 press motions missing in '+asset.name);
    }
    return { ...asset, sha256, url:'../assets/r3/'+asset.name+'?v='+sha256.slice(0,16), bytes};
  });
  const { outputFiles } = await build({
    entryPoints:[path.join(source,'studio.js')],
    bundle:true, write:false, minify:true, format:'iife', platform:'browser',
    target:'es2022', legalComments:'none',
    alias: { 'three/addons':path.join(vendor,'examples/jsm'), 'three':path.join(vendor,'three.module.js') }
  });
  const code=outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
  const template=fs.readFileSync(path.join(source,'index.html'),'utf8')
    .replace('<!--LICENSE-->',()=>'<!--\n'+fs.readFileSync(path.join(vendor,'LICENSE'),'utf8')+'\n-->')
    .replaceAll('@@R@@','R4');
  const render=models=>template.replace('<!--ENTRY-->',()=>
    '<script id="dataset" type="application/json">'+
    JSON.stringify({models,exercises,singles}).replaceAll('<','\\u003c')+
    '</script>\n<script>'+code+'</script>');
  const html=render(models.map(({bytes,...asset})=>asset));
  fs.writeFileSync(path.join(target,'index.html'),html);
  const offlineHtml=includeOffline?render(models.map(({bytes,url,...asset})=>({...asset,base64:bytes.toString('base64')}))):undefined;
  return { html, offlineHtml, path:path.join(target,'index.html') };
}
