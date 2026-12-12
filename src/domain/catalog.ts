import originals from "../../data/accordion_exercises.json";
import raw from "../steps.csv";
import {
  type Row,
  fingers,
  keyByMidi,
  keys,
  flatNames,
  names,
  nodeByName,
  pitch,
  uniqueIndex,
} from "./profiles";

export type Evidence = "source" | "derived" | "teaching";
export type Finger = 1 | 2 | 3 | 4 | 5;
export type Review = "pending" | "approved" | "held";
export type Step = {
  id: string;
  n: number;
  midi: number | null;
  node: string;
  row: Row | null;
  col: number | null;
  finger: Finger;
  thumbUnder: boolean;
  handGroup: number | null;
  source: string;
  page: string | null;
  evidence: Evidence;
  review: Review;
  spelling: string;
  solfege: string;
  clip: string | null;
  png: string | null;
};

export const titles: Record<string, string> = {
  free: "자유 연습",
  "P-C": "C 포지션",
  "P-D": "D 포지션",
  "S-C": "다장조 상행",
  "S-C-down": "다장조 하행",
  "S-G": "사장조 상행",
  "S-G-down": "사장조 하행",
  "S-F": "바장조 상행",
  "S-F-down": "바장조 하행",
  "BLACK-5": "검은건반 5음",
  "B-C": "C 베이스와 장화음",
  "W-C": "3박자 반주",
  "M-C": "세 옥타브 비교",
  "L-C": "왼손 C 베이스와 장화음",
  "L-G": "왼손 G 베이스와 장화음",
  "L-F": "왼손 F 베이스와 장화음",
  "L-ALT-C": "왼손 C 장화음 교대",
  "L-ALT-G7": "왼손 G7 교대",
  "L-ALT-DM": "왼손 Dm 교대",
  "L-SC-UP": "왼손 다장조 상행",
  "L-SC-DOWN": "왼손 다장조 하행",
};

const clipIds: Record<string, string> = {
  Ex_C_position: "P-C",
  Ex_D_position: "P-D",
  Ex_C_major_1oct_ascending: "S-C",
  Ex_G_major_1oct_ascending: "S-G",
  Ex_F_major_1oct_ascending: "S-F",
  Ex_LH_C_bass_chord: "L-C",
  Ex_LH_G_bass_chord: "L-G",
  Ex_LH_F_bass_chord: "L-F",
  Ex_LH_alt_bass_C_major: "L-ALT-C",
  Ex_LH_alt_bass_G7: "L-ALT-G7",
  Ex_LH_alt_bass_Dm: "L-ALT-DM",
  Ex_LH_C_major_bass_scale_ascending: "L-SC-UP",
  Ex_LH_C_major_bass_scale_descending: "L-SC-DOWN",
};
const clipName = (id: string, direction: string) =>
  "Ex_" +
  id +
  (direction === "ascending" || direction === "descending"
    ? "_" + direction
    : "");
const spell = (s: string) => s.replace("#", "♯").replace("b", "♭");
function isFinger(f: number): f is Finger {
  return Number.isInteger(f) && f >= 1 && f <= 5;
}

// This fixed CSV has no quoted fields. Reject schema drift instead of silently shifting a cell.
export function parse(csv: string) {
  const [header, ...lines] = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const columns = header.split(","),
    seen = new Set<string>();
  return lines.map((line, i) => {
    const cells = line.split(",");
    const field = (name: string) => cells[columns.indexOf(name)] ?? "";
    const exercise = field("exercise_id"),
      direction = field("방향"),
      n = Number(field("순번"));
    const id = ["right", exercise, direction, n].join("/");
    const desc = direction === "descending";
    const base = clipIds[clipName(exercise, desc ? "ascending" : direction)];
    const spelling = spell(field("음명_옥타브")),
      solfege = field("계이름_고정도");
    const key = keys.find(
      (k) => pitch(k.midi) === spelling || pitch(k.midi, true) === spelling,
    );
    const finger = Number(field("손가락번호"));
    if (
      cells.length !== columns.length ||
      field("악기") !== "piano_accordion" ||
      field("손") !== "right" ||
      !base ||
      base.startsWith("L-") ||
      (base.startsWith("P-")
        ? direction !== "position"
        : !["ascending", "descending"].includes(direction)) ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > (base.startsWith("P-") ? 5 : 8) ||
      seen.has(id) ||
      !key ||
      !isFinger(finger) ||
      fingers[finger] !== field("손가락명") ||
      solfege !== (spelling.includes("♭") ? flatNames : names)[key.midi % 12] ||
      !field("출처") ||
      !field("페이지")
    )
      throw Error(
        "steps.csv row " + (i + 2) + " " + id + " " + spelling + " " + finger,
      );
    seen.add(id);
    const step: Step = {
      id,
      n,
      midi: key.midi,
      node: key.node,
      row: null,
      col: null,
      finger,
      spelling,
      solfege,
      source: field("출처"),
      page: field("페이지"),
      evidence: desc ? "derived" : "source",
      review: "pending",
      thumbUnder: false,
      handGroup: null,
      clip: null,
      png: null,
    };
    return { ...step, lesson: base + (desc ? "-down" : "") };
  });
}
export const imported = parse(raw);
export const clipByName = uniqueIndex(
  originals.exercises,
  (ex) => ex.clip,
  "accordion_exercises.json clip",
);

