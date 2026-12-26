#!/bin/sh
# Assemble la version pour les testeurs dans le dossier « joueurs » : le jeu seul, sans l'atelier, les outils ni l'historique.
# L'hébergeur lance cette commande à chaque mise à jour du dépôt (voir wrangler.jsonc).
set -eu
cd "$(dirname "$0")/.."
D=joueurs
rm -rf "$D"
sh outils/preparer-page.sh "$D"
rm "$D/js/atelier.js" "$D/js/cadrage.js"
cp donnees/version-joueurs.json "$D/donnees/"
sed 's/<html lang="fr">/<html lang="fr" data-version="joueurs">/; /claude:search/d' index.html > "$D/index.html"
grep -q 'data-version="joueurs"' "$D/index.html"
# Le jeu ne doit pas apparaître dans les moteurs de recherche. Pas de robots.txt : il empêcherait aussi Google Sites de lire la page.
printf '/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n' > "$D/_headers"
