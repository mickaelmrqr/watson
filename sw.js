// Service worker minimal : rend l'appli installable et met en cache l'interface (pas les données)
const C = 'watson-v70';
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'index.html', 'config.js', 'icon-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== 'watson-push').map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
// Envoi vers mobile : la notification arrive sans contenu, on va chercher l'envoi avec la clé de cet appareil
self.addEventListener('push', e => e.waitUntil((async () => {
  let items = [];
  try {
    const r = await (await caches.open('watson-push')).match('conf'), conf = r && await r.json();
    if (conf) {
      const j = await (await fetch(conf.api, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({action: 'push_pull', cle: conf.cle})})).json();
      if (j.ok) items = j.data;
    }
  } catch (_) {}
  const n = items[0];
  const titre = n ? (n.type === 'tel' ? 'Numéro' : 'Lien') + ' envoyé par ' + n.de : 'Watson';
  const corps = n ? [n.mot, n.valeur].filter(Boolean).join('\n') + (items.length > 1 ? '\n+ ' + (items.length - 1) + ' autre(s) envoi(s)' : '') : 'Nouvel envoi : touche pour l’ouvrir';
  await self.registration.showNotification(titre, {body: corps, icon: 'icon-192.png', tag: n ? n.id : 'envoi', data: {envoi: true}});
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (!(e.notification.data && e.notification.data.envoi)) return;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(l => {
    const w = l.find(x => x.url.startsWith(self.registration.scope));
    if (w) { w.postMessage({envoi: true}); return w.focus(); }
    return self.clients.openWindow('./?envoi=1');
  }));
});
