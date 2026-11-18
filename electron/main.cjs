const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let currentUnreadCount = 0;

function createTrayIcon(hasUnread) {
  const logoCandidates = [
    path.join(__dirname, '../dist/brand-logo.png'),
    path.join(__dirname, '../public/brand-logo.png'),
  ];
  for (const candidate of logoCandidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate).resize({ width: 18, height: 18 });
      if (!img.isEmpty()) return img;
    }
  }

  // Fallback PNG 16x16 gerado em memória (roxo normal / vermelho com não lidas)
  const fallbackDataUrl = hasUnread
    ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWklEQVQ4T2NkoBAwUqifYdQAhtEwYNQApg8fPvwH4v9A/B+I/zMwMPxH5hNTj80QBiwG/Afif2Q+MRswGsJoGDAaBowGQ2kYMBqG0jB4B0YNoE4YMOoBAwAAv50f0d7B0v4AAAAASUVORK5CYII='
    : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWklEQVQ4T2NkoBAwUqifYdQAhtEwYNQApvcXzv0H4v9A/B+I/zMwMPxH5hNTj80QBiwG/Afif2Q+MRswGsJoGDAaBowGQ2kYMBqG0jB4B0YNoE4YMOoBAwAA9tMf0T9a1W0AAAAASUVORK5CYII=';
  return nativeImage.createFromDataURL(fallbackDataUrl);
}

function updateTrayMenu() {
  if (!tray) return;
  const label =
    currentUnreadCount > 0
      ? `Meu Discord (${currentUnreadCount} não lida${currentUnreadCount > 1 ? 's' : ''})`
      : 'Meu Discord';

  tray.setToolTip(label);
  tray.setImage(createTrayIcon(currentUnreadCount > 0));

  const contextMenu = Menu.buildFromTemplate([
    {
      label:
        currentUnreadCount > 0
          ? `Abrir Meu Discord (${currentUnreadCount})`
          : 'Abrir Meu Discord',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Sair completamente',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 420,
    minHeight: 600,
    backgroundColor: '#313338',
    title: 'Meu Discord',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else if (!app.isPackaged) {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Mantém a aplicação na bandeja do sistema ao fechar a janela
  mainWindow.on('close', event => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

app.whenReady().then(() => {
  tray = new Tray(createTrayIcon(false));
  updateTrayMenu();

  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
    }
  });

  createWindow();

  app.on('activate', () => {
    if (mainWindow) {
      mainWindow.show();
    } else {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

ipcMain.on('set-unread-count', (_event, count) => {
  currentUnreadCount = Math.max(0, Number(count) || 0);
  if (typeof app.setBadgeCount === 'function') {
    app.setBadgeCount(currentUnreadCount);
  }
  updateTrayMenu();
});