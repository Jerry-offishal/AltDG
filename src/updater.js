'use strict';
// Mises à jour automatiques depuis GitHub Releases (uniquement dans l'app installée).
// La nouvelle version est téléchargée en arrière-plan, puis installée :
//  - quand l'utilisateur clique « Redémarrer »,
//  - ou automatiquement à la prochaine fermeture de l'app.

const { app } = require('electron');
const EventEmitter = require('events');

const FIRST_CHECK_DELAY_MS = 10 * 1000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

class Updater extends EventEmitter {
  constructor() {
    super();
    this.state = { status: 'idle', version: null }; // idle | downloading | ready
    this.autoUpdater = null;
  }

  start() {
    if (!app.isPackaged) return; // pas de mise à jour en développement (npm start)
    const { autoUpdater } = require('electron-updater');
    this.autoUpdater = autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', (info) => this._set({ status: 'downloading', version: info.version }));
    autoUpdater.on('update-downloaded', (info) => this._set({ status: 'ready', version: info.version }));
    autoUpdater.on('error', (err) => {
      // Hors ligne, GitHub indisponible… : on réessaiera plus tard, sans déranger l'utilisateur.
      console.error('[updater]', err?.message || err);
      if (this.state.status !== 'ready') this._set({ status: 'idle', version: null });
    });

    setTimeout(() => this.check(), FIRST_CHECK_DELAY_MS);
    setInterval(() => this.check(), CHECK_EVERY_MS);
  }

  check() {
    if (!this.autoUpdater || this.state.status === 'ready') return;
    this.autoUpdater.checkForUpdates().catch(() => {});
  }

  install() {
    if (this.state.status !== 'ready') return false;
    this.autoUpdater.quitAndInstall(true, true); // installation silencieuse, puis relance
    return true;
  }

  _set(next) {
    this.state = next;
    this.emit('change', next);
  }
}

module.exports = { Updater };
