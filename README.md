# AltDG — Alerte superviseur


Application de bureau (Electron) pour réseau local. Un administrateur crée une session, les membres la rejoignent, et n'importe quel membre peut envoyer une alerte « Superviseur en approche » à tous les autres.

## Utilisation

1. **Admin** : onglet *Créer une session* → nom de session, code d'accès facultatif → *Créer la session*.
2. **Membres** : la session apparaît automatiquement dans *Rejoindre* (même réseau local). Sinon, utiliser *Connexion manuelle* avec l'adresse IP affichée chez l'admin (port 47800 par défaut).
3. **Alerte** : gros bouton rouge, ou raccourci global **Ctrl+Alt+A** depuis n'importe quelle application. Une précision facultative peut être ajoutée (ex. « couloir B »).
4. Chez les autres membres, un bandeau rouge s'affiche 10 s au premier plan, en haut à droite, avec un carillon (désactivable via *Son*).

En session, fermer la fenêtre la réduit dans la zone de notification : les alertes continuent d'arriver. Pour quitter : clic droit sur l'icône → *Quitter*.

L'admin voit les membres connectés et peut les retirer. Fermer la session déconnecte tout le monde. Si la connexion tombe, l'app se reconnecte seule (environ 30 s d'essais).

## Réseau

- L'app de l'admin héberge la session : elle doit rester ouverte.
- Ports : **47800/TCP** (session, ou le suivant libre) et **47801/UDP** (découverte automatique).
- Au premier lancement d'une session, Windows demande l'autorisation du pare-feu : cocher *Réseaux privés*.
- Une alerte par personne toutes les 5 s au maximum.

## Mises à jour

L'app installée vérifie GitHub Releases 10 s après son démarrage, puis toutes les 4 heures. Quand une nouvelle version existe, elle la télécharge en arrière-plan. Un bandeau « Redémarrer » apparaît alors, et la mise à jour s'installe toute seule à la prochaine fermeture si personne ne clique.

### Mise en place (une seule fois)

1. Créer un dépôt **public** sur GitHub (ex. `altdg`), sans rien dedans.
2. Dans [package.json](package.json), `build.publish` : remplacer `owner` par votre identifiant GitHub (et `repo` si le dépôt porte un autre nom).
3. Créer un jeton : GitHub → *Settings* → *Developer settings* → *Fine-grained tokens* → accès au seul dépôt `altdg`, permission **Contents : Read and write**.

### Publier une version

```powershell
# 1. augmenter "version" dans package.json (ex. 1.1.0 -> 1.2.0)
# 2. puis :
$env:GH_TOKEN = "votre_jeton"
npm run release
```

Le script vérifie le compte, le jeton, que le dépôt est public et que la version n'est pas déjà publiée. Il compile ensuite l'installeur et le publie.

### Compatibilité entre versions

Pendant une transition, des versions différentes se retrouvent dans la même session. On peut **ajouter** des types de messages, puisque les anciennes versions ignorent ceux qu'elles ne connaissent pas. En revanche, il ne faut pas modifier ni supprimer les messages `join`, `welcome`, `members`, `alert`, `alert-ack`, `alert-rejected` et `ended`, ni leurs champs.

## Développement

```bash
npm install
npm start              # lancer l'app
npm run start:multi    # autoriser plusieurs instances sur un même poste (tests)
npm test               # test du protocole (serveur + clients)
npm run dist           # installeur Windows dans dist/ (sans publier)
npm run release        # compiler et publier sur GitHub Releases
```

| Fichier | Rôle |
|---|---|
| `src/main.js` | Processus principal : fenêtres, zone de notification, raccourci, IPC |
| `src/server.js` | Serveur de session WebSocket (hébergé chez l'admin) |
| `src/client.js` | Client de session avec reconnexion automatique |
| `src/discovery.js` | Annonce et découverte des sessions en UDP |
| `src/updater.js` | Mises à jour automatiques (GitHub Releases) |
| `scripts/release.js` | Vérifications puis publication d'une version |
| `src/renderer/` | Interface (accueil, session, bandeau d'alerte) |
