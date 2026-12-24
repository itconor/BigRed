// Passes USB buzzer presses to the game server, and the server's light changes back.
//   node buzzers.js 192.168.1.50:8420
import HID from 'node-hid';
import WebSocket from 'ws';
import { Buzzers } from '../lib/buzzers.js';

const server = (process.argv[2] || process.env.BIGRED_SERVER || 'localhost:8420').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const usb = new Buzzers(HID);
let ws = null, seen = 0;
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
usb.on('press', (slot, b) => send({ t: 'usb', slot, b }));
usb.on('connected', (on) => { console.log(on ? 'Buzzers connected' : 'Buzzers unplugged'); send({ t: 'usbstate', on }); });
usb.on('problem', (m) => console.log('Buzzers:', m));
function open() {
  const s = ws = new WebSocket(`ws://${server}/live`, { handshakeTimeout: 4000 });
  s.on('open', () => { console.log(`Connected to the game at ${server}`); seen = Date.now(); send({ t: 'hello', role: 'bridge' }); send({ t: 'usbstate', on: usb.connected }); });
  s.on('ping', () => { seen = Date.now(); });
  s.on('message', (d) => { try { const m = JSON.parse(d); if (m.t === 'leds') usb.setLeds(m.v); } catch { /* ignore */ } });
  s.on('error', () => {});
  s.on('close', () => { usb.setLeds([false, false, false, false]); setTimeout(open, 1500); });
}
// The server pings every ten seconds. If that stops, the network went quietly: start again.
setInterval(() => { if (ws?.readyState === 1 && Date.now() - seen > 25000) ws.terminate(); }, 5000);
console.log(`Looking for the game at ${server}`);
usb.start(); open();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { usb.setLeds([false, false, false, false]); usb.stop(); process.exit(0); });
