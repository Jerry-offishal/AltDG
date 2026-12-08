'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, globalShortcut, screen } = require('electron');
const path = require('path');
const os = require('os');
const { SessionServer, DEFAULT_PORT } = require('./server');
const { SessionClient } = require('./client');
const { Announcer, Browser, localAddresses } = require('./discovery');
const { Updater } = require('./updater');

const SHORTCUT = 'CommandOrControl+Alt+A';
const SHORTCUT_LABEL = 'Ctrl+Alt+A';
const ICON_PATH = path.join(__dirname, '..', 'assets', 'icon.png');
const PRELOAD = path.join(__dirname, 'preload.js');
const ALERT_DISPLAY_MS = 10000;

const ALLOW_MULTIPLE = process.argv.includes('--allow-multiple');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('com.altdg.app');
if (ALLOW_MULTIPLE) {
  // Plusieurs instances sur un même poste (tests) : un profil séparé par instance.
  app.setPath('userData', path.join(app.getPath('userData'), 'instance-' + process.pid));
}

let mainWindow = null;
let alertWindow = null;
let alertTimer = null;
let tray = null;
let server = null;
let announcer = null;
let client = null;
let current = null; // { name, isAdmin }
let quitting = false;
let cleanedUp = false;
let trayHintShown = false;
const prefs = { sound: true };
const browser = new Browser();
const updater = new Updater();

if (!ALLOW_MULTIPLE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showMain);
  app.whenReady().then(init);
}

function init() {
  createMainWindow();
  createTray();
  registerIpc();
  browser.on('update', (list) => send('discovery:update', list));
  browser.on('error', (err) => console.error('[discovery]', err.message));
  browser.start();
  updater.on('change', (state) => { send('update:state', state); buildTrayMenu(); });
  updater.start();
}

