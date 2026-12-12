import {
  black,
  octave,
  pitch,
  target,
  letters,
  names,
  flatNames,
  fingers,
  lessons,
  titles,
  resolve,
  Note,
  buttons,
  buttonAvailable,
  type Range,
} from "./music";
import { artwork, draw, startPose, initDetails } from "./scene";
import {
  timing,
  svgTime,
  clipSeconds,
  LogicalClock,
} from "./playback/timeline";
import * as audio from "./audio";
import { icon, icons } from "./icons";
const el = (id: string) => document.getElementById(id)!;
const select = (id: string) => el(id) as HTMLSelectElement;
const input = (id: string) => el(id) as HTMLInputElement;
const btn = (id: string) => el(id) as HTMLButtonElement;
const label = (id: string, text: string) => {
  if (el(id).textContent !== text) el(id).textContent = text;
};
const on = (id: string, action: () => void) =>
  el(id).addEventListener("click", action);
const groups = (id: string) => Array.from(el(id).querySelectorAll("button"));
function active(id: string, value: string | number) {
  for (const button of groups(id))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.id === String(value)),
    );
}
function segment(id: string, fn: (value: string) => void) {
  for (const button of groups(id))
    button.onclick = () => fn(button.dataset.id!);
}
const bands = ["낮은", "가온", "높은"];
const band = (m: number) => bands[octave(m) - 3];
const colors = [
  "#c7384c #fff0f1 #fac3c9",
  "#ad540b #fff2e4 #ffd1aa",
  "#89620a #fff8d9 #f2dd8a",
  "#107657 #e4f8ed #a3e4c4",
  "#225ccd #e9f2ff #b3d2ff",
  "#5347bd #efefff #c8c4fb",
  "#9234aa #f8ebff #e8c0fa",
];
icons();
el("scene").innerHTML = artwork();
initDetails();
select("lesson").innerHTML = Object.entries(titles)
  .map(([id, title]) => '<option value="' + id + '">' + title + "</option>")
  .join("");
input("reduce").checked = matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;
let lesson = "free",
  mode = "match",
  index = 0,
  oct = 4,
  sharp = false,
  live = false,
  zoom = "all",
  speed = 1,
  front = false;
const isLeft = (id: string) => id.startsWith("L-");
let range: Range = { treble: 41, bass: 120 },
  standing = false,
  replayOnly = false,
  completionText = "",
  blocked = "",
  leftBefore = "L-C",
  lastRight = { lesson: "free", mode: "match", oct: 4, sharp: false };
let note = resolve(60),
  time = 980,
  spread = 0.34,
  direction = 1,
  reverseAt = 0,
  frame = 0,
  run = 0;
let playing = false,
  paused = false,
  auto = false,
  direct = false,
  cross = false,
  scheduled = false,
  completed = false;
let contactTimer = 0;
const clock = new LogicalClock();
const resetClock = () =>
  clock.reset(audio.clock(), performance.now(), !!audio.ready());
let directSince = 0;
const owners = new Map<string, number>();
const steps = () => lessons[lesson];
const single = () => select("profile").selectedIndex === 1;
const resolveAt = (midi: number | null) =>
  resolve(midi, mode, lesson, index, single(), input("rest").checked, range);
