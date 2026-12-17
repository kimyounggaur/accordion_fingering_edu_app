import { frequency, Note } from "./music";

const MASTER_GAIN = 0.34;
const ATTACK_SEC = 0.023;
const RELEASE_TAU = 0.009;

let context: AudioContext | undefined, master: GainNode, reed: PeriodicWave;
let parts: GainNode[] = [];
let voices: { osc: OscillatorNode; gain: GainNode }[] = [];
let rightVol = 0.75,
  leftVol = 0.55;
export let muted = false;

export const clock = () =>
  context?.state === "running" ? context.currentTime * 1000 : performance.now();
export const ready = () => context?.state === "running";

function holdAndCancel(param: AudioParam, now: number) {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
  }
}

export function enable(notify: () => void) {
  if (muted) return;
  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(context.destination);
      parts = [rightVol, leftVol].map((vol) => {
        const part = context!.createGain();
        part.gain.value = vol;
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
  if (Number.isFinite(right)) rightVol = Math.min(100, Math.max(0, right)) / 100;
  if (Number.isFinite(left)) leftVol = Math.min(100, Math.max(0, left)) / 100;
  if (!context) return;
  const now = context.currentTime;
  parts[0]?.gain.setTargetAtTime(rightVol, now, 0.01);
  parts[1]?.gain.setTargetAtTime(leftVol, now, 0.01);
}

export function mute(value: boolean) {
  muted = value;
  if (value) stop();
}

export function reverse() {
  if (!context) return;
  const now = context.currentTime;
  holdAndCancel(master.gain, now);
  master.gain.linearRampToValueAtTime(0.055, now + 0.035);
  master.gain.linearRampToValueAtTime(MASTER_GAIN, now + 0.1);
}

export function stop() {
  if (!context) return;
  const now = context.currentTime;
  for (const { osc, gain } of voices) {
    holdAndCancel(gain.gain, now);
    gain.gain.setTargetAtTime(0, now, RELEASE_TAU);
    try {
      osc.stop(now + 0.045);
    } catch {}
  }
  voices = [];
}

export function start(note: Note, delay: number, length: number) {
  stop();
  if (!context || !ready() || muted || length <= 0) return;
  const ctx = context,
    when = ctx.currentTime + Math.max(0, delay) / 1000,
    durationSec = Number.isFinite(length) ? length / 1000 : Infinity,
    attack = Math.min(ATTACK_SEC, durationSec);
  function pipe(midi: number, channel: number, cents: number, level: number) {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.setPeriodicWave(reed);
    osc.frequency.value = frequency(midi);
    osc.detune.value = cents;
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + attack);
    osc.start(when);
    if (Number.isFinite(durationSec)) {
      gain.gain.setTargetAtTime(0, when + durationSec, RELEASE_TAU);
      osc.stop(when + durationSec + 0.06);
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
  note.notes.forEach((m) => pipe(m, 1, 0, note.chord ? 0.32 : 0.85));
}
