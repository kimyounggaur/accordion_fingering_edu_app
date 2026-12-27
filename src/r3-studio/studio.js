import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {meshoptDecoder} from '../meshopt.ts';
const $=id=>document.getElementById(id), group=selector=>[...document.querySelectorAll(selector)];
$('retry').onclick=()=>location.reload();
$('dismissLoad').onclick=()=>{$('load').hidden=true};
const payload=JSON.parse($('dataset').textContent);$('dataset').remove();
const renderFiles=payload.models;
const sharpNames='C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
const columns='B♭♭ F♭ C♭ G♭ D♭ A♭ E♭ B♭ F C G D A E B F♯ C♯ G♯ D♯ A♯'.split(' ');
const counters='D♭ A♭ E♭ B♭ F C G D A E B F♯ C♯ G♯ D♯ A♯ F C G D'.split(' ');
const rows={FB:['기본 베이스',''],CB:['카운터베이스',''],MAJ:['장화음','M'],MIN:['단화음','m'],SEV:['7화음','7'],DIM:['감7화음','dim']};
const solfege=name=>('도레미파솔라시'['CDEFGAB'.indexOf(name[0])]+name.slice(1));
function singleExercise(s){
 const right=s.hand==='right', octave=right?Math.floor(s.midi/12)-1:null;
 const root=right?sharpNames[s.midi%12]:columns[s.col+9];
 const note=s.row==='CB'?counters[s.col+9]:root;
 const sound=note+(right?octave:rows[s.row][1]);
 const category=right?({3:'F3 – B3',4:'C4 – B4',5:'C5 – B5',6:'C6 – A6'})[octave]:rows[s.row][0];
 const location=right?(note.includes('♯')?'검은건반':'흰건반'):root+'열 '+category;
 const subject=right?sound+' '+solfege(note):s.row==='CB'?sound+' · '+location:sound+' '+category;
 const label=subject+' · '+s.finger+'번';
 return {mode:'single',hand:s.hand,clip:s.clip,name_ko:label,category,location,
  source:'개별 운지 시범',page:'연주 문맥에 따라 손가락 번호가 달라질 수 있습니다.',
  steps:[{...s,n:0,solfege:solfege(note),sound}]};
}
const singles=payload.singles.slice().sort((a,b)=>a.hand.localeCompare(b.hand)||
 (a.hand==='right'?a.midi-b.midi:Object.keys(rows).indexOf(a.row)-Object.keys(rows).indexOf(b.row)||a.col-b.col)||a.finger-b.finger).map(singleExercise);
