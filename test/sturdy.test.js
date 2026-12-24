import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

test('odd addresses and nonsense messages never stop the home game', async () => {
  const port = 18441, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-'));
  const c = spawn(process.execPath, ['server.js'], { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, PORT: String(port), BIGRED_DATA: dir, BIGRED_DOCKER: '' }, stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    await new Promise((ok, no) => { c.stdout.on('data', (d) => /is running/.test(d) && ok()); c.on('exit', () => no(new Error('the server stopped'))); });
    const raw = (first) => new Promise((done) => { let s = ''; const k = net.connect(port, '127.0.0.1', () => k.write(`${first}\r\nHost: localhost\r\nConnection: close\r\n\r\n`)); k.on('data', (d) => { s += d; }); k.on('close', () => done(s)); k.on('error', () => done(s)); });
    assert.match(await raw('GET // HTTP/1.1'), /^HTTP\/1\.1 400/);
    for (const u of ['http://[', '/%', '/\\\\', '/api/%']) await raw(`GET ${u} HTTP/1.1`);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/live`); let last = null; ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'state') last = m; });
    await new Promise((ok) => ws.on('open', ok)); const say = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)), bad = { toString: 1, valueOf: 1 };
    say({ t: 'hello', role: 'play', key: '0123456789abcdef0123' }); say({ t: 'join', name: bad }); say({ t: 'name', name: bad });
    for (const m of ['{', '[]', 'null', { t: 'press', b: bad, qn: 1 }, { t: 'control', do: 'length', value: 'constructor' }, { t: 'control', do: 'picker', value: bad }, { t: 'control', do: 'rename', id: bad, name: bad }, { t: 'control', do: 'remove', id: bad }]) say(m);
    say({ t: 'name', name: 'Janet' }); say({ t: 'control', do: 'start' });
    for (let i = 0; i < 50 && last?.phase !== 'intro'; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(last.phase, 'intro'); assert.equal(last.players[0].name, 'Janet'); assert.equal(c.exitCode, null); ws.close();
  } finally { if (c.exitCode === null) { const gone = new Promise((r) => c.on('exit', r)); c.kill(); await gone; } }
});
