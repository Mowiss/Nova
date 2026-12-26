#!/bin/sh
# Rassemble les seuls fichiers utiles au jeu, pour les envoyer à son adresse privée sur claude.ai.
# Usage : sh outils/preparer-page.sh <dossier vide>
set -eu
D=${1:?Indiquez un dossier vide}
mkdir -p "$D/js/externes" "$D/docs"
[ -z "$(ls -A "$D/docs")" ] || { echo "Le dossier n'est pas vide."; exit 1; }
cp index.html manifest.webmanifest sw.js "$D/"
cp -r style polices images donnees "$D/"
cp js/*.js "$D/js/"
cp -r js/moteur "$D/js/"
cp js/externes/qrcode.js js/externes/LISEZMOI.md "$D/js/externes/"
cp docs/livret-regles.md "$D/docs/"
cp icones/LICENCE-Lucide.txt "$D/docs/licence-icones-LICENCE-Lucide.txt"
rm "$D/js/galerie.js" "$D/donnees/quantites-avant-0.8.json" "$D/donnees/version-joueurs.json"
