import { lessonById, type Evidence, type Finger, type Review } from "./catalog";
import {
  type Button,
  type Kind,
  type Range,
  type Row,
  bassFor,
  black,
  buttonAvailable,
  buttonByRowCol,
  defaultRange,
  keyAvailable,
  keyByMidi,
  names,
  natural,
  pitch,
  validRange,
  voicing,
} from "./profiles";

export type Right = {
  soundMidi: number;
  keyMidi: number;
  register: 8 | 16;
  node: string;
  spelling: string;
  solfege: string;
  finger: Finger;
  thumbUnder: boolean;
  handGroup: number | null;
};
export type Left = {
  node: string;
  row: Row;
  col: number;
  kind: Kind;
  sound: string;
  pitchClass: number;
  finger: Exclude<Finger, 1>;
  notes: readonly number[];
};
export type Hands =
  { right: Right; left: Left | null } | { right: null; left: Left };
export type Answer =
  | { type: "midi"; value: number }
  | { type: "button"; node: string }
  | { type: "beat" };
export type ResolvedStep = Hands & {
  lessonId: string;
  n: number;
  key: string;
  clip: string | null;
  png: string | null;
  expected: Answer;
  evidence: Evidence;
  source: string;
  page: string | null;
  review: Review;
  leftSource: string | null;
  solfege: string;
};
export type FailureCode =
  | "INVALID_INPUT"
  | "KEY_OUTSIDE"
  | "BASS_OUTSIDE"
  | "UNKNOWN_NODE"
  | "LESSON_UNAVAILABLE";
export type Result =
  { ok: true; step: ResolvedStep } | { ok: false; code: FailureCode };
export type ResolveRequest = {
  lessonId: string;
  n: number;
  mode: string;
  midi?: number | null;
  single?: boolean;
  rest?: boolean;
  range?: Range;
};

function leftTarget(b: Button, finger: Left["finger"]): Left {
  return {
    node: b.node,
    row: b.rowCode,
    col: b.col,
    kind: b.kind,
    sound: b.sound,
    pitchClass: b.pc,
    finger,
    notes: voicing(b),
  };
}

// Resolve a one-based lesson step. Do not infer a left-hand answer from a pitch.
export function resolveStep(request: ResolveRequest): Result {
  if (!request || typeof request !== "object")
    return { ok: false, code: "INVALID_INPUT" };
  const {
    lessonId,
    n,
    mode,
    midi,
    single = false,
    rest = false,
    range = defaultRange,
  } = request;
  if (
    !validRange(range) ||
    typeof lessonId !== "string" ||
    !Number.isInteger(n) ||
    n < 1 ||
    typeof single !== "boolean" ||
    typeof rest !== "boolean" ||
    !["left", "match", "back", "melody"].includes(mode)
  )
    return { ok: false, code: "INVALID_INPUT" };
  const list = lessonById.get(lessonId);
  if (
    !list ||
    (lessonId === "free" ? n !== 1 : n > list.length) ||
    (single && lessonId === "M-C")
  )
    return { ok: false, code: "LESSON_UNAVAILABLE" };
  const item = list[n - 1];
  const beat = lessonId === "B-C" || lessonId === "W-C";
  const leftOnly = item?.midi === null;
  if (leftOnly !== (mode === "left") || beat !== (mode === "back"))
    return { ok: false, code: "LESSON_UNAVAILABLE" };
  if (item && midi != null && item.midi !== midi)
    return { ok: false, code: "INVALID_INPUT" };
  const common = {
    lessonId,
    n,
    key: item?.id ?? "free/" + midi,
    clip: item?.clip ?? null,
    png: item?.png ?? null,
    evidence: item?.evidence ?? "teaching",
    source: item?.source ?? "교육용 단음 운지",
    page: item?.page ?? null,
    review: item?.review ?? "pending",
  };
  if (leftOnly) {
    const b = buttonByRowCol.get(item.row + ":" + item.col);
    if (!b || b.node !== item.node || item.finger === 1)
      return { ok: false, code: "UNKNOWN_NODE" };
    if (!buttonAvailable(b, range)) return { ok: false, code: "BASS_OUTSIDE" };
    return {
      ok: true,
      step: {
        ...common,
        right: null,
        left: leftTarget(b, item.finger),
        expected: { type: "button", node: b.node },
        leftSource: item.source,
        solfege: item.solfege,
      },
    };
  }

  const m = item?.midi ?? midi;
  if (m == null || !Number.isInteger(m) || m < 48 || m > 83)
    return { ok: false, code: "INVALID_INPUT" };
  const register = m < 60 && !single ? 16 : 8;
  const key = keyByMidi.get(m + (register === 16 ? 12 : 0));
  if (!key || !keyAvailable(key, range))
    return { ok: false, code: "KEY_OUTSIDE" };
  if (item && item.node !== key.node)
    return { ok: false, code: "UNKNOWN_NODE" };
  const pc = m % 12;
  const naturalFingers: Finger[] = [1, 2, 3, 1, 2, 3, 4];
  const right: Right = {
    soundMidi: m,
    keyMidi: key.midi,
    register,
    node: key.node,
    finger:
      item?.finger ?? (black(m) ? 3 : naturalFingers[natural.indexOf(pc)]),
    spelling: item?.spelling ?? pitch(m),
    solfege: item?.solfege ?? names[pc],
    thumbUnder: item?.thumbUnder ?? false,
    handGroup: item?.handGroup ?? null,
  };
  if (beat) {
    const b = buttonByRowCol.get(item.row + ":" + item.col);
    if (!b) return { ok: false, code: "UNKNOWN_NODE" };
    if (!buttonAvailable(b, range)) return { ok: false, code: "BASS_OUTSIDE" };
    const left = leftTarget(b, b.rowCode === "FB" ? 4 : 3);
    return {
      ok: true,
      step: {
        ...common,
        right: rest ? null : right,
        left,
        expected: { type: "beat" },
        leftSource: item.source,
        solfege: b.rowCode === "FB" ? "도" : "도 장화음",
      },
    };
  }
  let left: Left | null = null;
  if (mode === "match") {
    const b = bassFor(pc, 1, range);
    if (!b) return { ok: false, code: "BASS_OUTSIDE" };
    left = leftTarget(b, 4);
  }
  return {
    ok: true,
    step: {
      ...common,
      right,
      left,
      expected: { type: "midi", value: m },
      leftSource: left ? "왼손 교육용 대응" : null,
      solfege: right.solfege,
    },
  };
}

