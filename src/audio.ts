import { Note } from "./music";
import { AccordionVoice, type ReedData } from "./accordion-voice.js";
import reeds from "./reeds.json";

// The sound itself is made in accordion-voice.js from the reed tables in reeds.json.
// This file keeps the app's small audio interface: one step sounds at a time.

let context: AudioContext | undefined, voice: AccordionVoice | undefined;
let rightVol = 0.75,
  leftVol = 0.55;
export let muted = false;

export const clock = () =>
  context?.state === "running" ? context.currentTime * 1000 : performance.now();
export const ready = () => context?.state === "running";

export function enable(notify: () => void) {
  if (muted) return;
  try {
    if (!context) {
      context = new AudioContext();
      voice = new AccordionVoice(context, reeds as ReedData, {
        volume: [rightVol, leftVol],
      });
      context.onstatechange = notify;
    }
    if (!ready()) context.resume().then(notify).catch(notify);
  } catch {
    notify();
  }
}

export function volume(right: number, left: number) {
  if (Number.isFinite(right)) rightVol = Math.min(100, Math.max(0, right)) / 100;
  if (Number.isFinite(left)) leftVol = Math.min(100, Math.max(0, left)) / 100;
  voice?.setVolume(rightVol, leftVol);
}

export function mute(value: boolean) {
  muted = value;
  if (value) stop();
}

export function reverse() {
  voice?.reverse();
}

export function stop() {
  voice?.stopAll();
}

export function start(note: Note, delay: number, length: number) {
  stop();
  if (!context || !voice || !ready() || muted || length <= 0) return;
  const when = context.currentTime + Math.max(0, delay) / 1000;
  // 16' is the lower reed alone; 8' uses the engine's default register.
  if (!note.rest)
    voice.trebleOn("right", note.midi, note.register === 16 ? 16 : 8, when);
  const [root] = note.notes;
  if (root !== undefined) {
    if (note.chord)
      voice.chordOn(
        "left",
        root % 12,
        note.notes.map((m) => (((m - root) % 12) + 12) % 12),
        when,
      );
    else note.notes.forEach((m, i) => voice!.bassOn("left" + i, m % 12, when));
  }
  if (Number.isFinite(length)) voice.stopAll(when + length / 1000);
}
