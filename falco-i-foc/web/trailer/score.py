#!/usr/bin/env python3
"""Music and sound of the trailer, all made here from sines, saws and noise: no samples, no libraries of others.

  python3 trailer/score.py out.wav      (also out-music.wav and out-effects.wav, the two halves on their own)

120 beats per minute, so that a beat is half a second and the cuts of timeline.json fall on it.
D major for the land, brighter over the sea; D minor for the fight, a tone higher when it turns against them;
and D major again for the title. The theme: D A B F#, rising to A.
"""
import json, os, sys, wave
import numpy as np

R = 48000
here = os.path.dirname(os.path.abspath(__file__))
timeline = json.load(open(os.path.join(here, "timeline.json")))
START = {s["id"]: s["from"] for s in timeline["shots"]}
END = {s["id"]: s["to"] for s in timeline["shots"]}
PACE = {s["id"]: s.get("pace", 1) for s in timeline["shots"]}
LONG = timeline["shots"][-1]["to"]
N = int((LONG + 0.02) * R)
rng = np.random.default_rng(1936)
NAMES = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "Bb": 10, "B": 11}


def hz(note):
    return 440 * 2 ** ((NAMES[note[:-1]] + 12 * int(note[-1]) - 57) / 12)


def when(shot, t):
    """Second of the film for a moment by the clock of the shot, which may run slowly."""
    return START[shot] + t / PACE[shot]


def filtered(x, low=None, high=None, steep=2):
    """Zero-phase filter: keeps what is above `low` and below `high`."""
    n = 1 << int(np.ceil(np.log2(len(x) + 2048)))
    f = np.fft.rfftfreq(n, 1 / R)
    g = np.ones_like(f)
    if high:
        g /= np.sqrt(1 + (f / high) ** (2 * steep))
    if low:
        g *= np.sqrt(1 - 1 / (1 + (f / low) ** (2 * steep)))
    return np.fft.irfft(np.fft.rfft(x, n) * g, n)[: len(x)]


class Track:
    def __init__(self):
        self.x = np.zeros((2, N))
        self.room = np.zeros((2, N))

    def add(self, at, sound, gain=1.0, pan=0.0, room=0.3):
        """`pan` -1..1, `room` how much goes to the hall."""
        i = int(at * R)
        sound = sound if sound.ndim == 2 else np.stack([sound * np.cos((pan + 1) * np.pi / 4), sound * np.sin((pan + 1) * np.pi / 4)]) * 1.2
        if i < 0:
            sound, i = sound[:, -i:], 0
        n = min(sound.shape[1], N - i)
        if n > 0:
            self.x[:, i : i + n] += sound[:, :n] * gain
            self.room[:, i : i + n] += sound[:, :n] * gain * room

    def mix(self, seconds=2.6):
        n = int(seconds * 1.3 * R)
        t = np.arange(n) / R
        out = self.x.copy()
        size = 1 << int(np.ceil(np.log2(N + n)))
        for side in range(2):
            tail = filtered(rng.standard_normal(n), 140, 5200, 1) * np.exp(-6.9 * t / seconds) * np.minimum(1, t / 0.012)
            tail /= np.sqrt(np.sum(tail**2))
            out[side] += np.fft.irfft(np.fft.rfft(self.room[side], size) * np.fft.rfft(tail, size), size)[:N]
        return out


def env(n, attack, release, hold=1.0):
    t = np.arange(n) / R
    e = np.minimum(1, t / max(attack, 1e-4)) ** 1.5
    return e * np.clip((n / R - t) / max(release, 1e-4), 0, 1) ** 1.3 * hold


def saws(f, seconds, voices=5, spread=0.11, vibrato=0.0, bend=0.0):
    """Several players of one note, in two ears; harmonics up to 9 kHz, by adding sines, so nothing folds back."""
    n = int(seconds * R)
    t = np.arange(n) / R
    out = np.zeros((2, n))
    for v in range(voices):
        cents = (v - (voices - 1) / 2) * spread * 100 / max(1, voices - 1) * 2 + rng.normal(0, 2)
        ff = f * 2 ** (cents / 1200)
        wob = vibrato * np.minimum(1, t / 0.5) * np.sin(2 * np.pi * (5.1 + 0.3 * v) * t + v) * 0.006
        phase = 2 * np.pi * np.cumsum(ff * (1 + wob + bend * np.exp(-t * 14))) / R + rng.uniform(0, 6.28)
        x = np.zeros(n)
        for k in range(1, max(2, min(40, int(9000 / ff)))):
            x += np.sin(phase * k) / k
        p = (v / max(1, voices - 1) - 0.5) * 1.2
        out[0] += x * np.cos((p + 1) * np.pi / 4)
        out[1] += x * np.sin((p + 1) * np.pi / 4)
    return out / voices


def two(x, **k):
    return np.stack([filtered(x[0], **k), filtered(x[1], **k)])


def strings(f, seconds, attack=0.25, release=0.5, bright=2600):
    n = int(seconds * R)
    return two(saws(f, seconds, 6, 0.13, 1.0), high=bright, steep=1) * env(n, attack, release)


def brass(f, seconds, attack=0.05, release=0.18, bright=3000):
    """Opens as it gets louder, as brass does: a dark and a bright version, faded over."""
    n = int(seconds * R)
    t = np.arange(n) / R
    x = saws(f, seconds, 4, 0.07, 0.6, -0.02)
    open_ = np.clip(t / (attack * 2.4), 0, 1) * (0.55 + 0.45 * np.exp(-t * 1.6))
    return (two(x, high=520, steep=1) * (1 - 0.5 * open_) + two(x, low=300, high=bright, steep=1) * open_ * 1.1) * env(n, attack, release)


def short(f, bright=1900, seconds=0.26):
    n = int(seconds * R)
    t = np.arange(n) / R
    return two(saws(f, seconds, 4, 0.09), high=bright, steep=1) * np.exp(-t * 13) * np.minimum(1, t / 0.006)


def choir(f, seconds, attack=0.4, release=0.8):
    n = int(seconds * R)
    x = saws(f, seconds, 7, 0.16, 1.3)
    a = sum(two(x, low=c * 0.86, high=c * 1.16, steep=3) * g for c, g in ((620, 1), (1080, 0.6), (2700, 0.22)))
    return a * 2.2 * env(n, attack, release)


def piano(f, seconds=3.5, soft=0.7):
    n = int(seconds * R)
    t = np.arange(n) / R
    x = np.zeros(n)
    for k in range(1, 14):
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > 9000:
            break
        x += np.sin(2 * np.pi * fk * t + k) * np.exp(-t * (0.8 + 0.42 * k)) / k ** (1.1 + soft)
    hammer = filtered(rng.standard_normal(n), 300, 1800) * np.exp(-t * 90) * 0.12
    return (x + hammer) * np.minimum(1, t / 0.003) * np.minimum(1, (seconds - t) / 0.3)


