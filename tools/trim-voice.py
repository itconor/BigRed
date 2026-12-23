#!/usr/bin/env python3
"""Trims the breath ElevenLabs leaves at the end of host lines. Needs ffmpeg and numpy.

  python3 tools/trim-voice.py [voice folder]

Originals go to data/voice/untrimmed and are always what gets trimmed, so it's safe to run again after making new lines.
"""
import os, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'data/voice'; SRC = ROOT / 'eleven'; KEEP = ROOT / 'untrimmed'
SR = 22050; HOP = 220; WIN = 512
QUIET = -23      # breath sits about 30 dB under his voice; "s" and "t" sit above this
GAP = 0.13       # a sound after a longer gap than this, at the very end, is a breath and not a last "t"
HOLD, FADE = 0.07, 0.07

def gasp(x, n):
    """Where a loud breath in starts: his voice stops, the level dips, then a dull hiss swells to the end of the file."""
    fr = np.fft.rfftfreq(WIN, 1 / SR); db = np.zeros(n); tone = np.zeros(n); pitch = np.zeros(n); k = max(0, n - 75)
    for i in range(n):
        w = x[i * HOP:i * HOP + WIN]; db[i] = 20 * np.log10(np.sqrt((w ** 2).mean()) + 1e-6)
        if i < k: continue
        w = (w - w.mean()) * np.hanning(WIN); P = abs(np.fft.rfft(w)) ** 2; tone[i] = (P * fr).sum() / (P.sum() + 1e-12)
        a = np.fft.irfft(abs(np.fft.rfft(w, 1024)) ** 2); pitch[i] = a[SR // 320:SR // 65].max() / (a[0] + 1e-9)
    db -= np.percentile(db, 95); lev = np.convolve(np.pad(db, 1, 'edge'), np.ones(3) / 3, 'valid')
    voiced = [i for i in range(k + 1, n - 1) if np.median(pitch[i - 1:i + 2]) > 0.45 and db[i] > -20]
    a = (voiced[-1] if voiced else k) + 1
    if n - a < 12: return None
    m = a + int(np.argmin(lev[a:n - 8])); after = lev[m:]
    if after.max() - lev[m] >= 3 and after.max() > -26 and tone[m + 3:].mean() < 6000 and (n - m > 20 or lev[-3:].max() > after.max() - 14):
        cut = m
        # A sudden jump is a last "t" or "k", which breath never does: keep it, and cut after it.
        jump = [i for i in range(m, n - 12) if db[i] < -27 and db[i + 2] - db[i] > 9]
        while len(jump) > 1 and jump[-1] - jump[0] > 3: jump.pop()
        if jump: b = jump[-1] + 2; cut = b + 4 + int(np.argmin(lev[b + 4:b + 12])) if b + 5 < n else n
    else:                                            # a last "s" running straight into the breath
        hiss = [i for i in range(a, n - 8) if np.median(tone[i - 1:i + 2]) > 6000]
        if not hiss or lev[-3:].max() < -23 or tone[hiss[-1] + 2:].mean() > 5600: return None
        cut = hiss[-1] + 1
    return (cut * HOP + WIN / 2) / SR

def end_of_speech(f):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)
    n = (len(x) - WIN) // HOP
    if n < 20: return None, len(x) / SR, False
    g = gasp(x, n)
    if g: return g, len(x) / SR, True
    db = np.array([20 * np.log10(np.sqrt((x[i * HOP:i * HOP + WIN] ** 2).mean()) + 1e-6) for i in range(n)]); db -= np.percentile(db, 95)
    runs = []
    for i in np.nonzero(db > QUIET)[0]:
        if runs and i - runs[-1][1] <= 2: runs[-1][1] = i
        else: runs.append([i, i])
    # Drop trailing gasps: after a gap, never properly loud.
    while len(runs) > 1 and (runs[-1][0] - runs[-2][1]) * HOP / SR > GAP and db[runs[-1][0]:runs[-1][1] + 1].max() < -13: runs.pop()
    return (runs[-1][1] * HOP + WIN) / SR, len(x) / SR, False

def trim(f):
    old = KEEP / f.relative_to(SRC)
    if old.exists(): return 0
    end, dur, loud = end_of_speech(f)
    # A loud gasp starts right at the cut, so there's no room to linger.
    hold, fade = (0, 0.04) if loud else (HOLD, FADE)
    if end is None or dur - end < hold + fade + 0.04: return 0
    stop = end + hold + fade; fd, tmp = tempfile.mkstemp(suffix='.mp3')   # not beside the clips: iCloud makes duplicates of files that come and go; os.close(fd)
    try:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-t', f'{stop:.3f}', '-af', f'afade=t=out:st={end + hold:.3f}:d={fade}', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', tmp], check=True)
        old.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(f, old); f.write_bytes(Path(tmp).read_bytes())
    finally: os.unlink(tmp)
    return dur - stop

files = sorted(f for f in SRC.glob('*/*.mp3') if ' ' not in f.name)
with ThreadPoolExecutor(6) as ex: cut = [c for c in ex.map(trim, files) if c]
print(f'{len(cut)} of {len(files)} trimmed' + (f', {sum(cut) / len(cut):.2f} s each on average, {max(cut):.2f} s at most' if cut else ''))
