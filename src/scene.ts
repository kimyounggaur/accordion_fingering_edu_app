import { keys, buttons, Note, pitch } from "./music";
const times = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");
const gradient = (id: string, colors: string, vertical = false) =>
  '<linearGradient id="' +
  id +
  '" ' +
  (vertical ? 'x2="0" y2="1"' : "") +
  ">" +
  colors
    .split(" ")
    .map(
      (c, i, a) =>
        '<stop offset="' + i / (a.length - 1) + '" stop-color="#' + c + '"/>',
    )
    .join("") +
  "</linearGradient>";
const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  c: string,
  attrs = "",
) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  c +
  '" ' +
  attrs +
  "/>";
const circle = (x: number, y: number, r: number, c: string, attrs = "") =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  c +
  '" ' +
  attrs +
  "/>";
const steel = "url(#steel)",
  red = "url(#red)",
  ink = "#222733";
function housing(x: number, w: number) {
  return (
    rect(x, 32, w, 524, 26, "#581020") +
    rect(x, 26, w, 524, 25, red, 'stroke="#79182a" stroke-width="3"') +
    rect(
      x + 6,
      32,
      w - 12,
      510,
      21,
      "none",
      'stroke="#ff9090" stroke-width="2" opacity=".58"',
    ) +
    times(2, (i) => rect(x + 14, 37 + i * 494, w - 28, 6, 3, steel)) +
    times(4, (i) =>
      circle(
        x + 20 + (i % 2) * (w - 40),
        58 + Math.floor(i / 2) * 460,
        4,
        steel,
      ),
    )
  );
}
function handMarkup(side: string) {
  const digits = times(
    5,
    (i) =>
      '<g id="' +
      side +
      i +
      '">' +
      ["#b66a49", "#f3ad7c", "url(#skin)"]
        .map(
          (color, j) =>
            '<path stroke="' +
            color +
            '" stroke-width="' +
            ((i === 0 ? 25 : i === 4 ? 18 : 21) - j * 1.8) +
            '" stroke-linecap="round" fill="none"/>',
        )
        .join("") +
      '<g class="nail"><rect x="-9" y="-5.7" width="14" height="11.4" rx="5" fill="#ffdcc2" stroke="#dc916a"/><path d="M-14 -4q-2 4 0 8M-18 -3q-1 3 0 6" fill="none" stroke="#d78c67"/></g></g>',
  );
  return (
    '<g id="' +
    side +
    'hand"><g id="' +
    side +
    'palm"><path fill="url(#sleeve)" stroke="#1c2946" stroke-width="2" d="M-750 58 L-110 -43 Q-95 5 -92 62 L-750 320Z"/><path fill="url(#skin)" stroke="#b86b49" stroke-width="2" d="M-124 -31 Q-90 -32 -64 -48 Q-29 -70 4 -48 Q21 -41 15 -19 Q30 -4 18 13 Q22 35 4 45 Q-20 60 -57 52 Q-81 48 -113 57Z"/><path d="M-133 -40L-113 -42Q-98 0 -100 62L-122 69Z" fill="#eff3ff" stroke="#aab2c0"/><path d="M-76 -21 Q-57 -28 -41 -36 M-31 33 Q-54 42 -74 31" stroke="#d8845b" stroke-width="2" fill="none" opacity=".5"/></g>' +
    digits +
    "</g>"
  );
}
export function artwork() {
  return `<defs>
 ${gradient("red", "881226 d7273c f54e55 c3182e e83743 ad0e26 760e22")}
 ${gradient("steel", "777982 e8edf2 ffffff 999eaa 575864 c5cad2")}
 ${gradient("ivory", "c6c7ce ffffff fffefa f7f4ee d7d5d1")}
 ${gradient("black", "13131b 363742 171720 393943 11111b", true)}
 ${gradient("fold", "141624 6b303e 9f3740 502632 191922 414350 232430 11121a")}
 ${gradient("skin", "ffd6ae ffc499 f7b182 e3976b", true)}
 ${gradient("sleeve", "425783 26395c 192844", true)}
 <pattern id="mesh" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#391521"/><circle cx="4" cy="4" r="2.5" fill="#110e1a" stroke="#7e404a"/></pattern>
 </defs><g id="world">
 <g id="folds">${times(16, (i) => rect(i * 16, 57, 16.3, 464, 2, "url(#fold)") + rect(i * 16 + 9, 54, 6, 470, 2, ink) + times(2, (j) => rect(i * 16 + 8, 53 + 437 * j, 8, 34, 3, steel)))}
 ${times(2, (i) => rect(0, 85 + 400 * i, 256, 6, 1, "#0005"))}</g>
 <g id="base">${housing(132, 218)}${rect(331, 44, 18, 490, 5, steel)}${rect(178, 53, 151, 470, 13, "#771125")}${rect(181, 55, 145, 464, 12, "url(#black)")}
 ${buttons.map((b) => '<g transform="translate(' + b.x + " " + b.y + ')">' + circle(0, 1, 8.6, "#10101a") + circle(0, 0, 7.7, steel) + '<g id="' + b.id + '">' + circle(0, 0, 6.6, "#fff9eb") + ([0, 4, -4].includes(b.col) && b.row === 1 ? circle(0, 0, 3, "#807572") : "") + "</g></g>").join("")}
 ${handMarkup("L")}<g id="strap">${rect(139, 69, 40, 439, 17, "#131622")}${rect(144, 70, 29, 435, 12, "url(#black)", 'stroke="#706471" stroke-dasharray="5 4" stroke-width="2"')}${times(2, (i) => rect(137, 65 + i * 418, 44, 28, 6, steel) + circle(159, 78 + i * 418, 6, ink))}</g></g>
 <g id="treble">${housing(586, 279)}${rect(581, 44, 18, 490, 4, steel)}${rect(607, 51, 84, 477, 32, "#9c1426")}${rect(613, 58, 72, 462, 29, "url(#mesh)")}
 ${times(2, (i) => '<g transform="translate(0 ' + i * 575 + ") scale(1 " + (i ? -1 : 1) + ')">' + times(6, (j) => '<path d="M614 ' + (95 + j * 24) + ' l35 -16 35 16" fill="none" stroke="url(#steel)" stroke-width="7" stroke-linejoin="round"/>') + "</g>")}
 ${rect(613, 236, 72, 103, 17, red)}${times(3, (i) => rect(622, 246 + i * 29, 54, 24, 6, i === 1 ? ink : "url(#ivory)") + circle(649, 258 + i * 29, 7, "none", 'stroke="' + (i === 1 ? "white" : ink) + '"') + circle(649, 258 + i * 29, 2.6, i === 1 ? "white" : ink))}
 ${rect(702, 42, 145, 497, 9, ink)}
 ${keys
   .slice()
   .sort((a, b) => Number(a.dark) - Number(b.dark))
   .map(
     (k) =>
       '<g transform="translate(' +
       k.hinge +
       " " +
       k.y +
       ')">' +
       rect(0, -k.height / 2, k.width + 2, k.height, 2, ink) +
       '<g id="' +
       k.id +
       '">' +
       rect(
         0,
         -k.height / 2,
         k.width,
         k.height,
         2,
         k.dark ? "url(#black)" : "url(#ivory)",
       ) +
       (k.dark ? rect(1, -5, 56, 1, 0, "#71727a") : "") +
       (k.midi % 12 === 0
         ? '<text class="key-label" transform="translate(74 0)" x="0" y="4" font-size="11" fill="#5c6478" text-anchor="middle">' +
           pitch(k.midi) +
           "</text>"
         : "") +
       "</g></g>",
   )
   .join("")}
 ${handMarkup("R")}</g>
 ${["L", "R"].map((s) => '<g id="' + s + 'badge"><circle r="18" fill="' + (s === "L" ? "#008579" : "#2859de") + '" stroke="white" stroke-width="3"/><text fill="white" font-size="23" font-weight="bold" y="8" text-anchor="middle"></text></g>').join("")}</g>`;
}

