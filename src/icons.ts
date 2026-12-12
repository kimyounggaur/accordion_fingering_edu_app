const paths: Record<string, string> = {
  gear: "M12 2l2 2 3-.3 1.4 2.9 2.6 1.5-.5 3 1.1 2.5-2.4 2-.6 3-3.4.4L12 22l-2.5-2.6-3.5-.5-.7-3L2 14l1.2-3L3 8l2.7-1.5L7 3.7 10 4z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2.2Q12 12 12 14 M12 17v.2",
  sound: "M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  hands: "M3 5h18v14H3zM8 6v12m4-12v12m4-12v12M6 6v6m8-6v6m4-6v6",
  play: "M6 4l13 8-13 8z",
  pause: "M8 5v14M16 5v14",
  prev: "M5 5v14M19 5L9 12l10 7z",
  next: "M19 5v14M5 5l10 7-10 7z",
  eye: "M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  expand: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  repeat: "M3 4v6h6 M3 10a9 9 0 1 1 1 7",
  x: "M6 6l12 12M6 18L18 6",
  hand: "M7 13V5a1.7 1.7 0 0 1 3.4 0v6-8a1.7 1.7 0 0 1 3.4 0v8-6a1.7 1.7 0 0 1 3.4 0v7-4a1.7 1.7 0 0 1 3.4 0v7q0 7-7 7H11q-3 0-5-3l-4-6q0-4 3-2l2 2",
  flow: "M2 12h20M6 8l-4 4 4 4m12-8 4 4-4 4M9 5v14m6-14v14",
};
export const icon = (name: string) =>
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="' +
  (["play", "next", "prev"].includes(name) ? "currentColor" : "none") +
  '" stroke="currentColor" stroke-width="' +
  (name === "pause" ? 4 : 1.8) +
  '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[name] +
  '"/></svg>';
export function icons() {
  document
    .querySelectorAll<HTMLElement>("[data-icon]")
    .forEach((el) =>
      el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon!)),
    );
}