def drum(size=1.0, seconds=1.4):
    n = int(seconds * R)
    t = np.arange(n) / R
    f = 46 / size + 95 / size * np.exp(-t * 26)
    body = np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-t * 4.6 / size)
    skin = filtered(rng.standard_normal(n), 160, 2600) * np.exp(-t * 38) * 0.9
    return np.tanh(1.7 * (body + skin * 0.5)) * 0.8


def boom(seconds=3.2):
    """The great blow: drums, metal and a floor that falls away."""
    n = int(seconds * R)
    t = np.arange(n) / R
    fall = np.sin(2 * np.pi * np.cumsum(28 + 62 * np.exp(-t * 3.4)) / R) * np.exp(-t * 1.5)
    crash = filtered(rng.standard_normal(n), 2400, 11000, 1) * np.exp(-t * 2.8) * 0.16
    crack = filtered(rng.standard_normal(n), 90, 1800) * np.exp(-t * 19) * 0.9
    return np.tanh(1.5 * (fall + crack)) * 0.8 + crash


def braam(f, seconds=1.6):
    n = int(seconds * R)
    t = np.arange(n) / R
    x = saws(f, seconds, 6, 0.2, 0, -0.03) + 0.7 * saws(f * 2, seconds, 5, 0.16) + 0.4 * saws(f * 3, seconds, 4, 0.1)
    x = np.tanh(2.6 * x) * 0.7
    return two(x, high=1500, steep=1) * np.minimum(1, t / 0.03) * np.exp(-t * 1.5) * np.minimum(1, (seconds - t) / 0.2)


def riser(seconds, low=300, high=7000):
    """Wind that rises until it is cut."""
    n = int(seconds * R)
    k = np.arange(n) / n
    noise = rng.standard_normal(n)
    out = np.zeros(n)
    bands = np.geomspace(low, high, 9)
    for i, c in enumerate(bands):
        out += filtered(noise, c * 0.8, c * 1.25) * np.exp(-(((k * 8 - i) / 1.5) ** 2))
    return out * k**2


def tick(f=2600):
    n = int(0.05 * R)
    t = np.arange(n) / R
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 130) * 0.5 + filtered(rng.standard_normal(n), 3000) * np.exp(-t * 260) * 0.4


