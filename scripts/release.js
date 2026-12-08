'use strict';
// Publie une nouvelle version sur GitHub Releases : npm run release
// Prérequis : variable d'environnement GH_TOKEN (jeton GitHub avec accès « Contents: Read and write » au dépôt).

const { spawnSync } = require('child_process');
const path = require('path');
const pkg = require('../package.json');

function fail(message) {
  console.error('\n✖ ' + message + '\n');
  process.exit(1);
}

(async () => {
  const { owner, repo } = pkg.build.publish;
  const version = pkg.version;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;

  if (!owner || owner === 'VOTRE-COMPTE-GITHUB') {
    fail('Indiquez votre compte GitHub dans package.json → build.publish.owner.');
  }
  if (!token) {
    fail('Variable GH_TOKEN absente. Dans PowerShell : $env:GH_TOKEN = "votre_jeton" puis relancez npm run release.');
  }

  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'altdg-release' };

  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (repoRes.status === 404) fail(`Dépôt ${owner}/${repo} introuvable (ou jeton sans accès à ce dépôt).`);
  if (repoRes.status === 401) fail('Jeton GitHub refusé (expiré ou invalide).');
  if (!repoRes.ok) fail(`GitHub a répondu ${repoRes.status}.`);
  const repoInfo = await repoRes.json();
  if (repoInfo.private) {
    fail(`Le dépôt ${owner}/${repo} est privé : les applications installées ne pourront pas télécharger les mises à jour. Rendez-le public.`);
  }

  const tagRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/v${version}`, { headers });
  if (tagRes.ok) {
    const existing = await tagRes.json();
    if (!existing.draft) fail(`La version ${version} est déjà publiée. Augmentez "version" dans package.json (ex. ${bump(version)}).`);
  }

  console.log(`\n→ Publication de AltDG ${version} sur github.com/${owner}/${repo}\n`);
  const builder = path.join(__dirname, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder');
  const result = spawnSync(builder, ['--win', '--publish', 'always'], { stdio: 'inherit', shell: true, env: process.env });
  if (result.status !== 0) fail('La compilation ou la publication a échoué (voir ci-dessus).');

  console.log(`\n✔ Version ${version} publiée : https://github.com/${owner}/${repo}/releases/tag/v${version}`);
  console.log('  Les applications installées la téléchargeront au prochain démarrage (ou dans les 4 heures).\n');
})().catch((err) => fail(err.message));

function bump(v) {
  const [a, b, c] = v.split('.').map(Number);
  return `${a}.${b}.${(c || 0) + 1}`;
}
