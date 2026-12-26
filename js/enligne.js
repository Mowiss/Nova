// Liaison avec la base Firebase : salon, présence des joueurs et suite des choix. Aucun affichage ici.
// Une partie ne contient que des pseudos et des choix de cartes. Celui qui connaît le code peut la lire.
const LETTRES = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sans I, L, O, 0 ni 1, faciles à confondre
export const PLACES = 6, LIBRE = "libre";
export const nettoyerCode = (t) => String(t ?? "").toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 5);

let config, service = null;
/** Le jeu en ligne est-il relié à sa base ? */
export async function disponible() {
  try { config ??= await (await fetch("donnees/enligne.json", { cache: "no-cache" })).json(); } catch { return false; }
  return Boolean(config.databaseURL && config.apiKey);
}
/** Charge Firebase et ouvre une session anonyme, seulement quand on joue à plusieurs. */
async function connecter() {
  if (service) return service;
  if (!(await disponible())) throw new Error("Le jeu en ligne n'est pas encore relié à sa base.");
  const [A, U, B] = await Promise.all(["app", "auth", "database"].map((m) => import(`./externes/firebase-${m}.js`)));
  const { emulateur, ...reglages } = config, app = A.initializeApp(reglages), auth = U.getAuth(app), db = B.getDatabase(app);
  if (emulateur) { U.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); B.connectDatabaseEmulator(db, "127.0.0.1", 9000); }
  const { user } = await U.signInAnonymously(auth);
  return (service = { B, db, uid: user.uid });
}
const cleSuite = (n) => `n${String(n).padStart(5, "0")}`;

/** Une table de jeu en ligne. `surChangement(quoi)` prévient l'écran : salon, presence, sieges, depart, suite ou liaison. */
export class Table {
  constructor({ B, db, uid }, code) {
    Object.assign(this, { B, db, uid, code, reglages: null, joueurs: {}, presence: {}, sieges: {}, depart: null, entrees: [], lu: 0, liaison: true, surChangement: () => {} });
    this.arrets = [];
  }
  ref(chemin = "") { return this.B.ref(this.db, `parties/${this.code}${chemin && `/${chemin}`}`); }
  get jeSuisHote() { return this.hote === this.uid; }
  /** Numéro de ma place, ou -1. */
  get place() { return Array.from({ length: PLACES }, (_, j) => j).find((j) => this.sieges[`s${j}`] === this.uid) ?? -1; }
  present(j) { return Boolean(this.presence[this.sieges[`s${j}`]]); }
  /** Joueurs inscrits, dans l'ordre d'arrivée. */
  inscrits() { return Object.entries(this.joueurs).map(([uid, x]) => ({ uid, ...x })).sort((a, b) => a.t - b.t || (a.uid < b.uid ? -1 : 1)); }

