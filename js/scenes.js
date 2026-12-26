// Deux courtes scènes en pixel art, dessinées par le code : la tombe et son cybercorbeau quand un personnage meurt,
// puis l'imprimante 3D qui refait son squelette quand il revient en jeu. Un toucher ou une touche du clavier les passe.
import { el } from "./carte.js";
import { actif, lettrage, quandVide } from "./animations.js";

const L = 192, H = 128, IMAGE = 50; // taille du décor en gros pixels, durée d'une image en millisecondes
const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Avancement de 0 à 1 entre deux instants. */
const entre = (t, a, b) => borne((t - a) / (b - a));
const doux = (x) => x * x * (3 - 2 * x);
/** Hasard toujours identique pour un même nombre : le décor ne change pas d'une image à l'autre. */
const alea = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ Dessin sans lissage
function toile(l = L, h = H) { const c = document.createElement("canvas"); c.width = l; c.height = h; return c.getContext("2d", { willReadFrequently: true }); }
const rect = (g, x, y, l, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(l), Math.round(h)); };
function poly(g, points, c, dx = 0, dy = 0) {
  g.fillStyle = c;
  const p = points.map(([x, y]) => [x + dx, y + dy]), ys = p.map((q) => q[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    const xs = [];
    p.forEach(([x1, y1], i) => { const [x2, y2] = p[(i + 1) % p.length], m = y + 0.5; if ((y1 <= m) !== (y2 <= m)) xs.push(x1 + ((m - y1) * (x2 - x1)) / (y2 - y1)); });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.round(xs[i]), b = Math.round(xs[i + 1]); if (b > a) g.fillRect(a, y, b - a, 1); }
  }
}
function ovale(g, x, y, rx, ry, c) {
  g.fillStyle = c;
  for (let j = -Math.ceil(ry); j <= ry; j++) { const w = rx * Math.sqrt(Math.max(0, 1 - ((j + 0.01) / ry) ** 2)); if (w >= 0.5) g.fillRect(Math.round(x - w), Math.round(y + j), Math.round(2 * w), 1); }
}
function trait(g, x1, y1, x2, y2, c, e = 1) {
  g.fillStyle = c;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))));
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(x1 + ((x2 - x1) * i) / n - (e - 1) / 2), Math.round(y1 + ((y2 - y1) * i) / n - (e - 1) / 2), e, e);
}
/** Damier : `densite` de 0 à 4 pixels sur 4, pour des dégradés à l'ancienne. */
function trame(g, x, y, l, h, c, densite) {
  g.fillStyle = c;
  const seuils = [[0, 2], [3, 1]];
  for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) if (seuils[(y + j) & 1][(x + i) & 1] < densite) g.fillRect(x + i, y + j, 1, 1);
}
/** Relief et contour d'un dessin fait d'une seule couleur. */
function relief(g, [clair, moyen, sombre, contour]) {
  const { width: l, height: h } = g.canvas, d = g.getImageData(0, 0, l, h), plein = (x, y) => x >= 0 && y >= 0 && x < l && y < h && d.data[(y * l + x) * 4 + 3] > 0, r = toile(l, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    if (plein(x, y)) rect(r, x, y, 1, 1, !plein(x + 1, y) || !plein(x, y + 1) ? (plein(x - 1, y) || plein(x, y - 1) ? sombre : moyen) : plein(x + 2, y) ? clair : moyen);
    else if (contour && (plein(x + 1, y) || plein(x - 1, y) || plein(x, y + 1) || plein(x, y - 1))) rect(r, x, y, 1, 1, contour);
  }
  return r.canvas;
}

