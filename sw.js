// Service worker minimal : rend l'appli installable et met en cache l'interface (pas les données)
const C = 'watson-v278';
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'index.html', 'charte.css?v=15', 'nacre.css?v=2', 'config.js', 'todolist.js?v=20', 'grid.js?v=19', 'decoupe.js?v=1', 'cloud.js?v=1', 'export.js?v=5', 'confort.js?v=5', 'skeleton.js?v=2', 'galerie.js?v=3', 'multi.js?v=6', 'icon-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== 'watson-push').map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const reseau = fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  e.waitUntil(reseau.catch(() => {}));
  // v4.434 : au bout de 3 s sans réponse, la copie gardée s'affiche ; la nouvelle est rangée pour la fois suivante
  e.respondWith(new Promise((ok, ko) => {
    let fini = false;
    const copie = () => caches.match(e.request);
    const t = setTimeout(() => copie().then(c => { if (c && !fini) { fini = true; ok(c); } }), 3000);
    reseau.then(r => { clearTimeout(t); if (fini) return; fini = true; if (r.ok) return ok(r); copie().then(c => ok(c || r)); },
      err => { clearTimeout(t); if (fini) return; fini = true; copie().then(c => c ? ok(c) : ko(err)); });
  }));
});
// Notification sur le mobile : elle arrive sans contenu ; on va chercher les envois et les alertes avec la clé de cet appareil
self.addEventListener('push', e => e.waitUntil((async () => {
  let envois = [], alertes = [], vus = [];
  const box = await caches.open('watson-push');
  try {
    const r = await box.match('conf'), conf = r && await r.json();
    if (conf) {
      const q = action => fetch(conf.api, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({action, cle: conf.cle})}).then(x => x.json());
      let j = await q('push_pull2');
      if (j.ok && j.data && !Array.isArray(j.data)) { envois = j.data.envois || []; alertes = j.data.alertes || []; }
      else { j = await q('push_pull'); if (j.ok) envois = j.data || []; }
    }
  } catch (_) {}
  try { const v = await box.match('vus'); if (v) vus = await v.json(); } catch (_) {}
  const en = envois.filter(x => vus.indexOf('e' + x.id) < 0), al = alertes.filter(x => vus.indexOf('a' + x.id) < 0);
  const affiche = [];
  const envoi = (n, plus) => affiche.push(self.registration.showNotification((n.type === 'tel' ? 'Numéro' : 'Lien') + ' envoyé par ' + n.de, {body: [n.mot, n.valeur].filter(Boolean).join('\n') + (plus ? '\n+ ' + plus + ' autre(s) envoi(s)' : ''), icon: 'icon-192.png', tag: 'e' + n.id, data: {envoi: true}}));
  const alerte = n => affiche.push(self.registration.showNotification(n.titre || 'Watson', {body: n.texte || '', icon: 'icon-192.png', tag: 'a' + n.id, data: {alerte: true, module: n.module, ref: n.ref}}));
  if (en.length) envoi(en[0], en.length - 1);
  al.forEach(alerte); // v263 : toutes les alertes, une par une
  // rien de nouveau : on réaffiche la dernière (même étiquette, sans nouvelle sonnerie), sinon un message simple
  if (!affiche.length) {
    if (alertes[0]) alerte(alertes[0]); else if (envois[0]) envoi(envois[0], 0);
    else affiche.push(self.registration.showNotification('Watson', {body: 'Nouvelle alerte : touche pour ouvrir l’appli', icon: 'icon-192.png', tag: 'watson', data: {alerte: true}}));
  }
  vus = vus.concat(en.map(x => 'e' + x.id), al.map(x => 'a' + x.id)).slice(-300);
  try { await box.put('vus', new Response(JSON.stringify(vus))); } catch (_) {}
  await Promise.all(affiche);
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  if (!d.envoi && !d.alerte) return;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(l => {
    const w = l.find(x => x.url.startsWith(self.registration.scope));
    if (w) { w.postMessage(d.envoi ? {envoi: true} : {alerte: true, module: d.module || '', ref: d.ref || ''}); return w.focus(); }
    return self.clients.openWindow(d.envoi ? './?envoi=1' : d.module ? './#n=' + encodeURIComponent(JSON.stringify([d.module, d.ref || ''])) : './');   // v4.438 (n 19)
  }));
});
