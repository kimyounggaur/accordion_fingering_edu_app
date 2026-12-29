import { build } from "esbuild";
import { parseHTML } from "linkedom";
import fs from "node:fs";
import assert from "node:assert/strict";
import { Resvg } from "@resvg/resvg-js";

const writeReview = process.argv.includes("--generate-review");

const { outputFiles } = await build({
  stdin: {
    contents:
      'export * as music from "./src/music"; export * as scene from "./src/scene"; export * as audio from "./src/audio";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  loader: { ".csv": "text" },
});

const { music, scene, audio } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

const {
  keys,
  buttons,
  lessons,
  imported,
  resolve,
  pitch,
  frequency,
  target,
  profile,
  parse,
  isChordStep,
  bassName,
} = music;

const { draw, artwork, startPose, initDetails, pose, resetScene } = scene;

// 1. Music & CSV validation
assert.equal(keys.length, 41);
assert.equal(keys.filter((k) => k.dark).length, 17);
assert.equal("label" in keys[0], false);
assert.equal(new Set(buttons.map((b) => b.id)).size, 120);
assert.equal(imported.length, 58);

const csv = fs.readFileSync("src/steps.csv", "utf8").trim();
assert.throws(() => parse(csv + "\n" + csv.split("\n")[1]));
assert.throws(() => parse(csv.replace("C4,도,1", "C4,도,8")));
assert.throws(() => parse(csv.replace("F#5,파♯,4", "F#5,파,4")));
assert.throws(() => parse(csv.replace(",손가락번호,", ",")));
assert.equal(
  parse(
    csv.replace(
      "Alfred Teach Yourself to Play Accordion",
      '"Alfred, Teach Yourself"',
    ),
  ).length,
  58,
);

assert.deepEqual(
  ["P-C", "P-D", "S-C"].map(
    (id) => lessons[id].find((s) => s.midi === 65).finger,
  ),
  [4, 3, 1],
);
assert.equal(lessons["S-G"][6].finger, 4);
assert.equal(lessons["BLACK-5"][2].finger, 3);
assert.equal(lessons["S-C"][7].finger, 5);
assert.throws(() => resolve(48, "match", "free", 0, true), /최저 실음은 F3/);
assert.throws(() => resolve(94), /지원 음역/);
assert.throws(() => resolve(60, "match", "UNKNOWN"), /알 수 없는 레슨/);
assert.equal(resolve(60, "melody").bass, null);
assert.deepEqual(resolve(60, "back", "W-C", 1).notes, [48, 52, 55]);
assert.deepEqual(
  [0, 1, 2, 3].map((i) => isChordStep("back", i)),
  [false, true, true, false],
);
assert.equal(bassName(-2, 10), "B♭");
assert.equal(bassName(6, 6), "F♯");
assert.deepEqual(
  [48, 60, 72].map((m) => resolve(m).key.midi),
  [60, 60, 72],
);
assert.deepEqual(
  [48, 60, 72].map((m) => frequency(m).toFixed(2)),
  ["130.81", "261.63", "523.25"],
);

// 2. Scene geometric contact verification across all 36 notes
function makeDom() {
  const { document } = parseHTML(
    '<html><body><svg xmlns="http://www.w3.org/2000/svg" id="scene" viewBox="0 0 1000 580">' +
      artwork() +
      '</svg><svg id="leftCrop"></svg><svg id="rightCrop"></svg></body></html>',
  );
  globalThis.document = document;
  return document;
}

resetScene();
let doc = makeDom();
const records = [];
let get = (id) => doc.getElementById(id);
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

// 3. Optional review artifact generation (only when --generate-review is passed)
if (writeReview) {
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
  const stamp = new Date().toISOString().slice(0, 10);
  let cards =
    "# 연주자 감수 카드\n\n" +
    stamp +
    " · SVG 타임라인의 시작 후 300ms 접촉, 500ms 누름 시점과 복귀 980ms 시점입니다. 각 장면의 실기 판정은 대기 중입니다. 판정에는 승인, 수정 후 재검, 자료 추가 중 하나와 감수자 및 날짜를 기록합니다.\n";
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
    const file = lesson + "-" + index;
    const image = (t) => {
      draw(
        n,
        t,
        lesson.endsWith("down") ? 0.7 : 0.4,
        "all",
        false,
        false,
        false,
      );
      const svg = get("scene").outerHTML.replaceAll(
        "lineargradient",
        "linearGradient",
      );
      if (t === 500) fs.writeFileSync("review/" + file + ".svg", svg);
      return new Resvg(svg, { fitTo: { mode: "width", value: 800 } })
        .render()
        .asPng();
    };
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
}

// 4. Scene details, front-view label mirroring, contrast, reduce+cross, and poseGen cache
{
  const observers = [];
  const PrevObserver = globalThis.MutationObserver;
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.disconnected = false;
      observers.push(this);
    }
    observe(target, options) {
      this.target = target;
      this.options = options;
    }
    disconnect() {
      this.disconnected = true;
    }
  };

  try {
    resetScene();
    doc = makeDom();
    get = (id) => doc.getElementById(id);
    initDetails();

    assert.equal(observers.length, 1);
    assert.equal(observers[0].target, get("world"));
    assert.equal(get("leftCrop").querySelectorAll("[id]").length, 0);
    assert.equal(get("rightCrop").querySelectorAll("[id]").length, 0);
    assert.equal(get("leftCrop").children.length, 1);
    assert.equal(get("rightCrop").children.length, 1);

    // Simulate attribute and text mutations and check mirror propagation
    const c4Key = get("treble-60");
    const rBadgeText = get("Rbadge").lastElementChild;
    get("world").setAttribute("transform", "translate(1000 0) scale(-1 1)");
    c4Key.setAttribute("transform", "scale(0.97 1)");
    rBadgeText.textContent = "3";
    observers[0].callback([
      { target: get("world"), attributeName: "transform" },
      { target: c4Key, attributeName: "transform" },
      { target: rBadgeText, attributeName: null },
    ]);
    assert.equal(
      get("leftCrop").firstElementChild.getAttribute("transform"),
      "translate(1000 0) scale(-1 1)",
    );
    assert.equal(
      get("rightCrop").firstElementChild.getAttribute("transform"),
      "translate(1000 0) scale(-1 1)",
    );
    assert.equal(
      get("rightCrop").lastElementChild.lastElementChild.lastElementChild
        .textContent,
      "3",
    );

    // Front-view key-label mirroring & pressed key-label contrast
    const c4Note = resolve(60);
    const d4Note = resolve(62);
    draw(c4Note, 500, 0.4, "all", true, false, false);
    const keyLabels = Array.from(get("treble").querySelectorAll(".key-label"));
    assert.equal(keyLabels.length, 3);
    for (const lbl of keyLabels) {
      assert.equal(
        lbl.getAttribute("transform"),
        "translate(74 0) scale(-1 1)",
      );
    }
    const c4Label = c4Key.querySelector(".key-label");
    assert.equal(c4Label.getAttribute("fill"), "#ffffff");

    // Moving to D4 in normal view restores C4 label transform and fill
    draw(d4Note, 500, 0.4, "all", false, false, false);
    for (const lbl of keyLabels) {
      assert.equal(lbl.getAttribute("transform"), "translate(74 0)");
    }
    assert.equal(c4Label.getAttribute("fill"), "#5c6478");

    // Pressing C4 then releasing at 980ms restores fill
    draw(c4Note, 500, 0.4, "all", false, false, false);
    assert.equal(c4Label.getAttribute("fill"), "#ffffff");
    draw(c4Note, 980, 0.4, "all", false, false, false);
    assert.equal(c4Label.getAttribute("fill"), "#5c6478");

    // reduce + cross behavior and poseGen cache invalidation
    const sC2 = resolve(64, "match", "S-C", 2);
    const sC3 = resolve(65, "match", "S-C", 3);
    const oldPose = pose(sC2, false);

    draw(sC2, 500, 0.4, "all", false, false, false);
    startPose();
    draw(sC3, 0, 0.4, "all", false, false, true);
    const [tuckX, tuckY] = get("R0").dataset.tip.split(",").map(Number);
    assert(
      Math.hypot(tuckX - (oldPose.x - 25), tuckY - (oldPose.y + 6)) < 1e-6,
    );

    // Re-draw same target note at t = 0 with reduce = true: cross tuck must NOT occur
    draw(sC2, 500, 0.4, "all", false, false, false);
    startPose();
    draw(sC3, 0, 0.4, "all", false, true, true);
    const [redX, redY] = get("R0").dataset.tip.split(",").map(Number);
    assert(Math.hypot(redX - (oldPose.x - 25), redY - (oldPose.y + 6)) > 5);

    // Drawing same note at t = 0 after changing starting pose & calling startPose() must invalidate cache
    draw(resolve(72), 500, 0.4, "all", false, false, false);
    startPose();
    draw(sC3, 0, 0.4, "all", false, false, false);
    const tipFromC5 = get("R0").dataset.tip;
    draw(resolve(55), 500, 0.4, "all", false, false, false);
    startPose();
    draw(sC3, 0, 0.4, "all", false, false, false);
    const tipFromG3 = get("R0").dataset.tip;
    assert.notEqual(tipFromC5, tipFromG3);

    // Fingertip zoom ("tip") must update #scene viewBox away from left zoom and track note / front view
    draw(c4Note, 500, 0.4, "left", false, false, false);
    const leftBox = get("scene").getAttribute("viewBox");
    draw(c4Note, 500, 0.4, "tip", false, false, false);
    const tipC4 = get("scene").getAttribute("viewBox").split(" ").map(Number);
    assert.notEqual(get("scene").getAttribute("viewBox"), leftBox);
    assert.equal(tipC4[2], 215);
    assert.equal(tipC4[3], 133);
    assert(Math.abs(tipC4[0] + tipC4[2] / 2 - c4Note.key.x) < 1e-6);
    assert(Math.abs(tipC4[1] + tipC4[3] / 2 - c4Note.key.y) < 1e-6);
    const e4Note = resolve(64);
    draw(e4Note, 500, 0.4, "tip", false, false, false);
    const tipE4 = get("scene").getAttribute("viewBox").split(" ").map(Number);
    assert(Math.abs(tipE4[1] + tipE4[3] / 2 - e4Note.key.y) < 1e-6);
    draw(e4Note, 500, 0.4, "tip", true, false, false);
    const tipE4Front = get("scene").getAttribute("viewBox").split(" ").map(Number);
    assert(Math.abs(tipE4Front[0] + tipE4Front[2] / 2 - (1000 - e4Note.key.x)) < 1e-6);

    // Reduced-motion snap threshold matches 3D view (350ms, not 300ms)
    draw(c4Note, 300, 0.4, "all", false, true, false);
    assert.equal(c4Label.getAttribute("fill"), "#5c6478");
    assert.equal(c4Key.getAttribute("transform"), "scale(1 1)");
    draw(c4Note, 350, 0.4, "all", false, true, false);
    assert.equal(c4Label.getAttribute("fill"), "#ffffff");

    // When sceneHidden=true (3D view active), #folds and #scene viewBox stay untouched while detail crops still update
    draw(c4Note, 500, 0.4, "all", false, false, false, false);
    const foldsBefore = get("folds").getAttribute("transform");
    const sceneBoxBefore = get("scene").getAttribute("viewBox");
    const rightCropBefore = get("rightCrop").getAttribute("viewBox");
    draw(e4Note, 500, 0.8, "tip", false, false, false, true);
    assert.equal(get("folds").getAttribute("transform"), foldsBefore);
    assert.equal(get("scene").getAttribute("viewBox"), sceneBoxBefore);
    assert.notEqual(get("rightCrop").getAttribute("viewBox"), rightCropBefore);
    // Switching back to sceneHidden=false immediately syncs #folds and #scene viewBox
    draw(e4Note, 500, 0.8, "tip", false, false, false, false);
    assert.notEqual(get("folds").getAttribute("transform"), foldsBefore);
    assert.notEqual(get("scene").getAttribute("viewBox"), sceneBoxBefore);
  } finally {
    resetScene();
    globalThis.MutationObserver = PrevObserver;
  }
}

