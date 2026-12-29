/**
 * Skin, shading and hand strap for the two-hand GLB (accordion_hands_realistic_right.glb).
 *
 * The file carries data that the standard glTF material cannot use:
 *   COLOR_0      occlusion of the rest pose. It is shading, not a colour.
 *   _SHADE0..2   twelve components of the change in occlusion. Their weights are
 *                animated on the invisible meshes R_shade and L_shade.
 *   _SKIN        x: bit 0 nail, bit 1 part of the hand under the strap
 *                y: finger 1-5, z: distance from the wrist toward the elbow / 1.1 mm
 *                w: how much this point flattens when the fingertip presses
 *   L_strap      the leather only. _FLAT is its x before it is laid over the hand.
 * Loaded as is, the occlusion darkens the skin like paint, and the strap keeps one
 * shape while the hand moves through it. dressHands() takes care of both, and it
 * can show the same hands in plain grey.
 * The shader edits below were checked against three.js r180 (vendor/three).
 */
import * as THREE from "three";

const { clamp, lerp } = THREE.MathUtils;

/**
 * Dress the hands of a loaded model. Returns null for models without this data
 * (the previous hands), which keep their own materials.
 * Call update() after every pose change, once the world matrices are current.
 */
export function dressHands(root, renderer) {
  const strap = root.getObjectByName("L_strap");
  const hands = ["R", "L"].map((side) => ({
    mesh: root.getObjectByName("Hand_" + side),
    shade: root.getObjectByName(side + "_shade"),
  }));
  if (!strap?.geometry.attributes._flat || hands.some(({ mesh, shade }) => !mesh || !shade)) return null;

  let room = roomLight(renderer);
  const skins = hands.map(({ mesh, shade }) => {
    shade.visible = false;
    const source = mesh.material;
    mesh.material = skinMaterial(source, shade.morphTargetInfluences, room.texture);
    source.dispose();
    return mesh.material;
  });
  let greys = null;
  const setClay = (on) => {
    if (on) greys ??= hands.map(({ shade }, i) => clayMaterial(skins[i].normalMap, shade.morphTargetInfluences));
    hands.forEach(({ mesh }, i) => {
      mesh.material = (on ? greys : skins)[i];
    });
  };
  return {
    update: strapFitter(strap, hands[1].mesh),
    setClay,
    /** The room is drawn on the GPU, so a restored WebGL context needs a new one. */
    relight() {
      room.dispose();
      room = roomLight(renderer);
      for (const skin of skins) skin.envMap = room.texture;
    },
    dispose() {
      setClay(false); // the skin holds every texture of the hands
      for (const grey of greys ?? []) grey.dispose();
      room.dispose();
    },
  };
}

/**
 * A copy of the key light whose shadow map covers only what the camera shows,
 * so that a fingertip casts a clear shadow on its key in the close views.
 */
export function closeLight(key) {
  const light = key.clone();
  const toLight = key.position.clone().normalize();
  const shadow = light.shadow;
  light.castShadow = true;
  shadow.bias = -0.0002;
  shadow.intensity = 0.86;
  Object.assign(shadow.camera, { near: 0.12, far: 3.5 });
  return {
    light,
    /**
     * center: what the camera looks at (m). span: the longer side of the view (m).
     * pixels: the same side on the screen. A phone gets a quarter of the shadow map.
     */
    aim(center, span, pixels) {
      const size = pixels > 900 ? 2048 : 1024;
      if (shadow.mapSize.x !== size) {
        shadow.mapSize.set(size, size);
        shadow.map?.dispose();
        shadow.map = null;
      }
      const half = clamp(span * 0.72, 0.09, 0.72);
      Object.assign(shadow.camera, { left: -half, right: half, bottom: -half, top: half });
      shadow.camera.updateProjectionMatrix();
      shadow.normalBias = 0.0045 * half;
      light.target.position.copy(center);
      light.target.updateMatrixWorld();
      light.position.copy(center).addScaledVector(toLight, 1.3);
    },
  };
}

// ---------------------------------------------------------------- hand strap

const END = 206; // mm from the middle of the strap to the metal at each end
const GRID = { from: -214, step: 4, last: 108 }; // positions along the strap (mm)