export function makeCatalog(
  exercises: typeof originals.exercises,
  csv = imported,
) {
  const result: Record<string, Step[]> = { free: [] };
  const byTuple = uniqueIndex(csv, (s) => s.id, "steps.csv id");
  const pictures = new Set<string>();
  let rightCount = 0;
  for (const ex of exercises) {
    const { clip, exercise_id, hand, direction } = ex;
    const lesson = clipIds[clip];
    const expectedDirection = lesson?.startsWith("P-")
      ? "position"
      : lesson === "L-SC-DOWN"
        ? "descending"
        : lesson?.startsWith("S-") || lesson === "L-SC-UP"
          ? "ascending"
          : "pattern";
    if (
      !lesson ||
      result[lesson] ||
      clip !== clipName(exercise_id, direction) ||
      direction !== expectedDirection ||
      hand !== (lesson.startsWith("L-") ? "left" : "right") ||
      !ex.source ||
      !ex.page ||
      !ex.verified
    )
      throw Error(
        "accordion_exercises.json clip/hand/direction " +
          clip +
          " " +
          direction,
      );
    result[lesson] = ex.steps.map((s, i): Step => {
      const id = clip + "/" + s.n;
      const error = (field: string) =>
        Error("accordion_exercises.json " + id + " " + field);
      const p = nodeByName.get(s.node);
      if (!p) throw error("unknown node " + s.node);
      if (s.n !== i + 1) throw error("n expected " + (i + 1));
      if (!isFinger(s.finger)) throw error("finger " + s.finger);
      if (
        s.png !== clip.slice(3) + "_" + String(s.n).padStart(2, "0") + ".png" ||
        pictures.has(s.png)
      )
        throw error("png " + s.png);
      pictures.add(s.png);
      const common = {
        id,
        n: s.n,
        clip,
        png: s.png,
        node: s.node,
        finger: s.finger,
        source: ex.source,
        page: ex.page,
        solfege: s.solfege,
        evidence: "source",
        review: "pending",
      } as const;
      if (hand === "right") {
        if (
          !("midi" in s) ||
          !("midi" in p) ||
          s.midi !== p.midi ||
          s.color !== (p.dark ? "black" : "white") ||
          typeof s.thumb_under !== "boolean" ||
          !Number.isInteger(s.hand_group)
        )
          throw error("key/midi/color/group " + s.node);
        const key = [hand, exercise_id, direction, s.n].join("/");
        const row = byTuple.get(key);
        if (
          !row ||
          row.midi !== s.midi ||
          row.spelling !== spell(s.sound) ||
          row.solfege !== s.solfege ||
          row.finger !== s.finger ||
          row.source !== ex.source ||
          row.page !== ex.page
        )
          throw error("steps.csv mismatch " + key);
        rightCount++;
        return {
          ...common,
          midi: s.midi,
          row: null,
          col: null,
          spelling: spell(s.sound),
          thumbUnder: s.thumb_under,
          handGroup: s.hand_group,
        };
      }
      if (
        !("row" in s) ||
        !("row" in p) ||
        s.row !== p.rowCode ||
        s.col !== p.col ||
        s.kind !== p.kind ||
        s.sound !== p.sound ||
        s.finger === 1
      )
        throw error("button row/col/kind/sound/finger " + s.node);
      return {
        ...common,
        midi: null,
        row: p.rowCode,
        col: p.col,
        spelling: s.sound,
        thumbUnder: false,
        handGroup: null,
      };
    });
  }
  if (
    rightCount !== 34 ||
    pictures.size !== 68 ||
    csv.length !== 58 ||
    exercises.length !== 13
  )
    throw Error(
      "accordion_exercises.json / steps.csv expected 13 clips, 68 steps, 34 joins, 58 rows",
    );
  for (const step of csv
    .filter((s) => s.evidence === "derived")
    .sort((a, b) => a.n - b.n)) {
    const orig = result[step.lesson.slice(0, -5)]?.at(-step.n);
    const derived = (result[step.lesson] ??= []);
    if (
      !orig ||
      step.n !== derived.length + 1 ||
      step.spelling !== orig.spelling ||
      step.finger !== orig.finger
    )
      throw Error("steps.csv descending order " + step.id);
    derived.push(step);
  }
  // Explicit beats are essential when two successive beats use the same button.
  function extra(
    id: string,
    notes: number[],
    finger: Finger,
    source: string,
    beats: Row[] = [],
  ) {
    result[id] = notes.map((midi, i) => {
      const row = beats[i] ?? null;
      return {
        id: id + "/" + (i + 1),
        n: i + 1,
        midi,
        finger,
        source,
        node: keyByMidi.get(midi < 60 ? midi + 12 : midi)!.node,
        spelling: pitch(midi),
        solfege: names[midi % 12],
        row,
        col: row ? 0 : null,
        evidence: "teaching",
        review: "pending",
        page: null,
        thumbUnder: false,
        handGroup: null,
        clip: null,
        png: null,
      };
    });
  }
  extra("BLACK-5", [61, 63, 66, 68, 70], 3, "NWAS 2015 · PDF 33쪽");
  extra("B-C", [60, 60], 1, "Holzschuh · 왼손 입문 1쪽", ["FB", "MAJ"]);
  extra("W-C", [60, 60, 60], 1, "3/4박자 수업 예시", ["FB", "MAJ", "MAJ"]);
  extra("M-C", [60, 72, 48], 1, "AAA · PDF 1·6쪽");
  for (const id of Object.keys(titles))
    if (!result[id] || (id.endsWith("-down") && result[id].length !== 8))
      throw Error("Missing lesson: " + id);
  return result;
}

export const lessons = makeCatalog(originals.exercises);
export const lessonById = new Map(Object.entries(lessons));
