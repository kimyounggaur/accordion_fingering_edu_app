// Validate the source files and exercise the actual offline domain bundle.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

function readInput(name) {
  const file = "data/accordion_" + name + ".json";
  const bytes = readFileSync(file);
  return {
    file,
    hash: createHash("sha256").update(bytes).digest("hex"),
    json: JSON.parse(bytes),
  };
}
const layout = readInput("layout"),
  catalog = readInput("exercises");
const { keys, buttons } = layout.json,
  { exercises } = catalog.json;
assert.equal(layout.json.version, "1.1", layout.file + " version");
assert.equal(layout.json.units, "m", layout.file + " units");
assert.equal(catalog.json.version, "1.0", catalog.file + " version");
assert.equal(keys.length, 41, layout.file + " keys");
assert.equal(buttons.length, 120, layout.file + " buttons");
assert.equal(
  new Set([...keys, ...buttons].map((x) => x.node)).size,
  161,
  "distinct node names",
);
assert.equal(exercises.length, 13, "clip count");
assert.equal(
  new Set(exercises.map((x) => x.exercise_id)).size,
  12,
  "distinct exercise IDs",
);
assert.equal(
  exercises.reduce((n, x) => n + x.steps.length + 2, 0),
  94,
  "source duration",
);

const { outputFiles } = await build({
  entryPoints: ["src/music.ts"],
  bundle: true,
  write: false,
  format: "esm",
  loader: { ".csv": "text" },
  charset: "utf8",
});
const {
  trebleSizes,
  bassSizes,
  defaultRange,
  keyByMidi,
  buttonByRowCol,
  nodeByName,
  buttonAvailable,
  keyAvailable,
  voicing,
  lessons,
  lessonById,
  titles,
  clipByName,
  imported,
  makeCatalog,
  parse,
  target,
  resolve,
  resolveStep,
  asNote,
  matches,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
).catch((e) => {
  throw Error("Music catalog: " + e.message);
});

assert.equal(keyByMidi.size, 41);
assert.equal(buttonByRowCol.size, 120);
assert.equal(nodeByName.size, 161);
assert.equal(clipByName.size, 13);
assert.equal(lessonById.size, 21);
assert.deepEqual([...lessonById.keys()].sort(), Object.keys(titles).sort());
assert.equal(imported.length, 58);
assert.equal(imported.filter((s) => s.evidence === "source").length, 34);
const allSteps = Object.values(lessons).flat();
assert.equal(new Set(allSteps.map((x) => x.id)).size, allSteps.length);
assert.equal(
  allSteps.filter((x) => x.evidence === "derived" && !x.clip).length,
  24,
);
assert.equal(
  allSteps.filter((x) => x.evidence === "teaching" && !x.clip).length,
  13,
);
assert.equal(
  new Set(allSteps.filter((x) => x.clip).map((x) => x.png)).size,
  68,
);
assert.equal(
  allSteps.every((x) => x.review === "pending"),
  true,
);

const keyboardBounds = new Map([
  [26, [59, 84]],
  [34, [55, 88]],
  [37, [53, 89]],
  [41, [53, 93]],
]);
assert.deepEqual(trebleSizes, [...keyboardBounds.keys()]);
assert.deepEqual(bassSizes, [40, 48, 60, 72, 80, 96, 100, 120]);
for (const [i, k] of keys.entries()) {
  const p = keyByMidi.get(k.midi);
  assert.equal(k.midi, 53 + i, k.node + " MIDI");
  assert.equal(k.node, "Key_" + k.note.replace("#", "s"), k.node + " name");
  assert.equal(p.y, 290 - 1000 * k.y, k.node + " ySvg");
  for (const [treble, [min, max]] of keyboardBounds)
    assert.equal(
      keyAvailable(p, { treble }),
      k.midi >= min && k.midi <= max,
      k.node + " sizes " + treble,
    );
}
for (const b of buttons) {
  const { col, row, row_index: r } = b;
  const p = buttonByRowCol.get(row + ":" + col);
  const suffix =
    (col < 0 ? "m" : col === 0 ? "c" : "p") +
    String(Math.abs(col)).padStart(2, "0");
  assert.equal(b.node, "Btn_" + row + "_" + suffix, b.node + " name");
  assert.equal(p.node, b.node);
  assert.equal(
    p.pc,
    (((7 * col + (row === "CB" ? 4 : 0)) % 12) + 12) % 12,
    b.node + " pitch_class",
  );
  assert.deepEqual(
    [p.x, p.y],
    [293 - 23 * (r - 1), 295 - 20 * col - 10 * (r - 1)],
    b.node + " SVG",
  );
  for (const bass of bassSizes) {
    const rows = [40, 60, 80, 100].includes(bass) ? 5 : 6;
    const max = bass / rows / 2;
    assert.equal(
      buttonAvailable(p, { bass }),
      r < rows && col >= 1 - max && col <= max,
      b.node + " sizes " + bass,
    );
    assert.equal(
      b.sizes_5row.includes(bass),
      rows === 5 && buttonAvailable(p, { bass }),
    );
  }
  if (row === "DIM") assert.deepEqual(voicing(p), []);
}
for (const bass of bassSizes)
  assert.equal(
    buttons.filter((b) => buttonAvailable(b, { bass })).length,
    bass,
  );