const t = () => timing(note.clip);
function available(m: number, fallback = false) {
  try {
    resolve(
      m,
      mode === "back" ? "match" : mode,
      "free",
      0,
      single(),
      false,
      range,
    );
    return true;
  } catch (e) {
    return fallback && (e as { code?: string }).code === "BASS_OUTSIDE";
  }
}
function safeResolve(m: number | null) {
  try {
    blocked = "";
    el("listenMelody").hidden = true;
    return resolveAt(m);
  } catch (e) {
    blocked = (e as Error).message;
    label("hint", blocked);
    const b = btn("listenMelody");
    b.hidden = (e as { code?: string }).code !== "BASS_OUTSIDE";
    b.dataset.midi = String(m ?? "");
    return null;
  }
}
const normalize = (s: string) => s.replace(/#/g, "♯").replace(/b/g, "♭");
const currentMidi = () =>
  isLeft(lesson) ? null : (steps()[index]?.midi ?? note.midi ?? 60);
const reduced = () => input("reduce").checked;
function soundIcon() {
  const blocked = !audio.ready() && !audio.muted && playing;
  btn("sound").innerHTML =
    icon(audio.muted || blocked ? "mute" : "sound") + (blocked ? " 재개" : "");
  btn("sound").style.width = blocked ? "85px" : "";
  btn("sound").title = blocked
    ? "소리 재개"
    : audio.muted
      ? "소리 켜기"
      : "소리 끄기";
}
function gain() {
  audio.volume(+input("treble").value, +input("low").value);
}
function enable() {
  audio.enable(() => {
    gain();
    soundIcon();
    if (!audio.ready()) {
      audio.stop();
      scheduled = false;
    } else if (playing && !paused) schedule();
  });
  gain();
}
function paint() {
  const raw =
    standing || (direct && owners.size && time >= t().sound) ? 500 : time;
  draw(note, svgTime(raw, !!note.clip), spread, zoom, front, reduced(), cross, {
    range,
    clipTime: note.clip ? clipSeconds(note.index + 1, raw) : null,
    playing,
    paused,
    standing,
    direction,
  });
  const sounding =
    playing && !paused && !standing && time >= t().sound && time < t().release;
  document
    .querySelector(".right")!
    .classList.toggle("active", sounding && !note.rest);
  document
    .querySelector(".left")!
    .classList.toggle("active", sounding && !!note.bass);
  el("meter").style.width = spread * 100 + "%";
  label(
    "flow",
    performance.now() < reverseAt
      ? "자동 반전"
      : direction > 0
        ? "벨로즈 열기"
        : "벨로즈 닫기",
  );
  el("flow").previousElementSibling!.setAttribute(
    "style",
    direction === 1 ? "" : "transform:rotate(180deg)",
  );
  const phase =
    time < 100
      ? note.register === 16
        ? "저음 16′"
        : "준비"
      : time < t().contact
        ? "손 이동"
        : time < t().sound
          ? "접촉"
          : time < 800
            ? "누름 유지"
            : "해제";
  label(
    "phase",
    standing
      ? "정지 자세 · 무음"
      : playing
        ? phase + (paused ? " · 멈춤" : direction > 0 ? " ↔" : " →←")
        : "",
  );
}
function describe() {
  const m = note.midi,
    b = note.bass,
    spell = normalize(note.spelling);
  label("note", note.solfege);
  label(
    "pitch",
    m === null
      ? normalize(b?.sound ?? "")
      : black(m)
        ? spell + " / " + (spell.includes("♭") ? pitch(m) : pitch(m, true))
        : pitch(m),
  );
  label(
    "actual",
    m === null
      ? "들리는 음 " + normalize(b?.sound ?? "")
      : "들리는 음 " + spell + " · " + band(m) + " 음역",
  );
  label(
    "physical",
    note.rest || !note.key
      ? "오른손 쉼"
      : "건반 " + pitch(note.key.midi) + " · " + note.register + "′",
  );
  label(
    "right",
    note.rest ? "쉼" : fingers[note.finger] + " " + note.finger + "번",
  );
  label("left", b ? fingers[note.left] + " " + note.left + "번" : "벨로즈");
  label(
    "key",
    note.rest || !note.key
      ? "왼손만 연주"
      : pitch(note.key.midi) + (note.key.dark ? " 검은건반" : " 흰건반"),
  );
  label(
    "bass",
    b
      ? normalize(b.sound) +
          " · " +
          b.row_ko +
          " · " +
          normalize(b.column_root) +
          "열 (" +
          b.col +
          ")"
      : "버튼 쉬기",
  );
  label(
    "source",
    note.source +
      " · " +
      (note.step.evidence === "derived"
        ? "상행 역순 예시"
        : note.step.evidence === "source"
          ? "교본 표기 기반"
          : "교육용 예시") +
      (note.step.leftSource === "왼손 교육용 대응"
        ? " · 왼손 교육용 대응"
        : "") +
      " · 실기자 감수 전",
  );
  el("scene").setAttribute(
    "aria-label",
    [el("actual"), el("physical"), el("right"), el("left"), el("bass")]
      .map((e) => e.textContent)
      .join(" "),
  );
}
function updateControls() {
  btn("pause").disabled = !playing || direct;
  btn("pause").innerHTML = icon(paused ? "play" : "pause");
  btn("pause").title = paused ? "재개" : "일시정지";
  btn("auto").hidden = !steps().length;
  btn("auto").innerHTML =
    icon(auto ? "pause" : "play") + (auto ? "중지" : "이어 보기");
  btn("prev").disabled = steps().length
    ? note.index === 0
    : (note.midi ?? 60) <= (single() ? 53 : 48);
  btn("next").disabled = steps().length
    ? note.index === steps().length - 1
    : (note.midi ?? 60) >= 83;
  active("oct", oct);
  active("zoom", zoom);
  active("speed", speed);
  active("style", live ? "live" : "demo");
  btn("sharp").setAttribute("aria-pressed", String(sharp));
  btn("still").setAttribute("aria-pressed", String(standing));
  btn("still").textContent = standing ? "정지 해제" : "정지 보기";
  soundIcon();
}
function pad() {
  const left = isLeft(lesson);
  if (left && el("leftInput").hidden) lastGoal = "";
  document.body.dataset.mode = mode;
  for (const id of ["digits", "oct", "sharp"]) el(id).hidden = left;
  el("leftInput").hidden = !left;
  if (left) {
    boardGoal();
    updateControls();
    return;
  }
  groups("digits").forEach((button, i) => {
    const m = target(i + 1, oct, sharp),
      disabled = m === null || !available(m, true);
    button.disabled = disabled;
    const text = m
      ? steps()[index]?.midi === m
        ? steps()[index].solfege
        : names[m % 12]
      : "—";
    button.innerHTML = "<b>" + (i + 1) + "</b><span>" + text + "</span>";
    button.title =
      m === null
        ? "미–파와 시–도 사이에는 검은건반이 없습니다."
        : disabled
          ? "이 악기 범위에서는 연주할 수 없는 음이에요."
          : i +
            1 +
            " " +
            text +
            " " +
            pitch(m) +
            (sharp ? " / " + flatNames[m % 12] + " " + pitch(m, true) : "") +
            " " +
            band(m) +
            " 음역";
    button.setAttribute("aria-label", button.title);
    button.classList.toggle(
      "selected",
      m === (steps()[index]?.midi ?? note.midi),
    );
    button.classList.toggle("playing", m === note.midi && playing);
  });
  updateControls();
}
function hint() {
  if (blocked) {
    label("hint", blocked);
    return;
  }
  const current = steps()[index];
  if (isLeft(lesson) && current) {
    const b = buttons.find((x) => x.node === current.node)!;
    label(
      "hint",
      completed
        ? completionText + " · 다시 시작할 수 있어요"
        : index +
            1 +
            " / " +
            steps().length +
            "　목표 " +
            normalize(b.column_root) +
            "열 " +
            b.row_ko +
            " " +
            normalize(b.sound) +
            " · " +
            fingers[current.finger] +
            " " +
            current.finger +
            "번",
    );
    return;
  }
  label(
    "hint",
    current
      ? completed
        ? completionText + " · 다시 시작할 수 있어요"
        : index +
          1 +
          " / " +
          steps().length +
          "　목표 " +
          current.spelling +
          (mode === "back" ? (index ? " · C 장화음" : " · C 베이스") : "") +
          "　현재 " +
          (note.midi === null ? normalize(note.spelling) : pitch(note.midi))
      : sharp
        ? "3 미와 7 시에는 검은건반이 없어요."
        : single() && oct === 3
          ? "이 악기 범위에서는 연주할 수 없는 음이에요."
          : live
            ? "숫자를 누르고 있는 동안 연주합니다."
            : run <= 1
              ? "1 도를 눌러 양손 운지를 확인하세요."
              : "숫자 1~7로 원하는 음을 선택하세요.",
  );
}
function sync(m: number | null) {
  if (m === null) return;
  oct = octave(m);
  sharp = black(m);
}
function stop() {
  clearTimeout(contactTimer);
  cancelAnimationFrame(frame);
  run++;
  audio.stop();
  owners.clear();
  playing = paused = auto = direct = scheduled = false;
  time = t().end;
  standing = false;
  cross = false;
  paint();
  pad();
}
function schedule() {
  if (
    !playing ||
    standing ||
    scheduled ||
    (direct && !owners.size) ||
    !audio.ready() ||
    audio.muted ||
    time >= 800 ||
    paused ||
    (input("step").checked && time < t().sound && !direct)
  )
    return;
  const rate = direct ? 1 : speed;
  audio.start(
    note,
    direct
      ? Math.max(0, 50 - (performance.now() - directSince))
      : (t().sound - time) / rate,
    direct ? Infinity : (800 - Math.max(t().sound, time)) / rate,
    run,
  );
  scheduled = true;
}
function tick() {
  if (!playing || paused) return;
  const elapsed = clock.advance(
    audio.clock(),
    performance.now(),
    !!audio.ready(),
  );
  const before = time;
  if (direct && owners.size)
    time = Math.min(
      t().sound,
      Math.max(time, ((performance.now() - directSince) / 50) * t().sound),
    );
  else time += elapsed * (direct ? 2 : speed);
  const mark =
    !direct && input("step").checked
      ? t().marks.find((p) => before < p && time >= p)
      : undefined;
  if (mark !== undefined) time = mark;
  if (time >= t().sound && before < 800) {
    spread = Math.max(
      0.07,
      Math.min(
        0.93,
        spread +
          direction *
            (direct
              ? Math.min(elapsed, 60)
              : Math.max(
                  0,
                  Math.min(time, 800) - Math.max(before, t().sound),
                )) *
            (direct ? 0.0002 : 0.000125),
      ),
    );
    if (
      (direction === 1 && spread >= 0.93) ||
      (direction === -1 && spread <= 0.07)
    ) {
      direction *= -1;
      reverseAt = performance.now() + 600;
      audio.reverse();
    }
  }
  const duration =
    t().end + (auto && note.clip && index === steps().length - 1 ? 1000 : 0);
  const overshoot = Math.max(0, time - duration);
  time = Math.min(time, duration);
  paint();
  if (mark !== undefined) {
    pause();
    return;
  }
  schedule();
  if (time >= duration) {
    playing = false;
    audio.stop();
    owners.clear();
    if (steps().length && !replayOnly) {
      if (index < steps().length - 1) {
        index++;
        sync(steps()[index].midi);
        if (auto) {
          demoStep(overshoot);
          return;
        }
      } else {
        completed = true;
        completionText = auto ? "시범 완료" : "따라 하기 완료";
      }
    }
    auto = false;
    paint();
    pad();
    hint();
    return;
  }
  frame = requestAnimationFrame(tick);
}
function play(next: Note, owner = "", offset = 0) {
  clearTimeout(contactTimer);
  cancelAnimationFrame(frame);
  audio.stop();
  owners.clear();
  run++;
  cross =
    next.lesson === note.lesson &&
    next.index === note.index + 1 &&
    next.finger === 1 &&
    !!next.right?.thumbUnder;
  startPose();
  note = next;
  direct = !!owner;
  if (owner) owners.set(owner, run);
  if (lesson.startsWith("S-") && index === 0)
    direction = lesson.endsWith("down") ? -1 : 1;
  playing = true;
  standing = false;
  time = auto && index === 0 && next.clip ? -1000 : offset;
  scheduled = paused = completed = false;
  directSince = performance.now();
  resetClock();
  enable();
  if (direct) {
    // The audio gate must remain responsive even on throttled displays.
    const generation = run;
    contactTimer = window.setTimeout(() => {
      if (run !== generation || !owners.size || time >= t().sound) return;
      time = t().sound;
      paint();
      schedule();
    }, 50);
  }
  describe();
  paint();
  pad();
  hint();
  if (!direct && next.clip && input("step").checked && time === 0) {
    pause();
    return;
  }
  schedule();
  frame = requestAnimationFrame(tick);
}
function pause() {
  if (!playing || direct) return;
  paused = !paused;
  cancelAnimationFrame(frame);
  audio.stop();
  scheduled = false;
  if (!paused) {
    enable();
    resetClock();
    schedule();
    frame = requestAnimationFrame(tick);
  }
  updateControls();
  paint();
}
function demoStep(offset = 0) {
  const m = currentMidi();
  sync(m);
  const next = safeResolve(m);
  if (next) play(next, "", offset);
  else {
    stop();
    label("hint", blocked);
  }
}
function choose(n: number, owner = "", o = oct, acc = sharp) {
  const m = target(n, o, acc);
  if (isLeft(lesson)) return;
  blocked = "";
  el("listenMelody").hidden = true;
  if (m === null) {
    label(
      "hint",
      m
        ? "이 악기 범위에서는 연주할 수 없는 음이에요."
        : "미–파와 시–도 사이에는 검은건반이 없어요.",
    );
    return;
  }
  if (
    owner &&
    direct &&
    owners.size &&
    (note.midi ?? steps()[note.index]?.midi) === m
  ) {
    owners.set(owner, run);
    return;
  }
  if (completed) {
    index = 0;
    completed = false;
    sync(steps()[0].midi);
    pad();
  }
  if (playing && steps().length && !auto && !replayOnly) return;
  if (steps().length && steps()[index].midi !== m) {
    label(
      "hint",
      "누른 음 " + pitch(m) + " · 다음 목표 " + steps()[index].spelling,
    );
    return;
  }
  auto = false;
  replayOnly = false;
  const next = safeResolve(m);
  if (next) play(next, owner);
}
function release(id: string) {
  if (owners.get(id) !== run) return;
  owners.delete(id);
  if (owners.size) return;
  audio.stop();
  if (time < t().sound && performance.now() - directSince < 50) {
    stop();
    return;
  }
  clearTimeout(contactTimer);
  time = 800;
  resetClock();
  groups("digits").forEach((b) => b.classList.remove("playing"));
  if (isLeft(lesson)) boardGoal();
  paint();
}
function navigate(delta: number) {
  auto = false;
  if (steps().length) {
    index = Math.min(steps().length - 1, Math.max(0, note.index + delta));
    replayOnly = true;
    if (standing) showStill();
    else demoStep();
  } else {
    let m = (note.midi ?? 60) + delta;
    while (m >= 48 && m <= 83 && !available(m)) m += delta;
    if (m < 48 || m > 83) return;
    sync(m);
    const next = safeResolve(m);
    if (next) play(next);
  }
}
function resetLesson(preserveFreeRange = false) {
  stop();
  completed = false;
  index = 0;
  if (single() && lesson === "M-C") {
    lesson = "free";
    select("lesson").value = lesson;
    label("hint", "세 옥타브 비교에는 16′가 필요합니다.");
  }
  const m = isLeft(lesson) ? null : (steps()[0]?.midi ?? 60);
  if (!preserveFreeRange || lesson !== "free") sync(m);
  const next = safeResolve(m);
  if (next) note = next;
  // Show a silent melody posture when the only unavailable target is bass.
  else if (mode === "match") {
    try {
      note = resolve(m, "melody", lesson, index, single(), false, range);
    } catch {}
  }
  time = t().end;
  describe();
  pad();
  paint();
  hint();
}
select("lesson").onchange = () => {
  const wasLeft = isLeft(lesson);
  const next = select("lesson").value;
  if (isLeft(next) && !isLeft(lesson)) lastRight = { lesson, mode, oct, sharp };
  if (!isLeft(next) && isLeft(lesson)) {
    leftBefore = lesson;
    mode = lastRight.mode;
    oct = lastRight.oct;
    sharp = lastRight.sharp;
  }
  lesson = next;
  if (isLeft(lesson)) {
    mode = "left";
    leftBefore = lesson;
  } else if (["B-C", "W-C"].includes(lesson)) mode = "back";
  else if (mode === "back" || mode === "left" || lesson === "M-C")
    mode = "match";
  select("mode").value = mode;
  resetLesson(wasLeft && !isLeft(lesson));
};
select("mode").onchange = () => {
  const wasLeft = isLeft(lesson);
  const next = select("mode").value;
  if (next === "left") {
    select("lesson").value = leftBefore;
    select("lesson").dispatchEvent(new Event("change"));
    return;
  }
  if (isLeft(lesson)) {
    leftBefore = lesson;
    lesson = lastRight.lesson;
    oct = lastRight.oct;
    sharp = lastRight.sharp;
  }
  mode = next;
  if (mode === "back") lesson = "W-C";
  else if (["W-C", "B-C"].includes(lesson)) lesson = "free";
  select("lesson").value = lesson;
  resetLesson(wasLeft);
};
segment("style", (s) => {
  stop();
  live = s === "live";
  pad();
  hint();
});
segment("speed", (s) => {
  if (playing && !paused && !direct) {
    time +=
      clock.advance(audio.clock(), performance.now(), !!audio.ready()) * speed;
    audio.stop();
    scheduled = false;
  }
  speed = +s;
  resetClock();
  schedule();
  updateControls();
});
segment("oct", (s) => {
  if (playing) stop();
  oct = +s;
  pad();
  hint();
});
on("sharp", () => {
  sharp = !sharp;
  pad();
  hint();
});
function magnify(value: string) {
  zoom = value;
  paint();
  updateControls();
}
segment("zoom", magnify);
for (const side of ["left", "right"])
  on(side + "Zoom", () => magnify(zoom === side ? "all" : side));
on("view", () => {
  front = !front;
  btn("view").innerHTML = icon("eye") + (front ? "교사 정면" : "연주자 시점");
  paint();
});
// Explicit 3D lesson selection uses the visible teacher-side camera.
// Returning to player view deliberately restores the familiar SVG layout.
el("rendererMode").addEventListener("change", () => {
  if (select("rendererMode").value === "3d" && !front && zoom === "all") {
    front = true;
    btn("view").innerHTML = icon("eye") + "교사 정면";
    paint();
  }
});
on("expand", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    document.body.classList.toggle("full");
  }
});
on("prev", () => navigate(-1));
on("next", () => navigate(1));
on("pause", pause);
on("replay", () => {
  auto = false;
  replayOnly = true;
  index = note.index;
  sync(note.midi);
  play(note);
});
on("auto", () => {
  if (auto) {
    stop();
    return;
  }
  if (completed) index = 0;
  auto = true;
  replayOnly = false;
  demoStep();
});
on("sound", () => {
  audio.mute(audio.ready() && !audio.muted);
  scheduled = false;
  if (!audio.muted) enable();
  soundIcon();
});
for (const [button, id] of [
  ["settings", "options"],
  ["help", "guide"],
])
  on(button, () => {
    stop();
    (el(id) as HTMLDialogElement).showModal();
  });
