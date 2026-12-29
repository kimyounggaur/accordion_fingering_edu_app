/**
 * Native R4 GLB view for the established single-note lesson player.
 * Each active hand is sampled at a time in its original baked clip. R4
 * treble / bass / bellows tracks have disjoint targets; no IK, substitute
 * fingering or generated key presses are used. During the first 100 ms of a
 * step, where the clip waits at its start, the hand travels there from the
 * pose it had. Unsupported requests stay in the original schematic view.
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { meshoptDecoder } from "./meshopt";
import { closeLight, dressHands, type CloseLight, type HandLook } from "./r3-hands";
import type { Note } from "./music";
import { resolveR4, r4Presses, type R3Selection, type R3Slice } from "./r3-mapping";
import manifest from "../assets/r3/r4-manifest.json";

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
type ColorEntry = {
  mesh: THREE.Object3D;
  original: THREE.Material | THREE.Material[];
  lit: THREE.Material | THREE.Material[];
};
type Motion = { slice: R3Slice; action: THREE.AnimationAction };
/** A hand on its way from the last step to the next one. */
type Journey = {
  slice?: R3Slice; // the step it leaves, or undefined for a hand at rest
  action?: THREE.AnimationAction;
  time: number; // clip time when it left
  hop: number; // height of the arc above the keys or buttons (m)
  u: number; // 0 at the last pose, 1 at the next one
};
type Model = {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  bellows: THREE.AnimationAction;
  motions: Record<Side, Motion | null>;
  journeys: Record<Side, Journey | null>;
  copies: Map<string, THREE.AnimationClip>;
  shown: R3Selection | null;
  material: R3Material;
  colors: Map<string, ColorEntry[]>;
  illuminated: Set<string>;
  closedBassX: number;
  look: HandLook | null;
};

// The public folder and filenames stay stable. A new digest must bypass any
// stale R3 asset a returning student has in the browser cache.
function modelPath(name: keyof typeof manifest.sha256) {
  return "./assets/r3/" + name + "?v=" + manifest.sha256[name].slice(0, 16);
}
// The skin model uses the two realistic hands by default. `?hands=old` shows
// the previous hands for comparison. The original R3 GLB stays byte-locked
// (tests/r3-mapping.mjs) and is kept on disk for that reason.
const oldHands = typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("hands") === "old";
// The realistic hands wear the skin or plain grey in one file.
const MODEL_PATHS: Record<R3Material, string> = {
  skin: modelPath(oldHands ? "accordion_hands_light.glb" : "accordion_hands_realistic_right.glb"),
  clay: modelPath(oldHands ? "accordion_hands_light_clay.glb" : "accordion_hands_realistic_right.glb"),
};
const localFile = (variant: R3Material) => (oldHands ? variant : "skin");
// Part of a step (ms) in which a hand travels. Every clip waits at its start for this long.
const TRAVEL = 100;
// Fingertip joints, indexed by R4 finger number (1 thumb … 5 pinky).
const FINGERS = ["", "thumb", "index-finger", "middle-finger", "ring-finger", "pinky-finger"];
const tipJoint = (hand: "R" | "L", finger = 3) => `${hand}_${FINGERS[finger] || FINGERS[3]}-phalanx-distal`;
const clamp = (x: number, lo = 0, hi = 1) =>
  Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const letter = (side: Side) => (side === "right" ? "R" : "L");
const sideTypes: Side[] = ["right", "left"];
const supportedMessage = "3D · R4 운지";
const unsupportedMessage = "이 조합의 3D 동작이 없어 운지 도식으로 표시합니다.";

function isTexture(value: unknown): value is THREE.Texture {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { isTexture?: unknown }).isTexture === true
  );
}

