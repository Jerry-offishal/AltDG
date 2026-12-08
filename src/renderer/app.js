'use strict';
const api = window.altdg;
const $ = (id) => document.getElementById(id);
const MAX_MESSAGES = 5; // seuls les 5 derniers messages sont gardés et affichés

const state = {
  info: null,
  sessions: [],
  me: null,
  isAdmin: false,
  members: [],
  history: [],
  messages: [],
  canMessage: false,
  cooldownTimer: null,
};

const END_MESSAGES = {
  kicked: "Vous avez été retiré de la session par l'administrateur.",
  closed: "La session a été fermée par l'administrateur.",
  lost: 'Connexion perdue avec la session.',
  'join-error': 'La session a refusé la reconnexion.',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function show(viewId) {
  for (const v of document.querySelectorAll('.view')) v.classList.toggle('hidden', v.id !== viewId);
}

function showError(message) {
  const box = $('homeError');
  box.textContent = message || '';
  box.classList.toggle('hidden', !message);
}

function getUserName() {
  const name = $('userName').value.trim();
  if (!name) {
    showError('Indiquez votre nom avant de continuer.');
    $('userName').focus();
    return null;
  }
  localStorage.setItem('altdg.name', name);
  return name;
}

async function withBusy(button, label, fn) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = label;
  try { return await fn(); } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

// ---------------------------------------------------------------- accueil

function renderSessions() {
  const list = $('sessionList');
  const codes = {};
  for (const input of list.querySelectorAll('input[data-id]')) codes[input.dataset.id] = input.value;
  list.replaceChildren();

  for (const s of state.sessions) {
    const li = el('li', 'session-item');
    const info = el('div', 'session-info');
    const host = el('div', 'session-host', `${s.host}:${s.port}`);
    if (s.locked) host.append(el('span', 'lock', 'code requis'));
    info.append(el('div', 'session-name', s.name), host);

    const actions = el('div', 'session-actions');
    let codeInput = null;
    if (s.locked) {
      codeInput = el('input', 'code-input');
      codeInput.placeholder = 'Code';
      codeInput.maxLength = 20;
      codeInput.dataset.id = s.id;
      codeInput.value = codes[s.id] || '';
      actions.append(codeInput);
    }
    const btn = el('button', 'btn small primary', 'Rejoindre');
    btn.addEventListener('click', () => join(s.host, s.port, codeInput ? codeInput.value : '', btn));
    codeInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    actions.append(btn);

    li.append(info, actions);
    list.append(li);
  }
  $('noSessions').classList.toggle('hidden', state.sessions.length > 0);
}

async function join(host, port, code, button) {
  showError('');
  const userName = getUserName();
  if (!userName) return;
  const result = await withBusy(button, 'Connexion…', () => api.joinSession({ host, port, code, userName }));
  if (!result.ok) return showError(result.error);
  enterSession(result);
}

async function create() {
  showError('');
  const userName = getUserName();
  if (!userName) return;
  const sessionName = $('sessionName').value.trim() || `Session de ${userName}`;
  const code = $('sessionCode').value.trim();
  const result = await withBusy($('createBtn'), 'Création…', () => api.createSession({ sessionName, code, userName }));
  if (!result.ok) return showError(result.error);
  enterSession(result);
}

// ---------------------------------------------------------------- session

function enterSession(result) {
  const { welcome } = result;
  state.me = welcome.you;
  state.isAdmin = result.isAdmin;
  state.members = welcome.members;
  state.history = [];
  state.messages = [];
  state.canMessage = !!result.canMessage;

  $('sessionTitle').textContent = welcome.session.name;
  if (result.isAdmin) {
    const ips = result.addresses.length ? result.addresses.join(' · ') : '127.0.0.1';
    $('sessionAddr').textContent = `Adresse : ${ips} — port ${result.port}${welcome.session.locked ? ' — protégée par code' : ''}`;
  } else {
    $('sessionAddr').textContent = `Hôte : ${result.host}:${result.port}`;
  }
  $('roleBadge').classList.toggle('hidden', !result.isAdmin);
  $('leaveBtn').textContent = result.isAdmin ? 'Fermer la session' : 'Quitter la session';
  setShortcutLabel($('shortcutLabel'), state.info.shortcut, result.shortcuts?.alert);
  setShortcutLabel($('messageShortcutLabel'), state.info.messageShortcut, result.shortcuts?.message);
  $('composeBtn').disabled = !state.canMessage;
  $('composeBtn').title = state.canMessage ? '' : "Messagerie indisponible : l'administrateur doit mettre JUDA à jour.";
  $('alertNote').value = '';
  setFeedback('');
  setStatus('connected');
  renderMembers();
  renderHistory();
  renderMessages();
  show('session');
}

function setShortcutLabel(node, label, ok) {
  node.textContent = label;
  node.classList.toggle('unavailable', !ok);
  node.title = ok ? '' : 'Raccourci déjà utilisé par une autre application';
}

function setStatus(status) {
  const dot = $('statusDot');
  dot.className = 'dot ' + (status === 'connected' ? 'ok' : status === 'disconnected' ? 'off' : 'wait');
  $('statusText').textContent = {
    connected: 'Connecté',
    connecting: 'Connexion…',
    reconnecting: 'Connexion perdue — reconnexion…',
    disconnected: 'Déconnecté',
  }[status] || status;
  $('alertBtn').disabled = status !== 'connected' || !!state.cooldownTimer;
}

function renderMembers() {
  const list = $('memberList');
  list.replaceChildren();
  for (const m of state.members) {
    const li = el('li', 'member');
    const avatar = el('span', 'avatar', (m.name[0] || '?').toUpperCase());
    const name = el('span', 'member-name', m.name);
    if (m.id === state.me?.id) name.append(el('span', 'you', ' (vous)'));
    li.append(avatar, name);
    if (m.isAdmin) li.append(el('span', 'tag', 'admin'));
    if (state.canMessage && m.id !== state.me?.id) {
      const write = el('button', 'kick write', 'Écrire');
      if (m.canMessage) {
        write.title = `Message privé à ${m.name}`;
        write.addEventListener('click', () => api.openCompose(m.id));
      } else {
        write.disabled = true;
        write.title = `${m.name} utilise une ancienne version de JUDA`;
      }
      li.append(write);
    }
    if (state.isAdmin && !m.isAdmin) {
      const kick = el('button', 'kick', 'Retirer');
      kick.title = `Retirer ${m.name} de la session`;
      kick.addEventListener('click', () => {
        if (confirm(`Retirer ${m.name} de la session ?`)) api.kick(m.id);
      });
      li.append(kick);
    }
    list.append(li);
  }
  $('memberCount').textContent = state.members.length;
}

function renderHistory() {
  const list = $('history');
  list.replaceChildren();
  for (const a of state.history) {
    const li = el('li', 'history-item' + (a.mine ? ' mine' : ''));
    li.append(el('span', 'h-time', formatTime(a.at)));
    const body = el('span', 'h-body', a.mine ? 'Vous avez donné l’alerte' : `${a.from} a donné l’alerte`);
    if (a.note) body.append(el('span', 'h-note', ` — ${a.note}`));
    li.append(body);
    list.append(li);
  }
  $('noHistory').classList.toggle('hidden', state.history.length > 0);
}

// Messages : gardés uniquement en mémoire, le temps de la session.
function renderMessages() {
  const list = $('messages');
  list.replaceChildren();
  for (const m of state.messages) {
    const li = el('li', 'msg' + (m.private ? ' private' : '') + (m.mine ? ' mine' : ''));
    const head = el('div', 'msg-head');
    let who;
    if (m.mine) who = m.private ? `Vous → ${m.to}` : 'Vous → tous';
    else who = m.private ? `${m.from} → vous` : m.from;
    head.append(el('span', 'msg-from', who));
    if (m.private) head.append(el('span', 'msg-kind', 'privé'));
    head.append(el('span', 'msg-time', formatTime(m.at)));
    if (!m.mine) {
      const reply = el('button', 'msg-reply', 'Répondre');
      reply.title = `Répondre en privé à ${m.from}`;
      reply.addEventListener('click', () => api.openCompose(m.fromId));
      head.append(reply);
    }
    li.append(head, el('div', 'msg-text', m.text));
    list.append(li);
  }
  $('noMessages').classList.toggle('hidden', state.messages.length > 0);
}

function setFeedback(text, kind = '') {
  const fb = $('alertFeedback');
  fb.textContent = text;
  fb.className = 'feedback ' + kind;
}

function startCooldown(ms) {
  clearTimeout(state.cooldownTimer);
  const btn = $('alertBtn');
  btn.disabled = true;
  btn.classList.add('cooling');
  btn.style.setProperty('--cooldown', `${ms}ms`);
  state.cooldownTimer = setTimeout(() => {
    state.cooldownTimer = null;
    btn.classList.remove('cooling');
    btn.disabled = $('statusDot').classList.contains('ok') === false;
  }, ms);
}

async function sendAlert() {
  const result = await api.sendAlert($('alertNote').value);
  if (!result.ok) return setFeedback(result.error || "L'alerte n'a pas pu être envoyée.", 'error');
  $('alertNote').value = '';
}

function leaveToHome(message) {
  clearTimeout(state.cooldownTimer);
  state.cooldownTimer = null;
  $('alertBtn').classList.remove('cooling');
  state.me = null;
  state.messages = [];
  renderMessages();
  show('home');
  showError(message || '');
}

// ---------------------------------------------------------------- événements

api.onDiscovery((list) => { state.sessions = list; renderSessions(); });
api.onStatus(setStatus);
api.onMembers((members) => { state.members = members; renderMembers(); });

api.onAlert((a) => {
  state.history.unshift(a);
  state.history.length = Math.min(state.history.length, 30);
  renderHistory();
  if (!a.mine) {
    const zone = $('alertZone');
    zone.classList.remove('incoming');
    void zone.offsetWidth; // relance l'animation
    zone.classList.add('incoming');
    setFeedback(`${a.from} signale un superviseur en approche${a.note ? ' — ' + a.note : ''}.`, 'incoming');
  }
});

api.onAck((a) => {
  if (a.rejected) {
    setFeedback(`Patientez ${Math.ceil(a.retryIn / 1000)} s avant une nouvelle alerte.`, 'error');
    startCooldown(a.retryIn);
    return;
  }
  const n = a.delivered;
  setFeedback(n ? `Alerte envoyée à ${n} membre${n > 1 ? 's' : ''}.` : 'Alerte envoyée — aucun autre membre connecté.', 'ok');
  startCooldown(5000);
});

api.onEnded((reason) => leaveToHome(END_MESSAGES[reason] || ''));

api.onMessage((m) => {
  state.messages.unshift(m);
  state.messages.length = Math.min(state.messages.length, MAX_MESSAGES); // les plus anciens sont effacés
  renderMessages();
});
$('composeBtn').addEventListener('click', () => api.openCompose(null));

function renderUpdate(update) {
  const ready = update && update.status === 'ready';
  $('updateBanner').classList.toggle('hidden', !ready);
  if (ready) $('updateText').textContent = `La version ${update.version} est prête à être installée.`;
}
api.onUpdate(renderUpdate);

$('updateBtn').addEventListener('click', () => {
  if (state.me) {
    const msg = state.isAdmin
      ? 'Redémarrer maintenant ? La session sera fermée pour tous les membres. Vous pourrez en recréer une après la mise à jour.'
      : 'Redémarrer maintenant ? Vous quitterez la session et devrez la rejoindre à nouveau après la mise à jour.';
    if (!confirm(msg)) return;
  }
  $('updateBtn').disabled = true;
  $('updateBtn').textContent = 'Installation…';
  api.installUpdate();
});

for (const btn of document.querySelectorAll('.tab-btn')) {
  btn.addEventListener('click', () => {
    for (const b of document.querySelectorAll('.tab-btn')) b.classList.toggle('active', b === btn);
    $('tab-join').classList.toggle('hidden', btn.dataset.tab !== 'join');
    $('tab-create').classList.toggle('hidden', btn.dataset.tab !== 'create');
    showError('');
  });
}

$('createBtn').addEventListener('click', create);
$('manualJoin').addEventListener('click', () => {
  const host = $('manualHost').value.trim();
  if (!host) { showError("Indiquez l'adresse IP de l'administrateur."); return; }
  join(host, Number($('manualPort').value) || state.info.defaultPort, $('manualCode').value, $('manualJoin'));
});
for (const id of ['manualHost', 'manualPort', 'manualCode']) {
  $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('manualJoin').click(); });
}
for (const id of ['sessionName', 'sessionCode']) {
  $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
}

$('alertBtn').addEventListener('click', sendAlert);
$('alertNote').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('alertBtn').disabled) sendAlert(); });

$('soundToggle').addEventListener('change', (e) => {
  localStorage.setItem('altdg.sound', e.target.checked ? '1' : '0');
  api.setPrefs({ sound: e.target.checked });
});

$('leaveBtn').addEventListener('click', async () => {
  if (state.isAdmin && !confirm('Fermer la session ? Tous les membres seront déconnectés.')) return;
  await api.leaveSession();
  leaveToHome('');
});

// ---------------------------------------------------------------- démarrage

(async function start() {
  state.info = await api.getInfo();
  $('appVersion').textContent = `Version ${state.info.version}`;
  renderUpdate(state.info.update);
  $('userName').value = localStorage.getItem('altdg.name') || state.info.userName || '';
  $('manualPort').value = state.info.defaultPort;
  $('manualPort').placeholder = String(state.info.defaultPort);
  const sound = localStorage.getItem('altdg.sound') !== '0';
  $('soundToggle').checked = sound;
  api.setPrefs({ sound });
  state.sessions = state.info.sessions;
  renderSessions();
})();