// Source-level corruption must block a build, including if fixture order changes.
const broken = [
  [(e) => (e[0].steps[1].node = "missing"), /unknown node/],
  [(e) => (e[0].steps[1].n = 1), /n expected/],
  [(e) => (e[0].direction = "pattern"), /direction/],
  [(e) => (e[0].steps[0].png = "missing.png"), /png/],
  [(e) => (e[1].steps[0].finger = 6), /finger/],
  [(e) => (e[2].steps[1].sound = "Db4"), /steps.csv mismatch/],
  [(e) => (e[5].steps[1].col = 1), /row\/col/],
  [(e) => (e[5].steps[0].finger = 1), /finger/],
  [(e) => e.push(e[0]), /clip/],
];
for (const [mutate, pattern] of broken) {
  const copy = structuredClone(exercises);
  mutate(copy);
  assert.throws(() => makeCatalog(copy), pattern);
}
const csv = readFileSync("src/steps.csv", "utf8").trim();
assert.throws(() => parse(csv + "\n" + csv.split("\n")[1]), /steps.csv/);
assert.throws(
  () => makeCatalog(exercises, parse(csv.replace("PDF 4쪽", "PDF 8쪽"))),
  /mismatch/,
);
assert.deepEqual(makeCatalog(exercises, [...imported].reverse()), lessons);

// Test the ranges against the source steps in solo mode, independent of match accompaniment.
function get(lessonId, n, mode, options = {}) {
  const result = resolveStep({ lessonId, n, mode, ...options });
  assert.ok(result.ok, lessonId + "/" + n + " " + (result.code ?? ""));
  return result.step;
}
let combinations = 0;
const totals = { right: 0, left: 0 };
for (const ex of exercises) {
  const lessonId = Object.keys(lessons).find(
    (id) => lessons[id][0]?.clip === ex.clip,
  );
  const solo = ex.hand === "right" ? "melody" : "left";
  for (const s of ex.steps) {
    const source = nodeByName.get(s.node);
    if (solo === "melody") {
      const k = keys.find((k) => k.node === s.node);
      assert.ok([k.note, k.note_flat].includes(s.sound), s.node + " note");
    }
    totals[ex.hand]++;
    for (const treble of trebleSizes)
      for (const bass of bassSizes) {
        const step = get(lessonId, s.n, solo, { range: { treble, bass } });
        const note = asNote(step);
        assert.equal(step.key, ex.clip + "/" + s.n);
        assert.equal(step[ex.hand].node, source.node);
        assert.equal(step[ex.hand].finger, s.finger);
        assert.equal(step[ex.hand === "right" ? "left" : "right"], null);
        assert.equal(step.solfege, s.solfege);
        assert.equal(note.midi, s.midi ?? null);
        assert.ok(
          matches(
            step,
            solo === "left"
              ? { type: "button", node: s.node }
              : { type: "midi", value: s.midi },
          ),
        );
        combinations++;
      }
  }
}
assert.deepEqual(totals, { right: 34, left: 34 });
assert.equal(combinations, 2176);

// T01–T08. A key, the sound it produces, its spelling and its fingering can all differ.
const midi = [];
for (const octave of [3, 4, 5])
  for (const sharp of [false, true])
    for (let n = 1; n <= 7; n++) {
      const m = target(n, octave, sharp);
      if (sharp && [3, 7].includes(n)) {
        assert.equal(m, null);
        continue;
      }
      const note = resolve(m);
      assert.equal(
        note.right.keyMidi - (note.right.register === 16 ? 12 : 0),
        m,
      );
      assert.equal(note.leftTarget.pitchClass, m % 12);
      assert.equal(note.leftTarget.finger, 4);
      assert.equal(note.leftTarget.row, "FB");
      midi.push(m);
    }
