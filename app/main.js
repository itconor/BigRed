// Big Red as a desktop app: runs the game server out of sight and shows the TV screen.
import { app, BrowserWindow, Menu, dialog, ipcMain, powerSaveBlocker, session, shell } from 'electron';
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), GAME = app.isPackaged ? path.join(process.resourcesPath, 'game') : process.env.BIGRED_GAME ?? path.join(HERE, '..');
const FIRST = 8420, LAST = 8430;
if (process.env.BIGRED_PROFILE) app.setPath('userData', process.env.BIGRED_PROFILE);   // for tests
const DATA = path.join(app.getPath('userData'), 'game'), PACKS = path.join(DATA, 'packs'), LOG = path.join(app.getPath('userData'), 'log.txt');
let tv = null, setup = null, server = null, port = 0, quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (tv) { if (tv.isMinimized()) tv.restore(); tv.focus(); } });
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.whenReady().then(start);
}

async function start() {
  fs.mkdirSync(PACKS, { recursive: true });
  const how = path.join(PACKS, 'How to add questions.md');
  if (!fs.existsSync(how)) fs.writeFileSync(how, 'Make a text file here ending in .txt, with one question on each line:\r\n\r\nCategory | Question | Right answer | Wrong | Wrong | Wrong\r\n\r\nThen press "Reload question packs" in Setup.\r\n');
  fs.writeFileSync(LOG, `Big Red ${app.getVersion()} on ${process.platform} ${process.arch}\n`);
  session.defaultSession.setPermissionRequestHandler((_w, what, ok) => ok(what === 'fullscreen'));
  menu();
  for (port = FIRST; port <= LAST; port++) {
    const r = await serve(port);
    if (r === 'ready') break;
    if (r !== 'busy') return failed('The game could not start.');
  }
  if (port > LAST) return failed(`Something else is using ports ${FIRST} to ${LAST}.`);
  powerSaveBlocker.start('prevent-display-sleep');
  tv = page('/tv', { width: 1280, height: 760, minWidth: 720, minHeight: 440, backgroundColor: '#1a0b33', title: 'Big Red' });
  tv.on('closed', () => { tv = null; app.quit(); });
}

function serve(p) {
  return new Promise((done) => {
    const out = fs.openSync(LOG, 'a');
    const c = fork(path.join(GAME, 'server.js'), [], { cwd: DATA, execPath: process.execPath, stdio: ['ignore', out, out, 'ipc'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', BIGRED_APP: '1', BIGRED_DATA: DATA, PORT: String(p) } });
    fs.closeSync(out);
    let answer = null;
    c.on('message', (m) => { if (m.t === 'ready') { server = c; done(answer = 'ready'); } else if (m.t === 'busy') done(answer = 'busy'); });
    c.on('error', () => done(answer = 'failed'));
    c.on('exit', () => { if (!answer) return done('failed'); if (answer === 'ready' && !quitting) failed('The game stopped unexpectedly.'); });
  });
}

function failed(why) {
  quitting = true;
  const n = dialog.showMessageBoxSync({ type: 'error', title: 'Big Red', message: why, detail: `Try opening Big Red again. If it keeps happening, the details are in:\n${LOG}`, buttons: ['Close', 'Show the details'] });
  if (n === 1) shell.showItemInFolder(LOG);
  app.quit();
}

const home = () => `http://localhost:${port}`;
function page(where, opts) {
  const w = new BrowserWindow({ ...opts, show: false, webPreferences: { preload: path.join(HERE, 'preload.cjs'), backgroundThrottling: false } });
  w.once('ready-to-show', () => w.show());
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(`${home()}/`)) { if (new URL(url).pathname === '/tv' && w !== tv) { e.preventDefault(); tv?.focus(); w.close(); } return; }
    e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url);
  });
  w.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && k.key === 'Escape' && w.isFullScreen()) { w.setFullScreen(false); e.preventDefault(); } });
  w.loadURL(home() + where);
  return w;
}
function openSetup() {
  if (!port) return;
  if (setup) return setup.focus();
  if (tv?.isFullScreen()) tv.setFullScreen(false);
  setup = page('/setup', { width: 860, height: 820, title: 'Big Red setup', autoHideMenuBar: true });
  setup.on('closed', () => { setup = null; });
}
const full = () => tv?.setFullScreen(!tv.isFullScreen());
async function help() {
  const url = await new Promise((done) => { const t = setTimeout(() => done(''), 2000); server?.on('message', function on(m) { if (m.t === 'url') { clearTimeout(t); server.off('message', on); done(m.url); } }); server?.send({ t: 'url' }); });
  const wall = process.platform === 'win32'
    ? 'If Windows asked about Big Red and you pressed Cancel: open the Start menu, type "Allow an app through Windows Firewall", and tick both boxes beside Big Red.'
    : 'If your Mac asked whether Big Red can accept connections, the answer needs to be Allow: System Settings, Network, Firewall, Options.';
  dialog.showMessageBox(tv, { type: 'info', title: 'Phones can’t join?', message: 'Getting phones to join',
    detail: `1. Put each phone on the same Wi-Fi as this computer. Mobile data and guest Wi-Fi won’t work.\n\n2. Scan the code on the screen, or type this into the phone’s browser:\n${url}\n\n3. ${wall}`, buttons: ['OK'] });
}
function menu() {
  const mac = process.platform === 'darwin', L = [];
  if (mac) L.push({ label: 'Big Red', submenu: [{ role: 'about' }, { type: 'separator' }, { label: 'Setup…', accelerator: 'Cmd+,', click: openSetup }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] });
  L.push({ label: 'Game', submenu: [...(mac ? [] : [{ label: 'Setup…', accelerator: 'Ctrl+,', click: openSetup }]), { label: 'Full screen', accelerator: mac ? 'Ctrl+Cmd+F' : 'F11', click: full }, { label: 'Your question packs', click: () => shell.openPath(PACKS) }, ...(mac ? [] : [{ type: 'separator' }, { role: 'quit' }])] });
  L.push({ role: 'editMenu' });
  L.push({ role: 'help', submenu: [{ label: 'Phones can’t join?', click: help }, { label: 'Big Red on GitHub', click: () => shell.openExternal('https://github.com/itconor/BigRed') }, { label: 'Licences', click: () => shell.openPath(path.join(GAME, 'LICENCES.txt')) }] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(L));
}

ipcMain.on('setup', openSetup); ipcMain.on('full', full); ipcMain.on('help', help); ipcMain.on('packs', () => shell.openPath(PACKS));
ipcMain.handle('folder', async (e, kind) => (await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory'], defaultPath: app.getPath(kind === 'music' ? 'music' : 'videos'),
  buttonLabel: 'Use this folder', message: { music: 'Choose your music folder', film: 'Choose your films folder', tv: 'Choose your TV shows folder' }[kind] })).filePaths[0] ?? null);
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { quitting = true; if (server?.connected) { server.send({ t: 'quit' }); const c = server; setTimeout(() => c.kill(), 1500).unref(); } });
