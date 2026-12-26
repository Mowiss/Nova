// Affiche docs/livret-regles.md dans le jeu. Comprend seulement ce que ce fichier utilise : titres, listes, tableaux, gras.
import { el } from "./carte.js";

const enLigne = (t) => t.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((x) => (x.startsWith("**") ? el("strong", "", x.slice(2, -2)) : x.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")));
const cases = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim());

export function dessinerRegles(texte) {
  const blocs = [], lignes = texte.split("\n");
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i], titre = l.match(/^(#{1,4}) (.*)/), point = /^(\s*)(?:[-*]|\d+\.) (.*)/;
    if (!l.trim()) continue;
    if (titre) blocs.push(el(`h${Math.min(6, titre[1].length + 1)}`, "", ...enLigne(titre[2])));
    else if (l.startsWith("|")) {
      const entete = cases(l), t = el("dl", "regles-tableau");
      for (i += 2; lignes[i]?.startsWith("|"); i++) {
        const c = cases(lignes[i]), code = /^[A-Z]\d+$/.test(c[0]);
        t.append(el("dt", "", ...(code ? [el("small", "", c[0]), " ", ...enLigne(c[1])] : enLigne(c[0]))));
        c.slice(code ? 2 : 1).forEach((x, k) => { if (x) t.append(el("dd", "", ...(c.length > (code ? 3 : 2) ? [el("small", "", `${entete[k + (code ? 2 : 1)]} : `)] : []), ...enLigne(x))); });
      }
      i--;
      blocs.push(t);
    } else if (point.test(l)) {
      const liste = el(/^\s*\d/.test(l) ? "ol" : "ul");
      for (; point.test(lignes[i] ?? ""); i++) { const [, retrait, x] = lignes[i].match(point); liste.append(el("li", retrait ? "retrait" : "", ...enLigne(x))); }
      i--;
      blocs.push(liste);
    } else blocs.push(el("p", "", ...enLigne(l)));
  }
  return el("div", "regles", ...blocs);
}
