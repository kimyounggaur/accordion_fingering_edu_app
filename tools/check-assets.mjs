// Entry point for independent verification. --strict fails the full asset
// release gate; an SVG-only development build can still use the report.
import {readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const cwd=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const glbDir=resolve(cwd,'public/assets/accordion-3d-r1/glb');
const result={};
try {
  const v=await import('gltf-validator');
  const validate=v.validateBytes ?? v.default?.validateBytes;
  if (!validate) throw Error('gltf-validator.validateBytes unavailable');
  for (const name of existsSync(glbDir)?readdirSync(glbDir):[]) {
    if(!name.endsWith('.glb'))continue;
    const data=readFileSync(resolve(glbDir,name));
    const r=await validate(new Uint8Array(data),{uri:name,maxIssues:1000});
    result['glb/'+name]={sha256:createHash('sha256').update(data).digest('hex'),errors:r.issues.numErrors,warnings:r.issues.numWarnings,messages:r.issues.messages};
  }
} catch(e) { console.warn('Official glTF validator not available or failed:',e.message); }
mkdirSync(resolve(cwd,'review'),{recursive:true});
writeFileSync(resolve(cwd,'review/gltf-validator.json'),JSON.stringify(result,null,2));
const p=spawnSync('python3',['tools/check-assets.py',...process.argv.slice(2)],{cwd,stdio:'inherit'});
process.exit(p.status??1);
