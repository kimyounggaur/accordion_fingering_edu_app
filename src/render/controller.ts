import type { Note, Range } from "../music";

export type RenderContext = {
  range: Range;
  clipTime: number | null;
  playing: boolean;
  paused: boolean;
  standing: boolean;
  direction: number;
};
export type FrameState = RenderContext & {
  note: Note;
  time: number;
  openness: number;
  zoom: string;
  front: boolean;
  reduce: boolean;
  press: number;
};
type Preference = "auto" | "svg" | "3d" | "body";
type Kind = "hands" | "body";
type RendererHandle = {
  previewOnly: boolean;
  render(frame: FrameState): boolean;
  setVisible(visible: boolean): void;
  dispose(): void;
};
type Backend = {
  createRenderer(
    host: HTMLElement,
    kind: Kind,
    signal: AbortSignal,
    lost: (message: string) => void,
    allowPreview?: boolean,
  ): Promise<RendererHandle>;
};
declare const __ACCORDION_3D_MODULE__: string;
declare const __ACCORDION_AUTO_HANDS__: boolean;
let initialized = false;
let preference: Preference = "auto";
let sceneHost: HTMLElement | null = null;
let select: HTMLSelectElement | null = null;
let status: HTMLElement | null = null;
let latest: FrameState | null = null;
let state: { kind: Kind; renderer: RendererHandle } | null = null;
let pending: { kind: Kind; controller: AbortController } | null = null;
let moduleTask: Promise<Backend> | null = null;
let blocked = false;
let visible = false;
let lastStep = "";
let slowdown = 0;
let previousAt = 0;
let message = "";
const moduleURL =
  typeof __ACCORDION_3D_MODULE__ === "string" ? __ACCORDION_3D_MODULE__ : "";
