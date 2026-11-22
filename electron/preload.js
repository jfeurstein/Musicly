'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('musiclyDesktop', {
  isElectron: true,
  platform: process.platform,
  version: '1.0.0',
  readClipboardText: () => ipcRenderer.invoke('clipboard:readText'),
});