// ------------------------------------------------------------------ La tombe
const SOL = 110, HAUT = 58, MILIEU = 96; // ligne du sol, sommet et axe de la stèle
function cimetiere() {
  const g = toile();
  ["#06060f", "#0a0918", "#100d22", "#18122d", "#221838", "#2f1f45", "#402a50"].forEach((c, i) => { rect(g, 0, i * 15, L, 16, c); if (i) trame(g, 0, i * 15 - 4, L, 4, c, 1); });
  for (let i = 0; i < 46; i++) rect(g, alea(i) * L, alea(i + 90) * 62, 1, 1, alea(i + 7) > 0.7 ? "#fff" : "#7f86b8");
  // La lune, derrière la stèle : le corbeau s'y découpe.
  ovale(g, 100, 43, 37, 37, "#2b2148");
  ovale(g, 100, 43, 34, 34, "#c9bfae"); ovale(g, 97, 40, 30, 30, "#e6dcc6"); ovale(g, 94, 37, 24, 24, "#f3ead6");
  for (const [x, y, r] of [[80, 28, 5], [118, 24, 4], [122, 52, 6], [76, 52, 4], [107, 16, 3], [88, 66, 5]]) { ovale(g, x, y, r, r * 0.8, "#cfc4b0"); ovale(g, x + 1, y + 1, r - 1.5, r * 0.8 - 1.5, "#ddd2bd"); }
  // Ville au loin, quelques fenêtres encore allumées.
  let x = -2;
  for (let i = 0; x < L; i++) {
    const l = 7 + Math.floor(alea(i + 30) * 11), h = 10 + Math.floor(alea(i + 50) * 24), y = 99 - h;
    if (x + l < 62 || x > 132) {
      rect(g, x, y, l, h + 12, "#120d20"); rect(g, x, y, 1, h, "#241a38");
      if (alea(i) > 0.5) rect(g, x + (l >> 1), y - 6, 1, 6, "#120d20");
      for (let k = 0; k < 9; k++) if (alea(i * 13 + k) > 0.62) rect(g, x + 2 + Math.floor(alea(i * 7 + k) * (l - 3)), y + 3 + Math.floor(alea(i * 5 + k) * (h - 5)), 1, 1, ["#30c2e9", "#ff4fa3", "#ffd23f"][k % 3]);
    }
    x += l + 1;
  }
  poly(g, [[0, 100], [38, 103], [74, 107], [120, 107], [158, 102], [L, 99], [L, H], [0, H]], "#17111f");
  poly(g, [[0, 106], [60, 110], [132, 110], [L, 105], [L, H], [0, H]], "#0e0a15");
  // Tombes oubliées, penchées.
  for (const [a, b, p] of [[24, 107, -2], [48, 109, 1], [150, 108, 2], [174, 106, -1]]) { poly(g, [[-5, 0], [-5 + p, -13], [-3 + p, -16], [3 + p, -16], [5 + p, -13], [5, 0]], "#241d33", a, b); trait(g, a - 5, b, a - 5 + p, b - 13, "#3d3354"); }
  for (let i = 0; i < 70; i++) { const a = alea(i + 200) * L, b = 108 + alea(i + 300) * 5; rect(g, a, b - 2, 1, 3, i % 3 ? "#1f1a2b" : "#2f2741"); }
  return g.canvas;
}
/** Stèle avec le portrait gravé du défunt. */
function stele(portrait) {
  const g = toile(60, 62), forme = [[4, 62], [4, 15], [7, 8], [13, 3], [21, 0], [39, 0], [47, 3], [53, 8], [56, 15], [56, 62]];
  poly(g, forme, "#3a3d50"); poly(g, forme.map(([x, y]) => [x * 0.93 + 1, y + 1.5]), "#6d7189"); poly(g, forme.map(([x, y]) => [x * 0.86 + 4, y * 0.96 + 4]), "#585c73");
  trait(g, 5, 60, 5, 16, "#9da1b8"); trait(g, 8, 8, 14, 3, "#9da1b8"); trait(g, 22, 1, 38, 1, "#b4b8cc");
  for (let i = 0; i < 60; i++) rect(g, 7 + alea(i + 400) * 45, 5 + alea(i + 500) * 54, 1, 1, i % 2 ? "#4b4f64" : "#666a82");
  // Fissure et circuits qui affleurent
  trait(g, 47, 8, 43, 15, "#2a2c3b"); trait(g, 43, 15, 47, 21, "#2a2c3b"); trait(g, 47, 21, 45, 25, "#2a2c3b");
  // Médaillon
  rect(g, 17, 7, 26, 24, "#2a2c3b"); rect(g, 18, 8, 24, 22, "#11131c");
  if (portrait) g.drawImage(portrait, 18, 8);
  else { ovale(g, 30, 17, 7, 6.5, "#8e93ab"); rect(g, 26, 21, 8, 5, "#8e93ab"); rect(g, 25, 16, 4, 4, "#11131c"); rect(g, 31, 16, 4, 4, "#11131c"); for (const x of [27, 29, 31, 33]) rect(g, x, 24, 1, 2, "#11131c"); }
  // R.I.P. gravé
  const lettres = { R: ["1110", "1001", "1110", "1010", "1001"], I: ["111", "010", "010", "010", "111"], P: ["1110", "1001", "1110", "1000", "1000"] };
  let x = 16;
  for (const c of "RIP") {
    lettres[c].forEach((l, j) => [...l].forEach((p, i) => { if (p === "1") { rect(g, x + i * 2, 36 + j * 2, 2, 2, "#23252f"); rect(g, x + i * 2, 37 + j * 2, 2, 1, "#30333f"); } }));
    x += lettres[c][0].length * 2; rect(g, x, 44, 2, 2, "#23252f"); x += 4;
  }
  return g.canvas;
}
/** Portrait réduit à 24 × 22 pixels, en niveaux de pierre. */
function graver(image) {
  if (!image) return null;
  const g = toile(24, 22), k = Math.max(24 / image.naturalWidth, 22 / image.naturalHeight), l = 24 / k, h = 22 / k;
  g.imageSmoothingQuality = "high";
  g.drawImage(image, (image.naturalWidth - l) / 2, (image.naturalHeight - h) * 0.3, l, h, 0, 0, 24, 22);
  try {
    const d = g.getImageData(0, 0, 24, 22), v = [];
    for (let i = 0; i < d.data.length; i += 4) v.push(0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]);
    const tri = [...v].sort((a, b) => a - b), bas = tri[20], haut = Math.max(bas + 30, tri.at(-20)), tons = [[20, 22, 32], [48, 52, 70], [82, 87, 110], [124, 130, 156], [178, 184, 206], [226, 230, 244]];
    v.forEach((n, i) => { const c = tons[Math.floor(borne((n - bas) / (haut - bas)) * 5.99)]; d.data.set(c, i * 4); });
    g.putImageData(d, 0, 0);
  } catch { /* image protégée : on garde ses couleurs */ }
  return g.canvas;
}