export function matches(step: ResolvedStep, answer: Answer): boolean {
  const target = step.expected;
  if (target.type === "midi")
    return answer.type === "midi" && answer.value === target.value;
  if (target.type === "button")
    return answer.type === "button" && answer.node === target.node;
  return answer.type === "beat";
}

// Legacy SVG/audio adapter. No fake right-hand key or tone during left-hand exercises.
export function asNote(step: ResolvedStep) {
  const { right, left } = step;
  const bass = left ? buttonByRowCol.get(left.row + ":" + left.col)! : null;
  return {
    step,
    stepKey: step.key,
    clip: step.clip,
    right,
    leftTarget: left,
    midi: right?.soundMidi ?? null,
    key: right ? keyByMidi.get(right.keyMidi)! : null,
    register: right?.register ?? 8,
    finger: right?.finger ?? 0,
    bass,
    left: left?.finger ?? 0,
    chord: left !== null && left.kind !== "bass",
    rest: right === null,
    lesson: step.lessonId,
    index: step.n - 1,
    source: [step.source, step.page].filter(Boolean).join(" · "),
    spelling: right?.spelling ?? left!.sound,
    solfege: step.solfege,
    notes: left ? [...left.notes] : [],
  };
}
export type Note = ReturnType<typeof asNote>;

export const errorText: Record<FailureCode, string> = {
  INVALID_INPUT: "입력한 음과 현재 연습 단계를 확인하세요.",
  KEY_OUTSIDE:
    "이 건반 범위에서 낼 수 없는 음이에요. 건반 수나 레지스터 설정을 확인하세요.",
  BASS_OUTSIDE: "선택한 베이스에 해당 버튼이 없어요.",
  UNKNOWN_NODE: "악기 배치에서 해당 부품을 찾지 못했어요.",
  LESSON_UNAVAILABLE: "선택한 설정에서는 이 수업을 진행할 수 없어요.",
};

export function resolve(
  midi: number | null,
  mode = "match",
  lesson = "free",
  index = 0,
  single = false,
  rest = false,
  range: Range = defaultRange,
): Note {
  const result = resolveStep({
    lessonId: lesson,
    n: index + 1,
    mode,
    midi,
    single,
    rest,
    range,
  });
  if (result.ok) return asNote(result.step);
  const message =
    result.code === "BASS_OUTSIDE" && mode === "match" && midi != null
      ? "선택한 베이스에 " +
        names[midi % 12] +
        " 기본음이 없어요. 선율로 들어 보세요."
      : errorText[result.code];
  throw Object.assign(new Error(message), { code: result.code });
}
