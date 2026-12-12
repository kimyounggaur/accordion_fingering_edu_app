// Exercise the built app, with Chromium's clock controlled by Playwright.
// The AudioContext stand-in records oscillator calls, not acoustic output.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const read = (name) =>
  JSON.parse(readFileSync("data/accordion_" + name + ".json", "utf8"));
const { exercises } = read("exercises");
const bassNodes = new Map(read("layout").buttons.map((b) => [b.node, b]));
const lessons = [
  "P-C",
  "P-D",
  "S-C",
  "S-G",
  "S-F",
  "L-C",
  "L-G",
  "L-F",
  "L-ALT-C",
  "L-ALT-G7",
  "L-ALT-DM",
  "L-SC-UP",
  "L-SC-DOWN",
];
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
page.setDefaultTimeout(4000);
// Advance across long holds without redrawing thousands of unchanged frames.
// Keep frame-by-frame precision for the final 50 ms and short input races.
const advance = async (ms) => {
  while (ms > 150) {
    await page.clock.fastForward(100);
    ms -= 100;
  }
  await page.clock.runFor(ms);
};
const click = (selector) => page.locator(selector).click({ force: true });
const select = (selector, value) => page.locator(selector).selectOption(value);
const text = (selector) => page.locator(selector).textContent();
const voiceLog = () => page.evaluate(() => AudioContext.voices);
const activeAudio = () =>
  page.evaluate(() =>
    AudioContext.voices
      .filter(
        (v) =>
          v.start <= performance.now() &&
          (v.stop === null || v.stop > performance.now()),
      )
      .map((v) => v.midi),
  );
const pressed = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("#scene [data-node]")]
      .filter((node) => node.querySelector("[id] > [style*='fill:']"))
      .map((node) => node.dataset.node),
  );
const lesson = async (id, mode) => {
  await select("#lesson", id);
  if (mode && (await page.inputValue("#mode")) !== mode)
    await select("#mode", mode);
  await page.evaluate(() => document.activeElement?.blur());
};
const board = (node) => '#bassBoard button[data-node="' + node + '"]';
const pass = (name) => console.log("PASS", name);
const output = pathToFileURL("dist/index.html").href;

