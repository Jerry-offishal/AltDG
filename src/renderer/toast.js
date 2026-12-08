'use strict';
// Notifications de messages reçus. Rien n'est conservé : une notification fermée disparaît.
const api = window.altdg;
const stack = document.getElementById('stack');
const MAX_VISIBLE = 4;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function ding() {
  try {
    const ctx = new AudioContext();
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.4);
    setTimeout(() => ctx.close(), 800);
  } catch { /* pas de sortie audio */ }
}

// La lecture de offsetHeight force le calcul de la mise en page, même si la fenêtre est cachée.
function fit() {
  api.resizeToast(stack.children.length ? stack.offsetHeight : 0);
}

function remove(card) {
  clearTimeout(card._timer);
  card.remove();
  fit();
}

// Durée d'affichage : 12 s minimum, plus pour les longs messages, 30 s maximum. Pause au survol.
function arm(card, ms) {
  let remaining = ms;
  let started = Date.now();
  const run = () => { card._timer = setTimeout(() => remove(card), remaining); started = Date.now(); };
  card.addEventListener('mouseenter', () => { clearTimeout(card._timer); remaining -= Date.now() - started; });
  card.addEventListener('mouseleave', run);
  run();
}

api.onToastAdd((m) => {
  const card = el('article', 'toast' + (m.private ? ' private' : ''));
  const head = el('div', 'head');
  head.append(
    el('span', 'from', m.from),
    el('span', 'kind', m.private ? 'Privé' : 'Session'),
    el('span', 'time', new Date(m.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })),
  );
  const dismiss = el('button', 'dismiss', '×');
  dismiss.title = 'Fermer';
  dismiss.addEventListener('click', () => remove(card));

  const reply = el('button', 'reply', 'Répondre');
  reply.title = `Répondre en privé à ${m.from}`;
  reply.addEventListener('click', () => { api.replyTo(m.fromId); remove(card); });
  const actions = el('div', 'actions');
  actions.append(reply);

  const life = Math.min(30000, Math.max(12000, m.text.length * 70));
  const bar = el('div', 'bar');
  card.style.setProperty('--life', `${life}ms`);

  card.append(head, el('div', 'text', m.text), actions, dismiss, bar);
  stack.append(card);
  while (stack.children.length > MAX_VISIBLE) remove(stack.firstElementChild);
  arm(card, life);
  fit();
  if (m.sound) ding();
});
