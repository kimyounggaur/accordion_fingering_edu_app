import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import layout from "../../data/accordion_layout.json";
import exercises from "../../data/accordion_exercises.json";
import type { FrameState } from "./controller";

/** Same-origin, immutable and validated resource contract. Neither this renderer
 * nor its controls can advance the current lesson or start audio. */
const ROOT = "./assets/accordion-3d-r1/";
const LAYOUT_SHA =
  "e979b00aac32d6e86634cd4e87185ad255b040e85ea7e60658a449f9393ca142";
const EXERCISE_SHA =
  "5b867c154c4f7452a7745b8531f70b862367bd61209ec91584d252e246a196c8";
type Artifact = { path: string; bytes: number; sha256: string };
type Manifest = {
  assetRevision: string;
  layoutVersion: string;
  exerciseVersion: string;
  files: { scene_light: string; body_light: string };
  artifacts: Artifact[];
  verification: {
    status: string;
    bodyPreview?: string;
    approvedClips: string[];
    previewClips?: string[];
    approvedCombinations: string[];
    validatorErrors: number | null;
  };
};
const handNames = [
  "thumb",
  "index-finger",
  "middle-finger",
  "ring-finger",
  "pinky-finger",
];
const keySpecs = new Map(layout.keys.map((k) => [k.node, k]));
const buttonSpecs = new Map(layout.buttons.map((b) => [b.node, b]));
const requiredParts = [...keySpecs.keys(), ...buttonSpecs.keys()];
const exerciseNames = exercises.exercises.map((e) => e.clip);
const BASICS = [
  "R_Ready",
  "L_Ready",
  "R_Slide",
  "L_Slide",
  "R_Press_1",
  "R_Press_2",
  "R_Press_3",
  "R_Press_4",
  "R_Press_5",
  "L_Press_2",
  "L_Press_3",
  "L_Press_4",
  "L_Press_5",
  "L_Air",
];
async function getManifest(signal: AbortSignal): Promise<Manifest> {
  const res = await fetch(
    new URL(ROOT + "data/accordion_manifest.json", document.baseURI),
    { signal, cache: "no-cache", credentials: "same-origin" },
  );
  if (!res.ok) throw new Error("3D 자산을 준비 중입니다");
  let m: Manifest;
  try {
    m = await res.json();
  } catch {
    throw new Error("3D 목록 형식 오류");
  }
  if (
    m.assetRevision !== "accordion-3d-r1" ||
    m.layoutVersion !== layout.version ||
    m.exerciseVersion !== exercises.version ||
    !m.artifacts ||
    !m.verification ||
    !m.files
  )
    throw new Error("3D 목록 버전 불일치");
  const artifact = (p: string, hash: string) =>
    m.artifacts.some((a) => a.path === "data/" + p && a.sha256 === hash);
  if (
    !artifact("accordion_layout.json", LAYOUT_SHA) ||
    !artifact("accordion_exercises.json", EXERCISE_SHA)
  )
    throw new Error("3D 자료 지문 불일치");
  return m;
}
async function loadModel(
  m: Manifest,
  kind: "hands" | "body",
  signal: AbortSignal,
  usableClips: string[],
) {
  const body = kind === "body";
  if (
    body
      ? m.verification.bodyPreview !== "pass"
      : !usableClips.length ||
        m.verification.validatorErrors !== 0
  )
    throw new Error(
      body
        ? "3D 악기 모형은 검수 대기 중입니다"
        : "손동작의 3D 검수를 진행 중입니다",
    );
  const path = body ? m.files.body_light : m.files.scene_light;
  const expectedPath = body
    ? "glb/accordion_light.glb"
    : "glb/accordion_hands_light.glb";
  const artifact = m.artifacts.find((a) => a.path === path);
  if (
    path !== expectedPath ||
    !artifact?.bytes ||
    artifact.bytes > 15 * 1024 ** 2 ||
    !/^[a-f0-9]{64}$/.test(artifact.sha256)
  )
    throw new Error("3D 파일 계약 불일치");
  const res = await fetch(new URL(ROOT + path, document.baseURI), {
    signal,
    credentials: "same-origin",
  });
  if (!res.ok) throw new Error("3D 파일 다운로드 실패");
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength !== artifact.bytes || !crypto.subtle)
    throw new Error("3D 파일 크기 오류");
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  if (digest !== artifact.sha256) throw new Error("3D 파일 지문 불일치");
  // Only embedded GLB resources may be loaded. No undeclared secondary downloads.
  const header = new DataView(buffer);
  if (
    header.byteLength < 20 ||
    header.getUint32(0, true) !== 0x46546c67 ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== buffer.byteLength ||
    header.getUint32(16, true) !== 0x4e4f534a
  )
    throw new Error("GLB 헤더 오류");
  const raw = JSON.parse(
    new TextDecoder().decode(
      new Uint8Array(buffer, 20, header.getUint32(12, true)),
    ),
  );
  if (
    [...(raw.buffers ?? []), ...(raw.images ?? [])].some(
      (resource: { uri?: string }) => resource.uri !== undefined,
    )
  )
    throw new Error("내장 GLB 자원만 지원합니다");
  // GLTFLoader normalizes duplicate names, therefore inspect the source node
  // inventory and animation channels before names can be normalized.
  const sourceNodes: { name?: string }[] = raw.nodes ?? [];
  const sourceNames = sourceNodes.map((n) => n.name).filter(Boolean);
  if (new Set(sourceNames).size !== sourceNames.length)
    throw new Error("3D 원본 부품 이름 중복");
  const allTargetNodes = new Set(requiredParts);
  for (const animation of raw.animations ?? []) {
    const spec = exercises.exercises.find((e) => e.clip === animation.name);
    const expectedTargets = new Set(spec?.steps.map((s) => s.node) ?? []);
    const seen = new Set<string>();
    for (const channel of animation.channels ?? []) {
      const { node, path } = channel.target;
      const label = sourceNodes[node]?.name;
      if (
        !label ||
        !["translation", "rotation", "scale", "weights"].includes(path) ||
        seen.has(node + "/" + path)
      )
        throw new Error("3D 동작 트랙 중복/오류");
      seen.add(node + "/" + path);
      if (animation.name === "Bellows_Open") {
        if (!/^Bellows_(0[1-9]|1[0-7]|Skin)$/.test(label))
          throw new Error("벨로즈 트랙 소유권 오류");
      } else if (spec) {
        if (
          allTargetNodes.has(label)
            ? !expectedTargets.has(label)
            : !label.startsWith(spec.hand === "right" ? "R_" : "L_")
        )
          throw new Error("연습 클립 트랙 소유권 오류");
      }
    }
  }
  const gltf = await new GLTFLoader().parseAsync(buffer, "");
  if (signal.aborted) {
    disposeObjects(gltf.scene);
    throw new DOMException("cancelled", "AbortError");
  }
  return gltf;
}
type ObjectState = {
  object: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  visible: boolean;
  contact: THREE.Vector3;
  material?: THREE.Material | THREE.Material[];
};
function disposeObjects(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh)
      skeletons.add((mesh as THREE.SkinnedMesh).skeleton);
    for (const material of Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]) {
      materials.add(material);
      Object.values(material).forEach((value) => {
        if (value?.isTexture) textures.add(value);
      });
    }
  });
  skeletons.forEach((sk) => sk.dispose());
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => {
    t.dispose();
    // ImageBitmap is browser managed; release it when this renderer owns the last reference.
    const image = t.source?.data;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap)
      image.close();
  });
}
function inspect(gltf: GLTF, kind: "hands" | "body") {
  const nodes = new Map<string, THREE.Object3D>();
  const names = new Set([
    ...requiredParts,
    "Accordion",
    "Treble",
    "Bass",
    "BellowsSkin",
    "R_Offset",
    "L_Offset",
    "R_Anchor",
    "L_Anchor",
    ...Array.from(
      { length: 18 },
      (_, i) => "Bellows_" + String(i).padStart(2, "0"),
    ),
    ...handNames.flatMap((n) => ["R_" + n + "-pad", "L_" + n + "-pad"]),
  ]);
  gltf.scene.traverse((obj) => {
    if (!names.has(obj.name)) return;
    if (nodes.has(obj.name)) throw new Error("3D 부품 이름 중복");
    nodes.set(obj.name, obj);
  });
  const required = [
    ...requiredParts,
    "Accordion",
    "Treble",
    "Bass",
    "BellowsSkin",
    ...Array.from(
      { length: 18 },
      (_, i) => "Bellows_" + String(i).padStart(2, "0"),
    ),
  ];
  if (kind === "hands")
    required.push(
      "R_Offset",
      "L_Offset",
      "R_Anchor",
      "L_Anchor",
      ...handNames.flatMap((n) => ["R_" + n + "-pad", "L_" + n + "-pad"]),
    );
  if (required.some((name) => !nodes.has(name)))
    throw new Error("3D 필수 부품 누락");
  const clips = new Map<string, THREE.AnimationClip>();
  for (const clip of gltf.animations) {
    if (clips.has(clip.name)) throw new Error("3D 클립 이름 중복");
    if (
      clip.tracks.some(
        (track) => track.times.length === 0 || !Number.isFinite(track.times[0]),
      )
    )
      throw new Error("3D 동작 시간 오류");
    clips.set(clip.name, clip);
  }
  if (
    !clips.has("Bellows_Open") ||
    Math.abs(clips.get("Bellows_Open")!.duration - 1) > 0.01
  )
    throw new Error("벨로즈 클립 미확인");
  if (kind === "hands") {
    if (
      clips.size !== 28 ||
      [...exerciseNames, ...BASICS].some((name) => !clips.has(name))
    )
      throw new Error("3D 연습 클립 누락");
    for (const ex of exercises.exercises) {
      if (Math.abs(clips.get(ex.clip)!.duration - (ex.steps.length + 2)) > 0.01)
        throw new Error("3D 연습 클립 길이 오류");
    }
  } else if (clips.size !== 1) throw new Error("본체 GLB 동작 계약 오류");
  return { nodes, clips };
}
function sample(action: THREE.AnimationAction, time: number) {
  action.time = THREE.MathUtils.clamp(time, 0, action.getClip().duration);
}
function prepare(action: THREE.AnimationAction) {
  action.reset().setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  action.paused = true;
  action.enabled = true;
  action.setEffectiveWeight(1);
  return action;
}

