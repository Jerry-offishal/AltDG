# AltDG — Alerte superviseur

AltDG prévient discrètement toute votre équipe quand un superviseur arrive. Un clic, et tous les collègues connectés reçoivent l'alerte sur leur écran.

## Installation

1. Téléchargez la dernière version sur la page [**Releases**](https://github.com/Jerry-offishal/AltDG/releases/latest) (fichier `AltDG-Setup-….exe`).
2. Lancez le fichier et suivez l'installation.
3. Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.

Ensuite, l'app se met à jour toute seule.

## Démarrer

Tout le monde doit être sur le **même réseau** (le même Wi-Fi ou le même réseau de bureau).

### Créer une session (une personne de l'équipe)

1. Indiquez votre nom.
2. Ouvrez l'onglet **Créer une session**, donnez-lui un nom et, si vous le souhaitez, un code d'accès.
3. Cliquez sur **Créer la session**.
4. Si Windows demande l'autorisation du pare-feu, cochez **Réseaux privés** et validez.

Vous êtes l'administrateur. **Gardez AltDG ouvert** : si vous le quittez, la session se ferme pour tout le monde.

### Rejoindre une session

1. Indiquez votre nom.
2. Dans l'onglet **Rejoindre**, la session de votre équipe apparaît toute seule. Saisissez le code si on vous en a donné un, puis cliquez sur **Rejoindre**.

Elle n'apparaît pas ? Ouvrez **Connexion manuelle par adresse IP** et saisissez l'adresse affichée sous le nom de la session, chez l'administrateur.

## Donner l'alerte

- Cliquez sur le **gros bouton rouge**,
- ou appuyez sur **Ctrl + Alt + A**, depuis n'importe quelle application, même si AltDG est caché.

Vous pouvez ajouter une précision avant d'envoyer, par exemple « couloir B ».

Chez vos collègues, un bandeau rouge apparaît en haut à droite de l'écran pendant 10 secondes, avec un petit carillon. Cliquez sur le bandeau pour le fermer.

## Bon à savoir

- **Fermer la fenêtre ne quitte pas l'app** : AltDG reste près de l'horloge Windows et vous continuez à recevoir les alertes. Pour quitter vraiment, faites un clic droit sur l'icône rouge, puis **Quitter**.
- **Couper le son** : décochez **Son**, sous le bouton d'alerte.
- **Mises à jour** : quand une nouvelle version est prête, un bandeau vous propose de **Redémarrer**. Sinon, elle s'installe à la prochaine fermeture d'AltDG.
- **Coupure réseau** : AltDG se reconnecte tout seul.
- **Administrateur** : vous voyez qui est connecté et pouvez retirer quelqu'un avec **Retirer**.

## Un problème ?

| Problème | Solution |
|---|---|
| La session n'apparaît pas | Vérifiez que vous êtes sur le même réseau que l'administrateur, ou utilisez la connexion manuelle. |
| « Aucune session trouvée à cette adresse » | L'administrateur a peut-être fermé AltDG, ou son pare-feu bloque l'app : il doit autoriser AltDG sur les **réseaux privés**. |
| « Code d'accès incorrect » | Demandez le code à l'administrateur. |
| Le raccourci Ctrl + Alt + A est barré | Une autre application l'utilise déjà : utilisez le bouton rouge. |