  static async creer({ nom, reglages, version, empreinte }) {
    const s = await connecter(), heure = s.B.serverTimestamp();
    for (let essai = 0; ; essai++) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => LETTRES[n % LETTRES.length]).join(""), t = new Table(s, code);
      try { await s.B.set(t.ref(), { hote: s.uid, cree: heure, version, empreinte, reglages, joueurs: { [s.uid]: { nom, t: heure } } }); } catch (e) {
        if (essai < 3) continue; // code déjà pris : on en tire un autre
        throw e;
      }
      return t.ouvrir();
    }
  }
  /** Rejoint une partie, ou y revient. Le pseudo ne sert qu'à la première inscription. */
  static async rejoindre(code, { nom, version, empreinte }) {
    const s = await connecter(), t = new Table(s, code), lire = async (x) => (await s.B.get(t.ref(x))).val();
    const [hote, v, e, deja] = await Promise.all([lire("hote"), lire("version"), lire("empreinte"), lire(`joueurs/${s.uid}`)]);
    if (!hote) throw new Error(`Aucune partie avec le code ${code}. Vérifiez-le auprès de celui qui l'a créée.`);
    if (v !== version || e !== empreinte) throw new Error("Cette partie utilise une autre version du jeu. Rechargez la page ; si le message revient, créez une nouvelle partie.");
    if (!deja) {
      if (!(await lire("depart")) && Object.keys((await lire("joueurs")) ?? {}).length >= PLACES) throw new Error(`Cette partie est complète (${PLACES} joueurs).`);
      await s.B.set(t.ref(`joueurs/${s.uid}`), { nom, t: s.B.serverTimestamp() });
    }
    return t.ouvrir();
  }
  async ouvrir() {
    const { B } = this;
    this.hote = (await B.get(this.ref("hote"))).val();
    const attendues = (await B.get(this.ref("suite"))).size;
    // Chaque écoute donne d'abord l'état actuel : on attend de l'avoir reçu en entier.
    const premieres = [["reglages", "salon", null], ["joueurs", "salon", {}], ["presence", "presence", {}], ["sieges", "sieges", {}], ["depart", "depart", null]].map(([x, quoi, vide]) => new Promise((ok, ko) => {
      this.arrets.push(B.onValue(this.ref(x), (v) => { this[x] = v.val() ?? vide; ok(); this.surChangement(quoi); }, ko));
    }));
    premieres.push(new Promise((ok, ko) => {
      if (!attendues) ok();
      this.arrets.push(B.onChildAdded(this.ref("suite"), (v) => {
        const { c, j, ...e } = v.val();
        this.entrees[Number(v.key.slice(1))] = { ...e, j: Number(j.slice(1)), c: JSON.parse(c) };
        if (Object.keys(this.entrees).length >= attendues) ok();
        this.surChangement("suite");
      }, ko));
    }));
    await Promise.all(premieres);
    // Présence : la base efface elle-même la marque quand la connexion tombe, et on la remet au retour.
    const marque = this.ref(`presence/${this.uid}`);
    const signaler = async () => { try { await B.onDisconnect(marque).remove(); await B.set(marque, true); } catch { /* partie supprimée */ } };
    this.arrets.push(B.onValue(B.ref(this.db, ".info/connected"), (v) => { this.liaison = v.val() === true; if (this.liaison) signaler(); this.surChangement("liaison"); }));
    this.arrets.push(B.onValue(marque, (v) => { if (!v.exists() && this.liaison) signaler(); })); // effacée par un autre onglet resté ouvert puis fermé
    return this;
  }
  regler(reglages) { return this.B.set(this.ref("reglages"), reglages); }
  retirer(uid) { return this.B.remove(this.ref(`joueurs/${uid}`)); }
  lancer(parametres, occupants) {
    const sieges = Object.fromEntries(parametres.joueurs.map((_, j) => [`sieges/s${j}`, occupants[j] ?? LIBRE]));
    return this.B.update(this.ref(), { ...sieges, "depart/p": JSON.stringify(parametres), "depart/t": this.B.serverTimestamp() });
  }
  /** Inscrit un choix au numéro n. Renvoie false si un autre joueur a pris ce numéro : il faut alors relire la situation. */
  async envoyer(n, contenu, controle) {
    const e = { u: this.uid, j: `s${this.place}`, c: JSON.stringify(contenu), e: controle, t: this.B.serverTimestamp() };
    return (await this.B.runTransaction(this.ref(`suite/${cleSuite(n)}`), (deja) => (deja === null ? e : undefined), { applyLocally: false })).committed;
  }
  async prendrePlace(j) { return (await this.B.runTransaction(this.ref(`sieges/s${j}`), (x) => (x === LIBRE ? this.uid : x === null ? null : undefined), { applyLocally: false })).snapshot.val() === this.uid; }
  libererPlace(j) { return this.B.set(this.ref(`sieges/s${j}`), LIBRE); }
  /** Ferme les écoutes. `partir` : au salon, on se désinscrit ; l'hôte supprime la partie. */
  async quitter({ partir = false } = {}) {
    this.surChangement = () => {};
    this.arrets.splice(0).forEach((f) => f());
    try {
      const marque = this.ref(`presence/${this.uid}`);
      await this.B.onDisconnect(marque).cancel();
      if (partir && this.jeSuisHote) return await this.B.remove(this.ref());
      await this.B.remove(marque);
      if (partir) await this.retirer(this.uid);
    } catch (e) { console.warn(e); }
  }
}
/** Efface une ancienne partie créée depuis cet appareil. */
export async function effacer(code) { const s = await connecter(); try { await s.B.remove(s.B.ref(s.db, `parties/${code}`)); } catch { /* déjà effacée */ } }
