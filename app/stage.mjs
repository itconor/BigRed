// Gathers the game and its parts for one system, ready for the installer.
//   node stage.mjs <darwin|win32> <arm64|x64> <folder>
// Only committed files go in, so nothing private on this computer can.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [os, cpu, base] = process.argv.slice(2), root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!['darwin', 'win32'].includes(os) || !['arm64', 'x64'].includes(cpu) || !base) throw new Error('node stage.mjs <darwin|win32> <arm64|x64> <folder>');
const out = path.resolve(base, `${os}-${cpu}`), game = path.join(out, 'game');
if (fs.existsSync(out)) throw new Error(`${out} is already there. Use a new folder.`);
fs.mkdirSync(game, { recursive: true });
const tar = path.join(out, 'game.tar');
execFileSync('git', ['-C', root, 'archive', '-o', tar, 'HEAD', 'server.js', 'package.json', 'package-lock.json', 'LICENSE', 'lib', 'public', 'packs', 'host', 'library', 'voice']);
execFileSync('tar', ['-xf', tar, '-C', game]); fs.unlinkSync(tar);
execFileSync('npm', ['ci', '--omit=dev', `--os=${os}`, `--cpu=${cpu}`, '--no-audit', '--no-fund'], { cwd: game, stdio: 'inherit', shell: process.platform === 'win32',
  env: { ...process.env, npm_config_platform: os, npm_config_arch: cpu, ONNXRUNTIME_NODE_INSTALL_CUDA: 'skip' } });

// Leave out what this system can't use. It's more than half of the download.
const nm = path.join(game, 'node_modules'), drop = (p) => fs.rmSync(path.join(nm, p), { recursive: true, force: true });
const keepOnly = (dir, want) => { for (const f of fs.readdirSync(path.join(nm, dir))) if (!want(f)) drop(path.join(dir, f)); };
drop('onnxruntime-web'); drop('three/examples'); drop('three/src');
const onnx = 'onnxruntime-node/bin/napi-v3'; keepOnly(onnx, (f) => f === os); keepOnly(`${onnx}/${os}`, (f) => f === cpu);
keepOnly('node-hid/prebuilds', (f) => f.includes(os) && f.includes(cpu));
keepOnly('@huggingface/transformers/dist', (f) => f === 'transformers.node.mjs');
for (const f of fs.readdirSync(nm, { recursive: true })) if (/\.(map|d\.ts|d\.mts|d\.cts|md)$/i.test(f) && !/licen|ffmpeg/i.test(f)) fs.rmSync(path.join(nm, f), { force: true });
const ff = path.join(nm, 'ffmpeg-static', os === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'); if (!fs.existsSync(ff)) throw new Error('FFmpeg is missing');

// Everybody else's licence, in one file.
let text = `Big Red is under the MIT licence:\n\n${fs.readFileSync(path.join(game, 'LICENSE'), 'utf8')}\n
FFmpeg (GPL version 3 or later) is included as a separate program, unchanged. Its licence is below.
Source code: https://ffmpeg.org/download.html, and for this exact build: https://github.com/eugeneware/ffmpeg-static/releases
The spare voice uses phonemizer, which contains eSpeak NG (GPL version 3 or later).
Source code: https://github.com/espeak-ng/espeak-ng and https://github.com/xenova/phonemizer.js
Pictures in setup tools use libvips (LGPL version 3 or later). Source code: https://github.com/libvips/libvips and https://github.com/lovell/sharp-libvips
Full source code for Big Red, including how this app is put together: https://github.com/itconor/BigRed\n`;
for (const dir of fs.readdirSync(nm).flatMap((d) => (d.startsWith('@') ? fs.readdirSync(path.join(nm, d)).map((x) => `${d}/${x}`) : [d])).sort()) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(nm, dir, 'package.json'), 'utf8')); } catch { continue; }
  const files = fs.readdirSync(path.join(nm, dir)).filter((f) => /licen[cs]e|^copying|^notice/i.test(f) && fs.statSync(path.join(nm, dir, f)).isFile());
  text += `\n\n${'='.repeat(70)}\n${j.name} ${j.version} (${typeof j.license === 'string' ? j.license : 'see below'})\n${files.map((f) => fs.readFileSync(path.join(nm, dir, f), 'utf8')).join('\n')}`;
}
fs.writeFileSync(path.join(game, 'LICENCES.txt'), text);
console.log(`Ready: ${out}`);
