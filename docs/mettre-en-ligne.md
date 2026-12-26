# Mettre le jeu en ligne pour les testeurs

Le dépôt GitHub reste privé. Cloudflare le lit, assemble la version pour les testeurs (le jeu seul, sans l'atelier) et la met en ligne à une adresse que l'on pose dans le site Google. À chaque mise à jour du dépôt, le jeu en ligne suit tout seul.

## 1. Relier Cloudflare au dépôt (une seule fois, par le propriétaire du dépôt)
1. Créer un compte gratuit sur https://dash.cloudflare.com/sign-up.
2. Ouvrir « Workers & Pages », puis créer une application à partir d'un dépôt GitHub.
3. Autoriser Cloudflare sur GitHub en choisissant « Only select repositories », puis `nova-aldebaran` seulement.
4. Garder le nom `nova-aldebaran` et ne rien changer aux autres réglages : ils sont dans `wrangler.jsonc`.
5. Valider avec « Save and Deploy ». L'adresse du jeu finit par `.workers.dev`.

## 2. Poser le jeu dans le site Google (par la personne qui gère le site)
1. Dans Google Sites, ouvrir l'onglet « Pages », puis ajouter une page de type « Intégration pleine page » (« Full page embed »).
2. Coller l'adresse du jeu, insérer, puis publier le site.

Sur téléphone, le bouton « Jouer en plein écran » ouvre le jeu dans son propre onglet.

## 3. Recevoir les avis
L'adresse d'un questionnaire Google Forms se met dans `donnees/version-joueurs.json`, à la ligne `lienAvis`. Le bouton « Donner mon avis » apparaît alors à l'accueil, dans le menu et en fin de partie.

## Ce que voient les testeurs
- Les quantités, titres et images viennent de `donnees/version-joueurs.json`, une copie de l'atelier. Un changement fait dans l'atelier n'y arrive qu'à la mise à jour suivante de ce fichier.
- Le dépôt, son historique et ses outils restent invisibles. Le jeu lui-même est public : ses cartes et son code peuvent être copiés par une personne qui y a accès.
