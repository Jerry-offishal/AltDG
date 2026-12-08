'use strict';
// Serveur de session, hébergé par l'app de l'administrateur.
// Protocole : messages JSON sur WebSocket.
//   client -> serveur : join, alert, message
//   serveur -> client : welcome, join-error, members, alert, alert-ack, alert-rejected,
//                       message, message-ack, message-error, ended
// Les messages sont seulement relayés : rien n'est conservé, ni en mémoire ni sur disque.
// Fonctionnalités annoncées (features) : un client ancien ne reçoit pas de message qu'il ne sait pas afficher.

const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const EventEmitter = require('events');

const DEFAULT_PORT = 47800;
const ALERT_COOLDOWN_MS = 5000;
const HEARTBEAT_MS = 10000;
const JOIN_TIMEOUT_MS = 5000;
const MESSAGE_MAX_LENGTH = 500;
const MESSAGE_BURST = 8; // messages autorisés…
const MESSAGE_WINDOW_MS = 10000; // …par fenêtre de 10 s
const SERVER_FEATURES = ['message'];

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function clean(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Texte multiligne : garde les retours à la ligne, retire les caractères de contrôle.
function cleanText(value, max) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

class SessionServer extends EventEmitter {
  constructor({ name, code }) {
    super();
    this.id = crypto.randomUUID();
    this.name = clean(name, 40) || 'Session';
    this.code = clean(code, 20);
    this.adminToken = crypto.randomBytes(24).toString('hex');
    this.members = new Map(); // ws -> meta (membres ayant rejoint)
    this.wss = null;
    this.port = null;
    this.heartbeat = null;
  }

  start(port = DEFAULT_PORT, attempts = 20) {
    return new Promise((resolve, reject) => {
      const tryPort = (p, left) => {
        const wss = new WebSocketServer({ port: p, host: '0.0.0.0', maxPayload: 4096 });
        const onError = (err) => {
          wss.close();
          if (err.code === 'EADDRINUSE' && left > 0) tryPort(p + 1, left - 1);
          else reject(err);
        };
        wss.once('error', onError);
        wss.once('listening', () => {
          wss.off('error', onError);
          wss.on('error', (err) => this.emit('error', err));
          this.wss = wss;
          this.port = p;
          this._setup();
          resolve(p);
        });
      };
      tryPort(port, attempts);
    });
  }

  _setup() {
    this.wss.on('connection', (ws, req) => {
      const meta = {
        id: null,
        name: null,
        isAdmin: false,
        alive: true,
        lastAlert: 0,
        messageTimes: [],
        features: new Set(),
        ip: req.socket.remoteAddress,
      };
      ws.meta = meta;
      const joinTimer = setTimeout(() => { if (!meta.id) ws.close(4000, 'join timeout'); }, JOIN_TIMEOUT_MS);

      ws.on('pong', () => { meta.alive = true; });
      ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(raw.toString()); } catch { return; }
        if (msg && typeof msg === 'object') this._handle(ws, meta, msg, joinTimer);
      });
      ws.on('close', () => {
        clearTimeout(joinTimer);
        if (this.members.delete(ws)) this._broadcastMembers();
      });
      ws.on('error', () => {});
    });

    this.heartbeat = setInterval(() => {
      for (const ws of this.wss.clients) {
        if (!ws.meta.alive) { ws.terminate(); continue; }
        ws.meta.alive = false;
        try { ws.ping(); } catch { /* socket déjà fermé */ }
      }
    }, HEARTBEAT_MS);
  }

  _handle(ws, meta, msg, joinTimer) {
    switch (msg.type) {
      case 'join': {
        if (meta.id) return;
        const name = clean(msg.name, 32);
        if (!name) return this._reject(ws, 'Un nom est requis.');
        const isAdmin = typeof msg.adminToken === 'string' && safeEqual(msg.adminToken, this.adminToken);
        if (!isAdmin && this.code && !safeEqual(clean(msg.code, 20), this.code)) {
          return this._reject(ws, "Code d'accès incorrect.");
        }
        clearTimeout(joinTimer);
        // Reprise après une coupure : on garde le même identifiant s'il est libre.
        const resumeId = typeof msg.resumeId === 'string' && /^[0-9a-f-]{36}$/.test(msg.resumeId) ? msg.resumeId : null;
        const taken = resumeId && [...this.members.values()].some((m) => m.id === resumeId);
        meta.id = resumeId && !taken ? resumeId : crypto.randomUUID();
        meta.name = name;
        meta.isAdmin = isAdmin;
        meta.joinedAt = Date.now();
        if (Array.isArray(msg.features)) {
          for (const f of msg.features.slice(0, 20)) if (typeof f === 'string') meta.features.add(f.slice(0, 32));
        }
        this.members.set(ws, meta);
        this._send(ws, {
          type: 'welcome',
          features: SERVER_FEATURES,
          session: { id: this.id, name: this.name, locked: !!this.code },
          you: this._public(meta),
          members: this._list(),
        });
        this._broadcastMembers();
        return;
      }
      case 'alert': {
        if (!meta.id) return;
        const now = Date.now();
        const wait = meta.lastAlert + ALERT_COOLDOWN_MS - now;
        if (wait > 0) return this._send(ws, { type: 'alert-rejected', retryIn: wait });
        meta.lastAlert = now;
        const alert = {
          type: 'alert',
          id: crypto.randomUUID(),
          fromId: meta.id,
          from: meta.name,
          note: clean(msg.note, 80),
          at: now,
        };
        let delivered = 0;
        for (const other of this.members.keys()) {
          this._send(other, alert);
          if (other !== ws) delivered++;
        }
        this._send(ws, { type: 'alert-ack', id: alert.id, delivered });
        this.emit('alert', alert);
        return;
      }
      case 'message':
        return this._handleMessage(ws, meta, msg);
      default:
        return;
    }
  }

  _handleMessage(ws, meta, msg) {
    if (!meta.id) return;
    const ref = typeof msg.ref === 'string' ? msg.ref.slice(0, 40) : null;
    const fail = (message) => this._send(ws, { type: 'message-error', ref, message });

    const now = Date.now();
    meta.messageTimes = meta.messageTimes.filter((t) => now - t < MESSAGE_WINDOW_MS);
    if (meta.messageTimes.length >= MESSAGE_BURST) return fail('Trop de messages en peu de temps, patientez quelques secondes.');

    const text = cleanText(msg.text, MESSAGE_MAX_LENGTH);
    if (!text) return fail('Le message est vide.');

    const base = { type: 'message', id: crypto.randomUUID(), fromId: meta.id, from: meta.name, text, at: now };
    const canReceive = (m) => m.features.has('message');

    if (msg.to) {
      const entry = [...this.members].find(([, m]) => m.id === msg.to);
      if (!entry) return fail("Ce membre n'est plus connecté.");
      const [targetWs, target] = entry;
      if (target === meta) return fail('Vous ne pouvez pas vous écrire à vous-même.');
      if (!canReceive(target)) return fail(`${target.name} utilise une ancienne version de JUDA et ne peut pas recevoir de message.`);
      meta.messageTimes.push(now);
      const payload = { ...base, private: true, toId: target.id, to: target.name };
      this._send(targetWs, payload);
      this._send(ws, payload);
      this._send(ws, { type: 'message-ack', ref, id: payload.id, delivered: 1 });
      return;
    }

    meta.messageTimes.push(now);
    const payload = { ...base, private: false };
    let delivered = 0;
    let skipped = 0;
    for (const [other, m] of this.members) {
      if (!canReceive(m)) { if (other !== ws) skipped++; continue; }
      this._send(other, payload);
      if (other !== ws) delivered++;
    }
    this._send(ws, { type: 'message-ack', ref, id: payload.id, delivered, skipped });
  }

  kick(memberId) {
    for (const [ws, meta] of this.members) {
      if (meta.id === memberId && !meta.isAdmin) {
        this._send(ws, { type: 'ended', reason: 'kicked' });
        ws.close(4002, 'kicked');
        return true;
      }
    }
    return false;
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.wss) return resolve();
      clearInterval(this.heartbeat);
      const wss = this.wss;
      this.wss = null;
      for (const ws of wss.clients) {
        this._send(ws, { type: 'ended', reason: 'closed' });
        ws.close(1001, 'session closed');
      }
      const force = setTimeout(() => {
        for (const ws of wss.clients) ws.terminate();
      }, 1000);
      wss.close(() => { clearTimeout(force); resolve(); });
    });
  }

  _reject(ws, message) {
    this._send(ws, { type: 'join-error', message });
    ws.close(4001, 'join refused');
  }

  _public(meta) {
    return {
      id: meta.id,
      name: meta.name,
      isAdmin: meta.isAdmin,
      joinedAt: meta.joinedAt,
      canMessage: meta.features.has('message'),
    };
  }

  _list() {
    return [...this.members.values()]
      .map((m) => this._public(m))
      .sort((a, b) => (b.isAdmin - a.isAdmin) || a.joinedAt - b.joinedAt);
  }

  _broadcastMembers() {
    const payload = { type: 'members', members: this._list() };
    for (const ws of this.members.keys()) this._send(ws, payload);
  }

  _send(ws, payload) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  }
}

module.exports = { SessionServer, DEFAULT_PORT, ALERT_COOLDOWN_MS, MESSAGE_MAX_LENGTH };
