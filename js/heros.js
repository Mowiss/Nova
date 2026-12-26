// Choix du personnage : une grande carte tenue entre les deux mains, qu'on fait défiler du doigt.
import { adresseImage, dessinerCarte, el } from "./carte.js";

let garde = 0; // personnage affiché, conservé si l'écran est redessiné

/**
 * @param {object[]} options  Personnages encore libres
 * @param {object} o
 * @param {(uid: number) => object} o.def
 * @param {(id: string) => void} o.choisir
 * @param {(uid: number) => void} o.lire  Ouvre la carte en grand
 */
export function choixHeros(options, { def, choisir, lire }) {
  let place = Math.min(garde, options.length - 1);
  const main = (nom, devant) => { const i = el("img", `${nom} ${devant ? "devant" : "derriere"}`); Object.assign(i, { src: `images/${nom}${devant ? "-pouce" : ""}.webp`, alt: "", draggable: false }); return i; };
  const bouton = (classe, action, ...contenu) => { const b = el("button", classe, ...contenu); b.type = "button"; b.onclick = action; return b; };
  const file = el("div", "heros-file"), pouvoir = el("p", "heros-pouvoir"), valider = bouton("bouton principal", () => choisir(options[place].id));
  const cartes = options.map((o, i) => { const b = bouton("heros-carte", () => (i === place ? lire(o.uid) : aller(i)), dessinerCarte(def(o.uid))); b.setAttribute("aria-label", `Lire « ${def(o.uid).nom} »`); return b; });
  const portraits = options.map((o, i) => {
    const c = def(o.uid), b = bouton("heros-portrait", () => aller(i), c.image ? Object.assign(el("img"), { src: adresseImage(c.image), alt: "" }) : c.nom[0]);
    b.setAttribute("aria-label", c.nom);
    return b;
  });
  const avant = bouton("heros-fleche avant", () => aller(place - 1), "‹"), apres = bouton("heros-fleche apres", () => aller(place + 1), "›");
  avant.setAttribute("aria-label", "Personnage précédent");
  apres.setAttribute("aria-label", "Personnage suivant");
  file.append(...cartes);

  const position = (i) => cartes[i].offsetLeft + cartes[i].offsetWidth / 2 - file.clientWidth / 2;
  function aller(i, doux = true) { if (cartes[i]) file.scrollTo({ left: position(i), behavior: doux ? "smooth" : "instant" }); }
  function montrer(i) {
    garde = place = i;
    cartes.forEach((c, k) => { c.classList.toggle("tenue", k === i); c.tabIndex = k === i ? 0 : -1; });
    portraits.forEach((c, k) => c.setAttribute("aria-pressed", String(k === i)));
    avant.disabled = i === 0;
    apres.disabled = i === options.length - 1;
    const { nom, texte } = def(options[i].uid), [titre, ...suite] = texte.split("\n").at(-1).split(" : ");
    pouvoir.replaceChildren(el("strong", "", `${titre} : `), suite.join(" : "));
    valider.textContent = `Choisir ${nom.replace(/^L[ea] /, (m) => m.toLowerCase()).replace(/^L'/, "l'")}`;
  }
  file.onscroll = () => {
    const x = file.scrollLeft, i = cartes.reduce((m, _, k) => (Math.abs(position(k) - x) < Math.abs(position(m) - x) ? k : m), 0);
    if (i !== place) montrer(i);
  };
  montrer(place);
  // La carte gardée revient au centre dès que l'écran a sa taille, et le reste s'il change (téléphone tourné).
  new ResizeObserver(() => aller(place, false)).observe(file);
  const noms = ["main-humaine", "main-robot"];
  return el("div", "heros", options.length > 1 ? el("div", "heros-portraits", ...portraits) : null,
    el("div", "heros-tenu", ...noms.map((n) => main(n, false)), file, ...noms.map((n) => main(n, true)), ...(options.length > 1 ? [avant, apres] : [])),
    el("div", "heros-choix", pouvoir, valider));
}
