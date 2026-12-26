// Fabrique « NOVA-en-un-fichier.html », le jeu entier à ouvrir d'un double-clic.
// Une fois : npm i esbuild. Puis : node outils/un-fichier.mjs [fichier de sortie] [--joueurs]
// --joueurs : version publique pour les testeurs, sans l'atelier.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const joueurs = process.argv.includes("--joueurs"), arg = process.argv.slice(2).find((x) => !x.startsWith("--"));
const racine = fileURLToPath(new URL("../", import.meta.url));
const lire = (f) => readFileSync(racine + f, "utf8"), donnees = (f) => `data:image/webp;base64,${readFileSync(racine + f).toString("base64")}`;
let page = lire("index.html").replace(/.*rel="(manifest|apple-touch-icon)".*\n/g, "");
const styles = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
const commun = { bundle: true, write: false, absWorkingDir: racine, logLevel: "error" };
const css = (await build({ ...commun, stdin: { contents: styles.map((f) => `@import "./${f}";`).join("\n"), loader: "css", resolveDir: racine }, loader: { ".webp": "dataurl", ".woff2": "dataurl" } })).outputFiles[0].text;
const js = (await build({ ...commun, entryPoints: ["js/jeu.js"], format: "esm", target: "es2022", charset: "utf8", external: joueurs ? ["./atelier.js"] : [] })).outputFiles[0].text;
const F = {};
if (joueurs) {
  F["donnees/version-joueurs.json"] = lire("donnees/version-joueurs.json");
  page = page.replace('<html lang="fr">', '<html lang="fr" data-version="joueurs">').replace(/.*claude:search.*\n/, "");
}
for (const f of ["donnees/cartes.json", "donnees/reglages.json", "donnees/enligne.json", "docs/livret-regles.md"]) F[f] = lire(f);
for (const d of ["images/", "images/cartes/"]) for (const n of readdirSync(racine + d)) if (n.endsWith(".webp")) F[d + n] = donnees(d + n);
const pont = `const F=${JSON.stringify(F).replace(/</g, "\\u003c")};const S=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");Object.defineProperty(HTMLImageElement.prototype,"src",{...S,set(v){S.set.call(this,F[v]??v)}});const f0=window.fetch;window.fetch=(u,o)=>F[u]!==undefined?Promise.resolve(new Response(F[u])):f0(u,o);`;
page = page.replace(/\s*<link rel="stylesheet"[^>]*>/g, "").replace(/href="(images\/[^"]+)"/, (_, f) => `href="${donnees(f)}"`)
  .replace("</head>", () => `<style>${css}</style>\n<script>${pont}</script>\n</head>`)
  .replace('<script type="module" src="js/jeu.js"></script>', () => `<script type="module">${js}</script>`);
const sortie = arg ?? `${racine}NOVA-en-un-fichier.html`;
writeFileSync(sortie, page);
console.log(`${sortie} : ${(page.length / 1e6).toFixed(1)} Mo`);
