#!/usr/bin/env python3
"""Cuts short clips from the films and shows in library/*.txt.

  python3 tools/make-clips.py --films /movies --tv /tv                      (files on this machine)
  python3 tools/make-clips.py --host user@server --films /movies --tv /tv   (files on another machine, read over ssh)

Safe to stop and run again: only what is missing gets made.
"""
import argparse, concurrent.futures as cf, json, os, random, re, shlex, subprocess, tempfile, threading
from pathlib import Path
HERE = Path(__file__).resolve().parent.parent
a = argparse.ArgumentParser(); a.add_argument('--host'); a.add_argument('--films'); a.add_argument('--tv'); a.add_argument('--out', default=str(HERE / 'data/clips'))
a.add_argument('--each', type=int, default=2); a.add_argument('--each-show', type=int, default=4); a.add_argument('--secs', type=int, default=12)
a.add_argument('--jobs', type=int, default=3); a.add_argument('--only', help='only titles containing this'); a.add_argument('--ctl', default='/tmp/bigred-ssh-%C')
A = a.parse_args(); OUT = Path(A.out); OUT.mkdir(parents=True, exist_ok=True); INDEX = OUT / 'index.json'; lock = threading.Lock()
index = json.loads(INDEX.read_text()) if INDEX.exists() else []
binned = set(json.loads((OUT / 'binned.json').read_text())) if (OUT / 'binned.json').exists() else set()
VIDEO = ('.mkv', '.mp4', '.avi', '.m4v')

def run(cmd, **k):
    if A.host: cmd = ['ssh', '-n', '-o', 'BatchMode=yes', '-o', 'ControlMaster=auto', '-o', f'ControlPath={A.ctl}', '-o', 'ControlPersist=60', A.host, ' '.join(shlex.quote(c) for c in cmd)]
    return subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, **k)

def save(entry):
    with lock:
        index.append(entry); t = INDEX.with_suffix('.tmp'); t.write_text(json.dumps(index, ensure_ascii=False, indent=0)); os.replace(t, INDEX)

def rows(name, root, kind):
    if not root: return
    for l in (HERE / 'library' / name).read_text().splitlines():
        if not l.strip() or l.startswith('#'): continue
        folder, cats, cert, series, shown = (l.split('|') + [''] * 5)[:5]
        if A.only and A.only.lower() not in folder.lower(): continue
        y = re.search(r'\((\d{4})\)$', folder)
        yield dict(kind=kind, path=f'{root}/{folder}', folder=folder, topics=cats.split(','), cert=cert, series=series or folder, title=shown or re.sub(r' \(\d*\)$', '', folder), year=int(y[1]) if y and kind == 'film' else None)

def good(f):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(f), '-vf', 'blackdetect=d=1:pix_th=0.12,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    dark = sum(float(x) for x in re.findall(r'black_duration:([\d.]+)', r)); lum = [float(x) for x in re.findall(r'YAVG=([\d.]+)', r)]
    vol = re.search(r'mean_volume: (-?[\d.]+)', r); dur = re.search(r'Duration: 0+:0+:([\d.]+)', r)
    return bool(dur and float(dur[1]) > A.secs - 1.5 and dark < 1.5 and lum and sum(lum) / len(lum) > 34 and vol and float(vol[1]) > -45)

def make(e):
    n = A.each if e['kind'] == 'film' else A.each_show
    have = [x for x in index if x['folder'] == e['folder'] and x['kind'] == e['kind']]
    if len(have) >= n: return f"have  {e['title']}"
    ls = run(['find', e['path'], '-type', 'f', '-size', '+40M']); files = [f for f in ls.stdout.decode('utf8', 'surrogateescape').splitlines() if f.lower().endswith(VIDEO) and not re.search(r'(?i)sample|trailer|featurette|/extras', f)]
    if not files: return f"NONE  {e['title']}"
    if e['kind'] == 'film': files = [max(files, key=len)]
    rnd = random.Random(e['folder'] + str(len(have))); made = 0; tries = 0
    while made < n - len(have) and tries < 5 * n:
        tries += 1; f = rnd.choice(files)
        p = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=index,codec_type,color_transfer:stream_tags=language:stream_disposition=comment', '-of', 'json', f])
        try: d = json.loads(p.stdout); dur = float(d['format']['duration'])
        except Exception: continue
        v = next((s for s in d['streams'] if s['codec_type'] == 'video'), None)
        au = [s for s in d['streams'] if s['codec_type'] == 'audio' and not s.get('disposition', {}).get('comment')]
        if not v or not au: continue
        s = next((x for x in au if x.get('tags', {}).get('language') in ('eng', 'en')), None)
        if not s:
            if all(x.get('tags', {}).get('language', 'und') not in ('und', '') for x in au): return f"NOT ENGLISH  {e['title']}"
            s = au[0]
        # Skip the start (titles) and the end (spoilers and credits).
        at = dur * rnd.uniform(0.13, 0.72)
        vf = 'scale=-2:720'
        if v.get('color_transfer') in ('smpte2084', 'arib-std-b67'): vf = 'scale=-2:720,zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv'
        r = run(['nice', '-n', '19', 'ffmpeg', '-v', 'error', '-threads', '3', '-ss', f'{at:.1f}', '-i', f, '-t', str(A.secs), '-map', f"0:{v['index']}", '-map', f"0:{s['index']}", '-sn', '-vf', vf + ',format=yuv420p', '-c:v', 'libx264', '-threads', '3', '-preset', 'veryfast', '-crf', '24',
                 '-af', 'loudnorm=I=-18', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '128k', '-map_metadata', '-1', '-map_chapters', '-1', '-f', 'matroska', 'pipe:1'], timeout=180)
        if r.returncode or len(r.stdout) < 100000: print('  problem', e['title'], r.stderr.decode(errors='replace')[:160], flush=True); continue
        name = f'{random.getrandbits(48):012x}.mp4'
        with tempfile.TemporaryDirectory(dir=OUT) as t:
            raw = Path(t) / 'a.mkv'; raw.write_bytes(r.stdout); fin = Path(t) / 'a.mp4'
            if subprocess.run(['ffmpeg', '-v', 'error', '-i', raw, '-c', 'copy', '-map_metadata', '-1', '-movflags', '+faststart', fin]).returncode or not good(fin): continue
            os.replace(fin, OUT / name)
        save({**{k: e[k] for k in ('kind', 'folder', 'topics', 'cert', 'series', 'title', 'year')}, 'file': name, 'from': os.path.basename(f), 'at': round(at)}); made += 1
    return f"{'made ' if made else 'FAIL '} {e['title']} ({len(have) + made})"

todo = [*rows('films.txt', A.films, 'film'), *rows('shows.txt', A.tv, 'tv')]
def safe(e):
    try: return make(e)
    except Exception as x: return f"FAIL  {e['title']}: {x!r}"
with cf.ThreadPoolExecutor(A.jobs) as ex:
    for i, r in enumerate(ex.map(safe, todo), 1): print(f'{i}/{len(todo)} {r}', flush=True)
print('clips:', len(index))