const data=[...payload.exercises,...singles];
const phases=[['준비',0,.05],['누르기',.15,.225],['유지',.30,.5],['떼기',.8,.875],['복귀',.95,1]];
function fail(e){document.querySelector('main').inert=false;$('variant').inert=false;$('load').hidden=false;$('loadMessage').textContent='3D 모형을 열지 못했습니다. 인터넷 연결 및 WebGL 2 지원 여부를 확인해 주세요.';$('retry').hidden=false;$('dismissLoad').hidden=true;console.error(e)}
function distribute(buttons,ok){buttons.forEach(b=>b.setAttribute('aria-pressed',ok(b)?'true':'false'))}
function destroyScene(targetRoot){
 if(!targetRoot)return;
 const geometries=new Set(),materials=new Set(),textures=new Set(),skeletons=new Set();
 targetRoot.traverse(obj=>{
  if(obj.geometry)geometries.add(obj.geometry);
  if(obj.skeleton)skeletons.add(obj.skeleton);
  for(const mat of [obj.material].flat()){
   if(!mat)continue;
   materials.add(mat);
   for(const val of Object.values(mat))if(val?.isTexture)textures.add(val);
  }
 });
 for(const g of geometries)g.dispose();
 for(const s of skeletons)s.dispose?.();
 for(const m of materials)m.dispose();
 const closed=new Set();
 for(const t of textures){
  t.dispose();
  const bitmap=t.source?.data;
  if(bitmap?.close&&!closed.has(bitmap)){closed.add(bitmap);bitmap.close()}
 }
}
function init(){
 const canvas=$('view');
 let raf=0,contextLost=false,dirty=true,running=false;
 function scheduleDraw(){if(raf||contextLost)return;raf=requestAnimationFrame(draw)}
 function needRender(){dirty=true;scheduleDraw()}
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;if(raf){cancelAnimationFrame(raf);raf=0}switchPlay(false);fail(new Error('WebGL context lost'))});
 canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;if(root){$('load').hidden=true;gl.shadowMap.needsUpdate=true;needRender()}});
 const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
 gl.setPixelRatio(Math.min(devicePixelRatio||1,1.75));gl.setClearColor(0,0);gl.outputColorSpace=T.SRGBColorSpace;
 gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap;gl.shadowMap.autoUpdate=false;
 gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.13;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.006,6),ctrl=new OrbitControls(cam,canvas);
 ctrl.enableDamping=true;ctrl.dampingFactor=.12;ctrl.minDistance=.077;ctrl.maxDistance=3.5;ctrl.zoomSpeed=.9;ctrl.enablePan=true;
 const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 scene.add(new T.HemisphereLight(0xf5f9fa,0x827069,1.24));
 [[-.7,.8,1,0xffe9d6,1.94],[.7,.45,.84,0xdceeff,.99],[.3,.7,-.45,0xf6fff5,1.95],[0,-.55,.4,0xfce7c5,.62]].forEach(([x,y,z,color,intensity])=>{const l=new T.DirectionalLight(color,intensity);l.position.set(x,y,z);
  if(x<0){
   l.castShadow=true;Object.assign(l.shadow.camera,{left:-.57,right:.57,bottom:-.55,top:.55,near:.12,far:2.6});
   l.shadow.mapSize.set(2048,2048);l.shadow.normalBias=.00029;l.shadow.bias=-.00003;l.shadow.camera.updateProjectionMatrix()
  }
  scene.add(l)});
 let replaySingle=false;
 let root,mix,open,gesture,animations,exercise,side='right',view='hand',current=0,duration=0,looping=false,lastTick=0,prevAnchor=null,prior=null,refresh=null;
 const names=['','엄지','검지','중지','약지','새끼손가락'];
 const tips=['','thumb','index-finger','middle-finger','ring-finger','pinky-finger'];
 const previous={
  lesson:{right:'Ex_C_position',left:'Ex_LH_alt_bass_C_major'},
  single:{right:'R4_Key_E4_F3',left:'R4_Btn_FB_p04_F4'}
 };
 const single=()=>exercise?.mode==='single';
 const practice=()=>single()?'single':'lesson';
 const tint=new Map();
 const spot=new T.Mesh(new T.RingGeometry(.006,.00725,48),new T.MeshBasicMaterial({color:0xffbe57,toneMapped:false,transparent:true,opacity:.9,side:T.DoubleSide,depthTest:false,depthWrite:false}));spot.renderOrder=500;spot.visible=false;
 
 function fit(){
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  gl.setSize(width,height,false);cam.aspect=width/height;cam.updateProjectionMatrix();if(root)resetView(view);needRender();
 }
 const resizeObserver=new ResizeObserver(fit);resizeObserver.observe($('stage'));fit();ctrl.addEventListener('start',scheduleDraw);ctrl.addEventListener('change',needRender);ctrl.addEventListener('end',scheduleDraw);
 function anchor(){
  if(view==='front'){const b=root.getObjectByName('Bass').getWorldPosition(v());return b.multiplyScalar(.5).add(v(-.115,0,.025))}
  if(view==='strap'){
   const bass=root.getObjectByName('Bass');
   const y=single()&&side==='left'?root.getObjectByName(exercise.steps[0].node).position.y:-.015;
   return bass.localToWorld(v(.118,y,.055));
  }
  const right=side==='right',s=right?'R':'L';
  if(view==='tip'){
   const pt=n=>{
    const finger=exercise.steps[T.MathUtils.clamp(n-1,0,exercise.steps.length-1)].finger;
    return root.getObjectByName(s+'_'+tips[finger]+'-tip').getWorldPosition(v())
   };
   const n=Math.floor(current+.5);
   return pt(n-1).lerp(pt(n),T.MathUtils.smoothstep(current-n,-.22,.22))
  }
  const m=root.getObjectByName(s+'_middle-finger-phalanx-proximal'), wrist=root.getObjectByName(s+'_wrist');
  if(!m||!wrist)return right?v(-.24,.10,.11):root.getObjectByName('Bass').localToWorld(v(.094,-.01,.117));
  let a=m.getWorldPosition(v());
  if(single()){
   const st=exercise.steps[0],tip=root.getObjectByName(s+'_'+tips[st.finger]+'-tip');
   return a.lerp(tip.getWorldPosition(v()),.32);
  }
  if(right){a.x=-.236;a.z=.102;a.y=T.MathUtils.lerp(a.y,wrist.getWorldPosition(v()).y,.22)}
  else{const b=root.getObjectByName('Bass');b.worldToLocal(a);a.x=.095;a.y=.42*a.y-.003;a.z=.113;b.localToWorld(a)}
  return a;
 }
 function resetView(mode){
  if(!root)return;view=mode;const a=anchor(),isR=side==='right';
  distribute(group('[data-cam]'),b=>b.dataset.cam===view);
  let dir=mode==='front'?v(.025,.06,1):mode==='strap'?v(1,-.08,.43):isR?v(.63,-.25,1):v(-.58,-.24,1);
  let h=mode==='front'?Math.max(.66,(.88+Number($('bellows').value)*.29)/cam.aspect):mode==='strap'?Math.max(.305,.345/cam.aspect):isR?Math.max(.190,.247/cam.aspect):Math.max(.184,.196/cam.aspect);
  if(mode==='tip'){
   dir=isR?v(1,-.26,.7):v(-1,-.35,.65).transformDirection(root.getObjectByName('Bass').matrixWorld);
   h=Math.max(.071,.085/cam.aspect);
  }
  ctrl.target.copy(a);cam.position.copy(a).addScaledVector(dir.normalize(),h/(2*Math.tan(T.MathUtils.degToRad(cam.fov/2))));cam.lookAt(a);ctrl.update();prevAnchor=a;needRender();
 }
 function prepare(a){a.reset();a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;a.paused=true;return a.play()}
 function switchPlay(b){
  running=b;lastTick=performance.now();$('play').classList.toggle('running',b);
  const label=b?'멈춤':'재생';$('play').querySelector('span').textContent=label;$('play').setAttribute('aria-label',label);
  if(b)scheduleDraw();
 }
 function glow(name){
  if(prior===name)return;
  if(prior)tint.get(prior)?.forEach(({mesh,original})=>mesh.material=original);
  if(name)tint.get(name)?.forEach(({mesh,lit})=>mesh.material=lit);
  spot.visible=!!name&&name.startsWith('Btn_');
  if(spot.visible){const obj=root.getObjectByName(name);obj.add(spot);spot.position.set(0,0,.0092)}
  prior=name;needRender();
 }
 function update(){
  if(!root||!gesture)return;
  const bt=Number($('bellows').value);
  open.time=bt;gesture.time=current;mix.update(0);root.updateMatrixWorld(true);gl.shadowMap.needsUpdate=true;
  if(prevAnchor){const a=anchor(),delta=a.clone().sub(prevAnchor);ctrl.target.add(delta);cam.position.add(delta);prevAnchor=a}
  const s=single()?exercise.steps[0]:exercise.steps.find(x=>current>=x.n&&current<x.n+1),stage=s?current-s.n:0;
  const phaseIndex=phases.reduce((acc,[,from],i)=>stage>=from?i:acc,0);
  const phase=single()?phases[phaseIndex][0]:s?(stage<.95?phases[phaseIndex][0]:'이동'):current<1?'시작 전':'마무리';
  const tag=(s?.n||0)+phase;
  if(refresh!==tag){
   $('note').textContent=s?s.solfege:'대기';$('pitch').textContent=s?s.sound.replace('#','♯').replace('b','♭'):'';
   $('finger').textContent=s?s.finger+'번 '+names[s.finger]:(side==='right'?'오른손':'왼손');$('phase').textContent=phase;
   $('stepCount').textContent=single()?exercise.location:(s?s.n+' / ':'총 ')+exercise.steps.length+'단계';
   distribute(group('#steps button'),b=>s&&Number(b.dataset.n)===(single()?phaseIndex+1:s.n));
   refresh=tag;
  }
  glow($('glow').checked?s?.node:null);
  $('scrub').value=current;$('time').textContent=current.toFixed(2);$('scrub').style.setProperty('--val',(100*current/duration)+'%');
  $('amount').textContent=Math.round(bt*100)+'%';$('bellows').style.setProperty('--val',bt*100+'%');needRender();
 }
 function seek(x){replaySingle=false;switchPlay(false);current=Math.max(0,Math.min(x,duration));update()}
 function step(delta){
  if(!exercise)return;
  if(single()){
   const options=$('exercise'),i=(options.selectedIndex+delta+options.length)%options.length;
   pick(options.options[i].value,.5,view);return;
  }
  const max=exercise.steps.length;let i=Math.floor(current)+delta;if(i>max)i=delta>0?1:max;if(i<1)i=delta<0?max:1;seek(i+.5)}
 function pick(clip,start,mode='hand'){
  if(!root)return;
  if(gesture)gesture.stop();
  glow(null);refresh=null;prevAnchor=null;
  exercise=data.find(x=>x.clip===clip);side=exercise.hand;previous[practice()][side]=clip;
  distribute(group('[data-mode]'),b=>b.dataset.mode===practice());
  $('stepsLabel').textContent=single()?'누르는 동작':'운지 순서';
  $('exercise').value=clip;gesture=prepare(mix.clipAction(animations.get(clip)));
  duration=gesture.getClip().duration;$('duration').textContent=duration.toFixed(2)+'초';$('scrub').max=duration;
  const list=$('steps'),count=single()?phases.length:exercise.steps.length;
  list.replaceChildren();list.style.setProperty('--count',count);list.style.setProperty('--cols',count>5?4:count);
  if(single())phases.forEach(([label,,t],i)=>{
   const b=document.createElement('button'),title=document.createElement('span'),d=document.createElement('small');
   b.dataset.n=i+1;title.textContent=label;d.textContent=i+1;b.append(title,d);b.onclick=()=>seek(t);list.append(b);
  });
  else for(const st of exercise.steps){
   const b=document.createElement('button'),t=document.createElement('span'),d=document.createElement('small');
   b.dataset.n=st.n;b.title=st.solfege+' · '+names[st.finger];b.setAttribute('aria-label',st.n+'단계 '+st.solfege+' '+st.sound+' '+st.finger+'번 '+names[st.finger]);
   t.textContent=st.sound.replace('#','♯').replace('b','♭');d.textContent=st.finger+'번';b.append(t,d);b.onclick=()=>seek(st.n+.5);list.append(b);
  }
  $('book').textContent=exercise.source+' · '+exercise.page;seek(start??(single() ? .5 : 1.5));replaySingle=single()&&current===.5;resetView(mode);
 }
 function choose(s,clip=previous[practice()][s],time,mode='hand'){
  side=s;distribute(group('[data-hand]'),b=>b.dataset.hand===side);
  $('exercise').replaceChildren();
  if(clip.startsWith('R4_')){
   const categories=new Map();
   for(const x of singles.filter(d=>d.hand===s)){
    if(!categories.has(x.category)){
     const group=document.createElement('optgroup');group.label=x.category;
     categories.set(x.category,group);$('exercise').append(group);
    }
    categories.get(x.category).append(new Option(x.name_ko,x.clip));
   }
   if(!singles.some(x=>x.clip===clip&&x.hand===s))clip=$('exercise').value;
  }
  else for(const x of payload.exercises.filter(d=>d.hand===s)){
   const rest=x.clip.includes('bass_scale')?x.clip.endsWith('ascending')?' · 상행':' · 하행':'';
   $('exercise').append(new Option(x.name_ko+rest,x.clip))
  }
  pick(clip,time,mode)
 }
 function toggle(){if(!exercise)return;if(current>=duration||replaySingle)current=0;replaySingle=false;switchPlay(!running)}
 $('exercise').onchange=()=>pick($('exercise').value,undefined,view);
 group('[data-mode]').forEach(b=>b.onclick=()=>{if(practice()!==b.dataset.mode)choose(side,previous[b.dataset.mode][side])});
 group('[data-hand]').forEach(b=>b.onclick=()=>{if(side!==b.dataset.hand)choose(b.dataset.hand)});
 group('[data-cam]').forEach(b=>b.onclick=()=>resetView(b.dataset.cam));
 $('reset').onclick=()=>resetView(view);$('scrub').oninput=e=>seek(Number(e.target.value));$('bellows').oninput=()=>{update();if(view==='front')resetView('front')};
 $('start').onclick=()=>{if(!exercise)return;seek(0);switchPlay(true)};
 $('play').onclick=toggle;$('glow').onchange=update;
 $('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('repeat').onclick=()=>{looping=!looping;$('repeat').setAttribute('aria-pressed',looping)};
 window.addEventListener('keydown',e=>{if(loading||!exercise||e.altKey||e.metaKey||e.ctrlKey||['SELECT','INPUT','SUMMARY'].includes(e.target.tagName))return;
  if(e.code==='KeyK'||(e.code==='Space'&&e.target.tagName!=='BUTTON')){e.preventDefault();if(!e.repeat)toggle()}
  if(!e.shiftKey&&/^[1-8]$/.test(e.key)&&Number(e.key)<=(single()?phases.length:exercise.steps.length)){e.preventDefault();$('steps').children[Number(e.key)-1].click()}
  if(['ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();step(e.code==='ArrowLeft'?-1:1)}
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)switchPlay(false)});
 function draw(now){
  raf=0;
  if(contextLost)return;
  if(running){const dt=Math.max(0,Math.min(.2,(now-lastTick)/1000));lastTick=now;current+=dt*Number($('speed').value);if(current>=duration){if(looping)current%=duration;else{current=duration;switchPlay(false)}}update()}
  const moved=ctrl.update();
  if(dirty||moved){gl.render(scene,cam);dirty=false}
  if(running||moved||dirty)scheduleDraw();
 }
 let loading=false;
 const variants=new Map(),panel=$('variant');
 if(renderFiles.length>1){
  panel.replaceChildren();panel.classList.add('dual');panel.setAttribute('role','group');panel.setAttribute('aria-label','손 재질');
  for(const asset of renderFiles){
   const b=document.createElement('button');b.textContent=asset.id==='clay'?'무채색':'피부';
   b.dataset.model=asset.id;b.onclick=()=>load(asset).catch(fail);panel.append(b);
  }
 }
 async function decode(asset){
  if(variants.has(asset.id))return variants.get(asset.id);
  const loader=new GLTFLoader().setMeshoptDecoder(await meshoptDecoder());
  let f;
  if(asset.base64){
   const bytes=atob(asset.base64),arr=new Uint8Array(bytes.length);for(let i=0;i<arr.length;i++)arr[i]=bytes.charCodeAt(i);
   f=await loader.parseAsync(arr.buffer,'');
  }else{
   f=await loader.loadAsync(asset.url,ev=>{
    if(ev.lengthComputable)$('loadMessage').textContent='3D 모델을 여는 중입니다… '+Math.round(100*ev.loaded/ev.total)+'%';
   });
  }
  asset.base64=null;variants.set(asset.id,f);return f;
 }
 async function load(asset){
  if(loading)return;
  if(document.body.dataset.ready===asset.id){$('load').hidden=true;return}
  loading=true;
  try{
   const resume=running,replay=replaySingle,saved=exercise?{side,clip:exercise.clip,time:current,view,shift:ctrl.target.clone().sub(prevAnchor),angle:cam.position.clone().sub(ctrl.target)}:null;
   switchPlay(false);
   $('load').hidden=false;$('loadMessage').textContent='3D 모델을 여는 중입니다…';$('retry').hidden=true;$('dismissLoad').hidden=true;document.querySelector('main').inert=true;panel.inert=true;
   let f;
   try{f=await decode(asset)}
   catch(e){
    fail(e);
    $('retry').onclick=()=>load(asset).catch(fail);
    if(saved&&root){
     $('dismissLoad').hidden=false;
     $('dismissLoad').onclick=()=>{$('load').hidden=true;switchPlay(resume&&!document.hidden)};
    }
    return
   }
   if(root){
    glow(null);spot.removeFromParent();mix.stopAllAction();mix.uncacheRoot(root);scene.remove(root);
    for(const notes of tint.values())for(const note of notes)note.lit.dispose();
    tint.clear();gesture=null;open=null;prevAnchor=null;
   }
   root=f.scene;scene.add(root);animations=new Map(f.animations.map(x=>[x.name,x]));mix=new T.AnimationMixer(root);
   open=prepare(mix.clipAction(animations.get('Bellows_Open')));
   for(const name of new Set(data.flatMap(x=>x.steps.map(st=>st.node)))){
    const item=root.getObjectByName(name);if(!item)throw Error('연결되지 않은 건반 또는 버튼 '+name);
    const notes=[];item.traverse(mesh=>{if(!mesh.isMesh)return;const original=mesh.material,lit=original.clone();
     lit.color?.set(0xf5922d);lit.emissive?.set(0xa65816);lit.emissiveIntensity=.65;notes.push({mesh,original,lit})});
    tint.set(name,notes);
   }
   root.traverse(o=>{if(o.isMesh)o.receiveShadow=true;if(o.isSkinnedMesh){o.frustumCulled=false;o.castShadow=true}});
   if(saved){
    choose(saved.side,saved.clip,saved.time,saved.view);replaySingle=replay;ctrl.target.add(saved.shift);cam.position.copy(ctrl.target).add(saved.angle);ctrl.update();
    if(resume&&!document.hidden)switchPlay(true);
    }else {
    const params=new URLSearchParams(location.search),requested=data.find(ex=>ex.clip===params.get('clip'));
    if(requested){const n=Number(params.get('step'));choose(requested.hand,requested.clip,requested.mode==='single' ? .5 : Number.isInteger(n)&&n>=1&&n<=requested.steps.length?n+.5:1.5)}
    else choose('right','Ex_C_position',4.5);
   }
   distribute(group('[data-model]'),b=>b.dataset.model===asset.id);
   $('load').hidden=true;document.querySelector('main').inert=false;panel.inert=false;
   document.body.dataset.ready=asset.id;needRender();
  }finally{loading=false}
 }
 window.addEventListener('pagehide',ev=>{
  switchPlay(false);
  if(raf){cancelAnimationFrame(raf);raf=0}
  if(ev.persisted)return;
  resizeObserver.disconnect();
  ctrl.dispose();
  if(root){glow(null);spot.removeFromParent();mix.stopAllAction();mix.uncacheRoot(root);scene.remove(root)}
  for(const notes of tint.values())for(const note of notes)note.lit.dispose();
  tint.clear();
  for(const f of variants.values())destroyScene(f.scene);
  variants.clear();
  spot.geometry.dispose();
  spot.material.dispose();
  gl.dispose();
  root=null;gesture=null;open=null;prevAnchor=null;
 });
 load(renderFiles[0]).catch(fail);
}
try{init()}catch(e){fail(e)}
