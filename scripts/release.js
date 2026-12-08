'use strict';
// Publie une nouvelle version sur GitHub Releases, pour Windows et Linux : npm run release
// Prérequis : variable d'environnement GH_TOKEN (jeton GitHub avec accès « Contents: Read and write » au dépôt),
//             modifications commitées et poussées sur GitHub.
//
// Déroulé : tag -> release en BROUILLON (invisible des utilisateurs) -> envoi Windows -> envoi Linux
//           -> vérification des fichiers -> publication. Si une étape échoue, rien n'est publié.
//
// Options :
//   --win-only     publier sans version Linux
//   --linux-only   reprendre après un échec Linux (Windows déjà envoyé dans le brouillon)
//   --repair       remplacer une release déjà publiée mais incomplète (fichiers manquants)

const { spawnSync, execSync } = require('child_process');
const path = require('path');
const pkg = require('../package.json');
const { runLinuxBuild } = require('./linux');

const args = process.argv.slice(2);
const BUILD_WIN = !args.includes('--linux-only');
const BUILD_LINUX = !args.includes('--win-only');
const WITH_LINUX = !args.includes('--win-only');
const REPAIR = args.includes('--repair');

function fail(message) {
  console.error('\n✖ ' + message + '\n');
  process.exit(1);
}

function git(cmd) {
  return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

(async () => {
  const { owner, repo } = pkg.build.publish;
  const version = pkg.version;
  const tag = `v${version}`;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;

  if (!owner || owner === 'VOTRE-COMPTE-GITHUB') fail('Indiquez votre compte GitHub dans package.json → build.publish.owner.');
  if (!token) fail('Variable GH_TOKEN absente. Dans PowerShell : $env:GH_TOKEN = "votre_jeton" puis relancez npm run release.');
  if (pkg.build.publish.releaseType !== 'draft') fail('build.publish.releaseType doit valoir "draft" dans package.json.');

  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'altdg-release' };
  const gh = async (method, url, body) => {
    const res = await fetch(url.startsWith('http') ? url : api + url, {
      method,
      headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  };

  // 1. Dépôt
  const repoRes = await gh('GET', '');
  if (repoRes.status === 404) fail(`Dépôt ${owner}/${repo} introuvable (ou jeton sans accès à ce dépôt).`);
  if (repoRes.status === 401) fail('Jeton GitHub refusé (expiré ou invalide).');
  if (!repoRes.ok) fail(`GitHub a répondu ${repoRes.status}.`);
  if (repoRes.data.private) fail(`Le dépôt ${owner}/${repo} est privé : les applications installées ne pourront pas télécharger les mises à jour.`);
  const branch = repoRes.data.default_branch;

  // 2. Code commité et poussé : la release doit correspondre au code publié.
  if (git('status --porcelain')) fail('Des modifications ne sont pas commitées. Commitez et poussez-les, puis relancez.');
  const head = git('rev-parse HEAD');
  const remoteBranch = await gh('GET', `/git/ref/heads/${branch}`);
  if (!remoteBranch.ok || remoteBranch.data.object.sha !== head) {
    fail(`Votre dernier commit n'est pas sur GitHub (branche ${branch}). Faites git push, puis relancez.`);
  }

  // 3. Tag (créé sur GitHub s'il n'existe pas)
  const tagRef = await gh('GET', `/git/ref/tags/${tag}`);
  if (!tagRef.ok) {
    const created = await gh('POST', '/git/refs', { ref: `refs/tags/${tag}`, sha: head });
    if (!created.ok) fail(`Impossible de créer le tag ${tag} (${created.status}).`);
    console.log(`→ Tag ${tag} créé sur ${head.slice(0, 7)}`);
  } else if (tagRef.data.object.sha !== head) {
    console.warn(`⚠ Le tag ${tag} existe déjà et pointe sur ${tagRef.data.object.sha.slice(0, 7)} (pas sur votre dernier commit). Il est conservé.`);
  }

  // 4. Release en brouillon (créée ici pour éviter que electron-builder en crée plusieurs en parallèle)
  const findRelease = async () => {
    const list = await gh('GET', '/releases?per_page=100');
    if (!list.ok) fail(`Lecture des releases impossible (${list.status}).`);
    return list.data.find((r) => r.tag_name === tag) || null;
  };
  const expected = [
    `JUDA-Setup-${version}.exe`, 'latest.yml',
    ...(WITH_LINUX ? [`JUDA-${version}.AppImage`, 'latest-linux.yml'] : []),
  ];

  let release = await findRelease();
  if (release && !release.draft) {
    const names = release.assets.map((a) => a.name);
    const missing = expected.filter((n) => !names.includes(n));
    if (!missing.length) fail(`La version ${version} est déjà publiée et complète. Augmentez "version" dans package.json (ex. ${bump(version)}).`);
    if (!REPAIR) {
      fail(`La version ${version} est publiée mais incomplète (manque : ${missing.join(', ')}).\n  Pour la remplacer : npm run release -- --repair`);
    }
    const del = await gh('DELETE', `/releases/${release.id}`);
    if (!del.ok) fail(`Suppression de la release incomplète impossible (${del.status}).`);
    console.log(`→ Release ${tag} incomplète supprimée (le tag est conservé)`);
    release = null;
  }
  if (!release) {
    const created = await gh('POST', '/releases', { tag_name: tag, name: version, draft: true });
    if (!created.ok) fail(`Création du brouillon impossible (${created.status}) : ${created.data?.message || ''}`);
    release = created.data;
    console.log(`→ Brouillon de release ${tag} créé`);
  } else {
    console.log(`→ Brouillon de release ${tag} existant réutilisé`);
  }

  console.log(`\n→ Publication de JUDA ${version} sur github.com/${owner}/${repo}\n`);
  const env = { ...process.env, GH_TOKEN: token };

  // 5. Windows
  if (BUILD_WIN) {
    console.log('— Windows —');
    const builder = path.join(__dirname, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder');
    const result = spawnSync(builder, ['--win', '--publish', 'always'], { stdio: 'inherit', shell: true, env });
    if (result.status !== 0) fail('La compilation ou l\'envoi Windows a échoué (voir ci-dessus). Rien n\'a été publié.');
  }

  // 6. Linux
  if (BUILD_LINUX) {
    console.log('\n— Linux —');
    if (!runLinuxBuild('publish', { GH_TOKEN: token })) {
      fail('La compilation ou l\'envoi Linux a échoué. Rien n\'a été publié.\n  Après correction : npm run release -- --linux-only\n  Ou sans Linux     : npm run release -- --win-only');
    }
  }

  // 7. Vérification puis publication
  release = await findRelease();
  const online = release ? release.assets.map((a) => a.name) : [];
  const missing = expected.filter((n) => !online.includes(n));
  if (missing.length) fail(`Fichiers absents du brouillon ${tag} : ${missing.join(', ')}. Rien n'a été publié : relancez npm run release.`);

  const published = await gh('PATCH', `/releases/${release.id}`, { draft: false, make_latest: 'true' });
  if (!published.ok) fail(`Les fichiers sont en ligne mais la publication a échoué (${published.status}) : publiez le brouillon depuis GitHub.`);

  console.log(`\n✔ Version ${version} publiée : ${published.data.html_url}`);
  console.log(`  Fichiers : ${expected.join(', ')}`);
  console.log('  Les applications installées la téléchargeront au prochain démarrage (ou dans les 4 heures).\n');
})().catch((err) => fail(err.message));

function bump(v) {
  const [a, b, c] = v.split('.').map(Number);
  return `${a}.${b}.${(c || 0) + 1}`;
}