let cacheDoc: Document | null = null;
const nodeCache = new Map<string, HTMLElement>();
const fingerCache = new Map<string, { paths: Element[]; nail: Element }>();
const keyLabelMap = new Map<Element, Element>();
let keyLabels: Element[] = [];
let detailObserver: MutationObserver | null = null;

function ensureCache() {
  if (cacheDoc !== document) {
    cacheDoc = document;
    nodeCache.clear();
    fingerCache.clear();
    keyLabelMap.clear();
    keyLabels = [];
  }
}

const maybe = (id: string): HTMLElement | null => {
  ensureCache();
  let el = nodeCache.get(id);
  if (el) return el;
  el = document.getElementById(id) ?? undefined;
  if (el) nodeCache.set(id, el);
  return el ?? null;
};

const get = (id: string): HTMLElement => {
  const el = maybe(id);
  if (!el) throw Error("Missing SVG element: " + id);
  return el;
};

function getKeyLabels(): Element[] {
  ensureCache();
  if (!keyLabels.length) {
    const treble = maybe("treble") ?? maybe("world");
    if (treble) {
      keyLabels = Array.from(treble.querySelectorAll(".key-label"));
      for (const lbl of keyLabels) {
        if (lbl.parentElement) keyLabelMap.set(lbl.parentElement, lbl);
      }
    }
  }
  return keyLabels;
}

