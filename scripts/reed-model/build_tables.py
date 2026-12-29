"""Runs the reed model for every pitch and pressure and writes the tables the app ships.

    python3 build_tables.py [--out ../../src/reeds.json] [--jobs 2]

For each reed (MIDI 28 to 93) and each bellows pressure (200, 500, 1250 Pa) it stores the harmonic
levels and phases of the steady tone, the pitch offset, and how the tone builds up after the key opens.
Each reed is first tuned so that it plays at its nominal pitch at 500 Pa.
"""
import argparse
import base64
import json
import os
import subprocess
import tempfile
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from laws import laws

HERE = Path(__file__).resolve().parent
REED = HERE / "reed"
PRESS = (200, 500, 1250)
QS = (0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95)
LO, HI = 28, 93


def run(tag, **kw):
    """One run of the model. Returns its summary and the per-cycle record."""
    args = [str(REED)] + [f"{k}={v}" for k, v in kw.items()] + [f"out={tag}.sig", f"cyc={tag}.cyc"]
    r = json.loads(subprocess.run(args, capture_output=True, text=True, check=True).stdout.strip().splitlines()[-1])
    r["cyc"] = np.fromfile(tag + ".cyc").reshape(-1, 6)  # time, frequency, tip amplitude, rms, peak-to-peak, mean flow
    return r


def harmonics(tag, f, fs, K):
    """Complex harmonic amplitudes of the steady radiated signal, by projection over whole periods."""
    s = np.fromfile(tag + ".sig", dtype=np.float32).reshape(-1, 2)[:, 0].astype(np.float64)
    per = fs / f
    m = int(round((int(len(s) / per) - 1) * per))
    s = s[-m:]
    t = np.arange(m) / fs
    win = 1 - np.cos(2 * np.pi * np.arange(m) / m)
    return np.array([2 * np.sum(s * win * np.exp(-2j * np.pi * k * f * t)) / win.sum() for k in range(1, K + 1)])


def one(midi):
    f = 440 * 2 ** ((midi - 69) / 12)
    keep = 24 if f < 100 else 40
    with tempfile.TemporaryDirectory() as tmp:
        tag = os.path.join(tmp, "r")
        fr = f
        for _ in range(3):  # tune the reed so that it plays in pitch at medium pressure
            r = run(tag, f=f, fr=fr, p=500, dur=8, keep=keep, **laws(f))
            if abs(r["cents"]) < 0.05:
                break
            fr *= 2 ** (-r["cents"] / 1200)
        layers = []
        for p in PRESS:
            r = run(tag, f=f, fr=fr, p=p, dur=8, keep=keep, **laws(f))
            if not r["steady"]:
                raise RuntimeError(f"reed {midi} did not settle at {p} Pa")
            c = r["cyc"]
            K = int(min(16000 // f, 256))
            h = harmonics(tag, r["fplay"], r["fs"], K)
            ph = np.angle(h) - np.arange(1, K + 1) * np.angle(h[0])  # put the fundamental at phase 0
            fin = c[-20:, 3].mean()
            env = [float(c[np.argmax(c[:, 3] >= q * fin), 0]) for q in QS]
            i10 = np.argmax(c[:, 3] >= 0.1 * fin)
            amp = np.abs(h)
            ref = float(amp.max())
            db = np.clip(np.round(-40 * np.log10(amp / ref + 1e-12)), 0, 255).astype(np.uint8)
            turn = (np.round((ph % (2 * np.pi)) / (2 * np.pi) * 256).astype(np.int64) % 256).astype(np.uint8)
            layers.append(dict(
                r=float(f"{ref:.4g}"), c=round(float(r["cents"]), 2),
                g=round(float(1200 * np.log2(c[max(i10, 2), 1] / r["fplay"])), 1),
                e=[round(t, 4) for t in env],
                a=base64.b64encode(db.tobytes()).decode(), p=base64.b64encode(turn.tobytes()).decode()))
    return dict(K=K, l=layers)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE / "../../src/reeds.json"))
    ap.add_argument("--jobs", type=int, default=2)
    a = ap.parse_args()
    if not REED.exists():
        subprocess.run(["gcc", "-O3", "-march=native", "-o", str(REED), str(HERE / "reed.c"), "-lm"], check=True)
    with Pool(a.jobs) as pool:
        notes = pool.map(one, range(LO, HI + 1), chunksize=1)
    out = dict(
        about="Accordion free-reed tables from a physical model (reed motion, slot flow, reed chamber). "
              "a: harmonic level in half-dB steps below ref, p: phase in 1/256 turns, "
              "e: seconds to reach each fraction in qs, c: cents from nominal, g: cents at 10% of the onset.",
        press=PRESS, qs=QS, lo=LO, notes=notes)
    s = json.dumps(out, separators=(",", ":")).replace('"notes":[', '"notes":[\n').replace('},{"K"', '},\n{"K"')
    Path(a.out).write_text(s)
    print(len(s), "bytes,", len(notes), "reeds ->", a.out)


if __name__ == "__main__":
    main()
