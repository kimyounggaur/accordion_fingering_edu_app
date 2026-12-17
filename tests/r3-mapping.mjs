// Regression tests for physical part/finger matching and shipped GLB clips.
// Run from repository root: node tests/r3-mapping.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: 'export * as music from "./src/music"; export * as map from "./src/r3-mapping";',
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "esm", loader: { ".csv": "text" },
});
const { music, map } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const { r3Lessons, resolveR3, keyNode, bassNode, sliceFor, r3LessonSelection } = map;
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

const actual = r3Lessons.flatMap(l => l.steps.map(s => ({...s, clip:l.clip, hand:l.hand})));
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

let count=0, mapped=0;
function checkNote(note){
  const candidatesR = note.rest ? [] : actual.filter(s=>s.hand==="right" && s.midi===note.key.midi && s.finger===note.finger && s.node===keyNode(note.key.midi));
  const candidatesL = !note.bass ? [] : actual.filter(s=>s.hand==="left" && s.pc===note.bass.pc && s.finger===note.left && s.node===bassNode(note.bass));
  const expected = (!!note.rest || candidatesR.length>0) && (!note.bass || candidatesL.length>0) && (!note.rest || !!note.bass);
  const result=resolveR3(note);
  count++;
  assert.equal(result!==null, expected, JSON.stringify(note));
  if(!result) return;
  mapped++;
  assert.equal(!!result.right,!note.rest);
  assert.equal(!!result.left,!!note.bass);
  for(const [hand,candidates] of [["right",candidatesR],["left",candidatesL]]){
    const slice=result[hand];
    if(slice) {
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
assert.equal(resolveR3(resolve(48)).right.node, "Key_C4"); // 16' register, actual C4 key
assert.equal(resolveR3(resolve(60)).right.node, "Key_C4");
assert.equal(resolveR3(resolve(53,"melody","free",0,true)), null); // F3 key not authored
assert.equal(resolveR3(resolve(61)), null); // C#4 not authored
assert.equal(resolveR3(resolve(65,"melody","P-C",3)).right.finger,4);
assert.equal(resolveR3(resolve(65,"melody","P-D",2)).right.finger,3);
assert.equal(resolveR3(resolve(65,"melody","S-C",3)).right.finger,1);
assert.equal(resolveR3(resolve(70,"melody","S-F",3)).right.node,"Key_As4"); // B-flat physically A-sharp
assert.equal(resolveR3(resolve(78,"melody","S-G",6)).right.node,"Key_Fs5");
assert.equal(resolveR3(resolve(60,"back","B-C",1,false,true)).left.node,"Btn_MAJ_c00");
assert.equal(resolveR3(resolve(60,"back","B-C",1,false,true)).right,undefined);

// Inspect the actual shipped glTF JSON and binary sampler data independently.
function inspectGLB(file){
  const buffer=fs.readFileSync(file);
  const digest=crypto.createHash("sha256").update(buffer).digest("hex");
  assert.equal(digest,file.endsWith("_clay.glb") ? "d7f178735138cc8e4d2267f579ca89a3d184b682f1c24af832ceaed84397e81d" : "79a8ab7452239bbd7c9884db08c418aa47ed5fe461a9a1f679e968a619708a3e", "Asset must match audited R3");
  assert.equal(buffer.toString("ascii",0,4),"glTF");
  const len=buffer.readUInt32LE(12);
  const data=JSON.parse(buffer.toString("utf8",20,20+len));
  const blob=buffer.subarray(28+len);
  const nodes=data.nodes.map(n=>n.name);
  assert.equal(data.animations.length,28);
  assert.ok(data.animations.some(a=>a.name==="Bellows_Open"));
  assert.equal(data.skins.filter(s=>s.joints.length===26).length,2);
  assert.equal(data.nodes.filter(n=>n.name==="Hand_R"||n.name==="Hand_L").length,2);
  const ncomps={ SCALAR:1,VEC3:3,VEC4:4 };
  function accessor(i){
    const a=data.accessors[i], v=data.bufferViews[a.bufferView];
    const comps=ncomps[a.type];
    assert.equal(a.componentType,5126);
    assert.ok(!a.sparse && comps);
    const start=(v.byteOffset||0)+(a.byteOffset||0);
    const stride=v.byteStride||4*comps;
    return Array.from({length:a.count},(_,r)=>Array.from({length:comps},(_,k)=>blob.readFloatLE(start+r*stride+k*4)));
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
  for(const l of r3Lessons){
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
    const weights=a.channels.find(c=>nodes[c.target.node]==="Hand_"+side && c.target.path==="weights");
    assert.ok(weights);
    const targetNames=data.meshes[data.nodes[weights.target.node].mesh].extras.targetNames;
    assert.deepEqual(targetNames,["Pad_1","Pad_2","Pad_3","Pad_4","Pad_5"]);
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
      for(const phase of [350,800]){
        const t=slice.timeAt(phase);
        const pad=w.at(t);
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
        w.at(t).forEach(v=>close(v,0));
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
for (const file of ["assets/r3/accordion_hands_light.glb","assets/r3/accordion_hands_light_clay.glb"]) inspectGLB(file);
console.log(`R3 mapping verified: ${count} legacy cases, ${mapped} exact 3D matches; 13 clips and 68 steps checked in both released GLBs.`);
