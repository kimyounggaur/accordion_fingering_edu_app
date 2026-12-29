// Free-reed accordion voice for the Web Audio API. No recordings are used.
// The harmonic tables in reeds.json come from a physical model of one reed (reed motion, air through the
// slot, reed chamber). This file adds what a whole instrument adds: several reed ranks, bellows pressure,
// the body's tone, key and air noise, and a little room sound.

const TAU = Math.PI * 2;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const gainOf = (db) => 10 ** (db / 20);

function bytes(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// Small deterministic random source: the same note always gets the same reed.
function rand(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Tone of the instrument body, in dB at frequency f (Hz) ----
const lowpass = (f, fc, order) => -10 * Math.log10(1 + (f / fc) ** (2 * order));
const highpass = (f, fc, order) => -10 * Math.log10(1 + (fc / f) ** (2 * order));
// Straight lines between points, on a logarithmic frequency axis.
function through(points, f) {
  const last = points.length - 1;
  if (f <= points[0][0]) return points[0][1];
  for (let i = 1; i <= last; i++) {
    const [f1, g1] = points[i], [f0, g0] = points[i - 1];
    if (f <= f1) return g0 + ((g1 - g0) * Math.log2(f / f0)) / Math.log2(f1 / f0);
  }
  return points[last][1];
}
// What the casing and grille do to the reeds. The reed model alone is already close to real
// instruments; this is the small remaining difference to the average of five public sample sets.
const CASING = [[200, -4.5], [400, -1.5], [800, 0], [1600, 0], [3200, 2], [6400, 3.5], [12800, 0]];
const BODY = {
  // Treble 8' rank.
  M: (f) => through(CASING, f),
  // Treble 16' rank, mellower.
  L: (f) => through(CASING, f) + lowpass(f, 2400, 1),
  // Bass side: the reeds sit behind the bass cover.
  bass: (f) => lowpass(f, 1100, 1) + lowpass(f, 5200, 2) + highpass(f, 45, 1) + 2 * clamp(Math.log2(f / 1600), 0, 2),
  chord: (f) => lowpass(f, 2200, 1) + lowpass(f, 5200, 2) + highpass(f, 90, 1) + 2 * clamp(Math.log2(f / 1600), 0, 2),
};
// The model gives the wave at the reed, where all harmonics line up into one sharp pulse per cycle.
// Inside the casing the harmonics arrive a few milliseconds apart. This spreads them the same way:
// the spectrum is unchanged, and the peaks drop by about 3 dB, which leaves room to play louder.
const SPREAD = 1.0; // radians per squared octave from 100 Hz
// Loudness weight used to balance notes against each other (a softened A-weighting).
function weight(f) {
  const f2 = f * f;
  const a = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)) * 1.2589;
  return a ** 0.6;
}

// Fourier series of one reed in one body at the three pressures. Every reed is equally loud at
// medium pressure; the model sets how much softer and louder the other two layers are.
function reedLayers(data, body, midi, sampleRate) {
  const note = data.notes[clamp(midi, data.lo, data.lo + data.notes.length - 1) - data.lo];
  const f0 = hz(midi), K = Math.max(1, Math.min(note.K, Math.floor((0.45 * sampleRate) / f0)));
  const parts = note.l.map((l) => {
    const a = bytes(l.a), p = bytes(l.p), real = new Float32Array(K + 1), imag = new Float32Array(K + 1);
    let power = 0;
    for (let k = 1; k <= K; k++) {
      const f = k * f0, amp = l.r * 10 ** (-a[k - 1] / 40) * gainOf(BODY[body](f)), ph = (p[k - 1] / 256) * TAU + SPREAD * Math.log2(f / 100) ** 2;
      real[k] = amp * Math.cos(ph);
      imag[k] = -amp * Math.sin(ph);
      power += (amp * weight(f)) ** 2 / 2;
    }
    return { real, imag, loud: Math.sqrt(power) };
  });
  const norm = 1 / parts[1].loud;
  for (const { real, imag } of parts) for (let k = 1; k <= K; k++) { real[k] *= norm; imag[k] *= norm; }
  return { note, f0, K, parts };
}