function getFingerNodes(id: string) {
  ensureCache();
  let entry = fingerCache.get(id);
  if (!entry) {
    const digit = get(id);
    entry = {
      paths: Array.from(digit.querySelectorAll("path[stroke-linecap]")),
      nail: digit.querySelector(".nail")!,
    };
    fingerCache.set(id, entry);
  }
  return entry;
}

const setAttr = (el: Element, name: string, value: string) => {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};

const removeAttr = (el: Element, name: string) => {
  if (el.hasAttribute(name)) el.removeAttribute(name);
};

// Project only the relevant half of each pose into the two detail windows.
// Keep independent drawing nodes so a changing fingertip cannot invalidate the entire instrument.
export function initDetails() {
  detailObserver?.disconnect();
  detailObserver = null;
  cacheDoc = document;
  nodeCache.clear();
  fingerCache.clear();
  keyLabelMap.clear();
  keyLabels = [];

  const world = get("world");
  const mirrors = new WeakMap<Node, Element[]>();
  const addMirror = (source: Node, copy: Element) => {
    const list = mirrors.get(source);
    if (list) list.push(copy);
    else mirrors.set(source, [copy]);
  };
  const link = (source: Element, copy: Element) => {
    addMirror(source, copy);
    copy.removeAttribute("id");
    for (let i = 0; i < source.children.length; i++)
      link(source.children[i], copy.children[i]);
  };

  for (const left of [true, false]) {
    const side = left ? "left" : "right";
    const crop = get(side + "Crop");
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    crop.replaceChildren(group);
    addMirror(world, group);
    const sources = left
      ? [get("base"), get("Lbadge")]
      : [get("treble"), get("Rbadge")];
    for (const source of sources) {
      const copy = source.cloneNode(true) as Element;
      link(source, copy);
      group.append(copy);
    }
  }

  detailObserver = new MutationObserver((records) => {
    for (const r of records) {
      const targets = mirrors.get(r.target);
      if (!targets) continue;
      const name = r.attributeName;
      if (name) {
        if (name === "data-tip") continue;
        const value = (r.target as Element).getAttribute(name);
        for (const target of targets) {
          if (value === null) removeAttr(target, name);
          else setAttr(target, name, value);
        }
      } else if (r.target.nodeName.toLowerCase() === "text") {
        const text = r.target.textContent;
        for (const target of targets) target.textContent = text;
      }
    }
  });
  detailObserver.observe(world, {
    attributes: true,
    subtree: true,
    childList: true,
  });
}
let cachedPose = "";
const transform = (id: string, t: string) => setAttr(get(id), "transform", t);
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const blend = (a: number, b: number, u: number) => a + (b - a) * u;
type Pose = { x: number; y: number; points: number[][] };
const offsets = [-48, -24, 0, 24, 46],
  reach = [56, 83, 91, 84, 68];
export function pose(n: Note, left: boolean): Pose {
  const goal = left ? (n.bass ?? buttons[55]) : n.key;
  const index = (left ? n.left || 4 : n.finger) - 1,
    sign = left ? 1 : -1;
  const x = goal.x - sign * reach[index],
    y = goal.y - offsets[index];
  return { x, y, points: reach.map((r, i) => [x + sign * r, y + offsets[i]]) };
}
let previous: Pose[] = [],
  current: Pose[] = [],
  lastKey = "",
  lastBass = "",
  poseGen = 0;
