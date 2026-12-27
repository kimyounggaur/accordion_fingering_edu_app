// Regression tests for physical part/finger matching and shipped GLB clips.
// Run from repository root: node tests/r3-mapping.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { build } from "esbuild";
import { MeshoptDecoder } from "../vendor/three/examples/jsm/libs/meshopt-decoder-js.mjs";

const { outputFiles } = await build({
  stdin: {
    contents: 'export * as music from "./src/music"; export * as map from "./src/r3-mapping";',
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "esm", loader: { ".csv": "text" },
});
const { music, map } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const { r3Lessons, r4Presses, resolveR4, keyNode, bassNode, sliceFor, r3LessonSelection } = map;
const { resolve, lessons, keys, buttons } = music;

assert.equal(r3Lessons.length, 13);
assert.equal(r3Lessons.filter(l => l.hand === "right").length, 5);
assert.equal(r3Lessons.filter(l => l.hand === "left").length, 8);
assert.equal(r3Lessons.reduce((n,l)=>n+l.steps.length,0), 68);
assert.equal(new Set(keys.map(k => keyNode(k.midi))).size, 41);
assert.equal(new Set(buttons.map(b => bassNode(b))).size, 120);
assert.equal(bassNode({ ...buttons[0], pc: (buttons[0].pc+1)%12 }), null);
assert.equal(keyNode(52), null);
assert.equal(keyNode(94), null);
assert.equal(keyNode(60.5), null);

const legacy = r3Lessons.flatMap(l => l.steps.map(s => ({...s, clip:l.clip, hand:l.hand})));
const actual = [...legacy, ...r4Presses];
const manifest = JSON.parse(fs.readFileSync("assets/r3/r4-manifest.json", "utf8"));
const inventory = JSON.parse(fs.readFileSync("src/r4-clips.json", "utf8"));
assert.deepEqual(r4Presses.map(s=>s.clip), inventory.map(s=>s.clip));
assert.equal(new Set(inventory.map(s=>s.clip)).size,inventory.length);
const allClips = [...r3Lessons, ...r4Presses.map(s=>({clip:s.clip, hand:s.hand, steps:[s]}))];
const rows = ["CB", "FB", "MAJ", "MIN", "SEV", "DIM"];
for(const s of r4Presses){
  assert.equal(s.clip, `R4_${s.node}_F${s.finger}`);
  assert.equal(sliceFor(s.clip,1),s);
  assert.ok(Number.isInteger(s.finger) && s.finger >= 1 && s.finger <= 5);
  assert.deepEqual([0,100,300,350,800,950,980].map(t=>s.timeAt(t)),[0,0,.15,.3,.8,.95,1]);
  if(s.hand==="right"){
    assert.equal(keyNode(s.midi),s.node);
  }else{
    assert.equal(s.hand,"left");
    assert.ok(s.finger>=2);
    const b = buttons.find(b=>b.col===s.col && rows[b.row]===s.row);
    assert.ok(b, s.clip);
    assert.equal(bassNode(b),s.node);
    assert.equal(b.pc,s.pc);
  }
}
const physical = new Set(actual.map(s=>s.node));
for (const key of keys) assert.ok(physical.has(keyNode(key.midi)),key.id);
for (const button of buttons) assert.ok(physical.has(bassNode(button)),button.id);
function close(a,b,epsilon=2e-5){assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);}
for (const lesson of r3Lessons) {
  assert.ok(lesson.source && lesson.page && lesson.verified);
  for (const step of lesson.steps) {
    const slice = sliceFor(lesson.clip, step.n);
    assert.equal(r3LessonSelection(lesson.clip, step.n)[lesson.hand], slice);
    assert.equal(slice.node, step.node);
    assert.equal(slice.finger, step.finger);
    for (const [phase, expected] of [
      [0,"start"], [100,"start"], [300,"touch"], [350,"full"],
      [800,"release"], [950,"returned"], [980,"end"],
    ]) close(slice.timeAt(phase), step.time[expected]);
    let prior = -Infinity;
    for (let t = 0; t <= 980; t++) {
      const ts=slice.timeAt(t);
      assert.ok(ts>=prior && ts>=step.time.start && ts<=step.time.end);
      prior = ts;
    }
    assert.equal(slice.timeAt(-20), step.time.start);
    assert.equal(slice.timeAt(1020), step.time.end);
  }
}
assert.equal(r3LessonSelection("Ex_nonexistent",1),null);
assert.equal(r3LessonSelection("Ex_C_position",6),null);
assert.equal(sliceFor("Ex_F_major_1oct_ascending",8).timeAt(980),9.16);

