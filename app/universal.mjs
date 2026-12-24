// Joins the two Mac folders from stage.mjs into one that runs on Apple and Intel chips.
//   node universal.mjs <folder>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const base = path.resolve(process.argv[2]), out = path.join(base, 'darwin-universal'), nm = (a) => path.join(base, `darwin-${a}`, 'game/node_modules');
if (fs.existsSync(out)) throw new Error(`${out} is already there. Use a new folder.`);
fs.cpSync(path.join(base, 'darwin-arm64'), out, { recursive: true, verbatimSymlinks: true });
for (const dir of ['onnxruntime-node/bin/napi-v3/darwin/x64', '@img/sharp-darwin-x64', '@img/sharp-libvips-darwin-x64', 'node-hid/prebuilds/HID-darwin-x64']) fs.cpSync(path.join(nm('x64'), dir), path.join(nm('universal'), dir), { recursive: true });
const ff = 'ffmpeg-static/ffmpeg';
execFileSync('lipo', ['-create', path.join(nm('arm64'), ff), path.join(nm('x64'), ff), '-output', path.join(nm('universal'), ff)]);
console.log(`Ready: ${out}`);
