// Page cartes.html : l'atelier des cartes, ouvert sans passer par le jeu.
import { el } from "./carte.js";
import { montrerAtelier } from "./atelier.js";
import { demarrer } from "./retouches.js";

const zone = document.querySelector("#atelier"), fiche = document.querySelector("#fiche");
fiche.addEventListener("click", (e) => { if (e.target === fiche) fiche.close(); });
try {
  const reponse = await fetch("donnees/cartes.json", { cache: "no-cache" });
  if (!reponse.ok) throw new Error(reponse.status);
  const { cartes } = await reponse.json();
  demarrer(cartes);
  montrerAtelier(zone, { cartes, fermer: () => { location.href = "jeu.html"; }, retour: "Jouer" });
} catch (erreur) {
  console.error(erreur);
  zone.replaceChildren(el("p", "vide-liste", "Les cartes n'ont pas pu être chargées. Vérifiez la connexion, puis rechargez la page."));
}
