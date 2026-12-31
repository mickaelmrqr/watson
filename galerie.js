// Watson v4.410 : Galerie photos. Photos prises au téléphone, visibles sur le PC et le téléphone, effacées une semaine après l'envoi.
(() => {
  'use strict';
  const JOURS = 7, DUREE = JOURS * 86400000;

  // ---------------------------------------------------------------- Style (galerie et animation de chargement)
  const css = `
.chg{display:flex;align-items:center;gap:14px;padding:12px 16px;border-radius:14px;border:1px solid var(--orange);background:color-mix(in srgb,var(--orange) 10%,var(--panel));color:var(--ink);margin:0 0 12px}
.chg-ic{position:relative;width:52px;height:36px;flex:none}
.chg-ic i{position:absolute;bottom:0;width:22px;height:27px;border-radius:5px;border:2px solid var(--orange);background:var(--panel);box-sizing:border-box;animation:chgsaut 1.2s ease-in-out infinite}
.chg-ic i::after{content:"";position:absolute;left:2px;right:2px;bottom:2px;height:11px;background:var(--orange);clip-path:polygon(0 100%,32% 25%,55% 65%,75% 15%,100% 100%)}
.chg-ic i:nth-child(1){left:0;rotate:-10deg}
.chg-ic i:nth-child(2){left:15px;animation-delay:.15s}
.chg-ic i:nth-child(3){left:30px;rotate:10deg;animation-delay:.3s}
@keyframes chgsaut{0%,55%,100%{translate:0 0}28%{translate:0 -9px}}
.chg-tx{flex:1;min-width:0;text-align:left}
.chg-tx b{display:block;font-size:15px}
.chg-bar{display:block;height:7px;border-radius:7px;background:rgba(128,138,158,.28);overflow:hidden;margin-top:7px}
.chg-bar b{display:block;height:100%;border-radius:7px;background:var(--orange);transition:width .4s}
.chg-bar.ind b{width:40%;animation:chgva 1.3s ease-in-out infinite}
@keyframes chgva{0%{margin-left:-40%}100%{margin-left:100%}}
@media (prefers-reduced-motion:reduce){.chg-ic i,.chg-bar.ind b{animation:none}}
.gal{display:flex;flex-direction:column;min-height:0;height:100%;overflow:auto;padding:2px}
.gal-warn{display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:12px;border:1px solid #e0a100;background:color-mix(in srgb,#e0a100 14%,var(--panel));color:var(--ink);font-size:14px;margin:0 0 12px;flex:none}
.gal-warn svg{width:20px;height:20px;flex:none;stroke:#c98f00;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.gal-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;flex:none}
.gal-how{color:var(--mut);font-size:13px}
.gal-flt{display:flex;gap:6px}
.gal-flt button{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:999px;padding:6px 13px;font:600 13px var(--body);cursor:pointer}
.gal-flt button.on{background:var(--orange);border-color:var(--orange);color:#fff}
#galLd .chg{flex:none}
.gal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;align-content:start}
.galm .mgo{display:flex!important;align-items:center;justify-content:center;gap:10px}
.gal-it{margin:0;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel);display:flex;flex-direction:column}
.gal-v{position:relative;display:block;width:100%;aspect-ratio:4/3;border:0;padding:0;background:var(--raised);cursor:zoom-in;overflow:hidden}
.gal-v img{width:100%;height:100%;object-fit:cover;display:block}
.gal-sk{position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.35) 50%,transparent 70%) 0 0/220% 100%,rgba(128,138,158,.22);animation:galsk 1.2s linear infinite}
@keyframes galsk{0%{background-position:120% 0,0 0}100%{background-position:-120% 0,0 0}}
.gal-sp{position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.35)}
.gal-sp i{width:34px;height:34px;border-radius:50%;border:4px solid rgba(255,255,255,.4);border-top-color:#fff;animation:galrot .8s linear infinite}
@keyframes galrot{to{rotate:360deg}}
@media (prefers-reduced-motion:reduce){.gal-sk,.gal-sp i{animation:none}}
.gal-b{display:flex;align-items:center;gap:6px;padding:8px 8px 8px 11px}
.gal-tx{flex:1;min-width:0;font-size:13px;color:var(--ink);line-height:1.35}
.gal-tx small{display:block;color:var(--mut);font-size:12px}
.gal-tx small svg{width:12px;height:12px;vertical-align:-2px;margin-right:3px}
.gal-b .ico{flex:none}
.gal-vide{grid-column:1/-1;text-align:center;color:var(--mut);padding:40px 10px}
#mob .galm .chg{margin:12px 0 0}
#mob .galm .gal-info{color:var(--mut);font-size:15px;text-align:center;margin:12px 0 0}
.galm-z{margin:22px 0 0;border-top:1px solid var(--line);padding:14px 0 0}
.galm-z h3{margin:0;font-size:19px;color:var(--ink)}
.galm-z>p{margin:4px 0 0;font-size:14px;color:var(--mut)}
.galm-z .gal-flt{margin:10px 0 0}
#mob .galm-z .gal-flt button{margin:0;width:auto;font-size:15px;font-weight:600;padding:8px 15px;border:1px solid var(--line)!important;border-radius:999px;background:var(--panel)!important;color:var(--ink)!important}
#mob .galm-z .gal-flt button.on{background:var(--ink)!important;border-color:var(--ink)!important;color:var(--bg)!important}
.galm-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0 0}
#mob .galm-v{width:100%;margin:0;border-radius:0;aspect-ratio:1}
.galm-g .gal-tx{font-size:14px}
#mob .galm-g .galm-x{flex:none;width:42px;height:42px;display:grid;place-items:center;margin:0;padding:0;border:0;border-radius:10px;background:rgba(214,48,49,.12);color:#d63031}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  if (typeof MOB_IC !== 'undefined') MOB_IC.photo = '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>';
  if (typeof MOB_IC !== 'undefined' && !MOB_IC.lock) MOB_IC.lock = '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>';

  // Animation « des images sont en cours de chargement » (galerie, Images → PDF, téléphone)
  window.chargeur = (titre, fait, n) => '<div class="chg" role="status"><span class="chg-ic" aria-hidden="true"><i></i><i></i><i></i></span><span class="chg-tx"><b>' + esc(titre) + '</b><span class="chg-bar' + (n ? '' : ' ind') + '"><b' + (n ? ' style="width:' + Math.max(4, Math.round(100 * fait / n)) + '%"' : '') + '></b></span></span></div>';
  const poser = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } };   // ne pas relancer l'animation pour rien
  window.chargeurPoser = poser;

  // ---------------------------------------------------------------- Compression (sur l'appareil, avant l'envoi)
  const dessine = (img, max) => {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  };
  async function preparer(file) {
    const b = await createImageBitmap(file);
    const plein = dessine(b, 1600), u = plein.toDataURL('image/jpeg', 0.8), mini = dessine(plein, 360);
    let t = mini.toDataURL('image/jpeg', 0.7);
    if (t.length > 44000) t = mini.toDataURL('image/jpeg', 0.5);
    if (t.length > 44000) t = dessine(mini, 240).toDataURL('image/jpeg', 0.6);
    try { b.close(); } catch (e) {}
    return { b64: u.slice(u.indexOf(',') + 1), thumb: t };
  }

  // ---------------------------------------------------------------- PC : Outils › Galerie photos
  const G = { items: null, mini: {}, plein: {}, suppr: new Set(), lot: null, ko: false, host: null, t: null, busy: false, filtre: 'tout', ouvre: '', qui: '' };
  const HORLOGE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const reste = le => { const j = Math.ceil((new Date(le).getTime() + DUREE - Date.now()) / 86400000); return j <= 1 ? 'supprimée aujourd’hui ou demain' : 'supprimée dans ' + j + ' jours'; };
  const quand = le => { const d = new Date(le), n = new Date(), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === n.toDateString() ? 'aujourd’hui ' + h : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + h; };
  const nomFichier = x => String(x.nom || 'photo.jpg');
  // changement de compte ou d'agence : on repart de zéro
  const compte = () => {
    const qui = String((ME && ME.email) || '') + '|' + String((ME && ME.agence) || '');
    if (G.qui !== qui) { G.qui = qui; G.items = null; G.mini = {}; G.plein = {}; G.suppr = new Set(); G.lot = null; G.ko = false; }
  };
  // photos encore là : ni supprimées à l'instant, ni vieilles de plus d'une semaine
  const vivantes = () => (G.items || []).filter(x => !G.suppr.has(x.id) && new Date(x.le).getTime() + DUREE > Date.now());
  // lit la galerie du serveur (commun PC et téléphone) et dit dans combien de temps relire
  async function lire() {
    const qui = G.qui;
    const r = await apiRaw('gal_poll', { have: Object.keys(G.mini) });
    if (qui !== G.qui) return { delai: 500, neuves: 0 };
    const avant = G.items ? new Set(G.items.map(x => x.id)) : null;
    r.items.forEach(x => { if (x.thumb !== undefined) { G.mini[x.id] = /^data:image\//.test(x.thumb) ? x.thumb : ''; delete x.thumb; } });
    G.items = r.items; G.lot = r.lot || null; G.ko = false;
    return { neuves: avant ? r.items.filter(x => !avant.has(x.id)).length : 0, delai: r.items.some(x => G.mini[x.id] === undefined) ? 150 : G.lot ? 2000 : 20000 };
  }
  async function supprimer(x, redessiner) {
    if (!(await ask('Supprimer cette photo ?', 'Elle disparaît de la galerie, sur le PC et sur le téléphone.', 'Supprimer'))) return;
    G.suppr.add(x.id); delete G.plein[x.id]; redessiner();
    try { await api('gal_del', { ids: [x.id] }); } catch (er) { G.suppr.delete(x.id); toast('Suppression impossible : ' + er.message); redessiner(); }
  }

  window.galInit = host => {
    if (!host) return;
    compte();
    G.host = host; G.lot = null; G.ouvre = '';
    host.innerHTML = '<div class="gal"><div class="gal-warn">' + HORLOGE + '<span>Les photos sont <b>supprimées automatiquement une semaine</b> après leur envoi. Télécharge celles que tu veux garder.</span></div>'
      + '<div class="gal-top"><span class="gal-how">Depuis ton téléphone : Watson › Plus › Galerie photos. Elles arrivent ici toutes seules.</span><div class="gal-flt" id="galFlt"></div></div>'
      + '<div id="galLd"></div><div class="gal-grid" id="galGrid"></div></div>';
    host.onclick = clic;
    draw(); tick(true);
  };

  function draw() {
    const h = G.host; if (!h || !h.isConnected) return;
    const L = vivantes(), miens = L.filter(x => x.mien).length, attente = L.filter(x => G.mini[x.id] === undefined).length;
    let ld = '';
    if (G.items === null) ld = G.ko ? '' : chargeur('Chargement de la galerie…');
    else if (G.lot) ld = chargeur('Images en cours d’envoi depuis ton téléphone : ' + G.lot.fait + ' sur ' + G.lot.n, G.lot.fait, G.lot.n);
    else if (attente) ld = chargeur('Chargement de ' + attente + ' image' + (attente > 1 ? 's' : '') + '…', L.length - attente, L.length);
    poser(h.querySelector('#galLd'), ld);
    poser(h.querySelector('#galFlt'), miens && miens < L.length ? '<button data-a="flt" data-v="tout" class="' + (G.filtre === 'tout' ? 'on' : '') + '">Toutes (' + L.length + ')</button><button data-a="flt" data-v="moi" class="' + (G.filtre === 'moi' ? 'on' : '') + '">Les miennes (' + miens + ')</button>' : '');
    const V = L.filter(x => G.filtre !== 'moi' || x.mien || !miens);
    const cases = V.map(x => {
      const m = G.mini[x.id];
      return '<figure class="gal-it" data-id="' + esc(x.id) + '"><button type="button" class="gal-v" data-a="voir" aria-label="Voir la photo">' + (m ? '<img src="' + m + '" alt="Photo">' : m === '' ? '' : '<span class="gal-sk"></span>') + (G.ouvre === x.id ? '<span class="gal-sp"><i></i></span>' : '') + '</button>'
        + '<figcaption class="gal-b"><span class="gal-tx">' + esc(x.mien ? 'Moi' : x.prenom || 'Collègue') + ' · ' + esc(quand(x.le)) + '<small>' + (x.vis === 'prive' ? IC.lock + 'Privé · ' : '') + esc(reste(x.le)) + '</small></span>'
        + '<button type="button" class="ico sm" data-a="dl" title="Télécharger" aria-label="Télécharger">' + IC.download + '</button>'
        + (x.mien ? '<button type="button" class="ico sm" data-a="del" title="Supprimer" aria-label="Supprimer">' + IC.trash + '</button>' : '') + '</figcaption></figure>';
    }).join('');
    poser(h.querySelector('#galGrid'), G.items === null ? (G.ko ? '<div class="gal-vide">Connexion impossible pour l’instant. Nouvel essai dans quelques secondes.</div>' : '<figure class="gal-it"><span class="gal-v"><span class="gal-sk"></span></span><figcaption class="gal-b"><span class="gal-tx">&nbsp;<small>&nbsp;</small></span></figcaption></figure>'.repeat(4))
      : cases || '<div class="gal-vide">Aucune photo pour l’instant.</div>');
  }

  async function tick(tout_de_suite) {
    clearTimeout(G.t);
    const h = G.host;
    if (!h || !h.isConnected || (typeof MOB !== 'undefined' && MOB.on)) return;
    let delai = 5000;
    if (!G.busy && (tout_de_suite || (!document.hidden && !(window.dortEncore && window.dortEncore(G.vuLe))))) {
      G.busy = true; G.vuLe = Date.now();
      try {
        const r = await lire();
        delai = r.delai;
        if (r.neuves) toast(r.neuves + ' nouvelle' + (r.neuves > 1 ? 's' : '') + ' photo' + (r.neuves > 1 ? 's' : ''));
      } catch (e) { G.ko = true; delai = 8000; }
      finally { G.busy = false; draw(); }
    }
    clearTimeout(G.t); G.t = setTimeout(tick, delai);
  }

  async function plein(x) {
    if (!G.plein[x.id]) { const o = await apiRaw('gal_get', { id: x.id }); G.plein[x.id] = 'data:' + (o.mime || 'image/jpeg') + ';base64,' + o.b64; }
    return G.plein[x.id];
  }

  async function clic(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'flt') { G.filtre = b.dataset.v; return draw(); }
    const fig = b.closest('.gal-it'); if (!fig) return;
    const x = (G.items || []).find(y => y.id === fig.dataset.id); if (!x) return;
    if (a === 'del') return supprimer(x, draw);
    if (G.ouvre) return;
    G.ouvre = x.id; draw();
    try {
      const src = await plein(x);
      if (a === 'voir') viewImg(src, nomFichier(x));
      else { const l = document.createElement('a'); l.href = URL.createObjectURL(await (await fetch(src)).blob()); l.download = nomFichier(x); document.body.appendChild(l); l.click(); setTimeout(() => { URL.revokeObjectURL(l.href); l.remove(); }, 1500); }
    } catch (er) { toast('Photo indisponible : ' + er.message); }
    G.ouvre = ''; draw();
  }

  // ---------------------------------------------------------------- Téléphone : Plus › Galerie photos
  const M = { l: [], busy: false, fait: 0, n: 0, msg: '' };
  window.galMobBusy = () => M.busy;
  const surGalerie = () => typeof MOB !== 'undefined' && MOB.on && MOB.view === 'gal';
  let inlineMob = '', mt = null, mvu = 0;

  // les photos de la galerie, sous les boutons d'envoi
  function zoneMob() {
    const L = vivantes(), miens = L.filter(x => x.mien).length, attente = L.filter(x => G.mini[x.id] === undefined).length;
    let h = '<h3>Dans la galerie' + (G.items === null ? '' : ' (' + L.length + ')') + '</h3><p>Supprimées automatiquement une semaine après l’envoi. Touche une photo pour l’agrandir ou la télécharger.</p>';
    if (G.items === null) return h + (G.ko ? '<p class="gal-info">Connexion impossible pour l’instant. Nouvel essai dans quelques secondes.</p>' : chargeur('Chargement de la galerie…'));
    if (attente) h += chargeur('Chargement de ' + attente + ' image' + (attente > 1 ? 's' : '') + '…', L.length - attente, L.length);
    if (miens && miens < L.length) h += '<div class="gal-flt"><button type="button" data-a="gal-flt" data-v="tout" class="' + (G.filtre === 'tout' ? 'on' : '') + '">Toutes (' + L.length + ')</button><button type="button" data-a="gal-flt" data-v="moi" class="' + (G.filtre === 'moi' ? 'on' : '') + '">Les miennes (' + miens + ')</button></div>';
    const V = L.filter(x => G.filtre !== 'moi' || x.mien || !miens);
    if (!V.length) return h + '<p class="gal-info">Aucune photo pour l’instant.</p>';
    return h + '<div class="galm-g">' + V.map(x => {
      const m = G.mini[x.id];
      return '<figure class="gal-it" data-id="' + esc(x.id) + '"><button type="button" class="gal-v galm-v" data-a="gal-voir" data-id="' + esc(x.id) + '" aria-label="Voir la photo">' + (m ? '<img src="' + m + '" alt="Photo">' : m === '' ? '' : '<span class="gal-sk"></span>') + (G.ouvre === x.id ? '<span class="gal-sp"><i></i></span>' : '') + '</button>'
        + '<figcaption class="gal-b"><span class="gal-tx">' + esc(x.mien ? 'Moi' : x.prenom || 'Collègue') + '<small>' + esc(quand(x.le)) + '</small><small>' + (x.vis === 'prive' ? IC.lock + 'Privé · ' : '') + esc(reste(x.le)) + '</small></span>'
        + (x.mien ? '<button type="button" class="galm-x" data-a="gal-sup" data-id="' + esc(x.id) + '" aria-label="Supprimer">' + mi('trash', 24) + '</button>' : '') + '</figcaption></figure>';
    }).join('') + '</div>';
  }
  function majMob() {
    const z = surGalerie() && document.getElementById('galMZ'); if (!z) return;
    if (z._h === undefined) z._h = inlineMob;
    poser(z, zoneMob());
  }
  async function tickMob() {
    clearTimeout(mt); mt = null;
    if (!surGalerie()) return;
    let delai = 5000;
    if (!G.busy && !document.hidden && !(window.dortEncore && window.dortEncore(mvu))) {
      G.busy = true; mvu = Date.now();
      try { delai = (await lire()).delai; } catch (e) { G.ko = true; delai = 8000; } finally { G.busy = false; }
      majMob();
    }
    clearTimeout(mt); mt = surGalerie() ? setTimeout(tickMob, delai) : null;
  }
  const veilleMob = () => { if (!G.busy && (!mt || Date.now() - mvu > 21000)) { clearTimeout(mt); mt = setTimeout(tickMob, 0); } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && surGalerie()) tickMob(); });

  async function voirMob(x) {
    if (G.ouvre) return;
    G.ouvre = x.id; majMob();
    try { viewImg(await plein(x), nomFichier(x)); } catch (er) { toast('Photo indisponible : ' + er.message); }
    G.ouvre = ''; majMob();
  }

  window.galMob = () => {
    compte(); veilleMob();
    inlineMob = zoneMob();
    const n = M.l.length, busy = M.busy;
    return mobHead('Galerie photos', true) + '<div class="mbody mph galm">'
      + '<div class="mphb"><button class="mgo" data-a="gal-cam"' + (busy ? ' disabled' : '') + '>' + mi('photo', 30) + 'Photo</button><button class="mgo mph2" data-a="gal-lib"' + (busy ? ' disabled' : '') + '>' + mi('img', 30) + 'Galerie</button></div>'
      + '<input type="file" id="galC" accept="image/*" capture="environment" hidden><input type="file" id="galG" accept="image/*" multiple hidden>'
      + (busy ? chargeur('Images en cours d’envoi : ' + M.fait + ' sur ' + M.n, M.fait, M.n) : '')
      + (n ? '<div class="mphl">' + M.l.map((p, i) => '<div class="mphi"><img src="' + p.thumb + '" alt=""><b>' + (i + 1) + '</b>' + (busy ? '' : '<button data-a="gal-del" data-i="' + i + '" aria-label="Retirer">' + mi('x', 24) + '</button>') + '</div>').join('') + '</div>'
        : busy ? '' : '<p class="gal-info">Prends une ou plusieurs photos, puis choisis comment les envoyer.</p>')
      + (n && !busy ? '<button class="mgo" data-a="gal-env" data-v="agence">' + mi('monitor', 30) + 'Envoyer en partagé (' + n + ')</button><button class="mgo mph2" data-a="gal-env" data-v="prive">' + mi('lock', 30) + 'Envoyer en privé (' + n + ')</button><p class="gal-info">Partagé : visible par l’agence. Privé : par toi seul.</p>' : '')
      + '<div class="mphp">' + esc(M.msg) + '</div><div class="galm-z" id="galMZ">' + inlineMob + '</div></div>';
  };
  const redessine = () => { if (MOB.on && MOB.view === 'gal') mobRender(); };
  async function ajouter(files) {
    const l = [...(files || [])].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)); if (!l.length) return;
    M.msg = '';
    for (const f of l) {
      try { const b = await createImageBitmap(f); M.l.push({ file: f, thumb: dessine(b, 240).toDataURL('image/jpeg', 0.7) }); try { b.close(); } catch (e) {} }
      catch (e) { toast('Image illisible : ' + (f.name || 'photo')); }
    }
    redessine();
  }
  document.addEventListener('change', e => { const t = e.target; if (t && (t.id === 'galC' || t.id === 'galG')) { const f = [...t.files]; t.value = ''; ajouter(f); } });

  async function envoyer(vis) {
    if (M.busy || !M.l.length) return;
    const L = M.l.slice(), n = L.length, reste_ = [], d = new Date(), hm = String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0');
    let ok = 0, err = '';
    M.busy = true; M.fait = 0; M.n = n; M.msg = ''; redessine();
    await apiRaw('lot_photos', { k: 'gal', n }).catch(() => {});   // le PC affiche tout de suite que des images arrivent
    for (let i = 0; i < n; i++) {
      try {
        const p = await preparer(L[i].file);
        await api('gal_add', { name: 'Photo_' + itpToday() + '_' + hm + '_' + (i + 1) + '.jpg', mime: 'image/jpeg', b64: p.b64, thumb: p.thumb, vis });
        ok++;
      } catch (e) { reste_.push(L[i]); err = e.message; }
      M.fait = i + 1; redessine();
    }
    apiRaw('lot_photos', { k: 'gal', n: 0 }).catch(() => {});
    M.busy = false; M.l = reste_;
    M.msg = reste_.length ? reste_.length + ' photo(s) non envoyée(s) : ' + (err || 'erreur') : '';
    if (ok) mobOk(ok + ' envoyée' + (ok > 1 ? 's' : ''));
    redessine();
    if (ok) tickMob();
  }

  window.galMobClick = (a, d) => {
    if (a === 'gal-flt') { G.filtre = d.v; return majMob(); }
    if (a === 'gal-voir' || a === 'gal-sup') {
      const x = (G.items || []).find(y => y.id === d.id); if (!x) return;
      return a === 'gal-voir' ? voirMob(x) : supprimer(x, majMob);
    }
    if (a === 'gal-cam' || a === 'gal-lib') { const i = document.getElementById(a === 'gal-cam' ? 'galC' : 'galG'); if (i) i.click(); }
    else if (a === 'gal-del') { if (M.busy) return; M.l.splice(+d.i, 1); redessine(); }
    else if (a === 'gal-env') envoyer(d.v);
  };
  window.addEventListener('beforeunload', e => { if (M.busy) { e.preventDefault(); e.returnValue = ''; } });
})();
