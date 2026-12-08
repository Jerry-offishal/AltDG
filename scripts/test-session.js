'use strict';
// Test de bout en bout du protocole (sans Electron) : node scripts/test-session.js
const assert = require('assert');
const { SessionServer } = require('../src/server');
const { SessionClient } = require('../src/client');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const next = (emitter, event, timeout = 2000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout: ' + event)), timeout);
  emitter.once(event, (v) => { clearTimeout(t); resolve(v); });
});

(async () => {
  const server = new SessionServer({ name: 'Équipe test', code: '1234' });
  const port = await server.start(47850);
  console.log('serveur sur le port', port);

  // admin
  const admin = new SessionClient();
  const w0 = await admin.connect({ host: '127.0.0.1', port, name: 'Admin', adminToken: server.adminToken });
  assert.strictEqual(w0.you.isAdmin, true);
  assert.strictEqual(w0.session.name, 'Équipe test');

  // mauvais code
  const bad = new SessionClient();
  await assert.rejects(bad.connect({ host: '127.0.0.1', port, name: 'Intrus', code: 'xxxx' }), /Code d'accès incorrect/);
  console.log('ok  code incorrect refusé');

  // jeton admin forgé
  const forged = new SessionClient();
  await assert.rejects(forged.connect({ host: '127.0.0.1', port, name: 'Faux', adminToken: 'nope' }), /Code/);
  console.log('ok  faux jeton admin refusé');

  // membres
  const alice = new SessionClient();
  const bob = new SessionClient();
  const membersSeen = next(admin, 'members');
  await alice.connect({ host: '127.0.0.1', port, name: 'Alice', code: '1234' });
  await membersSeen;
  await bob.connect({ host: '127.0.0.1', port, name: 'Bob', code: '1234' });
  await wait(100);
  assert.strictEqual(server.members.size, 3);
  console.log('ok  3 membres connectés');

  // alerte diffusée à tous
  const got = Promise.all([next(admin, 'alert'), next(bob, 'alert'), next(alice, 'alert')]);
  const ack = next(alice, 'alert-ack');
  alice.sendAlert('couloir B');
  const alerts = await got;
  assert.ok(alerts.every((a) => a.from === 'Alice' && a.note === 'couloir B'));
  assert.strictEqual((await ack).delivered, 2);
  console.log('ok  alerte reçue par tous, accusé =', 2);

  // anti-spam
  const rejected = next(alice, 'alert-rejected');
  alice.sendAlert('');
  assert.ok((await rejected).retryIn > 0);
  console.log('ok  seconde alerte trop rapide refusée');

  // message à toute la session
  assert.ok(alice.canMessage);
  const toAll = Promise.all([next(admin, 'message'), next(bob, 'message'), next(alice, 'message')]);
  const msgAck = next(alice, 'message-ack');
  alice.sendMessage({ text: '  Réunion\r\n\n\n\nà 15 h \u0007 ', ref: 'r1' });
  const received = await toAll;
  assert.ok(received.every((m) => m.from === 'Alice' && !m.private && m.text === 'Réunion\n\nà 15 h'));
  const ack1 = await msgAck;
  assert.strictEqual(ack1.ref, 'r1');
  assert.strictEqual(ack1.delivered, 2);
  console.log('ok  message de session reçu par tous (texte nettoyé)');

  // message privé : seul le destinataire (et l'expéditeur) le reçoivent
  let adminSawPrivate = false;
  const spy = (m) => { if (m.private) adminSawPrivate = true; };
  admin.on('message', spy);
  const privBob = next(bob, 'message');
  const privEcho = next(alice, 'message');
  alice.sendMessage({ to: bob.memberId, text: 'Juste pour toi', ref: 'r2' });
  const pm = await privBob;
  assert.strictEqual(pm.private, true);
  assert.strictEqual(pm.to, 'Bob');
  assert.strictEqual((await privEcho).id, pm.id);
  await wait(150);
  assert.strictEqual(adminSawPrivate, false);
  admin.off('message', spy);
  console.log('ok  message privé reçu uniquement par Bob');

  // erreurs : message vide, destinataire inconnu
  const e1 = next(alice, 'message-error');
  alice.sendMessage({ text: '   ', ref: 'r3' });
  assert.match((await e1).message, /vide/);
  const e2 = next(alice, 'message-error');
  alice.sendMessage({ to: '00000000-0000-0000-0000-000000000000', text: 'Allô', ref: 'r4' });
  assert.match((await e2).message, /plus connecté/);
  console.log('ok  message vide / destinataire absent refusés');

  // client d'une ancienne version (sans la fonctionnalité "message")
  const WebSocket = require('ws');
  const legacy = new WebSocket(`ws://127.0.0.1:${port}`);
  const legacyMessages = [];
  const legacyWelcome = new Promise((resolve) => legacy.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.type === 'welcome') resolve(m);
    if (m.type === 'message') legacyMessages.push(m);
  }));
  legacy.on('open', () => legacy.send(JSON.stringify({ type: 'join', name: 'Ancien', code: '1234' })));
  const lw = await legacyWelcome;
  const legacyId = lw.you.id;
  await wait(100);
  const ack3 = next(bob, 'message-ack');
  bob.sendMessage({ text: 'Tout le monde ?', ref: 'r5' });
  const a3 = await ack3;
  assert.strictEqual(a3.skipped, 1);
  const e3 = next(bob, 'message-error');
  bob.sendMessage({ to: legacyId, text: 'Tu me reçois ?', ref: 'r6' });
  assert.match((await e3).message, /ancienne version/);
  await wait(100);
  assert.strictEqual(legacyMessages.length, 0);
  legacy.close();
  await wait(100);
  console.log('ok  ancienne version : aucun message envoyé, expéditeur prévenu');

  // anti-spam des messages (8 par 10 s)
  let accepted = 0;
  const onAck = () => accepted++;
  bob.on('message-ack', onAck);
  const spamError = next(bob, 'message-error');
  for (let i = 0; i < 9; i++) bob.sendMessage({ text: 'spam ' + i, ref: 's' + i });
  assert.match((await spamError).message, /Trop de messages/);
  await wait(100);
  bob.off('message-ack', onAck);
  assert.strictEqual(accepted, 7); // + 1 message déjà envoyé juste avant = 8
  console.log('ok  rafale de messages limitée');

  // exclusion
  const bobEnded = next(bob, 'ended');
  server.kick(bob.memberId);
  assert.strictEqual(await bobEnded, 'kicked');
  await wait(100);
  assert.strictEqual(server.members.size, 2);
  console.log('ok  membre retiré par l’admin');

  // départ volontaire
  const aliceEnded = next(alice, 'ended');
  alice.close();
  assert.strictEqual(await aliceEnded, 'left');
  console.log('ok  départ volontaire');

  // fermeture de session
  const carol = new SessionClient();
  await carol.connect({ host: '127.0.0.1', port, name: 'Carol', code: '1234' });
  const carolEnded = next(carol, 'ended');
  await server.stop();
  assert.strictEqual(await carolEnded, 'closed');
  console.log('ok  fermeture de session notifiée');

  // connexion vers une adresse sans session
  const lost = new SessionClient();
  await assert.rejects(lost.connect({ host: '127.0.0.1', port: 47899, name: 'X' }), /Aucune session/);
  console.log('ok  erreur claire sans session');

  console.log('\nTous les tests passent.');
  process.exit(0);
})().catch((err) => {
  console.error('ÉCHEC :', err);
  process.exit(1);
});
