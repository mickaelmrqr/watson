// Page GRID (v4.397) : liste partagée par agence. N° de GRID, demande, bordereaux (scan), photos avec légende, état, dates, compte à rebours.
// Les alertes J-7, J-1 et Jour J au créateur sont envoyées par le serveur. Les GRID terminés restent affichés jusqu'à l'archivage.
(function () {
  'use strict';
  const PAGE = 'GRID';
  const ETATS = [['afaire', 'À faire'], ['encours', 'En cours'], ['termine', 'Terminé']];
  const MAXB = 200, MAXP = 40;
  IC.GRID = ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 9v12"/>');

  const S = {arch: false, data: [null, null], files: {}, err: '', seq: 0};
  const ok = () => !!(ME && ME.rights && ME.rights.GRID && !ME.rights.PARTENAIRE);
  const canW = () => (ME.rights.GRID === 'ecriture' || ME.rights.GRID === 'admin');
  const L = () => S.data[S.arch ? 1 : 0];
  const find = id => (S.data[0] && S.data[0].items.find(g => g.id === id)) || (S.data[1] && S.data[1].items.find(g => g.id === id));
  const newId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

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
  function rebours(g) {
    if (g.etat === 'termine') return '<span class="grdj fin">Terminé</span>';
    const r = reste(g); if (r === null) return '';
    const cls = r < 0 ? 'ret' : r <= 1 ? 'urg' : r <= 7 ? 'bt' : '';
    const t = r < 0 ? 'Retard ' + (-r) + ' j' : r === 0 ? 'Jour J' : 'J-' + r;
    const tip = r < 0 ? 'Fin prévue dépassée de ' + (-r) + (r === -1 ? ' jour' : ' jours') : r === 0 ? 'Fin prévue aujourd’hui' : r + (r === 1 ? ' jour restant' : ' jours restants');
    return '<span class="grdj ' + cls + '" title="' + tip + '">' + t + '</span>';
  }
  function alertesTxt(fin) {
    if (!isDate(fin)) return 'Alertes au créateur à J-7, J-1 et Jour J.';
    const t = today(), l = [[7, 'J-7'], [1, 'J-1'], [0, 'Jour J']].map(([n, lab]) => ({lab, d: envoi(fin, n)})).filter(x => x.d >= t);
    return l.length ? 'Alertes au créateur : ' + l.map(x => x.lab + ' le ' + jfr(x.d).slice(0, 5)).join(' · ') + ' (veille travaillée si week-end ou férié).' : 'Aucune alerte à venir pour cette date.';
  }
  const tri = l => l.slice().sort((a, b) => (a.etat === 'termine' ? 1 : 0) - (b.etat === 'termine' ? 1 : 0) || String(a.fin || '9').localeCompare(String(b.fin || '9')) || String(a.numero).localeCompare(String(b.numero), 'fr', {numeric: true}));

  // ---------------------------------------------------------- Lecture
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
      S.data[a] = r; S.err = '';
    } catch (e) { if (seq === S.seq) S.err = e.message; }
    draw();
  }
  async function reload() { const a = S.arch ? 1 : 0; if (busyL[a]) await busyL[a]; return load(S.arch); }
  function draw() {
    if (typeof MOB !== 'undefined' && MOB.on) { if (MOB.view === 'grid') mobRender(); return; }
    const box = document.getElementById('grdBody'); if (!box || cur !== PAGE) return;
    const d = L(), b = document.getElementById('grdArch');
    if (b) b.innerHTML = S.arch ? IC.unarchive + 'Voir les actifs' : IC.archive + 'Voir les archives' + (S.data[0] && S.data[0].archives ? ' <b>' + S.data[0].archives + '</b>' : '');
    if (!d) { box.innerHTML = S.err ? '<p class="grdv">Impossible de charger : ' + esc(S.err) + ' <button type="button" class="s" data-gr="retry">Réessayer</button></p>' : '<p class="grdv">Chargement…</p>'; return; }
    const l = tri(d.items);
    if (!l.length) { box.innerHTML = '<p class="grdv">' + (S.arch ? 'Aucun GRID archivé.' : 'Aucun GRID pour le moment.') + '</p>'; return; }
    box.innerHTML = '<div class="grdw"><table class="grdt"><thead><tr><th>N° GRID</th><th>Demande</th><th>Bordereaux</th><th>Photos</th><th>État</th><th>Début</th><th>Fin prévue</th><th>Reste</th></tr></thead><tbody>' +
      l.map(g => '<tr data-id="' + esc(g.id) + '" data-st="' + g.etat + '">' +
        '<td class="gn"><button type="button" data-gr="open" title="Ouvrir la fiche">' + esc(g.numero) + '</button></td>' +
        '<td class="gdm"><div title="' + esc(g.demande) + '">' + esc(g.demande) + '</div></td>' +
        '<td class="gwb">' + wbCell(g) + '</td><td class="gph">' + phCell(g) + '</td>' +
        '<td>' + etatSel(g) + '</td><td class="gdt">' + jfr(g.debut) + '</td><td class="gdt">' + jfr(g.fin) + '</td><td class="gac">' + (archB(g) || rebours(g)) + '</td></tr>').join('') + '</tbody></table></div>';
  }
  const wbCell = (g, max = 3) => g.b.slice(0, max).map(n => '<a class="grdw1" target="_blank" rel="noopener" href="' + esc(wbHref(n)) + '">' + esc(n) + '</a>').join('') + (g.b.length > max ? '<button type="button" class="grdplus" data-gr="open">+' + (g.b.length - max) + '</button>' : '');
  const thumb = i => { const f = S.files[i]; return f && f.thumb ? '<img alt="" draggable="false" src="data:image/jpeg;base64,' + f.thumb + '">' : IC.camera; };
  const phCell = (g, max = 3) => g.p.slice(0, max).map(p => '<button type="button" class="grdth" data-gr="ph" data-ph="' + esc(p.i) + '" title="' + esc(p.c || 'Voir la photo') + '">' + thumb(p.i) + (p.c ? '<small>' + esc(p.c) + '</small>' : '') + '</button>').join('') + (g.p.length > max ? '<button type="button" class="grdplus" data-gr="open">+' + (g.p.length - max) + '</button>' : '');
  const etatSel = g => '<select class="grde" data-st="' + g.etat + '" aria-label="État du GRID ' + esc(g.numero) + '"' + (canW() && !g.archive ? '' : ' disabled') + '>' + ETATS.map(([v, l]) => '<option value="' + v + '"' + (v === g.etat ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  const archB = g => !canW() ? '' : g.archive ? '<button type="button" class="s grdarc" data-gr="unarch">' + IC.unarchive + 'Désarchiver</button>' : g.etat === 'termine' ? '<button type="button" class="s grdarc" data-gr="arch">' + IC.archive + 'Archiver</button>' : '';

  // ---------------------------------------------------------- Actions sur la liste
  async function setEtat(id, v) {
    const g = find(id); if (!g || g.etat === v) return;
    const avant = g.etat; g.etat = v; draw();
    try { await api('grid_save', {id, etat: v}); toast('GRID ' + g.numero + ' : ' + ETATS.find(x => x[0] === v)[1]); }
    catch (e) { g.etat = avant; draw(); toast('Non enregistré : ' + e.message); }
  }
  async function archiver(id, on) {
    const g = find(id); if (!g) return false;
    try { await wait(() => api('grid_archive', {id, archive: on})); } catch (e) { toast('Non enregistré : ' + e.message); return false; }
    toast(on ? 'GRID ' + g.numero + ' archivé' : 'GRID ' + g.numero + ' remis dans la liste');
    const a = on ? 0 : 1, d = S.data[a];
    if (d) { d.items = d.items.filter(x => x.id !== id); }
    if (S.data[0]) S.data[0].archives = Math.max(0, (S.data[0].archives || 0) + (on ? 1 : -1));
    S.data[1 - a] = null;
    draw(); if (S.arch || !on) reload();
    return true;
  }
  async function showPh(id) {
    let c = ''; [0, 1].forEach(a => S.data[a] && S.data[a].items.forEach(g => g.p.forEach(p => { if (p.i === id) c = p.c; })));
    if (F) { const y = F.p.find(x => x.i === id); if (y) c = y.c; }
    try { const r = await wait(() => api('grid_file_get', {id})); viewImg('data:' + r.mime + ';base64,' + r.b64, r.nom, c); }
    catch (e) { toast('Photo indisponible : ' + e.message); }
  }

  // ---------------------------------------------------------- Fiche
  let F = null;
  const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'mGrd'; modal.innerHTML = '<div class="sheet" id="sGrd"></div>'; document.body.appendChild(modal);
  const sheet = modal.firstChild;
  function edit(id) {
    const g = id ? find(id) : null;
    F = g ? {id: g.id, neuf: false, arch: g.archive, numero: g.numero, demande: g.demande, etat: g.etat, debut: g.debut, fin: g.fin, b: g.b.slice(), p: g.p.map(x => ({i: x.i, c: x.c})), out: [], np: [], dirty: false, cree_par: g.cree_par, cree_le: g.cree_le, pend: ''}
      : {id: newId(), neuf: true, arch: false, numero: '', demande: '', etat: 'afaire', debut: today(), fin: '', b: [], p: [], out: [], np: [], dirty: false, pend: ''};
    fiche(); modal.classList.add('on'); sheet.scrollTop = 0;
    if (F.neuf && !(typeof MOB !== 'undefined' && MOB.on)) { const i = document.getElementById('grdN'); if (i) i.focus(); }
  }
  function close() { F = null; modal.classList.remove('on'); }
  async function leave() {
    if (F && F.dirty && !await ask('Abandonner les modifications ?', 'Ce qui n’est pas enregistré sera perdu.', 'Abandonner')) return;
    close();
  }
  const ro = () => !canW() || F.arch;
  const chips = () => F.b.map(n => '<span class="grdchip"><a target="_blank" rel="noopener" href="' + esc(wbHref(n)) + '">' + esc(n) + '</a>' + (ro() ? '' : '<button type="button" data-t="wbdel" data-n="' + esc(n) + '" aria-label="Retirer ' + esc(n) + '" title="Retirer">' + IC.close + '</button>') + '</span>').join('');
  const phRow = (k, i, im, c) => '<div class="grdpr" data-k="' + k + '" data-i="' + i + '"><button type="button" class="grdth big" data-t="phview" aria-label="Agrandir la photo">' + im + '</button><input class="grdcap" maxlength="200" autocomplete="off" placeholder="Légende" aria-label="Légende de la photo" value="' + esc(c) + '"' + (ro() ? ' readonly' : '') + '>' + (ro() ? '<span></span>' : '<button type="button" class="ico sm" data-t="phdel" title="Retirer la photo" aria-label="Retirer la photo">' + IC.trash + '</button>') + '</div>';
  const photos = () => F.p.map((y, i) => phRow('p', i, thumb(y.i), y.c)).concat(F.np.map((y, i) => phRow('n', i, '<img alt="" draggable="false" src="data:image/jpeg;base64,' + y.thumb + '">', y.c))).join('');
  const drawWb = () => { const e = document.getElementById('grdWbs'); if (e) e.innerHTML = chips(); const c = document.getElementById('grdNb'); if (c) c.textContent = F.b.length || ''; };
  const drawPh = () => { const e = document.getElementById('grdPhs'); if (e) e.innerHTML = photos(); const c = document.getElementById('grdNp'); if (c) c.textContent = (F.p.length + F.np.length) || ''; };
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
      (F.neuf ? '' : '<p class="grdh">Créé par ' + esc(who(F.cree_par)) + (F.cree_le ? ' le ' + esc(fdate(F.cree_le)) : '') + (F.arch ? ' · archivé' : '') + '</p>') +
      '</div><div class="grdf">' +
      (!F.neuf && canW() && (String(F.cree_par).toLowerCase() === String(ME.email).toLowerCase() || ME.rights.PARAMETRES === 'admin') ? '<button type="button" class="s grdsup" data-t="del">' + IC.trash + 'Supprimer</button>' : '') +
      '<span></span>' +
      (!F.neuf && canW() && F.arch ? '<button type="button" class="s" data-t="unarch">' + IC.unarchive + 'Désarchiver</button>' : '') +
      (!F.neuf && canW() && !F.arch && find(F.id) && find(F.id).etat === 'termine' ? '<button type="button" class="s" data-t="arch">' + IC.archive + 'Archiver</button>' : '') +
      '<button type="button" class="s" data-t="x">' + (r ? 'Fermer' : 'Annuler') + '</button>' + (r ? '' : '<button type="button" class="s nvb" data-t="save">Enregistrer</button>') + '</div>';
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
    try {
      reader = new ZXing.BrowserMultiFormatReader();
      await reader.decodeFromConstraints({video: {facingMode: 'environment'}}, 'vid', res => {
        if (!res || F !== f) return;
        const c = wbOf(scanFix(String(res.getText()).toUpperCase())), now = Date.now();
        if (!c) return;
        if (c === last && now - at < 3000) { at = now; return; }
        last = c; at = now;
        const r = wbAdd(c); drawWb();
        if (r.n) { n++; msg.textContent = n + (n > 1 ? ' ajoutés' : ' ajouté') + ' · dernier : ' + c; try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
        else msg.textContent = r.max ? 'Maximum ' + MAXB + ' bordereaux' : r.dup ? 'Déjà dans la liste : ' + c : 'Code ignoré (trop court) : ' + c;
      });
    } catch (e) { msg.textContent = 'Caméra indisponible : ' + e.message; }
  }
  { const sc = $('#mScan'); if (sc) new MutationObserver(() => { if (!sc.classList.contains('on') && sc.classList.contains('grdscan')) sc.classList.remove('grdscan'); }).observe(sc, {attributes: true, attributeFilter: ['class']}); }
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
  let saving = false;
  async function save() {
    if (saving) return;
    read(); if (F.pend.trim()) fromInput();
    const f = F;
    const manque = !f.numero.trim() ? ['grdN', 'Indique le numéro de GRID'] : !isDate(f.debut) ? ['grdA', 'Indique la date de début'] : !isDate(f.fin) ? ['grdF', 'Indique la date de fin prévue'] : f.fin < f.debut ? ['grdF', 'La date de fin est avant la date de début'] : null;
    if (manque) { toast(manque[1]); const e = document.getElementById(manque[0]); if (e) e.focus(); return; }
    const p = {id: f.id, numero: f.numero.trim(), demande: f.demande.trim(), etat: f.etat, debut: f.debut, fin: f.fin, b: f.b};
    if (!f.neuf) { p.legendes = {}; f.p.forEach(y => { p.legendes[y.i] = y.c.trim(); }); if (f.out.length) p.retirer = f.out; }
    saving = true;
    try {
      await wait(async () => {
        await api('grid_save', p); f.neuf = false; f.out = [];
        while (f.np.length) {
          const y = f.np[0], r = await api('grid_file_add', {gid: f.id, name: y.name, mime: y.mime, b64: y.b64, thumb: y.thumb, c: y.c.trim()});
          S.files[r.id] = {nom: r.nom, mime: r.mime, thumb: y.thumb};
          f.p.push({i: r.id, c: y.c.trim()}); f.np.shift();
        }
      });
    } catch (e) { saving = false; toast((f.neuf ? 'Non enregistré : ' : 'Photo non envoyée : ') + e.message); if (F === f && !f.neuf) { drawPh(); reload(); } return; }
    saving = false; f.dirty = false;
    if (F === f) close();
    toast('GRID ' + p.numero + ' enregistré');
    reload();
  }
  async function supprimer() {
    const f = F;
    if (!await ask('Supprimer le GRID ' + f.numero + ' ?', 'Ses bordereaux et ses photos seront supprimés. Pour le garder, utilise plutôt l’état Terminé puis Archiver.', 'Supprimer')) return;
    try { await wait(() => api('grid_del', {id: f.id})); } catch (e) { return toast('Non supprimé : ' + e.message); }
    [0, 1].forEach(a => { if (S.data[a]) S.data[a].items = S.data[a].items.filter(x => x.id !== f.id); });
    close(); toast('GRID supprimé'); draw(); reload();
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
      if (await archiver(F.id, t === 'arch')) close(); return;
    }
    if (t === 'etat') { F.etat = b.dataset.v; F.dirty = true; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return; }
    if (t === 'wbadd') return fromInput();
    if (t === 'wbscan') return scan();
    if (t === 'wbdel') { F.b = F.b.filter(n => n !== b.dataset.n); F.dirty = true; return drawWb(); }
    if (t === 'copy') return copier();
    if (t === 'cam') return document.getElementById('grdFC').click();
    if (t === 'gal') return document.getElementById('grdFG').click();
    const row = b.closest('.grdpr'); if (!row) return;
    const k = row.dataset.k, i = +row.dataset.i;
    if (t === 'phdel') { read(); if (k === 'p') F.out.push(F.p.splice(i, 1)[0].i); else F.np.splice(i, 1); F.dirty = true; return drawPh(); }
    if (t === 'phview') { read(); if (k === 'p') return showPh(F.p[i].i); const y = F.np[i]; viewImg('data:' + y.mime + ';base64,' + y.b64, y.name, y.c); }
  });
  sheet.addEventListener('input', e => { if (!F) return; if (e.target.id !== 'grdB') F.dirty = true; if (e.target.id === 'grdF') { const a = document.getElementById('grdAl'); if (a) a.textContent = alertesTxt(e.target.value); } });
  sheet.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'grdB') { e.preventDefault(); fromInput(); } });
  sheet.addEventListener('paste', e => { if (e.target.id === 'grdB') setTimeout(fromInput, 0); });
  sheet.addEventListener('change', e => { if (e.target.id === 'grdFC' || e.target.id === 'grdFG') { const l = [...e.target.files]; e.target.value = ''; addPhotos(l); } });
  let downOut = false;
  modal.addEventListener('mousedown', e => { downOut = e.target === modal; });
  modal.addEventListener('click', e => { if (e.target === modal && downOut && F && !F.dirty) close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !modal.classList.contains('on') || $('#mAsk').classList.contains('on') || $('#mScan').classList.contains('on') || $('#mPhoto').classList.contains('on')) return;
    e.stopPropagation(); leave();
  }, true);

  // ---------------------------------------------------------- Page (PC)
  function onClick(e) {
    if (e.target.closest('a') || e.target.closest('select')) return;
    const b = e.target.closest('[data-gr]'), row = e.target.closest('[data-id]'), id = row && row.dataset.id, t = b && b.dataset.gr;
    if (t === 'retry') return load(S.arch);
    if (t === 'new') return edit('');
    if (t === 'arch') return archiver(id, true);
    if (t === 'unarch') return archiver(id, false);
    if (t === 'ph') return showPh(b.dataset.ph);
    if (t === 'toggle') { S.arch = !S.arch; draw(); return load(S.arch); }
    if (id) edit(id);
  }
  window.grdBtn = () => ok() ? '<button class="mod" data-m="' + PAGE + '"><span class="mi">' + IC.GRID + '</span><span><b>GRID</b></span></button>' : '';
  window.grdOpen = () => {
    S.arch = false;
    $('#main').innerHTML = '<div class="pg absb" data-m="' + PAGE + '"><div class="abh"><h3>GRID</h3><button type="button" class="s" id="grdArch" data-gr="toggle"></button>' + (canW() ? '<button type="button" class="s nvb" data-gr="new">' + IC.plus + 'Nouveau GRID</button>' : '') + '</div><div id="grdBody"></div></div>';
    const pg = $('#main .pg');
    pg.addEventListener('click', onClick);
    pg.addEventListener('change', e => { if (e.target.classList.contains('grde')) setEtat(e.target.closest('[data-id]').dataset.id, e.target.value); });
    draw(); load(false);
  };
  window.grdRefresh = () => { if (ok() && cur === PAGE) load(S.arch); };
  // Ouverture depuis une notification
  window.grdGo = async id => {
    if (!ok()) return;
    if (typeof MOB !== 'undefined' && MOB.on) mobGo('grid'); else openMod(PAGE);
    await load(false);
    if (!find(id)) await load(true);
    if (find(id)) edit(id);
  };

  // ---------------------------------------------------------- Téléphone : une carte par GRID
  window.grdMob = () => {
    const d = L();
    if (!d && !S.err) load(S.arch);
    const l = d ? tri(d.items) : [];
    return mobHead('', false) + '<div class="mbody grdmob"><div class="mptr"><h2 class="mpt">GRID</h2><button type="button" class="mall mdk" data-gr="toggle">' + (S.arch ? 'Actifs' : 'Archives') + '</button></div>' +
      (canW() && !S.arch ? '<button type="button" class="mnvb" data-gr="new">' + mi('plus', 24) + '<span>Nouveau GRID</span></button>' : '') +
      (!d ? '<p class="grdv">' + (S.err ? 'Impossible de charger : ' + esc(S.err) + ' <button type="button" class="s" data-gr="retry">Réessayer</button>' : 'Chargement…') + '</p>' : !l.length ? '<p class="grdv">' + (S.arch ? 'Aucun GRID archivé.' : 'Aucun GRID pour le moment.') + '</p>' :
        l.map(g => '<div class="grdc" data-id="' + esc(g.id) + '" data-st="' + g.etat + '"><div class="grdch"><b>' + esc(g.numero) + '</b>' + rebours(g) + '</div>' + (g.demande ? '<p>' + esc(g.demande) + '</p>' : '') +
          '<small>' + jfr(g.debut) + ' → ' + jfr(g.fin) + '</small>' + (g.b.length ? '<div class="gwb">' + wbCell(g, 4) + '</div>' : '') + (g.p.length ? '<div class="gph">' + phCell(g, 4) + '</div>' : '') +
          '<div class="grdcb">' + etatSel(g) + archB(g) + '</div></div>').join('')) + '</div>';
  };
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#mob .grdmob')) onClick(e); });
  document.addEventListener('change', e => { if (e.target.classList && e.target.classList.contains('grde') && e.target.closest('#mob .grdmob')) setEtat(e.target.closest('[data-id]').dataset.id, e.target.value); });
  setInterval(() => { if (ME && !document.hidden && cur === PAGE && !F) window.grdRefresh(); }, 300000);

  // ---------------------------------------------------------- Styles
  const st = document.createElement('style');
  const R = 'html:root:root:root:root ';
  st.textContent = [
    '.mod[data-m="GRID"],.pg[data-m="GRID"],.ht[data-m="GRID"]{--mc:20,170,160}',
    '.grdv{color:var(--mut);text-align:center;margin:40px 10px}',
    '#grdArch b{margin-left:4px}',
    '.grdw{overflow:auto;min-height:0;flex:1;border:1px solid var(--line);border-radius:14px;background:var(--panel)}',
    '.pg[data-m="GRID"]{display:flex;flex-direction:column;min-height:0}.pg[data-m="GRID"] #grdBody{display:flex;flex-direction:column;min-height:0;flex:1}',
    R + '.grdt{width:100%;border-collapse:collapse;font-size:13.5px}',
    R + '.grdt th{position:sticky;top:0;z-index:1;background:var(--raised);text-align:left;font-size:12px;font-weight:600;color:var(--mut);padding:8px 10px;white-space:nowrap}',
    R + '.grdt td{padding:8px 10px;border-top:1px solid var(--line);vertical-align:middle}',
    R + '.grdt tbody tr{cursor:pointer}' + R + '.grdt tbody tr:hover{background:var(--hov)}',
    R + '.grdt tr[data-st=termine] td.gdm,' + R + '.grdt tr[data-st=termine] td.gdt{color:var(--mut)}',
    R + '.grdt td.gn button{border:0!important;background:none!important;box-shadow:none!important;padding:0;margin:0;min-height:0;font:700 14.5px var(--disp);color:var(--ink)!important;cursor:pointer;white-space:nowrap}',
    '.grdt td.gdm{min-width:140px;width:30%}.grdt td.gdm div{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-line;overflow-wrap:anywhere}',
    '.grdt td.gdt,.grdt td.gac{white-space:nowrap}',
    '.grdt td.gwb a,.grdc .gwb a{display:block;width:max-content;font:600 12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--ink);text-decoration:underline;text-underline-offset:2px}',
    R + '.grdplus{border:0!important;background:none!important;box-shadow:none!important;padding:0 4px;margin:0;min-height:0;color:var(--mut)!important;font:600 12px var(--disp);cursor:pointer}',
    '.grdt td.gph{white-space:nowrap}',
    R + '.grdth{display:inline-flex;flex-direction:column;align-items:center;gap:2px;width:auto;height:auto;min-height:0;padding:0;margin:0 6px 0 0;border:0!important;background:none!important;box-shadow:none!important;cursor:pointer;color:var(--mut)!important;vertical-align:top}',
    '.grdth img,.grdth>svg{display:block;width:40px;height:40px;object-fit:cover;border-radius:7px;border:1px solid var(--line);background:var(--bg);box-sizing:border-box}.grdth>svg{padding:9px}',
    '.grdth small{max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}',
    R + '.grde{width:auto;margin:0;padding:5px 26px 5px 10px;min-height:32px;border-radius:999px;font:600 12.5px var(--disp);border:1px solid var(--line);background-color:var(--raised);color:var(--ink);cursor:pointer}',
    R + '.grde[data-st=encours]{border-color:#2F6FDE;color:#4B8BF4}' + R + '.grde[data-st=termine]{border-color:#22A565;color:#22A565}' + R + '.grde option{color:var(--ink);background:var(--bg)}',
    '.grdj{display:inline-block;white-space:nowrap;padding:3px 10px;border-radius:999px;border:1px solid var(--line);font:700 12.5px var(--disp)}',
    '.grdj.bt{border-color:#E8910C;color:#E8910C}.grdj.urg{border-color:#E5484D;color:#E5484D}.grdj.ret{border-color:#E5484D;background:#E5484D;color:#fff}.grdj.fin{color:var(--mut)}',
    R + '.grdarc{width:auto;margin:0;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;padding:5px 12px;min-height:32px}.grdarc svg{width:16px;height:16px;margin:0}',
    '#mGrd{z-index:40}#mGrd .sheet{max-width:640px;width:94vw;overflow-y:auto;max-height:100%}#mGrd .tt{display:flex;align-items:center;justify-content:space-between;gap:10px}#mGrd .tt h3{flex:1;margin:0;overflow-wrap:anywhere}#mGrd .tt h3 svg{width:20px;height:20px;vertical-align:-3px;margin-right:8px}',
    '#mScan.grdscan{z-index:60}',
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
    '.grdf{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:14px}.grdf>span{flex:1}',
    R + '.grdf .grdsup{color:#E5484D!important}',
    '.grdmob .grdc{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:12px 14px;margin:0 0 10px}',
    '.grdmob .grdch{display:flex;justify-content:space-between;gap:10px;align-items:center}.grdmob .grdch b{font:700 17px var(--disp);overflow-wrap:anywhere}',
    '.grdmob .grdc p{margin:6px 0;white-space:pre-line;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}',
    '.grdmob .grdc small{display:block;color:var(--mut)}.grdmob .grdc .gwb,.grdmob .grdc .gph{margin-top:8px}',
    '.grdmob .grdcb{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-top:10px}',
    R + '.grdmob .grde{min-height:42px;font-size:15px}',
    '@media(max-width:600px){.grdwbi{grid-template-columns:1fr 1fr}.grdwbi input{grid-column:1/-1}}'
  ].join('\n');
  document.head.appendChild(st);
})();
