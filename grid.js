// Page GRID (v4.397 ; 3 colonnes depuis la v4.443 ; fichiers joints depuis la v4.453) : liste partagée par agence. N° de GRID, demande, bordereaux (scan), photos avec légende, fichiers, état, dates, compte à rebours.
// Les alertes J-7, J-1 et Jour J au créateur sont envoyées par le serveur. Les GRID terminés restent affichés jusqu'à l'archivage.
(function () {
  'use strict';
  const PAGE = 'GRID';
  const ETATS = [['afaire', 'À faire'], ['encours', 'En cours'], ['termine', 'Terminé']];
  const MAXB = 200, MAXP = 40, MAXD = 20, DOC_MAX = 8 * 1048576;
  const INTERDITS = /\.(exe|msi|msp|bat|cmd|com|scr|pif|cpl|js|jse|vb|vbe|vbs|wsf|wsh|ps1|psm1|jar|apk|sh|reg|hta|lnk|dll)$/i;   // programmes et scripts refusés
  const PJ = ic('<path d="M21 11.5 12.6 20a5.5 5.5 0 0 1-7.8-7.8l8.8-8.8a3.7 3.7 0 0 1 5.2 5.2l-8.8 8.8a1.8 1.8 0 0 1-2.6-2.6l8.1-8.1"/>');
  IC.GRID = ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 9v12"/>');

  const S = {arch: false, data: [null, null], files: {}, err: '', seq: 0};
  const ok = () => !!(ME && ME.rights && ME.rights.GRID && !ME.rights.PARTENAIRE);
  const canW = () => (ME.rights.GRID === 'ecriture' || ME.rights.GRID === 'admin');
  const L = () => S.data[S.arch ? 1 : 0];
  const find = id => (S.data[0] && S.data[0].items.find(g => g.id === id)) || (S.data[1] && S.data[1].items.find(g => g.id === id));
  const newId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------------------------------------------------------- v4.446 : envois en arrière-plan
  // Chaque action s'affiche tout de suite, puis part dans la file d'envoi. Tant que le serveur n'a pas répondu,
  // elle est « rejouée » sur toute liste relue, pour qu'un dossier archivé ne réapparaisse pas entre-temps.
  const ATT = [];          // actions parties, pas encore confirmées
  const ENVOL = {};        // GRID dont les photos s'envoient encore
  const LOCAL = {};        // grandes images déjà sur cet appareil
  const rejouer = () => ATT.forEach(f => f());
  // range le GRID g dans la bonne liste (actifs ou archives) et l'ôte de l'autre
  const posee = (g, arch) => [0, 1].forEach(a => {
    const d = S.data[a]; if (!d) return;
    const i = d.items.findIndex(x => x.id === g.id);
    if (a === (arch ? 1 : 0)) { if (i < 0) d.items.push(g); else d.items[i] = g; } else if (i >= 0) d.items.splice(i, 1);
  });
  const otee = id => [0, 1].forEach(a => { if (S.data[a]) S.data[a].items = S.data[a].items.filter(x => x.id !== id); });
  function envoyer(demandes, appliquer, annuler, plus) {
    const o = plus || {}, fin = () => { const i = ATT.indexOf(appliquer); if (i >= 0) ATT.splice(i, 1); };
    ATT.push(appliquer); appliquer(); garde(0); garde(1); draw();
    let ko = false;
    enFond(demandes, o.bien, (e, n) => { ko = true; fin(); annuler(e, n); garde(0); garde(1); draw(); })
      .then(() => { fin(); if (!ko && o.fini) o.fini(); if (!ATT.length) reload(); });
  }

  // ---------------------------------------------------------- Numéros et dates
  const fsc = v => typeof isFsc === 'function' && isFsc(v);
  const wbOf = v => { const s = String(v == null ? '' : v).trim().toUpperCase(); return fsc(s) ? s : s.replace(/[^A-Z0-9]/g, ''); };
  const wbSplit = t => scanFix(String(t || '').toUpperCase()).split(/[\s,;]+/).map(wbOf).filter(Boolean);
  const wbHref = n => typeof wbUrl === 'function' ? wbUrl(n) : SHERLOC + encodeURIComponent(n);
  const today = () => absIso(new Date());
  const jour = j => new Date(+j.slice(0, 4), +j.slice(5, 7) - 1, +j.slice(8, 10), 12);
  const isDate = j => /^\d{4}-\d\d-\d\d$/.test(String(j || ''));
  const jfr = j => isDate(j) ? j.slice(8, 10) + '/' + j.slice(5, 7) + '/' + j.slice(0, 4) : '';
  const reste = g => isDate(g.fin) ? Math.round((jour(g.fin) - jour(today())) / 86400000) : null;
  const ouvre = d => d.getDay() !== 0 && d.getDay() !== 6 && !frHol(d.getFullYear())[absIso(d)];
  const envoi = (fin, n) => { let d = new Date(jour(fin).getTime() - n * 86400000); for (let i = 0; i < 20 && !ouvre(d); i++) d = new Date(d.getTime() - 86400000); return absIso(d); };
  function compte(g) {
    if (g.etat === 'termine') return '';   // v4.443 : la colonne et l'icône le disent déjà
    const r = reste(g); if (r === null) return '<div class="grdcd"></div>';
    const cls = r < 0 ? 'gcr' : r <= 1 ? 'gc1' : r <= 7 ? 'gc7' : '';
    const t = r < 0 ? '+' + (-r) : r === 0 ? 'Jour J' : 'J-' + r;
    const s = r < 0 ? (r === -1 ? 'jour de retard' : 'jours de retard') : r === 0 ? 'fin prévue' : (r === 1 ? 'jour restant' : 'jours restants');
    return '<div class="grdcd ' + cls + (r === 0 ? ' gc0' : '') + '" title="' + (r < 0 ? (-r) + ' ' + s : r === 0 ? 'Fin prévue aujourd’hui' : r + ' ' + s) + '"><b>' + t + '</b><small>' + s + '</small></div>';
  }
  function alertesTxt(fin) {
    if (!isDate(fin)) return 'Alertes au créateur à J-7, J-1 et Jour J.';
    const t = today(), l = [[7, 'J-7'], [1, 'J-1'], [0, 'Jour J']].map(([n, lab]) => ({lab, d: envoi(fin, n)})).filter(x => x.d >= t);
    return l.length ? 'Alertes au créateur : ' + l.map(x => x.lab + ' le ' + jfr(x.d).slice(0, 5)).join(' · ') + ' (veille travaillée si week-end ou férié).' : 'Aucune alerte à venir pour cette date.';
  }
  // v4.433 : À faire, puis En cours, puis Terminés ; dans chaque groupe, la date de fin la plus proche en premier
  const rgE = g => ({afaire: 0, encours: 1, termine: 2})[g.etat] ?? 0;
  const tri = l => l.slice().sort((a, b) => rgE(a) - rgE(b) || String(a.fin || '9').localeCompare(String(b.fin || '9')) || String(a.numero).localeCompare(String(b.numero), 'fr', {numeric: true}));

  // ---------------------------------------------------------- Lecture
  // v4.399 : comme les autres pages, la dernière copie gardée sur l'appareil s'affiche tout de suite, puis la liste est mise à jour
  function copie(a) {
    if (S.data[a]) return;
    try {
      const r = window.lcPeek && window.lcPeek('grid_list', {arch: !!a});
      if (r && Array.isArray(r.items)) { Object.assign(S.files, r.files || {}); S.data[a] = r; }
    } catch (e) {}
  }
  function garde(a) {
    const d = S.data[a]; if (!d) return;
    const files = {};
    d.items.forEach(g => (g.p || []).forEach(p => { if (S.files[p.i]) files[p.i] = S.files[p.i]; }));
    try { LC.put('grid_list|' + skey({arch: !!a}), '', Object.assign({}, d, {files})); } catch (e) {}
  }
  const busyL = [null, null];
  function load(arch) {   // une seule lecture à la fois par liste
    const a = arch ? 1 : 0;
    return busyL[a] || (busyL[a] = lire(arch).finally(() => { busyL[a] = null; }));
  }
  async function lire(arch) {
    const a = arch ? 1 : 0, seq = ++S.seq;
    try {
      const r = await api('grid_list', {arch: !!arch});
      Object.assign(S.files, r.files || {});
      S.data[a] = r; S.err = ''; rejouer(); garde(a);
    } catch (e) { if (seq === S.seq) S.err = e.message; }
    draw();
  }
  async function reload() { const a = S.arch ? 1 : 0; if (busyL[a]) await busyL[a]; return load(S.arch); }
  // v4.430 : même bascule « Actifs / Archives » que sur les autres pages
  const basc = () => bascule(S.arch).replace(/data-arch=/g, 'data-gr="toggle" data-arch=');
  const videMsg = () => S.arch ? 'Aucun GRID archivé' : 'Aucun GRID pour le moment';
  // message seul (vide, chargement, erreur) : toujours dans une carte
  // v4.439 (n 57) : la mise à jour a échoué alors qu'une liste est déjà affichée : le dire
  const avis = () => S.err && L() ? '<div class="grdavis" role="status"><span>Mise à jour impossible : cette liste n’est peut-être plus à jour.</span><button type="button" class="s" data-gr="retry">Réessayer</button></div>' : '';
  const vide = (titre, plus) => '<div class="grdvide"><span class="grdvi">' + IC.GRID + '</span><b>' + titre + '</b>' + (plus || '') + '</div>';
  const videListe = () => vide(videMsg(), S.arch ? '<p>Les GRID terminés que tu archives apparaissent ici.</p>' : canW() ? '<p>Ajoute un GRID pour suivre sa date de fin.</p>' : '');
  const attente = () => S.err ? vide('Impossible de charger', '<p>' + esc(S.err) + '</p><button type="button" class="s" data-gr="retry">Réessayer</button>') : vide('Chargement…');
  let vuNb = 0;
  function draw() {
    const tel = typeof MOB !== 'undefined' && MOB.on, nb = window.grdCompte ? window.grdCompte() : 0;
    if (tel) { if (MOB.view === 'grid' || (nb !== vuNb && (MOB.view === 'home' || MOB.view === 'more'))) mobRender(); vuNb = nb; return; }
    vuNb = nb; try { navBadges(); } catch (e) {}
    const box = document.getElementById('grdBody'); if (!box || cur !== PAGE) return;
    copie(S.arch ? 1 : 0);
    const d = L(), b = document.getElementById('grdArch');
    if (b) b.innerHTML = basc();
    if (!d) { box.innerHTML = attente(); return; }
    if (box.querySelector('.grdc.drg')) { S.apres = true; return; }   // une case est en train d'être glissée : on redessine après
    const l = tri(d.items), haut = [...box.querySelectorAll('.tdl')].map(x => x.scrollTop);
    box.innerHTML = avis() + (!l.length ? videListe() : S.arch ? arcListe(l, carte) : colonnes(l));
    if (haut.length) box.querySelectorAll('.tdl').forEach((x, i) => { x.scrollTop = haut[i] || 0; });
  }
  // v4.443 : 3 colonnes, comme les autres pages
  const COLS = [['afaire', 'À faire', 'a', 'l', 'Rien à faire'], ['encours', 'En cours', 'c', 'c', 'Rien en cours'], ['termine', 'Terminés', 'r', 'r', 'Rien de terminé']];
  const enCol = (l, k) => l.filter(g => ETATS[rang(g)][0] === k);
  const colonnes = l => '<div class="tdp" style="--tdn:3">' + COLS.map(([k, nom, ton, ico, rien]) => { const x = enCol(l, k); return '<section class="tdc" data-etat="' + k + '" aria-label="' + nom + '"><div class="tdch tete e-' + ton + '">' + tete(ico, x.length, nom) + '</div><div class="tdl">' + (x.map(carte).join('') || '<div class="empty">' + rien + '</div>') + '</div></section>'; }).join('') + '</div>';
  const colonnesTel = l => COLS.map(([k, nom, ton, ico]) => { const x = enCol(l, k); return x.length ? mobTete(nom, x.length, ton, ico) + x.map(carte).join('') : ''; }).join('');
  const wbCell = (g, max = 3) => g.b.slice(0, max).map(n => '<a class="grdw1" target="_blank" rel="noopener" href="' + esc(wbHref(n)) + '">' + esc(n) + '</a>').join('') + (g.b.length > max ? '<button type="button" class="grdplus" data-gr="open">+' + (g.b.length - max) + '</button>' : '');
  const thumb = i => { const f = S.files[i]; return f && f.thumb ? '<img alt="" draggable="false" src="data:image/jpeg;base64,' + f.thumb + '">' : IC.camera; };
  const phCell = (g, max = 3) => g.p.slice(0, max).map(p => '<button type="button" class="grdth" data-gr="ph" data-ph="' + esc(p.i) + '" title="' + esc(p.c || 'Voir la photo') + '">' + thumb(p.i) + (p.c ? '<small>' + esc(p.c) + '</small>' : '') + '</button>').join('') + (g.p.length > max ? '<button type="button" class="grdplus" data-gr="open">+' + (g.p.length - max) + '</button>' : '');
  const rang = g => Math.max(0, ETATS.findIndex(x => x[0] === g.etat));
  const CAL = ic('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>');
  const bouton = (g, gr, icone, txt) => '<button type="button" class="s grdarc" data-gr="' + gr + '" title="' + txt + '" aria-label="' + txt + ' (GRID ' + esc(g.numero) + ')"' + '>' + icone + '<span>' + txt + '</span></button>';
  // à droite de la case : la dernière personne, puis le bouton rond « Étape », comme sur les autres pages
  const boutonEtape = g => !canW() || g.archive ? '' : '<button type="button" class="s grdstp" data-gr="etape" title="Changer d\'étape" aria-label="Changer d\'étape (GRID ' + esc(g.numero) + ')"' + '>' + IC.step + '</button>';
  const ranger = g => !canW() ? '' : g.archive ? bouton(g, 'unarch', IC.unarchive, 'Désarchiver') : g.etat === 'termine' ? bouton(g, 'arch', IC.archive, 'Archiver') : '';
  // v4.400 : sur téléphone, photo et scan directement depuis la carte
  const rapide = g => !(typeof MOB !== 'undefined' && MOB.on) || !canW() || g.archive ? '' : '<div class="grdqa"><button type="button" data-gr="qphoto">' + IC.camera + 'Photo</button><button type="button" data-gr="qscan">' + IC.scan + 'Scanner</button></div>';
  // case en alerte : orange à J-1 et au Jour J, rouge en retard (voir charte.css)
  const alerte = g => { const r = g.etat === 'termine' || g.archive ? null : reste(g); return r === null ? '' : r < 0 ? ' al-late' : r <= 1 ? ' al-warn' : ''; };
  const glisse = g => canW() && !g.archive && !(typeof MOB !== 'undefined' && MOB.on);
  const carte = g => '<div class="grdc rl-' + ({afaire: 'a', encours: 'c', termine: 'r'}[g.etat] || 'c') + alerte(g) + '" data-id="' + esc(g.id) + '" data-st="' + g.etat + '"' + (glisse(g) ? ' draggable="true"' : '') + '><span class="rail" title="' + ETATS[rang(g)][1] + '">' + stIc({afaire: 'A_FAIRE', encours: 'EN_COURS', termine: 'TERMINE'}[g.etat]) + '</span>' + compte(g) +
    '<div class="grdcm"><div class="grdct"><button type="button" class="grdnum" data-gr="open" title="Ouvrir la fiche">GRID ' + esc(g.numero) + '</button><span class="grddt">' + CAL + '<span>' + jfr(g.debut) + ' <span>→ ' + jfr(g.fin) + '</span></span></span>' + ((g.d || []).length ? '<span class="grdpj" title="' + g.d.length + (g.d.length > 1 ? ' fichiers joints' : ' fichier joint') + '">' + PJ + g.d.length + '</span>' : '') + '</div>' +
    (g.demande ? '<p title="' + esc(g.demande) + '">' + esc(g.demande) + '</p>' : '') +
    (g.b.length || g.p.length ? '<div class="grdcx">' + (g.p.length ? '<div class="gph">' + phCell(g, 4) + '</div>' : '') + (g.b.length ? '<div class="gwb">' + wbCell(g, 4) + '</div>' : '') + '</div>' : '') + ranger(g) + '</div>' +
    '<div class="grdcs">' + (typeof dernAv === 'function' ? dernAv(dernQui(g), 22, 'grdav') : '') + boutonEtape(g) + '</div>' + rapide(g) + '</div>';

  // ---------------------------------------------------------- Actions sur la liste
  function etape(id, v) {
    const g = find(id); if (!g || g.etat === v) return null;
    const avant = g.etat;
    envoyer([['grid_save', {id, etat: v}]], () => { const x = find(id); if (x) x.etat = v; }, () => { const x = find(id); if (x && x.etat === v) x.etat = avant; });
    return {g, avant};
  }
  function setEtat(id, v) {
    const r = etape(id, v); if (!r) return;
    toast('GRID ' + r.g.numero + ' : ' + ETATS.find(x => x[0] === v)[1], {fn: () => setEtat(id, r.avant)});
  }
  // choix de l'étape : la même fenêtre que sur les autres pages (feuille du bas sur téléphone)
  const IC_ET = {afaire: 'A_FAIRE', encours: 'EN_COURS', termine: 'TERMINE'};
  function menuEtape(id) {
    const g = find(id); if (!g || !canW()) return;
    const r = rang(g), choisi = (e, ferme) => { const b = e.target.closest('[data-e]'); if (!b || b.classList.contains('cur')) return; ferme(); setEtat(id, b.dataset.e); };
    if (typeof MOB !== 'undefined' && MOB.on) {
      let s = document.getElementById('mobSheet'); if (!s) { s = document.createElement('div'); s.id = 'mobSheet'; document.body.appendChild(s); }
      s.innerHTML = '<div class="msh-bg" data-x="1"></div><div class="msh"><div class="msh-t"><b>GRID ' + esc(g.numero) + '</b><button type="button" data-x="1" aria-label="Fermer">' + mi('x', 31) + '</button></div><div class="msl">' +
        ETATS.map(([v, l], i) => '<button type="button" class="msp ' + (i === r ? 'cur' : '') + (v === 'termine' ? ' fin' : '') + '" data-e="' + v + '"><span class="mdot">' + stIc(IC_ET[v]) + '</span><span class="mspl">' + l + '</span></button>').join('') + '</div></div>';
      s.onclick = e => { if (e.target.closest('[data-x]')) return s.remove(); choisi(e, () => s.remove()); };
      return;
    }
    const m = $('#mBand'), b = $('#band'), fin = () => { document.removeEventListener('keydown', k, true); closePop(); };
    const k = e => { if (!m.classList.contains('on')) document.removeEventListener('keydown', k, true); else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); } };
    b.innerHTML = '<div class="bt"><b>GRID ' + esc(g.numero) + '</b><span>Choisis l\'étape</span><button type="button" class="ico sm" id="bandX" aria-label="Fermer" title="Fermer">' + IC.close + '</button></div><div class="flow vt">' +
      ETATS.map(([v, l], i) => '<button type="button" class="stp none ' + (i === r ? 'cur' : '') + (v === 'termine' ? ' fin' : '') + '" data-e="' + v + '"><span class="dot">' + stIc(IC_ET[v]) + '</span><span class="nm">' + l + '</span><span class="wh"></span></button>').join('') + '</div>';
    b.onclick = e => { if (e.target.closest('#bandX')) return fin(); choisi(e, fin); };
    document.addEventListener('keydown', k, true); m.classList.add('on');
  }
  // glisser-déposer d'une colonne à l'autre
  function glisser(pg) {
    let id = null, de = null;
    const net = () => pg.querySelectorAll('.tdc.ov').forEach(x => x.classList.remove('ov'));
    pg.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.grdc[draggable="true"]'); if (!c) return; id = c.dataset.id; de = c.closest('.tdc'); e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('drg'); });
    pg.addEventListener('dragend', () => { id = null; net(); pg.querySelectorAll('.drg').forEach(x => x.classList.remove('drg')); if (S.apres) { S.apres = false; draw(); } });
    pg.addEventListener('dragover', e => { const c = e.target.closest('.tdc'); if (!id || !c || c === de) return net(); e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!c.classList.contains('ov')) { net(); c.classList.add('ov'); } });
    pg.addEventListener('dragleave', e => { if (!pg.contains(e.relatedTarget)) net(); });
    pg.addEventListener('drop', e => { const c = e.target.closest('.tdc'), x = id; if (!x || !c || c === de) return; e.preventDefault(); id = null; net(); pg.querySelectorAll('.drg').forEach(y => y.classList.remove('drg')); S.apres = false; setEtat(x, c.dataset.etat); });
  }
  function ranger1(id, on) {
    const g = find(id); if (!g) return false;
    copie(0); copie(1);   // la fiche passe d'une liste à l'autre tout de suite
    const mettre = v => { const x = find(id) || g; x.archive = v; posee(x, v); };
    envoyer([['grid_archive', {id, archive: on}]], () => mettre(!!on), () => mettre(!on));
    return true;
  }
  function archiver(id, on) {
    const g = find(id); if (!g || !ranger1(id, on)) return false;
    toast(on ? 'GRID ' + g.numero + ' archivé' : 'GRID ' + g.numero + ' remis dans la liste');
    return true;
  }
  function oter1(id) {
    const g = find(id); if (!g) return;
    envoyer([['grid_del', {id}]], () => otee(id), () => posee(g, g.archive));
  }
  async function showPh(id) {
    let c = ''; [0, 1].forEach(a => S.data[a] && S.data[a].items.forEach(g => g.p.forEach(p => { if (p.i === id) c = p.c; })));
    if (F) { const y = F.p.find(x => x.i === id); if (y) c = y.c; }
    const uri = r => 'data:' + r.mime + ';base64,' + r.b64;
    if (LOCAL[id]) return viewImg(uri(LOCAL[id]), LOCAL[id].nom, c);
    const f = S.files[id] || {};
    viewLazy(f.thumb ? 'data:image/jpeg;base64,' + f.thumb : '', f.nom, c, async () => {
      const r = await api('grid_file_get', {id});
      const l = Object.keys(LOCAL).filter(k => !k.startsWith('tmp_')); if (l.length >= 8) delete LOCAL[l[0]];
      LOCAL[id] = r; return [uri(r), r.nom];
    });
  }

  // ---------------------------------------------------------- Fiche
  let F = null;
  const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'mGrd'; modal.innerHTML = '<div class="sheet" id="sGrd"></div>'; document.body.appendChild(modal);
  const sheet = modal.firstChild;
  function edit(id) {
    if (id && ENVOL[id]) return toast('Les photos et fichiers de ce GRID s’envoient encore : un instant…');
    const g = id ? find(id) : null;
    F = g ? {id: g.id, neuf: false, arch: g.archive, numero: g.numero, demande: g.demande, etat: g.etat, debut: g.debut, fin: g.fin, b: g.b.slice(), p: g.p.map(x => ({i: x.i, c: x.c})), out: [], np: [], d: (g.d || []).map(x => ({i: x.i, n: x.n, s: x.s})), outd: [], nd: [], dirty: false, cree_par: g.cree_par, cree_le: g.cree_le, pend: ''}
      : {id: newId(), neuf: true, arch: false, numero: '', demande: '', etat: 'afaire', debut: today(), fin: '', b: [], p: [], out: [], np: [], d: [], outd: [], nd: [], dirty: false, pend: ''};
    if (g) F.depart = etatDe(F);
    fiche(); modal.classList.add('on'); sheet.scrollTop = 0;
    if (F.neuf && !(typeof MOB !== 'undefined' && MOB.on)) { const i = document.getElementById('grdN'); if (i) i.focus(); }
  }
  function close() { F = null; modal.classList.remove('on'); }
  // v4.436 : valeurs connues du serveur, pour n'envoyer que ce qui change
  function etatDe(f) {
    const o = {numero: f.numero.trim(), demande: f.demande.trim(), etat: f.etat, debut: f.debut, fin: f.fin, b: f.b.slice(), leg: {}};
    f.p.forEach(y => { o.leg[y.i] = y.c.trim(); });
    return o;
  }
  async function leave() {
    if (F && F.dirty && !await ask('Abandonner les modifications ?', 'Ce qui n’est pas enregistré sera perdu.', 'Abandonner')) return;
    close();
  }
  const ro = () => !canW() || F.arch;
  const chips = () => F.b.map(n => '<span class="grdchip"><a target="_blank" rel="noopener" href="' + esc(wbHref(n)) + '">' + esc(n) + '</a>' + (ro() ? '' : '<button type="button" data-t="wbdel" data-n="' + esc(n) + '" aria-label="Retirer ' + esc(n) + '" title="Retirer">' + IC.close + '</button>') + '</span>').join('');
  const phRow = (k, i, im, c) => '<div class="grdpr" data-k="' + k + '" data-i="' + i + '"><button type="button" class="grdth big" data-t="phview" aria-label="Agrandir la photo">' + im + '</button><input class="grdcap" maxlength="200" autocomplete="off" placeholder="Légende" aria-label="Légende de la photo" value="' + esc(c) + '"' + (ro() ? ' readonly' : '') + '>' + (ro() ? '<span></span>' : '<button type="button" class="ico sm" data-t="phdel" title="Retirer la photo" aria-label="Retirer la photo">' + IC.trash + '</button>') + '</div>';
  const photos = () => F.p.map((y, i) => phRow('p', i, thumb(y.i), y.c)).concat(F.np.map((y, i) => phRow('n', i, '<img alt="" draggable="false" src="data:image/jpeg;base64,' + y.thumb + '">', y.c))).join('');
  const drawWb = () => { const e = document.getElementById('grdWbs'); if (e) e.innerHTML = chips(); const c = document.getElementById('grdNb'); if (c) c.textContent = F.b.length || '';
    const cp = sheet.querySelector('[data-t="copy"]'); if (e && F.b.length > 1 && !cp) e.insertAdjacentHTML('afterend', '<button type="button" class="s grdadd" data-t="copy">' + IC.copy + 'Tout copier</button>'); else if (cp && F.b.length < 2) cp.remove(); };   // v4.439 (n 57) : « Tout copier » suit le nombre de bordereaux
  const drawPh = () => { const e = document.getElementById('grdPhs'); if (e) e.innerHTML = photos(); const c = document.getElementById('grdNp'); if (c) c.textContent = (F.p.length + F.np.length) || ''; };
  // v4.453 : fichiers joints
  const poids = n => n < 1048576 ? Math.max(1, Math.round((n || 0) / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const extension = nom => { const m = /\.([a-z0-9]{1,5})$/i.exec(nom || ''); return m ? m[1].toUpperCase() : 'DOC'; };
  const docRow = (k, i, nom, s, id) => '<div class="grdfl" data-k="' + k + '" data-i="' + i + '"><span class="grdext">' + esc(extension(nom)) + '</span><span class="grdfn"><b>' + esc(nom) + '</b><small>' + poids(s) + (k === 'n' ? ' · à envoyer' : '') + '</small></span>' +
    (k === 'd' && !String(id).startsWith('tmp_') ? '<button type="button" class="ico sm" data-t="docdl" title="Télécharger" aria-label="Télécharger ' + esc(nom) + '"' + (S.dl ? ' disabled' : '') + '>' + (S.dl === id ? '<i class="grdsp"></i>' : IC.download) + '</button>' : '') +
    (ro() ? '' : '<button type="button" class="ico sm" data-t="docdel" title="Retirer le fichier" aria-label="Retirer ' + esc(nom) + '">' + IC.trash + '</button>') + '</div>';
  const docs = () => F.d.map((y, i) => docRow('d', i, y.n, y.s, y.i)).concat(F.nd.map((y, i) => docRow('n', i, y.name, y.size))).join('');
  const drawDocs = () => { if (!F) return; const e = document.getElementById('grdDocs'); if (e) e.innerHTML = docs(); const c = document.getElementById('grdNd'); if (c) c.textContent = (F.d.length + F.nd.length) || ''; };
  const enB64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).slice(String(r.result).indexOf(',') + 1)); r.onerror = () => ko(new Error('fichier illisible')); r.readAsDataURL(f); });
  async function addDocs(files) {
    const f = F; if (!f || !files.length) return; read();
    const room = MAXD - f.d.length - f.nd.length;
    if (room <= 0) return toast(MAXD + ' fichiers au maximum par GRID');
    let gros = '', non = '', bons = [];
    files.forEach(x => { if (!x.size) return; if (x.size > DOC_MAX) gros = x.name; else if (INTERDITS.test(String(x.name).replace(/[. ]+$/, ''))) non = x.name; else bons.push(x); });
    const l = bons.slice(0, room);
    await wait(async () => { for (const x of l) { try { f.nd.push({name: x.name || 'fichier', mime: x.type || 'application/octet-stream', size: x.size, b64: await enB64(x)}); f.dirty = true; } catch (e) { toast('« ' + x.name + ' » est illisible'); } } }, true);
    if (F !== f) return;
    drawDocs();
    if (gros) toast('« ' + gros + ' » dépasse 8 Mo : il n’est pas ajouté');
    else if (non) toast('« ' + non + ' » est un programme ou un script : il n’est pas accepté');
    else if (bons.length > l.length) toast(MAXD + ' fichiers au maximum par GRID');
  }
  async function dlDoc(d) {
    if (!d || S.dl) return;
    S.dl = d.i; drawDocs();
    try {
      const o = await api('grid_file_get', {id: d.i}), bin = atob(o.b64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      // seuls les PDF et les images gardent leur type : une page web jointe ne doit jamais s’ouvrir dans Watson
      const type = /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(o.mime) ? o.mime : 'application/octet-stream';
      const url = URL.createObjectURL(new Blob([u], {type})), a = document.createElement('a');
      a.href = url; a.download = String(o.nom || d.n || 'fichier').replace(/[\\/:*?"<>|]+/g, '_'); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 180000);
    } catch (e) { toast('Fichier indisponible : ' + e.message); }
    S.dl = ''; drawDocs();
  }
  function fiche() {
    const r = ro(), dis = r ? ' readonly' : '';
    sheet.innerHTML = '<div class="tt"><h3>' + IC.GRID + (F.neuf ? 'Nouveau GRID' : 'GRID ' + esc(F.numero)) + '</h3><button type="button" class="ico" data-t="x" aria-label="Fermer" title="Fermer">' + IC.close + '</button></div>' +
      '<div class="grdm">' +
      '<label for="grdN">N° de GRID</label><input id="grdN" maxlength="60" autocomplete="off" value="' + esc(F.numero) + '"' + dis + '>' +
      '<label for="grdD">Demande</label><textarea id="grdD" rows="3" maxlength="4000"' + dis + '>' + esc(F.demande) + '</textarea>' +
      '<label>État</label><div class="grds">' + ETATS.map(([v, l]) => '<button type="button" data-t="etat" data-v="' + v + '" class="' + (F.etat === v ? 'on' : '') + '"' + (r ? ' disabled' : '') + '>' + l + '</button>').join('') + '</div>' +
      '<div class="grd2"><div><label for="grdA">Date de début</label><input type="date" id="grdA" value="' + esc(F.debut) + '"' + dis + '></div><div><label for="grdF">Date de fin prévue</label><input type="date" id="grdF" value="' + esc(F.fin) + '"' + dis + '></div></div>' +
      '<p class="grdh" id="grdAl">' + esc(alertesTxt(F.fin)) + '</p>' +
      '<label>Bordereaux <b id="grdNb">' + (F.b.length || '') + '</b></label>' +
      (r ? '' : '<div class="grdwbi"><input id="grdB" autocomplete="off" autocapitalize="characters" placeholder="Numéro de bordereau" value="' + esc(F.pend) + '"><button type="button" class="s" data-t="wbadd">' + IC.plus + 'Ajouter</button><button type="button" class="s" data-t="wbscan">' + IC.scan + 'Scanner</button></div>') +
      '<div class="grdwbs" id="grdWbs">' + chips() + '</div>' +
      (F.b.length > 1 ? '<button type="button" class="s grdadd" data-t="copy">' + IC.copy + 'Tout copier</button>' : '') +
      '<label>Photos <b id="grdNp">' + ((F.p.length + F.np.length) || '') + '</b></label><div class="grdprs" id="grdPhs">' + photos() + '</div>' +
      (r ? '' : '<div class="grdpb"><button type="button" class="s" data-t="cam">' + IC.camera + 'Prendre une photo</button><button type="button" class="s" data-t="gal">' + IC.plus + 'Ajouter des images</button><input type="file" id="grdFC" accept="image/*" capture="environment" hidden><input type="file" id="grdFG" accept="image/*" multiple hidden></div>') +
      (r && !F.d.length ? '' : '<label>Fichiers <b id="grdNd">' + ((F.d.length + F.nd.length) || '') + '</b></label><div class="grdfls" id="grdDocs">' + docs() + '</div>') +
      (r ? '' : '<div class="grdpb"><button type="button" class="s" data-t="doc">' + IC.plus + 'Ajouter des fichiers</button><input type="file" id="grdFD" multiple hidden></div>') +
      (F.neuf ? '' : '<p class="grdh">Créé par ' + esc(who(F.cree_par)) + (F.cree_le ? ' le ' + esc(fdate(F.cree_le)) : '') + (F.arch ? ' · archivé' : '') + '</p>') +
      '</div><div class="grdf">' +
      (!F.neuf && canW() && (String(F.cree_par).toLowerCase() === String(ME.email).toLowerCase() || ME.rights.PARAMETRES === 'admin') ? '<button type="button" class="s grdsup" data-t="del">' + IC.trash + 'Supprimer</button>' : '') +
      '<span></span>' +
      (!F.neuf && canW() && F.arch ? '<button type="button" class="s" data-t="unarch">' + IC.unarchive + 'Désarchiver</button>' : '') +
      (!F.neuf && canW() && !F.arch && find(F.id) && find(F.id).etat === 'termine' ? '<button type="button" class="s" data-t="arch">' + IC.archive + 'Archiver</button>' : '') +
      '<button type="button" class="s" data-t="x">' + (r ? 'Fermer' : 'Annuler') + '</button>' + (r ? '' : '<button type="button" class="p" data-t="save">Enregistrer</button>') + '</div>';
  }
  function read() {
    if (!F) return;
    const v = id => { const e = document.getElementById(id); return e ? e.value : null; };
    [['numero', 'grdN'], ['demande', 'grdD'], ['debut', 'grdA'], ['fin', 'grdF'], ['pend', 'grdB']].forEach(([k, id]) => { const x = v(id); if (x !== null) F[k] = x; });
    sheet.querySelectorAll('.grdpr').forEach(row => { const y = (row.dataset.k === 'p' ? F.p : F.np)[+row.dataset.i]; if (y) y.c = row.querySelector('.grdcap').value; });
  }
  function wbAdd(txt) {
    const r = {n: 0, dup: 0, short: [], max: false};
    wbSplit(txt).forEach(c => { if (c.length < 6) r.short.push(c); else if (F.b.includes(c)) r.dup++; else if (F.b.length >= MAXB) r.max = true; else { F.b.push(c); r.n++; F.dirty = true; } });
    return r;
  }
  function fromInput() {
    const i = document.getElementById('grdB'); if (!i || !F) return;
    const r = wbAdd(i.value); i.value = r.short.join(' '); F.pend = i.value; drawWb();
    if (r.max) toast('Maximum ' + MAXB + ' bordereaux'); else if (r.short.length) toast('Numéro trop court : ' + r.short[0]); else if (r.dup && !r.n) toast('Déjà dans la liste');
  }
  async function scan() {   // le scanner reste ouvert : chaque code lu s'ajoute, on ferme quand on a fini
    if (typeof ZXing === 'undefined' || typeof stopScan !== 'function') return toast('Scanner indisponible');
    const sc = $('#mScan'), msg = $('#scanMsg'), f = F; sc.classList.add('on', 'grdscan');
    msg.textContent = 'Place les codes-barres dans le cadre, l’un après l’autre.';
    let last = '', at = 0, n = 0;
    const lu = txt => {
      if (F !== f || !sc.classList.contains('on')) return;
      const c = wbOf(scanFix(String(txt).toUpperCase())), now = Date.now();
      if (!c) return;
      if (c === last && now - at < 3000) { at = now; return; }
      last = c; at = now;
      const r = wbAdd(c); drawWb();
      if (r.n) { n++; msg.textContent = n + (n > 1 ? ' ajoutés' : ' ajouté') + ' · dernier : ' + c; try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
      else msg.textContent = r.max ? 'Maximum ' + MAXB + ' bordereaux' : r.dup ? 'Déjà dans la liste : ' + c : 'Code ignoré (trop court) : ' + c;
    };
    // v4.400 : sur téléphone, le même lecteur que Live Scan (image haute définition, bien meilleur sur iPhone)
    if (typeof MOB !== 'undefined' && MOB.on && typeof mobCamStart === 'function') { MOB.last = ''; camTel = true; return mobCamStart(lu, document.getElementById('vid')); }
    try {
      reader = new ZXing.BrowserMultiFormatReader();
      await reader.decodeFromConstraints({video: {facingMode: 'environment'}}, 'vid', res => { if (res) lu(res.getText()); });
    } catch (e) { msg.textContent = 'Caméra indisponible : ' + e.message; }
  }
  let camTel = false;
  { const sc = $('#mScan'); if (sc) new MutationObserver(() => { if (!sc.classList.contains('on') && sc.classList.contains('grdscan')) { sc.classList.remove('grdscan'); if (camTel) { camTel = false; mobCamStop(true); const v = document.getElementById('vid'); if (v) v.srcObject = null; } } }).observe(sc, {attributes: true, attributeFilter: ['class']}); }
  async function addPhotos(files) {
    const f = F; if (!f || !files.length) return; read();
    const room = MAXP - f.p.length - f.np.length;
    if (room <= 0) return toast(MAXP + ' photos au maximum par GRID');
    const l = files.filter(x => /^image\//.test(x.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(x.name)).slice(0, room);
    if (files.length > l.length) toast('Certains fichiers n’ont pas été pris');
    const n0 = f.np.length;
    await wait(async () => { for (const x of l) { try { const c = await compressImg(x); f.np.push({name: c.name, mime: c.mime, b64: c.b64, thumb: c.thumb, c: ''}); f.dirty = true; } catch (e) { toast(e.message); } } }, true);
    if (F !== f) return;
    drawPh();
    if (!(typeof MOB !== 'undefined' && MOB.on)) { const i = sheet.querySelectorAll('.grdpr[data-k="n"] .grdcap')[n0]; if (i) i.focus(); }
  }
  function save() {
    read(); if (F.pend.trim()) fromInput();
    const f = F;
    const manque = !f.numero.trim() ? ['grdN', 'Indique le numéro de GRID'] : !isDate(f.debut) ? ['grdA', 'Indique la date de début'] : !isDate(f.fin) ? ['grdF', 'Indique la date de fin prévue'] : f.fin < f.debut ? ['grdF', 'La date de fin est avant la date de début'] : null;
    if (manque) { toast(manque[1]); const e = document.getElementById(manque[0]); if (e) e.focus(); return; }
    const id = f.id, numero = f.numero.trim(), etat = etatDe(f);
    let p = {id, numero, demande: f.demande.trim(), etat: f.etat, debut: f.debut, fin: f.fin, b: f.b.slice()};
    if (!f.neuf) {
      const d = f.depart || {b: [], leg: {}};
      p = {id};
      ['numero', 'demande', 'etat', 'debut', 'fin'].forEach(k => { if (etat[k] !== d[k]) p[k] = etat[k]; });
      const plus = f.b.filter(x => !d.b.includes(x)), moins = d.b.filter(x => !f.b.includes(x));
      if (plus.length) p.b_add = plus;
      if (moins.length) p.b_rm = moins;
      const leg = {}; Object.keys(etat.leg).forEach(i => { if (etat.leg[i] !== d.leg[i]) leg[i] = etat.leg[i]; });
      if (Object.keys(leg).length) p.legendes = leg;
      if (f.out.length) p.retirer = f.out.slice();
      if (f.outd.length) p.retirer_doc = f.outd.slice();
    }
    copie(0); copie(1);
    const g = find(id), avant = g ? Object.assign({}, g, {b: g.b.slice(), p: g.p.map(y => ({i: y.i, c: y.c})), d: (g.d || []).slice()}) : null;
    // les nouvelles photos sont visibles tout de suite, avec un numéro provisoire
    const nv = f.np.map((y, i) => {
      const t = 'tmp_' + newId() + i;
      S.files[t] = {nom: y.name, mime: y.mime, thumb: y.thumb}; LOCAL[t] = {nom: y.name, mime: y.mime, b64: y.b64};
      return {i: t, c: y.c.trim()};
    });
    const nd = f.nd.map((y, i) => ({i: 'tmp_' + newId() + 'd' + i, n: y.name, s: y.size}));
    const champs = {numero, demande: f.demande.trim(), etat: f.etat, debut: f.debut, fin: f.fin, b: f.b.slice(), p: f.p.map(y => ({i: y.i, c: y.c.trim()})).concat(nv), d: f.d.map(y => ({i: y.i, n: y.n, s: y.s})).concat(nd)};
    const base = g || {id, archive: false, cree_par: ME.email, cree_le: new Date().toISOString()};
    const demandes = [['grid_save', p]].concat(f.np.map(y => ['grid_file_add', {gid: id, name: y.name, mime: y.mime, b64: y.b64, thumb: y.thumb, c: y.c.trim()}]), f.nd.map(y => ['grid_file_add', {gid: id, doc: true, name: y.name, mime: y.mime, b64: y.b64}]));
    if (nv.length || nd.length) ENVOL[id] = 1;
    close();
    toast('GRID ' + numero + ' enregistré');
    envoyer(demandes,
      () => { const x = find(id) || base; Object.assign(x, champs); posee(x, x.archive); },
      (e, n) => { delete ENVOL[id]; reprise(f, n, avant, nv, nd); },
      {
        bien: (r, n) => {
          if (!n || !r) return;
          if (n > nv.length) { const z = nd[n - 1 - nv.length]; if (z) { z.i = r.id; z.n = r.nom; } garde(0); garde(1); draw(); return; }   // les fichiers partent après les photos
          const y = nv[n - 1], t = y.i;
          S.files[r.id] = {nom: r.nom, mime: r.mime, thumb: S.files[t] && S.files[t].thumb}; LOCAL[r.id] = LOCAL[t];
          delete S.files[t]; delete LOCAL[t]; y.i = r.id; garde(0); garde(1); draw();
        },
        fini: () => { delete ENVOL[id]; }
      });
  }
  // refus du serveur : rien n'est perdu, la fiche revient avec la saisie (n = nombre de demandes passées avant le refus)
  function reprise(f, n, avant, nv, nd) {
    if (!n) { if (avant) posee(avant, avant.archive); else otee(f.id); }
    else {
      const x = find(f.id); if (x) { x.p = x.p.filter(y => !String(y.i).startsWith('tmp_')); x.d = (x.d || []).filter(y => !String(y.i).startsWith('tmp_')); }
      const sp = Math.min(n - 1, nv.length), sd = Math.max(0, n - 1 - nv.length);   // photos puis fichiers déjà passés
      f.p = f.p.concat(nv.slice(0, sp).map(y => ({i: y.i, c: y.c}))); f.np = f.np.slice(sp);
      f.d = f.d.concat(nd.slice(0, sd)); f.nd = f.nd.slice(sd); f.neuf = false; f.out = []; f.outd = []; f.depart = etatDe(f);
    }
    const rouvrir = () => { if (F) return toast('Ferme d’abord la fiche ouverte'); F = f; f.dirty = true; fiche(); modal.classList.add('on'); sheet.scrollTop = 0; };
    if (!F) rouvrir(); else toast('GRID ' + f.numero.trim() + ' non enregistré', {label: 'Rouvrir', fn: rouvrir});
  }
  async function supprimer() {
    const f = F;
    if (!await ask('Supprimer le GRID ' + f.numero + ' ?', 'Ses bordereaux, photos et fichiers seront supprimés. Pour le garder, utilise plutôt l’état Terminé puis Archiver.', 'Supprimer')) return;
    close(); oter1(f.id); toast('GRID supprimé');
  }
  async function copier() {
    const t = F.b.join('\n');
    try { await navigator.clipboard.writeText(t); toast(F.b.length + ' numéros copiés'); } catch (e) { toast('Copie impossible'); }
  }
  sheet.addEventListener('click', async e => {
    const b = e.target.closest('[data-t]'); if (!b || !F) return;
    const t = b.dataset.t;
    if (t === 'x') return leave();
    if (t === 'save') return save();
    if (t === 'del') return supprimer();
    if (t === 'arch' || t === 'unarch') {
      read();
      if (F.dirty && !await ask('Archiver sans enregistrer ?', 'Tes modifications de la fiche seront perdues.', 'Continuer')) return;
      if (archiver(F.id, t === 'arch')) close(); return;
    }
    if (t === 'etat') { F.etat = b.dataset.v; F.dirty = true; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return; }
    if (t === 'wbadd') return fromInput();
    if (t === 'wbscan') return scan();
    if (t === 'wbdel') { F.b = F.b.filter(n => n !== b.dataset.n); F.dirty = true; return drawWb(); }
    if (t === 'copy') return copier();
    if (t === 'cam') return document.getElementById('grdFC').click();
    if (t === 'gal') return document.getElementById('grdFG').click();
    if (t === 'doc') return document.getElementById('grdFD').click();
    if (t === 'docdl' || t === 'docdel') {
      const l = b.closest('.grdfl'); if (!l) return;
      const n = +l.dataset.i;
      if (t === 'docdl') return dlDoc(F.d[n]);
      read(); if (l.dataset.k === 'd') F.outd.push(F.d.splice(n, 1)[0].i); else F.nd.splice(n, 1);
      F.dirty = true; return drawDocs();
    }
    const row = b.closest('.grdpr'); if (!row) return;
    const k = row.dataset.k, i = +row.dataset.i;
    if (t === 'phdel') { read(); if (k === 'p') F.out.push(F.p.splice(i, 1)[0].i); else F.np.splice(i, 1); F.dirty = true; return drawPh(); }
    if (t === 'phview') { read(); if (k === 'p') return showPh(F.p[i].i); const y = F.np[i]; viewImg('data:' + y.mime + ';base64,' + y.b64, y.name, y.c); }
  });
  sheet.addEventListener('input', e => { if (!F) return; if (e.target.id !== 'grdB') F.dirty = true; if (e.target.id === 'grdF') { const a = document.getElementById('grdAl'); if (a) a.textContent = alertesTxt(e.target.value); } });
  sheet.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'grdB') { e.preventDefault(); fromInput(); } });
  sheet.addEventListener('paste', e => { if (e.target.id === 'grdB') setTimeout(fromInput, 0); });
  sheet.addEventListener('change', e => { if (e.target.id === 'grdFC' || e.target.id === 'grdFG') { const l = [...e.target.files]; e.target.value = ''; addPhotos(l); } else if (e.target.id === 'grdFD') { const l = [...e.target.files]; e.target.value = ''; addDocs(l); } });
  let downOut = false;
  modal.addEventListener('mousedown', e => { downOut = e.target === modal; });
  modal.addEventListener('click', e => { if (e.target === modal && downOut && F && !F.dirty) close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !modal.classList.contains('on') || $('#mAsk').classList.contains('on') || $('#mScan').classList.contains('on') || $('#mPhoto').classList.contains('on')) return;
    e.stopPropagation(); leave();
  }, true);

  // ---------------------------------------------------------- v4.420 : liste en PDF, rangée par étape
  const PDF_COUL = {afaire: [138, 148, 166], encours: [240, 130, 20], termine: [40, 160, 95]};
  async function pdfLib() {
    if (!window.jspdf) await chargeExt('jspdf');
    if (!window.jspdf.jsPDF.API.autoTable) await chargeExt('table');
    return window.jspdf.jsPDF;
  }
  // PDF-DEBUT
  // les polices du PDF ne connaissent que l'alphabet latin : apostrophes, flèches et émojis sont remplacés ou retirés
  const net = v => String(v == null ? '' : v).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/€/g, 'EUR').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '').trim();
  // v4.423 : A4 en portrait, une fiche par GRID (jamais coupée si elle tient sur une page), 4 photos par ligne
  const PH_MAX = 12;
  const ENCRE = [24, 27, 34], GRIS = [107, 114, 128], TRAIT = [224, 228, 235], ORANGE = [255, 138, 31], BLANC = [255, 255, 255];
  const teinte = c => c.map(v => Math.round(v + (255 - v) * .88));
  function pdfDoc(J, items, arch, files) {
    const doc = new J({orientation: 'portrait', unit: 'mm', format: 'a4'}), W = 210, H = 297, M = 12, L = W - 2 * M, HAUT = 19, BAS = H - 16;
    const fond = c => doc.setFillColor(c[0], c[1], c[2]), trait = c => doc.setDrawColor(c[0], c[1], c[2]);
    const police = (taille, gras, c, nom) => { const t = c || ENCRE; doc.setFont(nom || 'helvetica', gras ? 'bold' : 'normal').setFontSize(taille).setTextColor(t[0], t[1], t[2]); };
    const titre = arch ? 'GRID archivés' : 'Liste des GRID', date = 'Édité le ' + jfr(today());
    const etatDe = g => ETATS.some(x => x[0] === g.etat) ? g.etat : 'afaire';
    const groupes = ETATS.map(([code, label]) => ({code, label, l: tri(items.filter(g => etatDe(g) === code))}));
    // bandeau de titre
    fond(ENCRE); doc.rect(0, 0, W, 34, 'F'); fond(ORANGE); doc.rect(0, 34, W, 1.4, 'F');
    police(9, true, ORANGE); doc.text('WATSON', M, 12, {charSpace: 1.4});
    police(23, true, BLANC); doc.text(titre, M, 25);
    police(9, false, [190, 196, 208]); doc.text(date, W - M, 19, {align: 'right'});
    police(13, true, BLANC); doc.text(items.length + ' GRID', W - M, 26, {align: 'right'});
    // compteurs par étape
    const tw = (L - 8) / 3;
    groupes.forEach((g, i) => {
      const x = M + i * (tw + 4), c = PDF_COUL[g.code];
      fond(teinte(c)); doc.roundedRect(x, 41, tw, 17, 2.5, 2.5, 'F');
      police(22, true, c); doc.text(String(g.l.length), x + 6, 52.5); const larg = doc.getTextWidth(String(g.l.length));
      police(10, true); doc.text(g.label, x + 10 + larg, 51);
    });
    let y = 65;
    const nouvellePage = () => {
      doc.addPage();
      police(10, true); doc.text(titre, M, 11); police(8, false, GRIS); doc.text(date, W - M, 11, {align: 'right'});
      fond(ORANGE); doc.rect(M, 13.6, L, .6, 'F');
      y = HAUT;
    };
    const vignette = (p, x, yy, w, h) => {
      fond([244, 245, 248]); trait(TRAIT); doc.setLineWidth(.3); doc.roundedRect(x, yy, w, h, 1.8, 1.8, 'FD');
      try {
        const data = 'data:image/jpeg;base64,' + files[p.i].thumb, i = doc.getImageProperties(data), k = Math.min((w - 2) / i.width, (h - 2) / i.height);
        doc.addImage(data, 'JPEG', x + (w - i.width * k) / 2, yy + (h - i.height * k) / 2, i.width * k, i.height * k);
      } catch (e) { police(7, false, GRIS); doc.text('Aperçu indisponible', x + w / 2, yy + h / 2, {align: 'center'}); }
      const c = net(p.c).replace(/\n/g, ' ');
      if (c) { police(7.5, false, GRIS); const l = doc.splitTextToSize(c, w - 3); doc.text(l[0] + (l.length > 1 ? '...' : ''), x + w / 2, yy + h + 3.6, {align: 'center'}); }
    };
    // le contenu d'une fiche, ligne par ligne : {h: hauteur, voir: dessin à la hauteur donnée}
    const lignes = g => {
      const r = [], x0 = M + 7, large = L - 12, vide = h => r.push({h, voir: () => {}});
      const nb = (g.b || []).length, np = (g.p || []).length, nf = (g.d || []).length;
      const meta = [nb ? nb + (nb > 1 ? ' bordereaux' : ' bordereau') : '', np ? np + (np > 1 ? ' photos' : ' photo') : '', nf ? nf + (nf > 1 ? ' fichiers' : ' fichier') : ''].filter(Boolean).join('  ·  ');
      police(12.5, true);
      doc.splitTextToSize('GRID ' + net(g.numero).replace(/^GRID\s*/i, ''), large - 48).forEach((t, i) => r.push({h: 6.5, voir: yy => {
        police(12.5, true); doc.text(t, x0, yy + 4.6);
        if (!i && meta) { police(8, false, GRIS); doc.text(meta, W - M - 5, yy + 4.4, {align: 'right'}); }
      }}));
      if (net(g.demande)) { police(9.5); doc.splitTextToSize(net(g.demande), large).forEach(t => r.push({h: 4.4, voir: yy => { police(9.5, false, [60, 66, 80]); doc.text(t, x0, yy + 3.6); }})); }
      if (nb) {
        police(8.5, true, ENCRE, 'courier');
        const rangs = [[]]; let pris = 0;
        g.b.forEach(n => { const t = net(n), w = doc.getTextWidth(t) + 5; if (pris + w > large && pris) { rangs.push([]); pris = 0; } rangs[rangs.length - 1].push([t, pris, w]); pris += w + 2; });
        vide(2);
        rangs.forEach(rg => r.push({h: 6.6, voir: yy => rg.forEach(([t, dx, w]) => { fond([238, 240, 244]); doc.roundedRect(x0 + dx, yy, w, 5.4, 1.6, 1.6, 'F'); police(8.5, true, ENCRE, 'courier'); doc.text(t, x0 + dx + 2.5, yy + 3.8); })}));
      }
      if (np) {
        const w = (large - 9) / 4, h = 31;
        vide(2);
        for (let i = 0; i < Math.min(np, PH_MAX); i += 4) { const rg = g.p.slice(i, Math.min(i + 4, PH_MAX)); r.push({h: h + 6, voir: yy => rg.forEach((p, j) => vignette(p, x0 + j * (w + 3), yy, w, h))}); }
        if (np > PH_MAX) r.push({h: 4, voir: yy => { police(8, false, GRIS); doc.text('+ ' + (np - PH_MAX) + ' autre(s) photo(s)', x0, yy + 3); }});
      }
      if (nf) { vide(1.5); police(8.5); doc.splitTextToSize('Fichiers : ' + g.d.map(d => net(d.n)).join('  ·  '), large).forEach(t => r.push({h: 4.2, voir: yy => { police(8.5, false, GRIS); doc.text(t, x0, yy + 3.2); }})); }
      return r;
    };
    groupes.forEach(({code, label, l}) => {
      const c = PDF_COUL[code];
      l.forEach((g, n) => {
        const r = lignes(g), total = r.reduce((a, x) => a + x.h, 0) + 7;
        const entete = n ? 0 : 12;   // le titre de l'étape reste avec sa première fiche
        if (y + entete + Math.min(total, BAS - HAUT - entete) > BAS) nouvellePage();
        if (!n) {
          police(10.5, true, BLANC); const t = label + '  ·  ' + l.length, pw = doc.getTextWidth(t) + 11;
          fond(c); doc.roundedRect(M, y, pw, 7.6, 3.8, 3.8, 'F'); police(10.5, true, BLANC); doc.text(t, M + 5.5, y + 5.2);
          trait(c); doc.setLineWidth(.5); doc.line(M + pw + 3, y + 3.8, W - M, y + 3.8);
          y += 12;
        }
        let i = 0;
        while (i < r.length) {
          let h = 7, j = i;
          while (j < r.length && y + h + r[j].h <= BAS) h += r[j++].h;
          if (j === i) { nouvellePage(); continue; }
          trait(TRAIT); doc.setLineWidth(.35); fond(BLANC); doc.roundedRect(M, y, L, h, 2.5, 2.5, 'FD');
          fond(c); doc.roundedRect(M, y, 2.2, h, 1.1, 1.1, 'F');
          let yy = y + 3.5;
          for (; i < j; i++) { r[i].voir(yy); yy += r[i].h; }
          y += h + 3.5;
          if (i < r.length) nouvellePage();
        }
      });
      if (l.length) y += 2;
    });
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); trait(TRAIT); doc.setLineWidth(.3); doc.line(M, H - 12, W - M, H - 12);
      police(8, false, GRIS); doc.text('Watson  ·  GRID', M, H - 7.5); doc.text('Page ' + i + ' / ' + pages, W - M, H - 7.5, {align: 'right'});
    }
    return doc;
  }
  // PDF-FIN
  let pdfEnCours = false;
  async function pdf(seuls) {
    if (pdfEnCours) return;
    const tout = L(), arch = S.arch, d = tout && seuls ? {items: tout.items.filter(g => seuls.includes(String(g.id)))} : tout;
    if (!d) return toast('Liste pas encore chargée');
    if (!d.items.length) return toast('Aucun GRID à mettre dans le PDF');
    pdfEnCours = true;
    try {
      // miniature absente de l'appareil : on va chercher la photo
      const manque = [];
      d.items.forEach(g => (g.p || []).slice(0, 12).forEach(p => { if (!(S.files[p.i] && S.files[p.i].thumb)) manque.push(p.i); }));
      const files = Object.assign({}, S.files);
      for (const id of manque) { try { const r = await api('grid_file_get', {id}); files[id] = {thumb: r.b64}; } catch (e) {} }
      const doc = pdfDoc(await pdfLib(), d.items, arch, files), nom = 'GRID' + (arch ? '-archives' : '') + '-' + today() + '.pdf';
      // sur téléphone : la feuille de partage (Fichiers, e-mail, impression) ; sinon téléchargement direct
      if (typeof MOB !== 'undefined' && MOB.on && navigator.canShare) {
        const f = new File([doc.output('blob')], nom, {type: 'application/pdf'});
        if (navigator.canShare({files: [f]})) {
          try { await navigator.share({files: [f]}); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
      }
      doc.save(nom);
    } catch (e) { toast('PDF impossible : ' + e.message); }
    finally { pdfEnCours = false; }
  }
  const PDFIC = ic('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>');

  // ---------------------------------------------------------- Page (PC)
  function onClick(e) {
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-gr]'), row = e.target.closest('[data-id]'), id = row && row.dataset.id, t = b && b.dataset.gr;
    if (t === 'retry') return load(S.arch);
    if (t === 'new') return edit('');
    if (t === 'pdf') return pdf();
    if ((t === 'etape' || t === 'arch' || t === 'unarch') && e.detail > 1) return;   // double-clic : une seule étape
    if (t === 'etape') return menuEtape(id);
    if (t === 'arch') return archiver(id, true);
    if (t === 'unarch') return archiver(id, false);
    if (t === 'ph') return showPh(b.dataset.ph);
    if (t === 'qphoto' || t === 'qscan') { edit(id); if (!F) return; return t === 'qphoto' ? document.getElementById('grdFC').click() : scan(); }
    if (t === 'toggle') { if ((b.dataset.arch === '1') === !!S.arch) return; S.arch = !S.arch; draw(); return load(S.arch); }
    if (id) edit(id);
  }
  window.grdBtn = () => ok() ? '<button class="mod" data-m="' + PAGE + '"><span class="mi">' + IC.GRID + '</span><span><b>GRID</b></span></button>' : '';
  window.grdPdf = ids => pdf(ids);
  // v4.448 : bulle du menu = GRID « À faire » + « En cours »
  window.grdCompte = () => { if (!ok()) return 0; copie(0); const d = S.data[0]; return d ? d.items.filter(g => rang(g) < 2).length : 0; };
  // sélection de plusieurs GRID (appui long, voir multi.js)
  window.grdSel = {
    nom: 'GRID', delPlus: ', avec leurs bordereaux, photos et fichiers',
    items: () => { const d = L(); return d ? d.items : []; },
    arch: () => !!S.arch,
    ecrit: canW,
    steps: () => ETATS.map(([v, l]) => [v, l, IC_ET[v], v === 'termine']),
    stepOf: g => g.etat,
    stepCan: g => canW() && !g.archive,
    setStep: (l, v) => { l.forEach(g => etape(g.id, v)); toast(l.length + ' GRID → ' + ETATS.find(x => x[0] === v)[1]); },
    archCan: g => canW() && (S.arch ? true : g.etat === 'termine'),
    archNon: 'Seuls les GRID terminés peuvent être archivés',
    arch_: (l, on) => { l.forEach(g => ranger1(g.id, on)); toast(l.length + (on ? (l.length > 1 ? ' GRID archivés' : ' GRID archivé') : ' GRID remis dans la liste')); },
    delCan: g => canW() && (String(g.cree_par).toLowerCase() === String(ME.email).toLowerCase() || ME.rights.PARAMETRES === 'admin'),
    del: l => { l.forEach(g => oter1(g.id)); toast(l.length + ' GRID supprimé' + (l.length > 1 ? 's' : '')); },
    spec: l => window.wxSpecGrid(l)
  };
  window.grdListe = () => { const d = L(); return d ? tri(d.items) : []; };
  window.grdOpen = () => {
    S.arch = false;
    $('#main').innerHTML = '<div class="pg absb" data-m="' + PAGE + '"><div class="abh"><h3>GRID</h3><span id="grdArch"></span><button type="button" class="s" data-gr="pdf" title="Télécharger la liste en PDF">' + PDFIC + 'PDF</button>' + (canW() ? '<button type="button" class="s nvb" data-gr="new">' + IC.plus + 'Nouveau GRID</button>' : '') + '</div><div id="grdBody" class="pgbody"></div></div>';
    const pg = $('#main .pg');
    pg.addEventListener('click', onClick); glisser(pg);
    draw(); load(false);
  };
  window.grdPreload = () => { if (!ok()) return; copie(0); return load(false); };
  window.grdRefresh = () => { if (ok() && cur === PAGE) return load(S.arch); };
  // ---------------------------------------------------------- Recherche générale (v4.400)
  let archLues = false;
  window.grdHits = q => {
    if (!ok() || !q || q.length < 2) return [];
    copie(0); copie(1);
    if (!archLues) {   // première recherche : les archives sont lues une fois, puis la recherche est relancée
      archLues = true;
      Promise.all([load(false), load(true)]).then(() => { const i = document.getElementById('sq'); if (i && i.value.trim().length >= 2) i.dispatchEvent(new Event('input', {bubbles: true})); });
    }
    const f = v => typeof wFold === 'function' ? wFold(v) : String(v || '').toLowerCase(), m = f(q), wb = q.toUpperCase().replace(/[^A-Z0-9.]/g, ''), out = [];
    [0, 1].forEach(a => S.data[a] && S.data[a].items.forEach(g => {
      const ref = 'GRID ' + g.numero;
      let sn = null;
      const b = wb.length >= 3 && g.b.find(n => n.includes(wb)), c = g.p.find(p => f(p.c).includes(m)), j = (g.d || []).find(d => f(d.n).includes(m));
      if (!f(ref + ' ' + g.numero).includes(m)) {
        if (b) sn = {l: 'Bordereau', t: b};
        else if (f(g.demande).includes(m)) sn = {l: 'Demande', t: g.demande};
        else if (c) sn = {l: 'Photo', t: c.c};
        else if (j) sn = {l: 'Fichier', t: j.n};
        else return;
      }
      if (!out.some(x => x.id === g.id)) out.push({kind: 'grid', module: PAGE, id: g.id, title: ref, sub: String(g.demande || '').split('\n')[0].slice(0, 90), archive: !!g.archive, snip: sn});
    }));
    return out.slice(0, 20);
  };
  // Téléphone (Live Scan) : les GRID qui contiennent le bordereau lu
  window.grdLive = async q => {
    if (!ok()) return '';
    copie(0); copie(1);
    if (!archLues) { archLues = true; await Promise.all([load(false), load(true)]); }
    return window.grdHits(q).map(x => '<button type="button" class="mli" data-a="gridgo" data-id="' + esc(x.id) + '"><b>' + esc(x.title) + '</b><span>' + esc((x.archive ? 'Archivé · ' : '') + (x.sub || '')) + '</span></button>').join('');
  };
  // Ouverture depuis une notification ou la recherche
  window.grdGo = async id => {
    if (!ok()) return;
    if (typeof MOB !== 'undefined' && MOB.on) mobGo('grid'); else openMod(PAGE);
    copie(0); copie(1);
    if (find(id)) return edit(id);
    await load(false);
    if (!find(id)) await load(true);
    if (find(id)) edit(id);
  };

  // ---------------------------------------------------------- Téléphone : une carte par GRID
  window.grdMob = () => {
    copie(S.arch ? 1 : 0);
    const d = L();
    if (!d && !S.err) load(S.arch);
    const l = d ? tri(d.items) : [];
    return mobHead('', false) + '<div class="mbody grdmob"><div class="mptr"><h2 class="mpt">GRID</h2><button type="button" class="mall mdk" data-gr="pdf">PDF</button></div>' +
      (canW() && !S.arch ? '<button type="button" class="mnvb" data-gr="new">' + mi('plus', 24) + '<span>Nouveau GRID</span></button>' : '') + '<div class="mbsc">' + basc() + '</div>' +
      (!d ? attente() : avis()) + (!d ? '' : !l.length ? videListe() : S.arch ? arcListe(l, carte) : colonnesTel(l)) + '</div>';
  };
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#mob .grdmob')) onClick(e); });
  setInterval(() => { if (ME && !document.hidden && cur === PAGE && !F) window.grdRefresh(); }, 300000);

  // ---------------------------------------------------------- Styles
  const st = document.createElement('style');
  const R = 'html:root:root:root:root ';
  const B = 'html:root:root :is(#grdBody,#mob) ';
  st.textContent = [
    '.mod[data-m="GRID"],.pg[data-m="GRID"],.ht[data-m="GRID"]{--mc:20,170,160}',
    '.pg[data-m="GRID"]{display:flex;flex-direction:column;min-height:0}.pg[data-m="GRID"] #grdBody{display:flex;flex-direction:column;gap:10px;min-height:0;flex:1;overflow:auto;padding-bottom:8px}',
    '.grdc{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;border:1px solid var(--line);border-left:6px solid #8A94A6;border-radius:16px;background:var(--panel);padding:14px 16px;cursor:pointer;box-shadow:0 1px 3px rgba(10,25,50,.08);transition:box-shadow .15s,transform .15s}',
    '.grdc:hover{box-shadow:0 8px 22px rgba(10,25,50,.16);transform:translateY(-1px)}',
    '.grdc[data-st=encours]{border-left-color:#2F6FDE}.grdc[data-st=termine]{border-left-color:#22A565}',
    '.grdcd{flex:none;width:92px;min-height:72px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:14px;background:rgba(128,138,158,.12);color:var(--ink);text-align:center}',
    '.grdcd b{font:800 24px/1.1 var(--disp);white-space:nowrap}.grdcd.gc0 b{font-size:19px}.grdcd small{font-size:11px;line-height:1.2;opacity:.8;padding:0 4px}',
    '.grdcd.gc7{background:rgba(232,145,12,.16);color:#B86E00}.grdcd.gc1{background:rgba(229,72,77,.15);color:#D13438}.grdcd.gcr{background:#E5484D;color:#fff}.grdcd.gcf{background:rgba(34,165,101,.15);color:#178A50}',
    '.grdcd svg{width:30px;height:30px;stroke-width:2.6}',
    'html[data-theme=dark] .grdcd.gc7{color:#F5A93C}html[data-theme=dark] .grdcd.gc1{color:#FF7A7E}html[data-theme=dark] .grdcd.gcf{color:#4ACB8A}',
    '.grdcm{flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:6px}',
    '.grdct{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px}',
    R + '.grdnum{width:auto;border:0!important;background:none!important;box-shadow:none!important;padding:0;margin:0;min-height:0;font:800 18px var(--disp);color:var(--ink)!important;cursor:pointer;overflow-wrap:anywhere;text-align:left}',
    '.grddt{display:inline-flex;align-items:center;gap:5px;color:var(--mut);font-size:12.5px;white-space:nowrap}.grddt span{display:inline}.grddt span span{white-space:nowrap}.grddt svg{width:14px;height:14px}',
    '.grdcm p{margin:0;white-space:pre-line;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.grdcx{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-top:2px}.grdcx .gwb{display:flex;flex-wrap:wrap;align-items:center;gap:6px}',
    '.grdcx .gwb a{padding:2px 10px;border:1px solid var(--line);border-radius:999px;font:600 12px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--ink);text-decoration:none}.grdcx .gwb a:hover{text-decoration:underline}',
    '.grdcs{flex:none;align-self:stretch;display:flex;flex-direction:column;align-items:flex-end;gap:7px;margin-left:auto}.grdcs .grdav{display:inline-flex;line-height:0}',
    '.grdc .grdarc{align-self:flex-start;display:inline-flex;align-items:center;gap:7px;margin:4px 0 0}.grdc .grdarc svg{width:17px;height:17px;margin:0}',
    // v4.443 : 3 colonnes
    '.pg[data-m="GRID"] #grdBody:has(>.tdp){overflow:hidden}#grdBody>.tdp{flex:1 1 0;min-height:0;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:minmax(0,1fr);padding:0;overflow:visible}',
    '#grdBody>.tdp>.tdc{display:flex;flex-direction:column;min-width:0;min-height:0}#grdBody .tdl{flex:1 1 0;min-height:0;overflow-x:hidden;overflow-y:auto;padding:3px 3px 10px;container-type:inline-size}',
    '#grdBody .tdl>.grdc{flex-wrap:nowrap;align-items:flex-start;gap:12px}#grdBody .tdl .grdcm{flex:1 1 0}#grdBody .tdl .grdcd{width:76px}#grdBody .grdc[draggable=true]{cursor:grab}#grdBody .grdc.drg{opacity:.45}',
    '@container (max-width:380px){#grdBody .tdl>.grdc{flex-wrap:wrap}#grdBody .tdl .grdcd{order:0;width:auto;min-height:0;flex:1 1 0;flex-direction:row;gap:6px;padding:5px 10px}#grdBody .tdl .grdcd small{white-space:nowrap}#grdBody .tdl .grdcs{order:1;flex-direction:row;align-items:center;align-self:auto}#grdBody .tdl .grdcm{order:2;flex:1 1 100%}#grdBody .tdl .grdc:not(:has(.grdcd)) .grdcm{order:0;flex:1 1 0}}',
    '@container (max-width:270px){#grdBody .tdl .grdcd small,#grdBody .tdl .grddt svg{display:none}#grdBody .tdl .grddt,#grdBody .tdl .grddt>span{white-space:normal}}',
    '@media(max-width:900px){#grdBody>.tdp{overflow-x:auto;grid-template-columns:repeat(3,minmax(240px,1fr))}}',
    R + '.grdplus{width:auto;border:0!important;background:none!important;box-shadow:none!important;padding:0 4px;margin:0;min-height:0;color:var(--mut)!important;font:600 12px var(--disp);cursor:pointer}',
    '.gph{white-space:nowrap}',
    R + '.grdth{display:inline-flex;flex-direction:column;align-items:center;gap:2px;width:auto;height:auto;min-height:0;padding:0;margin:0 6px 0 0;border:0!important;background:none!important;box-shadow:none!important;cursor:pointer;color:var(--mut)!important;vertical-align:top}',
    '.grdth img,.grdth>svg{display:block;width:44px;height:44px;object-fit:cover;border-radius:9px;border:1px solid var(--line);background:var(--bg);box-sizing:border-box}.grdth>svg{padding:10px}',
    '.grdth small{max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}',
    '.grdvide{flex:none;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;border:1px solid var(--line);border-radius:16px;background:var(--panel);padding:34px 20px}',
    '.grdvi{display:flex;align-items:center;justify-content:center;width:60px;height:60px;border-radius:18px;background:rgba(20,170,160,.16);color:rgb(12,135,127)}.grdvi svg{width:30px;height:30px}',
    '.grdvide b{font:700 17px var(--disp);color:var(--ink)}.grdvide p{margin:0;color:var(--mut)}',
    '#mGrd{z-index:40}#mGrd .sheet{max-width:640px;width:94vw;overflow-y:auto;max-height:100%}#mGrd .tt{display:flex;align-items:center;justify-content:space-between;gap:10px}#mGrd .tt h3{flex:1;margin:0;overflow-wrap:anywhere}#mGrd .tt h3 svg{width:20px;height:20px;vertical-align:-3px;margin-right:8px}',
    '#mScan.grdscan{z-index:60}',
    'html[data-mob="1"] #mGrd .grdf{position:sticky;bottom:0;z-index:3;margin-top:12px;padding:10px 0 6px;background:var(--pan,var(--panel,#fff));box-shadow:0 34px 0 var(--pan,var(--panel,#fff))}',
    '.grdm{display:flex;flex-direction:column;gap:8px}',
    '.grdm label{margin:8px 0 0;color:var(--mut);font-size:var(--fs);display:block}',
    '.grdm input,.grdm textarea{width:100%;box-sizing:border-box;margin:0;background:var(--bg);border:1px solid var(--line);border-radius:8px;color:var(--ink);padding:9px 11px;font:inherit}.grdm textarea{resize:vertical}',
    '.grd2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.grd2>div{display:flex;flex-direction:column;gap:6px;min-width:0}',
    '.grdh{margin:0;color:var(--mut);font-size:12px}',
    '.grds{display:flex;flex-wrap:wrap;gap:6px}',
    R + '.grds button{flex:1 1 0;min-height:38px;padding:6px 12px;border-radius:8px;border:1px solid var(--line)!important;background:rgba(128,138,158,.1)!important;color:var(--ink)!important;font:inherit;cursor:pointer}',
    R + '.grds button.on{background:#2F6FDE!important;border-color:#2F6FDE!important;color:#fff!important}',
    '.grdwbi{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px;align-items:center}',
    '.grdwbi .s svg,.grdpb .s svg,.grdm .grdadd svg,.grdf .s svg{width:16px;height:16px;vertical-align:-3px;margin-right:6px}',
    '.grdwbs{display:flex;flex-wrap:wrap;gap:6px}.grdwbs:empty,.grdprs:empty{display:none}',
    '.grdchip{display:inline-flex;align-items:center;gap:2px;padding:3px 3px 3px 10px;border:1px solid var(--line);border-radius:999px;background:var(--bg);font:600 12.5px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}.grdchip a{color:var(--ink);margin-right:6px}',
    R + '.grdchip button{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;min-height:0;padding:0;margin:0;border-radius:50%;border:0!important;background:none!important;color:var(--mut)!important;cursor:pointer}.grdchip button svg{width:12px;height:12px}',
    '.grdm .grdadd{align-self:flex-start}',
    '.grdprs{display:flex;flex-direction:column;gap:8px}.grdpr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center}',
    R + '.grdth.big{margin:0}.grdth.big img,.grdth.big>svg{width:56px;height:56px}',
    '.grdpb{display:flex;flex-wrap:wrap;gap:6px}',
    '.grdfls{display:flex;flex-direction:column;gap:8px}.grdfls:empty{display:none}',
    '.grdfl{display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--line);border-radius:12px;min-width:0}',
    '.grdext{flex:none;display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:9px;background:rgba(20,170,160,.16);color:var(--ink);font:700 11px var(--disp)}',
    '.grdfn{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.35;overflow-wrap:anywhere}.grdfn small{color:var(--mut)}',
    '.grdfl .ico{flex:none}html[data-mob="1"] .grdfl .ico{width:44px;height:44px}',
    '.grdsp{width:16px;height:16px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--orange);animation:grdrot .8s linear infinite}@keyframes grdrot{to{rotate:360deg}}@media (prefers-reduced-motion:reduce){.grdsp{animation:none}}',
    '.grdpj{display:inline-flex;align-items:center;gap:3px;color:var(--mut);font-size:12.5px;white-space:nowrap}.grdpj svg{width:14px;height:14px}',
    '.grdf{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:14px}.grdf>span{flex:1}',
    R + '.grdf .grdsup{color:#E5484D!important}',
    '.grdmob .grdc{margin:0 0 10px;padding:12px;gap:10px 12px}.grdmob .grdc:hover{transform:none}.grdmob .grdcd{width:78px;min-height:64px}.grdmob .grdcm{flex-basis:160px}',
    '.grdqa{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%}',
    R + '.grdqa button{display:flex;align-items:center;justify-content:center;gap:8px;width:auto;min-height:46px;margin:0;padding:8px;border-radius:12px;border:1px solid var(--line)!important;background:rgba(128,138,158,.1)!important;color:var(--ink)!important;font:600 15px var(--disp);box-shadow:none!important;cursor:pointer}',
    R + '.grdqa button svg{width:22px;height:22px;margin:0}',
    '.grdmob .grdc{align-items:flex-start;flex-wrap:wrap}.grdmob .grdcm{flex:1 1 0}.grdmob .grddt svg{display:none}.grdmob .grddt,.grdmob .grddt>span{white-space:normal}.grdmob .gph{white-space:normal}',
    '@media(max-width:600px){.grdwbi{grid-template-columns:1fr 1fr}.grdwbi input{grid-column:1/-1}}'
  ].join('\n');
  document.head.appendChild(st);
})();