// In-place inverse Fourier transform without the 1/N factor. The length is a power of two.
function inverseFourier(re, im) {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, wr = Math.cos(TAU / size), wi = Math.sin(TAU / size);
    for (let start = 0; start < N; start += size) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k, b = a + half, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Harmonic levels of one reed for charts: per pressure layer, an array of { f, level } with level as amplitude. */
export function harmonicLevels(data, body, midi, sampleRate = 48000) {
  const { f0, K, parts } = reedLayers(data, body, midi, sampleRate);
  return parts.map(({ real, imag }) => Array.from({ length: K }, (_, i) => ({ f: (i + 1) * f0, level: Math.hypot(real[i + 1], imag[i + 1]) })));
}

// ---- Reed ranks ----
// Beats per second between a tremolo reed and the straight reed. Faster for higher notes, as tuners do.
const BEATS = { light: (m) => 1.8 * 1.45 ** ((m - 69) / 12), wide: (m) => 5.0 * 1.35 ** ((m - 69) / 12) };
export const REGISTERS = {
  single: [{ body: "M", level: 1 }],
  swing: [{ body: "M", level: 1 }, { body: "M", tune: "light", level: 0.8 }],
  musette: [{ body: "M", tune: "wide", sign: -0.82, level: 0.75 }, { body: "M", level: 1 }, { body: "M", tune: "wide", level: 0.75 }],
  bandoneon: [{ body: "L", octave: -1, level: 0.95 }, { body: "M", level: 1 }],
  master: [{ body: "L", octave: -1, level: 0.9 }, { body: "M", level: 1 }, { body: "M", tune: "light", level: 0.75 }],
  bassoon: [{ body: "L", level: 1 }],
};
const CHORDS = { maj: [0, 4, 7], min: [0, 3, 7], sev: [0, 4, 10], dim: [0, 3, 9] };

// Bellows pressure u: 0 = soft (200 Pa), 0.5 = medium (500 Pa), 1 = loud (1250 Pa). Below 0 the reed dies away.
const LAYER_WEIGHT = [
  (u) => (u <= -0.4 ? 0 : u < 0 ? ((u + 0.4) / 0.4) ** 1.5 : u < 0.5 ? 1 - u / 0.5 : 0),
  (u) => (u <= 0 || u >= 1 ? 0 : u < 0.5 ? u / 0.5 : 1 - (u - 0.5) / 0.5),
  (u) => (u <= 0.5 ? 0 : u < 1 ? (u - 0.5) / 0.5 : 1 + (u - 1) * 0.9),
];

const DEFAULTS = {
  speak: 1, // how long the reeds take to speak (1 = typical, larger = slower)
  scoop: 0.25, // share of the modelled pitch rise during the onset that is kept
  // "buffer": each reed is one looped cycle in an AudioBuffer (about 100 kB a reed).
  // "wave": OscillatorNode with a PeriodicWave (the same sound, but about 2 MB a reed in Chrome).
  source: "buffer",
  rawWaves: true, // "wave" only: false when the browser cannot keep PeriodicWave amplitudes as given
  room: 0.12,
  noise: true,
  wobble: 1,
  register: "swing",
  volume: [0.75, 0.55], // right hand, left hand
};

export class AccordionVoice {
  /** @param {BaseAudioContext} ctx @param {object} data reeds.json @param {Partial<typeof DEFAULTS>} [options] */
  constructor(ctx, data, options = {}) {
    this.ctx = ctx;
    this.data = data;
    this.opt = { ...DEFAULTS, ...options };
    this.tables = new Map();
    this.voices = new Map();
    this.ringing = new Set(); // every reed that has not ended yet, held or already let go
    this.clicks = new Set(); // key and button noises that have not ended yet
    this.pressure = 0.5;
    this.flip = 0; // bellows direction: push and pull use different reeds
    this.#build();
  }

  /** Resolves to false on browsers that normalise every PeriodicWave. */
  static async probeRawWaves() {
    try {
      const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
      const c = new Offline(1, 2048, 44100), o = c.createOscillator();
      o.setPeriodicWave(c.createPeriodicWave(new Float32Array([0, 0]), new Float32Array([0, 0.25]), { disableNormalization: true }));
      o.frequency.value = 441;
      o.connect(c.destination);
      o.start();
      const peak = (await c.startRendering()).getChannelData(0).reduce((p, v) => Math.max(p, Math.abs(v)), 0);
      return peak < 0.5;
    } catch {
      return true;
    }
  }

  #build() {
    const ctx = this.ctx, o = this.opt;
    this.out = ctx.createGain();
    this.out.gain.value = 0.62;
    // Many reeds at full pressure can add up past full scale. A limiter holds them back,
    // and a soft ceiling makes sure nothing ever clips hard.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 4; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.12;
    const ceiling = ctx.createWaveShaper(), soft = new Float32Array(1025);
    for (let i = 0; i < soft.length; i++) {
      const x = ((i / 1024) * 2 - 1) * 1.5, a = Math.abs(x);
      soft[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19));
    }
    ceiling.curve = soft;
    const pre = ctx.createGain();
    pre.gain.value = 1 / 1.5;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "highshelf"; this.tone.frequency.value = 2200; this.tone.gain.value = 0;
    this.tone.connect(this.out).connect(limiter).connect(pre).connect(ceiling);
    this.end = ceiling; // joined to the speakers only while something sounds, see #wake

    this.dry = ctx.createGain();
    this.dry.connect(this.tone);
    this.wet = ctx.createGain();
    this.wet.gain.value = o.room;
    const room = ctx.createConvolver();
    room.buffer = this.#roomImpulse();
    this.dry.connect(room).connect(this.wet).connect(this.tone);

    // One section per hand. Treble sits to the player's right, bass to the left.
    this.sections = [0.18, -0.22].map((pan, i) => {
      const sum = ctx.createGain();
      sum.gain.value = o.volume[i];
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        sum.connect(p).connect(this.dry);
      } else sum.connect(this.dry);
      return { sum, active: 0 };
    });

    // Bellows pressure as a signal: x = u - 0.5, so [-1, 1] covers u from -0.5 to 1.5.
    this.press = ctx.createGain();
    if (ctx.createConstantSource) {
      this.pressSource = ctx.createConstantSource();
      this.pressSource.offset.value = this.pressure - 0.5;
      this.pressSource.connect(this.press);
      this.pressSource.start();
      // A player's arm is never perfectly steady.
      this.wobble = ctx.createGain();
      this.wobble.gain.value = o.wobble;
      for (const [f, depth] of [[0.37, 0.012], [0.91, 0.009], [1.63, 0.006]]) {
        const lfo = ctx.createOscillator(), g = ctx.createGain();
        lfo.frequency.value = f; g.gain.value = depth;
        lfo.connect(g).connect(this.wobble);
        lfo.start();
      }
      this.wobble.connect(this.press);
    }
    const curve = (fn) => {
      const c = new Float32Array(2049);
      for (let i = 0; i < c.length; i++) c[i] = fn((i / 2048) * 2 - 0.5);
      return c;
    };
    this.layerSignal = LAYER_WEIGHT.map((fn) => {
      const s = ctx.createWaveShaper();
      s.curve = curve(fn);
      this.press.connect(s);
      return s;
    });

    // Shared noise for key clicks and the air that leaks past the reeds.
    const n = ctx.createBuffer(1, Math.round(ctx.sampleRate * 1.5), ctx.sampleRate), d = n.getChannelData(0), r = rand(7);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    this.noise = n;
    if (ctx.createConstantSource) {
      const air = ctx.createBufferSource(), band = ctx.createBiquadFilter(), level = ctx.createGain(), follow = ctx.createWaveShaper();
      air.buffer = n; air.loop = true;
      band.type = "bandpass"; band.frequency.value = 4800; band.Q.value = 0.6;
      level.gain.value = 0;
      follow.curve = curve((u) => 0.0035 * clamp(u + 0.4, 0, 2) ** 1.3);
      this.airGate = ctx.createGain();
      this.airGate.gain.value = 0;
      this.press.connect(follow).connect(this.airGate).connect(level.gain);
      air.connect(band).connect(level).connect(this.dry);
      air.start();
    }
  }

  // The whole graph hangs on one connection to the speakers. Browsers keep computing whatever is
  // connected, even silence, so the connection is made for the first reed and cut after the last.
  #wake() {
    clearTimeout(this.sleep);
    if (this.joined) return;
    this.end.connect(this.ctx.destination);
    this.joined = true;
  }
  #rest() {
    clearTimeout(this.sleep);
    this.sleep = setTimeout(() => {
      if (this.ringing.size) return;
      this.end.disconnect();
      this.joined = false;
    }, 1500); // the room has died away by then
  }

  // A small room: a few early reflections and a short tail.
  #roomImpulse() {
    const ctx = this.ctx, sr = ctx.sampleRate, len = Math.round(sr * 0.9), buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch), r = rand(11 + ch * 31);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr, colour = 0.25 + 0.65 * Math.min(1, t / 0.25);
        lp += (1 - colour) * ((r() * 2 - 1) - lp);
        d[i] = lp * Math.exp(-t / 0.16) * (t < 0.012 ? t / 0.012 : 1) * 0.6;
      }
      for (const [ms, g] of [[7, 0.5], [13, -0.4], [19, 0.33], [29, 0.27], [41, -0.2], [53, 0.15]]) d[Math.round(sr * (ms + ch * 2.3) / 1000)] += g;
    }
    return buf;
  }

  // Firefox rounds the playback speed of a buffer; a high nominal sample rate keeps the rounding small.
  #cycleBuffer(length) {
    if (!this.cycleRate) {
      this.cycleRate = 192000;
      try { return this.ctx.createBuffer(1, length, this.cycleRate); } catch { this.cycleRate = this.ctx.sampleRate; }
    }
    return this.ctx.createBuffer(1, length, this.cycleRate);
  }

  // Harmonic tables of one reed in one body, at the three pressures.
  #table(body, midi) {
    const key = body + midi;
    let t = this.tables.get(key);
    if (t) return t;
    const ctx = this.ctx, { note, f0, K, parts } = reedLayers(this.data, body, midi, ctx.sampleRate);
    let layers;
    if (this.opt.source === "buffer") {
      // One period, finely sampled, so that reading it at any speed stays clean.
      const N = K <= 16 ? 4096 : K <= 64 ? 8192 : 16384;
      layers = parts.map(({ real, imag }) => {
        const buffer = this.#cycleBuffer(N), re = new Float64Array(N), im = new Float64Array(N);
        for (let k = 1; k <= K; k++) {
          // a cos + b sin as a pair of complex bins
          re[k] = re[N - k] = real[k] / 2;
          im[k] = -imag[k] / 2;
          im[N - k] = imag[k] / 2;
        }
        inverseFourier(re, im);
        buffer.getChannelData(0).set(re);
        return { buffer, rate: (f0 * N) / buffer.sampleRate };
      });
    } else {
      layers = parts.map(({ real, imag }) => {
        let peak = 1;
        if (!this.opt.rawWaves) {
          // The browser will scale the wave to a peak of 1, so find the peak and give the level back later.
          peak = 0;
          for (let i = 0; i < 4096; i++) {
            let v = 0;
            for (let k = 1; k <= K; k++) v += real[k] * Math.cos((TAU * k * i) / 4096) + imag[k] * Math.sin((TAU * k * i) / 4096);
            peak = Math.max(peak, Math.abs(v));
          }
        }
        return { wave: ctx.createPeriodicWave(real, imag, { disableNormalization: this.opt.rawWaves }), peak };
      });
    }
    t = { layers, note, f0, bend: note.l[2].c - note.l[0].c };
    this.tables.set(key, t);
    return t;
  }

  // Onset of one reed at pressure u: gain curve, its length, and where the gain reaches half.
  // The model gives the shape and how much slower a reed speaks at low pressure. The time itself is
  // set to that of real instruments: at medium pressure 90% is reached in 45 ms at C4, 26 ms at C6.
  #onset(note, u, f0) {
    const { qs } = this.data, [soft, mid, loud] = note.l, w = clamp(u, 0, 1);
    const mix = (i) => (w < 0.5 ? soft.e[i] + (mid.e[i] - soft.e[i]) * (w / 0.5) : mid.e[i] + (loud.e[i] - mid.e[i]) * ((w - 0.5) / 0.5));
    const times = qs.map((_, i) => mix(i));
    const scale = this.opt.speak * Math.min((0.06 * (131 / f0) ** 0.4) / mid.e[9], 0.2 / times[9]);
    const first = times[0] * 0.35, xs = [0, ...times.map((t) => (t - first) * scale)], ys = [0, ...qs];
    for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + 0.0008);
    const length = xs[xs.length - 1] * 1.3;
    xs.push(length); ys.push(1);
    const curve = new Float32Array(48);
    for (let i = 0, j = 0; i < curve.length; i++) {
      const t = (i / (curve.length - 1)) * length;
      while (j < xs.length - 2 && xs[j + 1] < t) j++;
      const f = clamp((t - xs[j]) / (xs[j + 1] - xs[j]), 0, 1);
      curve[i] = ys[j] + (ys[j + 1] - ys[j]) * f;
    }
    const g = w < 0.5 ? soft.g + (mid.g - soft.g) * (w / 0.5) : mid.g + (loud.g - mid.g) * ((w - 0.5) / 0.5);
    return { curve, length, half: xs[6], scoop: g * this.opt.scoop };
  }

  #reed(section, body, midi, cents, level, when, id) {
    const ctx = this.ctx, t = this.#table(body, midi), on = this.#onset(t.note, this.pressure, t.f0);
    const env = ctx.createGain(), off = ctx.createGain(), bloom = ctx.createBiquadFilter(), bend = ctx.createGain();
    env.gain.value = 0;
    // A reed starts as a nearly pure tone and gets its harmonics as the swing grows.
    bloom.type = "lowpass"; bloom.Q.value = 0.5;
    const open = Math.min(18000, ctx.sampleRate * 0.45);
    bloom.frequency.setValueAtTime(Math.min(open, t.f0 * 2.5), when);
    bloom.frequency.exponentialRampToValueAtTime(open, when + Math.max(0.01, on.half * 2.2));
    for (let i = 0; i < on.curve.length; i++) on.curve[i] *= level;
    env.gain.setValueCurveAtTime(on.curve, when, on.length);
    bloom.connect(env).connect(off).connect(section.sum);
    bend.gain.value = t.bend; // cents per unit of pressure: loud playing flattens a reed, most of all a low one
    this.press.connect(bend);
    // Two reeds per note (push and pull), each a little off, as on a real instrument.
    const r = rand(midi * 131 + id * 17 + body.charCodeAt(0)), errors = [r() * 2 - 1, r() * 2 - 1].map((e) => 1200 * Math.log2(1 + (e * 0.15) / t.f0)); // within 0.15 Hz, as a tuner would leave it
    const mixes = [], oscs = t.layers.map((layer, i) => {
      const mix = ctx.createGain();
      let osc;
      if (layer.buffer) {
        osc = ctx.createBufferSource();
        osc.buffer = layer.buffer;
        osc.loop = true;
        osc.playbackRate.value = layer.rate;
      } else {
        osc = ctx.createOscillator();
        osc.setPeriodicWave(layer.wave);
        osc.frequency.value = t.f0;
      }
      if (osc.detune) {
        osc.detune.setValueAtTime(cents + errors[this.flip] + on.scoop, when);
        osc.detune.setTargetAtTime(cents + errors[this.flip], when, Math.max(0.004, on.half * 0.6));
        bend.connect(osc.detune);
      } else osc.playbackRate.value = layer.rate * 2 ** ((cents + errors[this.flip]) / 1200); // very old Safari
      mix.gain.value = 0;
      this.layerSignal[i].connect(mix.gain);
      if (layer.buffer || this.opt.rawWaves) osc.connect(mix);
      else { const fix = ctx.createGain(); fix.gain.value = layer.peak; osc.connect(fix).connect(mix); }
      mix.connect(bloom);
      osc.start(when);
      mixes.push(mix);
      return osc;
    });
    const reed = { oscs, off, cents, errors, start: when, end: Infinity, tau: clamp(0.016 * (220 / t.f0) ** 0.3, 0.007, 0.024) };
    this.ringing.add(reed);
    this.#wake();
    oscs[0].onended = () => {
      this.ringing.delete(reed);
      if (this.ringing.size === 0) this.#rest();
      this.press.disconnect(bend);
      mixes.forEach((m, i) => { this.layerSignal[i].disconnect(m.gain); m.disconnect(); });
      off.disconnect();
    };
    return reed;
  }

  #release(reed, when) {
    const now = this.ctx.currentTime, t = Math.max(when, now);
    if (t >= reed.end) return; // it already ends sooner
    reed.end = t;
    if (t <= reed.start) {
      // Let go before it sounded.
      reed.off.gain.cancelScheduledValues(0);
      reed.off.gain.setValueAtTime(0, Math.max(0, now));
      for (const o of reed.oscs) try { o.stop(Math.max(reed.start, now) + 0.01); } catch {}
      return;
    }
    reed.off.gain.cancelScheduledValues(t);
    reed.off.gain.setTargetAtTime(0, t, reed.tau);
    for (const o of reed.oscs) try { o.stop(t + reed.tau * 8 + 0.02); } catch {}
  }

  // A short burst of filtered noise: the pallet lifting, the key or button reaching its stop.
  #click(section, when, kind) {
    const made = [];
    if (!this.opt.noise) return made;
    const ctx = this.ctx;
    const shapes = { key: [[2600, 0.9, 0.02, 0.004], [240, 0.8, 0.035, 0.014]], button: [[3400, 1.2, 0.016, 0.003], [420, 0.9, 0.028, 0.010]], pad: [[900, 0.7, 0.014, 0.010]] }[kind];
    for (const [f, q, level, tau] of shapes) {
      const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = this.noise;
      band.type = "bandpass"; band.frequency.value = f; band.Q.value = q;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(level, when + 0.0015);
      g.gain.setTargetAtTime(0, when + 0.0015, tau);
      src.connect(band).connect(g).connect(section.sum);
      src.start(when, Math.random() * 1.2, tau * 8 + 0.01);
      const click = { src, g, at: when };
      src.onended = () => { this.clicks.delete(click); g.disconnect(); };
      this.clicks.add(click);
      made.push(click);
    }
    return made;
  }

  // Takes back noises that were scheduled for later than `when`.
  #unclick(clicks, when) {
    for (const c of clicks) {
      if (c.at <= when + 1e-4) continue;
      c.g.disconnect();
      try { c.src.stop(); } catch {}
      this.clicks.delete(c);
    }
  }

  #gate(when = this.ctx.currentTime) {
    if (!this.airGate) return;
    const busy = this.sections[0].active + this.sections[1].active > 0, t = Math.max(when, this.ctx.currentTime);
    this.airGate.gain.cancelScheduledValues(t);
    this.airGate.gain.setTargetAtTime(busy && this.opt.noise ? 1 : 0, t, 0.03);
  }

  #voice(id, side, reeds, when, kind) {
    this.noteOff(id, when);
    const section = this.sections[side], clicks = this.#click(section, Math.max(0, when - 0.004), kind);
    section.active++;
    this.voices.set(id, { side, reeds, clicks });
    this.#gate(when);
  }

  /**
   * Right hand. midi is the pitch that sounds. register is a name from REGISTERS,
   * or 8 / 16 as the app's note model gives it.
   */
  trebleOn(id, midi, register = this.opt.register, when = this.ctx.currentTime) {
    const ranks = REGISTERS[register === 16 ? "bassoon" : register === 8 ? this.opt.register : register] ?? REGISTERS.swing;
    const level = 0.23 / ranks.length ** 0.35;
    const reeds = ranks.map((rank, i) => {
      const m = midi + 12 * (rank.octave ?? 0);
      const cents = rank.tune ? (rank.sign ?? 1) * 1200 * Math.log2(1 + BEATS[rank.tune](m) / hz(m)) : 0;
      return this.#reed(this.sections[0], rank.body, m, cents, level * rank.level, when, i);
    });
    this.#voice(id, 0, reeds, when, "key");
  }

  /** Left hand, one bass button: the note sounds in four octaves, as the bass reed ranks do. */
  bassOn(id, pitchClass, when = this.ctx.currentTime) {
    const pc = ((pitchClass % 12) + 12) % 12;
    const reeds = [[36, "bass", 1], [48, "bass", 0.62], [60, "chord", 0.3], [72, "chord", 0.14]].map(([base, body, level], i) =>
      this.#reed(this.sections[1], body, base + pc, 0, 0.135 * level, when, i));
    this.#voice(id, 1, reeds, when, "button");
  }

  /** Left hand, one chord button. Chord reeds cover one octave from G3, so the inversion depends on the root. */
  chordOn(id, rootPitchClass, type = "maj", when = this.ctx.currentTime) {
    const tones = (Array.isArray(type) ? type : CHORDS[type] ?? CHORDS.maj).map((i) => (((rootPitchClass + i) % 12) + 12) % 12);
    const reeds = tones.flatMap((pc, i) => {
      const m = 55 + ((pc - 7 + 12) % 12);
      return [this.#reed(this.sections[1], "chord", m, 0, 0.085, when, i), this.#reed(this.sections[1], "chord", m + 12, 0, 0.045, when, i + 3)];
    });
    this.#voice(id, 1, reeds, when, "button");
  }

  noteOff(id, when = this.ctx.currentTime) {
    const v = this.voices.get(id);
    if (!v) return;
    this.voices.delete(id);
    for (const reed of v.reeds) this.#release(reed, when);
    const section = this.sections[v.side];
    section.active = Math.max(0, section.active - 1);
    if (when > v.reeds[0].start) this.#click(section, Math.max(when, this.ctx.currentTime), "pad");
    else this.#unclick(v.clicks, when);
    this.#gate(when);
  }

  /** Lets go of every note. Notes whose end was scheduled for later are cut at `when` too. */
  stopAll(when = this.ctx.currentTime) {
    for (const id of [...this.voices.keys()]) this.noteOff(id, when);
    for (const reed of this.ringing) this.#release(reed, when);
    this.#unclick(this.clicks, when);
    this.#gate(when);
  }

  /** Bellows pressure, 0 (soft) to 1 (loud). */
  setPressure(u, when = this.ctx.currentTime, seconds = 0.04) {
    this.pressure = clamp(u, 0, 1.2);
    this.pressSource?.offset.setTargetAtTime(this.pressure - 0.5, when, seconds / 3);
  }

  /** The bellows change direction: the air stops for a moment and the other reed of each pair takes over. */
  reverse(when = this.ctx.currentTime) {
    this.flip ^= 1;
    const p = this.pressSource?.offset;
    if (p) {
      p.cancelScheduledValues(when);
      p.setTargetAtTime(-0.86, when, 0.01);
      p.setTargetAtTime(this.pressure - 0.5, when + 0.045, 0.028);
    }
    for (const reed of this.ringing) for (const o of reed.oscs) o.detune?.setTargetAtTime(reed.cents + reed.errors[this.flip], when + 0.04, 0.008);
  }

  /** Brightness in dB above 2.2 kHz. */
  setTone(db) { this.tone.gain.setTargetAtTime(clamp(db, -12, 12), this.ctx.currentTime, 0.02); }
  setRoom(amount) { this.wet.gain.setTargetAtTime(clamp(amount, 0, 0.6), this.ctx.currentTime, 0.02); }
  setNoise(on) { this.opt.noise = !!on; this.#gate(); }
  setRegister(name) { if (REGISTERS[name]) this.opt.register = name; }
  /** Hand volumes, 0 to 1. */
  setVolume(right, left) {
    const now = this.ctx.currentTime;
    if (Number.isFinite(right)) this.sections[0].sum.gain.setTargetAtTime(clamp(right, 0, 1), now, 0.01);
    if (Number.isFinite(left)) this.sections[1].sum.gain.setTargetAtTime(clamp(left, 0, 1), now, 0.01);
  }
}