const lessonMap = {
  "P-C": "Ex_C_position",
  "P-D": "Ex_D_position",
  "S-C": "Ex_C_major_1oct_ascending",
  "S-G": "Ex_G_major_1oct_ascending",
  "S-F": "Ex_F_major_1oct_ascending",
};
const bassLessonMap = { "B-C": "Ex_LH_C_bass_chord" };
let count=0, mapped=0, original=0;
function checkNote(note){
  const candidatesR = note.rest ? [] : actual.filter(s=>s.hand==="right" && s.midi===note.key.midi && s.finger===note.finger && s.node===keyNode(note.key.midi));
  const candidatesL = !note.bass ? [] : actual.filter(s=>s.hand==="left" && s.pc===note.bass.pc && s.finger===note.left && s.node===bassNode(note.bass));
  const expected = (!!note.rest || candidatesR.length>0) && (!note.bass || candidatesL.length>0) && (!note.rest || !!note.bass);
  if ((note.rest || candidatesR.some(s=>s.clip.startsWith("Ex_"))) &&
    (!note.bass || candidatesL.some(s=>s.clip.startsWith("Ex_")))) original++;
  const result=resolveR4(note);
  count++;
  assert.equal(result!==null, expected, JSON.stringify(note));
  assert.ok(result, "Unmapped playable note: " + JSON.stringify(note));
  mapped++;
  assert.equal(!!result.right,!note.rest);
  assert.equal(!!result.left,!!note.bass);
  for(const [hand,candidates] of [["right",candidatesR],["left",candidatesL]]){
    const slice=result[hand];
    if(slice) {
      const mappedClip = hand === "right" ? lessonMap[note.lesson] : bassLessonMap[note.lesson];
      if (mappedClip && candidates.some(s=>s.clip===mappedClip)) {
        assert.equal(slice.clip, mappedClip);
      } else {
        if (candidates.some(s=>s.clip.startsWith("Ex_") && !s.thumb_under)) {
          assert.ok(slice.clip.startsWith("Ex_") && !slice.thumb_under, JSON.stringify({ note: note.lesson, slice }));
        }
        if (candidates.some(s=>!s.thumb_under)) {
          assert.ok(!slice.thumb_under, JSON.stringify({ note: note.lesson, slice }));
        }
      }
      assert.ok(candidates.some(s=>s.clip===slice.clip && s.n===slice.step &&
        s.node===slice.node && s.finger===slice.finger));
    }
  }
}
for(const single of [false,true]){
  for(const [lesson,steps] of Object.entries(lessons)){
    if(single&&lesson==="M-C") continue;
    const noteSteps=steps.length ? steps : Array.from({length:36},(_,i)=>({midi:i+48}));
    for(const [i,s] of noteSteps.entries()){
      if(single && s.midi<53) continue;
      for(const mode of ["match","melody","back"]){
        for(const rest of [false,true]) checkNote(resolve(s.midi,mode,lesson,steps.length?i:0,single,rest));
      }
    }
  }
}
assert.equal(resolveR4(resolve(48)).right.node, "Key_C4"); // 16' register, actual C4 key
assert.equal(resolveR4(resolve(60)).right.node, "Key_C4");
assert.equal(count,1236);
assert.equal(original,872);
assert.equal(mapped,count);
assert.equal(resolveR4(resolve(53,"melody","free",0,true)).right.node,"Key_F3");
assert.equal(resolveR4(resolve(61)).right.node,"Key_Cs4");
assert.equal(resolveR4(resolve(83)).right.node,"Key_B5");
const e4=resolveR4(resolve(64));
assert.deepEqual([e4.right.node,e4.right.finger,e4.left.node,e4.left.finger],["Key_E4",3,"Btn_FB_p04",4]);
assert.equal(e4.left.clip,"R4_Btn_FB_p04_F4");
// A visually similar but physically wrong counterbass must never be substituted.
assert.equal(resolveR4({...resolve(64),left:1}),null);
assert.equal(resolveR4({...resolve(64),bass:{...resolve(64).bass,col:0}}),null);
assert.equal(resolveR4({...resolve(64),finger:6}),null);
for(let midi=48;midi<84;midi++){
  for(const mode of ["match","melody"]){
    const note = resolve(midi,mode), paired = resolveR4(note);
    assert.equal(paired.right.node,keyNode(midi<60?midi+12:midi));
    assert.equal(paired.right.finger,note.finger);
    if(mode==="match"){
      assert.match(paired.left.node,/^Btn_FB_/);
      assert.equal(paired.left.node,bassNode(note.bass));
      assert.equal(paired.left.pc,midi%12);
      assert.equal(paired.left.finger,4);
    }else assert.equal(paired.left,undefined);
  }
}
assert.equal(resolveR4(resolve(65,"melody","P-C",3)).right.finger,4);
assert.equal(resolveR4(resolve(65,"melody","P-D",2)).right.finger,3);
assert.equal(resolveR4(resolve(65,"melody","S-C",3)).right.finger,1);
assert.equal(resolveR4(resolve(65)).right.clip,"Ex_F_major_1oct_ascending");
assert.ok(!resolveR4(resolve(65)).right.thumb_under);
assert.equal(resolveR4(resolve(72)).right.clip,"R4_Key_C5_F1");
assert.ok(!resolveR4(resolve(72)).right.thumb_under);
assert.equal(resolveR4(resolve(65,"melody","S-C",3)).right.clip,"Ex_C_major_1oct_ascending");
assert.equal(resolveR4(resolve(65,"melody","S-C",3)).right.thumb_under,true);
assert.ok(!resolveR4(resolve(65,"melody","S-C-down",4)).right.thumb_under);
assert.equal(resolveR4(resolve(70,"melody","S-F",3)).right.node,"Key_As4"); // B-flat physically A-sharp
assert.equal(resolveR4(resolve(78,"melody","S-G",6)).right.node,"Key_Fs5");
assert.equal(resolveR4(resolve(60,"back","B-C",1,false,true)).left.node,"Btn_MAJ_c00");
assert.equal(resolveR4(resolve(60,"back","B-C",1,false,true)).right,undefined);

