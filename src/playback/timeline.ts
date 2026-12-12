/** All time inside playback state is logical milliseconds. Clip time is seconds. */
export type Timing = {
  contact: number;
  sound: number;
  release: number;
  end: number;
  marks: readonly number[];
};
export const ORIGINAL: Timing = {
  contact: 150,
  sound: 300,
  release: 800,
  end: 1000,
  marks: [0, 150, 300, 800],
};
export const LEGACY: Timing = {
  contact: 300,
  sound: 350,
  release: 800,
  end: 980,
  marks: [100, 300, 350, 800],
};
export function timing(clip: string | null | undefined): Timing {
  return clip ? ORIGINAL : LEGACY;
}
export const clipSeconds = (n: number, time: number) => n + time / 1000;
const lerp = (x: number, a: number, b: number, c: number, d: number) =>
  c + ((x - a) * (d - c)) / (b - a);
/** Convert original clip events to their legacy SVG equivalents. */
export function svgTime(t: number, original: boolean): number {
  if (!original) return Math.min(980, Math.max(0, t));
  if (t <= 0) return 0;
  if (t < 150) return lerp(t, 0, 150, 0, 300);
  if (t < 300) return lerp(t, 150, 300, 300, 350);
  if (t < 800) return lerp(t, 300, 800, 350, 800);
  return Math.min(980, lerp(t, 800, 1000, 800, 980));
}

/** Keep a stable logical position when the AudioContext becomes suspended or resumes. */
export class LogicalClock {
  private lastMs = 0;
  private lastWall = 0;
  private audio = false;
  reset(nowMs: number, wall: number, hasAudio: boolean) {
    this.lastMs = nowMs;
    this.lastWall = wall;
    this.audio = hasAudio;
  }
  advance(nowMs: number, wall: number, hasAudio: boolean): number {
    const wallDelta = Math.max(0, wall - this.lastWall);
    const audioDelta = Math.max(0, nowMs - this.lastMs);
    const canUseAudio =
      hasAudio && this.audio && Math.abs(audioDelta - wallDelta) <= 65;
    const elapsed = canUseAudio ? audioDelta : wallDelta;
    this.reset(nowMs, wall, hasAudio);
    return elapsed;
  }
}