const PLUME = "#0b0d18", AILE = "#1a2036", ACIER = "#46557f", REFLET = "#7f93c9", CYAN = "#30e0f0", CUIVRE = "#8a92ad";
/** Corbeau posé, tourné vers la gauche. (x, y) : ses pattes. */
function corbeauPose(g, x, y, { tasse = 0, bec = 0, oeil = 0, souffle = 0 } = {}) {
  y += tasse;
  for (const p of [-2, 4]) { trait(g, x + p, y - 6, x + p, y - tasse, CUIVRE); rect(g, x + p - 3, y - 1 - tasse, 6, 1, CUIVRE); }
  poly(g, [[7, -15], [25, -4], [27, 1], [21, 1], [4, -7]], PLUME, x, y); // queue
  trait(g, x + 10, y - 9, x + 24, y - 1, AILE);
  poly(g, [[-9, -27], [-13, -20], [-12, -13], [-7, -6], [1, -4], [9, -7], [13, -14], [8, -22], [0, -28]], PLUME, x, y - souffle); // corps
  poly(g, [[-3, -24], [5, -24], [12, -17], [22, -4], [15, -5], [5, -8], [-2, -14]], AILE, x, y - souffle); // aile repliée
  for (const [a, b, c, d] of [[1, -18, 11, -9], [2, -14, 14, -6], [4, -21, 17, -7]]) trait(g, x + a, y + b - souffle, x + c, y + d - souffle, ACIER);
  poly(g, [[-4, -25], [4, -25], [8, -20], [1, -18], [-4, -20]], ACIER, x, y - souffle); trait(g, x - 3, y - 25 - souffle, x + 4, y - 25 - souffle, REFLET); // épaulière
  rect(g, x - 1, y - 22 - souffle, 4, 1, CYAN);
  for (const [a, b] of [[-12, -17], [-10, -14], [-8, -11]]) poly(g, [[0, 0], [4, 0], [1, 4]], AILE, x + a, y + b); // plumes de la gorge
  ovale(g, x - 8, y - 30 - souffle, 7, 6.5, PLUME); // tête
  poly(g, [[-12, -37], [-4, -37], [1, -31], [-3, -30], [-10, -33]], AILE, x, y - souffle);
  const o = bec * 3;
  poly(g, [[-13, -33], [-18, -32], [-26, -28 + (bec ? -1 : 0)], [-14, -28]], CUIVRE, x, y - souffle); trait(g, x - 18, y - 32 - souffle, x - 14, y - 33 - souffle, "#c9d0e6");
  poly(g, [[-14, -28], [-23, -27 + o], [-14, -25 + o * 0.6]], "#5d6580", x, y - souffle);
  trait(g, x - 3, y - 36 - souffle, x + 2, y - 43 - souffle, CUIVRE); rect(g, x + 2, y - 45 - souffle, 2, 2, oeil > 0.4 ? "#ff3b3b" : "#5a1720"); // antenne
  oeilLaser(g, x - 11, y - 32 - souffle, oeil);
}
/** Corbeau en vol vers la gauche. (x, y) : son centre ; aile de -1 (baissée) à 1 (levée). */
function corbeauVol(g, x, y, aile, oeil, pattes = 0) {
  const b = -aile * 25, plume = (n, c, dx) => {
    poly(g, [[-6, -2], [8, -2], [13 + dx, b * 0.55], [16 + dx, b * 0.95], [8 + dx, b], [1 + dx, b * 0.92], [-5, b * 0.45]], c, x, y);
    for (let i = 0; i < 4; i++) trait(g, x + 1 + dx + i * 4, y + b * 0.85, x + dx + 4 + i * 5, y + b * (1.18 - i * 0.09), c, 2);
    if (n) { trait(g, x - 4, y - 2, x + 2, y + b * 0.8, ACIER, 2); trait(g, x - 5, y - 2, x, y + b * 0.75, REFLET); trait(g, x + 3, y - 2, x + 8, y + b * 0.75, ACIER); rect(g, x - 2, y + b * 0.35, 2, 2, CYAN); }
  };
  plume(0, "#141829", 6);
  if (pattes) for (const p of [1, 6]) { trait(g, x + p, y + 4, x + p - 2, y + 4 + pattes * 7, CUIVRE); rect(g, x + p - 5, y + 4 + pattes * 7, 5, 1, CUIVRE); }
  poly(g, [[8, -4], [27, 0], [31, 5], [22, 6], [8, 5]], PLUME, x, y);
  poly(g, [[-13, -5], [-4, -7], [10, -5], [14, 1], [7, 6], [-4, 6], [-12, 2]], PLUME, x, y);
  ovale(g, x - 14, y - 4, 6, 5.5, PLUME);
  poly(g, [[-18, -8], [-28, -3], [-18, -1]], CUIVRE, x, y);
  plume(1, AILE, 0);
  oeilLaser(g, x - 16, y - 6, oeil);
}
function oeilLaser(g, x, y, force) {
  if (force > 0.05) { g.globalAlpha = 0.28 * force; ovale(g, x + 1, y + 1, 9, 9, "#ff1a1a"); g.globalAlpha = 0.45 * force; ovale(g, x + 1, y + 1, 5, 5, "#ff2a2a"); g.globalAlpha = 1; }
  rect(g, x - 1, y - 1, 4, 4, force > 0.05 ? "#a30d14" : "#3a0d14"); rect(g, x, y, 2, 2, force > 0.5 ? "#fff" : force > 0.05 ? "#ff5a4a" : "#6b1a22");
  if (force > 0.05) { const l = Math.round(26 * force); g.globalAlpha = 0.75 * force; rect(g, x - l, y, l * 2 + 2, 1, "#ff3b3b"); g.globalAlpha = 0.9 * force; rect(g, x - l / 3, y, (l * 2) / 3 + 2, 1, "#ffd0c8"); g.globalAlpha = 1; }
}

