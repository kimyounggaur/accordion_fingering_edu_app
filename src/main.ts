import {
  black,
  octave,
  pitch,
  target,
  names,
  flatNames,
  fingers,
  lessons,
  titles,
  resolve,
  isChordStep,
  bassName,
  Note,
} from "./music";
import { artwork, draw, startPose, initDetails } from "./scene";
import * as audio from "./audio";
import { createR3View } from "./r3-view";
import { icon, icons } from "./icons";
const el = (id: string) => document.getElementById(id)!;
const select = (id: string) => el(id) as HTMLSelectElement;
const input = (id: string) => el(id) as HTMLInputElement;
const btn = (id: string) => el(id) as HTMLButtonElement;
const label = (id: string, text: string) => {
  if (el(id).textContent !== text) el(id).textContent = text;
};
const setTip = (button: HTMLElement, text: string) => {
  button.title = text;
  button.setAttribute("aria-label", text);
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
let contactTimer = 0,
  reverseTimer = 0;
let previousAudio = false,
  wallStart = 0,
  audioStart = 0;
const owners = new Map<string, number>();
const steps = () => lessons[lesson];
const single = () => select("profile").selectedIndex === 1;
const resolveAt = (midi: number) =>
  resolve(midi, mode, lesson, index, single(), input("rest").checked);
const reduced = () => input("reduce").checked;
const isAudioBlocked = () => !audio.ready() && !audio.muted && playing;
let displayMode: "skin" | "clay" | "svg" = location.protocol === "file:" &&
  !document.getElementById("local-skin") ? "svg" : "skin";
const displayStatus = {
  ready: "R4 3D",
  loading: "3D 불러오는 중 · SVG 표시",
  unsupported: "3D 동작 없음 · SVG 표시",
  error: "3D 사용 불가 · SVG 표시",
  disabled: "SVG 운지 표시",
};
let r3Ready = false;
const r3 = createR3View(el("r3-stage"), {
  material: "skin",
  onStatus(state) {
    const ready = state === "ready";
    const revealingSvg = r3Ready && !ready;
    r3Ready = ready;
    el("scene").style.visibility = ready ? "hidden" : "";
    el("r3-stage").hidden = !ready;
    el("r3-status").dataset.state = state;
    label("r3-status", displayStatus[state]);
    if (revealingSvg) {
      draw(note, time, spread, zoom, front, reduced(), cross, false);
    }
  },
});
r3.setEnabled(displayMode !== "svg");
active("r3-mode", displayMode);
segment("r3-mode", (value) => {
  if (value !== "skin" && value !== "clay" && value !== "svg") return;
  displayMode = value;
  if (value !== "svg") r3.setMaterial(value);
  r3.setEnabled(value !== "svg");
  active("r3-mode", displayMode);
  paint();
});

function soundIcon() {
  const blocked = isAudioBlocked();
  btn("sound").innerHTML =
    icon(audio.muted || blocked ? "mute" : "sound") + (blocked ? " 재개" : "");
  btn("sound").style.width = blocked ? "85px" : "";
  setTip(
    btn("sound"),
    blocked ? "소리 재개" : audio.muted ? "소리 켜기" : "소리 끄기",
  );
  btn("sound").setAttribute("aria-pressed", String(audio.muted));
}
function gain() {
  audio.volume(+input("treble-volume").value, +input("low").value);
}
function enable() {
  audio.enable(() => {
    gain();
    soundIcon();
    if (!audio.ready()) {
      audio.stop();
      scheduled = false;
    }
  });
  gain();
}
function updateFlow() {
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
}
function paint() {
  r3.paint(note, time, spread, zoom, front, reduced());
  draw(note, time, spread, zoom, front, reduced(), cross, r3Ready);
  const sounding = playing && !paused && time >= 350 && time < 800;
  document
    .querySelector(".right")!
    .classList.toggle("active", sounding && !note.rest);
  document
    .querySelector(".left")!
    .classList.toggle("active", sounding && !!note.bass);
  el("meter").style.width = spread * 100 + "%";
  updateFlow();
  const phase =
    time < 100
      ? note.register === 16
        ? "저음 16′"
        : "준비"
      : time < 300
        ? "손 이동"
        : time < 350
          ? "접촉"
          : time < 800
            ? "누름 유지"
            : "해제";
  label(
    "phase",
    playing ? phase + (paused ? " · 멈춤" : direction > 0 ? " ↔" : " →←") : "",
  );
}
function describe() {
  const m = note.midi,
    pc = m % 12,
    preferFlat = note.spelling.includes("♭"),
    solfege = (preferFlat ? flatNames : names)[pc],
    altSolfege = (preferFlat ? names : flatNames)[pc],
    primaryPitch = pitch(m, preferFlat),
    altPitch = pitch(m, !preferFlat);
  label("note", solfege);
  label("pitch", primaryPitch + (black(m) ? " / " + altPitch : ""));
  label(
    "actual",
    "들리는 음 " +
      primaryPitch +
      (black(m) ? " · " + altSolfege : " · " + band(m) + " 음역"),
  );
  label(
    "physical",
    note.rest
      ? "오른손 쉼"
      : "건반 " + pitch(note.key.midi) + " · " + note.register + "′",
  );
  label(
    "right",
    note.rest ? "쉼" : fingers[note.finger] + " " + note.finger + "번",
  );
  label(
    "left",
    note.bass ? fingers[note.left] + " " + note.left + "번" : "벨로즈",
  );
  label(
    "key",
    note.rest
      ? "반주만 연주"
      : pitch(note.key.midi) + (note.key.dark ? " 검은건반" : " 흰건반"),
  );
  label(
    "bass",
    note.bass
      ? bassName(note.bass.col, note.bass.pc) +
          (note.chord ? " 장화음" : " 기본 베이스")
      : "버튼 쉬기",
  );
  label(
    "source",
    note.source +
      " · " +
      (steps()[note.index]?.evidence === "derived"
        ? "상행 역순 예시"
        : titles[note.lesson]),
  );
  const description = [el("actual"), el("physical"), el("right"), el("left"), el("bass")]
    .map((e) => e.textContent).join(" ");
  el("scene").setAttribute("aria-label", description);
  el("r3-stage").setAttribute("aria-label", "3D 운지 " + description);
}
function updateExpand() {
  const expanded =
    !!document.fullscreenElement || document.body.classList.contains("full");
  setTip(btn("expand"), expanded ? "전체 화면 종료" : "전체 화면");
  btn("expand").setAttribute("aria-pressed", String(expanded));
}
function updateControls() {
  btn("pause").disabled = !playing || direct;
  btn("pause").innerHTML = icon(paused ? "play" : "pause");
  setTip(btn("pause"), paused ? "재개" : "일시정지");
  btn("pause").setAttribute("aria-pressed", String(paused));
  btn("auto").hidden = !steps().length;
  btn("auto").innerHTML =
    icon(auto ? "pause" : "play") + (auto ? "중지" : "이어 보기");
  btn("auto").setAttribute("aria-pressed", String(auto));
  btn("view").setAttribute("aria-pressed", String(front));
  document
    .querySelector(".readout")!
    .setAttribute("aria-live", auto && playing ? "off" : "polite");
  btn("prev").disabled = steps().length
    ? note.index === 0
    : note.midi <= (single() ? 53 : 48);
  btn("next").disabled = steps().length
    ? note.index === steps().length - 1
    : note.midi >= 83;
  active("oct", oct);
  active("zoom", zoom);
  active("speed", speed);
  active("style", live ? "live" : "demo");
  btn("sharp").setAttribute("aria-pressed", String(sharp));
  updateExpand();
  soundIcon();
}
function pad() {
  groups("digits").forEach((button, i) => {
    const m = target(i + 1, oct, sharp),
      disabled = m === null || (single() && m < 53);
    button.disabled = disabled;
    const text = m ? names[m % 12] : "—";
    button.innerHTML = "<b>" + (i + 1) + "</b><span>" + text + "</span>";
    button.title =
      m === null
        ? "미–파와 시–도 사이에는 검은건반이 없습니다."
        : disabled
          ? "이 설정의 최저 실음은 F3입니다."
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
  const current = steps()[index];
  label(
    "hint",
    current
      ? completed
        ? "연습 완료 · 다시 시작할 수 있어요"
        : index +
          1 +
          " / " +
          steps().length +
          "　목표 " +
          current.spelling +
          (mode === "back"
            ? isChordStep(mode, index)
              ? " · C 장화음"
              : " · C 베이스"
            : "") +
          "　현재 " +
          pitch(note.midi, note.spelling.includes("♭"))
      : sharp
        ? "3 미와 7 시에는 검은건반이 없어요."
        : single() && oct === 3
          ? "이 설정의 최저 실음은 F3입니다."
          : live
            ? "숫자를 누르고 있는 동안 연주합니다."
            : run <= 1
              ? "1 도를 눌러 양손 운지를 확인하세요."
              : "숫자 1~7로 원하는 음을 선택하세요.",
  );
}
function sync(m: number) {
  oct = octave(m);
  sharp = black(m);
}
function stop() {
  clearTimeout(contactTimer);
  clearTimeout(reverseTimer);
  reverseAt = 0;
  cancelAnimationFrame(frame);
  run++;
  audio.stop();
  owners.clear();
  playing = paused = auto = direct = scheduled = false;
  time = 980;
  cross = false;
  paint();
  pad();
}
function schedule() {
  if (
    scheduled ||
    (direct && time < 350) ||
    !audio.ready() ||
    audio.muted ||
    time >= 800 ||
    paused ||
    (input("step").checked && time < 350 && !direct)
  )
    return;
  const rate = direct ? 1 : speed;
  audio.start(
    note,
    (350 - time) / rate,
    direct ? Infinity : (800 - Math.max(350, time)) / rate,
  );
  scheduled = true;
}
function tick() {
  if (!playing || paused) return;
  const now = audio.clock(),
    ready = audio.ready();
  const wall = performance.now();
  if (previousAudio !== ready) {
    wallStart = wall;
    audioStart = now;
  }
  const drift = wall - wallStart - (now - audioStart);
  const fallback = direct || Math.abs(drift) > 65;
  const elapsed = Math.max(0, fallback ? wall - wallStart : now - audioStart);
  if (fallback) {
    if (!direct && scheduled && time < 350) {
      audio.stop();
      scheduled = false;
    }
    audioStart = now;
    wallStart = wall;
  } else {
    wallStart += elapsed;
    audioStart = now;
  }
  previousAudio = ready;
  const before = time;
  if (direct && owners.size)
    time = Math.min(799, time + elapsed * (time < 350 ? 7 : 1));
  else time = Math.min(980, time + elapsed * (direct ? 2 : speed));
  const mark =
    !direct && input("step").checked
      ? [100, 300, 350, 800].find((p) => before < p && time >= p)
      : undefined;
  if (mark) time = mark;
  if (time >= 350 && before < 800) {
    spread = Math.max(
      0.07,
      Math.min(
        0.93,
        spread +
          direction *
            Math.min(elapsed, 60) *
            (direct ? 0.0002 : 0.000125 * speed),
      ),
    );
    if (
      (direction === 1 && spread >= 0.93) ||
      (direction === -1 && spread <= 0.07)
    ) {
      direction *= -1;
      reverseAt = performance.now() + 600;
      clearTimeout(reverseTimer);
      reverseTimer = window.setTimeout(() => {
        reverseAt = 0;
        updateFlow();
      }, 600);
      audio.reverse();
    }
  }
  paint();
  if (mark) {
    pause();
    return;
  }
  schedule();
  if (time >= 980) {
    playing = false;
    audio.stop();
    owners.clear();
    if (steps().length) {
      if (index < steps().length - 1) {
        index++;
        sync(steps()[index].midi);
        if (auto) {
          demoStep();
          return;
        }
      } else completed = true;
    }
    auto = false;
    paint();
    pad();
    hint();
    return;
  }
  frame = requestAnimationFrame(tick);
}
function play(next: Note, owner = "") {
  clearTimeout(contactTimer);
  cancelAnimationFrame(frame);
  audio.stop();
  owners.clear();
  run++;
  cross =
    next.lesson === note.lesson &&
    next.index === note.index + 1 &&
    next.finger === 1 &&
    [3, 4].includes(note.finger) &&
    next.lesson.startsWith("S-") &&
    !next.lesson.endsWith("down");
  startPose();
  note = next;
  direct = !!owner;
  if (owner) owners.set(owner, run);
  if (lesson.startsWith("S-") && index === 0)
    direction = lesson.endsWith("down") ? -1 : 1;
  playing = true;
  time = 0;
  scheduled = paused = completed = false;
  enable();
  audioStart = audio.clock();
  wallStart = performance.now();
  previousAudio = audio.ready();
  if (direct) {
    // The audio gate must remain responsive even on throttled displays.
    const generation = run;
    contactTimer = window.setTimeout(() => {
      if (run !== generation || !owners.size || time >= 350) return;
      time = 350;
      paint();
      schedule();
    }, 50);
  }
  describe();
  paint();
  pad();
  hint();
  if (!direct) schedule();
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
    audioStart = audio.clock();
    wallStart = performance.now();
    previousAudio = audio.ready();
    schedule();
    frame = requestAnimationFrame(tick);
  }
  updateControls();
  paint();
}
function demoStep() {
  const m = steps()[index]?.midi ?? note.midi;
  sync(m);
  play(resolveAt(m));
}
function choose(n: number, owner = "", o = oct, acc = sharp) {
  const m = target(n, o, acc);
  if (!m || (single() && m < 53)) {
    label(
      "hint",
      m
        ? "이 설정의 최저 실음은 F3입니다."
        : "미–파와 시–도 사이에는 검은건반이 없어요.",
    );
    return;
  }
  if (owner && direct && owners.size && note.midi === m) {
    owners.set(owner, run);
    return;
  }
  if (completed) {
    index = 0;
    completed = false;
    sync(steps()[0].midi);
    pad();
  }
  if (playing && time >= 350 && steps()[index + 1]?.midi === m) index++;
  if (steps().length && steps()[index].midi !== m) {
    label(
      "hint",
      "누른 음 " + pitch(m) + " · 다음 목표 " + steps()[index].spelling,
    );
    return;
  }
  auto = false;
  play(resolveAt(m), owner);
}
function release(id: string) {
  if (owners.get(id) !== run) return;
  owners.delete(id);
  if (owners.size) return;
  audio.stop();
  if (time < 350) {
    stop();
    return;
  }
  clearTimeout(contactTimer);
  time = 800;
  wallStart = performance.now();
  audioStart = audio.clock();
  groups("digits").forEach((b) => b.classList.remove("playing"));
  paint();
}
function navigate(delta: number) {
  auto = false;
  if (steps().length) {
    index = Math.min(steps().length - 1, Math.max(0, note.index + delta));
    demoStep();
  } else {
    const m = Math.max(single() ? 53 : 48, Math.min(83, note.midi + delta));
    sync(m);
    play(resolveAt(m));
  }
}
function resetLesson() {
  stop();
  completed = false;
  index = 0;
  if (single() && lesson === "M-C") {
    lesson = "free";
    select("lesson").value = lesson;
    label("hint", "세 옥타브 비교에는 16′가 필요합니다.");
  }
  const m = steps()[0]?.midi ?? 60;
  sync(m);
  note = resolveAt(m);
  describe();
  pad();
  paint();
  hint();
}
select("lesson").onchange = () => {
  lesson = select("lesson").value;
  if (["B-C", "W-C"].includes(lesson)) mode = "back";
  else if (mode === "back" || lesson === "M-C") mode = "match";
  select("mode").value = mode;
  resetLesson();
};
select("mode").onchange = () => {
  mode = select("mode").value;
  if (mode === "back") lesson = "W-C";
  else if (["W-C", "B-C"].includes(lesson)) lesson = "free";
  select("lesson").value = lesson;
  resetLesson();
};
segment("style", (s) => {
  stop();
  live = s === "live";
  pad();
  hint();
});
segment("speed", (s) => {
  speed = +s;
  if (playing && !paused && !direct) {
    audio.stop();
    scheduled = false;
    schedule();
  }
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
  btn("view").innerHTML = icon("eye") + (front ? "교사 정면" : "거울 보기");
  btn("view").setAttribute("aria-pressed", String(front));
  paint();
});
on("expand", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    document.body.classList.toggle("full");
  }
  updateExpand();
});
document.addEventListener("fullscreenchange", updateExpand);
on("prev", () => navigate(-1));
on("next", () => navigate(1));
on("pause", pause);
on("replay", () => {
  auto = false;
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
  demoStep();
});
on("sound", () => {
  if (isAudioBlocked()) {
    audio.mute(false);
    scheduled = false;
    enable();
  } else {
    audio.mute(!audio.muted);
    scheduled = false;
    if (!audio.muted) enable();
  }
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
input("rest").onchange = resetLesson;
input("treble-volume").oninput = input("low").oninput = gain;
input("reduce").onchange = paint;
on("reset", () => {
  select("profile").selectedIndex = 0;
  select("lesson").querySelector<HTMLOptionElement>('[value="M-C"]')!.disabled =
    false;
  input("treble-volume").value = "75";
  input("low").value = "55";
  input("reduce").checked = matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  input("rest").checked = input("step").checked = false;
  gain();
  speed = 1;
  zoom = "all";
  if (front) btn("view").click();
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
  b.onkeydown = (e) => {
    if (live && ["Space", "Enter"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) choose(n, e.code);
    }
  };
});
window.addEventListener("keydown", (e) => {
  if (
    e.metaKey ||
    e.getModifierState("AltGraph") ||
    e.isComposing ||
    (e.ctrlKey && e.shiftKey) ||
    document.querySelector("dialog[open]") ||
    (e.target instanceof HTMLElement &&
      e.target.closest("input,textarea,[contenteditable=true]"))
  )
    return;
  const match = e.code.match(/^(Digit|Numpad)([1-7])$/);
  if (!match || (match[1] === "Numpad" && !/^\d$/.test(e.key))) return;
  // Cancel the browser action when it delivers a recognized shortcut to the
  // page, including repeated keydowns. Do not retrigger the note on repeats.
  e.preventDefault();
  if (e.repeat) return;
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
window.addEventListener("pagehide", (event) => {
  stop();
  if (!event.persisted) r3.dispose();
});
// Shared note previews open silently at full contact. Keep normal entry,
// manual practice, replay and lesson resets independent of the URL.
const previewMidi = new URLSearchParams(location.search).get("midi");
if (previewMidi !== null && /^\d{2}$/.test(previewMidi) &&
    Number(previewMidi) >= 48 && Number(previewMidi) <= 83) {
  note = resolveAt(Number(previewMidi));
  time = 500;
  sync(note.midi);
  describe();
  pad();
  paint();
  label("hint", "다시 보기를 누르면 운지와 소리를 함께 확인할 수 있어요.");
} else {
  resetLesson();
}
