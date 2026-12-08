# JUDA — Alerte superviseur

JUDA prévient discrètement toute votre équipe quand un superviseur arrive. Un clic, et tous les collègues connectés reçoivent l'alerte sur leur écran.

## Installation

### Windows

1. Téléchargez la dernière version sur la page [**Releases**](https://github.com/Jerry-offishal/AltDG/releases/latest) (fichier `JUDA-Setup-….exe`).
2. Lancez le fichier et suivez l'installation.
3. Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.

### Linux

1. Téléchargez le fichier `JUDA-….AppImage` sur la page [**Releases**](https://github.com/Jerry-offishal/AltDG/releases/latest).
2. Rendez-le exécutable : clic droit → **Propriétés** → **Autoriser l'exécution du fichier comme un programme**. En ligne de commande : `chmod +x JUDA-*.AppImage`.
3. Double-cliquez dessus pour lancer JUDA.

Le fichier ne se lance pas ? Sur Ubuntu 22.04 et suivants, installez la bibliothèque FUSE : `sudo apt install libfuse2` (sur Ubuntu 24.04 : `sudo apt install libfuse2t64`).

Ensuite, l'app se met à jour toute seule, sous Windows comme sous Linux.

## Démarrer

Tout le monde doit être sur le **même réseau** (le même Wi-Fi ou le même réseau de bureau).

### Créer une session (une personne de l'équipe)

1. Indiquez votre nom.
2. Ouvrez l'onglet **Créer une session**, donnez-lui un nom et, si vous le souhaitez, un code d'accès.
3. Cliquez sur **Créer la session**.
4. Si Windows demande l'autorisation du pare-feu, cochez **Réseaux privés** et validez.

Vous êtes l'administrateur. **Gardez JUDA ouvert** : si vous le quittez, la session se ferme pour tout le monde.

### Rejoindre une session

1. Indiquez votre nom.
2. Dans l'onglet **Rejoindre**, la session de votre équipe apparaît toute seule. Saisissez le code si on vous en a donné un, puis cliquez sur **Rejoindre**.

Elle n'apparaît pas ? Ouvrez **Connexion manuelle par adresse IP** et saisissez l'adresse affichée sous le nom de la session, chez l'administrateur.

## Donner l'alerte

- Cliquez sur le **gros bouton rouge**,
- ou appuyez sur **Ctrl + Alt + A**, depuis n'importe quelle application, même si JUDA est caché.

Vous pouvez ajouter une précision avant d'envoyer, par exemple « couloir B ».

Chez vos collègues, un bandeau rouge apparaît en haut à droite de l'écran pendant 10 secondes, avec un petit carillon. Cliquez sur le bandeau pour le fermer.

## Envoyer un message

Appuyez sur **Ctrl + Alt + M**, depuis n'importe quelle application. Vous pouvez aussi cliquer sur **Écrire un message** dans JUDA.

1. Dans **À**, choisissez **Toute la session** ou une personne. Si vous choisissez une personne, le message est **privé** : elle seule le reçoit.
2. Écrivez votre message, 500 caractères au maximum.
3. Appuyez sur **Entrée** pour envoyer. Utilisez **Maj + Entrée** pour aller à la ligne, et **Échap** pour fermer sans envoyer.

Pour écrire directement à quelqu'un, vous pouvez aussi cliquer sur **Écrire** à côté de son nom.

Les messages reçus s'affichent en bas à droite de l'écran. Ils sont en bleu pour la session et en violet pour les messages privés. Cliquez sur **Répondre** pour lui répondre en privé.

**Rien n'est enregistré.** Les messages ne sont conservés nulle part : ni sur votre ordinateur, ni chez l'administrateur. JUDA affiche uniquement les **5 derniers messages** : les plus anciens sont effacés au fur et à mesure. Ces messages restent visibles tant que vous êtes dans la session, puis disparaissent dès que vous la quittez.

## Bon à savoir

- **Fermer la fenêtre ne quitte pas l'app** : JUDA reste dans la zone de notification (près de l'horloge) et vous continuez à recevoir les alertes. Pour quitter vraiment, faites un clic droit sur l'icône rouge, puis **Quitter**.
- **Couper le son** : décochez **Son**, sous le bouton d'alerte.
- **Mises à jour** : quand une nouvelle version est prête, un bandeau vous propose de **Redémarrer**. Sinon, elle s'installe à la prochaine fermeture de JUDA.
- **Coupure réseau** : JUDA se reconnecte tout seul.
- **Administrateur** : vous voyez qui est connecté et pouvez retirer quelqu'un avec **Retirer**.

## Un problème ?

| Problème | Solution |
|---|---|
| La session n'apparaît pas | Vérifiez que vous êtes sur le même réseau que l'administrateur, ou utilisez la connexion manuelle. |
| « Aucune session trouvée à cette adresse » | L'administrateur a peut-être fermé JUDA, ou son pare-feu bloque l'app : il doit autoriser JUDA sur les **réseaux privés**. |
| « Code d'accès incorrect » | Demandez le code à l'administrateur. |
| Un raccourci est barré | Une autre application l'utilise déjà : utilisez le bouton correspondant dans JUDA. |
| Linux : l'icône n'apparaît pas près de l'horloge | Sur GNOME (Ubuntu), installez l'extension **AppIndicator** si elle n'est pas déjà active. |
| Linux : les raccourcis Ctrl + Alt + A / M ne marchent pas | Certains bureaux récents (Wayland) bloquent les raccourcis globaux : utilisez les boutons de JUDA, ou ouvrez une session « Ubuntu sur Xorg ». |
| « Messagerie indisponible » | L'administrateur de la session utilise une ancienne version : il doit redémarrer JUDA pour installer la mise à jour. |
| « … utilise une ancienne version » | Cette personne doit redémarrer JUDA pour installer la mise à jour. |
