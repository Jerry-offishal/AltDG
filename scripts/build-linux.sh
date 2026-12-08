#!/bin/bash
# Compile la version Linux (AppImage) dans WSL / sous Linux.
# Usage : bash scripts/build-linux.sh [build|publish]
#   build   : compile seulement (par défaut)
#   publish : compile et envoie sur GitHub Releases (nécessite GH_TOKEN)
# Le résultat est recopié dans le dossier dist/ du projet.
set -euo pipefail

MODE="${1:-build}"
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$HOME/altdg-build"
NODE_DIR="$HOME/.altdg-node"
NODE_VERSION="v22.12.0"

# Node autonome, installé une seule fois dans le dossier de l'utilisateur (sans sudo).
if [ ! -x "$NODE_DIR/bin/node" ]; then
  echo "→ Installation de Node $NODE_VERSION dans $NODE_DIR"
  curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-linux-x64.tar.xz" -o /tmp/altdg-node.tar.xz
  mkdir -p "$NODE_DIR"
  tar -xJf /tmp/altdg-node.tar.xz -C "$NODE_DIR" --strip-components=1
  rm -f /tmp/altdg-node.tar.xz
fi
export PATH="$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin"

# Copie du projet dans le système de fichiers Linux (les liens symboliques de l'AppImage l'exigent).
rm -rf "$WORK" && mkdir -p "$WORK"
cd "$PROJECT"
tar --exclude=./node_modules --exclude=./dist --exclude=./.git --exclude=./DEVELOPPEMENT.md -cf - . | tar -xf - -C "$WORK"
cd "$WORK"
npm ci --no-audit --no-fund --loglevel=error

if [ "$MODE" = "publish" ]; then
  if [ -z "${GH_TOKEN:-}" ]; then echo "GH_TOKEN absent dans WSL." >&2; exit 1; fi
  npx electron-builder --linux --publish always
else
  npx electron-builder --linux --publish never
fi

mkdir -p "$PROJECT/dist"
cp -f "$WORK"/dist/*.AppImage "$WORK"/dist/latest-linux.yml "$PROJECT/dist/"
echo "→ Version Linux copiée dans dist/"
