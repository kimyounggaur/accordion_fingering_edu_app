declare module "*.csv" {
  const data: string;
  export default data;
}

declare module "three" {
  export class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
    copy(v: Vector3): this;
    addScaledVector(v: Vector3, s: number): this;
    lerp(v: Vector3, t: number): this;
    normalize(): this;
    project(camera: OrthographicCamera): this;
  }

  export interface Color {
    set(color: number): this;
  }

  export interface BufferGeometry {
    dispose(): void;
  }

  export interface Skeleton {
    dispose?(): void;
  }

  export interface CloseableBitmap {
    close?: () => void;
  }

  export interface Texture {
    isTexture: true;
    source?: { data?: CloseableBitmap };
    dispose(): void;
  }

  export interface Material {
    clone(): Material;
    dispose(): void;
    color?: Color;
    emissive?: Color;
    emissiveIntensity?: number;
    [key: string]: unknown;
  }

  export class Object3D {
    name: string;
    isMesh?: boolean;
    isSkinnedMesh?: boolean;
    position: Vector3;
    visible: boolean;
    receiveShadow: boolean;
    castShadow: boolean;
    frustumCulled: boolean;
    geometry?: BufferGeometry;
    skeleton?: Skeleton;
    material?: Material | Material[];
    userData: Record<string, number | undefined>;
    traverse(callback: (object: Object3D) => void): void;
    getObjectByName(name: string): Object3D | undefined;
    getWorldPosition(target: Vector3): Vector3;
    worldToLocal(vector: Vector3): Vector3;
    localToWorld(vector: Vector3): Vector3;
    updateMatrixWorld(force?: boolean): void;
  }

  export interface AnimationTrack {
    name: string;
  }

  export interface AnimationClip {
    name: string;
    duration: number;
    tracks: AnimationTrack[];
    clone(): AnimationClip;
  }

  export interface AnimationAction {
    time: number;
    paused: boolean;
    clampWhenFinished: boolean;
    reset(): this;
    setLoop(mode: number, repetitions: number): this;
    play(): this;
    stop(): this;
    setEffectiveWeight(weight: number): this;
    getClip(): AnimationClip;
  }

  export class AnimationMixer {
    constructor(root: Object3D);
    clipAction(clip: AnimationClip): AnimationAction;
    update(deltaTime: number): this;
    stopAllAction(): this;
    uncacheRoot(root: Object3D): void;
  }

  export class Scene {
    add(object: Object3D): this;
    remove(object: Object3D): this;
  }

  export class OrthographicCamera {
    left: number;
    right: number;
    top: number;
    bottom: number;
    position: Vector3;
    constructor(
      left: number,
      right: number,
      top: number,
      bottom: number,
      near: number,
      far: number,
    );
    lookAt(target: Vector3): void;
    updateProjectionMatrix(): void;
  }

  export class HemisphereLight extends Object3D {
    constructor(skyColor: number, groundColor: number, intensity: number);
  }

  export class DirectionalLight extends Object3D {
    position: Vector3;
    shadow: {
      camera: OrthographicCamera;
      mapSize: { set(width: number, height: number): void };
      normalBias: number;
      bias: number;
    };
    constructor(color: number, intensity: number);
  }

  export class WebGLRenderer {
    outputColorSpace: string;
    toneMapping: number;
    toneMappingExposure: number;
    shadowMap: {
      enabled: boolean;
      type: number;
      autoUpdate: boolean;
      needsUpdate: boolean;
    };
    constructor(parameters: {
      canvas: HTMLCanvasElement;
      alpha?: boolean;
      antialias?: boolean;
      powerPreference?: string;
    });
    setClearColor(color: number, alpha: number): void;
    setPixelRatio(value: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    render(scene: Scene, camera: OrthographicCamera): void;
    dispose(): void;
  }

  export const MathUtils: {
    lerp(x: number, y: number, t: number): number;
  };
  export const SRGBColorSpace: string;
  export const ACESFilmicToneMapping: number;
  export const PCFSoftShadowMap: number;
  export const LoopOnce: number;
}

declare module "three/addons/loaders/GLTFLoader.js" {
  import type { AnimationClip, Object3D } from "three";
  import type { MeshoptDecoderApi } from "three/addons/libs/meshopt_decoder.module.js";

  export interface GLTF {
    scene: Object3D;
    animations: AnimationClip[];
    asset?: { extras?: { revision?: string } };
  }

  export class GLTFLoader {
    setMeshoptDecoder(decoder: MeshoptDecoderApi): this;
    parseAsync(data: ArrayBuffer, path: string): Promise<GLTF>;
    loadAsync(url: string): Promise<GLTF>;
  }
}

declare module "three/addons/libs/meshopt_decoder.module.js" {
  export interface MeshoptDecoderApi {
    supported: boolean;
    ready?: Promise<unknown>;
    decodeGltfBuffer(
      target: Uint8Array,
      count: number,
      size: number,
      source: Uint8Array,
      mode: string,
      filter: string,
    ): void;
  }
  export const MeshoptDecoder: MeshoptDecoderApi;
}

declare module "three/addons/libs/meshopt-decoder-js.mjs" {
  import type { MeshoptDecoderApi } from "three/addons/libs/meshopt_decoder.module.js";
  export const MeshoptDecoder: MeshoptDecoderApi;
}
