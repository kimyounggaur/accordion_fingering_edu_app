import { build } from "esbuild";
import { parseHTML } from "linkedom";
import fs from "node:fs";
import assert from "node:assert/strict";
import { Resvg } from "@resvg/resvg-js";
const { outputFiles } = await build({
  stdin: {
    contents: 'export * from "./src/music"; export * from "./src/scene"',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  loader: { ".csv": "text" },
});
const {
  keys,
  buttons,
  lessons,
  imported,
  resolve,
  pitch,
  frequency,
  target,
  draw,
  artwork,
  startPose,
  profile,
  parse,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
assert.equal(keys.length, 41);
assert.equal(keys.filter((k) => k.dark).length, 17);
assert.equal(new Set(buttons.map((b) => b.id)).size, 120);
assert.equal(imported.length, 58);
const csv = fs.readFileSync("src/steps.csv", "utf8").trim();
assert.throws(() => parse(csv + "\n" + csv.split("\n")[1]));
assert.throws(() => parse(csv.replace("C4,도,1", "C4,도,8")));
assert.deepEqual(
  ["P-C", "P-D", "S-C"].map(
    (id) => lessons[id].find((s) => s.midi === 65).finger,
  ),
  [4, 3, 1],
);
assert.equal(lessons["S-G"][6].finger, 4);
assert.equal(lessons["BLACK-5"][2].finger, 3);
assert.equal(lessons["S-C"][7].finger, 5);
assert.throws(() => resolve(48, "match", "free", 0, true));
assert.equal(resolve(60, "melody").bass, null);
assert.deepEqual(resolve(60, "back", "W-C", 1).notes, [48, 52, 55]);
assert.deepEqual(
  [48, 60, 72].map((m) => resolve(m).key.midi),
  [60, 60, 72],
);
assert.deepEqual(
  [48, 60, 72].map((m) => frequency(m).toFixed(2)),
  ["130.81", "261.63", "523.25"],
);
const { document } = parseHTML(
  '<html><body><svg xmlns="http://www.w3.org/2000/svg" id="scene" viewBox="0 0 1000 580">' +
    artwork() +
    '</svg><svg id="leftCrop"></svg><svg id="rightCrop"></svg></body></html>',
);
globalThis.document = document;
const records = [];
const get = (id) => document.getElementById(id);
let maxError = 0;
for (let oct = 3; oct <= 5; oct++)
  for (const sharp of [false, true])
    for (let i = 1; i <= 7; i++) {
      const m = target(i, oct, sharp);
      if (!m) continue;
      const n = resolve(m);
      assert.equal(n.key.midi + (n.register === 16 ? -12 : 0), m);
      assert.equal(n.bass.pc, m % 12);
      const tip = (id) => get(id).dataset.tip.split(",").map(Number);
      for (const t of [300, 325, 350, 600, 799])
        for (const spread of [0.07, 0.5, 0.93]) {
          draw(n, t, spread, "all", false, false, false);
          const [x, y] = tip("R" + (n.finger - 1)),
            [u, v] = tip("L3");
          const keyScale = Number(
            get(n.key.id)
              .getAttribute("transform")
              .match(/scale\(([^ ]+)/)[1],
          );
          const depth = Number(
            get(n.bass.id)
              .getAttribute("transform")
              .match(/translate\(([^ ]+)/)[1],
          );
          maxError = Math.max(
            maxError,
            Math.hypot(
              x - n.key.hinge - (n.key.x - n.key.hinge) * keyScale,
              y - n.key.y,
            ),
            Math.hypot(u - n.bass.x - depth, v - n.bass.y),
          );
        }
      records.push([
        m,
        pitch(m),
        pitch(m, true),
        frequency(m).toFixed(2),
        n.key.id,
        n.register,
        n.finger,
        n.bass.id,
        n.left,
      ]);
    }
assert.equal(new Set(records.map((r) => r[0])).size, 36);
assert(maxError < 2);
// All explicit source motions must have a matching SVG contact, including
// non-FB bass rows, every finger, and an actually resting opposite hand.
let sourceContacts=0;
const sourceLessons=Object.entries(lessons).filter(([,steps])=>steps[0]?.clip);
assert.equal(sourceLessons.length,13);
for (const [lesson,steps] of sourceLessons) {
  for (let i=0;i<steps.length;i++) {
    const step=steps[i], leftOnly=step.midi===null;
    const n=resolve(step.midi,leftOnly?"left":"melody",lesson,i);
    assert.equal(n.step.clip,step.clip);
    const goal=leftOnly?n.bass:n.key;
    const side=leftOnly?"L":"R";
    const finger=leftOnly?n.left:n.finger;
    assert.equal(goal.node,step.node);
    assert.equal(finger,step.finger);
    for(const spread of [0.07,0.5,0.93]){
      startPose();
      draw(n,500,spread,"all",false,false,false);
      const [x,y]=get(side+(finger-1)).dataset.tip.split(",").map(Number);
      const moved=get(goal.id).getAttribute("transform");
      const xGoal=leftOnly ? goal.x+Number(moved.match(/translate\(([^ ]+)/)[1])
        : goal.hinge+(goal.x-goal.hinge)*Number(moved.match(/scale\(([^ ]+)/)[1]);
      assert(Math.hypot(x-xGoal,y-goal.y)<2,lesson+"/"+step.n);
    }
    sourceContacts++;
  }
}
assert.equal(sourceContacts,68);

fs.mkdirSync("review", { recursive: true });
fs.writeFileSync(
  "review/36-notes.csv",
  "\ufeffMIDI,실음,플랫 표기,Hz,건반 ID,레지스터,오른손,베이스 ID,왼손\n" +
    records
      .sort((a, b) => a[0] - b[0])
      .map((r) => r.join(","))
      .join("\n"),
);
fs.writeFileSync(
  "review/profile.json",
  JSON.stringify({ profile, lessons }, null, 2),
);
let cards =
  "# 연주자 감수 카드\n\n2026-12-12 · SVG 타임라인의 시작 후 300ms 접촉, 500ms 누름 시점과 복귀 980ms 시점입니다. 각 장면의 실기 판정은 대기 중입니다. 판정에는 승인, 수정 후 재검, 자료 추가 중 하나와 감수자 및 날짜를 기록합니다.\n";
for (const [lesson, index, shortcut, action] of [
  ["S-C", 3, "4", "미에서 파로 엄지 통과"],
  ["S-F", 4, "Shift+1", "시♭에서 도로 이동"],
  ["S-G", 6, "Shift+Alt+4", "검은건반 약지"],
  ["BLACK-5", 2, "Alt+4", "검은건반 중지"],
  ["W-C", 0, "1", "기본 베이스"],
  ["W-C", 1, "1", "장화음"],
  ["M-C", 2, "Ctrl+1", "저음 레지스터"],
  ["S-C-down", 0, "Shift+1", "벨로즈 닫기"],
]) {
  const n = resolve(
    lessons[lesson][index].midi,
    lesson === "W-C" ? "back" : "match",
    lesson,
    index,
  );
  cards +=
    "\n## " +
    action +
    " · " +
    lesson +
    " · " +
    (index + 1) +
    "단계\n\n" +
    shortcut +
    " → " +
    pitch(n.midi) +
    " · " +
    n.key.id +
    " / " +
    n.register +
    "′ · " +
    n.bass.id +
    " · 오른손 " +
    n.finger +
    "번 / 왼손 " +
    n.left +
    "번\n\n";
  const image = (t) => {
    draw(n, t, lesson.endsWith("down") ? 0.7 : 0.4, "all", false, false, false);
    const svg = get("scene").outerHTML.replaceAll(
      "lineargradient",
      "linearGradient",
    );
    if (t === 500) fs.writeFileSync("review/" + file + ".svg", svg);
    return new Resvg(svg, { fitTo: { mode: "width", value: 800 } })
      .render()
      .asPng();
  };
  const file = lesson + "-" + index;
  for (const t of [300, 500, 980]) {
    const name = file + "-" + t + ".png";
    fs.writeFileSync("review/" + name, image(t));
    cards +=
      "![" +
      (t === 300 ? "접촉" : t === 500 ? "누름" : "복귀") +
      "](" +
      name +
      ")\n\n";
  }
  cards += "감수 의견 및 판정　________________________\n";
}
fs.writeFileSync("review/cards.md", cards);
console.log({
  notes: records.length,
  keys: keys.length,
  buttons: buttons.length,
  rows: imported.length,
  contactError: maxError,
  sourceContacts,
});
