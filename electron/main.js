'use strict';

const path = require('path');
const { app, BrowserWindow, shell, session, ipcMain, clipboard } = require('electron');
const { startServer } = require('../server/index');

let mainWindow = null;
let localServer = null;

// Improve Linux desktop integration & hardware video playback
app.setName('Musicly');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder');
}

async function createWindow() {
  const started = await startServer(0);
  localServer = started.server;

  // Ensure YouTube IFrame embed requests carry a valid http://127.0.0.1 Referer
  // (prevents YouTube Error 153 inside Electron desktop windows).
  const appOrigin = `http://127.0.0.1:${started.port}/`;
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://www.youtube.com/*',
        'https://www.youtube-nocookie.com/*',
        'https://*.googlevideo.com/*',
      ],
    },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      if (!headers.Referer || headers.Referer.startsWith('file://')) {
        headers.Referer = appOrigin;
      }
      callback({ requestHeaders: headers });
    }
  );

  const iconPath = path.join(__dirname, '..', 'renderer', 'assets', 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 820,
    minHeight: 660,
    title: 'Musicly',
    icon: iconPath,
    backgroundColor: '#0F172A',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Open external links in the user's default Linux browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost')) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(started.url);
}

ipcMain.handle('clipboard:readText', () => {
  return clipboard.readText();
});

app.whenReady().then(() => {
  createWindow().catch((err) => {
    console.error('Failed to start Musicly window:', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (localServer) {
    localServer.close();
    localServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
