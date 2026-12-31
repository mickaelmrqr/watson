/* v4.450 — Cloud Watson : déposer un fichier et le reprendre sur un autre appareil ou un autre compte.
   Pour qui : choisi à chaque dépôt (moi seul, une personne de l'agence, toute l'agence). Effacé une semaine après.
   PC : Outils › Cloud Watson. Téléphone : Plus › Cloud Watson. Le serveur vérifie qui a le droit de lire chaque fichier. */
(function () {
  'use strict';
  const JOURS = 7, DUREE = JOURS * 86400000, MAXI = 8 * 1048576;
  const HORLOGE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const NUAGE = '<path d="M7 19h10a4.5 4.5 0 0 0 .6-8.96A6 6 0 0 0 6 9.5 4.75 4.75 0 0 0 7 19z"/>';
  if (typeof MOB_IC !== 'undefined') MOB_IC.cloud = NUAGE;

  const S = {};
  function vide(qui) { Object.assign(S, {qui: qui || '', items: null, gens: [], choisis: [], pour: '', dest: '', busy: false, fait: 0, n: 0, msg: '', ko: false, filtre: 'tout', ouvre: '', suppr: new Set(), lu: 0, lecture: false}); }
  vide();
  let H = null, minuteur = null;

  const mob = () => !!(H && H.closest('#mob'));
  const moi = () => String((ME && ME.email) || '').toLowerCase();
  const qui = () => moi() + '|' + String((ME && ME.agence) || '');
  const taille = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const ext = nom => { const m = /\.([a-z0-9]{1,5})$/i.exec(nom || ''); return m ? m[1].toUpperCase() : 'DOC'; };
  const prenom = e => { e = String(e || '').toLowerCase(); if (e === moi()) return 'Moi'; try { const n = String(who(e) || ''); return n.includes('@') ? n.split('@')[0] : n || 'Collègue'; } catch (x) { return 'Collègue'; } };
  // personnes de l’agence ouverte (le serveur donne la liste)
  const collegues = () => S.gens.map(g => ({e: g.e, n: g.n || prenom(g.e)})).sort((a, b) => a.n.localeCompare(b.n, 'fr'));
  const quand = le => { const d = new Date(le), n = new Date(), h = d.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}); return d.toDateString() === n.toDateString() ? 'aujourd’hui ' + h : d.toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit'}) + ' ' + h; };
  const reste = le => { const j = Math.ceil((new Date(le).getTime() + DUREE - Date.now()) / 86400000); return j <= 1 ? 'effacé aujourd’hui ou demain' : 'effacé dans ' + j + ' jours'; };
  const pourTexte = x => x.pour === 'agence' ? 'toute l’agence' : x.pour === 'moi' ? 'moi seul' : prenom(x.pour) === 'Moi' ? 'moi' : prenom(x.pour);
  const vivants = () => (S.items || []).filter(x => !S.suppr.has(x.id) && new Date(x.le).getTime() + DUREE > Date.now());
  const mien = x => String(x.de || '').toLowerCase() === moi();

  // ------------------------------------------------------------ lecture de la liste
  async function lire(annoncer) {
    if (S.lecture) return;
    S.lecture = true; const q = S.qui, gens = JSON.stringify(S.gens);
    try {
      const r = await apiRaw('cld_list', {});
      if (q !== S.qui) return;
      const avant = S.items ? new Set(S.items.map(x => x.id)) : null;
      S.items = r.items || []; S.gens = r.gens || []; S.ko = false; S.lu = Date.now();
      if (annoncer && avant) {
        const neufs = S.items.filter(x => !avant.has(x.id) && !mien(x));
        if (neufs.length) toast(neufs.length > 1 ? neufs.length + ' nouveaux fichiers dans Cloud Watson' : 'Nouveau fichier de ' + prenom(neufs[0].de));
      }
    } catch (e) { if (q === S.qui) S.ko = true; }
    finally { S.lecture = false; liste(); }
    if (q === S.qui && JSON.stringify(S.gens) !== gens) depot();      // la liste des personnes est arrivée ou a changé
  }
  function veille() {
    clearTimeout(minuteur);
    if (!H || !H.isConnected) return;
    minuteur = setTimeout(async () => { if (H && H.isConnected && !document.hidden && !(window.dortEncore && window.dortEncore(S.lu))) await lire(true); veille(); }, S.ko ? 8000 : 20000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && H && H.isConnected && Date.now() - S.lu > 5000) lire(true); });

  // ------------------------------------------------------------ choisir et envoyer
  function ajouter(files) {
    let gros = '';
    for (const f of files || []) {
      if (!f.size) continue;
      if (f.size > MAXI) { gros = f.name; continue; }
      if (!S.choisis.some(x => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) S.choisis.push(f);
    }
    if (gros) toast('« ' + gros + ' » dépasse 8 Mo : il n’est pas ajouté');
    S.msg = ''; depot();
  }
  const enB64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).slice(String(r.result).indexOf(',') + 1)); r.onerror = () => ko(new Error('fichier illisible')); r.readAsDataURL(f); });
  const pour = () => S.pour === 'un' ? S.dest : S.pour;          // 'moi', 'agence' ou l'adresse de la personne
  async function envoyer() {
    if (S.busy || !S.choisis.length || !pour()) return;
    const L = S.choisis.slice(), pq = pour(), q = S.qui, rates = [];
    let ok = 0, err = '';
    S.busy = true; S.fait = 0; S.n = L.length; S.msg = ''; depot();
    for (const f of L) {
      try { await api('cld_add', {name: f.name || 'fichier', mime: f.type || 'application/octet-stream', b64: await enB64(f), pour: pq}); ok++; }
      catch (e) { rates.push(f); err = e.message; }
      if (q !== S.qui) return;
      S.fait++; depot();
    }
    S.busy = false; S.choisis = rates;
    S.msg = rates.length ? rates.length + ' fichier' + (rates.length > 1 ? 's' : '') + ' non envoyé' + (rates.length > 1 ? 's' : '') + ' : ' + (err || 'erreur') : '✓ ' + ok + ' fichier' + (ok > 1 ? 's déposés' : ' déposé');
    if (!rates.length) { S.pour = ''; S.dest = ''; }            // le choix « pour qui » se refait à chaque dépôt
    if (ok && !rates.length && mob() && typeof mobOk === 'function') mobOk(ok > 1 ? ok + ' déposés' : 'Déposé');
    depot();
    if (ok) lire(false);
  }

  async function telecharger(x) {
    if (S.ouvre) return;
    S.ouvre = x.id; liste();
    try {
      const o = await apiRaw('cld_get', {id: x.id});
      const bin = atob(o.b64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([u], {type: o.mime || 'application/octet-stream'})), a = document.createElement('a');
      a.href = url; a.download = String(x.nom || 'fichier').replace(/[\\/:*?"<>|]+/g, '_'); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 180000);
    } catch (e) { toast('Fichier indisponible : ' + e.message); }
    S.ouvre = ''; liste();
  }
  async function supprimer(x) {
    if (!(await ask('Supprimer ce fichier ?', '« ' + x.nom + ' » disparaît de Cloud Watson pour tout le monde.', 'Supprimer'))) return;
    S.suppr.add(x.id); liste();
    try { await api('cld_del', {ids: [x.id]}); } catch (e) { S.suppr.delete(x.id); toast('Suppression impossible : ' + e.message); liste(); }
  }

  // ------------------------------------------------------------ page
  const choix = (v, txt) => '<button type="button" class="s' + (S.pour === v ? ' on' : '') + '" data-c="pour" data-v="' + v + '" aria-pressed="' + (S.pour === v) + '"' + (S.busy ? ' disabled' : '') + '>' + txt + '</button>';
  function depot() {                                            // colonne « déposer » : fichiers choisis, pour qui, bouton
    const z = H && H.querySelector('#cldDep'); if (!z) return;
    const m = mob(), L = collegues();
    if (S.pour === 'un' && !L.some(p => p.e === S.dest)) S.dest = '';
    const fichiers = S.choisis.map((f, i) => '<li><div class="mrgico">' + esc(ext(f.name)) + '</div><div class="cld-tx"><b>' + esc(f.name) + '</b><span class="itpn">' + taille(f.size) + '</span></div>'
      + (S.busy ? '' : '<button type="button" class="ico sm" data-c="retirer" data-i="' + i + '" aria-label="Retirer ' + esc(f.name) + '" title="Retirer">' + IC.close + '</button>') + '</li>').join('');
    z.innerHTML = '<section class="itxc"><h4><i>1</i>Fichiers à déposer</h4>'
      + '<div class="itpdz" data-c="choisir" tabindex="0" role="button"><b>' + (S.choisis.length ? 'Ajouter un fichier' : 'Choisir un fichier') + '</b><small>' + (m ? 'depuis ton téléphone' : 'ou glisse-le ici') + ' · 8 Mo au plus</small></div>'
      + (fichiers ? '<ul class="cld-l">' + fichiers + '</ul>' : '') + '</section>'
      + '<section class="itxc"><h4><i>2</i>Pour qui ?</h4><div class="cld-pq">' + choix('moi', 'Moi seul') + choix('un', 'Une personne') + choix('agence', 'Toute l’agence') + '</div>'
      + (S.pour === 'un' ? '<select id="cldDest" aria-label="Choisir la personne"' + (S.busy ? ' disabled' : '') + '><option value="">Choisir la personne…</option>' + L.map(p => '<option value="' + esc(p.e) + '"' + (p.e === S.dest ? ' selected' : '') + '>' + esc(p.n) + '</option>').join('') + '</select>' : '')
      + '<div class="itpn">' + (S.pour === 'moi' ? 'Visible par toi seul, sur tous tes appareils.' : S.pour === 'agence' ? 'Visible par toute l’agence.' : S.pour === 'un' ? 'Visible par toi et par cette personne seulement.' : 'À choisir à chaque dépôt.') + '</div></section>'
      + (S.busy ? chargeur('Envoi en cours : ' + Math.min(S.fait + 1, S.n) + ' sur ' + S.n, S.fait, S.n) : '')
      + '<div class="itxrow"><button type="button" class="' + (m ? 'mgo' : 'p') + '" data-c="envoyer"' + (S.busy || !S.choisis.length || !pour() ? ' disabled' : '') + '>Déposer' + (S.choisis.length > 1 ? ' (' + S.choisis.length + ')' : '') + '</button></div>'
      + '<span class="itpn" aria-live="polite">' + esc(S.msg) + '</span>';
  }
  function liste() {                                            // les fichiers déjà dans Cloud Watson
    const z = H && H.querySelector('#cldList'); if (!z) return;
    const L = vivants(), recus = L.filter(x => !mien(x)).length;
    if (!recus && S.filtre === 'recus') S.filtre = 'tout';
    const V = L.filter(x => S.filtre === 'tout' || (S.filtre === 'recus' ? !mien(x) : mien(x))).sort((a, b) => String(b.le).localeCompare(String(a.le)));
    const f = (v, t) => '<button type="button" data-c="filtre" data-v="' + v + '" class="s' + (S.filtre === v ? ' on' : '') + '" aria-pressed="' + (S.filtre === v) + '">' + t + '</button>';
    const cases = V.map(x => '<li data-id="' + esc(x.id) + '"><div class="mrgico">' + esc(ext(x.nom)) + '</div><div class="cld-tx"><b>' + esc(x.nom) + '</b>'
      + '<span class="itpn">' + esc(mien(x) ? 'Pour ' + pourTexte(x) : 'De ' + prenom(x.de) + (x.pour === 'agence' ? ', pour l’agence' : ', pour toi')) + '</span>'
      + '<span class="itpn">' + taille(x.taille || 0) + ' · ' + esc(quand(x.le)) + ' · ' + esc(reste(x.le)) + '</span></div>'
      + '<div class="cld-act"><button type="button" class="ico sm" data-c="dl" aria-label="Télécharger ' + esc(x.nom) + '" title="Télécharger"' + (S.ouvre ? ' disabled' : '') + '>' + (S.ouvre === x.id ? '<i class="cld-sp"></i>' : IC.download) + '</button>'
      + (mien(x) ? '<button type="button" class="ico sm" data-c="sup" aria-label="Supprimer ' + esc(x.nom) + '" title="Supprimer">' + IC.trash + '</button>' : '') + '</div></li>').join('');
    z.innerHTML = '<h4>Dans Cloud Watson' + (S.items === null ? '' : ' <span>' + L.length + (L.length > 1 ? ' fichiers' : ' fichier') + '</span>') + '</h4>'
      + (recus && recus < L.length ? '<div class="cld-flt">' + f('tout', 'Tout') + f('recus', 'Reçus') + f('miens', 'Déposés par moi') + '</div>' : '')
      + (S.items === null ? (S.ko ? '<p class="itpn">Connexion impossible pour l’instant. Nouvel essai dans quelques secondes.</p>' : chargeur('Chargement de Cloud Watson…'))
        : cases ? '<ul class="cld-l">' + cases + '</ul>' : '<p class="itpn">Aucun fichier pour l’instant.</p>');
  }
  function page() {
    const m = mob();
    const avis = '<div class="gal-warn">' + HORLOGE + '<span>Les fichiers sont <b>effacés automatiquement une semaine</b> après leur dépôt. Garde une copie de ce qui compte.</span></div>';
    const dep = '<div id="cldDep" class="' + (m ? 'cld-col' : 'itx-c1') + '"></div>', lst = '<section id="cldList" class="itxc"></section>';
    H.innerHTML = '<div class="cld">' + avis + '<input type="file" id="cldIn" multiple hidden>' + (m ? '<div class="cld-col">' + dep + lst + '</div>' : '<div class="itp2">' + dep + '<div class="itx-c2">' + lst + '</div></div>') + '</div>';
    depot(); liste();
  }

  // ------------------------------------------------------------ branchement
  function clic(e) {
    const b = e.target.closest('[data-c]'); if (!b || b.disabled) return;
    const a = b.dataset.c;
    if (a === 'choisir') { if (S.busy) return; const i = H.querySelector('#cldIn'); i.value = ''; return i.click(); }
    if (a === 'retirer') { S.choisis.splice(+b.dataset.i, 1); return depot(); }
    if (a === 'pour') { S.pour = b.dataset.v; S.msg = ''; return depot(); }
    if (a === 'envoyer') return envoyer();
    if (a === 'filtre') { S.filtre = b.dataset.v; return liste(); }
    const li = b.closest('li[data-id]'); if (!li) return;
    const x = (S.items || []).find(y => y.id === li.dataset.id); if (!x) return;
    return a === 'dl' ? telecharger(x) : supprimer(x);
  }

  window.cldInit = host => {
    if (!host || typeof ME === 'undefined' || !ME) return;
    if (S.qui !== qui()) vide(qui());                           // changement de compte ou d'agence : on repart de zéro
    H = host; S.msg = '';
    if (!host.dataset.cld) {
      host.dataset.cld = '1';
      host.addEventListener('click', clic);
      host.addEventListener('change', e => {
        if (e.target.id === 'cldIn') { const l = [...e.target.files]; e.target.value = ''; ajouter(l); }
        else if (e.target.id === 'cldDest') { S.dest = e.target.value; depot(); }
      });
      host.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.itpdz')) { e.preventDefault(); e.target.click(); } });
      const fichiers = e => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files');
      host.addEventListener('dragover', e => { if (fichiers(e)) { e.preventDefault(); const z = host.querySelector('.itpdz'); if (z) z.classList.add('ov'); } });
      host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) { const z = host.querySelector('.itpdz'); if (z) z.classList.remove('ov'); } });
      host.addEventListener('drop', e => { if (!fichiers(e)) return; e.preventDefault(); const z = host.querySelector('.itpdz'); if (z) z.classList.remove('ov'); if (!S.busy) ajouter([...e.dataTransfer.files]); });
    }
    page(); lire(false); veille();
  };
  window.cldMob = () => mobHead('Cloud Watson', true) + '<div class="mbody mph"><div id="cldBox"></div></div>';
  window.addEventListener('beforeunload', e => { if (S.busy) { e.preventDefault(); e.returnValue = ''; } });

  const st = document.createElement('style');                   // mise en place seulement : tailles et couleurs des boutons viennent de charte.css
  st.textContent = [
    '.cld .itp2{grid-template-columns:minmax(300px,420px) minmax(0,1fr);max-width:1400px}',
    '.cld #cldDep,.cld .cld-col{display:flex;flex-direction:column;gap:12px}',
    '.cld-pq{display:flex;gap:8px;flex-wrap:wrap}.cld-pq button{flex:1;min-width:max-content}',
    '.cld-flt{display:flex;gap:6px;flex-wrap:wrap}',
    '.cld select{width:100%}',
    '.cld-l{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}',
    '.cld-l li{display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--line);border-radius:12px;min-width:0}',
    '.cld-l .mrgico{width:46px;height:46px;font-size:11px}',
    '.cld-tx{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.35;overflow-wrap:anywhere}',
    '.cld-act{display:flex;gap:4px;flex:none}',
    '.cld-sp{width:18px;height:18px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--orange);animation:cldrot .8s linear infinite}',
    '@keyframes cldrot{to{rotate:360deg}}',
    '@media (prefers-reduced-motion:reduce){.cld-sp{animation:none}}',
    '@media (max-width:860px){.cld .itp2{grid-template-columns:1fr}}',
    'html[data-mob="1"] .cld-act{flex-direction:column}',
    'html[data-mob="1"] .cld-act .ico{width:44px;height:44px}'
  ].join('\n');
  document.head.appendChild(st);
})();