try {
  const epoch = new Date("2026-12-13T00:00:00Z");
  await page.clock.install({ time: epoch });
  await page.clock.pauseAt(new Date(+epoch + 1000));
  await page.addInitScript(() => {
    const nop = () => {};
    const parameter = () => ({
      value: 0,
      setValueAtTime: nop,
      linearRampToValueAtTime: nop,
      setTargetAtTime: nop,
      cancelScheduledValues: nop,
    });
    window.AudioContext = class RecordedAudio {
      static voices = [];
      state = "running";
      get currentTime() {
        return performance.now() / 1000;
      }
      createPeriodicWave() {
        return {};
      }
      createGain() {
        return { connect: nop, disconnect: nop, gain: parameter() };
      }
      createOscillator() {
        let voice;
        return {
          connect: nop,
          disconnect: nop,
          setPeriodicWave: nop,
          frequency: parameter(),
          detune: parameter(),
          start(seconds) {
            voice = {
              midi: Math.round(69 + 12 * Math.log2(this.frequency.value / 440)),
              start: seconds * 1000,
              stop: null,
            };
            RecordedAudio.voices.push(voice);
          },
          stop(seconds) {
            // A stop after the previously scheduled end cannot revive a voice.
            if (voice.stop === null || voice.stop > performance.now())
              voice.stop = seconds * 1000;
          },
        };
      }
    };
  });
  await page.goto(output);
  await select("#rendererMode", "svg");

  // T11: same sounding pitch on a different row must remain an incorrect answer.
  await lesson("L-SC-UP");
  await click("#still");
  await click("#next");
  await click("#next");
  const currentBass = () =>
    page.locator("#bassBoard .selected").getAttribute("data-node");
  assert.equal(await currentBass(), "Btn_CB_c00");
  assert.deepEqual(await voiceLog(), [], "T22 silent navigation");
  const beforeWrong = (await voiceLog()).length;
  await click(board("Btn_FB_p04"));
  await advance(1120);
  assert.equal(await currentBass(), "Btn_CB_c00");
  assert.equal((await voiceLog()).length, beforeWrong);
  assert.match(await text("#hint"), /카운터|벨로즈|CB/);
  await click(board("Btn_CB_c00"));
  await advance(500);
  assert.deepEqual(await pressed(), ["Btn_CB_c00"]);
  assert.deepEqual(await activeAudio(), [40]);
  await advance(620);
  assert.equal(await currentBass(), "Btn_FB_m01");
  pass("T11 | E basic bass rejected, C counter-bass accepted");

  // Follow every canonical lesson with the on-screen controls. Do not infer
  // a target from the UI when supplying answers, use independent source data.
  let steps = 0;
  for (const [i, ex] of exercises.entries()) {
    const id = lessons[i],
      left = ex.hand === "left";
    await lesson(id, left ? "left" : "melody");
    for (const s of ex.steps) {
      const context = id + "/" + s.n + " " + s.node;
      const digit = [1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7][s.midi % 12];
      if (left) assert.equal(await currentBass(), s.node, context);
      assert.match(
        await text("#hint"),
        new RegExp(s.n + "\\s*/\\s*" + ex.steps.length),
        context,
      );
      await click(
        left ? board(s.node) : "#digits button:nth-child(" + digit + ")",
      );
      await page.clock.fastForward(500);
      assert.deepEqual(await pressed(), [s.node], context);
      assert.match(
        await text(left ? "#left" : "#right"),
        new RegExp(s.finger + "번"),
        context,
      );
      if (left) assert.match(await text("#right"), /쉼/, context);
      else
        assert.equal(
          (await text("#pitch")).split(" / ")[0],
          s.sound.replace("#", "♯").replace("b", "♭"),
          context,
        );
      const pc = bassNodes.get(s.node)?.pitch_class;
      const chord = { MAJ: [0, 4, 7], MIN: [0, 3, 7], SEV: [0, 4, 10] }[s.row];
      const expected = left
        ? chord
          ? chord.map((x) => 48 + pc + x)
          : [36 + pc]
        : [s.midi, s.midi];
      assert.deepEqual(await activeAudio(), expected, context);
      await page.clock.fastForward(620);
      assert.deepEqual(await activeAudio(), [], context + " release");
      steps++;
    }
    assert.match(await text("#hint"), /따라 하기 완료/, id);
  }
  assert.equal(steps, 68);
  pass(
    "13 lesson completions | 68 physical targets, digits, finger cues, synthesis and release",
  );

  // T13: an uninterrupted key press can complete only one beat.
  await lesson("W-C");
  await click('#style button[data-id="live"]');
  await page.keyboard.down("Digit1");
  await advance(250);
  await page.keyboard.up("Digit1");
  await advance(250);
  assert.match(await text("#hint"), /2\s*\/\s*3/);
  await page.keyboard.down("Digit1");
  await advance(2500);
  assert.match(await text("#hint"), /2\s*\/\s*3/);
  assert.deepEqual((await pressed()).sort(), ["Btn_MAJ_c00", "Key_C4"]);
  await page.keyboard.up("Digit1");
  await advance(250);
  assert.match(await text("#hint"), /3\s*\/\s*3/);
  await page.keyboard.down("Digit1");
  await advance(150);
  await page.keyboard.up("Digit1");
  await advance(250);
  assert.match(await text("#hint"), /따라 하기 완료/);
  pass("T13 | W-C repeated major chord needs another press");

  // T16: two owners of C4, no second attack. Cancel a different pitch before contact.
  await lesson("free", "melody");
  await page.keyboard.down("Digit1");
  await advance(100);
  assert.deepEqual(await activeAudio(), [60, 60]);
  const beforeSecond = (await voiceLog()).length;
  const pad = await page.locator("#digits button").first().boundingBox();
  await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  await page.mouse.down();
  await advance(120);
  await page.keyboard.up("Digit1");
  await advance(120);
  assert.equal((await voiceLog()).length, beforeSecond);
  assert.deepEqual(await activeAudio(), [60, 60]);
  await page.mouse.up();
  await advance(240);
  assert.deepEqual(await activeAudio(), []);
  await page.keyboard.down("Digit2");
  await advance(5);
  await page.keyboard.up("Digit2");
  await advance(60);
  assert.deepEqual(await activeAudio(), []);
  pass("T16 | duplicate pointer and key ownership, pre-contact cancellation");

  // T17: neither a blur nor a lesson switch may resurrect a pending attack.
  await click('#style button[data-id="demo"]');
  await lesson("S-C", "melody");
  await click("#digits button:first-child");
  await advance(100);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await advance(450);
  assert.deepEqual(await activeAudio(), []);
  await advance(800);
  assert.match(await text("#hint"), /1\s*\/\s*8/);
  await click("#digits button:first-child");
  await advance(100);
  await lesson("L-ALT-G7");
  await advance(450);
  assert.deepEqual(await activeAudio(), []);
  await advance(800);
  assert.equal(await currentBass(), "Btn_FB_p01");
  pass("T17 | blur and lesson switch cancel pending notes and stale advances");

  // T18: 1 s intro + 3 completed steps + half a step, at half speed.
  await lesson("S-C", "melody");
  await click('#speed button[data-id="0.5"]');
  await click("#auto");
  await advance(9000);
  assert.deepEqual(await pressed(), ["Key_F4"]);
  assert.match(await text("#right"), /엄지/);
  assert.deepEqual(await activeAudio(), [65, 65]);
  await click("#pause");
  await advance(2200);
  assert.deepEqual(await activeAudio(), []);
  assert.deepEqual(await pressed(), ["Key_F4"]);
  await click("#pause");
  await advance(11500);
  assert.match(await text("#hint"), /시범 완료/);
  assert.deepEqual(await activeAudio(), []);
  pass(
    "T18 | 0.5x at 9 seconds shows F4 thumb, pause silent, resume to demonstration completion",
  );

  await click('#speed button[data-id="1"]');
  await lesson("free", "match");
  await click("#settings");
  await select("#bassSize", "40");
  await click("#options form button");
  if ((await page.getAttribute("#sharp", "aria-pressed")) !== "true")
    await click("#sharp");
  const prior = (await voiceLog()).length;
  await click("#digits button:nth-child(4)");
  await advance(500);
  assert.equal((await voiceLog()).length, prior);
  assert.equal(await page.isVisible("#listenMelody"), true);
  await click("#listenMelody");
  await advance(500);
  assert.equal(await page.inputValue("#mode"), "melody");
  assert.deepEqual(await pressed(), ["Key_Fs4"]);
  assert.deepEqual(await activeAudio(), [66, 66]);
  pass("T15 | unavailable F-sharp bass requires explicit melody fallback");

  await lesson("free", "melody");
  await click('#oct button[data-id="5"]');
  if ((await page.getAttribute("#sharp", "aria-pressed")) !== "true")
    await click("#sharp");
  await select("#mode", "left");
  await select("#mode", "melody");
  assert.equal(await page.inputValue("#lesson"), "free");
  assert.equal(
    await page.getAttribute('#oct button[data-id="5"]', "aria-pressed"),
    "true",
  );
  assert.equal(await page.getAttribute("#sharp", "aria-pressed"), "true");
  pass("Left mode preserves right-hand range and accidental toggles");

  await lesson("S-C", "melody");
  await click("#settings");
  await click("#step");
  await click("#options form button");
  await click("#auto");
  await advance(1110);
  assert.match(await text("#phase"), /준비.*멈춤/);
  await click("#pause");
  await advance(190);
  assert.match(await text("#phase"), /접촉.*멈춤/);
  assert.deepEqual(await activeAudio(), []);
  pass("Step pause includes the zero-time approach before contact");

  await lesson("L-SC-UP");
  await page.setViewportSize({ width: 360, height: 800 });
  await advance(100);
  const visible = () =>
    page.evaluate(() => {
      const board = document
        .querySelector("#bassBoard")
        .getBoundingClientRect();
      const goal = document
        .querySelector("#bassBoard .selected")
        .getBoundingClientRect();
      return (
        goal.left >= board.left &&
        goal.right <= board.right &&
        goal.top >= board.top &&
        goal.bottom <= board.bottom
      );
    });
  assert.equal(await visible(), true);
  await lesson("free");
  await lesson("L-C");
  assert.equal(await visible(), true);
  pass("Left-hand target remains inside the board after resize and re-entry");

  assert.deepEqual(errors, []);
  pass("No unhandled browser errors");
} catch (error) {
  console.error(
    "Playback context",
    await page.evaluate(() =>
      Object.fromEntries(
        [
          "lesson",
          "mode",
          "hint",
          "note",
          "pitch",
          "phase",
          "left",
          "right",
          "bass",
        ].map((id) => {
          const el = document.getElementById(id);
          return [id, el?.value ?? el?.textContent];
        }),
      ),
    ),
    errors,
  );
  throw error;
} finally {
  await browser.close();
}
