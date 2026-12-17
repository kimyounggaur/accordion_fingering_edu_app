/**
 * Native R3 GLB view for the established single-note lesson player.
 * Each active hand is sampled at a time in its original baked clip. R3
 * treble / bass / bellows tracks have disjoint targets; no cross-fading,
 * translation, IK, substitute fingering or generated key presses are used.
 * Unsupported requests stay in the original schematic view.
 */
// @ts-ignore — exact locally vendored runtime, aliased by the application build.
import * as THREE from "three";
// @ts-ignore — exact locally vendored runtime, aliased by the application build.
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Note } from "./music";
import { resolveR3, type R3Selection } from "./r3-mapping";

export type R3Status = "ready" | "loading" | "unsupported" | "error" | "disabled";
export type R3Material = "skin" | "clay";
type ViewOptions = {
  material?: R3Material;
  onStatus?: (state: R3Status, message?: string) => void;
};
type Request = {
  note: Note;
  ms: number;
  spread: number;
  zoom: string;
  front: boolean;
  reduced: boolean;
};
type Side = "right" | "left";
type Model = {
  root: any;
  mixer: any;
  clips: Map<string, any>;
  bellows: any;
  motions: Record<Side, { name: string; action: any } | null>;
  material: R3Material;
  colors: Map<string, Array<{ mesh: any; original: any; lit: any }>>;
  illuminated: Set<string>;
  closedBassX: number;
};

const MODEL_PATHS: Record<R3Material, string> = {
  skin: "./assets/r3/accordion_hands_light.glb",
  clay: "./assets/r3/accordion_hands_light_clay.glb",
};
const clamp = (x: number, lo = 0, hi = 1) =>
  Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sideTypes: Side[] = ["right", "left"];
const supportedMessage = "3D · R3 원본 운지";
const unsupportedMessage = "이 운지는 기존 SVG로 표시합니다. 검증된 R3 운지와 건반·손가락이 모두 일치할 때 3D를 사용합니다.";

function destroyMaterials(root: any) {
  const geometries = new Set<any>(), materials = new Set<any>(), textures = new Set<any>(), skeletons = new Set<any>();
  root?.traverse((object: any) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.skeleton) skeletons.add(object.skeleton);
    for (const material of [object.material].flat()) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material)) {
        if ((value as any)?.isTexture) textures.add(value);
      }
    }
  });
  for (const g of geometries) g.dispose();
  for (const s of skeletons) s.dispose?.();
  for (const m of materials) m.dispose();
  const closed = new Set<any>();
  for (const t of textures) {
    t.dispose();
    const bitmap = t.source?.data;
    if (bitmap?.close && !closed.has(bitmap)) {
      closed.add(bitmap);
      bitmap.close();
    }
  }
}

/**
 * Create a lazy renderer in a separate host next to the SVG. The caller keeps
 * the SVG visible unless the state callback says "ready". No GPU or network
 * work starts until a supported note is requested and the view is enabled.
 */
