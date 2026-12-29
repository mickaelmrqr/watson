// Todo List personnelle (v4.324) : v4.379 : un todo « Une fois » terminé reste jusqu'à ce que son propriétaire le supprime (poubelle, ou « Tout supprimer ») ; références FSC ; v4.374 + bordereaux (lien Sherloc, tout copier, scan) et photos avec légende (rangées sur le serveur) ; v4.375 : ajout direct depuis la fiche ; v4.376 : la pastille des envois compte les modifications de la Todo List
// Rangée dans les préférences du compte (prefs.tdl), comme la RoadMap : chacun ne voit que ses tâches.
// Les changements sont rejoués sur la version la plus récente du serveur avant d'être enregistrés
// (pour qu'un PC resté ouvert n'écrase pas ce qui a été fait sur le téléphone).
(function () {
  'use strict';
  const PAGE = 'MYTODO';
  const COLS = [['todo', 'À faire'], ['doing', 'En cours'], ['done', 'Terminé']];
  const JOURS_S = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const MAXLEN = 20000;   // toutes les préférences d'un compte tiennent dans une seule case de la feuille (50 000 caractères)
  const MAXL = 8;
  const MAXB = 30, MAXP = 8, MAXC = 80;   // v4.374 : bordereaux, photos et longueur d'une légende, par todo
  // v4.379 : une référence FSC (8 chiffres, un point, 6 chiffres) garde son point
  const neuf = typeof isFsc === 'function';   // index.html encore ancien dans le cache : on reste sur Sherloc
  const fsc = v => neuf && isFsc(v), href = v => neuf ? wbUrl(v) : SHERLOC + encodeURIComponent(v), app = v => neuf ? wbApp(v) : 'Sherloc';
  const wbOf = v => { const s = String(v == null ? '' : v).trim().toUpperCase(); return fsc(s) ? s : s.replace(/[^A-Z0-9]/g, ''); };

  // ---------------------------------------------------------- Règles
  const today = () => absIso(new Date());
  const dow = d => ((d.getDay() + 6) % 7) + 1;
  const isHol = d => !!frHol(d.getFullYear())[absIso(d)];
  const norm = raw => ({items: (raw && Array.isArray(raw.items) ? raw.items : []).filter(x => x && x.id && x.t).map(x => ({
    id: String(x.id), t: String(x.t), x: String(x.x || ''),
    l: (Array.isArray(x.l) ? x.l : []).filter(y => y && y.u).map(y => ({u: String(y.u), n: String(y.n || '')})),
    r: ['days', 'week', 'once'].includes(x.r) ? x.r : 'days',
    j: (Array.isArray(x.j) ? x.j : []).map(Number).filter(n => n >= 1 && n <= 7),
    d: String(x.d || ''), s: x.s === 'doing' || x.s === 'done' ? x.s : '', sd: String(x.sd || ''),
    ic: /^[a-z0-9]{1,20}$/.test(String(x.ic || '')) ? String(x.ic) : '',   // v4.326 : icône (même liste que la RoadMap)
    b: [...new Set((Array.isArray(x.b) ? x.b : []).map(wbOf).filter(v => v && v.length <= 40))].slice(0, MAXB),   // v4.374 : bordereaux
    p: (Array.isArray(x.p) ? x.p : []).filter(y => y && /^[A-Za-z0-9_-]{1,40}$/.test(String(y.i || ''))).map(y => ({i: String(y.i), c: String(y.c || '').slice(0, MAXC)})).slice(0, MAXP)   // v4.374 : photos (identifiant du fichier sur le serveur + légende)
  }))});
  // Une tâche répétée repart « À faire » chaque jour ; une ponctuelle garde son étape jusqu'au bout
  const state = (it, day) => it.r === 'once' ? (it.s || 'todo') : (it.sd === day && it.s ? it.s : 'todo');
  const fini = it => it.r === 'once' && it.s === 'done';   // v4.379 : terminé pour de bon ; il reste affiché tant qu'on ne le supprime pas
  function visible(it, date) {
    const day = absIso(date);
    if (it.r === 'once') return fini(it) || !it.d || it.d <= day;
    if (isHol(date)) return false;
    return it.r === 'week' ? it.j.includes(dow(date)) : dow(date) <= 5;
  }
  const dmy = v => v ? v.slice(8, 10) + '/' + v.slice(5, 7) : '';
  function recLabel(it) {
    if (it.r === 'days') return 'Tous les jours travaillés';
    if (it.r === 'week') {
      const j = it.j.slice().sort();
      return j.length === 1 ? 'Tous les ' + ['lundis', 'mardis', 'mercredis', 'jeudis', 'vendredis', 'samedis', 'dimanches'][j[0] - 1] : j.map(n => JOURS_S[n - 1]).join(' · ');
    }
    return it.d > today() ? 'Une fois · prévue le ' + dmy(it.d) : 'Une fois · depuis le ' + dmy(it.d);
  }
  // Une modification = une opération, qu'on peut rejouer sans risque sur une version plus récente
  function apply(d, o) {
    const i = d.items.findIndex(x => x.id === o.id);
    if (o.k === 'save') {
      const nv = Object.assign({}, o.item, {s: '', sd: ''});
      if (i >= 0) {
        const old = d.items[i];
        if (old.r === nv.r && (nv.r !== 'once' || old.d === nv.d)) { nv.s = old.s; nv.sd = old.sd; }
        if (o.place) d.items.splice(i, 1); else { d.items[i] = nv; return d; }
      }
      if (o.place === 'top') d.items.unshift(nv); else d.items.push(nv);
      return d;
    }
    if (i < 0) return d;
    const it = d.items[i];
    if (o.k === 'del') d.items.splice(i, 1);
    else if (o.k === 'state') { it.s = o.s === 'todo' ? '' : o.s; it.sd = o.day; }
    else if (o.k === 'add') {   // v4.375 : bordereaux et photos ajoutés depuis la fiche
      (o.b || []).forEach(c => { c = wbOf(c); if (c && c.length <= 40 && !it.b.includes(c) && it.b.length < MAXB) it.b.push(c); });
      (o.p || []).forEach(y => { if (y && /^[A-Za-z0-9_-]{1,40}$/.test(String(y.i || '')) && !it.p.some(z => z.i === String(y.i)) && it.p.length < MAXP) it.p.push({i: String(y.i), c: String(y.c || '').slice(0, MAXC)}); });
    }
    else if (o.k === 'top' || o.k === 'bot') { d.items.splice(i, 1); d.items[o.k === 'top' ? 'unshift' : 'push'](it); }
    else if (o.k === 'move' && o.ref !== o.id) {
      d.items.splice(i, 1);
      const j = d.items.findIndex(x => x.id === o.ref);
      d.items.splice(j < 0 ? d.items.length : j + (o.after ? 1 : 0), 0, it);
    }
    return d;
  }
  const photoIds = d => new Set([].concat(...d.items.map(x => x.p.map(y => y.i))));

  // ---------------------------------------------------------- Enregistrement
  let Q = [], flushing = false, lastPull = 0;
  // v4.436 : ce qui n'est pas encore parti reste sur l'appareil (appli fermée trop vite = repris à l'ouverture suivante)
  const qCle = () => 'wtdlq:' + String(ME && ME.email || '').toLowerCase();
  function qGarde() { try { if (!ME) return; if (Q.length) localStorage.setItem(qCle(), JSON.stringify(Q)); else localStorage.removeItem(qCle()); } catch (e) {} }
  const qReprise = setInterval(() => {
    try {
      if (typeof ME === 'undefined' || !ME || typeof enqueue !== 'function') return;
      clearInterval(qReprise);
      const l = JSON.parse(localStorage.getItem(qCle()) || '[]').filter(o => o && o.k && Date.now() - (o.at || 0) < 7 * 86400000);
      if (l.length) { Q.push(...l); wqTdl(); redraw(); send(); } else localStorage.removeItem(qCle());
    } catch (e) {}
  }, 1500);
  // v4.376 : la pastille des envois (en haut de page) compte aussi les modifications de la Todo List, jusqu'à ce que le serveur les ait gardées
  function wqTdl() {
    try {
      if (typeof WREG === 'undefined' || typeof wqDraw !== 'function') return;
      if (typeof WQ_LAB !== 'undefined' && !WQ_LAB.tdl) WQ_LAB.tdl = 'Todo List : modification';
      [...WREG.keys()].filter(k => String(k).startsWith('tdl:')).forEach(k => WREG.delete(k));
      Q.forEach((o, i) => WREG.set('tdl:' + i, {a: 'tdl', p: {}, t: o.at || Date.now()}));
      wqDraw();
    } catch (e) {}
  }
  const data = () => { const d = norm(ME && ME.prefs && ME.prefs.tdl); Q.forEach(o => apply(d, o)); return d; };
  const keepSession = m => { if (m && m.session) { token = m.session; try { localStorage.setItem('wst', token); } catch (e) {} } };
  const remember = () => { try { const c = LC.get('me'); if (c) LC.put('me', '', Object.assign({}, c.d, {prefs: ME.prefs})); } catch (e) {} };
  // Ce que le serveur doit avoir gardé (l'ordre, les étapes et le contenu de chaque todo)
  const empreinte = d => JSON.stringify(d.items.map(x => [x.id, x.s, x.sd, x.r, x.j, x.d, x.t.trim(), x.x.trim(), x.l.length, x.ic, x.b.join(','), x.p.map(y => y.i + ':' + y.c).join('|')]));
  async function flush() {
    let essais = 0;
    try {
      while (Q.length) {
        const ops = Q.slice(), m = await api('me'); keepSession(m);
        const base = norm(m.prefs && m.prefs.tdl), avant = photoIds(base); ops.forEach(o => apply(base, o));
        const apres = photoIds(base);
        await apiRaw('profile_set', {data: {prefs_patch: {tdl: base}}});
        // Relecture : si le serveur n'a pas gardé la modification, on la renvoie
        const v = await api('me'); keepSession(v);
        const lu = norm(v.prefs && v.prefs.tdl), voulu = norm(v.prefs && v.prefs.tdl); ops.forEach(o => apply(voulu, o));
        if (empreinte(voulu) !== empreinte(lu)) { if (++essais < 3) continue; throw new Error('La Todo List n’a pas été enregistrée, nouvel essai automatique'); }
        essais = 0;
        ME.prefs = Object.assign({}, ME.prefs, {tdl: lu}); remember();
        Q.splice(0, ops.length); qGarde(); wqTdl();
        dropFiles([...avant].filter(i => !apres.has(i)));   // photos d'un todo supprimé, ou retirées d'un todo
        redraw();
      }
    } finally { flushing = false; wqTdl(); }
  }
  function send() { if (flushing || !Q.length) return; flushing = true; enqueue(flush, null, 'tdl'); }
  function commit(...ops) { const t = Date.now(); ops.forEach(o => { if (!o.at) o.at = t; }); Q.push(...ops); qGarde(); wqTdl(); redraw(); send(); }
  // Appelé avant tout autre enregistrement des préférences : on repart de la Todo List du serveur
  window.tdlGuard = async prefs => {
    if (!prefs) return;
    const m = await api('me'); keepSession(m);
    const d = norm(m.prefs && m.prefs.tdl); Q.forEach(o => apply(d, o));
    if ((m.prefs && m.prefs.tdl) || d.items.length) { prefs.tdl = d; if (ME.prefs) ME.prefs.tdl = d; }
  };
  async function pull(force) {
    if (!ME || Q.length || flushing || pending > 0 || (!force && Date.now() - lastPull < 60000)) return;
    lastPull = Date.now();
    try {
      const m = await api('me'); keepSession(m);
      if (Q.length || flushing || pending > 0) return;
      const t = m.prefs && m.prefs.tdl;
      if (JSON.stringify(norm(t)) === JSON.stringify(norm(ME.prefs && ME.prefs.tdl))) return;
      ME.prefs = Object.assign({}, ME.prefs, {tdl: t}); remember(); redraw();
    } catch (e) {}
  }

  // ---------------------------------------------------------- Menu et bulles
  function counts() {
    const now = new Date(), day = today(), v = data().items.filter(x => visible(x, now));
    return {todo: v.filter(x => state(x, day) === 'todo').length, doing: v.filter(x => state(x, day) === 'doing').length};
  }
  const nb = n => n > 99 ? '99+' : n;
  // v4.414 : sur PC la Todo List est un onglet de l'Accueil (sauf comptes partenaires, dont l'accueil est Suivi Spark)
  const enAccueil = () => typeof accPaint === 'function' && !(ME && ME.rights.PARTENAIRE);
  window.tdlBtn = () => enAccueil() ? '' : '<button class="mod" data-m="' + PAGE + '"><span class="mi">' + IC.TODO + '</span><span><b>Todo List</b></span></button>';
  window.tdlBadges = () => {
    if (!ME) return;
    const c0 = counts(), tn = document.getElementById('accTdN'); if (tn) tn.textContent = c0.todo + c0.doing || '';
    const b = document.querySelector('#seg .mod[data-m="' + (enAccueil() ? '_home' : PAGE) + '"]'); if (!b) return;
    const old = b.querySelector(':scope > .mtn'); if (old) old.remove();
    const mi = b.querySelector('.mi'); if (!mi) return;
    // v4.387 : une seule bulle sur l'icône, à faire + en cours
    const c = counts(), n = c.todo + c.doing, h = n ? '<i title="À faire : ' + c.todo + ' · En cours : ' + c.doing + '">' + nb(n) + '</i>' : '';
    let w = mi.querySelector(':scope > .tdbub');
    if (!h) { if (w) w.remove(); return; }
    if (!w) { w = document.createElement('span'); w.className = 'tdbub'; mi.appendChild(w); }
    if (w.innerHTML !== h) w.innerHTML = h;
  };
  window.tdlMobB = () => { const c = counts(), n = c.todo + c.doing; return n ? '<i class="msb o">' + nb(n) + '</i>' : ''; };

  // ---------------------------------------------------------- Affichage
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  const links = (it, cls) => it.l.length ? '<span class="' + cls + '">' + it.l.map(y => '<a href="' + esc(y.u) + '" target="_blank" rel="noopener noreferrer" draggable="false">' + IC.open + '<em>' + esc(y.n || host(y.u)) + '</em></a>').join('') + '</span>' : '';
  // ---- v4.374 : photos (miniatures gardées en mémoire, photo entière demandée au clic) et bordereaux
  const TF = {map: {}, at: 0, busy: false, tm: 0}, FULL = {};
  async function loadThumbs() {
    if (TF.busy) return; TF.busy = true; let neuf = false;
    try { const l = await api('tdl_files'); (Array.isArray(l) ? l : []).forEach(f => { if (!TF.map[f.id] || TF.map[f.id].thumb !== f.thumb) neuf = true; TF.map[f.id] = f; }); } catch (e) {}
    TF.busy = false; TF.at = Date.now();
    if (neuf) redraw();
  }
  function want() {   // des photos de la liste dont on n'a pas la miniature : on les demande au serveur (une fois toutes les 20 s au plus)
    if (TF.tm || TF.busy || (TF.at && Date.now() - TF.at < 20000) || !ME) return;
    if (!data().items.some(x => x.p.some(y => !TF.map[y.i]))) return;
    TF.tm = setTimeout(() => { TF.tm = 0; loadThumbs(); }, 40);
  }
  // v4.446 : photos en route vers le serveur : visibles tout de suite (voile « envoi en cours »), rattachées au todo dès qu'elles sont arrivées
  const PEND = {}, RATE = {};   // par todo : photos qui partent, photos refusées (reproposées dans la fiche)
  const enRoute = id => PEND[id] || [];
  function ote(id, y) { PEND[id] = enRoute(id).filter(x => x !== y); if (!PEND[id].length) delete PEND[id]; delete TF.map[y.t]; }
  function envoiPhotos(id, liste) {
    liste.forEach(y => { y.t = 'tmp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); TF.map[y.t] = {id: y.t, tid: id, nom: y.name, mime: y.mime, thumb: y.thumb}; });
    PEND[id] = enRoute(id).concat(liste); redraw();
    liste.forEach(y => enqueue(async () => {
      const r = await api('tdl_file_add', {tid: id, name: y.name, mime: y.mime, b64: y.b64, thumb: y.thumb});
      TF.map[r.id] = {id: r.id, tid: id, nom: y.name, mime: y.mime, thumb: y.thumb};
      FULL[r.id] = {mime: y.mime, b64: y.b64, nom: y.name}; const k = Object.keys(FULL); if (k.length > 6) delete FULL[k[0]];
      ote(id, y);
      if (!data().items.some(x => x.id === id)) dropFiles([r.id]);   // todo supprimé entre-temps
      else commit({k: 'add', id, p: [{i: r.id, c: y.c.trim().slice(0, MAXC)}]});
    }, () => {
      ote(id, y);
      if (V.mode === 'view' && V.id === id) { V.q.np.push(y); redraw(); qDraw(); } else { (RATE[id] || (RATE[id] = [])).push(y); redraw(); }
      toast('Photo non envoyée : ouvre le todo pour réessayer');
    }, 'tdlph'));
  }
  function dropFiles(ids) {
    if (!ids || !ids.length) return;
    ids.forEach(i => { delete TF.map[i]; delete FULL[i]; });
    api('tdl_file_del', {ids}).catch(() => {});
  }
  const wbs = (it, cls) => it.b.length ? '<div class="tdlw ' + (cls || '') + '">' + it.b.map(n => '<a class="tdlwb" href="' + esc(href(n)) + '" target="_blank" rel="noopener noreferrer" draggable="false" title="Ouvrir dans ' + app(n) + '">' + esc(n) + '</a>').join('') +
    '<button type="button" class="tdlcp" data-cpall="1" title="Copier ' + (it.b.length > 1 ? 'les ' + it.b.length + ' bordereaux' : 'le bordereau') + '" aria-label="Copier ' + (it.b.length > 1 ? 'les ' + it.b.length + ' bordereaux' : 'le bordereau') + '">' + IC.copy + (it.b.length > 1 ? '<em>Tout copier</em>' : '') + '</button></div>' : '';
  const phThumb = y => { const f = TF.map[y.i]; return f && f.thumb ? '<img alt="" draggable="false" src="data:image/jpeg;base64,' + f.thumb + '">' : IC.camera; };
  const toutes = it => it.p.concat(enRoute(it.id).map(y => ({i: y.t, c: y.c, envoi: true})));
  const phs = it => { const l = toutes(it); return l.length ? '<div class="tdlps">' + l.map(y => '<button type="button" class="tdlph' + (y.envoi ? ' sync' : '') + '" data-ph="' + esc(y.i) + '" draggable="false" title="' + esc(y.c || 'Photo') + '" aria-label="Voir la photo' + (y.c ? ' : ' + esc(y.c) : '') + '">' + phThumb(y) + (y.c ? '<small>' + esc(y.c) + '</small>' : '') + '</button>').join('') + '</div>' : ''; };
  const plur = (n, a, b) => n + ' ' + (n > 1 ? b : a);
  async function copyAll(id) {
    const it = data().items.find(x => x.id === id); if (!it || !it.b.length) return;
    const txt = it.b.join('\n'); let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {
      try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (x) {}
    }
    toast(ok ? 'Copié : ' + plur(it.b.length, 'bordereau', 'bordereaux') : 'Copie impossible');
  }
  async function showPh(id) {
    const y = data().items.reduce((a, it) => a || it.p.find(q => q.i === id), null) || {c: ''};
    const loc = Object.values(PEND).flat().find(x => x.t === id);
    if (loc) return viewImg('data:' + loc.mime + ';base64,' + loc.b64, loc.name, loc.c);
    const vu = FULL[id];
    if (vu) return viewImg('data:' + vu.mime + ';base64,' + vu.b64, vu.nom, y.c);
    const th = TF.map[id] && TF.map[id].thumb;
    await viewLazy(th ? 'data:image/jpeg;base64,' + th : '', (TF.map[id] || {}).nom, y.c, async () => {
      const f = await api('tdl_file_get', {id}), k = Object.keys(FULL); if (k.length >= 6) delete FULL[k[0]]; FULL[id] = f;
      return ['data:' + f.mime + ';base64,' + f.b64, f.nom];
    });
  }
  const rmI = k => { try { return k && window.rmIcons ? window.rmIcons.svg(k) : ''; } catch (e) { return ''; } };
  const delB = cls => '<button type="button"' + cls + ' title="Supprimer ce todo" aria-label="Supprimer ce todo">' + IC.trash + '</button>';
  // v4.425 : ma photo sur chaque todo (la liste est personnelle)
  const moiAv = () => { try { return ME && typeof upic === 'function' ? '<span class="tdlav" data-dern="' + esc(ME.email) + '" data-sz="18" style="display:inline-flex;vertical-align:middle;margin-left:8px;line-height:0">' + upic(ME.email, 18) + '</span>' : ''; } catch (e) { return ''; } };
  const rail = k => '<span class="rail">' + stIc({todo: 'A_FAIRE', doing: 'EN_COURS', done: 'TERMINE'}[k] || 'A_FAIRE') + '</span>';   // v4.433 : icône de l'étape et ligne de couleur
  const card = (it, k) => { const ex = links(it, 'tdll') + wbs(it) + phs(it); return '<div class="rmi mv tdli rl-' + {todo: 'a', doing: 'c', done: 'r'}[k] + '" tabindex="0" draggable="true" data-id="' + esc(it.id) + '">' + rail(k) + '<b>' + rmI(it.ic) + esc(it.t) + '</b>' + (it.x ? '<span class="tdlx">' + esc(it.x) + '</span>' : '') + (ex ? '<div class="tdle">' + ex + '</div>' : '') + '<small class="tdlr">' + recLabel(it) + moiAv() + '</small>' +
    '<span class="rmo"><button type="button" data-e="1" title="Modifier ce todo" aria-label="Modifier ce todo">' + IC.pencil + '</button>' + (k === 'done' ? (fini(it) ? delB(' class="tdld" data-d="1"') : '') : '<button type="button" data-p="top" title="Mettre en haut de la liste" aria-label="Mettre en haut de la liste">▲</button><button type="button" data-p="bot" title="Mettre en bas de la liste" aria-label="Mettre en bas de la liste">▼</button>') + '</span></div>'; };
  const viderB = L => L.some(fini) ? '<button type="button" class="tdlvd" data-t="vider" title="Supprimer tous les todo « Une fois » terminés">' + IC.trash + 'Tout supprimer</button>' : '';
  MOB_IC.mytodo = '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="m8.5 13 2.5 2.5 4.5-5"/>';
  const EMPTY = {todo: 'Rien à faire', doing: 'Rien en cours', done: 'Rien de terminé'};
  const dayTitle = () => new Date().toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});

  // sélection de plusieurs todo (appui long, voir multi.js)
  window.tdlSel = {
    nom: 'todo', archive: false, delPlus: ', ainsi que leurs répétitions',
    items: () => { const now = new Date(); return data().items.filter(x => visible(x, now)); },
    arch: () => false,
    ecrit: () => true,
    steps: () => COLS.map(([k, l]) => [k, l, {todo: 'A_FAIRE', doing: 'EN_COURS', done: 'TERMINE'}[k], k === 'done']),
    stepOf: it => state(it, today()),
    stepCan: () => true,
    setStep: (l, s) => { const day = today(); commit(...l.map(it => ({k: 'state', id: it.id, s, day}))); toast(plur(l.length, 'todo déplacé', 'todo déplacés')); },
    archCan: () => false,
    delCan: () => true,
    del: l => { commit(...l.map(it => ({k: 'del', id: it.id}))); toast(plur(l.length, 'todo supprimé', 'todo supprimés')); },
    spec: l => window.wxSpecTodo(l)
  };

  window.tdlOpen = () => {
    const btns = '<button type="button" class="s" id="tdlMan"><span>Gérer<span class="lg"> les todo</span></span></button><button type="button" class="s nvb" id="tdlNew">' + IC.plus + '<span>Nouveau<span class="lg"> todo</span></span></button>';
    if (enAccueil() && accOn()) accPaint('todo', btns, '<div id="tdlBody"></div>');
    else $('#main').innerHTML = '<div class="pg absb" data-m="' + PAGE + '"><div class="abh"><h3>Todo List <small id="tdlDay"></small></h3>' + btns + '</div><div id="tdlBody"></div></div>';
    $('#tdlMan').onclick = () => open('list');
    $('#tdlNew').onclick = () => edit(null, '');
    const h = $('#tdlBody');
    h.addEventListener('click', e => {
      if (e.target.closest('a')) return;
      if (e.target.closest('[data-t="vider"]')) return vider();
      const c = e.target.closest('.tdli'); if (!c) return;
      if (e.target.closest('[data-d]')) return remove(c.dataset.id);
      if (e.target.closest('[data-cpall]')) return copyAll(c.dataset.id);   // v4.374
      const ph = e.target.closest('[data-ph]'); if (ph) return showPh(ph.dataset.ph);
      const p = e.target.closest('[data-p]'); if (p) return commit({k: p.dataset.p, id: c.dataset.id});
      if (e.target.closest('[data-e]')) return edit(c.dataset.id, '');   // v4.329 : crayon = modifier directement
      open('view', c.dataset.id);
    });
    h.addEventListener('keydown', e => { if (e.target.classList.contains('tdli') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open('view', e.target.dataset.id); } });
    h.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.tdli'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('drg'); });
    h.addEventListener('dragend', () => { h.querySelectorAll('.drg,.ov').forEach(x => x.classList.remove('drg', 'ov')); });
    h.addEventListener('dragover', e => { const col = e.target.closest('.rmc'); if (!col || !h.querySelector('.drg')) return; e.preventDefault(); h.querySelectorAll('.rmc.ov').forEach(x => { if (x !== col) x.classList.remove('ov'); }); col.classList.add('ov'); });
    h.addEventListener('drop', e => {
      const col = e.target.closest('.rmc'); if (!col) return; e.preventDefault(); col.classList.remove('ov');
      drop(e.dataTransfer.getData('text/plain'), col, e.clientY);
    });
    draw(); pull(true);
  };
  function drop(id, col, y) {
    const d = data(), day = today(), it = d.items.find(x => x.id === id); if (!it) return;
    const st = col.dataset.st, from = state(it, day), ops = [];
    if (st !== from) ops.push({k: 'state', id, s: st, day});
    if (st !== 'done') {
      // place choisie = devant la première carte dont le milieu est sous la souris
      const cards = [...col.querySelectorAll('.tdli')].filter(c => c.dataset.id !== id);
      const next = cards.find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (next) ops.push({k: 'move', id, ref: next.dataset.id, after: false});
      else if (st === from && cards.length) ops.push({k: 'move', id, ref: cards[cards.length - 1].dataset.id, after: true});
    }
    if (ops.length) commit(...ops);
  }
  function draw() {
    const h = $('#tdlBody'); if (!h || cur !== PAGE) return;
    want();
    const now = new Date(), day = today(), vis = data().items.filter(x => visible(x, now));
    const keep = [...h.querySelectorAll('.rmls')].map(x => x.scrollTop), foc = h.contains(document.activeElement) && document.activeElement.closest('.tdli');
    const fid = foc ? foc.dataset.id : '';
    const jour = $('#tdlDay'); if (jour) jour.textContent = dayTitle();   // v4.415 : pas de date sur l'Accueil
    h.innerHTML = '<div class="rmg tdlg">' + COLS.map(([k, l]) => { const L = vis.filter(x => state(x, day) === k); return '<section class="rmc" data-st="' + k + '"><div class="rmh tete e-' + {todo: 'a', doing: 'c', done: 'r'}[k] + '">' + tete({todo: 'l', doing: 'c', done: 'r'}[k], L.length, l) + (k === 'done' ? viderB(L) : '') + '</div><div class="rmls">' + (L.map(x => card(x, k)).join('') || '<p class="tdlv">' + EMPTY[k] + '</p>') + '</div></section>'; }).join('') + '</div>';
    h.querySelectorAll('.rmls').forEach((x, i) => { x.scrollTop = keep[i] || 0; });
    if (fid) { const c = h.querySelector('.tdli[data-id="' + CSS.escape(fid) + '"]'); if (c) c.focus({preventScroll: true}); }
  }
  function redraw() {
    draw(); window.tdlBadges();
    if (V.mode === 'list' || V.mode === 'view') modalDraw();
    if (typeof MOB !== 'undefined' && MOB.on && ['mytodo', 'home'].includes(MOB.view)) mobRender();
  }

  // ---------------------------------------------------------- Fenêtres : liste, fiche, formulaire
  const V = {mode: '', id: '', back: '', f: null, dirty: false, pick: false, q: {np: [], pend: ''}};   // q : ajouts faits depuis la fiche (photos pas encore envoyées, numéro en cours de frappe)
  const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'mTdl'; modal.innerHTML = '<div class="sheet" id="sTdl"></div>'; document.body.appendChild(modal);
  const sheet = modal.firstChild;
  function open(mode, id) { V.mode = mode; V.id = id || ''; V.back = ''; V.q = {np: mode === 'view' && RATE[id] ? RATE[id].splice(0) : [], pend: ''}; sheet.dataset.vid = ''; modalDraw(); modal.classList.add('on'); }
  function discard() { const f = V.f; if (V.mode === 'form' && f && f.up && f.up.length) { const u = f.up; f.up = []; dropFiles(u); } }   // photos envoyées pour un formulaire abandonné
  function close() { discard(); V.mode = ''; V.f = null; V.dirty = false; V.pick = false; V.q = {np: [], pend: ''}; sheet.dataset.vid = ''; modal.classList.remove('on'); }
  function back() { if (V.mode === 'form' && V.back) { discard(); V.mode = V.back; V.f = null; V.dirty = false; V.pick = false; return modalDraw(); } close(); }
  // v4.436 : on demande avant de perdre un texte commencé
  function quitter() {
    if (V.mode === 'form' && V.dirty && typeof ask === 'function') return ask('Fermer sans enregistrer ?', 'Le texte saisi sera perdu.', 'Fermer').then(ok => { if (ok) back(); });
    back();
  }
  function edit(id, from) {
    const it = id && data().items.find(x => x.id === id);
    V.f = it ? Object.assign({}, it, {l: it.l.map(y => Object.assign({}, y)), j: it.j.slice(), b: it.b.slice(), p: it.p.map(y => Object.assign({}, y)), np: [], up: [], pend: '', place: ''})
      : {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: '', x: '', ic: '', l: [], b: [], p: [], np: [], up: [], pend: '', r: 'days', j: [], d: today(), place: 'bot', nouveau: true};
    if (!V.f.d) V.f.d = today();
    if (!V.f.l.length) V.f.l = [{u: '', n: ''}];
    V.back = from; V.mode = 'form'; V.dirty = false; V.pick = false; modalDraw(); modal.classList.add('on');
    if (!it && !(typeof MOB !== 'undefined' && MOB.on)) $('#tdlT').focus();
  }
  const icPick = f => {
    const R = window.rmIcons; if (!R) return '';
    return '<div class="tdlic"><button type="button" class="s" data-t="icopen" aria-expanded="' + !!V.pick + '">' + (rmI(f.ic) || '') + (f.ic ? 'Changer l’icône' : 'Choisir une icône') + '</button>' + (f.ic ? '<button type="button" class="s" data-t="icno">Sans icône</button>' : '') + '</div>' +
      (V.pick ? '<div class="rmig tdlig">' + R.list.map(i => '<button type="button" class="rmic' + (f.ic === i[0] ? ' on' : '') + '" data-t="icset" data-v="' + i[0] + '" title="' + esc(i[1]) + '" aria-label="' + esc(i[1]) + '">' + R.raw(i) + '<small>' + esc(i[1]) + '</small></button>').join('') + '</div>' : '');
  };
  const head = (title, sub) => '<div class="sh"><div class="tt"><h3>' + title + '</h3>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div><button type="button" class="ico sm" data-t="x" title="Fermer" aria-label="Fermer">' + IC.close + '</button></div>';
  const seg = (name, opts, val) => '<div class="tdls" data-g="' + name + '">' + opts.map(o => '<button type="button" data-t="seg" data-v="' + o[0] + '" class="' + (String(val) === String(o[0]) ? 'on' : '') + '" aria-pressed="' + (String(val) === String(o[0])) + '">' + o[1] + '</button>').join('') + '</div>';
  function modalDraw() {
    const d = data(), day = today();
    want();
    if (V.mode === 'list') {
      const sc = sheet.scrollTop;
      sheet.innerHTML = head('Mes todo', 'Visibles par toi seul') + '<div class="tdlm"><button type="button" class="s nvb" data-t="new">' + IC.plus + 'Nouveau todo</button>' +
        (d.items.map(it => '<div class="tdlrow" data-id="' + esc(it.id) + '"><button type="button" class="tdlo" data-t="edit"><b>' + rmI(it.ic) + esc(it.t) + '</b><small>' + recLabel(it) + (it.l.length ? ' · ' + it.l.length + ' lien' + (it.l.length > 1 ? 's' : '') : '') + (it.b.length ? ' · ' + plur(it.b.length, 'bordereau', 'bordereaux') : '') + (it.p.length ? ' · ' + plur(it.p.length, 'photo', 'photos') : '') + '</small></button><button type="button" class="ico sm" data-t="edit" title="Modifier" aria-label="Modifier">' + IC.pencil + '</button><button type="button" class="ico sm tdld" data-t="del" title="Supprimer" aria-label="Supprimer">' + IC.trash + '</button></div>').join('') || '<p class="tdlv">Aucun todo enregistré.</p>') + '</div>';
      sheet.scrollTop = sc;
    } else if (V.mode === 'view') {
      const it = d.items.find(x => x.id === V.id); if (!it) return close();
      const vis = visible(it, new Date());
      const hd = head(rmI(it.ic) + esc(it.t), recLabel(it));
      const top = (it.x ? '<p class="tdlfull">' + esc(it.x) + '</p>' : '') + links(it, 'tdll col') + wbs(it, 'col') + (toutes(it).length ? '<div class="tdlpg">' + toutes(it).map(y => '<figure><button type="button" class="tdlph' + (y.envoi ? ' sync' : '') + '" data-ph="' + esc(y.i) + '" aria-label="Voir la photo' + (y.c ? ' : ' + esc(y.c) : '') + '">' + phThumb(y) + '</button>' + (y.c ? '<figcaption>' + esc(y.c) + '</figcaption>' : '') + '</figure>').join('') + '</div>' : '');
      const bot = (vis ? '<label>Étape</label>' + seg('st', COLS, state(it, day)) : '<p class="tdlv">Pas prévu aujourd’hui.</p>') +
        '<label>Priorité</label><div class="tdls"><button type="button" data-t="top">▲ Haut de liste</button><button type="button" data-t="bot">▼ Bas de liste</button></div>' +
        '<div class="tdlf"><button type="button" class="s" data-t="edit">Modifier</button></div>';
      if (sheet.dataset.vid !== V.id || !$('#tdlVt')) {   // v4.375 : première fois (ou retour du formulaire) : tout dessiner
        sheet.innerHTML = hd + '<div class="tdlm"><div class="tdlm" id="tdlVt"></div>' + qBlock() + '<div class="tdlm" id="tdlVb"></div></div>';
        sheet.dataset.vid = V.id; qDraw();
      } else sheet.querySelector('.sh').outerHTML = hd;
      $('#tdlVt').innerHTML = top; $('#tdlVb').innerHTML = bot;
    } else if (V.mode === 'form') {
      const f = V.f;
      sheet.innerHTML = head(f.nouveau ? 'Nouveau todo' : 'Modifier le todo', 'Visible par toi seul') + '<div class="tdlm">' +
        '<label for="tdlT">Titre</label><input id="tdlT" maxlength="120" autocomplete="off" value="' + esc(f.t) + '">' +
        '<label for="tdlX">Texte</label><textarea id="tdlX" rows="4" maxlength="1500">' + esc(f.x) + '</textarea>' +
        '<label for="tdlB">Bordereaux</label><div class="tdlwbs" id="tdlWbs">' + wbChips(f) + '</div>' +
        '<div class="tdlwbi"><input id="tdlB" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="300" placeholder="Numéro, puis Entrée" aria-label="Ajouter un bordereau" value="' + esc(f.pend) + '"><button type="button" class="s" data-t="wbadd">Ajouter</button><button type="button" class="s" data-t="wbscan">' + IC.scan + 'Scanner</button></div>' +
        '<p class="tdlh">Tape, colle ou scanne un ou plusieurs numéros : chacun ouvre Sherloc (ou FSC), et « Tout copier » les copie tous.</p>' +
        '<label>Photos</label><div id="tdlPh">' + phBlock(f) + '</div><input type="file" id="tdlF" accept="image/*" multiple hidden>' +
        '<label>Icône</label>' + icPick(f) +
        '<label>Liens</label>' + f.l.map((y, i) => '<div class="tdllk" data-i="' + i + '"><input class="tdlu" inputmode="url" autocomplete="off" maxlength="400" placeholder="Adresse (https://…)" aria-label="Adresse du lien" value="' + esc(y.u) + '"><input class="tdln" autocomplete="off" maxlength="60" placeholder="Nom" aria-label="Nom du lien" value="' + esc(y.n) + '"><button type="button" class="ico sm" data-t="lkdel" title="Retirer ce lien" aria-label="Retirer ce lien">' + IC.close + '</button></div>').join('') +
        (f.l.length < MAXL ? '<button type="button" class="s tdladd" data-t="lkadd">+ Ajouter un lien</button>' : '') +
        '<label>Répétition</label>' + seg('r', [['days', 'Jours travaillés'], ['week', 'Certains jours'], ['once', 'Une seule fois']], f.r) +
        (f.r === 'days' ? '<p class="tdlh">Du lundi au vendredi, hors jours fériés.</p>' : '') +
        (f.r === 'week' ? '<div class="tdls j">' + JOURS_S.map((n, i) => '<button type="button" data-t="day" data-v="' + (i + 1) + '" class="' + (f.j.includes(i + 1) ? 'on' : '') + '" aria-pressed="' + f.j.includes(i + 1) + '">' + n + '</button>').join('') + '</div>' : '') +
        (f.r === 'once' ? '<label for="tdlD">À partir du</label><input id="tdlD" type="date" value="' + esc(f.d) + '"><p class="tdlh">Reste affiché jusqu’à ce qu’il soit terminé.</p>' : '') +
        '<label>Priorité</label>' + seg('place', (f.nouveau ? [] : [['', 'Garder la place']]).concat([['top', '▲ Haut de liste'], ['bot', '▼ Bas de liste']]), f.place) +
        '<div class="tdlf"><button type="button" class="s" data-t="cancel">Annuler</button><button type="button" class="p" data-t="save">Enregistrer</button></div></div>';
    }
  }
  // ---- v4.374 : formulaire, bordereaux et photos
  // ---- v4.375 : bordereaux et photos ajoutés directement depuis la fiche (enregistrés tout de suite)
  const item = () => data().items.find(x => x.id === V.id);
  const coarse = () => { try { return matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } };
  const qBlock = () => '<div class="tdlq"><label for="tdlQ">Ajouter un bordereau ou une photo</label>' +
    '<div class="tdlwbi"><input id="tdlQ" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="300" placeholder="Numéro, puis Entrée" aria-label="Ajouter un bordereau" value="' + esc(V.q.pend) + '"><button type="button" class="s" data-t="qadd">Ajouter</button><button type="button" class="s" data-t="qscan">' + IC.scan + 'Scanner</button></div>' +
    '<div class="tdlqb">' + (coarse() ? '<button type="button" class="s" data-t="qcam">' + IC.camera + 'Prendre une photo</button><button type="button" class="s" data-t="qgal">Galerie</button>' : '<button type="button" class="s" data-t="qgal">' + IC.camera + 'Ajouter des photos</button>') + '</div>' +
    '<input type="file" id="tdlFQ" accept="image/*" multiple hidden><input type="file" id="tdlFC" accept="image/*" capture="environment" hidden><div id="tdlQp"></div></div>';
  function qDraw() {   // photos choisies mais pas encore enregistrées : une légende chacune, puis « Enregistrer »
    const e = $('#tdlQp'); if (!e) return;
    const q = V.q, n = q.np.length;
    e.innerHTML = n ? '<div class="tdlprs">' + q.np.map((y, i) => phRow('q', i, '<img alt="" draggable="false" src="data:image/jpeg;base64,' + y.thumb + '">', y.c)).join('') + '</div>' +
      '<div class="tdlf"><button type="button" class="s" data-t="qcancel">Annuler</button><button type="button" class="p" data-t="qsave">' + (n > 1 ? 'Enregistrer les ' + n + ' photos' : 'Enregistrer la photo') + '</button></div>' : '';
  }
  function qRead() {
    const q = V.q, i = $('#tdlQ'); if (i) q.pend = i.value;
    sheet.querySelectorAll('.tdlpr[data-s="q"]').forEach(r => { const y = q.np[+r.dataset.i]; if (y) y.c = r.querySelector('.tdlcap').value.slice(0, MAXC); });
  }
  function quickWb(txt) {   // les numéros valides sont ajoutés tout de suite au todo
    const it = item(), r = {n: 0, dup: 0, short: [], max: false};
    if (!it) return r;
    const neuf = [], k = wbAdd(txt, it.b, c => neuf.push(c));
    if (neuf.length) commit({k: 'add', id: V.id, b: neuf});
    return k;
  }
  function quickAdd() {
    const i = $('#tdlQ'); if (!i || V.mode !== 'view') return;
    const r = quickWb(i.value); i.value = r.short.join(' '); V.q.pend = i.value;
    const m = wbMsg(r); toast(m || (r.n ? plur(r.n, 'bordereau ajouté', 'bordereaux ajoutés') : ''));
  }
  async function qPhotos(files) {
    const q = V.q, it = item(), id = V.id; if (V.mode !== 'view' || !it) return; qRead();
    const room = MAXP - it.p.length - q.np.length - enRoute(id).length;
    if (room <= 0) return toast(MAXP + ' photos au maximum par todo');
    const L = files.filter(x => /^image\//.test(x.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(x.name)).slice(0, room);
    if (files.length > L.length) toast(L.length < room || !files.length ? 'Seules les images sont gardées' : 'Seulement ' + plur(room, 'photo', 'photos') + ' de plus pour ce todo');
    const n0 = q.np.length;
    await wait(async () => { for (const x of L) { try { const c = await compressImg(x); q.np.push({name: c.name, mime: c.mime, b64: c.b64, thumb: c.thumb, c: ''}); } catch (e) { toast(e.message); } } }, true);
    if (V.q !== q || V.mode !== 'view' || V.id !== id) return;
    qDraw();
    const z = $('#tdlQp'); if (z) z.scrollIntoView({block: 'nearest'});
    if (!coarse()) { const i = sheet.querySelectorAll('.tdlpr[data-s="q"] .tdlcap')[n0]; if (i) i.focus(); }
  }
  function qSave() {   // les photos partent derrière, une à une ; la fiche reste utilisable
    const q = V.q, id = V.id, it = item(); if (!it || !q.np.length) return; qRead();
    const essai = {k: 'add', id, p: q.np.map((y, k) => ({i: 'i00000000' + k, c: y.c.trim()}))};
    if (JSON.stringify(apply(data(), essai)).length > MAXLEN) return toast('Todo List pleine : raccourcis un texte, retire des photos ou supprime des todo');
    const l = q.np.splice(0);
    qDraw(); envoiPhotos(id, l); toast(plur(l.length, 'photo ajoutée', 'photos ajoutées'));
  }
  function qAct(t, b) {
    const q = V.q; qRead();
    const plein = () => { const it = item(); if (it && it.p.length + q.np.length + enRoute(it.id).length >= MAXP) { toast(MAXP + ' photos au maximum par todo'); return true; } return false; };
    if (t === 'qadd') { quickAdd(); const i = $('#tdlQ'); if (i) i.focus(); }
    else if (t === 'qscan') scanMany();
    else if (t === 'qcam') { if (!plein()) $('#tdlFC').click(); }
    else if (t === 'qgal') { if (!plein()) $('#tdlFQ').click(); }
    else if (t === 'phdel') { q.np.splice(+b.closest('.tdlpr').dataset.i, 1); qDraw(); }
    else if (t === 'phview') { const y = q.np[+b.closest('.tdlpr').dataset.i]; if (y) viewImg('data:' + y.mime + ';base64,' + y.b64, y.name, y.c); }
    else if (t === 'qcancel') { q.np.length = 0; qDraw(); }
    else if (t === 'qsave') qSave();
  }
  async function leave() {   // ✕ ou Échap dans la fiche : on prévient s'il reste des photos pas enregistrées
    if (V.mode === 'view' && V.q.np.length && !await ask('Abandonner les photos ?', plur(V.q.np.length, 'photo n’est pas encore enregistrée', 'photos ne sont pas encore enregistrées') + '.', 'Abandonner')) return;
    close();
  }
  const wbChips = f => f.b.map(n => '<span class="tdlchip">' + esc(n) + '<button type="button" data-t="wbdel" data-n="' + esc(n) + '" title="Retirer ' + esc(n) + '" aria-label="Retirer ' + esc(n) + '">' + IC.close + '</button></span>').join('');
  const phRow = (s, i, im, c) => '<div class="tdlpr" data-s="' + s + '" data-i="' + i + '"><button type="button" class="tdlph" data-t="phview" aria-label="Agrandir la photo">' + im + '</button><input class="tdlcap" maxlength="' + MAXC + '" autocomplete="off" placeholder="Légende" aria-label="Légende de la photo" value="' + esc(c) + '"><button type="button" class="ico sm" data-t="phdel" title="Retirer cette photo" aria-label="Retirer cette photo">' + IC.close + '</button></div>';
  const phBlock = f => '<div class="tdlprs">' + f.p.map((y, i) => phRow('p', i, phThumb(y), y.c)).concat(f.np.map((y, i) => phRow('n', i, '<img alt="" draggable="false" src="data:image/jpeg;base64,' + y.thumb + '">', y.c))).join('') + '</div>' +
    (f.p.length + f.np.length < MAXP ? '<button type="button" class="s tdladd" data-t="phadd">' + IC.camera + 'Ajouter des photos</button>' : '<p class="tdlh">' + MAXP + ' photos au maximum.</p>');
  const wbDraw = () => { const e = $('#tdlWbs'); if (e && V.f) e.innerHTML = wbChips(V.f); };
  const phDraw = () => { const e = $('#tdlPh'); if (e && V.f) e.innerHTML = phBlock(V.f); };
  const wbSplit = txt => scanFix(String(txt || '').toUpperCase()).split(/[\s,;]+/).map(wbOf).filter(Boolean);
  function wbAdd(txt, cur, put) {   // trie les numéros : refusés les numéros trop courts (6 caractères au moins), déjà présents, ou au-delà de 30 ; put(c) pour chaque numéro gardé
    const r = {n: 0, dup: 0, short: [], max: false}, vu = cur.slice();
    wbSplit(txt).forEach(c => { if (c.length < 6) r.short.push(c); else if (vu.includes(c)) r.dup++; else if (vu.length >= MAXB) r.max = true; else { vu.push(c); put(c); r.n++; } });
    return r;
  }
  const addWb = txt => wbAdd(txt, V.f.b, c => V.f.b.push(c));
  const wbMsg = r => r.max ? 'Maximum ' + MAXB + ' bordereaux' : r.short.length ? 'Numéro trop court : ' + r.short[0] : r.dup && !r.n ? 'Déjà dans la liste' : '';
  function addFromInput() {
    const i = $('#tdlB'); if (!i || !V.f) return;
    const r = addWb(i.value); i.value = r.short.join(' '); V.f.pend = i.value; V.dirty = true; wbDraw();
    const m = wbMsg(r); if (m) toast(m);
  }
  async function scanMany() {   // le scanner reste ouvert : chaque code-barres lu s'ajoute, on ferme quand on a fini
    if (typeof ZXing === 'undefined' || typeof stopScan !== 'function') return toast('Scanner indisponible');
    const sc = $('#mScan'), msg = $('#scanMsg'); sc.classList.add('on', 'tdlscan');
    msg.textContent = 'Place les codes-barres dans le cadre, l’un après l’autre.';
    let last = '', at = 0, n = 0;
    const live = V.mode === 'view', vid = V.id;   // v4.375 : depuis la fiche, chaque code lu est enregistré tout de suite
    try {
      reader = new ZXing.BrowserMultiFormatReader();
      await reader.decodeFromConstraints({video: {facingMode: 'environment'}}, 'vid', res => {
        if (!res || (live ? V.mode !== 'view' || V.id !== vid : !V.f || V.mode !== 'form')) return;
        const c = wbOf(scanFix(String(res.getText()).toUpperCase())), now = Date.now();
        if (!c) return;
        if (c === last && now - at < 3000) { at = now; return; }
        last = c; at = now;
        const r = live ? quickWb(c) : addWb(c); if (!live) { wbDraw(); V.dirty = true; }
        if (r.n) { n++; msg.textContent = plur(n, 'ajouté', 'ajoutés') + ' · dernier : ' + c; try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
        else msg.textContent = r.max ? 'Maximum ' + MAXB + ' bordereaux' : r.dup ? 'Déjà dans la liste : ' + c : 'Code ignoré (trop court) : ' + c;
      });
    } catch (e) { msg.textContent = 'Caméra indisponible : ' + e.message; }
  }
  { const sc = $('#mScan'); if (sc) new MutationObserver(() => { if (!sc.classList.contains('on') && sc.classList.contains('tdlscan')) sc.classList.remove('tdlscan'); }).observe(sc, {attributes: true, attributeFilter: ['class']}); }
  async function addPhotos(files) {
    const f = V.f; if (!f) return; read();
    const room = MAXP - f.p.length - f.np.length - enRoute(f.id).length;
    if (room <= 0) return toast(MAXP + ' photos au maximum par todo');
    const L = files.filter(x => /^image\//.test(x.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(x.name)).slice(0, room);
    if (files.length > L.length) toast(L.length < room || !files.length ? 'Seules les images sont gardées' : 'Seulement ' + plur(room, 'photo', 'photos') + ' de plus pour ce todo');
    const n0 = f.np.length;
    await wait(async () => { for (const x of L) { try { const c = await compressImg(x); f.np.push({name: c.name, mime: c.mime, b64: c.b64, thumb: c.thumb, c: ''}); } catch (e) { toast(e.message); } } }, true);
    if (V.f !== f) return;
    V.dirty = true; phDraw();
    if (!(typeof MOB !== 'undefined' && MOB.on)) { const i = sheet.querySelectorAll('.tdlpr[data-s="n"] .tdlcap')[n0]; if (i) i.focus(); }
  }
  function formAct(t, b) {
    const f = V.f; read(); V.dirty = true;
    if (t === 'wbadd') { addFromInput(); const i = $('#tdlB'); if (i) i.focus(); }
    else if (t === 'wbdel') { const k = f.b.indexOf(b.dataset.n); if (k >= 0) f.b.splice(k, 1); wbDraw(); }
    else if (t === 'wbscan') scanMany();
    else if (t === 'phadd') { if (f.p.length + f.np.length + enRoute(f.id).length >= MAXP) return toast(MAXP + ' photos au maximum par todo'); $('#tdlF').click(); }
    else if (t === 'phdel') {
      const r = b.closest('.tdlpr'), k = +r.dataset.i;
      if (r.dataset.s === 'p') { const y = f.p.splice(k, 1)[0]; if (y && f.up.includes(y.i)) { f.up.splice(f.up.indexOf(y.i), 1); dropFiles([y.i]); } } else f.np.splice(k, 1);
      phDraw();
    } else if (t === 'phview') {
      const r = b.closest('.tdlpr'), k = +r.dataset.i;
      if (r.dataset.s === 'p') { if (f.p[k]) showPh(f.p[k].i); } else if (f.np[k]) viewImg('data:' + f.np[k].mime + ';base64,' + f.np[k].b64, f.np[k].name, f.np[k].c);
    }
  }
  function read() {
    const f = V.f; if (!f || !$('#tdlT')) return;
    f.t = $('#tdlT').value; f.x = $('#tdlX').value;
    if ($('#tdlB')) f.pend = $('#tdlB').value;
    sheet.querySelectorAll('.tdlpr').forEach(r => { const y = (r.dataset.s === 'p' ? f.p : f.np)[+r.dataset.i]; if (y) y.c = r.querySelector('.tdlcap').value.slice(0, MAXC); });
    f.l = [...sheet.querySelectorAll('.tdllk')].map(r => ({u: r.querySelector('.tdlu').value, n: r.querySelector('.tdln').value}));
    if ($('#tdlD')) f.d = $('#tdlD').value;
  }
  function cleanUrl(u) {
    let v = String(u || '').trim(); if (!v) return '';
    if (/\s/.test(v)) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v) || /^[^/:]+:\d+(\/|$)/.test(v)) v = 'https://' + v;
    try { const x = new URL(v); return /^(https?|mailto|tel):$/.test(x.protocol) ? v : null; } catch (e) { return null; }
  }
  async function save() {
    read(); const f = V.f, t = f.t.trim();
    if (!t) { toast('Titre requis'); $('#tdlT').focus(); return; }
    if (f.r === 'week' && !f.j.length) return toast('Choisis au moins un jour');
    const l = [];
    for (const y of f.l) { const u = cleanUrl(y.u); if (u === null) return toast('Lien non valide : ' + y.u.slice(0, 40)); if (u) l.push({u, n: y.n.trim()}); }
    if (f.pend && f.pend.trim()) {   // un numéro tapé mais pas encore ajouté : on l'ajoute
      addFromInput();
      if (f.pend) return $('#tdlB').focus();
    }
    const mk = () => ({id: f.id, t, x: f.x.trim(), ic: f.ic || '', l, r: f.r, j: f.r === 'week' ? f.j.slice().sort() : [], d: f.r === 'once' ? (f.d || today()) : '', b: f.b.slice(), p: f.p.map(y => ({i: y.i, c: y.c.trim().slice(0, MAXC)}))});
    const essai = mk(); essai.p = essai.p.concat(f.np.map(y => ({i: 'i000000000', c: y.c.trim().slice(0, MAXC)})));
    if (JSON.stringify(apply(data(), {k: 'save', id: f.id, item: essai, place: f.place})).length > MAXLEN) return toast('Todo List pleine : raccourcis un texte, retire des photos ou supprime des todo');
    const item = mk(), op = {k: 'save', id: f.id, item, place: f.place};
    const from = V.back, quand = visible(item, new Date());
    f.up = [];   // enregistrées avec le todo : plus rien à reprendre si on ferme
    const photos = f.np.splice(0);
    if (from) { V.mode = from; V.f = null; V.dirty = false; } else close();
    commit(op);
    if (photos.length) envoiPhotos(f.id, photos);
    if (!quand) toast('Enregistré : il apparaîtra le jour prévu');
  }
  async function remove(id) {
    const it = data().items.find(x => x.id === id); if (!it) return;
    if (await ask('Supprimer ce todo ?', '« ' + it.t + ' » sera supprimé définitivement' + (it.r === 'once' ? '.' : ', ainsi que ses répétitions.'), 'Supprimer')) commit({k: 'del', id});
  }
  async function vider() {   // v4.379 : supprime d'un coup les todo « Une fois » terminés (les répétés ne sont pas touchés)
    const ids = data().items.filter(fini).map(x => x.id), n = ids.length; if (!n) return;
    if (await ask('Supprimer les todo terminés ?', plur(n, 'todo « Une fois » terminé sera supprimé', 'todo « Une fois » terminés seront supprimés') + ' définitivement. Les todo répétés restent.', 'Supprimer')) commit(...ids.map(id => ({k: 'del', id})));
  }
  sheet.addEventListener('input', e => {
    if (V.mode === 'form') V.dirty = true;
    if (e.target.id === 'tdlB' && V.f) {   // plusieurs numéros collés ou tapés : dès qu'un séparateur arrive, ceux qui sont terminés deviennent des pastilles
      const v = e.target.value, m = v.match(/^([\s\S]*[\s,;])([^\s,;]*)$/); if (!m) return;
      const r = addWb(m[1]); e.target.value = (r.short.join(' ') + ' ' + m[2]).trim(); V.f.pend = e.target.value; wbDraw();
      const g = wbMsg(r); if (g) toast(g);
    } else if (e.target.id === 'tdlQ' && V.mode === 'view') {   // v4.375 : même chose dans la fiche, mais les numéros terminés sont enregistrés tout de suite
      const v = e.target.value, m = v.match(/^([\s\S]*[\s,;])([^\s,;]*)$/); if (!m) return;
      const r = quickWb(m[1]); e.target.value = (r.short.join(' ') + ' ' + m[2]).trim(); V.q.pend = e.target.value;
      const g = wbMsg(r); if (g) toast(g);
    }
  });
  sheet.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tdlB') { e.preventDefault(); addFromInput(); } else if (e.key === 'Enter' && e.target.id === 'tdlQ') { e.preventDefault(); quickAdd(); } });
  sheet.addEventListener('paste', e => { if (e.target.id === 'tdlB') setTimeout(addFromInput, 0); else if (e.target.id === 'tdlQ') setTimeout(quickAdd, 0); });
  sheet.addEventListener('change', e => { if (e.target.id === 'tdlF') { const l = [...e.target.files]; e.target.value = ''; addPhotos(l); } else if (e.target.id === 'tdlFQ' || e.target.id === 'tdlFC') { const l = [...e.target.files]; e.target.value = ''; qPhotos(l); } });
  sheet.addEventListener('click', e => {
    if (V.mode === 'view') {   // v4.374 : bordereaux et photos de la fiche
      if (e.target.closest('[data-cpall]')) return copyAll(V.id);
      const ph = e.target.closest('[data-ph]'); if (ph) return showPh(ph.dataset.ph);
    }
    const b = e.target.closest('[data-t]'); if (!b) return;
    const t = b.dataset.t, row = b.closest('.tdlrow'), id = row ? row.dataset.id : V.id;
    if (t === 'x') return V.mode === 'form' ? quitter() : leave();
    if (t === 'cancel') return quitter();
    if (t === 'save') return save();
    if (t === 'new') return edit(null, 'list');
    if (t === 'edit') return edit(id, V.mode);
    if (t === 'del') return remove(id);
    if (t === 'top' || t === 'bot') { commit({k: t, id}); return toast(t === 'top' ? 'Placé en haut de la liste' : 'Placé en bas de la liste'); }
    if (V.mode === 'view' && /^(qadd|qscan|qcam|qgal|qcancel|qsave|phdel|phview)$/.test(t)) return qAct(t, b);   // v4.375
    if (V.mode === 'view' && t === 'seg') return commit({k: 'state', id: V.id, s: b.dataset.v, day: today()});
    if (V.mode !== 'form') return;
    if (/^(wbadd|wbdel|wbscan|phadd|phdel|phview)$/.test(t)) return formAct(t, b);
    read(); V.dirty = true;
    if (t === 'seg') V.f[b.parentElement.dataset.g] = b.dataset.v;
    else if (t === 'day') { const n = +b.dataset.v, i = V.f.j.indexOf(n); if (i >= 0) V.f.j.splice(i, 1); else V.f.j.push(n); }
    else if (t === 'icopen') V.pick = !V.pick;
    else if (t === 'icset') { V.f.ic = b.dataset.v; V.pick = false; }
    else if (t === 'icno') { V.f.ic = ''; V.pick = false; }
    else if (t === 'lkadd') V.f.l.push({u: '', n: ''});
    else if (t === 'lkdel') { V.f.l.splice(+b.closest('.tdllk').dataset.i, 1); if (!V.f.l.length) V.f.l = [{u: '', n: ''}]; }
    const sc = sheet.scrollTop; modalDraw(); sheet.scrollTop = sc;
    if (t === 'lkadd') { const u = sheet.querySelectorAll('.tdlu'); u[u.length - 1].focus(); }
  });
  let downOut = false;
  modal.addEventListener('mousedown', e => { downOut = e.target === modal; });
  modal.addEventListener('click', e => { if (e.target === modal && downOut && !(V.mode === 'form' && V.dirty) && !(V.mode === 'view' && V.q.np.length)) close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !modal.classList.contains('on') || $('#mAsk').classList.contains('on') || $('#mScan').classList.contains('on') || $('#mPhoto').classList.contains('on')) return;
    e.stopPropagation(); if (V.mode === 'view') leave(); else quitter();
  }, true);

  // ---------------------------------------------------------- Téléphone : un onglet par colonne
  let mtab = 'todo';
  window.tdlMob = () => {
    const now = new Date(), day = today(), vis = data().items.filter(x => visible(x, now));
    const by = k => vis.filter(x => state(x, day) === k);
    const NEXT = {todo: [['doing', 'Commencer'], ['done', 'Terminer']], doing: [['todo', 'À faire'], ['done', 'Terminer']], done: [['todo', 'À faire'], ['doing', 'En cours']]};
    want();
    return mobHead('', false) + '<div class="mbody tdlmob"><div class="mptr"><h2 class="mpt">Todo List</h2><button type="button" class="mall mdk" data-t="man">Gérer</button></div>' +
      '<div class="tdltabs">' + COLS.map(([k, l]) => '<button type="button" data-t="tab" data-v="' + k + '" data-st="' + k + '" class="' + (mtab === k ? 'on' : '') + '">' + l + ' <b>' + by(k).length + '</b></button>').join('') + '</div>' +
      '<button type="button" class="mnvb" data-t="new">' + mi('plus', 24) + '<span>Nouveau todo</span></button>' +
      (mtab === 'done' ? viderB(by('done')) : '') +
      (by(mtab).map(it => '<div class="tdlc rl-' + {todo: 'a', doing: 'c', done: 'r'}[mtab] + '" data-st="' + mtab + '" data-id="' + esc(it.id) + '">' + rail(mtab) + '<button type="button" class="tdlo" data-t="see"><b>' + rmI(it.ic) + esc(it.t) + '</b>' + (it.x ? '<span class="tdlx">' + esc(it.x) + '</span>' : '') + '<small>' + recLabel(it) + moiAv() + '</small></button>' + links(it, 'tdll') + wbs(it) + phs(it) +
        '<div class="tdlb">' + NEXT[mtab].map(n => '<button type="button" data-t="go" data-v="' + n[0] + '">' + n[1] + '</button>').join('') + '<button type="button" class="ar" data-t="edit" aria-label="Modifier ce todo" title="Modifier">' + IC.pencil + '</button>' + (fini(it) ? delB(' class="ar tdld" data-t="del"') : '<button type="button" class="ar" data-t="top" aria-label="Haut de liste">▲</button><button type="button" class="ar" data-t="bot" aria-label="Bas de liste">▼</button>') + '</div></div>').join('') || '<p class="mmpty">' + EMPTY[mtab] + '</p>') + '</div>';
  };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#mob .tdlmob [data-t],#mob .tdlmob [data-cpall],#mob .tdlmob [data-ph]'); if (!b) return;
    const t = b.dataset.t, c = b.closest('.tdlc'), id = c && c.dataset.id;
    if (b.dataset.cpall) return copyAll(id);
    if (b.dataset.ph) return showPh(b.dataset.ph);
    if (t === 'tab') { mtab = b.dataset.v; mobRender(); }
    else if (t === 'man') open('list');
    else if (t === 'vider') vider();
    else if (t === 'del') remove(id);
    else if (t === 'new') edit(null, '');
    else if (t === 'see') open('view', id);
    else if (t === 'edit') edit(id, '');
    else if (t === 'go') commit({k: 'state', id, s: b.dataset.v, day: today()});
    else if (t === 'top' || t === 'bot') commit({k: t, id});
  });

  // ---------------------------------------------------------- Changement de jour, retour sur l'appli
  let lastDay = today();
  setInterval(() => {
    if (!ME) return;
    if (today() !== lastDay) { lastDay = today(); redraw(); pull(true); } else window.tdlBadges();
    if (Q.length && !flushing && pending === 0) send();
    if (!document.hidden && cur === PAGE && Date.now() - lastPull > 300000) pull();
  }, 20000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !ME) return;
    if (today() !== lastDay) { lastDay = today(); redraw(); }
    pull();
  });

  // ---------------------------------------------------------- Styles
  const st = document.createElement('style');
  st.textContent = `
.mod[data-m="MYTODO"]{--mc:14,165,233!important}
html body #app #nav .mod .mi .tdbub{position:absolute;top:calc(50% - 15px);left:calc(50% + 3px);z-index:2;display:flex;pointer-events:none}
html body #app #nav .mod .mi .tdbub i{font-style:normal;min-width:16px;height:16px;padding:0 4px;border-radius:8px;color:#fff;font:700 12px/16px var(--body);text-align:center;box-shadow:0 0 0 2px var(--panel);box-sizing:border-box;white-space:nowrap}
.tdlic{display:flex;flex-wrap:wrap;gap:8px}.tdlic .s{display:inline-flex;align-items:center;gap:8px}.tdlic .s svg{width:20px;height:20px}
.tdlig{margin-top:6px}
.tdlo b svg,#mTdl .tt h3 svg,#mob .tdlc .tdlo b svg{width:18px;height:18px;vertical-align:-3px;margin-right:7px}
#mob .mnav [data-v=mytodo] .mnb{left:-14px!important;right:-14px;top:-9px!important;transform:none!important;flex-direction:row!important;justify-content:flex-end;padding:0;pointer-events:none}
#mob .mnav [data-v=mytodo] .mnb .msb.o:not(:only-child){margin-right:auto}
.pg[data-m="MYTODO"] .abh h3 small{font:500 var(--fs) var(--body);color:var(--mut);margin-left:8px;display:inline-block}
.pg[data-m="MYTODO"] .abh h3 small::first-letter{text-transform:uppercase}
.rmg.tdlg{grid-template-columns:repeat(3,minmax(0,1fr))}
.tdlg .rmc[data-st=doing]{--rc:47,111,222}
.tdlg .tdli{cursor:grab}.tdlg .tdli.drg{opacity:.45}
.tdli>b{display:block;overflow-wrap:anywhere}
.tdlg .rmi.mv.tdli{padding-right:100px!important}html:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root .tdlg .rmc[data-st=done] .rmi.mv.tdli{padding-right:76px!important}
.rmo .tdld svg,.tdlb .tdld svg{color:#E5484D}
html:root:root:root:root .tdlvd{display:inline-flex;align-items:center;gap:5px;height:auto;min-height:26px;margin:0;padding:2px 9px;border-radius:999px;border:1px solid var(--line)!important;background:none!important;box-shadow:none!important;color:#E5484D!important;font:600 12px var(--body);text-transform:none;letter-spacing:0;white-space:nowrap;cursor:pointer}
html:root:root:root:root .tdlvd:hover{border-color:#E5484D!important}.tdlvd svg{width:14px;height:14px;flex:none}
.tdlg .rmc[data-st=done] .rmh{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}.tdlg .rmh .tdlvd{margin-left:auto}
html:root:root:root:root #mob .tdlvd{display:flex;justify-content:center;width:100%;min-height:44px;margin-bottom:10px;border-radius:12px;font-size:16px}#mob .tdlvd svg{width:18px;height:18px}.tdlg .tdli .rmo button svg{width:15px;height:15px;vertical-align:middle}.tdlg .tdli .rmo{flex-direction:row;bottom:auto}
.tdlx{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:3px;font-size:var(--fs);opacity:.85}
.tdll{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}.tdll.col{flex-direction:column;align-items:flex-start}
.tdll a{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:3px 9px;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none;background:var(--bg);font-size:var(--fs)}
.tdll a:hover{border-color:#2F6FDE;color:#2F6FDE}.tdll a svg{width:14px;height:14px;flex:none}.tdll a em{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tdlr{display:block;margin-top:6px;opacity:.6;font-size:12px}
.tdle{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-top:7px}.tdle>.tdll,.tdle>.tdlw,.tdle>.tdlps{margin-top:0}
.tdlw{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:7px}
.tdlw a.tdlwb{display:inline-flex;align-items:center;padding:3px 9px;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none;background:var(--bg);font:600 12.5px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.2px}
.tdlw a.tdlwb:hover{border-color:#2F6FDE;color:#2F6FDE}
html:root:root:root:root .tdlcp{display:inline-flex;align-items:center;gap:5px;height:auto;min-height:26px;padding:2px 9px;margin:0;border-radius:999px;border:1px solid var(--line)!important;background:rgba(128,138,158,.1)!important;color:var(--ink)!important;font:inherit;font-size:12px;cursor:pointer;box-shadow:none!important}
html:root:root:root:root .tdlcp:hover{border-color:#2F6FDE!important}
.tdlcp svg{width:14px;height:14px;flex:none}.tdlcp em{font-style:normal}
.tdlps{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}
html:root:root:root:root .tdlph{display:inline-flex;flex-direction:column;align-items:center;gap:2px;width:auto;height:auto;min-height:0;padding:0;margin:0;border:0!important;background:none!important;box-shadow:none!important;cursor:pointer;color:var(--mut)!important}
.tdlph img,.tdlph>svg{display:block;width:40px;height:40px;object-fit:cover;border-radius:7px;border:1px solid var(--line);background:var(--bg);box-sizing:border-box}.tdlph>svg{padding:9px}
.tdlph:hover img,.tdlph:hover>svg{border-color:#2F6FDE}
.tdlph small{max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--mut)}
.tdlpg{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px;margin-top:6px}
.tdlpg figure{margin:0;display:flex;flex-direction:column;gap:4px}
.tdlpg .tdlph{align-items:stretch}.tdlpg .tdlph img,.tdlpg .tdlph>svg{width:100%;height:96px}
.tdlpg figcaption{font-size:var(--fs);overflow-wrap:anywhere}
.tdlwbs{display:flex;flex-wrap:wrap;gap:6px}.tdlwbs:empty{display:none}
.tdlchip{display:inline-flex;align-items:center;gap:2px;padding:2px 2px 2px 10px;border:1px solid var(--line);border-radius:999px;background:var(--bg);font:600 12.5px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
html:root:root:root:root .tdlchip button{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;min-height:0;padding:0;margin:0;border-radius:50%;border:0!important;background:none!important;color:var(--mut)!important;cursor:pointer;box-shadow:none!important}
.tdlchip button svg{width:12px;height:12px}
.tdlwbi{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px;align-items:center}
@media(max-width:600px){.tdlwbi{grid-template-columns:1fr 1fr}.tdlwbi input{grid-column:1/-1}}
.tdlwbi .s svg,.tdlm .tdladd svg,.tdlqb .s svg{width:16px;height:16px;vertical-align:-3px;margin-right:6px}
.tdlq{display:flex;flex-direction:column;gap:8px;margin-top:6px;padding-top:10px;border-top:1px solid var(--line)}.tdlq>label{margin:0}
.tdlqb{display:flex;flex-wrap:wrap;gap:6px}#tdlVt:empty,#tdlQp:empty{display:none}#tdlQp{display:flex;flex-direction:column;gap:8px}
@media(max-width:600px){.tdlqb .s{flex:1 1 0}.tdlqb .s:first-child{flex:2 1 0}}
.tdlprs{display:flex;flex-direction:column;gap:8px}.tdlprs:empty{display:none}
.tdlpr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center}
.tdlpr .tdlph img,.tdlpr .tdlph>svg{width:56px;height:56px}
#mScan.tdlscan{z-index:60}
#mob .tdlc .tdlw{margin-top:9px}#mob .tdlc .tdlw a.tdlwb{font-size:15px;padding:6px 11px}html:root:root:root:root #mob .tdlc .tdlcp{min-height:34px;font-size:14px;padding:4px 12px}
#mob .tdlc .tdlps{margin-top:9px}#mob .tdlc .tdlph img,#mob .tdlc .tdlph>svg{width:52px;height:52px}#mob .tdlc .tdlph small{max-width:80px;font-size:12px}
html:root .pg[data-m="MYTODO"] .rmc[data-st="done"] .tdli{opacity:.75}
html:root .pg[data-m="MYTODO"] .rmc[data-st="done"] .tdli>b{text-decoration:line-through;text-decoration-thickness:1px}
.tdlv{color:var(--mut);text-align:center;margin:14px 0;font-size:var(--fs)}
html.fitpg #main>.pg>#tdlBody{flex:1 1 0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
html.fitpg #tdlBody>.rmg{flex:1 1 0;min-height:0;grid-auto-rows:minmax(0,1fr)}
@media(max-width:900px){.rmg.tdlg{grid-template-columns:minmax(0,1fr)}}
#mTdl{z-index:40}#mTdl .sheet{max-width:620px;width:94vw;overflow-y:auto;max-height:100%}
#mTdl .tt h3{overflow-wrap:anywhere}
.tdlm{display:flex;flex-direction:column;gap:8px}
.tdlm label{margin:8px 0 0;color:var(--mut);font-size:var(--fs);display:block}
.tdlm input,.tdlm textarea{width:100%;box-sizing:border-box;margin:0;background:var(--bg);border:1px solid var(--line);border-radius:8px;color:var(--ink);padding:9px 11px;font:inherit}
.tdlm textarea{resize:vertical}
.tdllk{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr) auto;gap:6px;align-items:center}
.tdlm .tdladd{align-self:flex-start}
.tdls{display:flex;flex-wrap:wrap;gap:6px}
html:root:root:root:root .tdls button{flex:1 1 auto;min-height:38px;padding:6px 12px;border-radius:8px;border:1px solid var(--line)!important;background:rgba(128,138,158,.1)!important;color:var(--ink)!important;font:inherit;cursor:pointer;box-shadow:none!important}
html:root:root:root:root .tdls button:hover{border-color:#2F6FDE!important}
html:root:root:root:root .tdls button.on{background:#2F6FDE!important;border-color:#2F6FDE!important;color:#fff!important}
html:root:root:root:root .tdls.j button{flex:1 1 0;min-width:42px;padding:6px 2px}
.tdlh{margin:0;color:var(--mut);font-size:12px}
.tdlf{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.tdlfull{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.tdlrow{display:flex;gap:4px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:4px 6px 4px 4px}
html:root:root:root:root .tdlo{flex:1;min-width:0;display:block;text-align:left;background:none!important;border:0!important;box-shadow:none!important;color:var(--ink)!important;padding:6px 8px;font:inherit;cursor:pointer;height:auto}
.tdlo b,.tdlo small{display:block;overflow-wrap:anywhere}.tdlo small{color:var(--mut);font-size:12px;margin-top:2px}
#mTdl .tdld{color:#E5484D}
.tdltabs{display:flex;gap:6px;margin-bottom:10px}
html:root:root:root:root #mob .tdltabs button{flex:1;padding:10px 4px;border-radius:12px;border:1px solid var(--line)!important;background:none!important;color:var(--mut)!important;font:600 16px var(--body);white-space:nowrap}
html:root:root:root:root #mob .tdltabs button.on[data-st=todo]{background:#f08a00!important;border-color:#f08a00!important;color:#fff!important}
html:root:root:root:root #mob .tdltabs button.on[data-st=doing]{background:#2F6FDE!important;border-color:#2F6FDE!important;color:#fff!important}
html:root:root:root:root #mob .tdltabs button.on[data-st=done]{background:#14a67a!important;border-color:#14a67a!important;color:#fff!important}
#mob .tdlc{border:1px solid var(--line);border-left:5px solid #f08a00;border-radius:14px;padding:8px 10px 10px;margin-bottom:10px;background:var(--panel)}
#mob .tdlc[data-st=doing]{border-left-color:#2F6FDE}#mob .tdlc[data-st=done]{border-left-color:#14a67a}
#mob .tdlc .tdlo{width:100%;padding:2px 2px 0}#mob .tdlc .tdlo b{font-size:19px}#mob .tdlc .tdlo small{font-size:14px}
#mob .tdlc .tdll a{font-size:16px;padding:6px 11px}
.tdlb{display:flex;gap:6px;margin-top:10px}
html:root:root:root:root #mob .tdlb button{flex:1;min-height:44px;border-radius:12px;border:1px solid var(--line)!important;background:rgba(128,138,158,.14)!important;color:var(--ink)!important;font:600 16px var(--body)}
html:root:root:root:root #mob .tdlb button.ar{flex:0 0 46px}html:root:root:root:root #mob .tdlb button.ar svg{width:20px;height:20px;vertical-align:middle}
`;
  document.head.appendChild(st);
})();
