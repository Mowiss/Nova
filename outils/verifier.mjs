// Contrôle le fichier des cartes. À lancer avec : node outils/verifier.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { EFFETS } from "../js/moteur/effets.js";

const racine = new URL("../", import.meta.url);
const { cartes } = JSON.parse(readFileSync(new URL("donnees/cartes.json", racine), "utf8"));
const TYPES = {
  personnage: ["heros"], aventure: ["quete", "rencontre", "environnement", "creature"], exploration: ["rencontre", "creature"],
  loot: ["armure", "sac", "arme", "objet", "mod", "consommable", "bastos", "fourberie"],
};
TYPES.depart = TYPES.loot;
const erreurs = [];
const identifiants = new Set(cartes.map((c) => c.id));
const vus = new Set();
const images = new Set();
for (const c of cartes) {
  const probleme = (texte) => erreurs.push(`${c.id || c.nom} : ${texte}`);
  if (!/^[a-z0-9-]+$/.test(c.id || "")) probleme("identifiant invalide");
  if (vus.has(c.id)) probleme("identifiant en double");
  vus.add(c.id);
  if (!TYPES[c.pile]?.includes(c.type)) probleme(`type « ${c.type} » interdit dans la pioche « ${c.pile} »`);
  if (!c.nom?.trim() || !c.texte?.trim()) probleme("nom ou texte vide");
  if (/\u2014/.test(c.nom + c.texte)) probleme("tiret cadratin dans le texte");
  if (!Number.isInteger(c.quantite) || c.quantite < 0) probleme("quantité invalide"); // 0 : carte en réserve, à remettre en jeu dans l’atelier
  if (c.type === "creature" && !(c.power > 0 && c.recompense)) probleme("créature sans POWER ou sans récompense");
  if (c.type === "arme" && !(c.mains && c.familles?.length)) probleme("arme sans mains ou sans famille");
  if (c.type === "armure" && !["tete", "torse", "pieds"].includes(c.emplacement)) probleme("équipement sans emplacement");
  if (!Array.isArray(c.effets)) probleme("liste d'effets absente");
  for (const e of c.effets ?? []) {
    const modele = EFFETS[e.type];
    if (!modele) { probleme(`effet inconnu : ${e.type}`); continue; }
    const connus = { ...modele.params, ...modele.facultatifs };
    for (const cle of Object.keys(modele.params)) if (!(cle in e)) probleme(`effet « ${e.type} » : il manque « ${cle} »`);
    for (const [cle, v] of Object.entries(e)) {
      if (cle === "type") continue;
      if (!(cle in connus)) probleme(`effet « ${e.type} » : « ${cle} » inattendu`);
      if (connus[cle] === "nombre" && typeof v !== "number") probleme(`effet « ${e.type} » : « ${cle} » doit être un nombre`);
      for (const id of JSON.stringify(v).match(/(?:hero|ave|exp|loot|dep)-[a-z0-9-]+/g) ?? []) if (!identifiants.has(id)) probleme(`effet « ${e.type} » : carte inconnue ${id}`);
    }
  }
  if (c.jumelle) {
    // Une carte du paquet de départ est la copie exacte d'une carte Loot : seule sa quantité est différente.
    const regles = ({ id, pile, quantite, origine, origineQuantite, jumelle, note, ...reste }) => JSON.stringify(Object.entries(reste).sort(([a], [b]) => (a < b ? -1 : 1)));
    const modele = cartes.find((x) => x.id === c.jumelle);
    if (!modele || regles(modele) !== regles(c)) probleme(`différente de sa jumelle ${c.jumelle}`);
  }
  for (const image of [c.image, c.imageInterieur].filter(Boolean)) {
    images.add(image);
    if (!existsSync(new URL(`images/cartes/${image}`, racine))) probleme(`image introuvable : ${image}`);
  }
}
for (const f of readdirSync(new URL("images/cartes/", racine))) if (!images.has(f)) erreurs.push(`image inutilisée : ${f}`);

const totaux = {};
for (const c of cartes) totaux[c.pile] = (totaux[c.pile] || 0) + c.quantite;
console.log(`${cartes.length} cartes différentes, ${images.size} images.`, totaux);
if (erreurs.length) {
  console.error(erreurs.join("\n"));
  process.exit(1);
}
console.log("Tout est en ordre.");
