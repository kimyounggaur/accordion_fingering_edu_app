import raw from "./steps.csv";
export const letters = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
export const flats = "C D♭ D E♭ E F G♭ G A♭ A B♭ B".split(" ");
export const names = "도 도♯ 레 레♯ 미 파 파♯ 솔 솔♯ 라 라♯ 시".split(" ");
export const flatNames = "도 레♭ 레 미♭ 미 파 솔♭ 솔 라♭ 라 시♭ 시".split(" ");
export const fingers = ["", "엄지", "검지", "중지", "약지", "소지"];
export const natural = [0, 2, 4, 5, 7, 9, 11];
export const octave = (m: number) => Math.floor(m / 12) - 1;
export const pitch = (m: number, flat = false) =>
  (flat ? flats : letters)[m % 12] + octave(m);
export const black = (m: number) => !natural.includes(m % 12);
export const frequency = (m: number) => 440 * 2 ** ((m - 69) / 12);
export function target(n: number, oct: number, sharp: boolean) {
  if (n < 1 || n > 7 || (sharp && (n === 3 || n === 7))) return null;
  return 12 * (oct + 1) + natural[n - 1] + Number(sharp);
}
let white = 0;
export const keys = Array.from({ length: 41 }, (_, i) => {
  const midi = i + 53,
    dark = black(midi),
    y = 50 + 20 * (dark ? white : white++ + 0.5);
  return {
    id: "treble-" + midi,
    midi,
    dark,
    x: dark ? 757 : 812,
    y,
    hinge: 716,
    width: dark ? 66 : 118,
    height: dark ? 12 : 19.4,
    depth: dark ? 2 : 4,
  };
});
export const rows = ["counter", "fund", "maj", "min", "seven", "dim"];
export const buttons = Array.from({ length: 120 }, (_, i) => {
  const col = Math.floor(i / 6) - 9,
    row = i % 6,
    pc = (((col * 7 + (row === 0 ? 4 : 0)) % 12) + 12) % 12;
  return {
    id: "bass:" + rows[row] + ":" + col,
    pc,
    col,
    row,
    x: 316 - 23 * row,
    y: 295 - col * 20 + (row - 1) * 8,
    depth: 2,
  };
});
export const profile = {
  id: "teaching-41-120",
  trebleMin: 53,
  trebleMax: 93,
  registers: [8, 16],
  trebleKeys: keys,
  bassButtons: buttons,
  bassVoicing: Array.from({ length: 12 }, (_, i) => 36 + i),
};
export const bassFor = (pc: number, row = 1) =>
  buttons
    .filter((b) => b.pc === pc && b.row === row)
    .sort((a, b) => Math.abs(a.col) - Math.abs(b.col) || b.col - a.col)[0];
export type Step = {
  id: string;
  midi: number;
  finger: number;
  source: string;
  evidence: string;
  review: string;
  spelling: string;
};
export const lessons: Record<string, Step[]> = { free: [] };
const ids: Record<string, string> = {
  C_position: "P-C",
  D_position: "P-D",
  C_major_1oct: "S-C",
  G_major_1oct: "S-G",
  F_major_1oct: "S-F",
};
const REQUIRED_HEADERS = [
  "exercise_id",
  "방향",
  "순번",
  "음명_옥타브",
  "계이름_고정도",
  "손가락번호",
  "출처",
  "페이지",
] as const;

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(field);
      field = "";
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw Error("닫히지 않은 CSV 따옴표가 있습니다.");
  fields.push(field);
  return fields;
}

export function parse(csv: string) {
  const [head, ...lines] = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const columns = parseCsvLine(head),
    seen = new Set<string>();
  for (const header of REQUIRED_HEADERS) {
    if (!columns.includes(header))
      throw Error("필수 CSV 열이 없습니다: " + header);
  }
  const colIndex = new Map(columns.map((name, idx) => [name, idx]));
  return lines.map((line, index) => {
    const cells = parseCsvLine(line),
      field = (name: string) => cells[colIndex.get(name)!] ?? "";
    const descending = field("방향") === "descending",
      exercise = field("exercise_id");
    const id = [exercise, field("방향"), field("순번")].join("/");
    const spelling = field("음명_옥타브")
      .replaceAll("#", "♯")
      .replaceAll("b", "♭");
    const solfege = field("계이름_고정도")
      .replaceAll("#", "♯")
      .replaceAll("b", "♭");
    const midi = keys.find((k) =>
      [pitch(k.midi), pitch(k.midi, true)].includes(spelling),
    )?.midi;
    const finger = Number(field("손가락번호")),
      lesson = ids[exercise] + (descending ? "-down" : "");
    if (
      !ids[exercise] ||
      seen.has(id) ||
      midi === undefined ||
      !bassFor(midi % 12) ||
      !Number.isInteger(finger) ||
      finger < 1 ||
      finger > 5 ||
      (solfege !== names[midi % 12] && solfege !== flatNames[midi % 12])
    )
      throw Error([index + 2, id, spelling].join(" "));
    seen.add(id);
    return {
      lesson,
      id,
      midi,
      finger,
      spelling,
      source: field("출처") + " · " + field("페이지"),
      evidence: descending ? "derived" : "source",
      review: "draft",
    };
  });
}
export const imported = parse(raw);
for (const step of imported) (lessons[step.lesson] ??= []).push(step);
function extra(id: string, notes: number[], finger: number, source: string) {
  lessons[id] = notes.map((midi, i) => ({
    id: id + "/" + i,
    midi,
    finger,
    source,
    spelling: pitch(midi),
    evidence: "teaching",
    review: "draft",
  }));
}
extra("BLACK-5", [61, 63, 66, 68, 70], 3, "NWAS 2015 · PDF 33쪽");
extra("B-C", [60, 60], 1, "Holzschuh · 왼손 입문 1쪽");
extra("W-C", [60, 60, 60], 1, "3/4박자 수업 예시");
extra("M-C", [60, 72, 48], 1, "AAA · PDF 1·6쪽");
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
};
export const isChordStep = (mode: string, index: number) =>
  mode === "back" && index % 3 !== 0;

export const bassName = (col: number, pc: number) =>
  (col < 0 ? flats : letters)[pc];

export function resolve(
  midi: number,
  mode = "match",
  lesson = "free",
  index = 0,
  single = false,
  rest = false,
) {
  const list = lessons[lesson];
  if (!list) throw Error("알 수 없는 레슨입니다: " + lesson);
  const step = list[index],
    pc = midi % 12,
    register = midi < 60 && !single ? 16 : 8;
  const key = keys.find((k) => k.midi === midi + (register === 16 ? 12 : 0));
  if (!key) {
    throw Error(
      midi < profile.trebleMin
        ? "이 설정의 최저 실음은 F3입니다."
        : "지원 음역을 벗어난 음입니다.",
    );
  }
  const finger =
    step?.finger ??
    (black(midi) ? 3 : [1, 2, 3, 1, 2, 3, 4][natural.indexOf(pc)]);
  const chord = isChordStep(mode, index);
  const bass =
    mode === "melody" ? null : bassFor(mode === "back" ? 0 : pc, chord ? 2 : 1);
  const left = bass ? (chord ? 3 : 4) : 0;
  return {
    midi,
    key,
    register,
    finger,
    bass,
    left,
    chord,
    rest: mode === "back" && rest,
    lesson,
    index,
    source: step?.source ?? "교육용 단음 운지",
    spelling: step?.spelling ?? pitch(midi),
    notes: bass ? (chord ? [48, 52, 55] : [profile.bassVoicing[bass.pc]]) : [],
  };
}
export type Note = ReturnType<typeof resolve>;