const POSE = 1650; // instant où le corbeau se pose
function peindreTombe(image) {
  const fond = cimetiere(), pierre = stele(graver(image)), braises = Array.from({ length: 16 }, (_, i) => ({ x: alea(i + 600) * 60 - 30, v: 0.5 + alea(i + 620), h: alea(i + 640) }));
  return (g, t) => {
    g.drawImage(fond, 0, 0);
    // La stèle sort de terre en tremblant.
    const m = entre(t, 150, 750), monte = Math.round((1 - m * m) * 58), tremble = m > 0 && m < 1 ? (Math.floor(t / IMAGE) % 2 ? 1 : -1) : 0, choc = t > POSE && t < POSE + 150 ? 1 : 0;
    g.save(); g.beginPath(); g.rect(0, 0, L, SOL + 1); g.clip();
    g.drawImage(pierre, MILIEU - 30 + tremble, SOL - 52 + monte + choc);
    g.restore();
    poly(g, [[60, 112], [66, 109], [80, 111], [96, 109], [112, 111], [126, 109], [133, 112]], "#1d1628"); // terre retournée
    if (m > 0 && m < 1) for (const [i, b] of braises.entries()) { const u = (m * 3 * b.v + b.h) % 1; rect(g, MILIEU + b.x * (0.9 + u * 0.4), SOL - u * 16 * b.v, 2, 2, i % 2 ? "#3c3150" : "#58496f"); }
    // Le corbeau arrive par la droite, plane, freine et se pose.
    const v = entre(t, 650, POSE);
    if (v > 0 && v < 1) {
      const u = doux(v), x = 218 - u * 117, y = 4 + Math.sin(u * Math.PI) * 20 + u * 38, frein = v > 0.8;
      corbeauVol(g, x, y, frein ? 0.95 - ((v - 0.8) / 0.2) * 0.5 : Math.sin(t / 62), v > 0.55 ? 0.35 : 0.15, frein ? 1 : 0);
    } else if (v >= 1) {
      const d = t - POSE, allume = entre(d, 260, 620), pulse = 0.8 + 0.2 * Math.sin(d / 130);
      corbeauPose(g, MILIEU + 5, HAUT + 1 + choc, { tasse: d < 120 ? 2 : 0, bec: d > 1150 && d < 1600 ? 1 : 0, oeil: allume * pulse, souffle: d > 200 && Math.floor(d / 420) % 2 ? 1 : 0 });
      // Un rayon part de l'œil et balaie le cimetière.
      const r = entre(d, 560, 1120);
      if (r > 0 && r < 1) {
        const x0 = MILIEU - 6, y0 = HAUT - 31, x1 = 4 + r * 34, y1 = 118 - Math.sin(r * Math.PI) * 6;
        g.globalAlpha = 0.3; trait(g, x0, y0, x1, y1, "#ff1a1a", 3); g.globalAlpha = 1; trait(g, x0, y0, x1, y1, "#ff6a5a");
        rect(g, x1 - 2, y1 - 1, 5, 2, "#ffd0c8"); g.globalAlpha = 0.4; ovale(g, x1, y1, 8, 3, "#ff2a2a"); g.globalAlpha = 1;
      }
      for (let i = 0; i < 5; i++) { const u = entre(d, i * 60, 1500 + i * 120); if (u > 0 && u < 1) rect(g, MILIEU - 14 + i * 9 + Math.sin(u * 9 + i) * 4, HAUT - 6 + u * 54, 2, 1, i % 2 ? AILE : "#2b3450"); } // plumes
    }
    // Brume au ras du sol
    for (let i = 0; i < 3; i++) { const x = ((t / (60 + i * 25) + i * 80) % (L + 90)) - 90; g.globalAlpha = 0.5; for (let k = 0; k < 4; k++) trame(g, Math.round(x + k * 9), 111 + i * 5 + (k % 2), 62 - k * 14, 2, "#6a5f86", 1); g.globalAlpha = 1; }
  };
}