// 5. Audio scheduling & safety unit tests
// The reed voice builds a larger Web Audio graph than Node can run, so these tests
// record what gets scheduled on a stand-in AudioContext.
{
  const made = { gains: [], sources: [], context: null };
  const PrevAudioContext = globalThis.AudioContext;

  function makeParam(initial = 0) {
    const events = [];
    let val = initial;
    const log =
      (name) =>
      (...args) => {
        events.push([name, ...args]);
      };
    return {
      events,
      get value() {
        return val;
      },
      set value(v) {
        val = v;
      },
      setValueAtTime: log("setValueAtTime"),
      linearRampToValueAtTime: log("linearRampToValueAtTime"),
      exponentialRampToValueAtTime: log("exponentialRampToValueAtTime"),
      setTargetAtTime: log("setTargetAtTime"),
      setValueCurveAtTime: log("setValueCurveAtTime"),
      cancelScheduledValues: log("cancelScheduledValues"),
      cancelAndHoldAtTime: log("cancelAndHoldAtTime"),
    };
  }
  function makeNode(kind, params = []) {
    const node = {
      kind,
      to: [],
      connect(target) {
        node.to.push(target);
        return target;
      },
      disconnect() {},
    };
    for (const name of params) node[name] = makeParam(name === "gain" ? 1 : 0);
    return node;
  }

  globalThis.AudioContext = class {
    constructor() {
      this.state = "running";
      this.currentTime = 1.0;
      this.sampleRate = 48000;
      this.destination = makeNode("destination");
      made.context = this;
    }
    createGain() {
      const node = makeNode("gain", ["gain"]);
      made.gains.push(node);
      return node;
    }
    createBiquadFilter() {
      return makeNode("biquad", ["frequency", "Q", "gain", "detune"]);
    }
    createDynamicsCompressor() {
      return makeNode("compressor", [
        "threshold",
        "knee",
        "ratio",
        "attack",
        "release",
      ]);
    }
    createWaveShaper() {
      return makeNode("shaper");
    }
    createConvolver() {
      return makeNode("convolver");
    }
    createStereoPanner() {
      return makeNode("panner", ["pan"]);
    }
    createConstantSource() {
      return Object.assign(makeNode("constant", ["offset"]), { start() {} });
    }
    createOscillator() {
      return Object.assign(makeNode("oscillator", ["frequency", "detune"]), {
        start() {},
        stop() {},
        setPeriodicWave() {},
      });
    }
    createBuffer(channels, length) {
      const data = Array.from(
        { length: channels },
        () => new Float32Array(length),
      );
      return { length, getChannelData: (c) => data[c] };
    }
    createBufferSource() {
      const node = Object.assign(makeNode("source", ["playbackRate", "detune"]), {
        loop: false,
        started: null,
        stopped: null,
        start(t) {
          node.started = t;
        },
        stop(t) {
          node.stopped = t;
        },
      });
      made.sources.push(node);
      return node;
    }
    createPeriodicWave() {
      return {};
    }
    resume() {
      return Promise.resolve();
    }
  };
  // A reed is one looped cycle started at a set time. Key clicks are not looped,
  // and the air noise loops but starts with the context.
  const reedsSince = (from) =>
    made.sources
      .slice(from)
      .filter((s) => s.loop && typeof s.started === "number");
  // The gain that lets a reed go is the only one that gets cancelScheduledValues.
  const letGoSince = (from) =>
    made.gains
      .slice(from)
      .filter((g) => g.gain.events.some((e) => e[0] === "cancelScheduledValues"));

  try {
    // volume(0, 0) before enable(): both hands are silent from the first sample
    audio.volume(0, 0);
    audio.enable(() => {});
    const hands = made.gains.filter((g) => g.to.some((t) => t.kind === "panner"));
    assert.equal(hands.length, 2);
    assert.deepEqual(
      hands.map((g) => g.gain.value),
      [0, 0],
    );
    audio.volume(75, 55);
    assert.deepEqual(
      hands.map((g) => g.gain.events.at(-1).slice(0, 2)),
      [
        ["setTargetAtTime", 0.75],
        ["setTargetAtTime", 0.55],
      ],
    );

    // A 10 ms step: reeds start on time and are let go 10 ms later, never before they start
    let sourceFrom = made.sources.length,
      gainFrom = made.gains.length;
    audio.start(resolve(60), 0, 10);
    const short = reedsSince(sourceFrom);
    assert(short.length >= 3);
    assert(short.every((s) => s.started === 1.0 && s.stopped > s.started));
    const shortEnds = letGoSince(gainFrom).map((g) =>
      g.gain.events.find((e) => e[0] === "setTargetAtTime"),
    );
    assert(shortEnds.length > 0);
    assert(
      shortEnds.every((e) => e[1] === 0 && Math.abs(e[2] - 1.01) < 1e-9 && e[3] > 0),
    );

    // The right hand uses two 8' reeds, the 16' register one; three pressure layers each
    sourceFrom = made.sources.length;
    audio.start(resolve(72, "melody"), 0, 100);
    assert.equal(reedsSince(sourceFrom).length, 6);
    sourceFrom = made.sources.length;
    audio.start(resolve(55, "melody"), 0, 100);
    assert.equal(reedsSince(sourceFrom).length, 3);

    // length <= 0 starts nothing
    sourceFrom = made.sources.length;
    audio.start(resolve(60), 0, 0);
    assert.equal(made.sources.length, sourceFrom);

    // A step that is still sounding is cut when the next stop() comes early
    gainFrom = made.gains.length;
    audio.start(resolve(60), 0, 400);
    made.context.currentTime = 1.2;
    audio.stop();
    const cut = letGoSince(gainFrom).map((g) => g.gain.events.at(-1));
    assert(cut.length > 0);
    assert(cut.every((e) => e[0] === "setTargetAtTime" && e[1] === 0 && e[2] === 1.2));
    made.context.currentTime = 1.0;

    // Stopped before its contact time: the reeds never sound and the key noises are taken back
    sourceFrom = made.sources.length;
    gainFrom = made.gains.length;
    audio.start(resolve(60), 350, 450);
    const noises = made.sources
      .slice(sourceFrom)
      .filter((s) => !s.loop && s.started > 1.0);
    assert(noises.length >= 4);
    assert(noises.every((s) => s.stopped === null));
    audio.stop();
    assert(noises.every((s) => s.stopped !== null));
    assert(
      letGoSince(gainFrom).every((g) => {
        const [name, value, time] = g.gain.events.at(-1);
        return name === "setValueAtTime" && value === 0 && time === 1.0;
      }),
    );

    // stop() handles a source whose stop() throws InvalidStateError
    sourceFrom = made.sources.length;
    audio.start(resolve(60), 0, 400);
    reedsSince(sourceFrom).at(-1).stop = () => {
      throw new Error("InvalidStateError");
    };
    assert.doesNotThrow(() => audio.stop());
  } finally {
    globalThis.AudioContext = PrevAudioContext;
  }
}

