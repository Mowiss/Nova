# Jouer à plusieurs

## Pour jouer
1. **Créer :** onglet « À plusieurs », un pseudo, puis « Créer une partie ».
2. **Inviter :** les autres scannent le QR code, ouvrent le lien ou saisissent le code à 5 caractères. De 2 à 6 joueurs, chacun sur son appareil, sans compte.
3. **Régler et lancer :** l'hôte choisit l'objectif, le temps pour réagir et le nombre d'adversaires gérés par l'ordinateur.

**Un joueur perd sa connexion ?** Il rouvre le même lien et retrouve sa place. Si la table l'attend, un autre joueur peut confier sa place à l'ordinateur ; il la reprend à son retour. Un retardataire peut aussi prendre la place d'un ordinateur.

## Relier le jeu à Firebase (à faire une seule fois)
Les noms des menus peuvent varier un peu selon la langue de la console.

1. Ouvrir https://console.firebase.google.com et créer un projet nommé `nova-aldebaran`. Google Analytics est inutile : le désactiver.
2. Menu **Realtime Database**, **Créer une base de données** : emplacement **Belgique (europe-west1)**, puis **mode verrouillé**.
3. Onglet **Règles** de cette base : tout remplacer par le contenu de [`outils/firebase-regles.json`](../outils/firebase-regles.json), puis **Publier**.
4. Menu **Authentication**, **Commencer**, onglet **Mode de connexion** : activer **Anonyme**.
5. **Paramètres du projet** (roue dentée), section **Vos applications**, icône Web `</>` : nommer l'application `NOVA`, sans cocher Hosting. Copier le bloc `firebaseConfig` affiché.

Ce bloc va dans `donnees/enligne.json`. Il n'est pas secret : il désigne la base, et ce sont les règles de l'étape 3 qui la protègent.

## Ce qui est enregistré
Des pseudos et les choix de cartes, rien d'autre. Seul celui qui connaît le code d'une partie peut la lire. Les parties créées depuis un appareil y sont effacées au bout d'une semaine, à la création suivante.

**Limite connue :** chaque appareil connaît toute la partie. Un joueur très technique pourrait donc voir les cartes des autres. C'est sans importance pour des essais entre amis, pas pour un jeu ouvert à tous.