/**
 * The strap is leather pulled tight between its two ends. For a few slices across
 * its width, find the outline of the hand under it, stretch a convex hull over that
 * outline and the two ends, and lay the leather on the hull. Units: millimetres in
 * the frame of the bass board (x away from the board, y along the strap, z across it).
 */
export function strapFitter(strap, hand) {
  const { inner, y0, dy, z: slices } = strap.userData;
  const { geometry } = strap;
  const count = geometry.attributes.position.count;
  const home = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // The file stores whole steps of 1/32 mm.
    home[i * 3] = geometry.attributes._flat.getX(i) / 32;
    home[i * 3 + 1] = geometry.attributes.position.getY(i) / 32;
    home[i * 3 + 2] = geometry.attributes.position.getZ(i) / 32;
  }
  const laid = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute("position", laid);
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  strap.scale.setScalar(0.001);
  strap.material = strap.material.clone();
  strap.material.side = THREE.DoubleSide;
  strap.castShadow = strap.receiveShadow = true;
  strap.frustumCulled = false;

  // The part of the hand that can touch the strap, with its bones and weights.
  const { position, skinIndex, skinWeight, _skin } = hand.geometry.attributes;
  const under = [];
  for (let i = 0; i < _skin.count; i++) if (_skin.getX(i) & 2) under.push(i);
  const points = new Float32Array(under.length * 3);
  const joints = new Uint8Array(under.length * 4);
  const weights = new Float32Array(under.length * 4);
  under.forEach((v, i) => {
    points.set([position.getX(v), position.getY(v), position.getZ(v)], i * 3);
    for (let k = 0; k < 4; k++) {
      joints[i * 4 + k] = skinIndex.getComponent(v, k);
      weights[i * 4 + k] = skinWeight.getComponent(v, k);
    }
  });

  const { bones, boneInverses } = hand.skeleton;
  const pose = new Float32Array(bones.length * 16);
  const lastPose = new Float32Array(bones.length * 16).fill(NaN);
  const toBoard = new THREE.Matrix4(), bone = new THREE.Matrix4();
  const outlines = slices.map(() => new Float32Array(GRID.last + 1));
  const between = (slices[slices.length - 1] - slices[0]) / (slices.length - 1);
  const along = (i) => GRID.from + i * GRID.step;

  /** Inner face of the strap when no hand is under it. */
  function resting(y) {
    const f = clamp((y - y0) / dy, 0, inner.length - 1.001), i = Math.floor(f);
    return lerp(inner[i], inner[i + 1], f - i);
  }

  /** Highest point of the hand at each grid position. Points are rounded so that the leather does not step. */
  function outline() {
    for (const row of outlines) row.fill(0);
    for (let p = 0; p < under.length; p++) {
      const px = points[p * 3], py = points[p * 3 + 1], pz = points[p * 3 + 2];
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 4; k++) {
        const w = weights[p * 4 + k];
        if (!w) continue;
        const m = joints[p * 4 + k] * 16;
        x += w * (pose[m] * px + pose[m + 4] * py + pose[m + 8] * pz + pose[m + 12]);
        y += w * (pose[m + 1] * px + pose[m + 5] * py + pose[m + 9] * pz + pose[m + 13]);
        z += w * (pose[m + 2] * px + pose[m + 6] * py + pose[m + 10] * pz + pose[m + 14]);
      }
      x *= 1000;
      const row = (z * 1000 - slices[0]) / between, column = (y * 1000 - GRID.from) / GRID.step;
      if (row < -1.2 || row > slices.length + 0.2) continue;
      const rowEnd = Math.min(slices.length - 1, Math.floor(row + 1.2));
      const columnEnd = Math.min(GRID.last, Math.floor(column + 2.4));
      for (let j = Math.max(0, Math.ceil(row - 1.2)); j <= rowEnd; j++) {
        const top = x - (row - j) ** 2 * 2.5;
        for (let i = Math.max(0, Math.ceil(column - 2.4)); i <= columnEnd; i++) {
          const d = Math.abs(column - i);
          outlines[j][i] = Math.max(outlines[j][i], top - d * d * 0.8 - Math.max(0, d - 1) ** 2 * 45);
        }
      }
    }
  }

  /** Convex hull over one outline and the two ends, then softened where it bends. */
  function stretch(hand) {
    const hull = [];
    const add = (point) => {
      while (hull.length > 1) {
        const [a, b] = hull.slice(-2);
        if ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) < 0) break;
        hull.pop();
      }
      hull.push(point);
    };
    add([-END, resting(-END)]);
    hand.forEach((x, i) => {
      if (x > 105 && Math.abs(along(i)) < END - 1) add([along(i), x + 1.1]);
    });
    add([END, resting(END)]);
    let line = new Float32Array(GRID.last + 1);
    for (let i = 0, k = 0; i <= GRID.last; i++) {
      const y = along(i);
      while (k < hull.length - 2 && hull[k + 1][0] < y) k++;
      const [a, b] = [hull[k], hull[k + 1]];
      line[i] = Math.abs(y) > END ? resting(y) : lerp(a[1], b[1], clamp((y - a[0]) / (b[0] - a[0]), 0, 1));
    }
    for (let round = 0; round < 3; round++) {
      const next = line.slice();
      for (let i = 3; i < GRID.last - 2; i++) {
        next[i] = Math.max((line[i - 1] + 2 * line[i] + line[i + 1]) / 4, hand[i] + 0.7);
      }
      line = next;
    }
    return line;
  }

  return function fitStrap() {
    toBoard.copy(strap.parent.matrixWorld).invert();
    bones.forEach((b, i) => {
      bone.copy(toBoard).multiply(b.matrixWorld).multiply(boneInverses[i]).toArray(pose, i * 16);
    });
    if (pose.every((v, i) => Math.abs(v - lastPose[i]) < 1e-6)) return; // the hand has not moved
    lastPose.set(pose);
    outline();
    const lines = outlines.map(stretch);
    const out = laid.array;
    for (let i = 0; i < home.length; i += 3) {
      const x = home[i], y = home[i + 1], z = home[i + 2];
      const row = clamp((z - slices[0]) / between, 0, slices.length - 1.001), j = Math.floor(row);
      const column = clamp((y - GRID.from) / GRID.step, 0, GRID.last - 0.001), k = Math.floor(column);
      const near = lerp(
        lerp(lines[j][k], lines[j][k + 1], column - k),
        lerp(lines[j + 1][k], lines[j + 1][k + 1], column - k),
        row - j,
      );
      const free = 1 - clamp((Math.abs(y) - 200) / 8, 0, 1); // the ends stay in their metal holders
      out[i] = x + (near - resting(y)) * free;
      out[i + 1] = y;
      out[i + 2] = z;
    }
    laid.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

// ---------------------------------------------------------------------- skin

/** A plain studio: bright above, dark below, with three soft panels. Lights the skin only. */
function roomLight(renderer) {
  const scene = new THREE.Scene();
  const parts = [];
  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    parts.push(geometry, material);
    scene.add(mesh);
    return mesh;
  };
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 256;
  const pen = canvas.getContext("2d");
  const fade = pen.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of [[0, "#eef1ee"], [0.25, "#c4cbc6"], [0.45, "#87918b"], [0.6, "#4b554f"], [1, "#5d5f57"]]) {
    fade.addColorStop(at, color);
  }
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 4, 256);
  const walls = new THREE.CanvasTexture(canvas);
  walls.colorSpace = THREE.SRGBColorSpace;
  parts.push(walls);
  add(new THREE.SphereGeometry(20, 32, 32), new THREE.MeshBasicMaterial({ map: walls, side: THREE.BackSide }));
  for (const [width, height, color, strength, at] of [
    [7, 6, 0xfff4e8, 4.6, [-6, 7, 6]],
    [3, 7, 0xe9f2ee, 2.0, [9, 3, 2]],
    [9, 3, 0xffffff, 1.8, [1, 8, -6]],
  ]) {
    const panel = add(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }),
    );
    panel.position.set(...at);
    panel.lookAt(0, 0, 0);
  }
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.02);
  generator.dispose();
  for (const part of parts) part.dispose();
  return target;
}

