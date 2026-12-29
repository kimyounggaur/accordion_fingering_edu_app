"""Reed and reed-chamber dimensions as a function of pitch.

The sizes are typical of accordion reeds: long, weighted tongues with deep chambers at the bottom,
short tongues with thin plates and shallow chambers at the top. Tip height (y0) and flow inertia (Mfac)
were set the way a tuner voices a reed, so that it speaks quickly at low pressure and does not choke
at high pressure. Chamber depth, plate thickness and chamber damping were then chosen among plausible
values by comparing the steady spectra with five public accordion sample sets (measurements only).
"""
import numpy as np


def laws(f, **override):
    L = min(0.034 * (440 / f) ** 0.42, 0.066)  # tongue length (m)
    w = min(0.0042 * (440 / f) ** 0.22, 0.0075)  # tongue width (m)
    # effective mass per unit of loaded area (kg/m2); low reeds carry a tip weight
    mu = 2.6 * (440 / f) ** (0.5 if f <= 440 else 0.8)
    yf = 0.4 + 0.4 * float(np.clip(np.log2(110 / f) / 1.4, 0, 1))
    y0 = yf * 0.00045 * (440 / f) ** 0.35  # tip height above the plate at rest (m)
    hp = min(0.0020 + 0.03 * L, 0.055 * L)  # plate thickness (m)
    Q = 120 * (f / 100) ** 0.45 if f <= 440 else 234 * (f / 440) ** 0.7  # mechanical Q of the tongue
    # reed chamber; above A4 it gets shallower in proportion to the wavelength
    Lc, Wc, Dc = 1.15 * L + 0.005, w + 0.009, (0.009 + 0.1 * L) * min(1.0, 440 / f)
    Ah = (w + 0.007) * (0.3 * L + 0.004)  # pallet hole area (m2)
    Mfac = float(np.clip(8 * (330 / f) ** 0.9, 2, 32))
    d = dict(L=L, w=w, mu=mu, y0=y0, hp=hp, Q=Q, Vc=Lc * Wc * Dc, Ah=Ah, lh=0.005 + 2.0 * np.sqrt(Ah / np.pi),
             Mfac=Mfac, QH=2.5, rise=0.001, gc=3e-5)
    d.update(override)
    return d