// ------------------------------------------------------------------ L'imprimante
const PLATEAU = 112; // les pieds du squelette reposent ici
/** Squelette de face, 84 pixels de haut. `machoire` : ouverture en pixels ; `bras` : le bras droit salue. */
function squelette({ machoire = 0, bras = 0, yeux = null } = {}) {
  const g = toile(64, 92), x = 32, os = "#fff", deux = (f) => { f(1); f(-1); };
  ovale(g, x, 12, 11, 10.5, os); rect(g, x - 7, 18, 14, 5, os); // crâne
  rect(g, x - 5, 24 + machoire, 10, 4, os); rect(g, x - 7, 21 + machoire, 2, 5, os); rect(g, x + 5, 21 + machoire, 2, 5, os); // mâchoire
  for (let y = 30; y < 56; y += 4) { rect(g, x - 1.5, y, 3, 3, os); rect(g, x - 0.5, y + 3, 1, 1, os); } // colonne
  deux((s) => {
    trait(g, x + s * 2, 34, x + s * 13, 33, os, 2); // clavicule
    [[11, 37], [12, 41], [12, 45], [10, 49]].forEach(([l, y]) => { trait(g, x + s * 2, y - 1, x + s * (l - 2), y - 1, os); trait(g, x + s * (l - 1), y, x + s * l, y + 1, os); trait(g, x + s * l, y + 1, x + s * (l - 2), y + 2, os); }); // côtes
    poly(g, [[1, 55], [8, 53], [11, 57], [8, 62], [4, 61], [1, 59]].map(([a, b]) => [x + s * a, b]), os); // bassin
    ovale(g, x + s * 8, 63, 2, 2, os); trait(g, x + s * 8, 63, x + s * 7, 73, os, 2); ovale(g, x + s * 7, 74.5, 2.4, 2, os); // cuisse, genou
    trait(g, x + s * 6, 76, x + s * 6, 86, os, 2); trait(g, x + s * 9, 77, x + s * 8, 86, os); rect(g, s > 0 ? x + 4 : x - 12, 87, 8, 2, os); // tibia, pied
    ovale(g, x + s * 15, 35, 2.4, 2.4, os);
    if (s > 0 && bras) { trait(g, x + 15, 36, x + 21, 43, os, 2); ovale(g, x + 21, 43, 1.8, 1.8, os); trait(g, x + 21, 42, x + 24 + bras * 2, 31, os, 2); const m = x + 24 + bras * 2; rect(g, m - 1, 27, 4, 3, os); for (const d of [-2, 0, 2, 4]) trait(g, m + d, 26, m + d + (d - 1) / 3, 22, os); } else {
      trait(g, x + s * 15, 36, x + s * 17, 47, os, 2); ovale(g, x + s * 17, 48, 1.8, 1.8, os); trait(g, x + s * 17, 49, x + s * 16, 59, os); trait(g, x + s * 19, 49, x + s * 18, 59, os); rect(g, x + s * 17 - 1.5, 60, 3, 2, os); for (const d of [-2, 0, 2]) trait(g, x + s * 17 + d, 62, x + s * 17 + d, 65, os);
    }
  });
  const r = relief(g, ["#fbf4dd", "#d8c9a3", "#a08d66", "#120f1c"]).getContext("2d");
  deux((s) => { ovale(r, x + s * 4.5, 13, 3.4, 3.4, "#120f1c"); if (yeux) { rect(r, x + s * 4.5 - 1, 12, 2, 2, yeux); } }); // orbites
  poly(r, [[x, 16], [x + 2, 20], [x - 2, 20]], "#120f1c"); for (const d of [-5, -3, -1, 1, 3]) rect(r, x + d, 21, 1, 2, "#6d5d40");
  if (machoire) rect(r, x - 5, 23, 10, machoire, "#120f1c");
  for (const d of [-4, -2, 0, 2]) rect(r, x + d, 24 + machoire, 1, 1, "#6d5d40");
  return r.canvas;
}
function atelierLabo() {
  const g = toile();
  rect(g, 0, 0, L, H, "#0a1420");
  for (let y = 0; y < 100; y += 20) for (let x = -10 + (y % 40) / 2; x < L; x += 32) { rect(g, x, y, 31, 19, "#0f1d2c"); rect(g, x, y, 31, 1, "#172a3e"); rect(g, x + 2, y + 2, 1, 1, "#24405a"); rect(g, x + 28, y + 2, 1, 1, "#24405a"); }
  trame(g, 0, 0, L, 16, "#060c14", 2);
  for (const [a, b, c] of [[14, 40, "#1b2c40"], [30, 26, "#152436"], [166, 34, "#1b2c40"], [180, 22, "#152436"]]) { for (let u = 0; u <= 1; u += 0.02) rect(g, a + Math.sin(u * 3) * 14, u * b, 2, 2, c); } // câbles
  rect(g, 0, 112, L, 16, "#0c1119"); rect(g, 0, 112, L, 1, "#26405a"); for (let i = 0; i < 9; i++) trait(g, 96 + (i - 4) * 20, 113, 96 + (i - 4) * 44, 127, "#152232");
  // Écran de contrôle à gauche, cuves à droite
  rect(g, 6, 46, 36, 30, "#26364c"); rect(g, 8, 48, 32, 26, "#04121a"); rect(g, 20, 76, 8, 36, "#1a2738");
  for (const x of [154, 172]) { rect(g, x, 62, 14, 50, "#26364c"); rect(g, x + 2, 66, 10, 42, "#06202a"); rect(g, x - 1, 60, 16, 4, "#3a4f6e"); }
  // Bâti de l'imprimante
  rect(g, 50, 110, 92, 6, "#33445f"); rect(g, 50, 110, 92, 1, "#6d86ad"); rect(g, 46, 116, 100, 5, "#1f2c40"); rect(g, 62, PLATEAU - 3, 68, 2, "#8fa6cc"); rect(g, 62, PLATEAU - 1, 68, 1, "#48607f");
  for (const x of [50, 137]) { rect(g, x, 8, 5, 103, "#33445f"); rect(g, x, 8, 1, 103, "#6d86ad"); for (let y = 12; y < 108; y += 4) rect(g, x + 2, y, 1, 2, "#141d2b"); }
  rect(g, 46, 4, 100, 7, "#33445f"); rect(g, 46, 4, 100, 1, "#6d86ad"); rect(g, 46, 10, 100, 1, "#1a2536");
  return g.canvas;
}
const DEBUT = 250, FIN = 2350; // impression du squelette
function peindreImpression() {
  const fond = atelierLabo(), os = squelette(), etats = [[0, 0], [2, 1], [0, 0], [3, -1], [0, 1], [2, 0]].map(([machoire, k]) => squelette({ machoire, bras: k + 1.5, yeux: "#5df0ff" })), reveil = squelette({ yeux: "#5df0ff" }), haut = PLATEAU - 92;
  return (g, t) => {
    g.drawImage(fond, 0, 0);
    const p = entre(t, DEBUT, FIN), fini = p >= 1, remonte = entre(t, FIN, FIN + 260), ligne = Math.round(PLATEAU - 3 - p * 89), portique = fini ? ligne - remonte * 6 : ligne;
    // Écran, cuves et voyants suivent l'avancement.
    for (let i = 0; i < 6; i++) rect(g, 11, 51 + i * 3, 4 + Math.abs(Math.sin(t / 210 + i * 1.7)) * 22 * (0.3 + 0.7 * p), 1, i % 2 ? "#1f8fa8" : "#30c2e9");
    rect(g, 10, 69, 28, 3, "#0d2a38"); rect(g, 10, 69, 28 * p, 3, fini ? "#34d399" : "#ffb03a");
    for (const [i, x] of [154, 172].entries()) { const n = 40 - p * 30; rect(g, x + 2, 66 + (42 - n), 10, n, i ? "#7a5cff" : "#e9dfc0"); rect(g, x + 3, 66 + (42 - n), 2, n, i ? "#a48fff" : "#fffbe9"); }
    for (let i = 0; i < 8; i++) rect(g, 52 + i * 11.5, 118, 6, 1, fini || i / 8 < p ? "#34d399" : "#3a4f6e");
    // Le squelette, couche après couche
    const debout = fini ? (t < FIN + 180 ? reveil : etats[Math.floor((t - FIN) / 130) % etats.length]) : os;
    const visible = PLATEAU - 1 - ligne;
    if (fini) g.drawImage(debout, 64, haut); else if (visible > 0) g.drawImage(os, 0, 92 - visible, 64, visible, 64, PLATEAU - visible, 64, visible);
    // Portique, tête d'impression et matière en fusion
    if (portique > 6) {
      rect(g, 47, portique - 9, 98, 4, "#4d638a"); rect(g, 47, portique - 9, 98, 1, "#93aad2"); for (const x of [46, 136]) rect(g, x, portique - 12, 10, 10, "#26364c");
      const etape = Math.floor(t / IMAGE), x = fini ? 96 : 96 + Math.sin(t / 95) * 23;
      rect(g, x - 6, portique - 13, 12, 9, "#6d86ad"); rect(g, x - 6, portique - 13, 12, 2, "#b9cdf0"); rect(g, x - 3, portique - 4, 6, 2, "#3a4f6e"); rect(g, x - 1, portique - 2, 2, 2, "#ffb03a");
      if (!fini && p > 0) {
        // Seule la matière déposée rougeoie : on suit les pixels de la couche en cours.
        const couche = os.getContext("2d").getImageData(0, 0, 64, 92).data;
        for (let j = 0; j < 5; j++) for (let i = 0; i < 64; i++) { const y = 92 - visible + j; if (y >= 0 && y < 92 && couche[(y * 64 + i) * 4 + 3]) rect(g, 64 + i, PLATEAU - visible + j, 1, 1, ["#fff6d0", "#ffd23f", "#ff9f1c", "#e8622a", "#9c5a48"][j]); }
        rect(g, x - 1, portique, 2, Math.max(1, ligne - portique + 1), "#fff6d0"); g.globalAlpha = 0.35; ovale(g, x, ligne + 1, 9, 5, "#ff9f1c"); g.globalAlpha = 1;
        for (let i = 0; i < 6; i++) { const u = (etape * 0.17 + alea(i + 700)) % 1; rect(g, x + (alea(i + etape) - 0.5) * 26 * u, ligne - 5 * Math.sin(u * 3) + u * 14, 1, 1, i % 2 ? "#ffd23f" : "#ff7a2a"); }
      }
    }
    // Balayage de contrôle une fois fini
    const b = entre(t, FIN + 60, FIN + 520); if (b > 0 && b < 1) { const y = 20 + b * 90; g.globalAlpha = 0.5; rect(g, 58, y, 76, 2, "#5df0ff"); g.globalAlpha = 0.18; rect(g, 58, y - 10, 76, 10, "#5df0ff"); g.globalAlpha = 1; }
  };
}

