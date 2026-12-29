import type { DirectionalLight, Object3D, Vector3, WebGLRenderer } from "three";

export interface HandLook {
  /** Lay the strap on the hand. Call after every pose change, once the world matrices are current. */
  update(): void;
  /** Plain grey hands instead of the skin. */
  setClay(on: boolean): void;
  /** Draw the light of the room again after the WebGL context was restored. */
  relight(): void;
  dispose(): void;
}
/** Null when the model does not carry the data of the two-hand file. */
export function dressHands(root: Object3D, renderer: WebGLRenderer): HandLook | null;

export interface CloseLight {
  light: DirectionalLight;
  /** center: what the camera looks at (m). span: the longer side of the view (m). pixels: the same side on the screen. */
  aim(center: Vector3, span: number, pixels: number): void;
}
export function closeLight(key: DirectionalLight): CloseLight;

export function strapFitter(strap: Object3D, hand: Object3D): () => void;
