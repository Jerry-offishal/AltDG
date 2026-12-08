'use strict';
// Publie une nouvelle version sur GitHub Releases, pour Windows et Linux : npm run release
// Prérequis : variable d'environnement GH_TOKEN (jeton GitHub avec accès « Contents: Read and write » au dépôt).
//
// Options :
//   npm run release -- --win-only     publier uniquement Windows
//   npm run release -- --linux-only   ajouter (ou remplacer) la version Linux d'une release déjà publiée

const { spawnSync } = require('child_process');
const path = require('path');
const pkg = require('../package.json');
const { runLinuxBuild } = require('./linux');

const args = process.argv.slice(2);
const WIN = !args.includes('--linux-only');
const LINUX = !args.includes('--win-only');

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

  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'altdg-release' };

  const repoRes = await fetch(api, { headers });
  if (repoRes.status === 404) fail(`Dépôt ${owner}/${repo} introuvable (ou jeton sans accès à ce dépôt).`);
  if (repoRes.status === 401) fail('Jeton GitHub refusé (expiré ou invalide).');
  if (!repoRes.ok) fail(`GitHub a répondu ${repoRes.status}.`);
  if ((await repoRes.json()).private) {
    fail(`Le dépôt ${owner}/${repo} est privé : les applications installées ne pourront pas télécharger les mises à jour. Rendez-le public.`);
  }

  const tagRes = await fetch(`${api}/releases/tags/v${version}`, { headers });
  if (tagRes.ok && WIN) {
    const existing = await tagRes.json();
    if (!existing.draft) fail(`La version ${version} est déjà publiée. Augmentez "version" dans package.json (ex. ${bump(version)}).`);
  }
  if (!tagRes.ok && !WIN) fail(`La version ${version} n'existe pas encore sur GitHub : lancez d'abord npm run release.`);

  console.log(`\n→ Publication de JUDA ${version} sur github.com/${owner}/${repo}\n`);
  const env = { ...process.env, GH_TOKEN: token };

  if (WIN) {
    console.log('— Windows —');
    const builder = path.join(__dirname, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder');
    const result = spawnSync(builder, ['--win', '--publish', 'always'], { stdio: 'inherit', shell: true, env });
    if (result.status !== 0) fail('La compilation ou la publication Windows a échoué (voir ci-dessus).');
  }

  if (LINUX) {
    console.log('\n— Linux —');
    // Pour --linux-only, la release peut avoir été publiée il y a plus de 2 h : on autorise quand même l'ajout.
    const ok = runLinuxBuild('publish', WIN ? { GH_TOKEN: token } : { GH_TOKEN: token, EP_GH_IGNORE_TIME: 'true' });
    if (!ok) {
      console.error('\n⚠ La version Linux n\'a pas pu être publiée. Windows est en ligne.');
      console.error('  Corrigez le problème puis lancez : npm run release -- --linux-only\n');
    }
  }

  // Vérification : les fichiers attendus sont-ils vraiment en ligne ?
  const expected = [
    ...(WIN ? [`JUDA-Setup-${version}.exe`, 'latest.yml'] : []),
    ...(LINUX ? [`JUDA-${version}.AppImage`, 'latest-linux.yml'] : []),
  ];
  const check = await fetch(`${api}/releases/tags/v${version}`, { headers });
  const online = check.ok ? (await check.json()).assets.map((a) => a.name) : [];
  const missing = expected.filter((name) => !online.includes(name));
  if (missing.length) {
    fail(`Fichiers absents de la release v${version} : ${missing.join(', ')}. Les mises à jour ne fonctionneront pas pour ces plateformes. Relancez la publication.`);
  }

  console.log(`\n✔ Version ${version} publiée : https://github.com/${owner}/${repo}/releases/tag/v${version}`);
  console.log(`  Fichiers en ligne : ${expected.join(', ')}`);
  console.log('  Les applications installées la téléchargeront au prochain démarrage (ou dans les 4 heures).\n');
})().catch((err) => fail(err.message));

function bump(v) {
  const [a, b, c] = v.split('.').map(Number);
  return `${a}.${b}.${(c || 0) + 1}`;
}