const swap = (code, from, to) => {
  const out = code.replace(from, to);
  // A silent miss would leave a hand that is lit wrongly. Another three.js build must fail loudly.
  if (out === code) throw new Error("three.js shader chunk changed: " + from);
  return out;
};

/** Pass the shading data of the file to the fragment shader. */
function readHandData(shader, shadeWeights) {
  shader.uniforms.uShade = { value: shadeWeights };
  const varyings = "varying float vOcclusion, vAlong, vNail, vPressed;";
  const vertex = swap(shader.vertexShader, "#include <common>", `#include <common>
    attribute vec3 color;
    attribute vec4 _skin, _shade0, _shade1, _shade2;
    uniform float uShade[12];
    ${varyings}`);
  shader.vertexShader = swap(vertex, "#include <begin_vertex>", `#include <begin_vertex>
    vOcclusion = clamp(color.r
      + dot(_shade0, vec4(uShade[0], uShade[1], uShade[2], uShade[3]))
      + dot(_shade1, vec4(uShade[4], uShade[5], uShade[6], uShade[7]))
      + dot(_shade2, vec4(uShade[8], uShade[9], uShade[10], uShade[11])), 0.0, 1.0);
    vAlong = _skin.z;
    vNail = mod(_skin.x, 2.0);
    vPressed = _skin.y > 0.5 ? _skin.w / 255.0 * morphTargetInfluences[int(_skin.y + 0.5) - 1] : 0.0;`);
  shader.fragmentShader = swap(shader.fragmentShader, "#include <common>", "#include <common>\n" + varyings);
}
// The forearm fades out toward the elbow.
const FADE = "diffuseColor.a = 1.0 - smoothstep(138.0, 230.0, vAlong);";

