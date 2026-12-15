// Todo List personnelle (v4.324)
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
    ic: /^[a-z0-9]{1,20}$/.test(String(x.ic || '')) ? String(x.ic) : ''   // v4.326 : icône (même liste que la RoadMap)
  }))});
  // Une tâche répétée repart « À faire » chaque jour ; une ponctuelle garde son étape jusqu'au bout
  const state = (it, day) => it.r === 'once' ? (it.s || 'todo') : (it.sd === day && it.s ? it.s : 'todo');
  const expired = (it, day) => it.r === 'once' && it.s === 'done' && it.sd < day;
  function visible(it, date) {
    const day = absIso(date);
    if (it.r === 'once') return !expired(it, day) && (!it.d || it.d <= day);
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
    else if (o.k === 'top' || o.k === 'bot') { d.items.splice(i, 1); d.items[o.k === 'top' ? 'unshift' : 'push'](it); }
    else if (o.k === 'move' && o.ref !== o.id) {
      d.items.splice(i, 1);
      const j = d.items.findIndex(x => x.id === o.ref);
      d.items.splice(j < 0 ? d.items.length : j + (o.after ? 1 : 0), 0, it);
    }
    return d;
  }
  const purge = d => { const t = today(); d.items = d.items.filter(x => !expired(x, t)); return d; };

  // ---------------------------------------------------------- Enregistrement
  let Q = [], flushing = false, lastPull = 0;
  const data = () => { const d = norm(ME && ME.prefs && ME.prefs.tdl); Q.forEach(o => apply(d, o)); return d; };
  const keepSession = m => { if (m && m.session) { token = m.session; try { localStorage.setItem('wst', token); } catch (e) {} } };
  const remember = () => { try { const c = LC.get('me'); if (c) LC.put('me', '', Object.assign({}, c.d, {prefs: ME.prefs})); } catch (e) {} };
  // Ce que le serveur doit avoir gardé (l'ordre, les étapes et le contenu de chaque todo)
  const empreinte = d => JSON.stringify(purge(d).items.map(x => [x.id, x.s, x.sd, x.r, x.j, x.d, x.t.trim(), x.x.trim(), x.l.length, x.ic]));
  async function flush() {
    let essais = 0;
    try {
      while (Q.length) {
        const ops = Q.slice(), m = await api('me'); keepSession(m);
        const base = norm(m.prefs && m.prefs.tdl); ops.forEach(o => apply(base, o)); purge(base);
        await apiRaw('profile_set', {data: {prefs: Object.assign({}, m.prefs, {tdl: base})}});
        // Relecture : si le serveur n'a pas gardé la modification, on la renvoie
        const v = await api('me'); keepSession(v);
        const lu = norm(v.prefs && v.prefs.tdl), voulu = norm(v.prefs && v.prefs.tdl); ops.forEach(o => apply(voulu, o));
        if (empreinte(voulu) !== empreinte(lu)) { if (++essais < 3) continue; throw new Error('La Todo List n’a pas été enregistrée, nouvel essai automatique'); }
        essais = 0;
        ME.prefs = Object.assign({}, ME.prefs, {tdl: lu}); remember();
        Q.splice(0, ops.length);
        redraw();
      }
    } finally { flushing = false; }
  }
  function send() { if (flushing || !Q.length) return; flushing = true; enqueue(flush, null, 'tdl'); }
  function commit(...ops) { Q.push(...ops); redraw(); send(); }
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
  window.tdlBtn = () => '<button class="mod" data-m="' + PAGE + '"><span class="mi">' + IC.TODO + '</span><span><b>Todo List</b></span></button>';
  window.tdlBadges = () => {
    if (!ME) return;
    const b = document.querySelector('#seg .mod[data-m="' + PAGE + '"]'); if (!b) return;
    const old = b.querySelector(':scope > .mtn'); if (old) old.remove();
    const mi = b.querySelector('.mi'); if (!mi) return;
    // v4.326 : comme le reste du menu, les nombres sont sur l'icône (en cours en bleu, à faire en orange)
    const c = counts(), h = (c.doing ? '<i class="b" title="En cours">' + nb(c.doing) + '</i>' : '') + (c.todo ? '<i class="o" title="À faire">' + nb(c.todo) + '</i>' : '');
    let w = mi.querySelector(':scope > .tdbub');
    if (!h) { if (w) w.remove(); return; }
    if (!w) { w = document.createElement('span'); w.className = 'tdbub'; mi.appendChild(w); }
    if (w.innerHTML !== h) w.innerHTML = h;
  };
  window.tdlMobB = () => { const c = counts(); return (c.todo ? '<i class="msb o">' + nb(c.todo) + '</i>' : '') + (c.doing ? '<i class="msb b">' + nb(c.doing) + '</i>' : ''); };

  // ---------------------------------------------------------- Affichage
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  const links = (it, cls) => it.l.length ? '<span class="' + cls + '">' + it.l.map(y => '<a href="' + esc(y.u) + '" target="_blank" rel="noopener noreferrer" draggable="false">' + IC.open + '<em>' + esc(y.n || host(y.u)) + '</em></a>').join('') + '</span>' : '';
  const rmI = k => { try { return k && window.rmIcons ? window.rmIcons.svg(k) : ''; } catch (e) { return ''; } };
  const card = it => '<div class="rmi mv tdli" tabindex="0" draggable="true" data-id="' + esc(it.id) + '"><b>' + rmI(it.ic) + esc(it.t) + '</b>' + (it.x ? '<span class="tdlx">' + esc(it.x) + '</span>' : '') + links(it, 'tdll') + '<small class="tdlr">' + recLabel(it) + '</small>' +
    '<span class="rmo"><button type="button" data-e="1" title="Modifier ce todo" aria-label="Modifier ce todo">' + IC.pencil + '</button><button type="button" data-p="top" title="Mettre en haut de la liste" aria-label="Mettre en haut de la liste">▲</button><button type="button" data-p="bot" title="Mettre en bas de la liste" aria-label="Mettre en bas de la liste">▼</button></span></div>';
  MOB_IC.mytodo = '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="m8.5 13 2.5 2.5 4.5-5"/>';
  const EMPTY = {todo: 'Rien à faire', doing: 'Rien en cours', done: 'Rien de terminé'};
  const dayTitle = () => new Date().toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});

  window.tdlOpen = () => {
    $('#main').innerHTML = '<div class="pg absb" data-m="' + PAGE + '"><div class="abh"><h3>Todo List <small id="tdlDay"></small></h3><button type="button" class="s" id="tdlMan">Gérer les todo</button><button type="button" class="s" id="tdlNew">+ Nouveau todo</button></div><div id="tdlBody"></div></div>';
    $('#tdlMan').onclick = () => open('list');
    $('#tdlNew').onclick = () => edit(null, '');
    const h = $('#tdlBody');
    h.addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const c = e.target.closest('.tdli'); if (!c) return;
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
    const now = new Date(), day = today(), vis = data().items.filter(x => visible(x, now));
    const keep = [...h.querySelectorAll('.rmls')].map(x => x.scrollTop), foc = h.contains(document.activeElement) && document.activeElement.closest('.tdli');
    const fid = foc ? foc.dataset.id : '';
    $('#tdlDay').textContent = dayTitle();
    h.innerHTML = '<div class="rmg tdlg">' + COLS.map(([k, l]) => { const L = vis.filter(x => state(x, day) === k); return '<section class="rmc" data-st="' + k + '"><div class="rmh">' + l + ' <small>' + L.length + '</small></div><div class="rmls">' + (L.map(card).join('') || '<p class="tdlv">' + EMPTY[k] + '</p>') + '</div></section>'; }).join('') + '</div>';
    h.querySelectorAll('.rmls').forEach((x, i) => { x.scrollTop = keep[i] || 0; });
    if (fid) { const c = h.querySelector('.tdli[data-id="' + CSS.escape(fid) + '"]'); if (c) c.focus({preventScroll: true}); }
  }
  function redraw() {
    draw(); window.tdlBadges();
    if (V.mode === 'list' || V.mode === 'view') modalDraw();
    if (typeof MOB !== 'undefined' && MOB.on && ['mytodo', 'home'].includes(MOB.view)) mobRender();
  }

  // ---------------------------------------------------------- Fenêtres : liste, fiche, formulaire
  const V = {mode: '', id: '', back: '', f: null, dirty: false, pick: false};
  const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'mTdl'; modal.innerHTML = '<div class="sheet" id="sTdl"></div>'; document.body.appendChild(modal);
  const sheet = modal.firstChild;
  function open(mode, id) { V.mode = mode; V.id = id || ''; V.back = ''; modalDraw(); modal.classList.add('on'); }
  function close() { V.mode = ''; V.f = null; V.dirty = false; V.pick = false; modal.classList.remove('on'); }
  function back() { if (V.mode === 'form' && V.back) { V.mode = V.back; V.f = null; V.dirty = false; V.pick = false; return modalDraw(); } close(); }
  function edit(id, from) {
    const it = id && data().items.find(x => x.id === id);
    V.f = it ? Object.assign({}, it, {l: it.l.map(y => Object.assign({}, y)), j: it.j.slice(), place: ''})
      : {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: '', x: '', ic: '', l: [], r: 'days', j: [], d: today(), place: 'bot', nouveau: true};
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
    if (V.mode === 'list') {
      const sc = sheet.scrollTop;
      sheet.innerHTML = head('Mes todo', 'Visibles par toi seul') + '<div class="tdlm"><button type="button" class="s" data-t="new">+ Nouveau todo</button>' +
        (d.items.filter(x => !expired(x, day)).map(it => '<div class="tdlrow" data-id="' + esc(it.id) + '"><button type="button" class="tdlo" data-t="edit"><b>' + rmI(it.ic) + esc(it.t) + '</b><small>' + recLabel(it) + (it.l.length ? ' · ' + it.l.length + ' lien' + (it.l.length > 1 ? 's' : '') : '') + '</small></button><button type="button" class="ico sm" data-t="edit" title="Modifier" aria-label="Modifier">' + IC.pencil + '</button><button type="button" class="ico sm tdld" data-t="del" title="Supprimer" aria-label="Supprimer">' + IC.trash + '</button></div>').join('') || '<p class="tdlv">Aucun todo enregistré.</p>') + '</div>';
      sheet.scrollTop = sc;
    } else if (V.mode === 'view') {
      const it = d.items.find(x => x.id === V.id); if (!it || expired(it, day)) return close();
      const vis = visible(it, new Date());
      sheet.innerHTML = head(rmI(it.ic) + esc(it.t), recLabel(it)) + '<div class="tdlm">' + (it.x ? '<p class="tdlfull">' + esc(it.x) + '</p>' : '') + links(it, 'tdll col') +
        (vis ? '<label>Étape</label>' + seg('st', COLS, state(it, day)) : '<p class="tdlv">Pas prévu aujourd’hui.</p>') +
        '<label>Priorité</label><div class="tdls"><button type="button" data-t="top">▲ Haut de liste</button><button type="button" data-t="bot">▼ Bas de liste</button></div>' +
        '<div class="tdlf"><button type="button" class="s" data-t="edit">Modifier</button></div></div>';
    } else if (V.mode === 'form') {
      const f = V.f;
      sheet.innerHTML = head(f.nouveau ? 'Nouveau todo' : 'Modifier le todo', 'Visible par toi seul') + '<div class="tdlm">' +
        '<label for="tdlT">Titre</label><input id="tdlT" maxlength="120" autocomplete="off" value="' + esc(f.t) + '">' +
        '<label for="tdlX">Texte</label><textarea id="tdlX" rows="4" maxlength="1500">' + esc(f.x) + '</textarea>' +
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
  function read() {
    const f = V.f; if (!f || !$('#tdlT')) return;
    f.t = $('#tdlT').value; f.x = $('#tdlX').value;
    f.l = [...sheet.querySelectorAll('.tdllk')].map(r => ({u: r.querySelector('.tdlu').value, n: r.querySelector('.tdln').value}));
    if ($('#tdlD')) f.d = $('#tdlD').value;
  }
  function cleanUrl(u) {
    let v = String(u || '').trim(); if (!v) return '';
    if (/\s/.test(v)) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v) || /^[^/:]+:\d+(\/|$)/.test(v)) v = 'https://' + v;
    try { const x = new URL(v); return /^(https?|mailto|tel):$/.test(x.protocol) ? v : null; } catch (e) { return null; }
  }
  function save() {
    read(); const f = V.f, t = f.t.trim();
    if (!t) { toast('Titre requis'); $('#tdlT').focus(); return; }
    if (f.r === 'week' && !f.j.length) return toast('Choisis au moins un jour');
    const l = [];
    for (const y of f.l) { const u = cleanUrl(y.u); if (u === null) return toast('Lien non valide : ' + y.u.slice(0, 40)); if (u) l.push({u, n: y.n.trim()}); }
    const item = {id: f.id, t, x: f.x.trim(), ic: f.ic || '', l, r: f.r, j: f.r === 'week' ? f.j.slice().sort() : [], d: f.r === 'once' ? (f.d || today()) : ''};
    const op = {k: 'save', id: f.id, item, place: f.place};
    if (JSON.stringify(purge(apply(data(), op))).length > MAXLEN) return toast('Todo List pleine : raccourcis un texte ou supprime des todo');
    const from = V.back, quand = visible(item, new Date());
    if (from) { V.mode = from; V.f = null; V.dirty = false; } else close();
    commit(op);
    if (!quand) toast('Enregistré : il apparaîtra le jour prévu');
  }
  async function remove(id) {
    const it = data().items.find(x => x.id === id); if (!it) return;
    if (await ask('Supprimer ce todo ?', '« ' + it.t + ' » sera supprimé définitivement' + (it.r === 'once' ? '.' : ', ainsi que ses répétitions.'), 'Supprimer')) commit({k: 'del', id});
  }
  sheet.addEventListener('input', () => { if (V.mode === 'form') V.dirty = true; });
  sheet.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const t = b.dataset.t, row = b.closest('.tdlrow'), id = row ? row.dataset.id : V.id;
    if (t === 'x') return V.mode === 'form' ? back() : close();
    if (t === 'cancel') return back();
    if (t === 'save') return save();
    if (t === 'new') return edit(null, 'list');
    if (t === 'edit') return edit(id, V.mode);
    if (t === 'del') return remove(id);
    if (t === 'top' || t === 'bot') { commit({k: t, id}); return toast(t === 'top' ? 'Placé en haut de la liste' : 'Placé en bas de la liste'); }
    if (V.mode === 'view' && t === 'seg') return commit({k: 'state', id: V.id, s: b.dataset.v, day: today()});
    if (V.mode !== 'form') return;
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
  modal.addEventListener('click', e => { if (e.target === modal && downOut && !(V.mode === 'form' && V.dirty)) close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !modal.classList.contains('on') || $('#mAsk').classList.contains('on')) return;
    e.stopPropagation(); back();
  }, true);

  // ---------------------------------------------------------- Téléphone : un onglet par colonne
  let mtab = 'todo';
  window.tdlMob = () => {
    const now = new Date(), day = today(), vis = data().items.filter(x => visible(x, now));
    const by = k => vis.filter(x => state(x, day) === k);
    const NEXT = {todo: [['doing', 'Commencer'], ['done', 'Terminer']], doing: [['todo', 'À faire'], ['done', 'Terminer']], done: [['todo', 'À faire'], ['doing', 'En cours']]};
    return mobHead('', false) + '<div class="mbody tdlmob"><div class="mptr"><h2 class="mpt">Todo List</h2><button type="button" class="mall mdk" data-t="man">Gérer</button></div>' +
      '<div class="tdltabs">' + COLS.map(([k, l]) => '<button type="button" data-t="tab" data-v="' + k + '" data-st="' + k + '" class="' + (mtab === k ? 'on' : '') + '">' + l + ' <b>' + by(k).length + '</b></button>').join('') + '</div>' +
      (by(mtab).map(it => '<div class="tdlc" data-st="' + mtab + '" data-id="' + esc(it.id) + '"><button type="button" class="tdlo" data-t="see"><b>' + rmI(it.ic) + esc(it.t) + '</b>' + (it.x ? '<span class="tdlx">' + esc(it.x) + '</span>' : '') + '<small>' + recLabel(it) + '</small></button>' + links(it, 'tdll') +
        '<div class="tdlb">' + NEXT[mtab].map(n => '<button type="button" data-t="go" data-v="' + n[0] + '">' + n[1] + '</button>').join('') + '<button type="button" class="ar" data-t="edit" aria-label="Modifier ce todo" title="Modifier">' + IC.pencil + '</button><button type="button" class="ar" data-t="top" aria-label="Haut de liste">▲</button><button type="button" class="ar" data-t="bot" aria-label="Bas de liste">▼</button></div></div>').join('') || '<p class="mmpty">' + EMPTY[mtab] + '</p>') +
      '<button type="button" class="tdlplus" data-t="new">+ Nouveau todo</button></div>';
  };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#mob .tdlmob [data-t]'); if (!b) return;
    const t = b.dataset.t, c = b.closest('.tdlc'), id = c && c.dataset.id;
    if (t === 'tab') { mtab = b.dataset.v; mobRender(); }
    else if (t === 'man') open('list');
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
html body #app #nav .mod .mi .tdbub{position:absolute;top:calc(50% - 15px);left:calc(50% - 19px);width:38px;z-index:2;display:flex;justify-content:flex-end;gap:3px;pointer-events:none}
html body #app #nav .mod .mi .tdbub i{font-style:normal;min-width:16px;height:16px;padding:0 4px;border-radius:8px;color:#fff;font:700 12px/16px var(--body);text-align:center;box-shadow:0 0 0 2px var(--panel);box-sizing:border-box;white-space:nowrap}
html body #app #nav .mod .mi .tdbub i.o{background:#ff8a1f}html body #app #nav .mod .mi .tdbub i.b{background:#2F6FDE}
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
.tdlg .rmi.mv.tdli{padding-right:100px!important}.tdlg .tdli .rmo button svg{width:15px;height:15px;vertical-align:middle}.tdlg .tdli .rmo{flex-direction:row;bottom:auto}
.tdlx{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:3px;font-size:var(--fs);opacity:.85}
.tdll{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}.tdll.col{flex-direction:column;align-items:flex-start}
.tdll a{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:3px 9px;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none;background:var(--bg);font-size:var(--fs)}
.tdll a:hover{border-color:#2F6FDE;color:#2F6FDE}.tdll a svg{width:14px;height:14px;flex:none}.tdll a em{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tdlr{display:block;margin-top:6px;opacity:.6;font-size:12px}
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
html:root:root:root:root #mob .tdlplus{width:100%;min-height:52px;border-radius:14px;border:1px dashed var(--line)!important;background:none!important;color:var(--ink)!important;font:600 18px var(--body);margin-top:4px}
`;
  document.head.appendChild(st);
})();
