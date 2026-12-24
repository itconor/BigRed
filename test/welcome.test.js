import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
async function run(port, dir, work) {
  const c = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(port), BIGRED_DATA: dir, BIGRED_DOCKER: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ok, no) => { c.stdout.on('data', (d) => /is running/.test(d) && ok()); c.on('exit', () => no(new Error('the server stopped'))); });
    await work(`http://localhost:${port}`);
  } finally { const gone = new Promise((r) => c.on('exit', r)); c.kill(); await gone; }
}
const where = async (u) => { const r = await fetch(`${u}/tv`, { redirect: 'manual' }); return r.headers.get('location') ?? r.status; };
const post = (u, p) => fetch(u + p, { method: 'POST', headers: { 'X-BigRed': '1' }, body: '{}' });

test('the guided setup shows until it is finished, then never again', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-'));
  await run(18431, dir, async (u) => { assert.equal(await where(u), '/welcome'); assert.equal((await fetch(`${u}/welcome`)).status, 200); });
  await run(18431, dir, async (u) => {
    assert.equal(await where(u), '/welcome', 'closing it half way brings it back');
    const r = await post(u, '/api/voice/hello'); assert.equal(r.status, 200); assert.match((await fetch(u + (await r.json()).src)).headers.get('content-type'), /audio/);
    await post(u, '/api/welcomed'); assert.equal(await where(u), 200);
  });
  await run(18431, dir, async (u) => assert.equal(await where(u), 200));
});
test('a game somebody already plays goes straight to the TV', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-'));
  fs.writeFileSync(path.join(dir, 'config.json'), '{"pin":"1234"}');
  fs.writeFileSync(path.join(dir, 'music.json'), JSON.stringify({ v: 2, root: '/music', tracks: [] }));
  await run(18432, dir, async (u) => assert.equal(await where(u), 200));
});
