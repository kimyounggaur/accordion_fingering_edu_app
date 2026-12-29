// One accordion free reed, solved in time: the motion of the tongue, the air through the slot,
// and the reed chamber with its pallet hole.
//
//   tongue   m y'' + r y' + k (y - y0) = -Sf dp        y: tip height above the plate
//   slot     M dU/dt = (pb - pc) - (rho/2) U|U| / (Cc A(y))^2     dp: the second term, felt by the tongue
//   chamber  C dpc/dt = U - Sf y' - Uh - G pc
//   hole     Mh dUh/dt = pc - losses                   radiated sound ~ dUh/dt
//
// The inertia of the air at the slot (M) makes the pressure on the tongue lag the opening, which is
// what feeds the oscillation. A(y) is the open area: above the plate, closed inside the slot, open
// again below it.
//
// Usage: reed key=value ...   Prints a JSON summary. out= gets the steady signal, cyc= one record per cycle.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define RHO 1.2
#define CS 343.0
#define RHOS 7850.0
static double Htab[2048]; // side opening below the plate: H(r) = integral of max(0, r*phi(s) - 1) ds, r = u/hp in [1, 41]
static double phi(double s) { return 0.5 * (3 * s * s - s * s * s); }
static void mkH(void) { for (int i = 0; i < 2048; i++) { double r = 1 + 40.0 * i / 2047, a = 0; for (int j = 0; j < 400; j++) { double s = (j + 0.5) / 400, v = r * phi(s) - 1; if (v > 0) a += v; } Htab[i] = a / 400; } }
static double Hf(double r) { if (r <= 1) return 0; double x = (r - 1) / 40.0 * 2047; if (x >= 2046) return Htab[2047] + (r - 41) * 0.375; int i = (int)x; double f = x - i; return Htab[i] * (1 - f) + Htab[i + 1] * f; }
static double arg(int n, char **v, const char *k, double d) { size_t l = strlen(k); for (int i = 1; i < n; i++) if (!strncmp(v[i], k, l) && v[i][l] == '=') return atof(v[i] + l + 1); return d; }
static const char *sarg(int n, char **v, const char *k) { size_t l = strlen(k); for (int i = 1; i < n; i++) if (!strncmp(v[i], k, l) && v[i][l] == '=') return v[i] + l + 1; return NULL; }
int main(int n, char **v) {
  mkH();
  double fn = arg(n, v, "f", 440), fr = arg(n, v, "fr", fn), pb = arg(n, v, "p", 500), fs = arg(n, v, "fs", 768000), dur = arg(n, v, "dur", 4);
  double L = arg(n, v, "L", 0.034 * pow(440 / fn, 0.42)), w = arg(n, v, "w", 0.0042 * pow(440 / fn, 0.22));
  double t = arg(n, v, "t", fn * L * L / 825.0), Q = arg(n, v, "Q", 100 * pow(fn / 100, 0.3));
  double y0 = arg(n, v, "y0", 0.9 * t), hp = arg(n, v, "hp", 0.0020 + 0.03 * L), gc = arg(n, v, "gc", 3e-5), Cc = arg(n, v, "Cc", 0.65);
  double Mfac = arg(n, v, "Mfac", 1), rise = arg(n, v, "rise", 0.004), eps = arg(n, v, "eps", 2e-5);
  double Vc = arg(n, v, "Vc", (1.15 * L + 0.005) * (w + 0.009) * (0.009 + 0.1 * L)), Ah = arg(n, v, "Ah", (w + 0.007) * (0.3 * L + 0.004));
  double lh = arg(n, v, "lh", 0.005 + 2.0 * sqrt(Ah / M_PI)), xi = arg(n, v, "xi", 1.0), Rl = arg(n, v, "Rl", 0), QH = arg(n, v, "QH", 3.0);
  double Sf = 0.375 * w * L, mu = arg(n, v, "mu", 0.25 * RHOS * t / 0.375), m = mu * Sf, k = m * pow(2 * M_PI * fr, 2), r = m * 2 * M_PI * fr / Q;
  double P = w + 2 * L * 0.375, Amin = gc * (w + 2 * L);
  double M = Mfac * RHO * ((hp + 0.85 * sqrt(w * L)) / (w * L) + 2 * 3.0 / (M_PI * P));
  double C = Vc / (RHO * CS * CS), Mh = RHO * lh / Ah, dt = 1 / fs;
  if (Rl <= 0) Rl = RHO * CS / Ah * 0.02; // small linear loss
  double G = 1 / (QH * sqrt(Mh / C)); // loss in the chamber walls and leathers, set by the resonance sharpness QH
  const char *out = sarg(n, v, "out"), *cyc = sarg(n, v, "cyc");
  int keep = (int)arg(n, v, "keep", 60); // cycles of steady signal to keep
  long N = (long)(dur * fs), nk = (long)(keep * fs / fn * 1.05) + 16;
  float *ring = out ? malloc(sizeof(float) * nk * 2) : NULL;
  FILE *fc = cyc ? fopen(cyc, "wb") : NULL;
  double y = y0, vel = 0, U = 0, pc = 0, Uh = 0, time = 0, vprev = 0, ymax = 0, ymin = 0, smax = 0, smin = 0, s2 = 0; long ns = 0;
  double stA[64]; int nst = 0; long ncyc = 0, i, stop = -1; double tprevmax = -1;
  double fplay = 0, amp = 0, srms = 0, umean = 0; long nu = 0; double usum = 0;
  for (i = 0; i < N; i++) {
    double pbt = time < rise ? pb * 0.5 * (1 - cos(M_PI * time / rise)) : pb;
    double up = 0.5 * (y + sqrt(y * y + eps * eps)), u = -y, A;
    A = Amin + P * up;
    if (u > hp) { double d = u - hp; d = 0.5 * (d + sqrt(d * d + eps * eps)); A += w * d + 2 * L * hp * Hf(u / hp); }
    double kap = RHO / (2 * Cc * Cc * A * A), dP = pbt - pc;
    double Un = (U + dt * dP / M) / (1 + dt * kap * fabs(U) / M);
    double dpf = kap * fabs(U) * Un; U = Un;
    vel += dt * (-k * (y - y0) - r * vel - Sf * dpf) / m; y += dt * vel;
    double Qin = U - Sf * vel;
    double Uhn = (Uh + dt * pc / Mh) / (1 + dt * (Rl + xi * RHO * fabs(Uh) / (2 * Ah * Ah)) / Mh);
    double s = (Uhn - Uh) / dt; Uh = Uhn;
    pc = (pc + dt * (Qin - Uh) / C) / (1 + dt * G / C);
    time += dt; usum += U; nu++;
    if (ring) { long j = i % nk; ring[2 * j] = (float)s; ring[2 * j + 1] = (float)y; }
    if (s > smax) smax = s;
    if (s < smin) smin = s;
    if (y > ymax) ymax = y;
    if (y < ymin) ymin = y;
    s2 += s * s; ns++;
    if (vprev > 0 && vel <= 0) { // the tongue is at its highest: one cycle ends here
      double tc = time - dt * (0 - vel) / (vprev - vel + 1e-300);
      if (tprevmax > 0) {
        double T = tc - tprevmax, a = 0.5 * (ymax - ymin), sr = sqrt(s2 / ns);
        if (fc) { double rec[6] = { tc, 1 / T, a, sr, smax - smin, usum / nu }; fwrite(rec, sizeof(double), 6, fc); }
        fplay = 1 / T; amp = a; srms = sr; umean = usum / nu; ncyc++;
        stA[nst % 64] = a; nst++;
        if (stop < 0 && nst > 64 && time > rise + 0.05) { double a0 = stA[nst % 64], d = fabs(a - a0) / (a + 1e-12); if (d < 1e-4 && a > 0.2 * y0) stop = i + nk; }
      }
      tprevmax = tc; ymax = y; ymin = y; smax = s; smin = s; s2 = 0; ns = 0; usum = 0; nu = 0;
    }
    vprev = vel;
    if (stop > 0 && i >= stop) { i++; break; }
    if (!isfinite(y) || fabs(y) > 0.05) { fprintf(stderr, "diverged at t=%g\n", time); break; }
  }
  if (fc) fclose(fc);
  if (ring) { FILE *fo = fopen(out, "wb"); long cnt = i < nk ? i : nk, st = i < nk ? 0 : i % nk; for (long q = 0; q < cnt; q++) { long j = (st + q) % nk; fwrite(&ring[2 * j], sizeof(float), 2, fo); } fclose(fo); }
  printf("{\"f\":%.6f,\"fr\":%.6f,\"p\":%g,\"fplay\":%.6f,\"cents\":%.3f,\"amp_mm\":%.5f,\"y0_mm\":%.4f,\"hp_mm\":%.3f,\"t_mm\":%.4f,\"L_mm\":%.2f,\"w_mm\":%.2f,\"srms\":%.6g,\"umean\":%.6g,\"time\":%.4f,\"steady\":%d,\"cycles\":%ld,\"fH\":%.1f,\"M\":%.1f,\"fs\":%g}\n",
    fn, fr, pb, fplay, 1200 * log2(fplay / fn + 1e-300), amp * 1e3, y0 * 1e3, hp * 1e3, t * 1e3, L * 1e3, w * 1e3, srms, umean, time, stop > 0, ncyc, 1 / (2 * M_PI * sqrt(Mh * C)), M, fs);
  return 0;
}
