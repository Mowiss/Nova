// Atelier des cartes : voir toutes les cartes, régler le nombre d'exemplaires de chacune, changer leur titre et leur image.
// Partagé par le jeu (onglet « Créer ») et par la page cartes.html.
import { dessinerCarte, el, PILES, TYPES } from "./carte.js";
import { cadrer } from "./cadrage.js";
import * as retouches from "./retouches.js";
import { borner, MAXIMUM, MINIMUM, modifiees, nettoyer, quantite, resume, sansIssue, totalPile } from "./moteur/quantites.js";

const FAMILLES = { feu: "arme à feu", energie: "arme à énergie", "corps-a-corps": "corps à corps", epee: "épée", magie: "magie", outil: "outil" };
const TEINTES = { heros: "#e83030", quete: "#1c9a22", rencontre: "#f26d00", environnement: "#d3a821", creature: "#a83aab", armure: "#7f9cf5", sac: "#94a3b8", arme: "#4f7ae0", objet: "#2dd4bf", mod: "#a78bfa", consommable: "#f472b6", bastos: "#ffd23f", fourberie: "#30c2e9" };
const ORDRE = ["aventure", "exploration", "loot", "depart", "personnage"];
const ETATS = [["", "Toutes les cartes"], ["modifiee", "Modifiées"], ["retiree", "Retirées du jeu"], ["verifier", "À vérifier"]];