# ---------------------------------------------------------------- music
def music():
    m = Track()
    chord = lambda at, names, seconds, gain, **k: [m.add(at, strings(hz(x), seconds, **k), gain, room=0.6) for x in names]
    # A land you know: a piano alone with the theme, over strings that hardly move.
    for at, note, g in ((0.75, "D4", 0.5), (1.5, "A4", 0.55), (2.25, "B4", 0.6), (3.25, "F#4", 0.5), (4.5, "G4", 0.55), (5.25, "D5", 0.6), (6.0, "C#5", 0.55), (7.0, "A4", 0.55), (8.5, "B4", 0.5), (9.25, "F#5", 0.6), (10.0, "E5", 0.55)):
        m.add(at, piano(hz(note)), g * 0.55, pan=0.15, room=0.8)
    for at, note in ((0.75, "D2"), (4.5, "G2"), (8.5, "B1")):
        m.add(at, piano(hz(note), 4), 0.42, pan=-0.2, room=0.7)
    chord(0.0, ("D3", "A3", "F#4"), 4.9, 0.05, attack=1.8, release=0.7, bright=1300)
    chord(4.2, ("G2", "D3", "B3"), 4.6, 0.07, attack=0.8, release=0.6, bright=1500)
    chord(8.2, ("B2", "F#3", "D4"), 1.7, 0.09, attack=0.5, release=0.4, bright=1800)
    chord(9.6, ("A2", "E3", "C#4", "A4"), 1.5, 0.12, attack=0.4, release=0.12, bright=2600)
    m.add(9.2, riser(1.85), 0.2, room=0.2)
    # Black: nothing at all. Then the sky.
    b = START["clouds"]
    m.add(b, boom(), 0.95, room=0.4)
    m.add(b, braam(hz("D2")), 0.42, room=0.5)
    first = [("D2", ("D3", "A3", "F#4", "D5")), ("C#2", ("E3", "A3", "E4", "C#5")), ("B1", ("D3", "B3", "F#4", "D5")), ("G1", ("D3", "B3", "G4", "D5")), ("D2", ("F#3", "A3", "F#4", "A4")), ("G1", ("G3", "B3", "G4", "D5")), ("A1", ("E3", "A3", "E4", "C#5"))]
    # Through the rock it holds back; over the sea it goes up a fourth and opens.
    held = [("B1", ("D3", "F#3", "B3", "F#4")), ("G1", ("D3", "G3", "B3", "G4")), ("A1", ("E3", "A3", "C#4", "E4"))]
    open_ = [("G1", ("D4", "G4", "B4", "D5")), ("D2", ("D4", "A4", "D5", "F#5")), ("E2", ("E4", "G4", "B4", "E5")), ("B1", ("D4", "F#4", "B4", "D5")), ("G1", ("D4", "G4", "B4", "G5")), ("A1", ("E4", "A4", "C#5", "E5"))]
    bars = first + first[:5] + held + open_
    for i, (low, up) in enumerate(bars):
        at, dark, wide = b + i, 12 <= i < 15, i >= 15
        m.add(at, strings(hz(low), 1.1, 0.03, 0.15, 900), 0.34, room=0.3)
        m.add(at, brass(hz(low) * 2, 1.0, 0.04, 0.15, 1500), 0.2 if not dark else 0.12, room=0.4)
        for x in up:
            m.add(at, strings(hz(x), 1.15, 0.05, 0.2, 2000 if dark else 3400), 0.085, room=0.6)
            m.add(at, choir(hz(x), 1.2, 0.15, 0.3), 0.04 if dark else 0.085 if wide else 0.07, room=0.9)
        for k in range(8):  # galloping strings
            m.add(at + k / 8, short(hz(up[(0, 1, 2, 1, 3, 1, 2, 1)[k]]), 2600, 0.2), 0.15 if k % 4 else 0.22, pan=-0.35, room=0.35)
        for k, g in ((0, 0.62), (0.5, 0.36), (0.75, 0.26)) if not dark else ((0, 0.5), (0.25, 0.2), (0.375, 0.24), (0.5, 0.42), (0.75, 0.3), (0.875, 0.34)):
            m.add(at + k, drum(1 if k == 0 else 0.75), g, pan=0.1, room=0.35)
        m.add(at + 0.5, filtered(rng.standard_normal(R // 5), 1500, 9000) * np.exp(-np.arange(R // 5) / R * 24), 0.13, room=0.5)
    # The theme, in horns and trumpets; held back in the gorge; and once more over the sea, higher and longer.
    theme = [(0, "D4", 0.5), (0.5, "A4", 0.5), (1, "B4", 0.75), (1.75, "F#4", 0.25), (2, "D5", 0.75), (2.75, "C#5", 0.25), (3, "B4", 1), (4, "D5", 0.5), (4.5, "F#5", 0.5), (5, "G5", 0.75), (5.75, "F#5", 0.25), (6, "E5", 1),
             # Round again as they climb over the snow.
             (7, "D4", 0.5), (7.5, "A4", 0.5), (8, "B4", 0.75), (8.75, "F#4", 0.25), (9, "D5", 0.75), (9.75, "E5", 0.25), (10, "F#5", 1), (11, "D5", 0.5), (11.5, "A5", 0.5),
             (12, "B3", 0.75), (12.75, "C#4", 0.25), (13, "D4", 0.75), (13.75, "E4", 0.25), (14, "E4", 0.5), (14.5, "A4", 0.5),
             (15, "G4", 0.5), (15.5, "D5", 0.5), (16, "F#5", 0.75), (16.75, "D5", 0.25), (17, "G5", 0.75), (17.75, "F#5", 0.25), (18, "D5", 1), (19, "G5", 0.5), (19.5, "B5", 0.5), (20, "A5", 1.2)]
    for at, note, long in theme:
        for octave, g in ((1, 0.36), (0.5, 0.3)):
            m.add(b + at, brass(hz(note) * octave, long + 0.1, 0.035, 0.1, 3600), g * (0.8 if 12 <= at < 15 else 1), pan=0.12, room=0.55)
    m.add(START["sea"] - 1.1, riser(1.1, 400, 9000), 0.24, room=0.3)
    m.add(START["sea"], boom(2.6), 0.6, room=0.5)
    # 1938: a piano far away, as from an old record, and under it something that comes nearer.
    h, back, c0 = START["black4"], when("roofs", 1.5), START["contact"]
    m.add(h, boom(3), 0.45, room=0.9)
    old = Track()
    for at, note, g in ((0.5, "D4", 0.7), (1.25, "A4", 0.7), (2, "Bb4", 0.8), (3, "F4", 0.7), (4, "D5", 0.8), (4.75, "C#5", 0.7), (5.5, "A4", 0.8), (6.5, "G4", 0.7), (7.25, "F4", 0.7), (8, "E4", 0.8), (9, "D4", 0.7)):
        old.add(h + at, piano(hz(note), 3, 0.5), g, room=0.5)
    for at, note in ((0.5, "D2"), (2, "Bb1"), (4, "G2"), (5.5, "A1"), (8, "A2")):
        old.add(h + at, piano(hz(note), 3.5, 0.5), 0.7, room=0.5)
    k = np.arange(N) / R
    m.x += two(old.mix(1.6), low=330, high=2700, steep=2) * 0.8 * (1 + 0.05 * np.sin(2 * np.pi * 0.9 * k)) * np.interp(k, (back, back + 1), (1, 0))
    for x in ("D2", "A2", "Eb3"):
        m.add(h + 2, strings(hz(x), back - h - 2, 3.5, 0.6, 700), 0.13, room=0.4)
    for j in range(int((back - h - 3) * 2)):
        m.add(h + 3 + j / 2, drum(1.3), 0.12 + 0.018 * j, room=0.5)
    # Colour comes back, and with it the orchestra.
    m.add(back - 0.8, riser(1.6, 300, 9000), 0.3, room=0.3)
    for x in ("D3", "A3", "D4", "F#4", "A4"):
        m.add(back, strings(hz(x), c0 - back + 0.1, 0.9, 0.15, 3200), 0.1, room=0.6)
        m.add(back, choir(hz(x), c0 - back + 0.1, 0.8, 0.15), 0.09, room=0.9)
    for at, note in ((0.5, "D4"), (1.0, "A4"), (1.5, "B4")):
        m.add(back + at, brass(hz(note), min(0.6, c0 - back - at + 0.05), 0.04, 0.12, 3400), 0.28, room=0.6)
    # Contact: the music falls through the floor; a clock is left.
    c = START["contact"]
    m.add(c, boom(2), 0.55, room=0.5)
    m.add(c, strings(hz("D2"), 3.0, 0.1, 0.05, 420), 0.4, room=0.3)
    m.add(c, strings(hz("Eb4"), 3.0, 1.8, 0.03, 3200), 0.1, room=0.4)
    m.add(c, strings(hz("D4"), 3.0, 1.2, 0.03, 3200), 0.08, room=0.4)
    for k in range(24):
        m.add(c + k / 8, tick(2600 if k % 4 else 3500), 0.18 + 0.009 * k, pan=0.4, room=0.3)
        if k >= 12:
            m.add(c + k / 8, short(hz("D3" if k % 2 else "D2"), 1200 + 90 * k), 0.22 + 0.016 * (k - 12), room=0.25)
    for k, g in ((0, 0.4), (0.25, 0.25), (1, 0.42), (1.25, 0.28), (2, 0.45), (2.25, 0.3), (2.5, 0.45), (2.75, 0.5)):
        m.add(c + k, drum(1.1), g, room=0.4)
    m.add(c + 1.5, riser(1.5, 500, 9000), 0.34, room=0.1)
    m.add(START["black2"], drum(1.5, 2), 0.8, room=0.8)
    # The fight: D minor, sixteenths, and brass that answers.
    f = START["chase"]
    m.add(f, boom(2.4), 0.8, room=0.3)
    minor = [("D2", ("D3", "F3", "A3", "D4")), ("D2", ("D3", "F3", "Bb3", "D4")), ("Bb1", ("D3", "F3", "Bb3", "F4")), ("C2", ("E3", "G3", "C4", "E4")), ("D2", ("D3", "A3", "D4", "F4")), ("G1", ("D3", "G3", "Bb3", "G4")), ("A1", ("C#3", "G3", "A3", "E4"))]
    tune = ((0, "D5", 0.5), (0.5, "A5", 0.5), (1, "Bb5", 0.75), (1.75, "F5", 0.25), (2, "D5", 0.5), (2.5, "F5", 0.5), (3, "G5", 0.5), (3.5, "E5", 0.5), (4, "A5", 1), (5, "Bb5", 0.5), (5.5, "G5", 0.5), (6, "A5", 0.5))
    UP = 2 ** (2 / 12)

    def bar(at, low, up, tone=1.0, heavy=1.0):
        for k in range(8):
            m.add(at + k / 8, short(low * 2 * tone, 1700, 0.16), 0.34 if k in (0, 3, 6) else 0.2, pan=-0.25, room=0.2)
            m.add(at + k / 8, short(up[(3, 0, 1, 2, 3, 2, 1, 0)[k]] * 2 * tone, 3000, 0.14), 0.12, pan=0.35, room=0.3)
        for k, g in ((0, 0.8), (0.375, 0.5), (0.625, 0.36), (0.75, 0.6)):
            m.add(at + k, drum(1 if k == 0 else 0.7), g * heavy, pan=-0.1, room=0.25)
        for k in (0.25, 0.75):
            m.add(at + k, filtered(rng.standard_normal(R // 6), 1200, 8000) * np.exp(-np.arange(R // 6) / R * 30), 0.2, room=0.35)
        for x in up[:3]:
            m.add(at, brass(x * tone, 0.34, 0.012, 0.08, 3400), 0.2, room=0.4)
            m.add(at + 0.375, brass(x * tone, 0.2, 0.012, 0.06, 3400), 0.15, room=0.4)
        m.add(at, brass(low * tone, 0.5, 0.012, 0.1, 1800), 0.36, room=0.3)

    # Three times the theme in the minor, high above: as they attack, a tone up when they are hunted, and with everything at the end.
    rounds = [(f + 7 * k, tone, 1 + 0.04 * k, min(7, START["bombers"] - f - 7 * k)) for k, tone in enumerate((1.0, UP, UP * 2 ** (1 / 12), UP * UP))]
    for start, tone, heavy, till in (*rounds, (START["attack"], 1.0, 1.15, START["rainbow"] - START["attack"])):
        for i, (low, up) in enumerate(minor[: int(till)]):
            bar(start + i, hz(low), [hz(x) for x in up], tone, heavy)
        for at, note, long in tune:
            if at >= till:
                break
            m.add(start + at, strings(hz(note) * tone, long + 0.12, 0.03, 0.1, 4200), 0.13, room=0.55)
            m.add(start + at, brass(hz(note) / 2 * tone, long + 0.05, 0.03, 0.1, 3000), 0.17, pan=0.1, room=0.5)
            if heavy > 1.12:
                m.add(start + at, choir(hz(note) * tone, long + 0.15, 0.05, 0.12), 0.1, room=0.9)
                m.add(start + at, brass(hz(note), long + 0.05, 0.03, 0.1, 3800), 0.09, pan=0.2, room=0.5)
    m.add(f + 7, boom(2), 0.6, room=0.3)
    m.add(f + 14, boom(2), 0.6, room=0.3)
    m.add(f + 21, boom(2), 0.6, room=0.3)
    # The bombers: everything stops but a slow, heavy step.
    g = START["bombers"]
    stop = START["attack"] - g
    m.add(g, boom(2.6), 0.75, room=0.5)
    for k, note in ((0, "D2"), (1.25, "Eb2"), (2.5, "D2")):
        m.add(g + k, braam(hz(note), 1.5), 0.5, room=0.5)
        m.add(g + k, drum(1.5, 2), 0.7, room=0.6)
    m.add(g, strings(hz("D2"), stop, 0.05, 0.05, 500), 0.4, room=0.3)
    for x in ("D4", "Eb4", "A4"):
        m.add(g, strings(hz(x), stop, 1.6, 0.03, 3400), 0.08, room=0.5)
    for k in range(int(stop * 8)):
        m.add(g + k / 8, tick(2600 if k % 4 else 3500), 0.14 + 0.012 * k, pan=0.4, room=0.3)
        if k >= 18:
            m.add(g + k / 8, drum(0.7), 0.2 + 0.05 * (k - 18), room=0.25)
    m.add(g + stop - 1.2, riser(1.2, 500, 9000), 0.36, room=0.1)
    m.add(START["attack"], boom(2.4), 0.8, room=0.3)
    # Rain and sun: the major comes back for a moment, and the theme with it.
    w = START["rainbow"]
    long = START["aircraft"] - w
    m.add(w, boom(3), 0.5, room=0.8)
    for at, low, up in ((0, "G1", ("G3", "B3", "D4", "G4", "B4")), (long / 2, "D2", ("F#3", "A3", "D4", "F#4", "A4"))):
        m.add(w + at, strings(hz(low), long / 2 + 0.2, 0.08, 0.3, 900), 0.32, room=0.4)
        for x in up:
            m.add(w + at, strings(hz(x), long / 2 + 0.25, 0.15, 0.3, 3200), 0.09, room=0.7)
            m.add(w + at, choir(hz(x), long / 2 + 0.25, 0.2, 0.3), 0.09, room=1.0)
    for at, note, n in ((0, "D4", 0.5), (0.5, "A4", 0.5), (1, "B4", 0.5), (1.5, "F#5", 0.75), (2.25, "E5", 0.25), (2.5, "D5", 0.5)):
        for octave, g in ((1, 0.3), (0.5, 0.22)):
            m.add(w + at, brass(hz(note) * octave, n + 0.1, 0.04, 0.15, 3000), g, pan=0.1, room=0.7)
    # Two blows for two numbers, and the climb to the last.
    for at, low, up in ((START["aircraft"], "Bb1", ("Bb3", "D4", "F4", "Bb4", "D5")), (START["places"], "C2", ("C4", "E4", "G4", "C5", "E5"))):
        m.add(at, boom(1.6), 0.85, room=0.3)
        m.add(at, braam(hz(low), 2.0), 0.42, room=0.35)
        for x in up:
            m.add(at, brass(hz(x), 1.9, 0.02, 0.3, 3600), 0.16, room=0.5)
            m.add(at, choir(hz(x), 1.95, 0.05, 0.3), 0.09, room=0.8)
        for k in range(4, 16):
            m.add(at + k / 8, drum(0.7), 0.06 + 0.03 * k, room=0.25)
    e = START["flyby"]
    for x in ("A2", "E4", "A4", "C#5", "E5"):
        m.add(e, brass(hz(x), 0.75, 0.05, 0.02, 4200), 0.17, room=0.05)
    for k in range(9):
        m.add(e + k / 12, drum(0.65, 0.3), 0.3 + 0.05 * k, room=0.05)
    m.add(e - 0.4, riser(1.15, 500, 10000), 0.42, room=0.0)
    # Title.
    t = START["title"]
    left = LONG - t
    m.add(t, boom(3.0), 1.1, room=0.45)
    m.add(t, braam(hz("D2"), 2.4), 0.45, room=0.5)
    m.add(t, brass(hz("D2"), 1.6, 0.02, 0.8, 1400), 0.3, room=0.4)
    for x in ("D3", "A3", "D4", "F#4", "A4"):
        m.add(t, strings(hz(x), left, 0.04, 1.7, 3000), 0.1, room=0.7)
        m.add(t, choir(hz(x) * (1 if x[-1] != "3" else 2), left, 0.12, 1.7), 0.09, room=1.0)
    for at, low, up in ((2, "G1", ("G3", "D4", "B4")), (3, "D2", ("F#3", "D4", "A4"))):
        m.add(t + at, strings(hz(low), 1.2 if at == 2 else left - at, 0.05, 0.3 if at == 2 else 1.8, 900), 0.26, room=0.4)
        for x in up:
            m.add(t + at, brass(hz(x), 1.1 if at == 2 else left - at, 0.05, 0.2 if at == 2 else 2, 2600), 0.11, room=0.6)
    for at, note, long in ((0, "D4", 0.5), (0.5, "A4", 0.5), (1.0, "B4", 0.75), (1.75, "F#4", 0.25), (2.0, "B4", 0.5), (2.5, "D5", 0.5), (3.0, "F#5", 3.4)):
        for octave, g in ((1, 0.3), (0.5, 0.26)):
            m.add(t + at, brass(hz(note) * octave, min(long + 0.1, left - at), 0.03, 0.12 if long < 1 else 2.0, 3400), g, pan=0.1, room=0.6)
    m.add(t + 1.0, drum(1.2, 2), 0.4, room=0.7)
    m.add(t + 3.0, boom(2.8), 0.6, room=0.6)
    return m.mix(2.4)


# ---------------------------------------------------------------- what is heard in the pictures
def pass_by(t0, near, speed, gain, f0=92, side=1, seconds=None, start=None, along=0.0):
    """An engine that goes past at t0: it swells, crosses from one ear to the other, and its note falls.
    `along`: s before/after t0 that count, for engines that follow the camera instead (speed 0)."""
    begin, end = start if start else (t0 - 2.2, t0 + 2.2)
    n = int((end - begin) * R)
    t = np.arange(n) / R + begin - t0
    dist = np.sqrt(near**2 + (speed * t) ** 2)
    phase = np.cumsum(f0 * (1 - np.gradient(dist, 1 / R) / 343 if speed else 1 + 0.012 * np.sin(t * 9) + 0 * t)) / R * 2 * np.pi
    x = np.zeros(n)
    # Twelve cylinders that aren't quite the same: strong at the firing beat, rough at its halves.
    for k, a in ((0.5, 0.5), (1, 1), (1.5, 0.4), (2, 0.75), (2.5, 0.25), (3, 0.5), (4, 0.4), (5, 0.22), (6, 0.2), (8, 0.12), (11, 0.07), (15, 0.04)):
        x += a * np.sin(phase * k + 3 * k * k)
    x = np.tanh(x * 1.2) * (0.8 + 0.2 * np.sin(phase * 0.25))
    air = filtered(rng.standard_normal(n), 300, 5000, 1) * 0.8 * (near / dist) ** 0.7
    loud = (near / dist) ** 1.1 * gain
    edge = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / (0.03 * R))
    pan = np.clip(side * speed * t / dist, -1, 1) * 0.85 if speed else np.full(n, 0.25 * side)
    y = (x * 0.55 + air) * loud * edge
    return begin, np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)])


# How far the guns stand out from the other effects.
GUNS = 1.7


def guns(seconds, rate=19, far=0.0):
    n = int((seconds + 0.4) * R)
    x = np.zeros(n)
    t = np.arange(int(0.16 * R)) / R
    for at in np.arange(0, seconds, 1 / rate):
        i = int((at + rng.uniform(0, 0.008)) * R)
        shot = np.sin(2 * np.pi * np.cumsum(70 + 190 * np.exp(-t * 60)) / R) * np.exp(-t * 34) + filtered(rng.standard_normal(len(t)), 250, 5500 - 3800 * far) * np.exp(-t * 48) * 1.1
        x[i : i + len(t)] += shot[: n - i] * rng.uniform(0.75, 1)
    return np.tanh(x * 1.7) * GUNS


def blast(seconds=2.4):
    n = int(seconds * R)
    t = np.arange(n) / R
    low = filtered(rng.standard_normal(n), 28, 170) * np.exp(-t * 2.2) * 5
    mid = filtered(rng.standard_normal(n), 170, 1500) * np.exp(-t * 6) * 1.6
    bits = np.zeros(n)
    for _ in range(26):
        i = int(rng.uniform(0.05, 1.1) * R)
        k = np.arange(min(2400, n - i)) / R
        bits[i : i + len(k)] += np.sin(2 * np.pi * rng.uniform(900, 4200) * k) * np.exp(-k * rng.uniform(60, 160)) * rng.uniform(0.05, 0.22)
    return np.tanh(low + mid) * 0.9 + bits


def wind(seconds, gain=1.0):
    n = int(seconds * R)
    t = np.arange(n) / R
    gust = 0.7 + 0.3 * np.sin(t * 1.7) * np.sin(t * 0.9 + 1)
    return np.stack([filtered(rng.standard_normal(n), 120, 900, 1), filtered(rng.standard_normal(n), 120, 900, 1)]) * gust * env(n, min(0.6, seconds / 3), min(0.5, seconds / 3)) * gain


def water(seconds):
    """Spray, and drops on metal."""
    n = int(seconds * R)
    t = np.arange(n) / R
    rough = 0.6 + 0.4 * np.clip(filtered(rng.standard_normal(n), None, 9) * 45, -1, 1)
    return np.stack([filtered(rng.standard_normal(n), 900, 9000, 1), filtered(rng.standard_normal(n), 900, 9000, 1)]) * rough * env(n, 0.05, seconds * 0.6) * 0.7


def steam(seconds, near):
    """A steam engine that is nearest at `near`: puffs from the chimney, over the noise of the wheels."""
    n = int(seconds * R)
    t = np.arange(n) / R
    beat = t * 9.0
    puff = (1 - beat % 1) ** 2.4 * (0.75 + 0.25 * (np.floor(beat) % 4 == 0))
    x = filtered(rng.standard_normal(n), 90, 2200) * puff * 2.2 + filtered(rng.standard_normal(n), 50, 260) * 0.8
    loud = 1 / (1 + ((t - near) / 0.75) ** 2)
    return np.tanh(x * 1.3) * loud * env(n, 0.03, 0.05)


def whistle(seconds):
    """Three pipes together, with breath in them; the note falls as it goes by."""
    n = int(seconds * R)
    t = np.arange(n) / R
    bend = np.interp(t, (0, 0.08, 0.6, 0.85, seconds), (0.93, 1, 1, 0.93, 0.92))
    x = sum(np.sin(2 * np.pi * np.cumsum(f * bend * (1 + 0.002 * np.sin(2 * np.pi * 6 * t))) / R) for f in (587, 740, 880))
    return (x / 3 + filtered(rng.standard_normal(n), 600, 3000) * 0.25) * env(n, 0.05, 0.2)


def horn(f, seconds=0.32):
    n = int(seconds * R)
    t = np.arange(n) / R
    return np.tanh(2.5 * np.sin(2 * np.pi * f * t) + 0.8 * np.sin(4 * np.pi * f * t)) * env(n, 0.02, 0.06)


def rain(seconds):
    n = int(seconds * R)
    return np.stack([filtered(rng.standard_normal(n), 1400, 9000, 1), filtered(rng.standard_normal(n), 1400, 9000, 1)]) * env(n, 0.05, 0.1) * 0.35


def thunder(seconds=2.6):
    """A crack, and what rolls after it."""
    n = int(seconds * R)
    t = np.arange(n) / R
    roll = filtered(rng.standard_normal(n), 25, 240) * 5 * np.exp(-t * 1.3) * (0.6 + 0.4 * np.sin(t * 13 + 2 * np.sin(t * 5)))
    return np.tanh(roll * np.minimum(1, t / 0.05) + filtered(rng.standard_normal(n), 600, 7000) * np.exp(-t * 16) * 0.9)


def siren(seconds):
    n = int(seconds * R)
    t = np.arange(n) / R
    f = 250 + 260 * (0.5 - 0.5 * np.cos(2 * np.pi * np.minimum(t / 4.4, 1.1)))
    p = 2 * np.pi * np.cumsum(f) / R
    return sum(np.sin(p * k) / k for k in (1, 2, 3, 4, 5)) * env(n, 0.8, 1.2) * 0.6


def bomb(seconds):
    """Its whistle, falling."""
    n = int(seconds * R)
    t = np.arange(n) / R
    return np.sin(2 * np.pi * np.cumsum(1500 - 800 * t / seconds) / R) * (t / seconds) ** 1.5 * env(n, 0.05, 0.02)


def projector(seconds):
    """The claw that pulls the film down, eighteen times a second, dust on the sound track and a hum."""
    n = int(seconds * R)
    t = np.arange(n) / R
    x = filtered(rng.standard_normal(n), 700, 5000) * np.exp(-(t * 18 % 1) * 9) * 0.6 + filtered(rng.standard_normal(n), 2000, 9000) * 0.05 + 0.03 * np.sin(2 * np.pi * 100 * t)
    for at in rng.uniform(0, seconds - 0.02, int(seconds * 7)):
        i = int(at * R)
        x[i : i + 90] += rng.uniform(-0.8, 0.8) * np.exp(-np.arange(90) / 14)
    return x


def radio(seconds):
    """A set that opens, crackles and closes. Nobody speaks: the words are on the screen."""
    n = int(seconds * R)
    t = np.arange(n) / R
    hiss = filtered(rng.standard_normal(n), 700, 2700, 3) * (0.5 + 0.5 * (filtered(rng.standard_normal(n), None, 14) * 40 > -0.2))
    click = np.exp(-t * 300) + np.exp(-np.abs(t - seconds + 0.02) * 300)
    whistle = 0.07 * np.sin(2 * np.pi * (1250 + 60 * np.sin(t * 7)) * t)
    return np.tanh((hiss * 2 + whistle) * env(n, 0.01, 0.02) + filtered(click * rng.standard_normal(n), 500, 3200))


def effects():
    s = Track()
    s.add(0.0, wind(START["engine"] + 0.1), 0.55, room=0.2)
    # Far off, before it is seen.
    at, x = pass_by(9.4, 260, 90, 0.16, 74, start=(4.9, 8.5))
    s.add(at, two(x, high=700), 1, room=0.6)
    # Starter, coughs, and then all nine cylinders.
    e = START["engine"]
    n = int((END["engine"] - e) * R)
    t = np.arange(n) / R
    turn = np.interp(t, (0, 0.45, 0.75, 1.3, 2), (2.5, 5, 14, 60, 60)) / (2 * np.pi)
    beat = np.cumsum(turn * 4.5) / R
    whine = np.sin(2 * np.pi * np.cumsum(180 + 50 * turn) / R) * np.interp(t, (0, 0.05, 0.7, 0.9), (0, 1, 0.6, 0)) * 0.12
    stroke = (1 - beat % 1) ** 5
    cough = np.interp(t, (0, 0.3, 0.45, 0.6, 1.0, 2), (0.1, 0.15, 1, 0.7, 1, 0.9))
    run = (stroke - stroke.mean()) * filtered(rng.standard_normal(n), 60, 1700) * 3.2 + np.sin(2 * np.pi * beat) * 0.5
    s.add(e, np.tanh(run * cough * 1.6 + whine) * env(n, 0.01, 0.35), 0.5, room=0.12)
    s.add(e + 0.45, blast(0.5), 0.22, room=0.1)
    # The sky opens.
    c = START["clouds"]
    s.add(*pass_by(c + 0.16, 14, 80, 0.55, 104, 1, start=(c, END["clouds"])), room=0.15)
    s.add(c, wind(3.5), 0.9, room=0.1)
    for shot, near, off, g, f, side in (("formation", 26, 0.5, 0.34, 100, -1), ("saddle", 14, 1.3, 0.5, 106, 1), ("nuria", 17, 0.7, 0.46, 98, -1), ("sea", 15, 0.4, 0.5, 108, 1)):
        long, at = END[shot] - START[shot], START[shot]
        s.add(*pass_by(at + off, near, 42, g, f, side, start=(at - 0.05, at + long + 0.05)), room=0.2)
        s.add(at, wind(long), 0.5, room=0.1)
    # Rock on both sides gives the engines back; two towers slap.
    c, e = START["gorge"], END["gorge"]
    s.add(*pass_by(c + 1.4, 15, 110, 0.75, 110, 1, start=(c, e)), room=0.8)
    s.add(*pass_by(c + 1.75, 18, 110, 0.5, 97, -1, start=(c, e)), room=0.8)
    s.add(c, wind(e - c), 0.7, room=0.4)
    c, e = START["towers"], END["towers"]
    s.add(*pass_by(c + 0.4, 12, 60, 0.6, 104, -1, start=(c, e)), room=0.5)
    for k in (0.65, 0.95):
        s.add(c + k, filtered(rng.standard_normal(R // 3), 80, 900) * np.hanning(R // 3), 0.9, pan=0.6 if k > 0.8 else -0.6, room=0.3)
    s.add(c, wind(e - c), 0.6, room=0.2)
    # 1938, through an old loudspeaker: the projector, sirens, engines, bombs that whistle down, and a fight over the roofs.
    h, back = START["raid"], when("roofs", 1.5)
    past = Track()
    past.add(h - 0.6, siren(5.5), 0.4, pan=-0.3, room=0.8)
    for f0, side in ((58, -1), (61, 1), (63.5, -1), (59.5, 1)):
        past.add(*pass_by(h, 18, 0, 0.34, f0, side, start=(h - 0.3, END["raid"])), room=0.3)
    c, e = START["roofs"], END["roofs"]
    past.add(c + 0.3, guns(0.7, 15), 0.5, room=0.3)
    for track, gain in ((past, 1.0),):
        x = track.mix(1.4)
        k = np.arange(N) / R
        s.x += np.tanh(two(x, low=260, high=3000, steep=2) * 1.6) * 0.75 * np.interp(k, (back, back + 1), (1, 0.0))
    s.add(h, projector(back + 0.8 - h) * np.interp(np.arange(int((back + 0.8 - h) * R)) / R, (0, 0.5, back - h, back + 0.8 - h), (0, 1, 1, 0)), 0.3)
    fade = lambda x: x * np.interp(np.arange(x.shape[-1]) / R, (0, back - c, back - c + 1.0), (0.12, 0.12, 1))
    at, x = pass_by(c, 14, 0, 0.46, 88, start=(c, e))
    s.add(at, fade(x), room=0.15)
    at, x = pass_by(c, 24, 0, 0.26, 79, -1, start=(c, e))
    s.add(at, fade(x), room=0.15)
    s.add(c + 1.7, guns(1.0, 15), 0.42, room=0.3)
    # Contact.
    c = START["contact"]
    s.add(*pass_by(c, 20, 0, 0.3, 96, start=(c - 0.05, c + 3)), room=0.1)
    s.add(c + 0.25, radio(1.3), 0.2, pan=-0.3, room=0.05)
    s.add(c + 1.7, radio(0.9), 0.2, pan=-0.3, room=0.05)
    s.add(when("contact", 0.95), guns(1.0, 24, 0.7), 0.34, room=0.3)
    for k, side in ((1.3, 1), (1.45, -1), (1.6, 1)):
        s.add(*pass_by(when("contact", k), 16, 200, 0.55, 100, side, start=(c + 0.6, c + 3)), room=0.1)
    # The fight.
    c = START["chase"]
    s.add(*pass_by(c, 16, 0, 0.38, 112, start=(c, c + 2)), room=0.1)
    s.add(*pass_by(c, 16, 0, 0.26, 97, -1, start=(c, c + 2)), room=0.1)
    s.add(c, guns(0.49, 22), 0.42, room=0.2)
    s.add(when("chase", 0.75), guns(0.7, 22), 0.42, room=0.2)
    c = START["burst"]
    s.add(*pass_by(c, 14, 0, 0.42, 98, start=(c, c + 1.5)), room=0.1)
    s.add(c + 0.12, guns(1.15, 24), 0.62, room=0.15)
    # Slowly: every round is heard as it goes through the wing (RIPS in shots.ts), and then the wing goes.
    c, e = START["hit"], END["hit"]
    s.add(*pass_by(c + 0.9, 20, 30, 0.42, 46, -1, start=(c, e)), room=0.3)
    s.add(c, wind(e - c), 0.6, room=0.3)
    for k in (0.1, 0.15, 0.2, 0.26, 0.31, 0.36, 0.41, 0.46, 0.51, 0.56):
        at = when("hit", k)
        s.add(at, blast(0.35), 0.34, pan=0.3, room=0.25)
        s.add(at, tick(620 + 900 * (k * 7 % 1)), 0.5, pan=0.3, room=0.3)
    s.add(when("hit", 0.66), blast(2.6), 1.0, room=0.45)
    # Over the traffic of the Passeig de Colom.
    c, e = START["road"], END["road"]
    s.add(*pass_by(c, 14, 0, 0.42, 106, start=(c, e)), room=0.4)
    s.add(*pass_by(c, 24, 0, 0.24, 97, -1, start=(c, e)), room=0.4)
    for a, z in ((0.2, 0.8), (1.15, 1.8)):
        s.add(c + a, guns(z - a, 22), 0.42, room=0.45)
    for k, f0, side in ((0.25, 392, 0.6), (0.85, 330, -0.7), (1.0, 415, 0.3), (1.6, 349, -0.4)):
        s.add(c + k, horn(f0), 0.14, pan=side, room=0.4)
    # Fog swallows sounds.
    c, e = START["fog"], END["fog"]
    s.add(*pass_by(c, 16, 0, 0.4, 104, start=(c, e)), room=0.5)
    at, x = pass_by(c, 30, 0, 0.3, 92, -1, start=(c, e))
    s.add(at, two(x, high=900) * np.interp(np.arange(x.shape[-1]) / R, (0, 1.2, 2), (1, 0.8, 0.1)), room=0.8)
    s.add(c + 0.15, guns(0.6, 22), 0.42, room=0.6)
    c, e = START["scissors"], END["scissors"]
    for off, f0, side in ((0.35, 108, 1), (0.95, 98, -1), (1.55, 112, 1)):
        s.add(*pass_by(c + off, 14, 95, 0.5, f0, side, start=(c, e)), room=0.15)
    # Rain, and thunder on both sides of the mountain.
    s.add(c, rain(e - c), 0.5, room=0.2)
    for k, side in ((0.75, 0.4), (1.9, -0.5)):
        s.add(c + k, thunder(), 0.75, pan=side, room=0.6)
    s.add(c + 0.7, guns(0.35, 23), 0.4, pan=-0.3, room=0.2)
    s.add(c + 1.4, guns(0.45, 23), 0.42, pan=0.3, room=0.2)
    # The walls of the street give the engines back; below, somebody sounds the horn.
    c, e = START["avenue"], END["avenue"]
    s.add(*pass_by(c, 15, 0, 0.42, 104, start=(c, e)), room=0.6)
    s.add(*pass_by(c + 0.3, 24, 0, 0.24, 97, -1, start=(c, e)), room=0.6)
    for a, z in ((0.15, 0.8), (1.15, 1.8), (2.3, 2.8), (3.3, 4.1), (4.6, 5.4)):
        s.add(c + a, guns(z - a, 22), 0.42, room=0.5)
    s.add(c + 4.9, blast(1.2), 0.45, room=0.6)
    for k, f0, side in ((0.35, 392, -0.6), (0.98, 330, 0.7), (3.05, 370, 0.5), (4.3, 311, -0.7)):
        s.add(c + k, horn(f0), 0.12, pan=side, room=0.5)
    s.add(c, rain(e - c), 0.45, room=0.2)
    # By night along the train: its beat, the rails, and its whistle as they go by.
    c, e = START["train"], END["train"]
    s.add(*pass_by(c, 14, 0, 0.4, 104, -1, start=(c, e)), room=0.1)
    s.add(*pass_by(c, 26, 0, 0.24, 97, 1, start=(c, e)), room=0.1)
    s.add(c, steam(e - c, 2.4), 0.6, pan=0.45, room=0.15)
    s.add(when("train", 1.5), whistle(1.05), 0.24, pan=0.4, room=0.6)
    for a, z in ((0.2, 0.8), (1.25, 2.2)):
        s.add(when("train", a), guns((z - a) / PACE["train"], 22), 0.42, room=0.3)
    # Hunted, into the cloud: there everything goes dull.
    c, e = START["hide"], END["hide"]
    dull = lambda x: two(x, high=5200) * np.interp(np.arange(x.shape[-1]) / R, (0, 1.35, 1.75), (1, 1, 0.45))
    for near, g, f0, side in ((14, 0.44, 106, 1), (22, 0.26, 97, -1)):
        at, x = pass_by(c, near, 0, g, f0, side, start=(c, e))
        s.add(at, dull(x), room=0.1)
    s.add(c, wind(e - c), 0.7, room=0.2)
    s.add(c + 0.3, radio(1.4), 0.2, pan=-0.3, room=0.05)
    for k, long in ((0.0, 0.6), (0.95, 0.75)):
        s.add(c + k, guns(long, 20, 0.4), 0.36, pan=0.25, room=0.25)
    # Low towards the ship and over it; the torpedo goes in, runs, and strikes.
    c, e = START["torpedo"], END["torpedo"]
    s.add(*pass_by(c + 0.5, 24, 95, 0.55, 106, 1, start=(c, e)), room=0.2)
    s.add(c + 0.08, tick(700), 0.5, room=0.1)
    s.add(c + 1.0, water(0.9), 0.6, room=0.2)
    for k in (0.05, 0.3, 0.52, 0.85, 1.12, 1.4, 1.66, 1.9):
        s.add(c + k, blast(0.7), 0.16, pan=0.3 * (-1) ** int(k * 10), room=0.5)
    s.add(c + 2.1, blast(1.9), 0.95, room=0.5)
    s.add(c + 2.15, water(1.8), 1.0, room=0.4)
    # Many heavy engines, not quite together.
    c, e = START["bombers"], END["bombers"]
    for f0, side in ((61, -1), (63.5, 1), (58.7, -1), (66, 1), (60.2, 1)):
        s.add(*pass_by(c, 18, 0, 0.24, f0, side, start=(c, e)), room=0.3)
    s.add(c + 0.4, radio(2.4), 0.2, pan=-0.3, room=0.05)
    c, e = START["attack"], END["attack"]
    s.add(*pass_by(c + 1.1, 12, 120, 0.7, 112, 1, start=(c, e)), room=0.15)
    s.add(*pass_by(c + 1.3, 25, 70, 0.4, 62, -1, start=(c, e)), room=0.2)
    s.add(c + 0.1, guns(0.9, 24), 0.55, room=0.15)
    s.add(c, guns(1.7, 11, 0.7), 0.2, pan=-0.4, room=0.4)
    s.add(c + 0.95, blast(1.4), 0.5, pan=-0.3, room=0.35)
    c, e = START["melee"], END["melee"]
    for off, f0, side in ((0.3, 104, 1), (0.8, 96, -1), (1.25, 114, 1), (1.7, 100, -1), (2.2, 108, 1)):
        s.add(*pass_by(c + off, 13, 125, 0.5, f0, side, start=(c, e)), room=0.15)
    for k, long, side in ((0.1, 0.4, -0.5), (0.8, 0.5, 0.4), (1.6, 0.6, -0.2)):
        s.add(c + k, guns(long, 23, 0.2), 0.36, pan=side, room=0.25)
    s.add(c + 1.15, blast(1.2), 0.45, pan=0.4, room=0.4)
    c, e = START["bomberdown"], END["bomberdown"]
    s.add(*pass_by(c + 0.6, 22, 60, 0.45, 57, -1, start=(c, e)), room=0.25)
    s.add(c + 0.25, blast(1.4), 0.8, room=0.4)
    s.add(c + 0.8, blast(1.0), 0.45, pan=-0.3, room=0.4)
    c, e = START["rainbow"], END["rainbow"]
    s.add(*pass_by(c, 22, 0, 0.3, 84, 1, start=(c, e)), room=0.3)
    s.add(c, rain(e - c), 0.3, room=0.3)
    s.add(c + 0.2, thunder(2.6), 0.22, pan=-0.6, room=0.9)
    for shot, off in (("aircraft", 0.8), ("places", 0.2)):
        s.add(*pass_by(START[shot] + off, 20, 150, 0.45, 102, 1, start=(START[shot], END[shot])), room=0.2)
    c = START["flyby"]
    s.add(c, guns(0.42, 26, 0.3), 0.4, room=0.1)
    s.add(*pass_by(c + 0.73, 5, 150, 0.8, 122, 1, start=(c, c + 0.75)), room=0.0)
    s.add(START["title"], wind(LONG - START["title"]), 0.4, room=0.2)
    s.add(*pass_by(START["title"] + 0.1, 30, 100, 0.3, 98, 1, start=(START["title"], START["title"] + 3)), room=0.3)
    return s.mix(1.5)


def silences(x):
    """Black is quiet: also the halls."""
    t = np.arange(N) / R
    g = np.ones(N)
    for shot, floor in (("black1", 0.0), ("black3", 0.0)):
        a = START[shot]
        b = next(s["to"] for s in timeline["shots"] if s["id"] == shot)
        fade = 0.5 if shot == "black1" else 0.03
        g = np.minimum(g, np.where(t < a, 1, np.where(t < b, np.clip(1 - (t - a) / fade, floor, 1) ** 2, 1)))
    return x * g


def save(path, x):
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(R)
        w.writeframes((np.clip(x.T, -1, 1) * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "trailer.wav"
    m, s = silences(music()), silences(effects())
    m /= np.max(np.abs(m))
    # Bring both to a level, then let the blows and the guns push the music aside a little.
    level = lambda x: np.sqrt(np.mean(x[:, int(START["clouds"] * R) : int(START["title"] * R)] ** 2))
    m *= 0.16 / level(m)
    s *= 0.125 / level(s)
    # It starts as a whisper, so that the sky can open; contact holds its breath again.
    t = np.arange(N) / R
    c = START["contact"]
    quiet = np.interp(t, (0, 8.5, 11, 12.4, START["black4"], START["black4"] + 1, START["roofs"], c, c + 0.15, c + 2.4, c + 4.4, c + 4.5), (0.30, 0.42, 0.62, 1, 1, 0.7, 0.8, 1, 0.62, 0.8, 0.8, 1))
    m *= quiet
    s *= np.interp(t, (0, 8.4, 8.6, 12.4, 12.5), (0.4, 0.5, 0.8, 0.8, 1))
    push = filtered(np.abs(s).sum(0), None, 5)
    m *= 1 / (1 + 1.6 * np.clip(push - 0.12, 0, 1))
    # A little more of the middle and the top: many will hear it from a phone.
    x = np.stack([filtered(c, 26, 19000) + 0.4 * filtered(c, 900, 9000, 1) for c in m + s])
    x = np.tanh(x * 1.15)
    x *= 0.89 / np.max(np.abs(x))
    end = np.minimum(1, (N - np.arange(N)) / (0.25 * R))
    save(out, x * end)
    save(out.replace(".wav", "-music.wav"), m * 0.8)
    save(out.replace(".wav", "-effects.wav"), s * 0.8)
    for a in np.arange(0, LONG, 1.0):
        part = x[:, int(a * R) : int((a + 1) * R)]
        print(f"{a:4.0f} s  {20 * np.log10(np.sqrt(np.mean(part ** 2)) + 1e-9):6.1f} dB  peak {np.max(np.abs(part)):.2f}")
