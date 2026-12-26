// Vérifie les titres, images et quantités de l'atelier, y compris à deux sur la même base.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const catalogue = () => JSON.parse(readFileSync(new URL("../donnees/cartes.json", import.meta.url), "utf8")).cartes;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
/** Chaque personne a son propre exemplaire du module, comme dans deux navigateurs. */
const ouvrir = async () => { const m = await import(`../js/retouches.js?${++n}`), cartes = catalogue(); m.demarrer(cartes); await m.attendrePret(1000); return { m, cartes, c: (id) => cartes.find((x) => x.id === id) }; };

/** Base commune simulée, avec les mêmes règles que la vraie : update complète un document existant, set le remplace. */
function base({ droit = true } = {}) {
  const docs = {}, abonnes = [], gel = (x) => (x === undefined ? undefined : structuredClone(x));
  const fusion = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === "object" ? fusion(a[k] && typeof a[k] === "object" ? a[k] : {}, v) : v; return a; };
  const snap = (p) => ({ exists: p in docs, data: () => gel(docs[p]), metadata: { fromCache: false } });
  const refus = () => { if (!droit) throw { code: "invalid_argument" }; };
  const doc = (p) => ({
    get: async () => snap(p),
    set: async (d) => { await pause(5); refus(); docs[p] = gel(d); abonnes.forEach((f) => f()); },
    update: async (d) => { await pause(5); refus(); if (!(p in docs)) throw { code: "invalid_argument" }; docs[p] = fusion(docs[p], gel(d)); abonnes.forEach((f) => f()); },
    onSnapshot: (f) => { const g = () => f(snap(p)); abonnes.push(g); setTimeout(g, 1); },
  });
  globalThis.claude = { use: async (nom) => ({ db: { doc }, user: { can: async () => droit }, assets: { upload: async () => ({ id: "a".repeat(32) }) } })[nom] ?? null };
  return docs;
}

test("Titres : repris sur les cartes jumelles et dans les textes qui les citent", async () => {
  delete globalThis.claude;
  const { m, c } = await ouvrir();
  m.modifier({ titres: Object.fromEntries(m.famille(c("ave-zombie")).map((x) => [x.id, "Goule"])) });
  assert.equal(c("ave-zombie").nom, "Goule"); assert.equal(c("exp-zombie").nom, "Goule");
  assert.match(c("ave-comete-millenaire").texte, /les cartes Assurance vie ne pourront/);
  m.modifier({ titres: { "loot-repromaton": "Contrat $1 d'enfer" } });
  assert.match(c("ave-comete-millenaire").texte, /les cartes Contrat \$1 d'enfer ne pourront/);
  m.modifier({ titres: { "loot-repromaton": null } });
  assert.match(c("ave-comete-millenaire").texte, /les cartes Assurance vie ne pourront/); assert.equal(c("loot-repromaton").nom, "Assurance vie");
  // Une carte « Exploration » renommée ne change pas les textes qui parlent du paquet Exploration.
  const e = c("loot-porte-muree"), avant = e.texte; m.modifier({ titres: { "ave-exploration": "Le Donjon" } }); assert.equal(e.texte, avant);
});
test("Titres : une valeur vide, trop longue ou étrange ne passe pas telle quelle", async () => {
  const { m, c } = await ouvrir();
  for (const t of ["", "   ", "???", 12, { a: 1 }]) assert.equal(m.titreValide(t), null);
  assert.equal(m.titreValide("  Le   Zombie  "), "Le Zombie"); assert.equal(m.titreValide("x".repeat(90)).length, m.TITRE_MAX);
  m.modifier({ titres: { "ave-slime": " " }, images: { "ave-slime": { surface: "https://exemple.fr/a.png" } } });
  assert.equal(c("ave-slime").nom, "Slime"); assert.equal(c("ave-slime").image, "slime.webp");
});
test("Images : la face Intérieur d'un personnage se change à part", async () => {
  const { m, c } = await ouvrir(), u = "data:image/webp;base64,AAAA", h = c("hero-le-troll"), { image, imageInterieur } = h;
  m.modifier({ images: { [h.id]: { interieur: u } } }); assert.equal(h.image, image); assert.equal(h.imageInterieur, u);
  m.modifier({ images: { [h.id]: { interieur: null, surface: u } } }); assert.equal(h.image, u); assert.equal(h.imageInterieur, imageInterieur);
});
test("Partage : deux auteurs voient les changements l'un de l'autre et ne s'effacent pas", async () => {
  const docs = base(), a = await ouvrir(), b = await ouvrir();
  assert.equal(a.m.etat().mode, "partage");
  a.m.modifier({ titres: { "loot-repromaton": "Police d'assurance" } });
  await pause(700);
  assert.equal(b.c("loot-repromaton").nom, "Police d'assurance");
  // Au même moment, sur des cartes différentes puis sur la même carte.
  a.m.modifier({ quantites: { "ave-netrunner": 7 } });
  b.m.modifier({ titres: { "ave-netrunner": "Pirate" }, images: { "ave-netrunner": { surface: await b.m.deposerImage(new Blob(["x"])) } } });
  await pause(700);
  for (const x of [a, b]) { assert.equal(x.m.lireQuantites()["ave-netrunner"], 7); assert.equal(x.c("ave-netrunner").nom, "Pirate"); assert.equal(x.c("ave-netrunner").image, `/_blob/${"a".repeat(32)}`); assert.ok(x.m.etat().enregistre); }
  b.m.modifier({ titres: { "loot-repromaton": null }, quantites: { "ave-netrunner": null } });
  await pause(700);
  assert.equal(a.c("loot-repromaton").nom, "Assurance vie"); assert.deepEqual(a.m.lireQuantites(), {});
  assert.deepEqual(Object.keys(docs), ["atelier/cartes"]);
  // Une troisième personne qui ouvre le jeu plus tard retrouve le tout.
  assert.equal((await ouvrir()).c("ave-netrunner").nom, "Pirate");
});
test("Partage : sans droit de modification, on voit les cartes sans pouvoir les changer", async () => {
  base({ droit: false }); const { m, c } = await ouvrir();
  assert.equal(m.etat().mode, "lecture"); m.modifier({ titres: { "ave-slime": "Gelée" } }); assert.equal(c("ave-slime").nom, "Slime");
});
test("Partie sauvegardée : ni un titre ni une image ne la rendent invalide, une valeur si", async () => {
  const { empreinteDe } = await import("../js/retouches.js"), c = catalogue(), e = empreinteDe(c);
  Object.assign(c[3], { nom: "Autre", image: "x", texte: "y" }); assert.equal(empreinteDe(c), e);
  c.find((x) => x.id === "ave-zombie").power++; assert.notEqual(empreinteDe(c), e);
});