// ---------------------------------------------------------------- fenêtres

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 460,
    height: 760,
    minWidth: 400,
    minHeight: 620,
    title: 'AltDG',
    icon: ICON_PATH,
    backgroundColor: '#0e1014',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('focus', () => mainWindow.flashFrame(false));
  mainWindow.on('close', (e) => {
    // En session, fermer la fenêtre la réduit dans la zone de notification.
    if (!quitting && current) {
      e.preventDefault();
      mainWindow.hide();
      if (!trayHintShown && tray && process.platform === 'win32') {
        trayHintShown = true;
        tray.displayBalloon({
          title: 'AltDG reste actif',
          content: 'Vous recevrez toujours les alertes. Clic droit sur l’icône pour quitter.',
          iconType: 'info',
        });
      }
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

function showMain() {
  if (!mainWindow) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function showAlertOverlay(alert) {
  const width = 420;
  const height = 132;
  const { workArea } = screen.getPrimaryDisplay();
  const payload = { ...alert, sound: prefs.sound };

  if (!alertWindow || alertWindow.isDestroyed()) {
    alertWindow = new BrowserWindow({
      width,
      height,
      x: Math.round(workArea.x + workArea.width - width - 16),
      y: Math.round(workArea.y + 16),
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: false,
      show: false,
      webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    alertWindow.setAlwaysOnTop(true, 'screen-saver');
    alertWindow.setVisibleOnAllWorkspaces(true);
    alertWindow.on('closed', () => { alertWindow = null; });
    alertWindow.loadFile(path.join(__dirname, 'renderer', 'alert.html'));
    alertWindow.webContents.once('did-finish-load', () => {
      if (!alertWindow) return;
      alertWindow.webContents.send('alert:show', payload);
      alertWindow.showInactive();
    });
  } else {
    alertWindow.webContents.send('alert:show', payload);
    alertWindow.showInactive();
  }

  clearTimeout(alertTimer);
  alertTimer = setTimeout(closeOverlay, ALERT_DISPLAY_MS);
  if (mainWindow && !mainWindow.isFocused()) mainWindow.flashFrame(true);
}

function closeOverlay() {
  clearTimeout(alertTimer);
  if (alertWindow && !alertWindow.isDestroyed()) alertWindow.close();
  alertWindow = null;
}

// ---------------------------------------------------------------- zone de notification

function createTray() {
  const img = nativeImage.createFromPath(ICON_PATH).resize({ width: 16, height: 16, quality: 'best' });
  tray = new Tray(img);
  tray.on('click', showMain);
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  const connected = !!(client && client.connected);
  const update = updater.state;
  tray.setToolTip(current ? `AltDG — ${current.name}` : 'AltDG');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Afficher AltDG', click: showMain },
    { label: `Envoyer une alerte superviseur (${SHORTCUT_LABEL})`, enabled: connected, click: () => client?.sendAlert('') },
    { type: 'separator' },
    ...(update.status === 'ready'
      ? [{ label: `Redémarrer pour installer la version ${update.version}`, click: installUpdate }, { type: 'separator' }]
      : []),
    { label: 'Quitter', click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------------------------------------------------------------- session

function clean(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function startClient(opts) {
  const c = new SessionClient();
  client = c;
  c.on('status', (s) => { if (c === client) { send('session:status', s); buildTrayMenu(); } });
  c.on('members', (m) => { if (c === client) send('session:members', m); });
  c.on('alert', (a) => {
    if (c !== client) return;
    const mine = a.fromId === c.memberId;
    send('session:alert', { ...a, mine });
    if (!mine) showAlertOverlay(a);
  });
  c.on('alert-ack', (a) => { if (c === client) send('session:ack', a); });
  c.on('alert-rejected', (a) => { if (c === client) send('session:ack', { ...a, rejected: true }); });
  c.on('ended', async (reason) => {
    if (c !== client) return; // fin provoquée par teardown()
    client = null;
    await teardown();
    send('session:ended', reason);
    showMain();
  });
  return c.connect(opts);
}

function afterJoin() {
  globalShortcut.unregisterAll();
  let shortcutOk = false;
  try {
    shortcutOk = globalShortcut.register(SHORTCUT, () => {
      if (client?.connected) client.sendAlert('');
    });
  } catch { shortcutOk = false; }
  buildTrayMenu();
  return shortcutOk;
}

async function teardown() {
  const c = client;
  client = null;
  current = null;
  if (c) c.close();
  if (announcer) { announcer.stop(); announcer = null; }
  if (server) { const s = server; server = null; await s.stop(); }
  globalShortcut.unregisterAll();
  closeOverlay();
  buildTrayMenu();
}

function installUpdate() {
  quitting = true;
  if (!updater.install()) quitting = false;
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    update: updater.state,
    userName: os.userInfo().username,
    addresses: localAddresses(),
    shortcut: SHORTCUT_LABEL,
    defaultPort: DEFAULT_PORT,
    sessions: browser.list(),
  }));

  ipcMain.handle('session:create', async (_e, opts = {}) => {
    const userName = clean(opts.userName, 32);
    if (!userName) return { ok: false, error: 'Indiquez votre nom.' };
    await teardown();
    try {
      server = new SessionServer({ name: opts.sessionName, code: opts.code });
      server.on('error', (err) => console.error('[server]', err.message));
      const port = await server.start();
      announcer = new Announcer({ id: server.id, name: server.name, port, locked: !!server.code });
      announcer.start();
      const welcome = await startClient({ host: '127.0.0.1', port, name: userName, adminToken: server.adminToken });
      current = { name: server.name, isAdmin: true };
      const shortcutOk = afterJoin();
      return { ok: true, isAdmin: true, welcome, port, addresses: localAddresses(), shortcutOk };
    } catch (err) {
      await teardown();
      const msg = err.code === 'EACCES' ? 'Le pare-feu ou les droits empêchent d’ouvrir la session.' : err.message;
      return { ok: false, error: msg };
    }
  });

  ipcMain.handle('session:join', async (_e, opts = {}) => {
    const userName = clean(opts.userName, 32);
    const host = clean(opts.host, 255);
    const port = Number(opts.port) || DEFAULT_PORT;
    if (!userName) return { ok: false, error: 'Indiquez votre nom.' };
    if (!host) return { ok: false, error: "Indiquez l'adresse de la session." };
    if (port < 1 || port > 65535) return { ok: false, error: 'Port invalide.' };
    await teardown();
    try {
      const welcome = await startClient({ host, port, name: userName, code: clean(opts.code, 20) });
      current = { name: welcome.session.name, isAdmin: false };
      const shortcutOk = afterJoin();
      return { ok: true, isAdmin: false, welcome, host, port, shortcutOk };
    } catch (err) {
      await teardown();
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('session:leave', async () => {
    await teardown();
    return { ok: true };
  });

  ipcMain.handle('session:kick', (_e, memberId) => ({ ok: !!server && server.kick(String(memberId)) }));

  ipcMain.handle('alert:send', (_e, note) => {
    if (!client || !client.connected) return { ok: false, error: 'Non connecté à la session.' };
    return { ok: client.sendAlert(clean(note, 80)) };
  });

  ipcMain.handle('prefs:set', (_e, next = {}) => {
    if (typeof next.sound === 'boolean') prefs.sound = next.sound;
    return { ...prefs };
  });

  ipcMain.on('alert:dismiss', closeOverlay);
  ipcMain.on('update:install', installUpdate);
}

// ---------------------------------------------------------------- cycle de vie

app.on('window-all-closed', () => {
  if (!current) app.quit();
});

app.on('before-quit', (e) => {
  quitting = true;
  if (cleanedUp) return;
  e.preventDefault();
  teardown()
    .catch(() => {})
    .finally(() => {
      cleanedUp = true;
      browser.stop();
      app.quit();
    });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
