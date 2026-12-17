// Map the original app's physical note and fingering to exact R3 authored segments.
// Never translate a neighboring note's motion or substitute a different finger.
import type { Note } from "./music";
import { r3Lessons, type R3Hand, type R3Lesson, type R3Step } from "./r3-catalogue";
export { r3Lessons };
export type { R3Hand, R3Lesson, R3Step } from "./r3-catalogue";

export type R3Slice = R3Step & {
  clip: string;
  hand: R3Hand;
  step: number;
  timeAt(ms: number): number;
};
export type R3Selection = { right?: R3Slice; left?: R3Slice };

const lessonMap: Readonly<Record<string, string>> = {
  "P-C": "Ex_C_position",
  "P-D": "Ex_D_position",
  "S-C": "Ex_C_major_1oct_ascending",
  "S-G": "Ex_G_major_1oct_ascending",
  "S-F": "Ex_F_major_1oct_ascending",
};
const bassLessonMap: Readonly<Record<string, string>> = {
  "B-C": "Ex_LH_C_bass_chord",
};
const rows = ["CB", "FB", "MAJ", "MIN", "SEV", "DIM"] as const;
const letters = ["C","Cs","D","Ds","E","F","Fs","G","Gs","A","As","B"];

// Both key and button names are instrument part IDs in the GLB inventory.
// Enharmonic spelling and sounding octave are intentionally not used.
export function keyNode(midi: number): string | null {
  if (!Number.isInteger(midi) || midi < 53 || midi > 93) return null;
  return "Key_" + letters[midi % 12] + (Math.floor(midi / 12) - 1);
}
export function bassNode(bass: NonNullable<Note["bass"]>): string | null {
  const { row, col, pc } = bass;
  if (!Number.isInteger(row) || row < 0 || row >= rows.length ||
      !Number.isInteger(col) || col < -9 || col > 10 ||
      ((col*7 + (row === 0 ? 4 : 0)) % 12 + 12) % 12 !== pc) return null;
  return "Btn_" + rows[row] + "_" + (col < 0 ? "m" : col > 0 ? "p" : "c") +
    String(Math.abs(col)).padStart(2, "0");
}

function timeAt(s: R3Step, ms: number) {
  // The UI uses a 980ms step with a 350–800ms sound gate. Remap its
  // phase boundaries into the existing continuous GLB clip; do not invent poses.
  const t = s.time;
  const x = [0, 100, 300, 350, 800, 950, 980];
  const y = [t.start, t.start, t.touch, t.full, t.release, t.returned, t.end];
  if (!Number.isFinite(ms) || ms <= 0) return y[0];
  if (ms >= 980) return y[y.length-1];
  let i = 1;
  while (ms > x[i]) i++;
  return y[i-1] + (y[i] - y[i-1]) * ((ms - x[i-1]) / (x[i] - x[i-1]));
}
function makeSlice(lesson: R3Lesson, step: R3Step): R3Slice {
  return { ...step, clip: lesson.clip, hand: lesson.hand, step: step.n,
    timeAt: (ms) => timeAt(step, ms) };
}
const slices = r3Lessons.flatMap(l => l.steps.map(s => makeSlice(l, s)));
const index = new Map(slices.map(s => [s.clip + "#" + s.step, s]));
export function sliceFor(clip: string, n: number): R3Slice | undefined {
  return index.get(clip + "#" + n);
}

function selectSlice(hand: R3Hand, node: string | null, finger: number, clip: string | undefined, step: number, midiOrPc: number): R3Slice | undefined {
  if (!node) return undefined;
  const candidates = slices.filter(s => s.hand === hand && s.node === node &&
    s.finger === finger && (hand === "right" ? s.midi : s.pc) === midiOrPc);
  return candidates.find(s => s.clip === clip && s.step === step) ??
    candidates.find(s => s.clip === clip) ?? candidates[0];
}

/**
 * Return exact independent authored segments, or null if any active hand
 * cannot be represented. The caller must show the original SVG in that case.
 * The right/left and Bellows_Open channels have disjoint targets in R3.
 * Consecutive separate slice selections are intentionally discrete; creating
 * a blended motion between them is outside the audit scope.
 */
export function resolveR3(note: Note): R3Selection | null {
  const out: R3Selection = {};
  if (!note.rest) {
    const right = selectSlice("right", keyNode(note.key.midi), note.finger,
      lessonMap[note.lesson], note.index + 1, note.key.midi);
    if (!right) return null;
    out.right = right;
  }
  if (note.bass) {
    const left = selectSlice("left", bassNode(note.bass), note.left,
      bassLessonMap[note.lesson], note.index + 1, note.bass.pc);
    if (!left) return null;
    out.left = left;
  }
  return out.right || out.left ? out : null;
}

/** Use in the separate R3 practice catalogue for an exact lesson step. */
export function r3LessonSelection(clip: string, n: number): R3Selection | null {
  const s = sliceFor(clip, n);
  return s ? { [s.hand]: s } : null;
}
