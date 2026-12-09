const { app, BrowserWindow, desktopCapturer, dialog, session, shell, screen } = require('electron');

const DEFAULT_APP_URL = 'https://mensagens-8683c.web.app/';
const APP_URL = process.env.MYDISCORD_APP_URL || DEFAULT_APP_URL;
const APP_ORIGIN = new URL(APP_URL).origin;
const ALLOWED_PERMISSIONS = new Set(['media', 'notifications', 'display-capture']);
let mainWindow;

function isTrustedOrigin(value) {
  try { return new URL(value).origin === APP_ORIGIN; }
  catch { return false; }
}

function isAuthenticationUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (
      url.hostname === 'accounts.google.com' ||
      url.hostname === 'google.com' || url.hostname.endsWith('.google.com') ||
      url.hostname === 'firebaseapp.com' || url.hostname.endsWith('.firebaseapp.com') ||
      url.hostname === 'web.app' || url.hostname.endsWith('.web.app')
    );
  } catch { return false; }
}

function configurePermissions() {
  const appSession = session.defaultSession;
  appSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    isTrustedOrigin(requestingOrigin) && ALLOWED_PERMISSIONS.has(permission)
  );
  appSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(isTrustedOrigin(details.requestingUrl) && ALLOWED_PERMISSIONS.has(permission));
  });

  appSession.setDisplayMediaRequestHandler(async (request, callback) => {
    if (!isTrustedOrigin(request.securityOrigin) || !mainWindow || mainWindow.isDestroyed()) {
      callback(null);
      return;
    }

    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 1, height: 1 },
      });
      if (!sources.length) {
        callback(null);
        return;
      }

      const labels = sources.map(source => source.name).concat('Cancelar');
      const choice = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        title: 'Compartilhar tela',
        message: 'Escolha a tela ou janela que deseja compartilhar:',
        buttons: labels,
        cancelId: labels.length - 1,
        defaultId: 0,
        noLink: true,
      });
      const source = sources[choice.response];
      if (!source) {
        callback(null);
        return;
      }

      // Electron supports system-audio loopback for display capture on Windows.
      callback({
        video: source,
        ...(request.audioRequested && process.platform === 'win32' ? { audio: 'loopback' } : {}),
      });
    } catch {
      callback(null);
    }
  }, { useSystemPicker: process.platform === 'darwin' });
}

function createWindow() {
  // Nunca abrir maior do que a área útil do ecrã; o rodapé da barra lateral
  // (com as configurações) tem de ficar sempre visível.
  const area = screen.getPrimaryDisplay().workArea;
  mainWindow = new BrowserWindow({
    width: Math.min(1360, Math.max(800, area.width - 32)),
    height: Math.min(850, Math.max(600, area.height - 32)),
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#07070b',
    title: 'Lume',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedOrigin(url) || isAuthenticationUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: Math.min(520, Math.max(360, area.width - 32)),
          height: Math.min(720, Math.max(480, area.height - 32)),
          autoHideMenuBar: true,
          webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
        },
      };
    }
    try {
      if (new URL(url).protocol === 'https:') void shell.openExternal(url);
    } catch { /* Ignore malformed links. */ }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isTrustedOrigin(url)) return;
    event.preventDefault();
    try {
      if (new URL(url).protocol === 'https:') void shell.openExternal(url);
    } catch { /* Ignore malformed links. */ }
  });

  mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
  mainWindow.on('closed', () => { mainWindow = null; });

  mainWindow.loadURL(APP_URL).catch(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    void dialog.showMessageBox(mainWindow, {
      type: 'error',
      title: 'Não foi possível abrir o Lume',
      message: 'Verifique sua conexão com a internet e tente novamente.',
      buttons: ['Tentar novamente', 'Fechar'],
      defaultId: 0,
      cancelId: 1,
    }).then(({ response }) => {
      if (response === 0 && mainWindow && !mainWindow.isDestroyed()) void mainWindow.loadURL(APP_URL);
      else if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    });
  });
}

app.whenReady().then(() => {
  configurePermissions();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
