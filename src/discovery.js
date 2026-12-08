'use strict';
// Découverte des sessions sur le réseau local par diffusion UDP.

const dgram = require('dgram');
const os = require('os');
const EventEmitter = require('events');

const DISCOVERY_PORT = 47801;
const MAGIC = 'altdg/1';
const ANNOUNCE_EVERY_MS = 2000;
const EXPIRE_AFTER_MS = 7000;

function isIPv4(i) {
  return i.family === 'IPv4' || i.family === 4;
}

function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (isIPv4(i) && !i.internal) out.push(i.address);
  }
  return out;
}

function broadcastAddresses() {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (!isIPv4(i) || i.internal || !i.netmask) continue;
      const ip = i.address.split('.').map(Number);
      const mask = i.netmask.split('.').map(Number);
      out.add(ip.map((b, k) => (b | (~mask[k] & 255))).join('.'));
    }
  }
  return [...out];
}

class Announcer {
  constructor(info) {
    this.info = info; // { id, name, port, locked }
    this.sock = null;
    this.timer = null;
  }

  start() {
    this.sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.sock.on('error', () => {});
    this.sock.bind(() => {
      this.sock.setBroadcast(true);
      this._send(this.info);
      this.timer = setInterval(() => this._send(this.info), ANNOUNCE_EVERY_MS);
    });
  }

  _send(payload) {
    if (!this.sock) return;
    const buf = Buffer.from(JSON.stringify({ magic: MAGIC, ...payload }));
    for (const addr of broadcastAddresses()) this.sock.send(buf, DISCOVERY_PORT, addr, () => {});
  }

  stop() {
    clearInterval(this.timer);
    if (!this.sock) return;
    const sock = this.sock;
    this._send({ id: this.info.id, bye: true });
    this.sock = null;
    setTimeout(() => { try { sock.close(); } catch { /* déjà fermé */ } }, 200);
  }
}

class Browser extends EventEmitter {
  constructor() {
    super();
    this.sessions = new Map();
    this.sock = null;
    this.pruneTimer = null;
    this.signature = '';
  }

  start() {
    this.sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.sock.on('error', (err) => this.emit('error', err));
    this.sock.on('message', (buf, rinfo) => {
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }
      if (!msg || msg.magic !== MAGIC || typeof msg.id !== 'string') return;
      if (msg.bye) this.sessions.delete(msg.id);
      else {
        this.sessions.set(msg.id, {
          id: msg.id,
          name: String(msg.name || 'Session').slice(0, 40),
          host: rinfo.address,
          port: Number(msg.port) || 0,
          locked: !!msg.locked,
          lastSeen: Date.now(),
        });
      }
      this._emitIfChanged();
    });
    this.sock.bind(DISCOVERY_PORT);
    this.pruneTimer = setInterval(() => {
      const now = Date.now();
      for (const [id, s] of this.sessions) if (now - s.lastSeen > EXPIRE_AFTER_MS) this.sessions.delete(id);
      this._emitIfChanged();
    }, 2000);
  }

  list() {
    return [...this.sessions.values()]
      .map(({ lastSeen, ...s }) => s)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }

  _emitIfChanged() {
    const list = this.list();
    const sig = JSON.stringify(list);
    if (sig === this.signature) return;
    this.signature = sig;
    this.emit('update', list);
  }

  stop() {
    clearInterval(this.pruneTimer);
    try { this.sock?.close(); } catch { /* déjà fermé */ }
    this.sock = null;
  }
}

module.exports = { Announcer, Browser, localAddresses, DISCOVERY_PORT };
