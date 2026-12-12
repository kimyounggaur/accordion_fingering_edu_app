import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const BASE='/public/assets/accordion-3d-r1/';
const $=id=>document.getElementById(id);
const canvas=$('canvas');
const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setSize(1600,1200,false);
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000,0);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.25;
const scene=new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xe6efff,0x716459,2.4));
for(const [col,intensity,pos] of [[0xfff0dd,4,[.8,.9,1.2]],[0xd6e5ff,2,[-1,.2,.9]],[0xffe1ca,2,[.2,.3,-1]]]){
 const l=new THREE.DirectionalLight(col,intensity);l.position.set(...pos);scene.add(l);
}
const camera=new THREE.PerspectiveCamera(42,4/3,.005,20);
const controls=new OrbitControls(camera,canvas);controls.enableDamping=false;
controls.addEventListener('change',()=>renderer.render(scene,camera));
let root=null,mixer=null,actions=new Map(),catalog=null,layout=null,step=0,playToken=0, originalMats=new Map(),modelVersion='',loadRun=0;
const paint=new THREE.Color(0xf27932);
function get(n){return root?.getObjectByName(n)}
function setAction(name,t){
 const a=actions.get(name);if(!a)return;
 a.enabled=true;a.paused=true;a.setEffectiveWeight(1);a.time=Math.max(0,Math.min(a.getClip().duration,t));a.play();
}
function pose(name,t,b){
 mixer?.stopAllAction();
 setAction('Bellows_Open',b);if(name&&name!=='Bellows_Open')setAction(name,t);
 mixer?.update(0);root?.updateMatrixWorld(true);
}
function handOfMesh(o){
 if(o.isSkinnedMesh){
  const hand=o.skeleton.bones.find(n=>n.name.startsWith('L_')||n.name.startsWith('R_'));
  if(hand)return hand.name[0];
 }
 for(let x=o;x;x=x.parent)if(x.name==='L_Anchor'||x.name==='R_Anchor')return x.name[0];
 return null;
}
function materials(opacityLeft,onlyHand=null,activeNode=null){
 root.traverse(o=>{
  if(!o.isMesh)return;
  if(!originalMats.has(o)){
   const material=Array.isArray(o.material)?o.material:[o.material];const base=material.map(m=>m.clone());originalMats.set(o,{base,array:Array.isArray(o.material),hand:handOfMesh(o)});
   o.material=Array.isArray(o.material)?base:base[0];
  }
  const meta=originalMats.get(o);const hand=meta.hand;
  o.visible=!hand || ($('hands').checked&&(!onlyHand||hand===onlyHand));
  for(const m of meta.base){
   if(!m.userData.initial){
    m.userData.initial=true;m.userData.color=m.color?.clone();m.userData.emissive=m.emissive?.clone();m.userData.transparent=m.transparent;m.userData.opacity=m.opacity;m.userData.depthWrite=m.depthWrite;m.userData.side=m.side;
   }
   const u=m.userData;if(m.color&&u.color)m.color.copy(u.color);if(m.emissive&&u.emissive)m.emissive.copy(u.emissive);
   const prev=m.transparent,side=m.side;m.transparent=!!u.transparent;m.opacity=u.opacity;m.depthWrite=u.depthWrite;m.side=u.side;
   if(hand==='L'&&opacityLeft){m.transparent=true;m.opacity=.39;m.depthWrite=true;m.side=THREE.FrontSide;m.forceSinglePass=true;}
   if(prev!==m.transparent||side!==m.side)m.needsUpdate=true;
   if(activeNode){
    for(let x=o;x;x=x.parent)if(x===activeNode){if(m.color)m.color.copy(paint);if(m.emissive)m.emissive.set(0x77300e);break}
   }
  }
 });
 if(root)root.traverse(o=>{if(/strap|strap_lock/i.test(o.name)&&!o.isSkinnedMesh&&o!==root)o.visible=$('straps').checked});
}
function project(p){const q=p.clone().project(camera);return [(q.x*.5+.5)*1600,(-q.y*.5+.5)*1200,q.z]}
function pos(name){return get(name)?.getWorldPosition(new THREE.Vector3())}
function fitCamera(type,goal=null){
 const node=get(type);
 if(type==='detail'&&goal){
  const obj=get(goal.node),origin=obj.getWorldPosition(new THREE.Vector3()),q=obj.getWorldQuaternion(new THREE.Quaternion());
  const contact=layout.keys.find(x=>x.node===goal.node)||layout.buttons.find(x=>x.node===goal.node);
  // Center a physical target using the actual transformed part, with same orientation as its moving panel.
  const center=origin.clone().add(new THREE.Vector3(contact?.midi!==undefined?-.105:0,0,.006).applyQuaternion(q));
  const left=goal.node.startsWith('Btn_');
  camera.fov=36;controls.target.copy(center.clone().add(new THREE.Vector3(left?.045:-.045,0,.018).applyQuaternion(q)));
  camera.position.copy(center.clone().add(new THREE.Vector3(left?.022:-.13,.035,.39).applyQuaternion(q)));camera.up.set(0,1,0);camera.lookAt(controls.target);
 } else if(node?.isCamera){
  node.updateWorldMatrix(true,false);camera.fov=node.fov;camera.near=.005;camera.far=20;camera.position.copy(node.getWorldPosition(new THREE.Vector3()));camera.quaternion.copy(node.getWorldQuaternion(new THREE.Quaternion()));camera.up.copy(new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion));controls.target.copy(camera.position).add(new THREE.Vector3(0,0,-.65).applyQuaternion(camera.quaternion));
 }else{
  camera.fov=42;camera.position.set(0,.25,.98);camera.up.set(0,1,0);controls.target.set(0,-.02,0);camera.lookAt(controls.target);
 }
 camera.aspect=4/3;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
 // Full player exposure: retain the camera sight direction, but center and
 // retreat until the actual visible scene bounds reach the 5% safe margin.
 if(type==='Cam_Player' || type==='Cam_Audience'){
   const box=new THREE.Box3().makeEmpty();
   root.traverse(o=>{
     if(!o.isMesh||!o.visible)return;
     if(o.isSkinnedMesh){o.computeBoundingBox();box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));}
     else {if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}
   });
   if(!box.isEmpty()){
    const center=box.getCenter(new THREE.Vector3()),forward=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
    let dist=Math.max(.42,camera.position.distanceTo(center));
    for(let i=0;i<10;i++){
     camera.position.copy(center).addScaledVector(forward,-dist);controls.target.copy(center);camera.updateMatrixWorld(true);
     const corners=[];
     for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])corners.push(new THREE.Vector3(x,y,z).project(camera));
     if(corners.every(p=>Math.abs(p.x)<=.88&&Math.abs(p.y)<=.76&&p.z>=-1&&p.z<=1))break;
     dist*=1.16;
    }
   }
 }

}
function drawView(reset=true){
 if(!root)return;
 pose($('clip').value,Number($('t').value),Number($('bellows').value));
 materials($('leftAlpha').checked);
 if(reset)fitCamera($('camera').value);renderer.render(scene,camera);
 $('timeText').value=Number($('t').value).toFixed(2)+' s';
 $('details').textContent=modelVersion+' · '+actions.size+' 클립 · '+renderer.info.render.triangles+' triangles · '+renderer.info.render.calls+' draw calls';
}
async function loadModel(file){
 const run=++loadRun;
 const model=await new GLTFLoader().loadAsync(BASE+'glb/'+file+'.glb');
 if(run!==loadRun)return;
 if(root){mixer?.stopAllAction();mixer?.uncacheRoot(root);scene.remove(root);root.traverse(o=>{if(o.isMesh){o.geometry.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m.dispose());}});}
 root=model.scene;originalMats.clear();scene.add(root);mixer=new THREE.AnimationMixer(root);actions=new Map();
 for(const c of model.animations){const a=mixer.clipAction(c);a.setLoop(THREE.LoopOnce,1);a.paused=true;a.clampWhenFinished=true;actions.set(c.name,a)}
 modelVersion=file;
 $('clip').replaceChildren(new Option('기본 자세',''));for(const c of model.animations)$('clip').append(new Option(c.name,c.name));
 $('t').max=10;$('t').value=0;$('message').textContent='검수 대기 · '+modelVersion;
 drawView();
 return [...actions.keys()];
}
$('model').onchange=()=>loadModel($('model').value).catch(e=>$('message').textContent=e.message);
$('clip').onchange=()=>{const d=actions.get($('clip').value)?.getClip().duration||1;$('t').max=d;$('t').value=Math.min(d,1.5);drawView();};
for(const id of ['t','bellows','camera','leftAlpha','hands','straps'])$(id).oninput=()=>drawView();
for(const [id,d] of [['previous',-1],['next',1]])$(id).onclick=()=>{const x=Number($('t').value);$('t').value=Math.min(Number($('t').max),Math.max(0,Math.floor(x)+d+.5));drawView()};
$('play').onclick=()=>{const token=++playToken,st=performance.now(),t=Number($('t').value);let tick=(ms)=>{if(token!==playToken)return;const x=t+(ms-st)/1000;$('t').value=Math.min(x,Number($('t').max));drawView(false);if(x<Number($('t').max))requestAnimationFrame(tick)};requestAnimationFrame(tick)};
function capture(goal,ex,mode){
 pose(ex.clip,mode==='player'?1.5:goal.n+.5,.35);const n=get(goal.node);
 if(!n)throw Error('missing node '+goal.node);
 materials(ex.hand==='left',ex.hand==='left'?'L':'R',n);
 fitCamera(mode==='player'?'Cam_Player':'detail',goal);renderer.render(scene,camera);
 const c=document.createElement('canvas');c.width=1600;c.height=1200;const cx=c.getContext('2d');cx.drawImage(canvas,0,0);
 const pad=pos((ex.hand==='left'?'L_':'R_')+['thumb','index-finger','middle-finger','ring-finger','pinky-finger'][goal.finger-1]+'-pad');
 const pp=pad?project(pad):null;
 if(ex.hand==='left'){
   const cp=project(n.localToWorld(new THREE.Vector3(0,0,.009)));
   if(cp[0]>0&&cp[0]<1600&&cp[1]>0&&cp[1]<1200&&cp[2]<1){
    cx.beginPath();cx.arc(cp[0],cp[1],26,0,Math.PI*2);cx.strokeStyle='#fff';cx.lineWidth=9;cx.stroke();
    cx.beginPath();cx.arc(cp[0],cp[1],26,0,Math.PI*2);cx.strokeStyle='#f97330';cx.lineWidth=5;cx.stroke();
   }
 }
 if(pp&&pp[0]>0&&pp[0]<1600&&pp[1]>0&&pp[1]<1200&&pp[2]<1){
  const x=Math.max(75,Math.min(1520,pp[0]+(ex.hand==='left'?85:-85))),y=Math.max(140,Math.min(1030,pp[1]-70));
  cx.lineWidth=8;cx.strokeStyle='#f97330';cx.beginPath();cx.moveTo(pp[0],pp[1]);cx.lineTo(x,y);cx.stroke();
  cx.fillStyle='#f97330';cx.beginPath();cx.arc(x,y,39,0,Math.PI*2);cx.fill();cx.strokeStyle='#fff';cx.lineWidth=4;cx.stroke();cx.fillStyle='white';cx.textAlign='center';cx.textBaseline='middle';cx.font='bold 42px sans-serif';cx.fillText(String(goal.finger),x,y+1);
 }
 cx.fillStyle='#14233de6';cx.beginPath();cx.roundRect(32,32,1536,115,18);cx.fill();
 cx.fillStyle='#fff';cx.font='bold 33px sans-serif';cx.textBaseline='top';cx.textAlign='left';cx.fillText(ex.name_ko+'  ·  '+goal.n+' / '+ex.steps.length,60,50);
 cx.fillStyle='#ffba8a';cx.font='28px sans-serif';cx.fillText(goal.sound+' · '+goal.solfege+' · '+(ex.hand==='left'?'왼손':'오른손')+' '+goal.finger+'번  ·  검수용',60,99);
 return c.toDataURL('image/png').split(',')[1];
}
window.qa={
 loadModel, capture,
 playClips(){
  const results=[];
  for(const [name,a] of actions){
   try{pose(name,a.getClip().duration*.5,.4);materials(false);fitCamera('Cam_Audience');renderer.render(scene,camera);results.push({clip:name,status:'loaded',drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles})}
   catch(e){results.push({clip:name,status:'error',reason:e.message})}
  }return results;
 },
 screenshotBody(){pose('',0,.35);materials(false);fitCamera('Cam_Audience');renderer.render(scene,camera);return canvas.toDataURL('image/png').split(',')[1];}
};
Promise.all([fetch('/data/accordion_layout.json').then(r=>r.json()),fetch('/data/accordion_exercises.json').then(r=>r.json())]).then(async([l,e])=>{
 layout=l;catalog=e.exercises;
 if(!new URLSearchParams(location.search).has('manual')) await loadModel($('model').value);
 window.qaReady=true;
}).catch(e=>{window.qaError=e.message;$('message').textContent=e.message;});