// ------------------------------------------------------------------ Lecture des scènes
let fermerScene = null, suite = Promise.resolve(), tour = 0;
export const enScene = () => fermerScene !== null;
/** Coupe la scène en cours et oublie les suivantes. */
export function couperScenes() { tour++; fermerScene?.(); }
quandVide(couperScenes);

/** Joue une scène après celles qui attendent déjà. La promesse est tenue à la fin, ou dès que le joueur la passe. */
function jouer(faire) {
  const ici = tour;
  if (!actif()) return suite;
  suite = suite.then(() => (ici === tour ? faire(() => ici === tour) : undefined)).catch((e) => console.error(e));
  return suite;
}
function projeter({ classe, peindre, duree, titre, ton, sous, dessus = null, valable }) {
  if (!valable()) return undefined;
  return new Promise((fini) => {
    const g = toile(), ecran = el("div", `cinema ${classe}`, el("div", "cadre-scene", g.canvas, dessus), lettrage(titre, ton), el("p", "", sous), el("small", "", "Touchez pour passer"));
    // Un gros pixel couvre toujours un nombre entier de points de l'écran : le dessin reste net.
    const dpr = devicePixelRatio || 1, k = Math.max(1, Math.floor(Math.min((innerWidth - 20) / L, (innerHeight * 0.6) / H, 4) * dpr)) / dpr;
    ecran.style.setProperty("--k", `${k}px`);
    const debut = performance.now();
    let derniere = -1;
    const fermer = () => { if (fermerScene !== fermer) return; fermerScene = null; removeEventListener("keydown", clavier, true); ecran.remove(); fini(); };
    const clavier = (e) => { if (["Enter", " ", "Escape"].includes(e.key)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) fermer(); } };
    const pas = () => {
      if (fermerScene !== fermer) return;
      const t = performance.now() - debut, n = Math.floor(t / IMAGE);
      if (t >= duree) return fermer();
      if (n !== derniere) { derniere = n; peindre(g, n * IMAGE); }
      requestAnimationFrame(pas);
    };
    fermerScene = fermer;
    ecran.onclick = () => performance.now() - debut > 350 && fermer(); // un double clic sur « Continuer » ne passe pas la scène
    addEventListener("keydown", clavier, true);
    document.querySelector(".effets").append(ecran);
    peindre(g, 0);
    requestAnimationFrame(pas);
    setTimeout(fermer, duree + 600); // même si l'onglet est resté en arrière-plan
  });
}
/** Image prête à dessiner, ou null après une seconde d'attente. */
const charger = (src) => (src ? new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; setTimeout(() => r(null), 1000); }) : Promise.resolve(null));

/** @param {{image: string|null, sous: string}} o  Portrait du défunt et phrase affichée sous la scène */
export const tombe = ({ image, sous }) => jouer(async (valable) => projeter({ valable, classe: "s-tombe", peindre: peindreTombe(await charger(image)), duree: 3900, titre: "K.-O.", ton: "perte", sous }));
/** @param {{cartes: HTMLElement[], sous: string}} o  Cartes des personnages qui reviennent */
export const impression = ({ cartes, sous }) => jouer((valable) => projeter({ valable, classe: "s-impression", peindre: peindreImpression(), duree: 5200, titre: "De retour !", ton: "info", sous, dessus: el("div", "sortie", ...cartes) }));
/** Pour les contrôles : dessine l'instant `t` d'une scène. */
export const essai = async (nom, image) => (nom === "tombe" ? peindreTombe(await charger(image)) : peindreImpression());