// The immutable R3 portions are independently locked to b78226a. Hash the
// canonical original glTF arrays together with the exact original binary prefix.
// This covers geometry, rigging, materials, images and every previous animation.
const r3Locks = {
  "accordion_hands_light.glb": {
    bytes:6368220, accessors:1602, views:1631,
    hash:"9e97eecedbe30de5ee6d3f37cf41e60c70f885d044cee637918a15f03551fb26",
  },
  "accordion_hands_light_clay.glb": {
    bytes:4577172, accessors:1600, views:1625,
    hash:"2a0a0f408c372d510763b203d36f56090edde2545b48993e14a98aba228843ab",
  },
};
function canonical(v){
  if(Array.isArray(v)) return v.map(canonical);
  if(v && typeof v==="object") return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
  return v;
}
function verifyOriginal(file,data,blob){
  const lock=r3Locks[path.basename(file)];
  const {asset,buffers,...base}=data;
  base.animations=data.animations.slice(0,28);
  base.bufferViews=data.bufferViews.slice(0,lock.views);
  base.accessors=data.accessors.slice(0,lock.accessors);
  const hash=crypto.createHash("sha256").update(JSON.stringify(canonical(base)))
    .update(blob.subarray(0,lock.bytes)).digest("hex");
  assert.equal(hash,lock.hash,`R3 model or original animation changed in ${file}`);
}
// EXT_meshopt_compression: compressed views keep their bytes in buffer 0 and
// expand into the fallback buffer at their own byteOffset. Decode each one with
// the reference script decoder, so the checks below read the values the viewer
// receives from the shipped file.
function expandBuffers(data,binary){
  const memory=data.buffers.map((b,i)=>i===0?binary:Buffer.alloc(b.byteLength));
  for(const view of data.bufferViews){
    const ext=view.extensions?.EXT_meshopt_compression;
    const target=view.buffer??0;
    if(!ext){
      assert.equal(target,0,"uncompressed views must sit in buffer 0");
      continue;
    }
    assert.equal(ext.buffer,0,"compressed bytes must sit in buffer 0");
    assert.notEqual(target,0,"compressed views expand into the fallback buffer");
    const decoded=new Uint8Array(ext.count*ext.byteStride);
    assert.equal(decoded.length,view.byteLength);
    MeshoptDecoder.decodeGltfBuffer(decoded,ext.count,ext.byteStride,
      new Uint8Array(binary.buffer,binary.byteOffset+ext.byteOffset,ext.byteLength),
      ext.mode,ext.filter??"NONE");
    Buffer.from(decoded).copy(memory[target],view.byteOffset??0);
  }
  return memory;
}
// Inspect the actual shipped glTF JSON and binary sampler data independently.
function inspectGLB(file){
  const buffer=fs.readFileSync(file);
  const digest=crypto.createHash("sha256").update(buffer).digest("hex");
  assert.equal(digest,manifest.sha256[path.basename(file)],"Asset must match the R4 manifest");
  assert.equal(buffer.toString("ascii",0,4),"glTF");
  const len=buffer.readUInt32LE(12);
  const data=JSON.parse(buffer.toString("utf8",20,20+len));
  const blob=buffer.subarray(28+len);
  const memory=expandBuffers(data,blob);
  const nodes=data.nodes.map(n=>n.name);
  const hasR3Lock = !!r3Locks[path.basename(file)];
  if (hasR3Lock) verifyOriginal(file,data,blob);
  assert.equal(data.asset.extras.revision,"accordion-3d-r4");
  assert.equal(data.animations.length,28+r4Presses.length);
  assert.equal(new Set(data.animations.map(a=>a.name)).size,data.animations.length);
  assert.ok(data.animations.some(a=>a.name==="Bellows_Open"));
  if (hasR3Lock) {
    assert.equal(data.skins.filter(s=>s.joints.length===26).length,2);
  } else {
    assert.ok(data.skins.some(s=>s.name==="HandRig_R" && s.joints.length>=18));
    assert.ok(data.skins.some(s=>s.name==="HandRig_L" && s.joints.length===26));
  }
  assert.equal(data.nodes.filter(n=>n.name==="Hand_R"||n.name==="Hand_L").length,2);
  const nodeSet = new Set(nodes);
  for (const req of [
    "Bass",
    "R_thumb-phalanx-distal","R_index-finger-phalanx-distal","R_middle-finger-phalanx-distal","R_ring-finger-phalanx-distal","R_pinky-finger-phalanx-distal",
    "R_thumb-tip","R_index-finger-tip","R_middle-finger-tip","R_ring-finger-tip","R_pinky-finger-tip",
    "L_thumb-tip","L_index-finger-tip","L_middle-finger-tip","L_ring-finger-tip","L_pinky-finger-tip",
    "R_middle-finger-phalanx-proximal","L_middle-finger-phalanx-proximal","R_wrist","L_wrist",
  ]) assert.ok(nodeSet.has(req), `${file} missing node ${req}`);
  const btnNodes = data.nodes.filter(n => n.name?.startsWith("Btn_"));
  assert.equal(btnNodes.length, 120);
  for (const bn of btnNodes) {
    assert.ok(Number.isFinite(bn.extras?.top_z) && Number.isFinite(bn.extras?.board_z), `${file} bad extras on ${bn.name}`);
  }
  const ncomps={ SCALAR:1,VEC3:3,VEC4:4 };
  function accessor(i){
    const a=data.accessors[i], v=data.bufferViews[a.bufferView];
    const comps=ncomps[a.type];
    assert.equal(a.componentType,5126);
    assert.ok(!a.sparse && comps);
    const start=(v.byteOffset||0)+(a.byteOffset||0);
    const stride=v.byteStride||4*comps;
    return Array.from({length:a.count},(_,r)=>Array.from({length:comps},(_,k)=>memory[v.buffer??0].readFloatLE(start+r*stride+k*4)));
  }
  function sampler(a,c){
    const s=a.samplers[c.sampler], times=accessor(s.input).map(t=>t[0]), out=accessor(s.output).flat();
    const width=out.length/times.length;
    assert.ok(Number.isInteger(width)&&width>0);
    assert.equal(s.interpolation,"LINEAR");
    function at(t){
      const i=times.findIndex(v=>v>=t-1e-5);
      if(i<0) return out.slice(-width);
      if(i===0 || Math.abs(times[i]-t)<1e-5) return out.slice(i*width,(i+1)*width);
      const f=(t-times[i-1])/(times[i]-times[i-1]);
      return out.slice((i-1)*width,i*width).map((v,k)=>v+(out[i*width+k]-v)*f);
    }
    return { at, duration:times.at(-1) };
  }
  const bellows = data.animations.find(a=>a.name==="Bellows_Open");
  const bellowsTargets=new Set(bellows.channels.map(c=>c.target.node+":"+c.target.path));
  const rightTargets=new Set(),leftTargets=new Set();
  for(const l of allClips){
    const a=data.animations.find(a=>a.name===l.clip);
    assert.ok(a,l.clip);
    const side=l.hand==="right"?"R":"L";
    const prefix=l.hand==="right"?"Key_":"Btn_";
    const activeTargets=l.hand==="right"?rightTargets:leftTargets;
    for(const c of a.channels){
      const node=nodes[c.target.node], id=c.target.node+":"+c.target.path;
      assert.ok(node.startsWith(side+"_") || node==="Hand_"+side || node.startsWith(prefix),node);
      assert.ok(!bellowsTargets.has(id));
      activeTargets.add(id);
    }
    assert.ok(a.channels.some(c=>nodes[c.target.node]===side+"_forearm" && c.target.path==="translation"));
    assert.ok(a.channels.some(c=>nodes[c.target.node]===side+"_wrist" && c.target.path==="rotation"));
    const weights=a.channels.find(c=>nodes[c.target.node]==="Hand_"+side && c.target.path==="weights");
    assert.ok(weights);
    const targetNames=data.meshes[data.nodes[weights.target.node].mesh].extras.targetNames;
    assert.deepEqual(targetNames.slice(0,5),["Pad_1","Pad_2","Pad_3","Pad_4","Pad_5"]);
    if (hasR3Lock) assert.equal(targetNames.length,5);
    const w=sampler(a,weights);
    const targetChannels=a.channels.filter(c=>nodes[c.target.node].startsWith(prefix));
    assert.equal(new Set(targetChannels.map(c=>nodes[c.target.node])).size,new Set(l.steps.map(s=>s.node)).size);
    const parts=targetChannels.map(c=>{
      const tr=sampler(a,c);
      const node=data.nodes[c.target.node];
      const p=c.target.path;
      return { name:node.name, rest: node[p]??(p==="rotation"?[0,0,0,1]:[0,0,0]), tr };
    });
    for(const s of l.steps){
      const slice=sliceFor(l.clip,s.n);
      const pressed=parts.find(p=>p.name===s.node);
      assert.ok(pressed);
      assert.ok(pressed.tr.duration + 1e-5 >= slice.time.end);
      for(const phase of [350,500,800]){
        const t=slice.timeAt(phase);
        const rawPad=w.at(t);
        assert.equal(rawPad.length,targetNames.length);
        assert.ok(rawPad.every(Number.isFinite));
        const pad=rawPad.slice(0,5);
        pad.forEach((v,k)=>close(v,k===s.finger-1?1:0));
        for(const p of parts){
          const value=p.tr.at(t);
          const d=Math.hypot(...value.map((v,i)=>v-p.rest[i]));
          if(p===pressed) assert.ok(d>0.001,`${l.clip} ${s.node} does not move`);
          else close(d,0);
        }
      }
      for(const phase of [0,100,300,950,980]){
        const t=slice.timeAt(phase);
        const rawPad=w.at(t);
        assert.equal(rawPad.length,targetNames.length);
        assert.ok(rawPad.every(Number.isFinite));
        rawPad.slice(0,5).forEach(v=>close(v,0));
        for(const p of parts){
          const value=p.tr.at(t);
          close(Math.hypot(...value.map((v,i)=>v-p.rest[i])),0);
        }
      }
    }
  }
  for(const target of rightTargets) assert.ok(!leftTargets.has(target));
  return data;
}
for (const file of [
  "assets/r3/accordion_hands_light.glb",
  "assets/r3/accordion_hands_light_clay.glb",
  "assets/r3/accordion_hands_realistic_right.glb",
]) inspectGLB(file);
// The realistic hand comes from MHR (Apache-2.0). Its earlier version used a
// Rocketbox skin photo (MIT). The shipped file decodes with meshoptimizer (MIT).
// Each licence requires its text to ship with the model, online and in the kit.
const notices = fs.readFileSync("assets/r3/LICENSES.txt", "utf8").replaceAll("\r\n", "\n");
for (const text of [
  "https://github.com/facebookresearch/MHR",
  "https://github.com/microsoft/Microsoft-Rocketbox",
  "Apache License\n                           Version 2.0, January 2004",
  "4. Redistribution. You may reproduce and distribute copies of the",
  "END OF TERMS AND CONDITIONS",
  "Copyright (c) 2020 Microsoft",
  "https://github.com/zeux/meshoptimizer",
  "Copyright (c) 2016-2026 Arseny Kapoulkine",
  fs.readFileSync("vendor/three/LICENSE", "utf8").replaceAll("\r\n", "\n").trim(),
]) assert.ok(notices.includes(text), `Missing notice: ${text.slice(0, 60)}`);
for (const [page, link] of [
  ["src/index.html", "./assets/r3/LICENSES.txt"],
  ["src/r3-studio/index.html", "../assets/r3/LICENSES.txt"],
]) assert.ok(fs.readFileSync(page, "utf8").includes(`href="${link}"`), `${page} does not link the notices`);
console.log(`R4 mapping verified: ${mapped}/${count} exact (R3: ${original}), 36/36 match and melody, ${physical.size} physical targets. R3 payload preserved, 68 lesson steps and ${r4Presses.length} individual presses checked in all 3 GLBs.`);
