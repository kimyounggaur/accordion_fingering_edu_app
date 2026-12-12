import layout from "../../data/accordion_layout.json";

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
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 7 ||
    ![3, 4, 5].includes(oct) ||
    typeof sharp !== "boolean" ||
    (sharp && (n === 3 || n === 7))
  )
    return null;
  return 12 * (oct + 1) + natural[n - 1] + Number(sharp);
}

export const trebleSizes = [26, 34, 37, 41];
export const bassSizes = [40, 48, 60, 72, 80, 96, 100, 120];
export type Range = { treble: number; bass: number };
export const defaultRange: Range = Object.freeze({ treble: 41, bass: 120 });
export const validRange = (range: Range) =>
  trebleSizes.includes(range?.treble) && bassSizes.includes(range?.bass);

export const rows = ["counter", "fund", "maj", "min", "seven", "dim"];
export const rowCodes = ["CB", "FB", "MAJ", "MIN", "SEV", "DIM"] as const;
export type Row = (typeof rowCodes)[number];
const kinds = [
  "bass",
  "bass",
  "major",
  "minor",
  "dominant7",
  "diminished7",
] as const;
export type Kind = (typeof kinds)[number];

export function uniqueIndex<T, K>(
  items: T[],
  getId: (item: T) => K,
  field: string,
) {
  const result = new Map<K, T>();
  for (const item of items) {
    const id = getId(item);
    if (result.has(id)) throw Error(field + " duplicate: " + id);
    result.set(id, item);
  }
  return result;
}

// Preserve the old SVG ids and coordinates for interaction, never mutate metre data.
export const keys = layout.keys.map((k) => {
  const dark = k.color === "black";
  return {
    id: "treble-" + k.midi,
    node: k.node,
    midi: k.midi,
    dark,
    sizes: k.sizes,
    white_index: k.white_index,
    x: dark ? 757 : 812,
    y: 290 - 1000 * k.y,
    hinge: 716,
    width: dark ? 66 : 118,
    height: dark ? 12 : 19.4,
    depth: dark ? 2 : 4,
    label: 841,
  };
});

export const buttons = layout.buttons
  .map((b) => {
    const row = b.row_index,
      rowCode = rowCodes[row],
      col = b.col;
    if (rowCode !== b.row || b.kind !== kinds[row])
      throw Error("accordion_layout.json: " + b.node + " row/kind");
    return {
      id: "bass:" + rows[row] + ":" + col,
      node: b.node,
      row,
      rowCode,
      col,
      row_ko: b.row_ko,
      column_root: b.column_root,
      kind: kinds[row],
      sound: b.sound,
      pc: b.pitch_class,
      sizes: b.sizes,
      sizes_5row: b.sizes_5row,
      mark: b.mark,
      x: 293 - 23 * (row - 1),
      y: 295 - 20 * col - 10 * (row - 1),
      depth: 2,
    };
  })
  .sort((a, b) => a.col - b.col || a.row - b.row);

export type Key = (typeof keys)[number];
export type Button = (typeof buttons)[number];
export const keyByMidi = uniqueIndex(
  keys,
  (k) => k.midi,
  "accordion_layout.json midi",
);
export const buttonByRowCol = uniqueIndex(
  buttons,
  (b) => b.rowCode + ":" + b.col,
  "accordion_layout.json row/col",
);
export const nodeByName = uniqueIndex(
  [...keys, ...buttons],
  (p) => p.node,
  "accordion_layout.json node",
);

export const keyAvailable = (k: Key, range: Range = defaultRange) =>
  k.sizes.includes(range.treble);
export const buttonAvailable = (b: Button, range: Range = defaultRange) =>
  b.sizes.includes(range.bass) || b.sizes_5row.includes(range.bass);

export const profile = {
  id: "teaching-41-120",
  trebleMin: 53,
  trebleMax: 93,
  registers: [8, 16],
  trebleKeys: keys,
  bassButtons: buttons,
  bassVoicing: Array.from({ length: 12 }, (_, i) => 36 + i),
};

// Enharmonic duplicates exist on larger bass boards. Only matching mode may choose one.
export const bassFor = (
  pc: number,
  row = 1,
  range: Range = defaultRange,
): Button | undefined =>
  buttons
    .filter((b) => b.pc === pc && b.row === row && buttonAvailable(b, range))
    .sort((a, b) => Math.abs(a.col) - Math.abs(b.col) || b.col - a.col)[0];

export function voicing(button: Button) {
  const pc = button.pc;
  if (button.kind === "bass") return [profile.bassVoicing[pc]];
  if (button.kind === "diminished7") return [];
  const intervals = {
    major: [0, 4, 7],
    minor: [0, 3, 7],
    dominant7: [0, 4, 10],
  };
  return intervals[button.kind].map((i) => 48 + pc + i);
}