export function startPose() {
  previous = current;
  poseGen++;
}
export function resetScene() {
  detailObserver?.disconnect();
  detailObserver = null;
  cacheDoc = null;
  nodeCache.clear();
  fingerCache.clear();
  keyLabelMap.clear();
  keyLabels = [];
  cachedPose = "";
  previous = [];
  current = [];
  lastKey = "";
  lastBass = "";
  poseGen = 0;
}
export function draw(
  n: Note,
  time: number,
  spread: number,
  zoom: string,
  front: boolean,
  reduce: boolean,
  cross: boolean,
  sceneHidden = false,
) {
  const t = reduce ? (time < 350 ? 0 : time < 800 ? 500 : 980) : time;
  const moving = ease((t - 75) / 200),
    press = ease((t - 300) / 50) * (1 - ease((t - 800) / 110));
  const touch = ease((t - 180) / 120) * (1 - ease((t - 810) / 170));
  const dx = 32 - spread * 79;
  transform("base", "translate(" + dx + " 0)");
  if (!sceneHidden) {
    transform(
      "folds",
      "translate(" + (348 + dx) + " 0) scale(" + (240 - dx) / 256 + " 1)",
    );
  }
  const tuck =
    !reduce &&
    ((n.lesson === "S-C" && n.index === 2) ||
      (n.lesson === "S-G" && n.index === 2) ||
      (n.lesson === "S-F" && n.index === 3));
  const crossing = !reduce && cross;
  const cacheKey = [
    n.lesson,
    n.index,
    n.key.id,
    n.finger,
    n.bass?.id ?? "",
    n.left,
    n.rest,
    front,
    zoom,
    reduce,
    crossing,
    sceneHidden,
    poseGen,
    !tuck && t >= 350 && t < 800 ? "hold" : t,
  ].join(":");
  const same = cachedPose === cacheKey;
  cachedPose = cacheKey;
  if (!same) {
    transform("world", front ? "translate(1000 0) scale(-1 1)" : "");
    const labelTransform = front
      ? "translate(74 0) scale(-1 1)"
      : "translate(74 0)";
    for (const lbl of getKeyLabels()) setAttr(lbl, "transform", labelTransform);
    if (!sceneHidden) {
      const sceneEl = get("scene");
      const overflow = zoom === "all" ? "visible" : "hidden";
      if (sceneEl.style.overflow !== overflow) sceneEl.style.overflow = overflow;
    }
    const strapEl = get("strap");
    const strapOpacity = zoom === "left" ? ".12" : "1";
    if (strapEl.style.opacity !== strapOpacity)
      strapEl.style.opacity = strapOpacity;
    function highlight(id: string, last: string, color: string, depth: string) {
      getKeyLabels();
      if (last && last !== id) {
        const old = get(last);
        removeAttr(old, "transform");
        removeAttr(old.firstElementChild!, "style");
        const oldLabel = keyLabelMap.get(old);
        if (oldLabel) setAttr(oldLabel, "fill", "#5c6478");
      }
      if (!id) return;
      const el = get(id);
      setAttr(el, "transform", depth);
      setAttr(
        el.firstElementChild!,
        "style",
        "stroke:" +
          color +
          ";stroke-width:2.8;" +
          (press > 0 ? "fill:" + color : ""),
      );
      const label = keyLabelMap.get(el);
      if (label) setAttr(label, "fill", press > 0 ? "#ffffff" : "#5c6478");
    }
    highlight(
      n.rest ? "" : n.key.id,
      lastKey,
      "#3b78ff",
      "scale(" + (1 - (press * n.key.depth) / n.key.width) + " 1)",
    );
    highlight(
      n.bass?.id ?? "",
      lastBass,
      "#15c5aa",
      "translate(" + 2 * press + " 0)",
    );
    lastKey = n.rest ? "" : n.key.id;
    lastBass = n.bass?.id ?? "";
    current = [true, false].map((left, j) => {
      const s = left ? "L" : "R",
        sign = left ? 1 : -1,
        index = (left ? n.left : n.rest ? 0 : n.finger) - 1;
      const next = pose(n, left),
        old = previous[j] ?? next;
      const x = blend(old.x, next.x, moving),
        y = blend(old.y, next.y, moving);
      transform(
        s + "palm",
        "translate(" + x + " " + y + ") scale(" + sign + " 1)",
      );
      const badge = get(s + "badge");
      const badgeDisplay = index < 0 ? "none" : "";
      if (badge.style.display !== badgeDisplay)
        badge.style.display = badgeDisplay;
      const points = next.points.map(([tx, ty], i) => {
        const active = i === index;
        const depth = left
          ? 2
          : (-n.key.depth * (n.key.x - n.key.hinge)) / n.key.width;
        const lift = active ? 1 - touch : 1;
        let px =
          blend(old.points[i][0], tx, moving) -
          sign * lift * (active ? 12 : 19) +
          (active ? depth * press : 0);
        let py = blend(old.points[i][1], ty, moving);
        if (!left && tuck && i === 0 && t >= 520) {
          const u = ease((t - 520) / 270);
          px = blend(px, x - 25, u);
          py = blend(py, y + 6, u);
        }
        if (!left && crossing && t < 300) {
          const u = ease(t / 300);
          if (i === 0) {
            px = blend(old.x - 25, tx, u);
            py = blend(old.y + 6, ty, u);
          }
          if (i === 2 || i === 3) {
            px = blend(old.points[i][0], px, ease((t - 195) / 105));
            py = blend(old.points[i][1], py, ease((t - 195) / 105));
          }
        }
        const bx = x + (i === 0 ? -24 : 7) * sign,
          by = y + offsets[i] * 0.76;
        const mx = blend(bx, px, 0.54),
          my = blend(by, py, 0.55) - 6 - lift * 5;
        const radius = i === 0 ? 10.7 : i === 4 ? 7.2 : 8.7;
        const path =
          "M" +
          bx +
          " " +
          by +
          " Q" +
          mx +
          " " +
          (my - 6) +
          " " +
          (px - sign * 14) +
          " " +
          (py - 3) +
          " L" +
          (px - sign * radius) +
          " " +
          py;
        const digitId = s + i;
        const digit = get(digitId);
        const { paths, nail } = getFingerNodes(digitId);
        for (const p of paths) setAttr(p, "d", path);
        setAttr(
          nail,
          "transform",
          "translate(" +
            (px - sign * 12) +
            " " +
            py +
            ") scale(" +
            sign +
            " 1)",
        );
        if (active) {
          transform(
            s + "badge",
            "translate(" +
              (px + (left ? dx : 0) - sign * 36) +
              " " +
              py +
              ") scale(" +
              (front ? -1 : 1) +
              " 1)",
          );
          if (badge.lastElementChild!.textContent !== String(index + 1))
            badge.lastElementChild!.textContent = String(index + 1);
          digit.dataset.tip = px + "," + py;
        }
        return [
          blend(old.points[i][0], tx, moving),
          blend(old.points[i][1], ty, moving),
        ];
      });
      return { x, y, points };
    });
  } else {
    const tip = (n.left ? maybe("L" + (n.left - 1)) : null)?.dataset.tip
      ?.split(",")
      .map(Number);
    if (tip)
      transform(
        "Lbadge",
        "translate(" +
          (tip[0] + dx - 36) +
          " " +
          tip[1] +
          ") scale(" +
          (front ? -1 : 1) +
          " 1)",
      );
  }
  for (const side of ["left", "right"]) {
    const left = side === "left",
      point = left ? (n.bass ?? buttons[55]) : n.key;
    const cx = point.x + (left ? dx : 0);
    const view = (w: number, h: number) =>
      [(front ? 1000 - cx : cx) - w / 2, point.y - h / 2, w, h].join(" ");
    if (!same || left) setAttr(get(side + "Crop"), "viewBox", view(180, 112));
    if (!sceneHidden) {
      if (zoom === side) setAttr(get("scene"), "viewBox", view(430, 266));
      if (!left && zoom === "tip")
        setAttr(get("scene"), "viewBox", view(215, 133));
    }
  }
  if (!sceneHidden && !same && zoom === "all")
    setAttr(get("scene"), "viewBox", "0 0 1000 580");
}
