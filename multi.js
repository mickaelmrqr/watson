// Watson : sélection de plusieurs dossiers (appui long), puis Étape, Télécharger, Archiver ou Supprimer en une fois.
// Dossiers (MODS_SEL) : gérés ici. Suivi Spark, GRID, Todo List et RoadMap : chacun fournit sa liste et ses actions (PAGES).
// Droits : les mêmes que dossier par dossier (le serveur les revérifie).
(() => {
  const MODS_SEL = ['AWB', 'HP', 'PPWK', 'DOM', 'SPARK', 'SECURITY', 'CCTV', 'FSC'];
  const HOLD = 450, HOLD_SOURIS = 550, MOVE = 8;    // durée de l'appui long (ms) au doigt et à la souris (un peu plus, pour laisser glisser une case) ; tolérance (px)
  const SEL = {on: false, m: '', sig: '', ids: new Set()};
  let lp = null, eat = false, eatT = 0;

  const phone = () => typeof MOB !== 'undefined' && !!MOB.on;
  // box : la zone de la page ; pc et mob : ses cases ; api : ses dossiers, ses droits et ses actions
  const PAGES = {
    SUIVI: {box: '.svb, #svSum, #mob .mc.msv2', pc: '#main .svb-c[data-id], #main .svs-di[data-o]', mob: '#mob .mc.msv2[data-id]', api: () => window.svSel},
    GRID: {box: '#grdBody, #mob .grdmob', pc: '#grdBody .grdc[data-id]', mob: '#mob .grdmob .grdc[data-id]', api: () => window.grdSel},
    MYTODO: {box: '#tdlBody, #mob .tdlmob', pc: '#tdlBody .tdli[data-id]', mob: '#mob .tdlmob .tdlc[data-id]', api: () => window.tdlSel},
    ROADMAP: {box: '#rmBody', pc: '#rmBody .rmi[data-id]', mob: '', api: () => window.rmSel}
  };
  const autre = m => Object.prototype.hasOwnProperty.call(PAGES, m) ? PAGES[m].api() : null;
  const idCase = c => String(c.dataset.id || c.dataset.o || '');
  const selecteur = () => Object.values(PAGES).map(p => phone() ? p.mob : p.pc).filter(Boolean).concat(phone() ? '#mob .mc[data-id]' : '#main .card[data-id]').join(',');
  const k = m => m + (!phone() && showArch ? '_a' : '');
  const archived = () => !phone() && !!showArch;
  const list = m => { const a = autre(m); return a ? a.items() : cache[k(m)] || []; };
  const chosen = () => list(SEL.m).filter(r => SEL.ids.has(String(r.id)));
  const pl = n => n > 1 ? 's' : '';

  // ---------- droits
  const writer = m => ['ecriture', 'admin'].includes(ME.rights[m]);
  const mine = (m, r) => ME.rights[m] === 'admin' || String(r.cree_par).toLowerCase() === ME.email;
  const tmp = r => !!r._tmp || String(r.id).startsWith('tmp_');
  const stepCan = (m, r) => writer(m) && !archived() && !tmp(r) && !(m === 'CCTV' && ME.rights.CCTV !== 'admin');
  const archCan = (m, r) => writer(m) && !archived() && !tmp(r) && r.archive !== true && !r.suppr_par && kindOfM(m, r) === 'ok' && mine(m, r);
  const unarchCan = (m, r) => writer(m) && archived() && !tmp(r);
  const delCan = (m, r) => writer(m) && !tmp(r) && !r.suppr_par && mine(m, r);

  // ---------- quelle case ?
  function caseDe(t) {
    if (!t || !t.closest) return null;
    return t.closest(selecteur());
  }
  function info(c) {
    const p = Object.keys(PAGES).find(x => { const s = phone() ? PAGES[x].mob : PAGES[x].pc; return s && c.matches(s); });
    if (p) {
      const a = autre(p), r = a && a.items().find(x => String(x.id) === idCase(c));
      return r && !tmp(r) ? {m: p, r, id: String(r.id)} : null;
    }
    let m = '';
    if (phone()) { const b = c.querySelector('.mcb[data-a="card"]'); m = b ? b.dataset.m : ''; }
    else { const h = c.closest('.tdc[data-m], .pg[data-m]'); m = h ? h.dataset.m : ''; }
    if (!MODS_SEL.includes(m)) return null;
    const r = list(m).find(x => String(x.id) === String(c.dataset.id));
    return r && !tmp(r) ? {m, r, id: String(r.id)} : null;
  }
  function signature() {
    const a = SEL.on && autre(SEL.m);
    if (a) return [phone() ? 'mob' : 'pc', phone() ? MOB.view : '', SEL.m, a.arch() ? 'a' : '', document.querySelector(PAGES[SEL.m].box) ? 1 : 0].join(':');
    if (phone()) return ['mob', MOB.view, MOB.tm || '', MOB.lm || '', MOB.view === 'ppwk' ? MOB.cat : ''].join(':');
    const p = document.querySelector('#main .pg');
    return ['pc', p ? p.dataset.m : '', showArch ? 'a' : ''].join(':');
  }

  // la signature d'une page, avant même d'y avoir coché quelque chose
  function signatureDe(m) {
    const av = [SEL.on, SEL.m]; SEL.on = true; SEL.m = m;
    const s = signature(); SEL.on = av[0]; SEL.m = av[1]; return s;
  }

  // ---------- entrer, cocher, sortir
  function start(m) {
    SEL.on = true; SEL.m = m; SEL.sig = signature(); SEL.ids.clear();
    document.documentElement.classList.add('selmode');
    try { closePop(); } catch (e) {}
  }
  function toggle(id) {
    if (SEL.ids.has(id)) SEL.ids.delete(id); else SEL.ids.add(id);
    if (!SEL.ids.size) return quit();
    sync();
  }
  function quit() {
    if (!SEL.on) return;
    SEL.on = false; SEL.ids.clear();
    document.documentElement.classList.remove('selmode');
    document.querySelectorAll('.selk').forEach(x => x.remove());
    document.querySelectorAll('.selc, .selcase').forEach(x => x.classList.remove('selc', 'selcase'));
    ferme();
    document.querySelectorAll('[data-dragwas]').forEach(c => { c.setAttribute('draggable', 'true'); delete c.dataset.dragwas; });
    const bar = document.getElementById('selBar'); if (bar) bar.remove();
  }
  // appelée après chaque redessin : on repose les coches
  function sync() {
    if (!SEL.on) return;
    if (SEL.sig !== signature()) return quit();
    const all = autre(SEL.m) ? list(SEL.m) : cache[k(SEL.m)];
    if (all) SEL.ids.forEach(id => { if (!all.some(r => String(r.id) === id)) SEL.ids.delete(id); });
    if (!SEL.ids.size) return quit();
    document.querySelectorAll(selecteur()).forEach(c => {
      const i = info(c); if (!i || i.m !== SEL.m) return;
      c.classList.add('selcase');
      c.classList.toggle('selc', SEL.ids.has(i.id));
      if (!c.querySelector(':scope > .selk')) { const s = document.createElement('span'); s.className = 'selk'; s.setAttribute('aria-hidden', 'true'); c.appendChild(s); }
      if (c.getAttribute('draggable') === 'true') { c.setAttribute('draggable', 'false'); c.dataset.dragwas = '1'; }
    });
    drawBar();
  }
  window.selSync = sync;
  window.selQuit = quit;

  // ---------- barre d'actions
  function drawBar() {
    let bar = document.getElementById('selBar');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'selBar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Actions sur les dossiers cochés');
      bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.sel; if (a === 'x') quit(); else if (a === 'step') askStep(); else if (a === 'dl') choixFormat(b); else if (a === 'arch') doArch(); else if (a === 'del') doDel(); };
      document.body.appendChild(bar);
    }
    const m = SEL.m, L = chosen(), n = L.length, a = autre(m), arch = a ? a.arch() : archived();
    const peutEcrire = a ? a.ecrit() : writer(m);
    const nA = L.filter(r => a ? a.archCan(r) : (arch ? unarchCan : archCan)(m, r)).length;
    const nD = L.filter(r => a ? a.delCan(r) : delCan(m, r)).length;
    const nS = L.filter(r => a ? a.stepCan(r) : stepCan(m, r)).length;
    const withStep = peutEcrire && !arch && !(m === 'CCTV' && ME.rights.CCTV !== 'admin');
    const withArch = peutEcrire && (!a || a.archive !== false);
    const btn = (act, ico, lab, count, cls) => '<button type="button" data-sel="' + act + '" class="' + (cls || '') + (count ? '' : ' off') + '">' + ico + '<span>' + lab + (count && count < n ? ' (' + count + ')' : '') + '</span></button>';
    ferme();
    bar.innerHTML = '<button type="button" class="selx" data-sel="x" title="Annuler la sélection" aria-label="Annuler la sélection">' + IC.close + '</button><b class="seln">' + n + '<small> coché' + pl(n) + '</small></b>' +
      (withStep ? btn('step', IC.step, 'Étape', nS) : '') +
      btn('dl', IC_DL, 'Télécharger', n) +
      (withArch ? btn('arch', arch ? IC.unarchive : IC.archive, arch ? 'Désarchiver' : 'Archiver', nA) : '') +
      (peutEcrire ? btn('del', IC.trash, 'Supprimer', nD, 'dng') : '');
  }

  // ---------- télécharger les seules cases cochées (PDF ou Excel)
  const IC_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/></svg>';
  function ferme() { const x = document.getElementById('selFmt'); if (x) x.remove(); }
  function choixFormat(btn) {
    if (document.getElementById('selFmt')) return ferme();
    const d = document.createElement('div'); d.id = 'selFmt'; d.setAttribute('role', 'menu');
    d.innerHTML = '<button type="button" role="menuitem" data-f="pdf">PDF</button><button type="button" role="menuitem" data-f="xlsx">Excel</button>';
    d.onclick = e => { const b = e.target.closest('[data-f]'); if (b) telecharger(b.dataset.f); };
    document.body.appendChild(d);
    const r = btn.getBoundingClientRect(), z = window.wxEchelle ? window.wxEchelle() : 1, w = d.getBoundingClientRect();
    d.style.left = (Math.max(8, Math.min(r.left + r.width / 2 - w.width / 2, window.innerWidth - w.width - 8)) / z) + 'px';
    d.style.top = ((r.top - w.height - 8) / z) + 'px';
    d.querySelector('button').focus();
  }
  function telecharger(format) {
    ferme();
    if (!window.wxSelection) return toast('Le téléchargement se prépare : réessaie dans un instant.');
    const m = SEL.m, L = chosen(), a = autre(m);
    window.wxSelection(a ? a.spec(L) : window.wxSpecDossiers(m, L, archived()), format);
  }

  // ---------- choix de l'étape
  function commonSteps() {
    const m = SEL.m, L = chosen().filter(r => stepCan(m, r));
    if (!L.length) return {L, st: []};
    const per = L.map(r => stepsOf(m, r));
    const st = per[0].filter(s => s.masque !== true && per.every(l => l.some(x => x.code === s.code)) && !(m === 'HP' && s.code === 'OUVRIR_SPARK' && !writer('SPARK')));
    return {L, st};
  }
  function askStep() {
    const m = SEL.m, a = autre(m);
    const {L, st} = a ? {L: chosen().filter(r => a.stepCan(r)), st: a.steps().map(s => ({code: s[0], libelle_bouton: s[1], ic: s[2], final: s[3]}))} : commonSteps();
    const icone = s => a ? stepIc(s.ic) : stepIc(s.code);
    const courante = r => a ? a.stepOf(r) : r.etape;
    if (!L.length) return toast('Tu ne peux pas changer l’étape de ces dossiers');
    if (!st.length) return toast('Ces dossiers n’ont aucune étape en commun');
    const titre = L.length + ' dossier' + pl(L.length);
    const ligne = s => { const here = L.filter(r => courante(r) === s.code).length; return {s, here, cur: here === L.length, lab: esc(s.libelle_bouton || s.libelle_etat), deja: here ? (here === L.length ? 'Déjà ici' : here + ' déjà ici') : ''}; };
    const rows = st.map(ligne);
    if (phone()) {
      mobSheetClose();
      const sh = document.createElement('div'); sh.id = 'mobSheet';
      sh.innerHTML = '<div class="msh-bg" data-a="shx"></div><div class="msh"><div class="msh-t"><b>' + titre + '</b><button data-a="shx" aria-label="Fermer">' + mi('x', 31) + '</button></div><div class="msl">' +
        rows.map(x => '<button class="msp' + (x.cur ? ' cur' : '') + (x.s.final === true ? ' fin' : '') + '" data-c="' + esc(x.s.code) + '"' + (x.cur ? ' disabled' : '') + '><span class="mdot">' + icone(x.s) + '</span><span class="mspl">' + x.lab + '</span><span class="msw">' + x.deja + '</span></button>').join('') + '</div></div>';
      sh.onclick = e => { if (e.target.closest('[data-a="shx"]')) return mobSheetClose(); const b = e.target.closest('[data-c]'); if (b) { mobSheetClose(); applyStep(m, b.dataset.c); } };
      document.body.appendChild(sh);
      return;
    }
    bandR = null;
    $('#band').innerHTML = '<div class="bt"><b>' + titre + '</b><span>Choisis l\'étape</span><button class="ico sm" id="bandX" aria-label="Fermer" title="Fermer">' + IC.close + '</button></div><div class="flow vt">' +
      rows.map(x => '<button class="stp ' + (x.cur ? 'cur' : '') + (x.s.final === true ? ' fin' : '') + '" data-e="' + esc(x.s.code) + '"><span class="dot">' + icone(x.s) + '</span><span class="nm">' + x.lab + '</span><span class="wh">' + x.deja + '</span></button>').join('') + '</div>';
    $('#bandX').onclick = closePop;
    $('#band').onclick = e => { const o = e.target.closest('.stp'); if (!o || o.classList.contains('cur')) return; const code = o.dataset.e; closePop(); applyStep(m, code); };
    $('#mBand').classList.add('on');
  }
  const redraw = () => { drawCards(); if (phone()) mobRender(); };
  async function applyStep(m, code) {
    const a = autre(m);
    if (a) {
      const L = chosen().filter(r => a.stepCan(r) && a.stepOf(r) !== code);
      if (!L.length) return toast('Ces dossiers sont déjà à cette étape');
      quit();
      return a.setStep(L, code);
    }
    const ids = chosen().filter(r => stepCan(m, r) && r.etape !== code && stepsOf(m, r).some(s => s.code === code)).map(r => String(r.id));
    if (!ids.length) return toast('Ces dossiers sont déjà à cette étape');
    const n = ids.length;
    if (m === 'HP' && code === 'OUVRIR_SPARK' && !(await ask('Créer ' + n + ' Spark à ouvrir ?', (n > 1 ? 'Ces HP seront copiés dans « Spark à ouvrir » puis archivés.' : 'Ce HP sera copié dans « Spark à ouvrir » puis archivé.'), 'Créer'))) return;
    const lab = stLabel(code, m);
    let bd = '';
    if (m === 'FSC' && code === 'ENVOYE' && !(bd = await fscBordereau('', n))) return;   // un seul bordereau pour toute la sélection
    quit();
    focusMod(m);
    let done = 0; const coll = [];
    ids.forEach(id => { const r = (cache[m] || []).find(x => String(x.id) === id); if (!r) return; focusMod(m); doStep(r, code, true, bd || undefined, coll); done++; });
    if (coll.length) envoiLot(m, coll);   // v4.438 : un seul envoi pour la sélection
    const an = coll.filter(x => x.old && peutAnnuler(m, x.old.etape, x.vers)), act = an.length && an.length === coll.length && an.length === done ? {fn: () => annulerEtapes(m, an)} : null;   // v4.439 (n 38)
    if (phone()) { mobRender(); mobOk(done + ' dossier' + pl(done) + ' modifié' + pl(done)); if (act) toast(done + ' dossier' + pl(done) + ' → ' + lab, act); chain.then(() => mobRender()); }
    else toast(done + ' dossier' + pl(done) + ' → ' + lab, act);
  }

  // ---------- archiver, désarchiver, supprimer : un envoi après l'autre ; en cas d'échec, seul le dossier concerné revient
  function retirer(m, ids, action, fx) {
    const cle = k(m), L = (cache[cle] || []).filter(r => ids.includes(String(r.id)));
    if (!L.length) return;
    quit();
    focusMod(m);
    const out = () => {
      cache[cle] = (cache[cle] || []).filter(x => !ids.includes(String(x.id)));
      if (key() === cle) rows = cache[cle];
      redraw();
    };
    if (phone()) { L.forEach(r => { const el = document.querySelector('#mob .mc[data-id="' + CSS.escape(String(r.id)) + '"]'); if (el) el.classList.add('mout'); }); setTimeout(out, 280); }
    else { L.forEach(r => FX.out(fx, FX.card(r.id))); out(); }
    envoiLot(m, L.map(r => ({op: {a: action, id: r.id}, rate: () => {
      if (!(cache[cle] || []).some(x => x.id === r.id)) cache[cle] = [r].concat(cache[cle] || []);
      if (key() === cle) rows = cache[cle];
      redraw();
    }})));
    if (action !== 'delete_request') { delete cache[action === 'archive' ? m + '_a' : m]; }   // l'autre liste sera relue
  }
  async function doArch() {
    const a = autre(SEL.m);
    if (a) {
      const L = chosen().filter(r => a.archCan(r)), arch = a.arch(), n = L.length;
      if (!n) return toast(a.archNon || 'Tu ne peux pas archiver ces dossiers');
      const reste = chosen().length - n;
      if (!arch && !(await ask('Archiver ' + n + ' dossier' + pl(n) + ' ?', (n > 1 ? 'Ils quitteront la liste active.' : 'Il quittera la liste active.') + (reste ? ' ' + reste + (reste > 1 ? ' autres cochés restent.' : ' autre coché reste.') : ''), 'Archiver'))) return;
      quit();
      return a.arch_(L, !arch);
    }
    const m = SEL.m, L = chosen(), arch = archived(), can = arch ? unarchCan : archCan, oui = L.filter(r => can(m, r));
    if (!oui.length) return toast(arch ? 'Tu ne peux pas désarchiver ces dossiers' : L.every(r => kindOfM(m, r) !== 'ok') ? 'Seuls les dossiers terminés peuvent être archivés' : 'Seul le créateur ou un administrateur peut archiver ces dossiers');
    const n = oui.length, ids = oui.map(r => String(r.id));
    if (!arch) {
      const pasFini = L.filter(r => !can(m, r) && kindOfM(m, r) !== 'ok').length, autre = L.length - n - pasFini;
      let t = n > 1 ? 'Ils quitteront la liste active. Tu pourras les retrouver dans « Voir les archives ».' : 'Il quittera la liste active. Tu pourras le retrouver dans « Voir les archives ».';
      if (pasFini) t += ' ' + pasFini + (pasFini > 1 ? ' dossiers cochés ne sont pas terminés : ils restent.' : ' dossier coché n’est pas terminé : il reste.');
      if (autre) t += ' ' + autre + (autre > 1 ? ' autres ne sont pas à toi : ils restent.' : ' autre n’est pas à toi : il reste.');
      if (!(await ask('Archiver ' + n + ' dossier' + pl(n) + ' ?', t, 'Archiver'))) return;
    }
    retirer(m, ids, arch ? 'unarchive' : 'archive', 'arch');
  }
  async function doDel() {
    const a = autre(SEL.m);
    if (a) {
      const L = chosen().filter(r => a.delCan(r)), n = L.length, reste = chosen().length - n;
      if (!n) return toast('Tu ne peux pas supprimer ces dossiers');
      let t = (n > 1 ? 'Ils seront supprimés définitivement' : 'Il sera supprimé définitivement') + (a.delPlus || '') + '.';
      if (reste) t += ' ' + reste + (reste > 1 ? ' autres cochés ne sont pas à toi : ils restent.' : ' autre coché n’est pas à toi : il reste.');
      if (!(await ask('Supprimer ' + n + ' ' + (a.nom || 'dossier') + pl(n) + ' ?', t, 'Supprimer'))) return;
      quit();
      return a.del(L);
    }
    const m = SEL.m, L = chosen(), oui = L.filter(r => delCan(m, r));
    if (!oui.length) return toast('Seul le créateur ou un administrateur peut supprimer ces dossiers');
    const n = oui.length, reste = L.length - n, ids = oui.map(r => String(r.id));
    let t = n > 1 ? 'Les dossiers, leurs commentaires et leurs fichiers seront supprimés définitivement.' : 'Le dossier, ses commentaires et ses fichiers seront supprimés définitivement.';
    if (reste) t += ' ' + reste + (reste > 1 ? ' autres dossiers cochés ne sont pas à toi : ils restent.' : ' autre dossier coché n’est pas à toi : il reste.');
    if (!(await ask('Supprimer ' + n + ' dossier' + pl(n) + ' ?', t, 'Supprimer'))) return;
    retirer(m, ids, 'delete_request', 'del');
  }

  // ---------- appui long
  const stop = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  function fire() {
    const i = lp && lp.i, sig = lp && lp.sig; lp = null;   // la liste a pu être redessinée pendant l'appui : on garde le numéro du dossier
    if (!i || sig !== signatureDe(i.m)) return;
    eat = true; clearTimeout(eatT);
    if (SEL.on && SEL.m !== i.m) quit();
    if (!SEL.on) { start(i.m); SEL.ids.add(i.id); sync(); try { if (navigator.vibrate) navigator.vibrate(25); } catch (e) {} }
    else toggle(i.id);
    try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (e) {}
  }
  document.addEventListener('pointerdown', e => {
    stop(); eat = false;
    if (e.button !== 0 || e.isPrimary === false) return;
    const c = caseDe(e.target); if (!c || !ME) return;
    if (e.target.closest('a, input, select, textarea, label') || (e.target.closest('button') && !e.target.closest('.mcb, .tdlo, .svs-di, .grdnum'))) return;
    const i = info(c); if (!i) return;
    lp = {i, sig: signatureDe(i.m), x: e.clientX, y: e.clientY, t: setTimeout(fire, e.pointerType === 'mouse' ? HOLD_SOURIS : HOLD)};
  }, true);
  document.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > MOVE) stop(); }, true);
  const up = () => { stop(); if (eat) { clearTimeout(eatT); eatT = setTimeout(() => { eat = false; }, 60); } };   // le « clic » du relâchement ne doit rien ouvrir
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  ['dragstart', 'wheel'].forEach(ev => document.addEventListener(ev, stop, {capture: true, passive: true}));
  document.addEventListener('contextmenu', e => { if ((lp || SEL.on || eat) && caseDe(e.target) && (phone() || e.pointerType === 'touch' || matchMedia('(hover:none)').matches)) e.preventDefault(); }, true);
  document.addEventListener('click', e => { if (!e.target.closest('#selFmt, #selBar [data-sel="dl"]')) ferme(); }, true);
  document.addEventListener('click', e => {
    if (eat) { eat = false; if (caseDe(e.target)) { e.preventDefault(); e.stopPropagation(); return; } }
    if (!SEL.on) return;
    const c = caseDe(e.target); if (!c) return;
    const i = info(c);
    e.preventDefault(); e.stopPropagation();
    if (i && i.m === SEL.m) toggle(i.id);
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !SEL.on || $('#mAsk').classList.contains('on')) return;
    e.stopPropagation();
    if ($('#mBand').classList.contains('on')) closePop(); else quit();
  }, true);
  // changement de page : la sélection ne suit pas
  const main = document.getElementById('main');
  let prevu = 0;
  if (main) new MutationObserver(() => { if (SEL.on && !prevu) prevu = setTimeout(() => { prevu = 0; sync(); }, 0); }).observe(main, {childList: true, subtree: true});

  const css = document.createElement('style');
  css.textContent = `
html.selmode:not(#z#z) .selcase{position:relative!important;cursor:pointer;-webkit-user-select:none;user-select:none}
html.selmode:not(#z#z) .selcase.selc{outline:3px solid #2F6FDE!important;outline-offset:-1px}
html.selmode:not(#z#z#z) .selcase.selc{opacity:1!important;filter:none!important}   /* un dossier en attente (grisé) reste bien visible une fois coché */
html.selmode:not(#z#z) .selcase>.selk{display:block!important;position:absolute!important;top:6px!important;right:6px!important;left:auto!important;bottom:auto!important;width:24px!important;height:24px!important;min-width:0!important;margin:0!important;padding:0!important;border-radius:50%!important;border:2px solid #8a93a3!important;background:#fff!important;box-shadow:0 1px 4px rgba(0,0,0,.25);z-index:6;pointer-events:none;box-sizing:border-box!important}
html.selmode:not(#z#z) .svb-c.selcase .vc-d>.vq{visibility:hidden!important}
html.selmode:not(#z#z) .selcase.selc>.selk{border-color:#2F6FDE!important;background:#2F6FDE!important}
html.selmode:not(#z#z) .selcase.selc>.selk::after{content:'';position:absolute;left:6px;top:2px;width:5px;height:11px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(45deg)}
html.selmode #mob .mc :is(.mse,.hpsp){visibility:hidden}
html[data-mob="1"] #mob :is(.mc,.grdc,.tdlc){-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
@media (hover:none){#main :is(.card,.svb-c,.svs-di,.grdc,.tdli,.rmi){-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}}
#selBar{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:18;display:flex;align-items:center;gap:6px;max-width:calc(100vw - 20px);padding:8px 10px;border-radius:16px;background:#1f2430;color:#fff;box-shadow:0 12px 34px rgba(10,20,40,.35);font:600 15px/1.2 var(--body);white-space:nowrap;animation:selin .18s ease}
@keyframes selin{from{opacity:0;margin-bottom:-14px}to{opacity:1;margin-bottom:0}}
html:not(#z#z#z) #selBar button{display:flex;align-items:center;justify-content:center;gap:7px;min-height:40px;margin:0;padding:8px 14px;border:0!important;border-radius:11px!important;background:rgba(255,255,255,.12)!important;color:#fff!important;font:inherit;cursor:pointer;box-shadow:none!important}
html:not(#z#z#z) #selBar button:hover{background:rgba(255,255,255,.22)!important}
html:not(#z#z#z) #selBar button.dng{background:#fff!important;color:#c1121f!important;font-weight:800}
html:not(#z#z#z) #selBar button.dng:hover{background:#ffe9ea!important}
html:not(#z#z#z) #selBar button.dng.off{opacity:.55}
#selFmt{position:fixed;z-index:19;display:flex;gap:6px;padding:8px;border-radius:14px;background:#1f2430;box-shadow:0 12px 34px rgba(10,20,40,.35)}
html:not(#z#z#z) #selFmt button{min-width:92px;min-height:42px;margin:0;border:0!important;border-radius:10px!important;background:#fff!important;color:#1b2030!important;font:700 15px/1 var(--body);cursor:pointer}
html:not(#z#z#z) #selBar button.off{opacity:.4}
html:not(#z#z#z) #selBar button.selx{padding:8px 10px;background:transparent!important}
#selBar svg{width:19px;height:19px;flex:none}
#selBar .seln{padding:0 8px 0 2px;font-size:17px}
#selBar .seln small{font-weight:600;font-size:14px;opacity:.75}
html[data-mob="1"] #selBar{left:0;right:0;bottom:0;transform:none;max-width:none;z-index:17;border-radius:16px 16px 0 0;gap:6px;padding:9px 8px calc(9px + env(safe-area-inset-bottom));font-size:clamp(11.5px,3.5vw,14px)}
html[data-mob="1"]:not(#z#z#z) #selBar button{flex:1 1 0;min-width:0;flex-direction:column;gap:3px;min-height:56px;padding:6px 2px}
html[data-mob="1"]:not(#z#z#z) #selBar button.selx{flex:0 0 40px}
@layer charte{html[data-mob="1"] #selBar button[data-sel] span{font-size:clamp(11.5px,3.4vw,14px)!important}}
html[data-mob="1"] #selBar svg{width:23px;height:23px}
html[data-mob="1"] #selBar{flex-wrap:wrap}
html[data-mob="1"]:not(#z#z#z) #selBar button.selx{min-height:36px;padding:4px}
html[data-mob="1"] #selBar .seln{flex:0 0 calc(100% - 46px);display:flex;align-items:baseline;gap:5px;padding:0 4px;font-size:20px}
html[data-mob="1"] #selBar .seln small{font-size:14px}
html[data-mob="1"].selmode #mob .mbody{padding-bottom:calc(150px + env(safe-area-inset-bottom))}
html[data-mob="1"].selmode #mob .mnav{visibility:hidden}
`;
  document.head.appendChild(css);
})();