const setStatus = (text: string) => {
  if (message === text) return;
  message = text;
  if (status) status.textContent = text;
};
/** Keep the semantic lesson and its SVG state intact throughout all backend switches. */
function show3d(show: boolean) {
  if (visible !== show) {
    const svg = document.getElementById("scene");
    if (svg) svg.style.visibility = show ? "hidden" : "visible";
    if (sceneHost) sceneHost.hidden = !show;
    visible = show;
  }
  state?.renderer.setVisible(show);
}
function stopRenderer() {
  pending?.controller.abort();
  pending = null;
  show3d(false);
  state?.renderer.dispose();
  state = null;
  slowdown = 0;
  previousAt = 0;
}
function failed(reason: string) {
  stopRenderer();
  blocked = true;
  setStatus(reason + " · 2D로 계속");
}
function allowedHands(frame: FrameState) {
  // The packaged original exercise clips are single-hand. Cross-hand accompaniment
  // and ad-hoc note combinations stay in SVG until a corresponding motion is certified.
  const n = frame.note;
  return (
    !!n.step?.clip &&
    frame.clipTime != null &&
    !!n.right !== !!n.leftTarget &&
    // Player's rear camera would obscure hand contacts. Use the SVG player layout.
    (frame.front || frame.zoom === "left" || frame.zoom === "right")
  );
}
function requestedKind(frame: FrameState): Kind | null {
  if (preference === "svg") return null;
  if (preference === "body") return "body";
  if (preference === "auto") {
    if (typeof __ACCORDION_AUTO_HANDS__ !== "boolean" || !__ACCORDION_AUTO_HANDS__) return null;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (connection?.saveData || frame.reduce) return null;
  }
  return allowedHands(frame) ? "hands" : null;
}
function backend(): Promise<Backend> {
  if (!moduleTask) {
    const url = new URL(moduleURL, document.baseURI);
    if (url.origin !== location.origin) throw new Error("3D 모듈 주소 불일치");
    moduleTask = (import(url.href) as Promise<Backend>).catch((error) => {
      moduleTask = null;
      throw error;
    });
  }
  return moduleTask;
}
function update(frame: FrameState) {
  if (!initialized || !sceneHost || document.hidden) return;
  const kind = requestedKind(frame);
  if (location.protocol === "file:" || !moduleURL) {
    if (state || pending) stopRenderer();
    setStatus(
      preference === "svg" || preference === "auto"
        ? "2D · 오프라인"
        : "오프라인판은 2D를 지원합니다.",
    );
    return;
  }
  if (!kind) {
    if (pending || state) stopRenderer();
    if (blocked) return;
    setStatus(
      preference === "svg"
        ? "2D 운지"
        : frame.reduce
          ? "2D · 동작 줄이기"
          : preference === "3d"
            ? "이 운지는 2D로 학습합니다. 원문 3D는 선율·왼손 단독 모드에서 확인하세요."
            : "2D 운지",
    );
    return;
  }
  if (blocked) return;
  if ((state && state.kind !== kind) || (pending && pending.kind !== kind))
    stopRenderer();
  if (!state) {
    if (pending) return;
    const controller = new AbortController();
    const request = { kind, controller };
    pending = request;
    setStatus("3D 준비 중 · 2D로 연습하세요");
    const timeout = window.setTimeout(() => {
      if (pending === request) failed("3D 준비 시간 초과");
    }, 15000);
    Promise.resolve()
      .then(backend)
      .then((m) =>
        m.createRenderer(sceneHost!, kind, controller.signal, failed, preference === "3d"),
      )
      .then((renderer) => {
        if (
          pending !== request ||
          controller.signal.aborted ||
          !latest ||
          requestedKind(latest) !== kind
        ) {
          renderer.dispose();
          return;
        }
        pending = null;
        state = { kind, renderer };
        lastStep = "";
        update(latest);
      })
      .catch((error) => {
        if (pending !== request || controller.signal.aborted) return;
        failed(error instanceof Error ? error.message : "3D 불러오기 실패");
      })
      .finally(() => clearTimeout(timeout));
    return;
  }
  const stepKey =
    frame.note.stepKey ?? frame.note.lesson + "/" + frame.note.index;
  // Do not change representation midway through sounding or transition on a cold load.
  const boundary =
    !frame.playing ||
    frame.paused ||
    frame.standing ||
    frame.time <= 120 ||
    (lastStep !== "" && lastStep !== stepKey);
  if (!visible && !boundary) return;
  lastStep = stepKey;
  try {
    const before = performance.now();
    const ok = state.renderer.render(frame);
    if (!ok) {
      show3d(false);
      setStatus("이 조합의 3D 검증 대기 · 2D 운지");
      return;
    }
    show3d(true);
    const now = performance.now();
    if (!frame.playing || frame.paused || frame.standing) slowdown = 0;
    else if (previousAt && (now - previousAt > 65 || now - before > 50))
      slowdown++;
    else slowdown = Math.max(0, slowdown - 1);
    previousAt = frame.playing && !frame.paused ? now : 0;
    if (slowdown > 12) {
      failed("기기 성능 보호");
      return;
    }
    setStatus(
      kind === "body"
        ? "3D 악기 보기 · 드래그 회전 · 운지는 2D 확대창"
        : state.renderer.previewOnly ? "3D 검수용 · 손가락 겹침 보완 중" : "3D 기하 검사 통과 · 실기자 감수 전",
    );
  } catch {
    failed("3D 렌더링 오류");
  }
}
export function submit3dFrame(frame: FrameState) {
  latest = frame;
  update(frame);
}
export function initRendererController() {
  if (initialized || typeof window === "undefined") return;
  const scene = document.getElementById("scene");
  select = document.getElementById("rendererMode") as HTMLSelectElement | null;
  status = document.getElementById("rendererStatus");
  if (!scene || !scene.parentElement || !select) return;
  initialized = true;
  sceneHost = document.createElement("div");
  sceneHost.id = "scene3d";
  sceneHost.hidden = true;
  sceneHost.style.cssText =
    "position:absolute;inset:0;overflow:hidden;touch-action:none;";
  sceneHost.setAttribute("aria-label", "3차원 아코디언 모델");
  scene.parentElement.append(sceneHost);
  preference = (
    ["auto", "svg", "3d", "body"].includes(select.value) ? select.value : "auto"
  ) as Preference;
  select.addEventListener("change", () => {
    preference = (
      ["auto", "svg", "3d", "body"].includes(select!.value)
        ? select!.value
        : "auto"
    ) as Preference;
    blocked = false;
    slowdown = 0;
    previousAt = 0;
    lastStep = "";
    stopRenderer();
    if (latest) update(latest);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopRenderer();
    else if (latest) update(latest);
  });
  window.addEventListener("pagehide", stopRenderer);
}
