// Écrans pour jouer à plusieurs : créer ou rejoindre une partie, puis attendre les autres joueurs dans le salon.
import { el } from "./carte.js";
import { PLACES, Table, effacer, nettoyerCode } from "./enligne.js";
import qrcode from "./externes/qrcode.js";
import { objectif } from "./rapport.js";

const CLE_CREEES = "nova-parties-creees";
const bouton = (texte, action, classe = "bouton") => { const b = el("button", classe, texte); b.type = "button"; b.onclick = action; return b; };
const lienDe = (code) => { const u = new URL("index.html", location.href); u.search = `?partie=${code}`; return u.href; };

function dessinerQR(texte) {
  const q = qrcode(0, "M");
  q.addData(texte);
  q.make();
  const n = q.getModuleCount(), NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), trait = document.createElementNS(NS, "path");
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  trait.setAttribute("d", d);
  svg.setAttribute("viewBox", `0 0 ${n + 8} ${n + 8}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "QR code pour rejoindre la partie");
  svg.setAttribute("class", "qr");
  svg.append(trait);
  return svg;
}
/** Les parties créées ici il y a plus d'une semaine sont effacées de la base. */
function menage(lire, ecrire, code) {
  const limite = Date.now() - 7 * 864e5, l = lire(CLE_CREEES) ?? [];
  l.filter((x) => x.t < limite).forEach((x) => effacer(x.code));
  ecrire(CLE_CREEES, [...l.filter((x) => x.t >= limite), { code, t: Date.now() }]);
}

/**
 * Formulaire « À plusieurs » de l'accueil.
 * @param {object} o  { code, prefs, garder, version, empreinte, lire, ecrire, entrer(table) }
 */
export function formulaireEnLigne(o) {
  const nom = el("input"), code = el("input"), message = el("p", "message"), form = el("form", "nouvelle");
  Object.assign(nom, { name: "nom", value: o.prefs.nom, maxLength: 16, required: true, placeholder: "Votre pseudo", autocomplete: "nickname" });
  Object.assign(code, { name: "code", value: o.code ?? "", placeholder: "Code à 5 caractères", autocomplete: "off", className: "saisie-code" });
  code.setAttribute("autocapitalize", "characters");
  code.oninput = () => { code.value = nettoyerCode(code.value); };
  message.setAttribute("role", "alert");
  message.hidden = true;
  const agir = async (quoi) => {
    message.hidden = true;
    if (!form.reportValidity()) return;
    const pseudo = nom.value.trim();
    if (!pseudo) { nom.value = ""; return form.reportValidity(); }
    if (quoi === "rejoindre" && code.value.length !== 5) { message.textContent = "Le code contient 5 caractères."; message.hidden = false; return code.focus(); }
    o.prefs.nom = pseudo;
    o.garder();
    form.inert = true;
    form.classList.add("attente");
    const commun = { nom: pseudo, version: o.version, empreinte: o.empreinte };
    try {
      const { objectif: but, delaiEnLigne: delai } = o.prefs;
      const table = quoi === "creer" ? await Table.creer({ ...commun, reglages: { objectif: but, delai, ordis: 0 } }) : await Table.rejoindre(code.value, commun);
      if (quoi === "creer") menage(o.lire, o.ecrire, table.code);
      return o.entrer(table);
    } catch (e) {
      console.warn(e);
      message.textContent = /permission|network|fetch/i.test(`${e.code} ${e.message}`) ? "Connexion impossible pour l'instant. Vérifiez votre réseau, puis réessayez." : e.message;
      message.hidden = false;
    }
    form.inert = false;
    form.classList.remove("attente");
  };
  const pseudo = el("label", "", "Pseudo", nom), creer = bouton("Créer une partie", () => agir("creer"), `bouton${o.code ? "" : " principal"}`);
  const saisie = el("div", "rejoindre", el("label", "", "Code de la partie", code), bouton("Rejoindre", () => agir("rejoindre"), `bouton${o.code ? " principal" : ""}`));
  const ou = el("p", "ou", o.code ? "ou créez la vôtre" : "ou rejoignez des amis");
  form.append(el("h2", "", o.code ? "Rejoindre la partie" : "Jouer à plusieurs"), el("p", "aide", `De 2 à ${PLACES} joueurs, chacun sur son appareil. Aucun compte à créer.`), pseudo, ...(o.code ? [saisie, message, ou, creer] : [creer, ou, saisie, message]));
  form.onsubmit = (e) => { e.preventDefault(); agir(o.code || code.value ? "rejoindre" : "creer"); };
  return form;
}

/**
 * Salon : les joueurs arrivent, l'hôte règle la partie puis la lance.
 * @param {HTMLElement} zone
 * @param {Table} table
 * @param {object} o  { choix: { objectifs, delais }, prefs, garder, lancer(), quitter(), aide }
 */
export function dessinerSalon(zone, table, o) {
  const lien = lienDe(table.code), R = table.reglages, inscrits = table.inscrits(), hote = table.jeSuisHote;
  const total = inscrits.length + R.ordis, manque = 2 - total;
  // Le bloc d'invitation ne change jamais : le garder évite de perdre une sélection ou un retour « Lien copié ».
  let invitation = zone.querySelector(".invitation");
  if (invitation?.dataset.code !== table.code) {
    const adresse = el("input"), copier = bouton("Copier le lien", async () => {
      try { await navigator.clipboard.writeText(lien); copier.textContent = "Lien copié"; } catch { adresse.focus(); adresse.select(); }
    });
    Object.assign(adresse, { value: lien, readOnly: true, className: "lien" });
    adresse.setAttribute("aria-label", "Lien de la partie");
    const partager = navigator.share ? bouton("Envoyer le lien", () => navigator.share({ title: "NOVA", text: `Rejoins ma partie de NOVA, code ${table.code}`, url: lien }).catch(() => {}), "bouton principal") : null;
    invitation = el("section", "nouvelle invitation", el("h2", "", "Invitez vos joueurs"), el("div", "acces", dessinerQR(lien), el("div", "", el("p", "aide", "Code de la partie"), el("p", "code", table.code), el("p", "aide", "Scannez le QR code, ouvrez le lien ou saisissez ce code."))), adresse, el("div", "choix", partager, copier));
    invitation.dataset.code = table.code;
  }
  const liste = el("ul", "inscrits", ...inscrits.map((x) => {
    const present = Boolean(table.presence[x.uid]), notes = [x.uid === table.uid && "vous", x.uid === table.hote && "hôte", !present && "hors ligne"].filter(Boolean).join(", ");
    return el("li", present ? "" : "absent", el("strong", "", x.nom), notes ? el("span", "", notes) : null, hote && x.uid !== table.uid ? bouton("Retirer", () => table.retirer(x.uid), "petit") : null);
  }), ...Array.from({ length: R.ordis }, (_, i) => el("li", "ordi", el("strong", "", `Ordinateur ${i + 1}`))));
  const liste_ = el("section", "nouvelle", el("h2", "", `À la table (${total} sur ${PLACES})`), liste);

  const reglages = el("section", "nouvelle", el("h2", "", "Réglages"));
  if (hote) {
    const choisir = (nom, titre, options, aide) => {
      const c = el("select");
      c.name = nom;
      for (const [v, t] of options) c.add(new Option(t, v, false, R[nom] === v));
      c.onchange = () => {
        const v = typeof R[nom] === "number" ? Number(c.value) : c.value;
        if (nom === "objectif") o.prefs.objectif = v;
        if (nom === "delai") o.prefs.delaiEnLigne = v;
        o.garder();
        table.regler({ ...table.reglages, [nom]: v });
      };
      return el("label", "", titre, c, aide ? el("small", "", aide) : null);
    };
    reglages.append(choisir("objectif", "Pour gagner", o.choix.objectifs), choisir("ordis", "Adversaires gérés par l'ordinateur", Array.from({ length: Math.max(R.ordis, PLACES - inscrits.length) + 1 }, (_, n) => [n, n ? `${n}` : "Aucun"])),
      choisir("delai", "Temps pour réagir", o.choix.delais, "Sans limite, un joueur distrait peut bloquer la table."));
  } else {
    const [m, b] = R.objectif.split("-").map(Number);
    reglages.append(el("p", "", `Pour gagner : ${objectif({ missionsVictoire: m, bastosVictoire: b })}.`), el("p", "", `Temps pour réagir : ${R.delai ? `${R.delai} secondes` : "sans limite"}.`));
  }
  const pied = el("section", "nouvelle pied");
  if (!table.liaison) pied.append(el("p", "message", "Connexion perdue. Nouvelle tentative en cours…"));
  if (hote) {
    const lancer = bouton("Lancer la partie", async () => { lancer.disabled = true; try { await o.lancer(); } catch (e) { console.warn(e); lancer.disabled = false; } }, "bouton principal");
    lancer.disabled = manque > 0 || total > PLACES || !table.liaison;
    pied.append(el("p", "aide", total > PLACES ? `La table est limitée à ${PLACES} : retirez un ordinateur.` : manque > 0 ? "Il faut au moins 2 joueurs, ordinateur compris." : "Tout le monde est là ? Chacun joue avec son appareil."), el("div", "choix", lancer, bouton("Annuler", o.quitter)));
  } else pied.append(el("p", "", `En attente de ${table.joueurs[table.hote]?.nom ?? "l'hôte"}, qui va lancer la partie…`), bouton("Quitter le salon", o.quitter));
  const vif = document.activeElement?.name;
  zone.replaceChildren(invitation, liste_, reglages, pied);
  if (vif) zone.querySelector(`[name="${vif}"]`)?.focus();
}

/** Partie déjà commencée et aucune place à soi : on peut reprendre celle d'un ordinateur. */
export function dessinerPlaces(zone, table, noms, { prendre, quitter }) {
  const libres = noms.map((nom, j) => ({ nom, j })).filter(({ j }) => table.sieges[`s${j}`] === "libre");
  zone.replaceChildren(el("section", "nouvelle", el("h2", "", "La partie a déjà commencé"),
    el("p", "", libres.length ? "Vous pouvez prendre la place d'un joueur géré par l'ordinateur, avec ses cartes et ses Bastos." : "Toutes les places sont occupées. Vous pourrez entrer si l'une d'elles est confiée à l'ordinateur."),
    ...libres.map(({ nom, j }) => bouton(`Jouer ${nom}`, () => prendre(j), "bouton principal")), bouton("Retour à l'accueil", quitter)));
}