function destroyMaterials(root: THREE.Object3D | undefined) {
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>(),
    textures = new Set<THREE.Texture>(),
    skeletons = new Set<THREE.Skeleton>();
  root?.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.skeleton) skeletons.add(object.skeleton);
    for (const material of [object.material].flat()) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material)) {
        if (isTexture(value)) textures.add(value);
      }
    }
  });
  for (const g of geometries) g.dispose();
  for (const s of skeletons) s.dispose?.();
  for (const m of materials) m.dispose();
  const closed = new Set<THREE.CloseableBitmap>();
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
  let renderedSelection: R3Selection | null = null;
  let generation = 0;
  let pending: R3Material | undefined;
  let failed: R3Material | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  let scene: THREE.Scene | undefined;
  let camera: THREE.OrthographicCamera | undefined;
  let keyLight: THREE.DirectionalLight | undefined;
  let nearLight: CloseLight | undefined;
  let canvas: HTMLCanvasElement | undefined;
  const bassGuide = document.createElement("span");
  bassGuide.className = "bass-guide";
  bassGuide.setAttribute("aria-hidden", "true");
  bassGuide.hidden = true;
  let model: Model | undefined;
  const localBuffers = new Map<string, ArrayBuffer>();
  let lastRender = "";
  let resize: ResizeObserver | undefined;
  let viewportWidth = 0, viewportHeight = 0, dpr = 1;
  host.hidden = true;
  Object.assign(host.style, {position:"absolute", inset:"0", width:"100%", height:"100%", overflow:"hidden"});
  host.setAttribute("role","img");
  host.setAttribute("aria-label","R4 아코디언 실제 손 모델 및 운지 동작");

  function status(next: R3Status, message = "") {
    host.hidden = next !== "ready";
    host.dataset.r3State = next;
    if (next !== "ready" && renderedSelection) {
      renderedSelection = null;
      for (const side of sideTypes) {
        delete host.dataset[side + "Node"];
        delete host.dataset[side + "Clip"];
        delete host.dataset[side + "Finger"];
      }
    }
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
    console.warn("R4 3D render unavailable", error);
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
    // This listener runs before the renderer's own one, which rebuilds the
    // WebGL state. Draw after it.
    setTimeout(() => {
      if (disposed || contextLost) return;
      model?.look?.relight();
      lastRender = "";
      renderCurrent();
    });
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
        keyLight = lamp;
        nearLight = closeLight(lamp);
        nearLight.light.visible = false;
        scene.add(nearLight.light);
      }
      scene.add(lamp);
    }
    host.append(canvas, bassGuide);
    const canRerenderOnResize = () =>
      !disposed &&
      (state === "ready" || (state === "loading" && !pending && model?.material === material));
    if (typeof ResizeObserver !== "undefined") {
      resize = new ResizeObserver(() => {
        // ResizeObserver can run when SVG is visible and the WebGL host is
        // hidden. Don't flip visibility until a supported request is ready.
        lastRender = "";
        if (canRerenderOnResize()) renderCurrent();
      });
      resize.observe(host.parentElement ?? host);
    } else window.addEventListener("resize", onResize);
  }
  function onResize() {
    lastRender = "";
    if (!disposed && (state === "ready" || (state === "loading" && !pending && model?.material === material))) {
      renderCurrent();
    }
  }
  const prepare = (mixer: THREE.AnimationMixer, clip: THREE.AnimationClip) => {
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
    model.look?.dispose();
    scene?.remove(model.root);
    destroyMaterials(model.root);
    model = undefined;
    lastRender = "";
  }
  function validateAndInstall(gltf: GLTF, variant: R3Material) {
    const root = gltf.scene;
    if (!root || !gltf.animations || gltf.asset?.extras?.revision !== "accordion-3d-r4") {
      throw new Error("R4 모델 메타데이터 불일치");
    }
    const clips = new Map<string, THREE.AnimationClip>(
      gltf.animations.map((a) => [a.name, a] as const),
    );
    const open = clips.get("Bellows_Open");
    const bass = root.getObjectByName("Bass");
    if (!open || !bass || !root.getObjectByName("Hand_R") || !root.getObjectByName("Hand_L")) {
      throw new Error("R4 손 또는 주름통 트랙을 찾을 수 없습니다");
    }
    // Refuse unrelated or overlapping animated properties on the actual
    // imported asset. GLTFLoader expands Hand_* weight tracks to primitive
    // names; those prefixes remain on the appropriate side.
    if (open.tracks.some((t) => !t.name.startsWith("Bellows_"))) {
      throw new Error("R4 주름통 트랙의 범위가 올바르지 않습니다");
    }
    for (const [name, clip] of clips) {
      if (!name.startsWith("Ex_") && !name.startsWith("R4_")) continue;
      const left = name.startsWith("Ex_LH_") || name.startsWith("R4_Btn_");
      const allowed = left ? /^(L_|Btn_|Hand_L(?:[_.]|$))/ : /^(R_|Key_|Hand_R(?:[_.]|$))/;
      if (clip.tracks.some((t) => !allowed.test(t.name))) {
        throw new Error("R4 운지 트랙의 손 영역이 올바르지 않습니다: " + name);
      }
    }
    for (const press of r4Presses) {
      const clip = clips.get(press.clip);
      if (!clip || !clip.tracks.some((t) => t.name.startsWith(press.node + "."))) {
        throw new Error("R4 운지 대상이 일치하지 않습니다: " + press.clip);
      }
    }
    removeModel();
    root.traverse((object) => {
      if (object.isMesh) object.receiveShadow = true;
      if (object.isSkinnedMesh && object.name !== "BellowsSkin") {
        object.frustumCulled = false;
        object.castShadow = true;
      }
    });
    const look = dressHands(root, renderer!);
    look?.setClay(variant === "clay");
    keyLight!.visible = !look;
    nearLight!.light.visible = !!look;
    scene!.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const bellows = prepare(mixer, open);
    bellows.time = 0;
    mixer.update(0);
    root.updateMatrixWorld(true);
    model = {
      root, mixer, clips, bellows, motions:{right:null,left:null},
      journeys:{right:null,left:null}, copies:new Map(), shown:null,
      material:variant, colors:new Map(), illuminated:new Set(),
      closedBassX:bass.getWorldPosition(vec()).x, look,
    };
    lastRender = "";
  }
  async function load(variant: R3Material) {
    if (pending === variant || failed === variant) return;
    const token = ++generation;
    pending = variant;
    status("loading","R4 3D 모델 불러오는 중…");
    let parsed: GLTF | null = null;
    try {
      init();
      const loader = new GLTFLoader().setMeshoptDecoder(await meshoptDecoder());
      const file = localFile(variant), cachedLocal = localBuffers.get(file);
      const localEl = !cachedLocal ? document.getElementById("local-" + file) : null;
      if (cachedLocal) {
        parsed = await loader.parseAsync(cachedLocal, "");
      } else if (localEl?.textContent) {
        const decoded = atob(localEl.textContent);
        const bytes = new Uint8Array(decoded.length);
        for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i);
        localBuffers.set(file, bytes.buffer);
        localEl.remove();
        parsed = await loader.parseAsync(bytes.buffer, "");
      } else {
        parsed = await loader.loadAsync(new URL(MODEL_PATHS[variant], document.baseURI).href);
      }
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

  const offsetNode = (m: Model, side: Side) => m.root.getObjectByName(letter(side) + "_Offset");
  /** Place along the keyboard or the button board (mm). A resting hand waits in the middle of it. */
  function placeOf(m: Model, side: Side, slice?: R3Slice) {
    const part = slice && m.root.getObjectByName(slice.node);
    if (!part) return side === "right" ? 150 : 0;
    return 1000 * (side === "right" ? part.getWorldPosition(vec()).y : part.position.y);
  }
  function arrive(m: Model, side: Side) {
    if (!m.journeys[side]) return;
    m.journeys[side]!.action?.stop();
    m.journeys[side] = null;
    m.motions[side]?.action.setEffectiveWeight(1);
    offsetNode(m, side)!.position.z = 0;
  }
  /** Give one hand its next clip. With travel, remember the pose that it leaves. */
  function depart(m: Model, side: Side, next: R3Slice | undefined, travel: boolean) {
    arrive(m, side);
    const last = m.motions[side], time = last?.action.time ?? 0;
    // When the clip changes, stop its action first (restores original bindings).
    if (last && last.slice.clip !== next?.clip) {
      last.action.stop();
      m.motions[side] = null;
    }
    if (next) {
      const clip = m.clips.get(next.clip);
      if (!clip || !m.root.getObjectByName(next.node))
        throw new Error("R4 원본 운지 트랙을 찾을 수 없습니다");
      m.motions[side] = { slice: next, action: m.motions[side]?.action ?? prepare(m.mixer, clip) };
    }
    if (!travel || (!last && !next) || !offsetNode(m, side)) return;
    if (last && next && last.slice.clip === next.clip) {
      if (Math.abs(time - next.timeAt(0)) < 1e-3) return; // a course runs on without a gap
      if (last.slice === next && next.clip.startsWith("R4_") && time >= next.timeAt(980) - 1e-3) return; // back at its start
    }
    let action: THREE.AnimationAction | undefined;
    if (last) {
      // One clip cannot play at two times. The pose that is left plays in a copy.
      const name = last.slice.clip;
      if (!m.copies.has(name)) m.copies.set(name, m.clips.get(name)!.clone());
      action = prepare(m.mixer, m.copies.get(name)!);
    }
    const far = Math.abs(placeOf(m, side, last?.slice) - placeOf(m, side, next)) + (last && next ? 4 : 0);
    const black = [last?.slice, next].some((slice) => /^Key_.s/.test(slice?.node ?? ""));
    m.journeys[side] = {
      slice: last?.slice, action, time,
      hop: far > 6 ? Math.min(11, Math.max(black ? 7 : 2, far / 6)) / 1000 : 0,
      u: 0,
    };
  }

  function pose(m: Model, selection: R3Selection, request: Request) {
    const way = request.reduced ? 1 : clamp(request.ms / TRAVEL);
    if (m.shown !== selection) {
      for (const side of sideTypes) depart(m, side, selection[side], way < 1 && !!m.look && !!m.shown);
      m.shown = selection;
    }
    for (const side of sideTypes) {
      const motion = m.motions[side], journey = m.journeys[side];
      if (motion) {
        const ms = request.reduced ? (request.ms < 350 ? 0 : request.ms < 800 ? 500 : 980) : request.ms;
        motion.action.time = clamp(motion.slice.timeAt(ms),0,motion.action.getClip().duration);
      }
      if (!journey) continue;
      if (way >= 1) {
        arrive(m, side);
        continue;
      }
      const u = journey.u = way*way*(3-2*way);
      if (journey.slice && journey.action) {
        // Let go of a key that is still down before moving away from it.
        journey.action.time = THREE.MathUtils.lerp(journey.time, Math.max(journey.time, journey.slice.timeAt(980)), clamp(way*2));
        journey.action.setEffectiveWeight(1-u);
      }
      motion?.action.setEffectiveWeight(u);
      // Up at once, sideways slowly at first: the hand clears the black keys before it moves.
      offsetNode(m, side)!.position.z = journey.hop*4*way*(1-way);
    }
    m.bellows.time = clamp(request.spread) * m.bellows.getClip().duration;
    m.mixer.update(0);
    m.root.updateMatrixWorld(true);
    m.look?.update();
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
        const entries: ColorEntry[] = [];
        const color = goal.startsWith("Btn_") ? 0x53b3a2 : 0x6b9af0;
        m.root.getObjectByName(goal)?.traverse((mesh) => {
          if (!mesh.isMesh || !mesh.material) return;
          const original = mesh.material;
          const shade = (base: THREE.Material) => {
            const lit = base.clone();
            lit.color?.set(color);
            lit.emissive?.set(color);
            if ("emissiveIntensity" in lit) lit.emissiveIntensity = .22;
            return lit;
          };
          const lit = Array.isArray(original) ? original.map(shade) : shade(original);
          entries.push({ mesh, original, lit });
        });
        m.colors.set(goal,entries);
      }
      m.colors.get(goal)?.forEach(e=>e.mesh.material=e.lit);
      m.illuminated.add(goal);
    }
  }

  function cameraFor(m: Model, selection: R3Selection, request: Request, w: number, h: number) {
    const asp = w/h;
    let center: THREE.Vector3, orient: THREE.Vector3, vertical: number;
    const base = m.root.getObjectByName("Bass");
    if (!base) throw new Error("R4 베이스 노드를 찾을 수 없습니다");
    // While a hand travels, the camera goes along with it.
    const follow = (side: Side, point: (slice?: R3Slice) => THREE.Vector3) => {
      const journey = m.journeys[side], next = point(selection[side]);
      return journey?.slice ? point(journey.slice).lerp(next, journey.u) : next;
    };
    if (request.zoom === "tip") {
      // 손끝 보기: the right fingertip that plays the note, or the left one
      // when only the left hand plays.
      const left = !selection.right && !!selection.left, side = left ? "left" : "right";
      center = follow(side, (slice) => {
        const tip = m.root.getObjectByName(tipJoint(letter(side), slice?.finger));
        if (!tip) throw new Error("R4 손끝 노드를 찾을 수 없습니다");
        return tip.getWorldPosition(vec());
      });
      orient = left ? vec(-.82,.10,.62) : vec(.52,-.17,1);
      vertical = Math.max(.12,.14/asp);
    } else if (request.zoom === "right" || request.zoom === "left") {
      const right = request.zoom === "right", tag = right ? "R" : "L";
      const joint = m.root.getObjectByName(tag+"_middle-finger-phalanx-proximal");
      const wrist = m.root.getObjectByName(tag+"_wrist");
      if (!joint || !wrist) throw new Error("R4 손 관절 노드를 찾을 수 없습니다");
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
        // Keep remote bass columns in frame as the bellows tilt. Weight the
        // active button more than the knuckle for the formerly missing presses.
        if (selection.left) {
          const target = follow("left", (slice) => vec().copy(m.root.getObjectByName(slice!.node)!.position));
          center.y = THREE.MathUtils.lerp(center.y, target.y, .72);
        }
        center.z = .113;
        base.localToWorld(center);
        orient = vec(-.46,-.17,1);
        vertical = Math.max(.214,.245/asp);
      }
    } else {
      const dx = base.getWorldPosition(vec()).x - m.closedBassX;
      // Lower the focus and allow more height as the bass housing swings
      // down. At full extension its lower corner moved beyond the old frame.
      center = vec(-.065 + dx*.5, .002 - Math.abs(dx)*.215, .065);
      orient = vec(.025,.045,1);
      vertical = Math.max(.60 + Math.abs(dx)*.35,(.91+Math.abs(dx)) / asp);
    }
    const cam = camera!;
    cam.left = -vertical*asp/2;
    cam.right = vertical*asp/2;
    cam.top = vertical/2;
    cam.bottom = -vertical/2;
    cam.position.copy(center).addScaledVector(orient.normalize(),1.6);
    cam.lookAt(center);
    cam.updateProjectionMatrix();
    if (m.look) nearLight!.aim(center, Math.max(vertical, vertical*asp), Math.max(w, h)*dpr);
    // +Z gives the front-facing educational view. Reverse the horizontal
    // presentation for the player's perspective (matching the SVG toggle);
    // this is a display transform and does not alter hand or key geometry.
    canvas!.style.transform = request.front ? "" : "scaleX(-1)";
  }

  function markBass(m: Model, selection: R3Selection, request: Request, w: number, h: number) {
    const button = selection.left && m.root.getObjectByName(selection.left.node);
    if (!button || request.zoom === "right" || request.zoom === "tip") {
      bassGuide.hidden = true;
      return;
    }
    bassGuide.hidden = false;
    // A fingertip can cover the entire button. Project the animated button
    // cap after the camera and bellows have moved, without altering the GLB.
    const cam = camera!;
    const height = (button.userData.top_z ?? 0) - (button.userData.board_z ?? 0);
    const cap = button.localToWorld(vec(0, 0, height)).project(cam);
    const x = (1 + (request.front ? cap.x : -cap.x)) * w / 2;
    const y = (1 - cap.y) * h / 2;
    const size = Math.max(6, .0115 * h / (cam.top - cam.bottom));
    bassGuide.style.width = bassGuide.style.height = size + "px";
    bassGuide.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  function renderCurrent() {
    if (disposed || !current) return;
    if (!enabled) { status("disabled","SVG 운지 예시"); return; }
    if (contextLost) { status("error","3D 그래픽 연결이 끊겨 SVG로 표시합니다."); return; }
    const selection = currentSelection;
    if (!selection) { status("unsupported",unsupportedMessage); return; }
    if (failed === material) { status("error","3D 모델을 열지 못해 SVG로 표시합니다."); return; }
    if (model?.look && model.material !== material && MODEL_PATHS[model.material] === MODEL_PATHS[material]) {
      model.look.setClay(material === "clay");
      model.material = material;
    }
    if (!model || model.material !== material) {
      if (pending === material) status("loading","R4 3D 모델 불러오는 중…");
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
        renderer!.setPixelRatio(ratio);
        renderer!.setSize(w,h,false);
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
        cameraFor(model,selection,request,w,h);
        renderer!.shadowMap.needsUpdate = true;
        renderer!.render(scene!,camera!);
        markBass(model,selection,request,w,h);
        lastRender = key;
      }
      if (renderedSelection !== selection) {
        renderedSelection = selection;
        // Record the parts actually accepted by the player, including cases
        // such as E4 with a fundamental bass instead of a counterbass.
        for (const side of sideTypes) {
          const pick = selection[side];
          host.dataset[side + "Node"] = pick?.node ?? "";
          host.dataset[side + "Clip"] = pick?.clip ?? "";
          host.dataset[side + "Finger"] = String(pick?.finger ?? "");
        }
      }
      status("ready",supportedMessage);
    } catch (error) { failedView(error); }
  }

  return {
    paint(note: Note, time: number, spread: number, zoom: string, front: boolean, reduced: boolean) {
      if (disposed) return;
      const changed = current?.note !== note;
      current = {note,ms:clamp(time,0,980),spread:clamp(spread),zoom,front,reduced};
      if (changed) currentSelection = resolveR4(note);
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
      localBuffers.clear();
      renderer?.dispose();
      canvas?.removeEventListener("webglcontextlost",contextLostHandler);
      canvas?.removeEventListener("webglcontextrestored",contextRestoredHandler);
      canvas?.remove();
      bassGuide.remove();
      host.hidden = true;
    },
  };
}
