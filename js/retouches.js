// Retouches faites dans l'atelier : quantités, titres et images des cartes.
// Sur claude.ai, elles sont enregistrées avec le jeu : toutes les personnes qui y ont accès voient les mêmes cartes,
// et celles qui peuvent modifier le jeu les changent à leur tour. Ailleurs, elles restent sur l'appareil.
import { nettoyer } from "./moteur/quantites.js";

export const TITRE_MAX = 40;
const DOCUMENT = "atelier/cartes"; // un seul document : { quantites: { id: n }, titres: { id: texte }, images: { id: { surface, interieur } } }
const CLE = "nova-retouches", CLE_QUANTITES = "nova-quantites", CLE_COPIE = "nova-retouches-partagees";
const FACES = { surface: "image", interieur: "imageInterieur" };
/** Ce qui ne change rien au déroulement d'une partie. */
const APPARENCE = new Set(["nom", "texte", "image", "imageInterieur", "note", "origine", "origineQuantite"]);

const lire = (cle) => { try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; } };
const ecrire = (cle, v) => { try { v === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, JSON.stringify(v)); return true; } catch { return false; } };
const objet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const vide = (x) => !objet(x) || !Object.keys(x).length;

/** Ajoute des changements à un état, niveau par niveau. null efface : la carte retrouve sa valeur d'origine. */
export function fusionner(etat, changements, garderNuls = false) {
  const r = { ...etat };
  for (const [k, v] of Object.entries(changements)) {
    if (objet(v)) r[k] = fusionner(objet(r[k]) ? r[k] : {}, v, garderNuls);
    else if (v === null && !garderNuls) delete r[k];
    else r[k] = v;
  }
  return r;
}
/** Identifie les règles d'un catalogue. Un titre ou une image modifiés ne la changent pas : une partie commencée reste valable. */
export function empreinteDe(cartes) {
  return [...JSON.stringify(cartes, (k, v) => (APPARENCE.has(k) ? undefined : v))].reduce((h, x) => (Math.imul(h, 31) + x.charCodeAt(0)) | 0, 7);
}
/** Un titre venu de la base est vérifié comme s'il venait d'être saisi. */
export function titreValide(t) {
  const propre = typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, TITRE_MAX).trim() : "";
  return /[\p{L}\p{N}]/u.test(propre) ? propre : null;
}
const adresse = (v) => (typeof v !== "string" ? null : /^data:image\/(webp|jpeg|png);base64,[\w+/=]+$/.test(v) ? v : /^[\w-]{16,80}$/.test(v) ? `/_blob/${v}` : null);

let cartes = [], origines = {}, quantites = {};
let mode = "appareil"; // attente | partage | lecture | coupe | appareil
let base = {}, envoi = null, enAttente = {}; // état connu, changements en cours d'envoi, changements pas encore envoyés
let document_ = null, existe = false, droit = null, minuterie = null, essais = 0, lent = false, erreur = "";
const abonnes = new Set();
let annoncerPret = () => {};
const pret = new Promise((r) => { annoncerPret = r; });

const courant = () => fusionner(fusionner(base, envoi ?? {}), enAttente);
export const etat = () => ({ mode, lent, erreur, enregistre: !envoi && vide(enAttente), quantites: { ...quantites }, anciennes: mode === "partage" ? nettoyer(cartes, lire(CLE_QUANTITES)) : {} });
export const lireQuantites = () => ({ ...quantites });
export const modifiable = () => mode === "partage" || mode === "appareil";
export const origine = (c) => origines[c.id];
/** Appelle `f` à chaque changement, d'où qu'il vienne. Rend de quoi arrêter. */
export function ecouter(f) { abonnes.add(f); return () => abonnes.delete(f); }
const prevenir = () => { for (const f of [...abonnes]) f(); };

