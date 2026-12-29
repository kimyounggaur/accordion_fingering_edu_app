// The left hand must stay inside its strap in every left-hand pose of the shipped
// two-hand GLB. Run from repository root: node tests/r3-strap.mjs
// STRAP_REPORT=1 also prints the values for the strap as the file stores it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

globalThis.self = globalThis; // GLTFLoader looks up browser names here
const { outputFiles } = await build({
  stdin: {
    contents: `
      export * as THREE from "three";
      export { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
      export { MeshoptDecoder } from "three/addons/libs/meshopt-decoder-js.mjs";
      export { strapFitter } from "./src/r3-hands.js";
      export { r3Lessons, r4Presses } from "./src/r3-mapping";`,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "esm", loader: { ".csv": "text" },
  alias: { three: path.resolve("vendor/three/three.module.js"), "three/addons": path.resolve("vendor/three/examples/jsm") },
});
const { THREE, GLTFLoader, MeshoptDecoder, strapFitter, r3Lessons, r4Presses } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

// Shapes and motions only: Node has no image decoder.
function withoutImages(file) {
  const glb = fs.readFileSync(file), length = glb.readUInt32LE(12);
  const data = JSON.parse(glb.toString("utf8", 20, 20 + length));
  for (const key of ["images", "textures", "samplers"]) delete data[key];
  data.materials = data.materials.map(({ name }) => ({ name }));
  const keep = (name) => !/texture|clearcoat/.test(name);
  data.extensionsUsed = data.extensionsUsed?.filter(keep);
  data.extensionsRequired = data.extensionsRequired?.filter(keep);
  let json = Buffer.from(JSON.stringify(data));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const head = Buffer.from(glb.subarray(0, 20)), rest = glb.subarray(20 + length);
  head.writeUInt32LE(json.length, 12);
  head.writeUInt32LE(20 + json.length + rest.length, 8);
  const out = Buffer.concat([head, json, rest]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

const loader = new GLTFLoader().setMeshoptDecoder({ ...MeshoptDecoder, supported: true, ready: Promise.resolve() });
const gltf = await loader.parseAsync(withoutImages("assets/r3/accordion_hands_realistic_right.glb"), "");
const root = gltf.scene, board = root.getObjectByName("Bass");
const strap = root.getObjectByName("L_strap"), hand = root.getObjectByName("Hand_L");
const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
const mixer = new THREE.AnimationMixer(root);

function pose(name, time) {
  mixer.stopAllAction();
  const action = mixer.clipAction(clips.get(name));
  action.reset().play();
  action.paused = true;
  action.time = Math.min(time, action.getClip().duration - 1e-5);
  mixer.update(0);
  root.updateMatrixWorld(true);
}

// The strap seen from outside: the lowest and highest leather over a 1 mm grid.
const Y = 185, Z = [-20, 26], WIDTH = Z[1] - Z[0] + 1;
function leather() {
  const low = new Float32Array((2 * Y + 1) * WIDTH).fill(Infinity), high = low.slice().fill(-Infinity);
  const { index } = strap.geometry, corner = [0, 1, 2].map(() => new THREE.Vector3());
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = corner.map((v, k) =>
      v.fromBufferAttribute(strap.geometry.attributes.position, index.getX(t + k)).multiply(strap.scale).multiplyScalar(1000));
    const area = (b.y - a.y) * (c.z - a.z) - (c.y - a.y) * (b.z - a.z);
    if (Math.abs(area) < 1e-6) continue; // the edges of the leather
    const y0 = Math.max(-Y, Math.ceil(Math.min(a.y, b.y, c.y))), y1 = Math.min(Y, Math.floor(Math.max(a.y, b.y, c.y)));
    const z0 = Math.max(Z[0], Math.ceil(Math.min(a.z, b.z, c.z))), z1 = Math.min(Z[1], Math.floor(Math.max(a.z, b.z, c.z)));
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const v = ((y - a.y) * (c.z - a.z) - (c.y - a.y) * (z - a.z)) / area;
      const w = ((b.y - a.y) * (z - a.z) - (y - a.y) * (b.z - a.z)) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const x = a.x + v * (b.x - a.x) + w * (c.x - a.x), i = (y + Y) * WIDTH + z - Z[0];
      low[i] = Math.min(low[i], x);
      high[i] = Math.max(high[i], x);
    }
  }
  return { low, high };
}

/** How far the hand goes into the inner face of the leather, and out of its outer face (mm, below 0 is clear). */
function check() {
  const { low, high } = leather(), toBoard = board.matrixWorld.clone().invert(), v = new THREE.Vector3();
  let into = -Infinity, through = -Infinity;
  for (let i = 0; i < hand.geometry.attributes.position.count; i++) {
    hand.getVertexPosition(i, v).applyMatrix4(hand.matrixWorld).applyMatrix4(toBoard).multiplyScalar(1000);
    const y = Math.round(v.y), z = Math.round(v.z);
    if (Math.abs(y) > Y || z < Z[0] || z > Z[1]) continue;
    const cell = (y + Y) * WIDTH + z - Z[0];
    if (low[cell] === Infinity) continue;
    into = Math.max(into, v.x - low[cell]);
    through = Math.max(through, v.x - high[cell]);
  }
  return { into, through };
}

const presses = r4Presses.filter((s) => s.hand === "left");
const poses = [
  ...presses.flatMap((s) => [0, 0.5].map((time) => ({ name: s.clip, time, node: s.node }))),
  ...r3Lessons.filter((l) => l.hand === "left").flatMap((l) =>
    l.steps.flatMap((s) => [s.time.start, s.time.still ?? (s.time.full + s.time.release) / 2].map((time) => ({ name: l.clip, time, node: s.node })))),
];
assert.equal(new Set(presses.map((s) => s.node)).size, 120);

function survey(update) {
  const worst = { into: -Infinity, through: -Infinity }, torn = new Set();
  for (const { name, time, node } of poses) {
    pose(name, time);
    update();
    const { into, through } = check();
    worst.into = Math.max(worst.into, into);
    worst.through = Math.max(worst.through, through);
    if (through > 0) torn.add(node);
  }
  return { ...worst, torn: torn.size };
}
if (process.env.STRAP_REPORT) console.log("strap as stored:", survey(() => {}));
const fitted = survey(strapFitter(strap, hand));
if (process.env.STRAP_REPORT) console.log("strap fitted:", fitted);
assert.equal(fitted.torn, 0, "the hand comes out of its strap");
assert.ok(fitted.into < 0.5, `the hand goes ${fitted.into.toFixed(2)} mm into the strap`);
console.log(`Hand strap verified in ${poses.length} left-hand poses: the hand stays inside, ${Math.max(0, fitted.into).toFixed(2)} mm into the leather at most.`);