/** Plain grey hands: the shape and the pose without the skin. */
function clayMaterial(normalMap, shadeWeights) {
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.77,
    normalMap,
    normalScale: new THREE.Vector2(0.7, -0.7),
    transparent: true,
  });
  material.onBeforeCompile = (shader) => {
    readHandData(shader, shadeWeights);
    let fragment = swap(shader.fragmentShader, "#include <map_fragment>", `
      diffuseColor.rgb = mix(vec3(0.48, 0.50, 0.51), vec3(0.61, 0.62, 0.63), vNail);
      ${FADE}`);
    fragment = swap(fragment, "#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.57, vNail);");
    shader.fragmentShader = swap(fragment, "#include <aomap_fragment>", `#include <aomap_fragment>
      float open = clamp(vOcclusion * 1.18, 0.0, 1.0);
      reflectedLight.indirectDiffuse *= open;
      reflectedLight.directDiffuse *= mix(1.0, open, 0.35);
      reflectedLight.indirectSpecular *= open * open;`);
  };
  material.customProgramCacheKey = () => "accordion-clay";
  return material;
}

/**
 * Light that enters skin spreads before it leaves, red the farthest. Each colour
 * is therefore lit with its own blurred normal, and only the highlights use the
 * sharp one. Occlusion darkens the indirect light, warmer than plain grey.
 */