/** Stable world bounds across closed, mid, and open bellows poses. Fit all
 * corners in the viewport with margin, in orthographic 3D for clear teaching. */
function fit(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
  bounds: THREE.Box3,
  direction: THREE.Vector3,
  target: THREE.Vector3,
) {
  const aspect = width / Math.max(1, height);
  const directionUnit = direction.clone().normalize();
  const side = new THREE.Vector3()
    .crossVectors(new THREE.Vector3(0, 1, 0), directionUnit)
    .normalize();
  const up = new THREE.Vector3().crossVectors(directionUnit, side).normalize();
  let halfW = 0,
    halfH = 0;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        const offset = new THREE.Vector3(x, y, z).sub(target);
        halfW = Math.max(halfW, Math.abs(offset.dot(side)));
        halfH = Math.max(halfH, Math.abs(offset.dot(up)));
      }
  const half = Math.max(halfH, halfW / aspect, 0.03) * 1.14;
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.top = half;
  camera.bottom = -half;
  camera.position.copy(target).addScaledVector(directionUnit, 2);
  camera.zoom = 1;
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}

export async function createRenderer(
  host: HTMLElement,
  kind: "hands" | "body",
  signal: AbortSignal,
  lost: (message: string) => void,
  allowPreview = false,
) {
  const manifest = await getManifest(signal);
  const approved = Array.isArray(manifest.verification.approvedClips) ? manifest.verification.approvedClips : [];
  const preview = allowPreview && Array.isArray(manifest.verification.previewClips) ? manifest.verification.previewClips : [];
  const usableClips = [...new Set([...approved, ...preview])];
  const previewOnly = kind === "hands" && preview.some(name => !approved.includes(name));
  const gltf = await loadModel(manifest, kind, signal, usableClips);
  let checked: ReturnType<typeof inspect>;
  let renderer: THREE.WebGLRenderer;
  try {
    checked = inspect(gltf, kind);
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
  } catch (error) {
    disposeObjects(gltf.scene);
    throw error;
  }
  const { nodes, clips } = checked;
  let disposed = false,
    visible = false,
    suppressOrbit = false,
    animationFrame = 0;
  let width = 0,
    height = 0,
    lastView = "",
    lastRange = "",
    activeClip = "";
  let lastDrawKey = "";
  let lastFrame: FrameState | null = null;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "입체 아코디언");
  canvas.style.cssText =
    "display:block;width:100%;height:100%;touch-action:none;";
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x51576b, 2.0));
  const illumination = (color: number, strength: number, p: number[]) => {
    const lamp = new THREE.DirectionalLight(color, strength);
    lamp.position.set(p[0], p[1], p[2]);
    scene.add(lamp);
  };
  illumination(0xfff4e8, 2.15, [-2, 3, 4]);
  illumination(0xb5dbff, 1.8, [3, 0.5, -2]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.7;
  room.dispose();
  pmrem.dispose();

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = false;
  orbit.enablePan = kind === "body";
  orbit.enableZoom = kind === "body";
  orbit.enableRotate = kind === "body";
  orbit.minZoom = 0.65;
  orbit.maxZoom = 4;
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const bellows = prepare(mixer.clipAction(clips.get("Bellows_Open")!));
  let exercise: THREE.AnimationAction | null = null;
  gltf.scene.updateMatrixWorld(true);
  const parts = new Map<string, ObjectState>();
  for (const name of requiredParts) {
    const object = nodes.get(name)!;
    const spec = keySpecs.get(name) ?? buttonSpecs.get(name)!;
    parts.set(name, {
      object,
      position: object.position.clone(),
      quaternion: object.quaternion.clone(),
      visible: object.visible,
      contact: object.worldToLocal(
        new THREE.Vector3(...(spec.contact as [number, number, number])),
      ),
    });
  }
  const whole = new THREE.Box3();
  for (const openness of [0, 0.5, 1]) {
    sample(bellows, openness);
    mixer.update(0);
    gltf.scene.updateMatrixWorld(true);
    whole.union(new THREE.Box3().setFromObject(gltf.scene, true));
  }
  sample(bellows, 0);
  mixer.update(0);
  gltf.scene.updateMatrixWorld(true);
  if (whole.isEmpty() || whole.getSize(new THREE.Vector3()).length() > 3) {
    renderer.dispose();
    orbit.dispose();
    environment.dispose();
    disposeObjects(gltf.scene);
    throw new Error("3D 모델 치수 오류");
  }
  const overlays: HTMLDivElement[] = [];
  for (const side of ["R", "L"]) {
    const el = document.createElement("div");
    el.dataset.hand = side;
    el.style.cssText =
      "position:absolute;pointer-events:none;border:1px solid white;border-radius:999px;background:#ea552a;color:white;font:700 13px sans-serif;padding:4px 8px;transform:translate(-50%,-120%);box-shadow:0 2px 7px #0004;white-space:nowrap;";
    el.hidden = true;
    overlays.push(el);
  }
  const marked = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const activeMaterial = new THREE.MeshStandardMaterial({
    color: 0xff6b2d,
    emissive: 0x4f1800,
    roughness: 0.35,
  });
  let highlighted = "";
  function highlight(names: string[]) {
    const k = names.join("/");
    if (highlighted === k) return;
    highlighted = k;
    marked.forEach((material, mesh) => (mesh.material = material));
    marked.clear();
    names.forEach((name) =>
      nodes.get(name)?.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        marked.set(mesh, mesh.material);
        mesh.material = activeMaterial;
      }),
    );
  }
  function mask(frame: FrameState) {
    const key = frame.range.treble + "/" + frame.range.bass;
    if (lastRange === key) return;
    lastRange = key;
    keySpecs.forEach(
      (k, n) => (nodes.get(n)!.visible = k.sizes.includes(frame.range.treble)),
    );
    buttonSpecs.forEach(
      (b, n) =>
        (nodes.get(n)!.visible = [...b.sizes, ...b.sizes_5row].includes(
          frame.range.bass,
        )),
    );
  }
  // The left-hand close-up allows viewing the exact button under the
  // fingertip. Clone only the left-hand's materials so shared right-hand
  // skin materials are never altered.
  const translucent = new Map<THREE.Material, THREE.Material>();
  const handMeshes = new Map<
    THREE.Mesh,
    { source: THREE.Material | THREE.Material[]; order: number }
  >();
  nodes.get("L_Offset")?.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh)
      handMeshes.set(mesh, { source: mesh.material, order: mesh.renderOrder });
  });
  let transparentLeft = false;
  function fadeLeft(enable: boolean) {
    if (transparentLeft === enable) return;
    transparentLeft = enable;
    const faded = (material: THREE.Material) => {
      if (!translucent.has(material)) {
        const copy = material.clone();
        copy.transparent = true;
        copy.opacity = 0.64;
        copy.depthWrite = false;
        translucent.set(material, copy);
      }
      return translucent.get(material)!;
    };
    handMeshes.forEach(({ source, order }, mesh) => {
      mesh.material = enable
        ? Array.isArray(source)
          ? source.map(faded)
          : faded(source)
        : source;
      mesh.renderOrder = enable ? 3 : order;
    });
  }
  function resetActuators() {
    parts.forEach(({ object, position, quaternion }) => {
      object.position.copy(position);
      object.quaternion.copy(quaternion);
    });
  }
  function renderGl() {
    if (disposed || !visible) return;
    renderer.render(scene, camera);
    if (lastFrame) labels(lastFrame);
  }
  function labels(frame: FrameState) {
    const targets = [
      {
        name: frame.note.right?.node,
        actor: "R",
        finger: frame.note.finger,
        text: frame.note.right?.spelling,
      },
      {
        name: frame.note.leftTarget?.node,
        actor: "L",
        finger: frame.note.left,
        text: frame.note.leftTarget?.sound,
      },
    ];
    const v = new THREE.Vector3();
    targets.forEach((target, i) => {
      const part = target.name && parts.get(target.name);
      if (!part || !target.finger) {
        overlays[i].hidden = true;
        return;
      }
      const pad =
        nodes.get(target.actor + "-" + handNames[target.finger - 1] + "-pad") ??
        nodes.get(target.actor + "_" + handNames[target.finger - 1] + "-pad");
      if (kind === "hands" && pad) pad.getWorldPosition(v);
      else v.copy(part.object.localToWorld(part.contact.clone()));
      v.project(camera);
      // When orbiting the body behind its contact plane, avoid a misleading
      // badge sitting over an invisible key or button.
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(
        part.object.getWorldQuaternion(new THREE.Quaternion()),
      );
      const facing = normal.dot(
        camera.position
          .clone()
          .sub(part.object.getWorldPosition(new THREE.Vector3())),
      );
      const absent =
        facing <= 0 ||
        v.z < -1 ||
        v.z > 1 ||
        Math.abs(v.x) > 1 ||
        Math.abs(v.y) > 1;
      overlays[i].hidden = absent;
      if (!absent) {
        overlays[i].textContent =
          kind === "body"
            ? (target.text ?? "")
            : (target.text ?? "") + " · " + target.finger + "번";
        overlays[i].style.left = (v.x * 0.5 + 0.5) * width + "px";
        overlays[i].style.top = (-v.y * 0.5 + 0.5) * height + "px";
      }
    });
  }
  function resize(force = false) {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight);
    if (force || w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      lastView = "";
      lastDrawKey = "";
    }
  }
  function drawFrame(frame: FrameState) {
    if (disposed || signal.aborted) return false;
    if (
      kind === "hands" &&
      (!frame.note.step?.clip ||
        frame.clipTime == null ||
        !usableClips.includes(frame.note.step.clip))
    )
      return false;
    fadeLeft(kind === "hands" && frame.zoom === "left");
    // Exactly one track owner for actuator or hand. Original approved clips
    // own their finger and actuator motion; preview body uses simple transforms.
    mask(frame);
    const clip = kind === "hands" ? frame.note.step.clip! : "";
    if (activeClip !== clip) {
      exercise?.stop();
      exercise = null;
      activeClip = clip;
      resetActuators();
      if (clip) exercise = prepare(mixer.clipAction(clips.get(clip)!));
    }
    sample(bellows, THREE.MathUtils.clamp(frame.openness, 0, 1));
    if (exercise) {
      sample(
        exercise,
        frame.reduce
          ? frame.note.step.n +
              (frame.time < 300 ? 0 : frame.time < 800 ? 0.5 : 1)
          : frame.clipTime!,
      );
      const r = nodes.get("R_Offset")!,
        l = nodes.get("L_Offset")!;
      r.visible = !!frame.note.right;
      l.visible = !!frame.note.leftTarget;
    } else {
      resetActuators();
      const r = frame.note.right && parts.get(frame.note.right.node);
      const l = frame.note.leftTarget && parts.get(frame.note.leftTarget.node);
      if (r)
        r.object.quaternion.multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0),
            -0.03449 * frame.press,
          ),
        );
      if (l) l.object.position.z -= 0.0045 * frame.press;
    }
    mixer.update(0);
    gltf.scene.updateMatrixWorld(true);
    const targets = [
      frame.note.right?.node,
      frame.note.leftTarget?.node,
    ].filter((v): v is string => !!v);
    highlight(targets);
    // The default body view shows the true observer camera. Hand teaching
    // uses the contact-facing camera selected by controller and not mirrored 3D.
    const right = frame.note.right?.node,
      left = frame.note.leftTarget?.node;
    const focus =
      frame.zoom === "right"
        ? (right ?? "Key_C4")
        : frame.zoom === "left"
          ? (left ?? "Btn_FB_c00")
          : null;
    resize();
    // A probe frame is rendered before showing the canvas.
    const viewKey = [
      frame.zoom,
      frame.front,
      focus ?? "",
      frame.zoom === "left" ? frame.openness.toFixed(2) : "",
      width,
      height,
    ].join("/");
    if (lastView !== viewKey) {
      suppressOrbit = true;
      let target = whole.getCenter(new THREE.Vector3());
      let viewBounds = whole;
      const direction =
        frame.front || kind === "hands"
          ? new THREE.Vector3(0.09, 0.1, 1)
          : new THREE.Vector3(0, 0.62, -0.28);
      if (focus && parts.has(focus)) {
        const p = parts.get(focus)!;
        target = p.object.localToWorld(p.contact.clone());
        viewBounds = new THREE.Box3(
          target.clone().addScalar(-0.073),
          target.clone().addScalar(0.073),
        );
        // Active contact (in Bass local coordinate system) remains the center
        // as it follows bellows articulation.
        direction.set(0.05, 0.1, 1);
        if (frame.zoom === "left")
          direction.applyQuaternion(
            nodes.get("Bass")!.getWorldQuaternion(new THREE.Quaternion()),
          );
      }
      fit(camera, width, height, viewBounds, direction, target);
      orbit.target.copy(target);
      orbit.update();
      suppressOrbit = false;
      lastView = viewKey;
    }
    lastFrame = frame;
    const drawKey = [
      viewKey,
      clip,
      frame.clipTime ?? "",
      frame.openness.toFixed(4),
      frame.press.toFixed(3),
      targets.join(","),
      lastRange,
    ].join("|");
    if (drawKey !== lastDrawKey || !visible) {
      lastDrawKey = drawKey;
      renderer.render(scene, camera);
      labels(frame);
    }
    return true;
  }
  const onContextLost = (event: Event) => {
    event.preventDefault();
    if (!disposed) lost("WebGL 연결 손실");
  };
  const onOrbit = () => {
    if (suppressOrbit || !visible || animationFrame) return;
    animationFrame = requestAnimationFrame(() => {
      animationFrame = 0;
      renderGl();
    });
  };
  orbit.addEventListener("change", onOrbit);
  const observer = new ResizeObserver(() => {
    if (!visible || disposed || !lastFrame) return;
    if (!host.clientWidth || !host.clientHeight) return;
    resize();
    drawFrame(lastFrame);
  });
  observer.observe(host);
  canvas.addEventListener("webglcontextlost", onContextLost);
  host.append(canvas, ...overlays);
  return {
    previewOnly,
    render: drawFrame,
    setVisible(value: boolean) {
      if (visible === value) return;
      visible = value;
      if (visible && lastFrame) {
        resize(true);
        drawFrame(lastFrame);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      orbit.removeEventListener("change", onOrbit);
      orbit.dispose();
      cancelAnimationFrame(animationFrame);
      mixer.stopAllAction();
      mixer.uncacheRoot(gltf.scene);
      highlighted = "/";
      highlight([]);
      activeMaterial.dispose();
      fadeLeft(false);
      translucent.forEach((m) => m.dispose());
      environment.dispose();
      disposeObjects(gltf.scene);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      overlays.forEach((el) => el.remove());
    },
  };
}
