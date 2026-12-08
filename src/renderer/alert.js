'use strict';
const api = window.altdg;

// Carillon court et discret (pas de fichier audio à embarquer).
function chime() {
  try {
    const ctx = new AudioContext();
    const t0 = ctx.currentTime;
    [[784, 0], [1047, 0.16]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + delay);
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 0.5);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch { /* pas de sortie audio */ }
}

function restart(node, className) {
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
}

api.onAlertShow((a) => {
  const time = new Date(a.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('note').textContent = a.note || '';
  document.getElementById('meta').textContent = `Signalé par ${a.from} à ${time} — cliquer pour fermer`;
  restart(document.getElementById('card'), 'pulse');
  restart(document.getElementById('bar'), 'run');
  if (a.sound) chime();
});

document.getElementById('card').addEventListener('click', () => api.dismissAlert());
