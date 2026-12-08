'use strict';
const api = window.altdg;
const $ = (id) => document.getElementById(id);

const ALL = '';
const state = { members: [], canMessage: true, sending: false, done: false };
const names = new Map(); // id -> nom, pour nommer un destinataire qui s'est déconnecté

function option(value, label, disabled = false) {
  const o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  o.disabled = disabled;
  return o;
}

function renderRecipients(selected) {
  const select = $('to');
  select.replaceChildren(option(ALL, 'Toute la session'));
  for (const m of state.members) {
    names.set(m.id, m.name);
    const old = m.canMessage === false;
    select.append(option(m.id, old ? `${m.name} (ancienne version)` : m.name, old));
  }
  const available = selected === ALL || state.members.some((m) => m.id === selected && m.canMessage !== false);
  if (!available) {
    // Le destinataire choisi est parti : on ne bascule surtout pas vers « Toute la session ».
    select.append(option(selected, `${names.get(selected) || 'Membre'} (déconnecté)`, true));
  }
  select.value = selected;
  updateMode();
}

function selectedName() {
  return names.get($('to').value) || 'ce membre';
}

function updateMode() {
  const select = $('to');
  const isPrivate = select.value !== ALL;
  const gone = select.selectedOptions[0]?.disabled;
  const text = $('text').value;

  $('card').classList.toggle('private', isPrivate);
  $('modeBadge').textContent = isPrivate ? 'Privé' : 'Toute la session';
  $('sendBtn').textContent = isPrivate ? `Envoyer à ${selectedName()}` : 'Envoyer à tous';
  $('counter').textContent = `${text.length}/500`;
  $('sendBtn').disabled = !state.canMessage || state.sending || state.done || gone || !text.trim();

  if (!state.canMessage) setStatus("Messagerie indisponible : l'administrateur doit mettre JUDA à jour.", 'error');
  else if (gone) setStatus(`${selectedName()} n'est plus connecté. Choisissez un autre destinataire.`, 'error');
  else if (!state.sending && !state.done && $('status').classList.contains('error')) setStatus('');
}

function setStatus(text, kind = '') {
  $('status').textContent = text;
  $('status').className = 'status ' + kind;
}

async function send() {
  if ($('sendBtn').disabled) return;
  state.sending = true;
  updateMode();
  setStatus('Envoi…');
  const to = $('to').value || null;
  const result = await api.sendMessage({ to, text: $('text').value });
  state.sending = false;
  if (!result.ok) {
    setStatus(result.error || "Le message n'a pas pu être envoyé.", 'error');
    updateMode();
    return;
  }
  state.done = true;
  let label;
  if (to) label = `Envoyé à ${selectedName()}.`;
  else if (!result.delivered) label = "Envoyé — personne d'autre n'est connecté.";
  else label = `Envoyé à ${result.delivered} membre${result.delivered > 1 ? 's' : ''}.`;
  if (result.skipped) label += ` (${result.skipped} avec une ancienne version ne l'ont pas reçu)`;
  setStatus(label, 'ok');
  updateMode();
  setTimeout(() => api.closeCompose(), result.skipped ? 2200 : 700);
}

function applyState(s) {
  state.members = s.members || [];
  state.canMessage = !!s.canMessage;
  state.done = false;
  renderRecipients(s.target || ALL);
  $('text').focus();
}

$('to').addEventListener('change', updateMode);
$('text').addEventListener('input', updateMode);
$('sendBtn').addEventListener('click', send);
$('closeBtn').addEventListener('click', () => api.closeCompose());

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); api.closeCompose(); return; }
  if (e.key === 'Enter' && !e.shiftKey && document.activeElement === $('text')) {
    e.preventDefault();
    send();
  }
});

api.onComposeState(applyState);
api.onComposeMembers((members) => {
  state.members = members;
  renderRecipients($('to').value);
});

api.getComposeState().then(applyState);