select("profile").onchange = () => {
  select("lesson").querySelector<HTMLOptionElement>('[value="M-C"]')!.disabled =
    single();
  resetLesson();
};
input("rest").onchange = () => resetLesson();
input("treble").oninput = input("low").oninput = gain;
input("reduce").onchange = paint;
on("reset", () => {
  select("profile").selectedIndex = 0;
  range = { treble: 41, bass: 120 };
  select("trebleSize").value = "41";
  select("bassSize").value = "120";
  select("lesson").querySelector<HTMLOptionElement>('[value="M-C"]')!.disabled =
    false;
  input("treble").value = "75";
  input("low").value = "55";
  input("reduce").checked = matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  input("rest").checked = input("step").checked = false;
  gain();
  speed = 1;
  zoom = "all";
  if (front) btn("view").click();
  select("rendererMode").value = "auto";
  el("rendererMode").dispatchEvent(new Event("change"));
  resetLesson();
});
colors.forEach((c, i) => {
  const b = document.createElement("button"),
    n = i + 1;
  const [tone, pale, rim] = c.split(" ");
  b.style.cssText = "--tone:" + tone + ";--pale:" + pale + ";--rim:" + rim;
  el("digits").append(b);
  b.onclick = (e) => {
    if (!live || e.detail === 0) choose(n);
  };
  b.onpointerdown = (e) => {
    if (live && e.button === 0) {
      try {
        b.setPointerCapture(e.pointerId);
      } catch {}
      choose(n, "p" + e.pointerId);
    }
  };
  b.onpointerup =
    b.onpointercancel =
    b.onlostpointercapture =
      (e) => release("p" + e.pointerId);
  b.onkeyup = (e) => {
    if (live && ["Space", "Enter"].includes(e.code)) {
      e.preventDefault();
      release(e.code);
    }
  };
  b.onkeydown = (e) => {
    if (live && ["Space", "Enter"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) choose(n, e.code);
    }
  };
});
window.addEventListener("keydown", (e) => {
  if (
    isLeft(lesson) ||
    e.repeat ||
    e.metaKey ||
    e.getModifierState("AltGraph") ||
    e.isComposing ||
    (e.ctrlKey && e.shiftKey) ||
    document.querySelector("dialog[open]") ||
    (e.target instanceof HTMLElement &&
      e.target.closest("input,textarea,select,[contenteditable=true]"))
  )
    return;
  const match = e.code.match(/^(Digit|Numpad)([1-7])$/);
  if (!match || (match[1] === "Numpad" && !/^\d$/.test(e.key))) return;
  if (!e.ctrlKey) e.preventDefault();
  choose(
    +match[2],
    live ? e.code : "",
    e.ctrlKey ? 3 : e.shiftKey ? 5 : oct,
    e.altKey || sharp,
  );
});
window.addEventListener("keyup", (e) => release(e.code));
window.addEventListener("blur", stop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
window.addEventListener("pagehide", stop);

// Accessible expanded button board. The answer is always the exact row/column node.
let currentBoardRange = 0,
  lastGoal = ""; // hoisted setup below must precede initial pad
function boardGoal() {
  const board = el("bassBoard");
  if (currentBoardRange !== range.bass) {
    currentBoardRange = range.bass;
    lastGoal = "";
    board.replaceChildren();
    const grid = document.createElement("div");
    grid.className = "bass-grid";
    const visible = buttons.filter((b) => buttonAvailable(b, range));
    const rows = [...new Set(visible.map((b) => b.row))].sort((a, b) => b - a);
    const cols = [...new Set(visible.map((b) => b.col))].sort((a, b) => b - a);
    grid.style.gridTemplateColumns =
      "40px repeat(" + rows.length + ", minmax(44px, 1fr))";
    const cell = (title: string, kind: string) => {
      const div = document.createElement("div");
      div.className = kind;
      div.textContent = title;
      grid.append(div);
    };
    cell("열", "bass-col-head");
    for (const r of rows)
      cell(visible.find((b) => b.row === r)!.row_ko, "bass-col-head");
    for (const c of cols) {
      const root = visible.find((b) => b.row === 1 && b.col === c)!;
      cell(
        normalize(root.column_root) + " " + (c > 0 ? "+" : "") + c,
        "bass-root",
      );
      for (const r of rows) {
        const item = visible.find((b) => b.row === r && b.col === c)!;
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.node = item.node;
        b.dataset.row = item.rowCode;
        b.dataset.ri = String(r);
        b.dataset.col = String(c);
        b.tabIndex = -1;
        const title = document.createElement("b"),
          subtitle = document.createElement("small");
        title.textContent = normalize(item.sound) + (item.mark ? " •" : "");
        subtitle.textContent = item.row_ko;
        b.append(title, subtitle);
        b.title =
          normalize(item.column_root) +
          "열 " +
          item.row_ko +
          " " +
          normalize(item.sound);
        b.setAttribute("aria-label", b.title + " " + c + "열");
        b.onclick = (e) => {
          if (!live || e.detail === 0) chooseBass(item.node);
        };
        b.onpointerdown = (e) => {
          if (live && e.button === 0) {
            try {
              b.setPointerCapture(e.pointerId);
            } catch {}
            chooseBass(item.node, "p" + e.pointerId);
          }
        };
        b.onpointerup =
          b.onpointercancel =
          b.onlostpointercapture =
            (e) => release("p" + e.pointerId);
        b.onkeydown = (e) => {
          if (e.code === "Space" || e.code === "Enter") {
            if (live) {
              e.preventDefault();
              if (!e.repeat) chooseBass(item.node, e.code);
            }
            return;
          }
          const delta: Record<string, [number, number]> = {
            ArrowLeft: [1, 0],
            ArrowRight: [-1, 0],
            ArrowUp: [0, 1],
            ArrowDown: [0, -1],
          };
          if (delta[e.key]) {
            e.preventDefault();
            const [dr, dc] = delta[e.key];
            board
              .querySelector<HTMLButtonElement>(
                '[data-ri="' + (r + dr) + '"][data-col="' + (c + dc) + '"]',
              )
              ?.focus();
          }
        };
        b.onkeyup = (e) => {
          if (live && ["Space", "Enter"].includes(e.code)) {
            e.preventDefault();
            release(e.code);
          }
        };
        b.onfocus = () => {
          for (const other of board.querySelectorAll("button"))
            other.tabIndex = other === b ? 0 : -1;
        };
        grid.append(b);
      }
    }
    board.append(grid);
  }
  let selected: HTMLButtonElement | null = null;
  for (const b of board.querySelectorAll("button")) {
    const active = b.dataset.node === steps()[index]?.node;
    if (active) selected = b;
    b.classList.toggle("selected", active);
    b.classList.toggle(
      "playing",
      playing && time < 800 && b.dataset.node === note.bass?.node,
    );
    if (!board.contains(document.activeElement)) b.tabIndex = active ? 0 : -1;
  }
  if (selected && lastGoal !== selected.dataset.node) {
    lastGoal = selected.dataset.node!;
    const a = selected.getBoundingClientRect(),
      br = board.getBoundingClientRect();
    board.scrollTop += a.top - br.top - (br.height - a.height) / 2;
    board.scrollLeft += a.left - br.left - (br.width - a.width) / 2;
  }
}
function chooseBass(node: string, owner = "") {
  if (!isLeft(lesson)) return;
  if (owner && direct && owners.size && note.bass?.node === node) {
    owners.set(owner, run);
    return;
  }
  if (completed) {
    index = 0;
    completed = false;
    pad();
  }
  const chosen = buttons.find((b) => b.node === node),
    goal = steps()[index];
  if (!chosen || !buttonAvailable(chosen, range)) return;
  if (goal.node !== node) {
    const correct = buttons.find((b) => b.node === goal.node)!;
    label(
      "hint",
      (chosen.kind === correct.kind && chosen.pc === correct.pc
        ? "같은 소리지만 위치가 달라요. "
        : "선택한 버튼 " + normalize(chosen.sound) + " · ") +
        "다음 목표 " +
        normalize(correct.column_root) +
        "열 " +
        correct.row_ko,
    );
    return;
  }
  if (playing && !auto && !replayOnly) return;
  auto = false;
  replayOnly = false;
  const next = safeResolve(null);
  if (next) play(next, owner);
}
function showStill() {
  const next = safeResolve(currentMidi());
  if (!next) return;
  stop();
  startPose();
  note = next;
  standing = true;
  time = 500;
  describe();
  paint();
  pad();
  hint();
}
on("still", () => (standing ? stop() : showStill()));
on("listenMelody", () => {
  const m = +btn("listenMelody").dataset.midi!;
  if (isLeft(lesson)) return;
  mode = "melody";
  select("mode").value = mode;
  if (["B-C", "W-C"].includes(lesson)) {
    lesson = "free";
    index = 0;
    select("lesson").value = lesson;
  }
  const next = safeResolve(m);
  if (next) play(next);
});
function rangeChanged() {
  range = {
    treble: +select("trebleSize").value,
    bass: +select("bassSize").value,
  };
  resetLesson();
}
select("trebleSize").onchange = select("bassSize").onchange = rangeChanged;
for (const [button, id] of [
  ["settings", "options"],
  ["help", "guide"],
]) {
  el(id).addEventListener("close", () => btn(button).focus());
}
const storageKey = "accordion-settings-v2";
function savePrefs() {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        version: 2,
        range,
        single: single(),
        speed,
        treble: +input("treble").value,
        low: +input("low").value,
        renderer: select("rendererMode").value,
        reduce: reduced(),
      }),
    );
  } catch {}
}
for (const id of [
  "profile",
  "trebleSize",
  "bassSize",
  "rendererMode",
  "reduce",
  "treble",
  "low",
  "reset",
  "speed",
])
  el(id).addEventListener(
    id === "reset" || id === "speed" ? "click" : "change",
    savePrefs,
  );