export function createR3View(host: HTMLElement, options: ViewOptions = {}) {
  let enabled = true;
  let disposed = false;
  let contextLost = false;
  let material: R3Material = options.material ?? "skin";
  let state: R3Status | undefined;
  let detail = "";
  let current: Request | undefined;
  let currentSelection: R3Selection | null = null;
  let generation = 0;
  let pending: R3Material | undefined;
  let failed: R3Material | undefined;
  let renderer: any;
  let scene: any;
  let camera: any;
  let canvas: HTMLCanvasElement | undefined;
  let model: Model | undefined;
  let lastRender = "";
  let resize: ResizeObserver | undefined;
  let viewportWidth = 0, viewportHeight = 0, dpr = 1;
  host.hidden = true;
  Object.assign(host.style, {position:"absolute", inset:"0", width:"100%", height:"100%", overflow:"hidden"});
  host.setAttribute("role","img");
  host.setAttribute("aria-label","R3 아코디언 실제 손 모델 및 운지 동작");

  function status(next: R3Status, message = "") {
    host.hidden = next !== "ready";
    host.dataset.r3State = next;
    if (next !== state || message !== detail) {
      state = next;
      detail = message;
      options.onStatus?.(next, message);
    }
  }
  function failedView(error: unknown) {
    if (disposed) return;
    failed = material;
    lastRender = "";
    status("error", "3D 모델을 열지 못해 SVG로 표시합니다.");
    console.warn("R3 3D render unavailable", error);
  }
  function contextLostHandler(e: Event) {
    e.preventDefault();
    contextLost = true;
    lastRender = "";
    status("error", "3D 그래픽 연결이 끊겨 SVG로 표시합니다.");
  }
  function contextRestoredHandler() {
    contextLost = false;
    failed = undefined;
    lastRender = "";
    if (!disposed) renderCurrent();
  }

  function init() {
    if (renderer) return;
    canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {display:"block", width:"100%", height:"100%"});
    canvas.addEventListener("webglcontextlost", contextLostHandler);
    canvas.addEventListener("webglcontextrestored", contextRestoredHandler);
    renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: true, powerPreference: "low-power",
    });
    renderer.setClearColor(0,0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.13;
    // The mobile scene is rendered only on a state change, with one shadow
    // caster and a moderate shadow map. All other lamps are fill lights.
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-.5, .5, .3, -.3, .005, 6);
    scene.add(new THREE.HemisphereLight(0xf5f9fa, 0x827069, 1.24));
    const lamps = [
      [-.7,.8,1,0xffe9d6,1.94],
      [.7,.45,.84,0xdceeff,.99],
      [.3,.7,-.45,0xf6fff5,1.95],
      [0,-.55,.4,0xfce7c5,.62],
    ];
    for (const [x,y,z,color,intensity] of lamps) {
      const lamp = new THREE.DirectionalLight(color,intensity);
      lamp.position.set(x,y,z);
      if (x < 0) {
        lamp.castShadow = true;
        Object.assign(lamp.shadow.camera, {left:-.72,right:.72,bottom:-.60,top:.60,near:.12,far:3.5});
        lamp.shadow.mapSize.set(1024,1024);
        lamp.shadow.normalBias = .00029;
        lamp.shadow.bias = -.00003;
        lamp.shadow.camera.updateProjectionMatrix();
      }
      scene.add(lamp);
    }
    host.append(canvas);
    if (typeof ResizeObserver !== "undefined") {
      resize = new ResizeObserver(() => {
        // ResizeObserver can run when SVG is visible and the WebGL host is
        // hidden. Don't flip visibility until a supported request is ready.
        lastRender = "";
        if (!disposed && state === "ready") renderCurrent();
      });
      resize.observe(host.parentElement ?? host);
    } else window.addEventListener("resize", onResize);
  }
  function onResize() {
    lastRender = "";
    if (!disposed && state === "ready") renderCurrent();
  }
  const prepare = (mixer: any, clip: any) => {
    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.paused = true;
    return action.play();
  };
  function removeModel() {
    if (!model) return;
    for (const entries of model.colors.values()) for (const {mesh, original, lit} of entries) {
      mesh.material = original;
      for (const clone of [lit].flat()) clone.dispose();
    }
    model.mixer.stopAllAction();
    model.mixer.uncacheRoot(model.root);
    scene?.remove(model.root);
    destroyMaterials(model.root);
    model = undefined;
    lastRender = "";
  }
  function validateAndInstall(gltf: any, variant: R3Material) {
    const root = gltf.scene;
    if (!root || !gltf.animations || gltf.asset?.extras?.revision !== "accordion-3d-r3") {
      throw new Error("R3 모델 메타데이터 불일치");
    }
    const clips = new Map<string, any>(gltf.animations.map((a: any) => [a.name, a]));
    const open = clips.get("Bellows_Open");
    if (!open || !root.getObjectByName("Hand_R") || !root.getObjectByName("Hand_L")) {
      throw new Error("R3 손 또는 주름통 트랙을 찾을 수 없습니다");
    }
    // Refuse unrelated or overlapping animated properties on the actual
    // imported asset. GLTFLoader expands Hand_* weight tracks to primitive
    // names; those prefixes remain on the appropriate side.
    if (open.tracks.some((t: any) => !t.name.startsWith("Bellows_"))) {
      throw new Error("R3 주름통 트랙의 범위가 올바르지 않습니다");
    }
    for (const [name, clip] of clips) {
      if (!name.startsWith("Ex_")) continue;
      const left = name.startsWith("Ex_LH_");
      const allowed = left ? /^(L_|Btn_|Hand_L(?:[_.]|$))/ : /^(R_|Key_|Hand_R(?:[_.]|$))/;
      if (clip.tracks.some((t: any) => !allowed.test(t.name))) {
        throw new Error("R3 운지 트랙의 손 영역이 올바르지 않습니다: " + name);
      }
    }
    removeModel();
    root.traverse((object: any) => {
      if (object.isMesh) object.receiveShadow = true;
      if (object.isSkinnedMesh && object.name !== "BellowsSkin") {
        object.frustumCulled = false;
        object.castShadow = true;
      }
    });
    scene.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const bellows = prepare(mixer, open);
    bellows.time = 0;
    mixer.update(0);
    root.updateMatrixWorld(true);
    model = {
      root, mixer, clips, bellows, motions:{right:null,left:null},
      material:variant, colors:new Map(), illuminated:new Set(),
      closedBassX:root.getObjectByName("Bass").getWorldPosition(vec()).x,
    };
    lastRender = "";
  }
  async function load(variant: R3Material) {
    if (pending === variant || failed === variant) return;
    const token = ++generation;
    pending = variant;
    status("loading","R3 3D 모델 불러오는 중…");
    let parsed: any;
    try {
      init();
      parsed = await new GLTFLoader().loadAsync(new URL(MODEL_PATHS[variant], document.baseURI).href);
      if (disposed || token !== generation) {
        destroyMaterials(parsed.scene);
        return;
      }
      validateAndInstall(parsed, variant);
      parsed = null;
      failed = undefined;
    } catch (error) {
      if (parsed?.scene && parsed.scene !== model?.root) destroyMaterials(parsed.scene);
      if (!disposed && token === generation) failedView(error);
    } finally {
      if (!disposed && token === generation) {
        pending = undefined;
        renderCurrent();
      }
    }
  }

  function pose(m: Model, selection: R3Selection, request: Request) {
    const slots = m.motions;
    // When either clip changes, stop its action first (restores original
    // bindings); start the replacement only after both old actions stopped.
    for (const side of sideTypes) {
      if (slots[side] && slots[side]!.name !== selection[side]?.clip) {
        slots[side]!.action.stop();
        slots[side] = null;
      }
    }
    for (const side of sideTypes) {
      const pick = selection[side];
      if (!pick) continue;
      if (!slots[side]) {
        const clip = m.clips.get(pick.clip);
        if (!clip || !m.root.getObjectByName(pick.node))
          throw new Error("R3 원본 운지 트랙을 찾을 수 없습니다");
        slots[side] = {name:pick.clip,action:prepare(m.mixer,clip)};
      }
      const ms = request.reduced ? (request.ms < 350 ? 0 : request.ms < 800 ? 500 : 980) : request.ms;
      slots[side]!.action.time = clamp(pick.timeAt(ms),0,slots[side]!.action.getClip().duration);
    }
    m.bellows.time = clamp(request.spread) * m.bellows.getClip().duration;
    m.mixer.update(0);
    m.root.updateMatrixWorld(true);
  }

  function highlight(m: Model, selection: R3Selection) {
    const targets = new Set(sideTypes.map(side => selection[side]?.node).filter((x): x is string => !!x));
    for (const previous of m.illuminated) {
      if (!targets.has(previous)) {
        m.colors.get(previous)?.forEach(e=> e.mesh.material = e.original);
        m.illuminated.delete(previous);
      }
    }
    for (const goal of targets) {
      if (m.illuminated.has(goal)) continue;
      if (!m.colors.has(goal)) {
        const entries:Array<{mesh:any;original:any;lit:any}> = [];
        const color = goal.startsWith("Btn_") ? 0x53b3a2 : 0x6b9af0;
        m.root.getObjectByName(goal)?.traverse((mesh:any)=>{
          if (!mesh.isMesh || !mesh.material) return;
          const original = mesh.material;
          const shade = (base:any)=>{
            const lit=base.clone();
            lit.color?.set(color);
            lit.emissive?.set(color);
            if ("emissiveIntensity" in lit) lit.emissiveIntensity=.22;
            return lit;
          };
          const lit = Array.isArray(original) ? original.map(shade) : shade(original);
          entries.push({mesh,original,lit});
        });
        m.colors.set(goal,entries);
      }
      m.colors.get(goal)?.forEach(e=>e.mesh.material=e.lit);
      m.illuminated.add(goal);
    }
  }

  function cameraFor(m: Model, request: Request, w: number, h: number) {
    const asp = w/h;
    let center: any, orient: any, vertical: number;
    const base = m.root.getObjectByName("Bass");
    if (request.zoom === "right" || request.zoom === "left") {
      const right = request.zoom === "right", tag = right ? "R" : "L";
      const joint = m.root.getObjectByName(tag+"_middle-finger-phalanx-proximal");
      const wrist = m.root.getObjectByName(tag+"_wrist");
      center = joint.getWorldPosition(vec());
      if (right) {
        center.x = -.236;
        center.z = .102;
        center.y = THREE.MathUtils.lerp(center.y, wrist.getWorldPosition(vec()).y, .22);
        orient = vec(.52,-.17,1);
        vertical = Math.max(.218,.286/asp);
      } else {
        base.worldToLocal(center);
        center.x = .095;
        center.y = .42*center.y-.003;
        center.z = .113;
        base.localToWorld(center);
        orient = vec(-.46,-.17,1);
        vertical = Math.max(.214,.245/asp);
      }
    } else {
      const dx = base.getWorldPosition(vec()).x - m.closedBassX;
      center = vec(-.065 + dx*.5, .015, .065);
      orient = vec(.025,.045,1);
      vertical = Math.max(.62,(.91+Math.abs(dx)) / asp);
    }
    camera.left = -vertical*asp/2;
    camera.right = vertical*asp/2;
    camera.top = vertical/2;
    camera.bottom = -vertical/2;
    camera.position.copy(center).addScaledVector(orient.normalize(),1.6);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    // +Z gives the front-facing educational view. Reverse the horizontal
    // presentation for the player's perspective (matching the SVG toggle);
    // this is a display transform and does not alter hand or key geometry.
    canvas!.style.transform = request.front ? "" : "scaleX(-1)";
  }

  function renderCurrent() {
    if (disposed || !current) return;
    if (!enabled) { status("disabled","SVG 운지 예시"); return; }
    if (contextLost) { status("error","3D 그래픽 연결이 끊겨 SVG로 표시합니다."); return; }
    const selection = currentSelection;
    if (!selection) { status("unsupported",unsupportedMessage); return; }
    if (failed === material) { status("error","3D 모델을 열지 못해 SVG로 표시합니다."); return; }
    if (!model || model.material !== material) {
      if (pending === material) status("loading","R3 3D 모델 불러오는 중…");
      else void load(material);
      return;
    }
    try {
      // Host is hidden during loading; parent dimensions are stable because
      // the host and original SVG are both positioned absolutely.
      const parent = host.parentElement ?? host;
      const w = Math.round(parent.clientWidth), h = Math.round(parent.clientHeight);
      if (!(w > 0 && h > 0)) return;
      const ratio = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,1.5);
      if (viewportWidth !== w || viewportHeight !== h || dpr !== ratio) {
        dpr = ratio; viewportWidth = w; viewportHeight = h;
        renderer.setPixelRatio(ratio);
        renderer.setSize(w,h,false);
        lastRender = "";
      }
      const request = current;
      const key = [
        selection.right?.clip,selection.right?.step,selection.left?.clip,selection.left?.step,
        request.ms,request.spread,request.zoom,request.front,request.reduced,model.material,
      ].join(":");
      if (lastRender !== key) {
        pose(model,selection,request);
        highlight(model,selection);
        cameraFor(model,request,w,h);
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene,camera);
        lastRender = key;
      }
      status("ready",supportedMessage);
    } catch (error) { failedView(error); }
  }

  return {
    paint(note: Note, time: number, spread: number, zoom: string, front: boolean, reduced: boolean) {
      if (disposed) return;
      const changed = current?.note !== note;
      current = {note,ms:clamp(time,0,980),spread:clamp(spread),zoom,front,reduced};
      if (changed) currentSelection = resolveR3(note);
      renderCurrent();
    },
    setEnabled(next: boolean) {
      if (disposed) return;
      const retry = !enabled && next;
      enabled = next;
      if (retry) failed = undefined;
      lastRender = "";
      renderCurrent();
      if (!current && !enabled) status("disabled","SVG 운지 예시");
    },
    setMaterial(next: R3Material) {
      if (disposed || !MODEL_PATHS[next]) return;
      const changed = next !== material;
      material = next;
      failed = undefined;
      if (changed) {
        generation++;
        pending = undefined;
        lastRender = "";
      }
      renderCurrent();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      generation++;
      resize?.disconnect();
      window.removeEventListener("resize",onResize);
      removeModel();
      renderer?.dispose();
      canvas?.removeEventListener("webglcontextlost",contextLostHandler);
      canvas?.removeEventListener("webglcontextrestored",contextRestoredHandler);
      canvas?.remove();
      host.hidden = true;
    },
  };
}
