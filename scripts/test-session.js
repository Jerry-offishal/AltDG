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