try {
  const p = JSON.parse(localStorage.getItem(storageKey) || "null");
  if (p?.version === 2) {
    if ([41, 37, 34, 26].includes(p.range?.treble))
      select("trebleSize").value = String(p.range.treble);
    if ([120, 100, 96, 80, 72, 60, 48, 40].includes(p.range?.bass))
      select("bassSize").value = String(p.range.bass);
    select("profile").selectedIndex = p.single ? 1 : 0;
    if ([0.5, 1].includes(p.speed)) speed = p.speed;
    if (typeof p.reduce === "boolean") input("reduce").checked = p.reduce;
    if (Number.isFinite(p.treble)) input("treble").value = String(p.treble);
    if (Number.isFinite(p.low)) input("low").value = String(p.low);
    if (["auto", "svg", "3d", "body"].includes(p.renderer)) {
      select("rendererMode").value = p.renderer;
      el("rendererMode").dispatchEvent(new Event("change"));
    }
  }
} catch {}
rangeChanged();

if (typeof ResizeObserver === "function") {
  let boardWidth = 0;
  const observer = new ResizeObserver(() => {
    const board = el("bassBoard"),
      w = board.clientWidth;
    if (isLeft(lesson) && w > 0 && w !== boardWidth) {
      boardWidth = w;
      lastGoal = "";
      boardGoal();
    }
  });
  observer.observe(el("bassBoard"));
  window.addEventListener("pagehide", () => observer.disconnect(), {
    once: true,
  });
}