function skinMaterial(source, shadeWeights, room) {
  const { map, normalMap, roughnessMap: surface } = source; // surface: r occlusion of the pores, g roughness
  for (const texture of [map, normalMap, surface]) texture.anisotropy = 4;
  const material = new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1, -1),
    roughness: 1,
    clearcoat: 0.12,
    clearcoatRoughness: 0.38,
    transparent: true,
    envMap: room,
    envMapIntensity: 0.62,
  });
  material.surfaceMap = surface; // keeps the texture reachable for disposal
  material.onBeforeCompile = (shader) => {
    readHandData(shader, shadeWeights);
    Object.assign(shader.uniforms, {
      uSurface: { value: surface },
      uWrap: { value: new THREE.Vector3(0.36, 0.17, 0.11) },
    });
    let fragment = swap(shader.fragmentShader, "#include <common>", `#include <common>
      uniform vec3 uWrap;
      uniform sampler2D uSurface;
      vec3 redNormal, greenNormal, blueNormal, surfaceData;`);
    // Pressed skin and nails turn pale.
    fragment = swap(fragment, "#include <map_fragment>", `
      surfaceData = texture2D(uSurface, vMapUv).rgb;
      diffuseColor.rgb = texture2D(map, vMapUv).rgb
        * mix(vec3(1.0), mix(vec3(1.03, 1.13, 1.12), vec3(1.04, 1.13, 1.10), vNail), clamp(vPressed, 0.0, 1.0));
      ${FADE}`);
    fragment = swap(fragment, "#include <roughnessmap_fragment>", "float roughnessFactor = clamp(surfaceData.g, 0.2, 1.0);");
    fragment = swap(fragment, "#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      {
        vec2 size = vec2(textureSize(normalMap, 0)), dx = dFdx(vNormalMapUv) * size, dy = dFdy(vNormalMapUv) * size;
        float lod = 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-6)), base = log2(size.x / 4096.0);
        vec3 n;
        n = textureLod(normalMap, vNormalMapUv, max(lod, 3.3 + base)).xyz * 2.0 - 1.0; n.xy *= normalScale; redNormal = normalize(tbn * n);
        n = textureLod(normalMap, vNormalMapUv, max(lod, 2.4 + base)).xyz * 2.0 - 1.0; n.xy *= normalScale; greenNormal = normalize(tbn * n);
        n = textureLod(normalMap, vNormalMapUv, max(lod, 1.6 + base)).xyz * 2.0 - 1.0; n.xy *= normalScale; blueNormal = normalize(tbn * n);
        n = textureLod(normalMap, vNormalMapUv, max(lod + 0.35, 0.9 + base)).xyz * 2.0 - 1.0; n.xy *= normalScale * 0.8; normal = normalize(tbn * n);
      }
      vec3 eye = normalize(vViewPosition);
      normal = normalize(mix(normal, nonPerturbedNormal, 0.45 * (1.0 - smoothstep(0.02, 0.30, dot(nonPerturbedNormal, eye)))));
      normal = normalize(normal + eye * max(0.0, 0.1 - dot(normal, eye)));`);
    fragment = swap(fragment, "#include <lights_physical_fragment>", `#include <lights_physical_fragment>
      material.clearcoat = mix(0.12, 0.55, vNail);
      material.clearcoatRoughness = mix(0.36, 0.10, vNail);`);
    fragment = swap(fragment, "#include <lights_physical_pars_fragment>", swap(
      THREE.ShaderChunk.lights_physical_pars_fragment,
      /reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert\( material\.diffuseColor \);\s*\}/,
      `vec3 facing = vec3(dot(redNormal, directLight.direction), dot(greenNormal, directLight.direction), dot(blueNormal, directLight.direction));
      vec3 wrap = uWrap * (1.0 - 0.7 * vNail), lit = clamp((facing + wrap) / (1.0 + wrap), 0.0, 1.0);
      reflectedLight.directDiffuse += lit * lit * (vec3(1.0) + 0.35 * wrap) * directLight.color * BRDF_Lambert( material.diffuseColor );
    }`));
    fragment = swap(fragment, "#include <lights_fragment_maps>", swap(
      THREE.ShaderChunk.lights_fragment_maps,
      "iblIrradiance += getIBLIrradiance( geometryNormal );",
      "iblIrradiance += vec3(getIBLIrradiance(redNormal).r, getIBLIrradiance(greenNormal).g, getIBLIrradiance(blueNormal).b);",
    ));
    // Shadows turn warm at their edge. The forearm keeps an even tone, because it ends in the air.
    fragment = swap(fragment, "#include <lights_fragment_begin>", swap(
      THREE.ShaderChunk.lights_fragment_begin,
      /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\([^;]*\)) : 1\.0;/g,
      `directLight.color *= ( directLight.visible && receiveShadow )
        ? pow( vec3( mix( $1, mix( 0.62, 0.95, smoothstep( 50.0, 170.0, vAlong ) ), smoothstep( 6.0, 50.0, vAlong ) ) ), vec3( 0.55, 0.95, 1.15 ) )
        : vec3( 1.0 );`,
    ));
    fragment = swap(fragment, "#include <aomap_fragment>", `#include <aomap_fragment>
      float open = clamp(vOcclusion * 1.18, 0.0, 1.0) * mix(1.0, surfaceData.r, 0.8), gloss = clamp(open * open * 1.1, 0.0, 1.0);
      vec3 dim = pow(vec3(open), vec3(0.72, 1.0, 1.16));
      reflectedLight.indirectDiffuse *= dim;
      reflectedLight.directDiffuse *= mix(vec3(1.0), dim, 0.35);
      reflectedLight.indirectSpecular *= gloss;
      reflectedLight.directSpecular *= mix(1.0, gloss, 0.5);
      clearcoatSpecularIndirect *= gloss;
      clearcoatSpecularDirect *= mix(1.0, gloss, 0.5);`);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => "accordion-skin";
  return material;
}