// 5b. Reed tables shipped with the app
{
  const reeds = JSON.parse(fs.readFileSync("src/reeds.json", "utf8"));
  assert.deepEqual(reeds.press, [200, 500, 1250]);
  assert.equal(reeds.lo, 28);
  assert.equal(reeds.notes.length, 66); // E1 to A6: every reed the bass, chord and treble ranks use
  reeds.notes.forEach((note, i) => {
    const hz = 440 * 2 ** ((reeds.lo + i - 69) / 12);
    assert.equal(note.K, Math.min(Math.floor(16000 / hz), 256));
    assert.equal(note.l.length, 3);
    for (const layer of note.l) {
      assert.equal(Buffer.from(layer.a, "base64").length, note.K);
      assert.equal(Buffer.from(layer.p, "base64").length, note.K);
      assert.equal(layer.e.length, reeds.qs.length);
      assert(layer.e.every((t, k) => t > 0 && (k === 0 || t >= layer.e[k - 1])));
      assert(layer.r > 0 && Math.abs(layer.c) < 12);
    }
    // each reed is tuned at medium pressure
    assert(Math.abs(note.l[1].c) < 0.1);
  });
}

// 6. HTML / CSS consistency assertions
{
  const html = fs.readFileSync("src/index.html", "utf8");
  const css = fs.readFileSync("src/style.css", "utf8");
  assert.match(html, /id="prev"[^>]*>\s*<i data-icon="prev"><\/i>/);
  assert.match(html, /id="next"[^>]*>[^<]*<i data-icon="next"><\/i>/);
  assert.doesNotMatch(css, /^\s*em\s*(?::after)?\s*\{/m);
  assert.match(html, /<svg id="scene"[^>]*role="img"/);
  for (const id of ["style", "zoom", "speed", "oct"]) {
    assert.match(html, new RegExp(`id="${id}"[^>]*role="group"`));
  }
}

console.log({
  notes: records.length,
  keys: keys.length,
  buttons: buttons.length,
  rows: imported.length,
  contactError: maxError,
});