assert.deepEqual(
  midi.sort((a, b) => a - b),
  Array.from({ length: 36 }, (_, i) => i + 48),
);
for (const n of [NaN, 0, 1.5, 8]) assert.equal(target(n, 4, false), null);
assert.equal(target(1, 6, false), null);
assert.deepEqual(
  [48, 60, 72].map((m) => {
    const { right, left } = resolve(m).step;
    return [right.keyMidi, right.register, left.node];
  }),
  [
    [60, 16, "Btn_FB_c00"],
    [60, 8, "Btn_FB_c00"],
    [72, 8, "Btn_FB_c00"],
  ],
);
for (const [treble, [min]] of keyboardBounds) {
  for (const m of [min - 1, min]) {
    const result = resolveStep({
      lessonId: "free",
      mode: "melody",
      n: 1,
      midi: m,
      range: { treble, bass: 120 },
      single: true,
    });
    assert.equal(result.ok, m === min);
    if (!result.ok) assert.equal(result.code, "KEY_OUTSIDE");
  }
}
assert.equal(
  resolveStep({ lessonId: "M-C", mode: "match", n: 1, single: true }).code,
  "LESSON_UNAVAILABLE",
);
assert.deepEqual(
  [
    ["P-C", 4],
    ["P-D", 3],
    ["S-C", 4],
  ].map(([id, n]) => {
    const r = get(id, n, "melody").right;
    return [r.node, r.finger, r.thumbUnder];
  }),
  [
    ["Key_F4", 4, false],
    ["Key_F4", 3, false],
    ["Key_F4", 1, true],
  ],
);
assert.deepEqual(
  [get("S-C", 8, "match").right.finger, resolve(72).finger],
  [5, 1],
);
const fs = get("S-G", 7, "match").right;
assert.deepEqual(
  [fs.node, fs.soundMidi, fs.finger, resolve(78).finger],
  ["Key_Fs5", 78, 4, 3],
);
const bb = get("S-F", 4, "melody");
assert.deepEqual(
  [bb.right.node, bb.right.spelling, bb.solfege, bb.right.finger],
  ["Key_As4", "B♭4", "시♭", 4],
);
assert.ok(matches(bb, { type: "midi", value: 70 }));
assert.equal(matches(bb, { type: "midi", value: 69 }), false);
assert.equal(get("S-F", 5, "melody").right.thumbUnder, true);

// T09–T15. Require the exact button. Distinct beat occurrences can share one physical button.
assert.equal(get("L-C", 1, "left").right, null);
assert.equal(get("B-C", 1, "back").right.soundMidi, 60);
assert.equal(get("B-C", 1, "back", { rest: true }).right, null);
for (const [id, row, f, g, notes] of [
  ["L-ALT-C", "MAJ", 3, 2, [48, 52, 55]],
  ["L-ALT-G7", "SEV", 2, 3, [55, 59, 65]],
  ["L-ALT-DM", "MIN", 2, 3, [50, 53, 57]],
]) {
  const chord = get(id, 2, "left").left,
    bass = get(id, 3, "left").left;
  assert.deepEqual(
    [chord.row, chord.finger, bass.row, bass.finger, chord.notes],
    [row, f, "FB", g, notes],
  );
}
const e = get("L-SC-UP", 3, "left");
assert.equal(matches(e, { type: "button", node: "Btn_FB_p04" }), false);
assert.equal(matches(e, { type: "midi", value: 40 }), false);
assert.equal(matches(e, { type: "button", node: "Btn_CB_c00" }), true);
assert.deepEqual(
  [2, 3, 6].map((n) => get("L-SC-DOWN", n, "left").left.node),
  ["Btn_CB_p01", "Btn_CB_m01", "Btn_CB_c00"],
);
assert.deepEqual(
  [1, 2, 3].map((n) => get("W-C", n, "back").left.row),
  ["FB", "MAJ", "MAJ"],
);
assert.notEqual(get("W-C", 2, "back").key, get("W-C", 3, "back").key);
for (const bass of [40, 48]) {
  const range = { treble: 41, bass };
  assert.equal(
    resolveStep({ lessonId: "free", n: 1, midi: 66, mode: "match", range })
      .code,
    "BASS_OUTSIDE",
  );
  assert.equal(get("free", 1, "melody", { range, midi: 66 }).left, null);
}
assert.equal(resolve(66).leftTarget.node, "Btn_FB_p06");
for (const error of [
  { midi: 84 },
  { midi: 47 },
  { midi: "60" },
  { n: 0 },
  { range: { ...defaultRange, bass: 10 } },
]) {
  assert.equal(
    resolveStep({ lessonId: "free", mode: "match", n: 1, midi: 60, ...error })
      .code,
    "INVALID_INPUT",
  );
}

// Check immutable file fingerprints after the field checks so errors identify the failing row.
assert.equal(
  layout.hash,
  "e979b00aac32d6e86634cd4e87185ad255b040e85ea7e60658a449f9393ca142",
  layout.file + " SHA-256",
);
assert.equal(
  catalog.hash,
  "5b867c154c4f7452a7745b8531f70b862367bd61209ec91584d252e246a196c8",
  catalog.file + " SHA-256",
);
console.log(
  "PASS | 161 parts | 21 lessons | 13 source clips | 68 steps | 94 seconds | 34 CSV joins | 36 pitches | " +
    combinations +
    " range checks",
);