const s = (n) => (n > 1 ? "s" : "");
const sansAccents = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const aVerifier = (c) => Boolean(c.note) || c.origineQuantite === "proposee";
const pourcent = (n, total) => `${(total ? (100 * n) / total : 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const bouton = (texte, action, classe = "bouton") => { const b = el("button", classe, texte); b.type = "button"; b.onclick = action; return b; };

/** Le titre ou l'image d'une carte ont-ils changé ? */
const titreChange = (c) => c.nom !== retouches.origine(c).nom;
const imageChange = (c, face = null) => ["image", "imageInterieur"].some((k) => (!face || k === face) && c[k] !== retouches.origine(c)[k]);
const SITUATIONS = {
  attente: "Connexion aux cartes partagées…",
  partage: "Vos changements sont enregistrés avec le jeu : toutes les personnes qui y ont accès les voient.",
  lecture: "Vous voyez les cartes choisies par l'équipe. Pour les modifier à votre tour, demandez le rôle « Éditeur » à la personne qui partage le jeu.",
  coupe: "La connexion aux cartes partagées est perdue. Rechargez la page pour les modifier.",
  appareil: "Vos changements restent sur cet appareil.",
};

/**
 * @param {HTMLElement} zone
 * @param {object} o
 * @param {object[]} o.cartes  Contenu de donnees/cartes.json
 * @param {() => void} o.fermer
 * @param {string} [o.retour]  Texte du bouton de retour
 */
export function montrerAtelier(zone, { cartes, fermer, retour = "Retour" }) {
  let q = retouches.lireQuantites(), pile = "aventure", annulable = null;
  const fiche = document.querySelector("#fiche"), suivis = []; // éléments à rafraîchir quand une quantité change
  const jumelles = (c) => retouches.famille(c).filter((x) => x.pile !== c.pile);

  // ---------------------------------------------------------------- Modifier
  /** N'envoie que ce qui change : les réglages faits au même moment par une autre personne sont conservés. */
  function appliquer(nouvelles) {
    const propres = nettoyer(cartes, nouvelles), ids = new Set([...Object.keys(q), ...Object.keys(propres)]);
    const ecarts = Object.fromEntries([...ids].filter((id) => q[id] !== propres[id]).map((id) => [id, propres[id] ?? null]));
    if (Object.keys(ecarts).length) retouches.modifier({ quantites: ecarts }); else rafraichir();
  }
  function regler(c, n) {
    const voulu = Math.round(Number(n)) || 0, permis = borner(cartes, q, c, voulu);
    annulable = null;
    appliquer({ ...q, [c.id]: permis });
    if (voulu < permis) dire(`Le paquet ${PILES[c.pile]} doit garder au moins ${MINIMUM[c.pile]} cartes : ajoutez-en d'autres avant d'en retirer.`);
    else if (voulu > MAXIMUM) dire(`${MAXIMUM} exemplaires au plus pour une même carte.`);
    else dire("");
  }
  const avis = el("p", "avis");
  avis.setAttribute("role", "status");
  const dire = (t) => { avis.textContent = t; avis.hidden = !t; pied.hidden = !t && !annulable && !Object.keys(q).length; };

  /** Boutons moins et plus, avec le nombre au milieu, que l'on peut aussi saisir. */
  function compteur(c, nomPaquet = false) {
    const champ = el("input"), moins = bouton("−", () => regler(c, quantite(c, q) - 1), "pas"), plus = bouton("+", () => regler(c, quantite(c, q) + 1), "pas");
    Object.assign(champ, { type: "number", min: 0, max: MAXIMUM, inputMode: "numeric" });
    champ.setAttribute("aria-label", `Quantité : ${c.nom}, ${PILES[c.pile]}`);
    moins.setAttribute("aria-label", `Retirer un exemplaire : ${c.nom}`);
    plus.setAttribute("aria-label", `Ajouter un exemplaire : ${c.nom}`);
    champ.onfocus = () => champ.select();
    champ.onchange = () => { regler(c, champ.value); champ.value = quantite(c, q); };
    champ.onkeydown = (e) => { if (e.key === "Enter") champ.blur(); };
    const part = el("small", "part"), origine = el("small", "origine"), bloc = el("div", "compteur", nomPaquet ? el("strong", "", PILES[c.pile]) : null, el("div", "reglage", moins, champ, plus), part, origine);
    const maj = () => {
      const n = quantite(c, q), total = totalPile(cartes, q, c.pile);
      if (document.activeElement !== champ || Number(champ.value) !== n) champ.value = n;
      champ.disabled = !retouches.modifiable();
      moins.disabled = champ.disabled || n <= 0;
      plus.disabled = champ.disabled || n >= MAXIMUM;
      part.textContent = n ? `${pourcent(n, total)} du paquet` : "Retirée du jeu";
      origine.textContent = n === c.quantite ? "" : `D'origine : ${c.quantite}`;
      bloc.classList.toggle("modifiee", n !== c.quantite);
      return n;
    };
    return { bloc, maj };
  }

  // ---------------------------------------------------------------- Fiche d'une carte
  function ouvrirFiche(c) {
    const o = retouches.origine(c), liste = el("dl"), avisFiche = el("p", "avis-fiche");
    let interieur = false, occupe = false; // occupe : cadrage ou envoi d'une image en cours
    const face = () => (interieur ? "imageInterieur" : "image");
    const ligne = (terme, valeur) => valeur && liste.append(el("dt", "", terme), el("dd", "", valeur));
    ligne("Type", TYPES[c.type]);
    ligne("Famille", c.familles?.map((f) => FAMILLES[f]).join(", "));
    ligne("Origine", { site: "Page Collection du site", tableur: "Ancien tableur", jeu: "Ajoutée dans le jeu vidéo" }[c.origine]);
    if (c.origineQuantite === "proposee") ligne("Quantité d'origine", "Proposée, à valider");
    avisFiche.setAttribute("role", "status");

    // Titre
    const titre = el("input"), titreOrigine = bouton("Reprendre le titre d'origine", () => renommer(null)), aide = el("small");
    Object.assign(titre, { type: "text", maxLength: retouches.TITRE_MAX, autocomplete: "off" });
    titre.setAttribute("aria-label", "Titre de la carte");
    const renommer = (t) => {
      const valide = t === null ? null : retouches.titreValide(t);
      if (t !== null && !valide) { titre.value = c.nom; return; }
      if ((valide ?? o.nom) === c.nom) { titre.value = c.nom; return; }
      retouches.modifier({ titres: Object.fromEntries(retouches.famille(c).map((x) => [x.id, valide === o.nom ? null : valide])) });
      titre.value = c.nom;
    };
    titre.onchange = () => renommer(titre.value);
    titre.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); titre.blur(); } };

    // Image
    const visuel = el("div", "fiche-carte"), fichier = el("input"), changer = bouton("Changer l'image", () => fichier.click()), imageOrigine = bouton("Reprendre l'image d'origine", () => illustrer(null)), aideImage = el("small");
    Object.assign(fichier, { type: "file", accept: "image/*", hidden: true });
    const illustrer = (valeur) => {
      const cle = interieur ? "interieur" : "surface";
      retouches.modifier({ images: Object.fromEntries(retouches.famille(c, true).map((x) => [x.id, { [cle]: valeur }])) });
    };
    fichier.onchange = async () => {
      const f = fichier.files[0];
      fichier.value = "";
      if (!f) return;
      occupe = true;
      avisFiche.textContent = "";
      maj();
      try {
        const blob = await cadrer(visuel, f, c.type === "heros" ? 651 : 520).catch(() => { throw new Error("Ce fichier n'a pas pu être lu comme une image. Essayez un fichier JPEG ou PNG."); });
        if (blob) {
          visuel.replaceChildren(el("p", "envoi", "Enregistrement de l'image…"));
          illustrer(await retouches.deposerImage(blob));
          avisFiche.textContent = "Image enregistrée.";
        }
      } catch (e) { avisFiche.textContent = e.message; }
      occupe = false;
      dessin = "";
      maj();
    };

    const retourner = c.imageInterieur ? bouton("", () => { interieur = !interieur; maj(); }) : null;
    const compteurs = [c, ...jumelles(c)].map((x) => compteur(x, true)), texte = el("p", "fiche-texte");
    let dessin = "";
    const maj = () => {
      const libre = retouches.modifiable(), liees = retouches.famille(c), memes = retouches.famille(c, true);
      compteurs.forEach((x) => x.maj());
      texte.textContent = c.texte;
      if (document.activeElement !== titre) titre.value = c.nom;
      titre.disabled = !libre;
      titreOrigine.hidden = !libre || !titreChange(c);
      const cite = retouches.citeesPar(c);
      aide.textContent = [titreChange(c) ? `D'origine : ${o.nom}.` : "", liees.length > 1 ? `Vaut pour les ${liees.length} cartes de ce nom.` : "", cite.length ? `Le nouveau titre est aussi repris dans le texte de : ${cite.join(", ")}.` : ""].filter(Boolean).join(" ");
      changer.hidden = !libre || occupe;
      changer.textContent = c[face()] ? "Changer l'image" : "Ajouter une image";
      imageOrigine.hidden = !libre || occupe || !imageChange(c, face());
      aideImage.textContent = libre && memes.length > 1 ? `L'image vaut pour ${memes.length} cartes.` : "";
      if (retourner) { retourner.hidden = occupe; retourner.textContent = `Voir la face ${interieur ? "Surface" : "Intérieur"}`; }
      const signature = [c.nom, c.texte, c[face()]].join("|");
      if (!occupe && signature !== dessin) { dessin = signature; visuel.replaceChildren(dessinerCarte(c, { interieur })); }
    };
    suivis.push(maj);
    fiche.addEventListener("close", () => { const i = suivis.indexOf(maj); if (i >= 0) suivis.splice(i, 1); }, { once: true });
    maj();
    fiche.replaceChildren(el("div", "fiche-corps", el("div", "", visuel, el("div", "fiche-actions", retourner, changer, imageOrigine, fichier), aideImage),
      el("div", "", el("p", "legende", "Titre de la carte"), el("h2", "champ-titre", titre), aide, titreOrigine, avisFiche, texte, el("div", "compteurs", ...compteurs.map((x) => x.bloc)), liste, c.note ? el("p", "note", c.note) : null, el("div", "fiche-actions", bouton("Fermer", () => fiche.close())))));
    fiche.showModal();
    fiche.scrollTop = 0;
  }

  // ---------------------------------------------------------------- Écran
  const onglets = Object.fromEntries([...ORDRE, ""].map((p) => {
    const nombre = el("span"), b = bouton("", () => { pile = p; dessinerGrille(); scrollTo({ top: 0 }); }, "");
    b.append(el("strong", "", p ? PILES[p] : "Toutes"), nombre);
    return [p, { b, nombre }];
  }));
  const paquets = el("div", "paquets", ...[...ORDRE, ""].map((p) => onglets[p].b));
  paquets.setAttribute("role", "group");
  paquets.setAttribute("aria-label", "Choisir un paquet");
  const recherche = el("input"), type = el("select"), etat = el("select");
  Object.assign(recherche, { type: "search", placeholder: "Chercher un nom ou un mot" });
  recherche.setAttribute("aria-label", "Chercher un nom ou un mot");
  type.setAttribute("aria-label", "Type de carte");
  etat.setAttribute("aria-label", "Cartes à afficher");
  for (const [v, t] of ETATS) etat.add(new Option(t, v));
  const filtres = el("form", "filtres", recherche, type, etat);
  filtres.onsubmit = (e) => e.preventDefault();
  filtres.oninput = () => dessinerGrille();
  const composition = el("div", "composition"), alertes = el("div", "alertes"), grille = el("ul", "grille reglable"), vide = el("p", "vide-liste", "Aucune carte ne correspond. Modifiez la recherche ou les filtres.");
  const bilan = el("p"), copier = bouton("Copier la liste", copierTexte), retablir = bouton("Tout rétablir", toutRetablir);
  const pied = el("footer", "atelier-pied", avis, el("div", "", bilan, copier, retablir));
  const quitter = bouton(retour, () => { arreter(); fermer(); }, "bouton retour"), situation = el("p", "situation");
  situation.setAttribute("role", "status");
  const reprise = el("div", "alertes anciennes", el("p", "", "Des quantités réglées auparavant sur cet appareil ne sont pas partagées."), el("div", "fiche-actions", bouton("Les partager", () => retouches.reprendreAnciennes(true)), bouton("Les oublier", () => retouches.reprendreAnciennes(false))));
  zone.replaceChildren(el("header", "atelier-tete", quitter, el("div", "", el("h1", "", "Atelier des cartes"), el("p", "", "Touchez une carte pour changer son titre ou son image. Réglez le nombre d'exemplaires en dessous."), situation)),
    reprise, paquets, filtres, composition, alertes, grille, vide, pied);

  function toutRetablir() {
    if (annulable) { const avant = annulable; annulable = null; appliquer(avant); return dire("Vos quantités sont de retour."); }
    const avant = { ...q };
    annulable = avant;
    appliquer({});
    dire("Toutes les cartes ont retrouvé leur quantité d'origine.");
  }
  async function copierTexte() {
    const { titres, titresLisibles } = retouches.titresModifies();
    const texte = ["CARTES NOVA MODIFIÉES", ...resume(cartes, q), ...titresLisibles.map((t) => `Titre : ${t}`), "", "DONNÉES (ne pas modifier)", JSON.stringify({ quantites: q, titres })].join("\n");
    try { await navigator.clipboard.writeText(texte); dire("Liste copiée : vous pouvez la coller dans un message."); } catch {
      // Copie interdite par le navigateur : on affiche le texte, déjà sélectionné.
      const t = el("textarea", "zone-copie");
      Object.assign(t, { value: texte, readOnly: true });
      fiche.replaceChildren(el("div", "fiche-bloc", el("h2", "", "Cartes modifiées"), t, bouton("Fermer", () => fiche.close())));
      fiche.showModal();
      t.select();
    }
  }
  function rafraichir() {
    const e = retouches.etat(), n = cartes.filter((c) => quantite(c, q) !== c.quantite || titreChange(c) || imageChange(c)).length;
    situation.textContent = e.mode === "attente" && e.lent ? "La connexion aux cartes partagées est lente. Vous pouvez jouer, mais pas encore modifier les cartes." : `${SITUATIONS[e.mode]}${e.mode === "partage" && !e.enregistre ? " Enregistrement…" : ""}`;
    situation.classList.toggle("alerte", ["lecture", "coupe"].includes(e.mode));
    reprise.hidden = !Object.keys(e.anciennes).length;
    for (const p of ORDRE) { const t = totalPile(cartes, q, p); onglets[p].nombre.textContent = `${t} cartes`; onglets[p].b.classList.toggle("modifiee", modifiees(cartes, q).some((c) => c.pile === p)); }
    onglets[""].nombre.textContent = `${ORDRE.reduce((t, p) => t + totalPile(cartes, q, p), 0)} cartes`;
    for (const maj of suivis) maj();
    dessinerComposition();
    const l = sansIssue(cartes, q);
    alertes.replaceChildren(...l.slice(0, 4).map((a) => el("p", "", a.texte)), ...(l.length > 4 ? [el("p", "", `Et ${l.length - 4} autre${s(l.length - 4)} carte${s(l.length - 4)} sans utilité.`)] : []));
    alertes.hidden = !l.length;
    bilan.textContent = n ? `${n} carte${s(n)} modifiée${s(n)}` : "Cartes d'origine";
    copier.hidden = !n;
    pied.hidden = !n && !annulable && avis.hidden;
    retablir.textContent = annulable ? "Annuler" : "Rétablir les quantités";
    retablir.hidden = !retouches.modifiable() || (!annulable && !Object.keys(q).length);
  }
  /** Ce que contient le paquet affiché : autant de chances de piocher chaque type de carte. */
  function dessinerComposition() {
    composition.hidden = !pile || pile === "personnage";
    if (composition.hidden) return;
    const total = totalPile(cartes, q, pile), parts = Object.keys(TYPES).map((t) => [t, cartes.reduce((n, c) => n + (c.pile === pile && c.type === t ? quantite(c, q) : 0), 0)]).filter(([, n]) => n);
    const barre = el("div", "barre-types", ...parts.map(([t, n]) => { const i = el("i"); i.style.cssText = `flex:${n};background:${TEINTES[t]}`; return i; }));
    barre.setAttribute("aria-hidden", "true");
    composition.replaceChildren(barre, el("ul", "", ...parts.map(([t, n]) => { const p = el("i"); p.style.background = TEINTES[t]; return el("li", "", p, `${TYPES[t]} `, el("strong", "", String(n)), ` (${pourcent(n, total)})`); })));
  }
  function dessinerGrille() {
    for (const [p, { b }] of Object.entries(onglets)) b.setAttribute("aria-pressed", String(p === pile));
    const actif = onglets[pile].b; // sur téléphone, l'onglet choisi reste entièrement visible
    paquets.scrollLeft = actif.offsetLeft - (paquets.clientWidth - actif.offsetWidth) / 2;
    const choisi = type.value, types = Object.entries(TYPES).filter(([t]) => cartes.some((c) => (!pile || c.pile === pile) && c.type === t));
    type.replaceChildren(new Option("Tous les types", ""), ...types.map(([t, n]) => new Option(n, t)));
    type.value = types.some(([t]) => t === choisi) ? choisi : "";
    const mot = sansAccents(recherche.value.trim());
    const garde = { "": () => true, modifiee: (c) => quantite(c, q) !== c.quantite || titreChange(c) || imageChange(c), retiree: (c) => !quantite(c, q), verifier: aVerifier }[etat.value];
    const visibles = cartes.filter((c) => (!pile || c.pile === pile) && (!type.value || c.type === type.value) && garde(c) && (!mot || sansAccents(`${c.nom} ${c.texte}`).includes(mot)));
    suivis.length = 0;
    grille.replaceChildren(...(pile ? [pile] : ORDRE).flatMap((p) => {
      const l = visibles.filter((c) => c.pile === p);
      return [...(pile || !l.length ? [] : [el("li", "separation", el("h2", "", PILES[p]))]), ...l.map((c) => {
        const b = bouton("", () => ouvrirFiche(c), "voir"), k = compteur(c), autre = jumelles(c).length ? el("small", "aussi", `Aussi dans : ${jumelles(c).map((x) => PILES[x.pile]).join(", ")}`) : null;
        const li = el("li", "", b, k.bloc, autre, aVerifier(c) ? el("small", "a-verifier", "À vérifier") : null);
        let dessin = "";
        const maj = () => {
          li.classList.toggle("retiree", !k.maj());
          const signature = [c.nom, c.texte, c.image].join("|"); // on ne redessine que les cartes qui ont changé
          if (signature === dessin) return;
          dessin = signature;
          b.replaceChildren(dessinerCarte(c));
          b.setAttribute("aria-label", `Ouvrir la fiche : ${c.nom}`);
        };
        suivis.push(maj);
        return li;
      })];
    }));
    vide.hidden = visibles.length > 0;
    rafraichir();
  }
  // Un changement fait ici ou par une autre personne met l'écran à jour, sans déplacer ce que l'on est en train de saisir.
  const arreter = retouches.ecouter(() => {
    q = retouches.lireQuantites();
    rafraichir();
    const { erreur } = retouches.etat();
    if (erreur) dire(erreur);
  });
  dessinerGrille();
  dire("");
  return arreter;
}