/** Cartes à changer ensemble : même titre d'origine et même type (et, pour une image, même illustration d'origine). */
export function famille(c, image = false) {
  const o = origines[c.id];
  return cartes.filter((x) => x.type === c.type && origines[x.id].nom === o.nom && (!image || origines[x.id].image === o.image));
}
/** Autres cartes dont le texte cite le titre de celle-ci. */
export function citeesPar(c) {
  const m = motif([origines[c.id].nom]);
  return [...new Set(cartes.filter((x) => origines[x.id].nom !== origines[c.id].nom && origines[x.id].texte.search(m) >= 0).map((x) => x.nom))];
}
const echapper = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const motif = (noms) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${noms.sort((a, b) => b.length - a.length).map(echapper).join("|")})(?![\\p{L}\\p{N}])`, "gu");
// Les textes parlent du paquet Exploration, pas de la carte du même nom.
const PAQUETS = ["Aventure", "Exploration", "Loot"];

/** Reporte les retouches sur les cartes elles-mêmes : tout le jeu les voit aussitôt. */
function appliquer() {
  const e = courant(), noms = new Map();
  quantites = nettoyer(cartes, e.quantites);
  for (const c of cartes) {
    const o = origines[c.id], images = objet(e.images?.[c.id]) ? e.images[c.id] : {};
    c.nom = titreValide(e.titres?.[c.id]) ?? o.nom;
    if (c.nom !== o.nom && !PAQUETS.includes(o.nom)) noms.set(o.nom, c.nom);
    for (const [face, champ] of Object.entries(FACES)) { const a = adresse(images[face]) ?? o[champ]; if (a === undefined) delete c[champ]; else c[champ] = a; }
  }
  const m = noms.size ? motif([...noms.keys()]) : null;
  for (const c of cartes) c.texte = m ? origines[c.id].texte.replace(m, (n) => noms.get(n)) : origines[c.id].texte;
}
/** Titres changés, pour le journal : { id: titre } et « ancien → nouveau ». */
export function titresModifies() {
  const l = cartes.filter((c) => c.nom !== origines[c.id].nom);
  return { titres: Object.fromEntries(l.map((c) => [c.id, c.nom])), titresLisibles: [...new Set(l.map((c) => `${origines[c.id].nom} → ${c.nom}`))] };
}

// ------------------------------------------------------------------ Démarrage
/** `fixes` : retouches à appliquer telles quelles, sans atelier (version pour les testeurs). */
export function demarrer(liste, fixes = null) {
  cartes = liste;
  origines = Object.fromEntries(liste.map((c) => [c.id, { nom: c.nom, texte: c.texte, image: c.image, imageInterieur: c.imageInterieur }]));
  const partageable = !fixes && Boolean(globalThis.claude?.use);
  mode = partageable ? "attente" : "appareil";
  // En attendant la réponse de la base, on montre les dernières cartes vues sur cet appareil.
  base = fixes ?? (partageable ? lire(CLE_COPIE) ?? {} : surAppareil());
  appliquer();
  if (partageable) connecter().catch((e) => { console.warn(e); couper(); });
  else annoncerPret();
}
const surAppareil = () => { const l = lire(CLE), q = lire(CLE_QUANTITES); return objet(l) ? l : { quantites: objet(q) ? q : {} }; };
/** Laisse aux cartes partagées le temps d'arriver, sans jamais bloquer longtemps. */
export const attendrePret = (ms) => Promise.race([pret, new Promise((r) => setTimeout(r, ms))]);

async function connecter() {
  const alerte = setTimeout(() => { lent = true; prevenir(); }, 10000);
  const [db, user] = await Promise.all([claude.use("db"), claude.use("user").catch(() => null)]);
  if (!db) {
    clearTimeout(alerte);
    mode = "appareil"; base = surAppareil(); lent = false;
    appliquer(); annoncerPret(); prevenir();
    return;
  }
  droit = await Promise.resolve(user?.can("data.write")).catch(() => null);
  document_ = db.doc(DOCUMENT);
  document_.onSnapshot((snap) => {
    const provisoire = snap.metadata.fromCache;
    if (provisoire && !snap.exists) return; // rien de sûr : on garde la copie de l'appareil
    existe = snap.exists;
    base = fusionner({}, snap.data() ?? {});
    if (!provisoire) {
      clearTimeout(alerte);
      lent = false;
      mode = droit === false ? "lecture" : "partage";
      ecrire(CLE_COPIE, base);
      annoncerPret();
    }
    appliquer();
    prevenir();
  }, (e) => { clearTimeout(alerte); console.warn(e); couper(); });
}
function couper() { mode = "coupe"; lent = false; annoncerPret(); prevenir(); }

// ------------------------------------------------------------------ Modifier
/** @param {object} changements  Par exemple { titres: { "ave-zombie": "Goule" } } ; null rend la valeur d'origine */
export function modifier(changements) {
  if (!modifiable()) return;
  erreur = "";
  enAttente = fusionner(enAttente, changements, true);
  if (mode === "appareil") {
    const suivant = fusionner(base, enAttente);
    enAttente = {};
    if (ecrire(CLE, suivant)) ecrire(CLE_QUANTITES, null);
    else erreur = "La mémoire de cet appareil est pleine : ce changement disparaîtra à la fermeture de la page.";
    base = suivant;
  } else { clearTimeout(minuterie); minuterie = setTimeout(envoyer, 500); } // plusieurs clics de suite font un seul envoi
  appliquer();
  prevenir();
}
async function envoyer() {
  clearTimeout(minuterie);
  if (envoi || vide(enAttente) || !document_) return;
  envoi = enAttente;
  enAttente = {};
  prevenir();
  try {
    if (!existe) existe = (await document_.get()).exists; // l'autre auteur a pu commencer entre-temps
    await (existe ? document_.update(envoi) : document_.set(fusionner({}, envoi)));
    existe = true;
    essais = 0;
    base = fusionner(base, envoi);
    envoi = null;
  } catch (e) {
    console.warn(e);
    const lot = envoi;
    envoi = null;
    if (["unavailable", "resource_exhausted"].includes(e?.code) && essais++ < 4) { enAttente = fusionner(lot, enAttente, true); minuterie = setTimeout(envoyer, 1500 * essais); } else {
      essais = 0;
      if (e?.code === "invalid_argument") { droit = false; mode = "lecture"; }
      erreur = e?.code === "invalid_argument" ? "Vous n'avez pas le droit de modifier les cartes : votre dernier changement n'a pas été gardé." : "Votre dernier changement n'a pas pu être enregistré. Vérifiez la connexion, puis recommencez.";
    }
  }
  appliquer();
  prevenir();
  if (!vide(enAttente) && essais === 0) envoyer();
}
globalThis.addEventListener?.("pagehide", () => envoyer());
globalThis.document?.addEventListener("visibilitychange", () => { if (document.hidden) envoyer(); });

/** Quantités réglées sur cet appareil avant le partage : les envoyer à tous, ou les oublier. */
export function reprendreAnciennes(partager) {
  const q = nettoyer(cartes, lire(CLE_QUANTITES));
  ecrire(CLE_QUANTITES, null);
  if (partager && !vide(q)) modifier({ quantites: q });
  else prevenir();
}

const REFUS = {
  too_large: "Cette image est trop lourde.", unsupported_type: "Ce format d'image n'est pas accepté.", quota_or_state: "L'espace réservé aux images du jeu est plein.",
  rate_limited: "Trop d'envois à la suite : patientez une minute, puis recommencez.", not_granted: "Vous n'avez pas le droit d'ajouter des images.", upstream_auth: "Votre session a expiré : rechargez la page, puis recommencez.",
};
/** Range une image et rend ce qu'il faut garder pour la retrouver. */
export async function deposerImage(blob) {
  if (mode === "appareil") return new Promise((oui, non) => { const f = new FileReader(); f.onload = () => oui(f.result); f.onerror = () => non(new Error("Cette image n'a pas pu être lue.")); f.readAsDataURL(blob); });
  const assets = await claude.use("assets");
  if (!assets) throw new Error("Vous n'avez pas le droit d'ajouter des images.");
  for (let essai = 0; ; essai++) {
    try { return (await assets.upload(blob)).id; } catch (e) {
      if (e?.code === "store_unavailable" && !essai) { await new Promise((r) => setTimeout(r, 1200)); continue; }
      throw new Error(REFUS[e?.code] ?? "L'image n'a pas pu être envoyée. Vérifiez la connexion, puis recommencez.");
    }
  }
}
