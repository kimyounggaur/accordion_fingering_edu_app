import { frequency, Note } from "./music";
let context: AudioContext | undefined, master: GainNode, reed: PeriodicWave;
let parts: GainNode[] = [];
let voices: { osc: OscillatorNode; gain: GainNode }[] = [];
export let muted = false;
export const clock = () =>
  context?.state === "running" ? context.currentTime * 1000 : performance.now();
export const ready = () => context?.state === "running";
export function enable(notify: () => void) {
  if (muted) return;
  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.34;
      master.connect(context.destination);
      parts = [0, 1, 2].map(() => {
        const part = context!.createGain();
        part.connect(master);
        return part;
      });
      const harmonics = [
        0, 1, 0.54, 0.38, 0.21, 0.16, 0.09, 0.09, 0.035, 0.02, 0.02, 0.012,
      ];
      reed = context.createPeriodicWave(
        new Float32Array(harmonics.length),
        new Float32Array(harmonics),
      );
      context.onstatechange = notify;
    }
    if (!ready()) context.resume().then(notify).catch(notify);
  } catch {
    notify();
  }
}
export function volume(right: number, left: number) {
  if (!context) return;
  parts.forEach((g, i) =>
    g.gain.setTargetAtTime(
      (i ? left : right) / 100,
      context!.currentTime,
      0.01,
    ),
  );
}
export function mute(value: boolean) {
  muted = value;
  if (value) stop();
}
export function reverse() {
  if (!context) return;
  const now = context.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(0.34, now);
  master.gain.linearRampToValueAtTime(0.055, now + 0.035);
  master.gain.linearRampToValueAtTime(0.34, now + 0.1);
}
export function stop() {
  if (!context) return;
  const now = context.currentTime;
  for (const { osc, gain } of voices) {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.009);
    osc.stop(now + 0.045);
  }
  voices = [];
}
export function start(note: Note, delay: number, length: number) {
  stop();
  if (!context || !ready() || muted) return;
  const ctx = context,
    when = ctx.currentTime + Math.max(0, delay) / 1000;
  function pipe(midi: number, channel: number, cents: number, level: number) {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.setPeriodicWave(reed);
    osc.frequency.value = frequency(midi);
    osc.detune.value = cents;
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + 0.023);
    osc.start(when);
    if (Number.isFinite(length)) {
      gain.gain.setTargetAtTime(0, when + length / 1000, 0.009);
      osc.stop(when + length / 1000 + 0.06);
    }
    osc.connect(gain);
    gain.connect(parts[channel]);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      voices = voices.filter((v) => v.osc !== osc);
    };
    voices.push({ osc, gain });
  }
  if (!note.rest) {
    pipe(note.midi, 0, 0, 0.74);
    pipe(note.midi, 0, 7, 0.28);
  }
  note.notes.forEach((m) =>
    pipe(m, note.chord ? 2 : 1, 0, note.chord ? 0.32 : 0.85),
  );
}
