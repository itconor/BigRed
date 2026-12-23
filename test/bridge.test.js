import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const root = path.join(import.meta.dirname, '..');
test('buzzers on another machine: join, lights, and losing the link', { timeout: 20000 }, async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-b-')); fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ voice: { mode: 'off' } }));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: port, BIGRED_DATA: data, BIGRED_URL: 'http://quiz.test/' }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('is running') && r()));
  const open = async (role) => { const w = new WebSocket(`ws://127.0.0.1:${port}/live`); w.got = []; w.on('message', (d) => w.got.push(JSON.parse(d))); await new Promise((r) => w.on('open', r)); w.tell = (m) => w.send(JSON.stringify(m)); w.tell({ t: 'hello', role }); return w; };
  const until = async (f) => { for (let i = 0; i < 100; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } assert.fail(`gave up waiting: ${f}`); };
  const tv = await open('tv'), br = await open('bridge'); const last = () => tv.got.filter((m) => m.t === 'state').at(-1);
  await until(() => last()?.url === 'http://quiz.test/');
  assert.ok(tv.got.some((m) => m.t === 'build' && m.v.length === 10));
  br.tell({ t: 'usb', slot: 1, b: 'red' }); br.tell({ t: 'usbstate', on: true });
  await until(() => last().usb); assert.equal(last().players.length, 0, 'presses before the buzzers are announced are ignored');
  br.tell({ t: 'usb', slot: 1, b: 'red' }); await until(() => last().players[0]?.slot === 1);
  br.tell({ t: 'usb', slot: 1, b: 'red' }); await until(() => br.got.at(-1)?.v?.[1] === true);
  br.close(); await until(() => last().players[0].connected === false && !last().usb);
});
