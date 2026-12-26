// Permet d'installer NOVA et d'y jouer sans connexion.
// Avec du réseau, la dernière version en ligne est toujours prise ; sans réseau, la copie gardée sur l'appareil.
const COPIE = "nova-copie-2";
// Seules les illustrations des cartes et les polices, qui ne changent pas, sont prises d'abord sur l'appareil.
// Le décor (table, plateau, mains) suit la version en ligne : une vieille image avec un nouveau réglage serait décalée.
const estImage = (u) => /\/images\/cartes\/|\.woff2$/.test(u.pathname);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith("nova-copie-") && c !== COPIE) await caches.delete(c);
  await self.clients.claim();
})()));

// La page envoie la liste de ce qu'il faut garder pour jouer hors connexion.
self.addEventListener("message", (e) => {
  if (!Array.isArray(e.data?.garder)) return;
  e.waitUntil((async () => {
    const copie = await caches.open(COPIE), manquants = [];
    for (const f of e.data.garder) if (!(await copie.match(f))) manquants.push(f);
    for (let i = 0; i < manquants.length; i += 6) await Promise.all(manquants.slice(i, i + 6).map((f) => copie.add(f).catch(() => {})));
  })());
});

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const copie = await caches.open(COPIE), gardee = () => copie.match(e.request, { ignoreSearch: true });
    const enLigne = () => fetch(e.request.mode === "navigate" ? e.request : new Request(e.request, { cache: "no-cache" })).then((r) => { if (r.ok) { const pour = e.request.mode === "navigate" ? u.origin + u.pathname : e.request; e.waitUntil(copie.put(pour, r.clone())); } return r; });
    if (estImage(u)) {
      const image = await gardee();
      if (image) { e.waitUntil(enLigne().catch(() => {})); return image; }
    }
    try { return await enLigne(); } catch (erreur) { const g = await gardee(); if (g) return g; throw erreur; }
  })());
});
