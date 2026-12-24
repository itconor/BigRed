const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bigRedApp', { setup: () => ipcRenderer.send('setup'), full: () => ipcRenderer.send('full'), help: () => ipcRenderer.send('help'), openPacks: () => ipcRenderer.send('packs'), pickFolder: (kind) => ipcRenderer.invoke('folder', kind) });
