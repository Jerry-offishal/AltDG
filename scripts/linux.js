'use strict';
// Lance la compilation Linux : via WSL depuis Windows, directement depuis Linux.
// npm run dist:linux  -> compile seulement (résultat dans dist/)

const { spawnSync } = require('child_process');
const path = require('path');

const SCRIPT = path.join(__dirname, 'build-linux.sh');

function toWslPath(winPath) {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(winPath);
  if (!m) throw new Error('Chemin inattendu : ' + winPath);
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
}

// mode : 'build' ou 'publish'. Renvoie true si tout s'est bien passé.
function runLinuxBuild(mode, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  if (process.platform === 'win32') {
    // WSLENV transmet les variables Windows à WSL (ici le jeton GitHub).
    const forward = ['GH_TOKEN/u', 'EP_GH_IGNORE_TIME/u'];
    env.WSLENV = [env.WSLENV, ...forward].filter(Boolean).join(':');
    const probe = spawnSync('wsl', ['-l', '-q'], { encoding: 'utf16le' });
    if (probe.status !== 0) {
      console.error('WSL est introuvable : la version Linux ne peut pas être compilée sur ce poste.');
      return false;
    }
    const r = spawnSync('wsl', ['-d', 'Ubuntu', '--', 'bash', toWslPath(SCRIPT), mode], { stdio: 'inherit', env });
    return r.status === 0;
  }
  const r = spawnSync('bash', [SCRIPT, mode], { stdio: 'inherit', env });
  return r.status === 0;
}

module.exports = { runLinuxBuild };

if (require.main === module) {
  process.exit(runLinuxBuild('build') ? 0 : 1);
}
