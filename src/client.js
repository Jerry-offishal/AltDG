'use strict';
// Client de session : se connecte au serveur de l'admin, se reconnecte en cas de coupure.
// Événements : status, welcome, members, alert, alert-ack, alert-rejected,
//              message, message-ack, message-error, ended(reason)

const WebSocket = require('ws');
const EventEmitter = require('events');

const MAX_RETRIES = 15;
const RETRY_DELAY_MS = 2000;
const CLIENT_FEATURES = ['message'];

function humanize(err) {
  const code = err && err.code;
  if (code === 'ECONNREFUSED') return 'Aucune session trouvée à cette adresse.';
  if (code === 'ETIMEDOUT' || /timeout/i.test(err?.message || '')) return "L'adresse ne répond pas (délai dépassé).";
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'Adresse introuvable.';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'Adresse injoignable sur ce réseau.';
  return 'Connexion impossible : ' + (err?.message || 'erreur inconnue');
}

class SessionClient extends EventEmitter {
  constructor() {
    super();
    this.ws = null;
    this.opts = null;
    this.memberId = null;
    this.serverFeatures = [];
    this.connected = false;
    this.closedByUser = false;
    this.ended = false;
    this.retries = 0;
    this.retryTimer = null;
  }

  connect(opts) {
    this.opts = opts;
    return new Promise((resolve, reject) => this._open(resolve, reject));
  }

  _open(resolve, reject) {
    if (this.closedByUser || this.ended) return;
    const { host, port, name, code, adminToken } = this.opts;
    const hostPart = String(host).includes(':') ? `[${host}]` : host;
    this.emit('status', this.retries ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(`ws://${hostPart}:${port}`, { handshakeTimeout: 5000, maxPayload: 64 * 1024 });
    this.ws = ws;
    let settled = false;
    let lastError = null;
    let endedReason = null;
    let joinError = null;

    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      fn?.(value);
    };

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'join', name, code, adminToken, resumeId: this.memberId, features: CLIENT_FEATURES }));
    });

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      switch (msg.type) {
        case 'welcome':
          this.connected = true;
          this.retries = 0;
          this.memberId = msg.you.id;
          this.serverFeatures = Array.isArray(msg.features) ? msg.features : [];
          this.emit('status', 'connected');
          this.emit('welcome', msg);
          this.emit('members', msg.members);
          settle(resolve, msg);
          break;
        case 'join-error':
          joinError = msg.message;
          break;
        case 'members':
          this.emit('members', msg.members);
          break;
        case 'alert':
          this.emit('alert', msg);
          break;
        case 'alert-ack':
          this.emit('alert-ack', msg);
          break;
        case 'alert-rejected':
          this.emit('alert-rejected', msg);
          break;
        case 'message':
        case 'message-ack':
        case 'message-error':
          this.emit(msg.type, msg);
          break;
        case 'ended':
          endedReason = msg.reason;
          break;
        default:
          break;
      }
    });

    ws.on('error', (err) => { lastError = err; });

    ws.on('close', () => {
      this.connected = false;
      if (this.ws !== ws) return;
      if (this.closedByUser) return this._end('left');
      if (joinError) {
        settle(reject, new Error(joinError));
        return this._end('join-error');
      }
      if (endedReason) {
        settle(reject, new Error('La session est terminée.'));
        return this._end(endedReason);
      }
      if (!this.memberId) {
        // Échec de la première connexion : pas de reconnexion, on remonte l'erreur.
        this.ended = true;
        return settle(reject, new Error(lastError ? humanize(lastError) : 'Connexion refusée par la session.'));
      }
      if (this.retries >= MAX_RETRIES) return this._end('lost');
      this.retries++;
      this.emit('status', 'reconnecting');
      this.retryTimer = setTimeout(() => this._open(), RETRY_DELAY_MS);
    });
  }

  sendAlert(note) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'alert', note: String(note || '').slice(0, 80) }));
    return true;
  }

  get canMessage() {
    return this.serverFeatures.includes('message');
  }

  // to : identifiant du destinataire, ou null pour toute la session. ref : renvoyé dans l'accusé.
  sendMessage({ to, text, ref }) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'message', to: to || null, text: String(text || '').slice(0, 2000), ref }));
    return true;
  }

  close() {
    this.closedByUser = true;
    clearTimeout(this.retryTimer);
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) ws.close(1000, 'leave');
    else if (ws && ws.readyState === WebSocket.CONNECTING) ws.terminate();
    else this._end('left');
  }

  _end(reason) {
    if (this.ended) return;
    this.ended = true;
    this.connected = false;
    clearTimeout(this.retryTimer);
    this.emit('status', 'disconnected');
    this.emit('ended', reason);
  }
}

module.exports = { SessionClient };
