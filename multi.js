// Watson : sélection de plusieurs dossiers (appui long), puis Étape, Archiver ou Supprimer en une fois.
// Droits : les mêmes que dossier par dossier (le serveur les revérifie).
(() => {
  const MODS_SEL = ['AWB', 'HP', 'PPWK', 'DOM', 'SPARK', 'SECURITY', 'CCTV', 'FSC'];
  const HOLD = 450, HOLD_SOURIS = 550, MOVE = 8;    // durée de l'appui long (ms) au doigt et à la souris (un peu plus, pour laisser glisser une case) ; tolérance (px)
  const SEL = {on: false, m: '', sig: '', ids: new Set()};
  let lp = null, eat = false, eatT = 0;

  const phone = () => typeof MOB !== 'undefined' && !!MOB.on;
  const k = m => m + (!phone() && showArch ? '_a' : '');
  const archived = () => !phone() && !!showArch;
  const list = m => cache[k(m)] || [];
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
    return phone() ? t.closest('#mob .mc[data-id]') : t.closest('#main .card[data-id]');
  }
  function info(c) {
    let m = '';
    if (phone()) { const b = c.querySelector('.mcb[data-a="card"]'); m = b ? b.dataset.m : ''; }
    else { const h = c.closest('.tdc[data-m], .pg[data-m]'); m = h ? h.dataset.m : ''; }
    if (!MODS_SEL.includes(m)) return null;
    const r = list(m).find(x => String(x.id) === String(c.dataset.id));
    return r && !tmp(r) ? {m, r, id: String(r.id)} : null;
  }
  function signature() {
    if (phone()) return ['mob', MOB.view, MOB.tm || '', MOB.lm || '', MOB.view === 'ppwk' ? MOB.cat : ''].join(':');
    const p = document.querySelector('#main .pg');
    return ['pc', p ? p.dataset.m : '', showArch ? 'a' : ''].join(':');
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
    document.querySelectorAll('.selc').forEach(x => x.classList.remove('selc'));
    document.querySelectorAll('[data-dragwas]').forEach(c => { c.setAttribute('draggable', 'true'); delete c.dataset.dragwas; });
    const bar = document.getElementById('selBar'); if (bar) bar.remove();
  }
  // appelée après chaque redessin : on repose les coches
  function sync() {
    if (!SEL.on) return;
    if (SEL.sig !== signature()) return quit();
    const all = cache[k(SEL.m)];
    if (all) SEL.ids.forEach(id => { if (!all.some(r => String(r.id) === id)) SEL.ids.delete(id); });
    if (!SEL.ids.size) return quit();
    document.querySelectorAll(phone() ? '#mob .mc[data-id]' : '#main .card[data-id]').forEach(c => {
      const i = info(c); if (!i || i.m !== SEL.m) return;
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
      bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.sel; if (a === 'x') quit(); else if (a === 'step') askStep(); else if (a === 'arch') doArch(); else if (a === 'del') doDel(); };
      document.body.appendChild(bar);
    }
    const m = SEL.m, L = chosen(), n = L.length, arch = archived();
    const nA = L.filter(r => (arch ? unarchCan : archCan)(m, r)).length, nD = L.filter(r => delCan(m, r)).length;
    const withStep = !arch && !(m === 'CCTV' && ME.rights.CCTV !== 'admin');
    const btn = (a, ico, lab, count, cls) => '<button type="button" data-sel="' + a + '" class="' + (cls || '') + (count ? '' : ' off') + '">' + ico + '<span>' + lab + (count && count < n ? ' (' + count + ')' : '') + '</span></button>';
    bar.innerHTML = '<button type="button" class="selx" data-sel="x" title="Annuler la sélection" aria-label="Annuler la sélection">' + IC.close + '</button><b class="seln">' + n + '<small> coché' + pl(n) + '</small></b>' +
      (withStep ? btn('step', IC.step, 'Étape', L.filter(r => stepCan(m, r)).length) : '') +
      btn('arch', arch ? IC.unarchive : IC.archive, arch ? 'Désarchiver' : 'Archiver', nA) +
      btn('del', IC.trash, 'Supprimer', nD, 'dng');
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
    const m = SEL.m, {L, st} = commonSteps();
    if (!L.length) return toast('Tu ne peux pas changer l’étape de ces dossiers');
    if (!st.length) return toast('Ces dossiers n’ont aucune étape en commun');
    const titre = L.length + ' dossier' + pl(L.length);
    const ligne = s => { const here = L.filter(r => r.etape === s.code).length; return {s, here, cur: here === L.length, lab: esc(s.libelle_bouton || s.libelle_etat), deja: here ? (here === L.length ? 'Déjà ici' : here + ' déjà ici') : ''}; };
    const rows = st.map(ligne);
    if (phone()) {
      mobSheetClose();
      const sh = document.createElement('div'); sh.id = 'mobSheet';
      sh.innerHTML = '<div class="msh-bg" data-a="shx"></div><div class="msh"><div class="msh-t"><b>' + titre + '</b><button data-a="shx" aria-label="Fermer">' + mi('x', 31) + '</button></div><div class="msl">' +
        rows.map(x => '<button class="msp' + (x.cur ? ' cur' : '') + (x.s.final === true ? ' fin' : '') + '" data-c="' + esc(x.s.code) + '"' + (x.cur ? ' disabled' : '') + '><span class="mdot">' + stepIc(x.s.code) + '</span><span class="mspl">' + x.lab + '</span><span class="msw">' + x.deja + '</span></button>').join('') + '</div></div>';
      sh.onclick = e => { if (e.target.closest('[data-a="shx"]')) return mobSheetClose(); const b = e.target.closest('[data-c]'); if (b) { mobSheetClose(); applyStep(m, b.dataset.c); } };
      document.body.appendChild(sh);
      return;
    }
    bandR = null;
    $('#band').innerHTML = '<div class="bt"><b>' + titre + '</b><span>Choisis l\'étape</span><button class="ico sm" id="bandX" aria-label="Fermer" title="Fermer">' + IC.close + '</button></div><div class="flow vt">' +
      rows.map(x => '<button class="stp ' + (x.cur ? 'cur' : '') + (x.s.final === true ? ' fin' : '') + '" data-e="' + esc(x.s.code) + '"><span class="dot">' + stepIc(x.s.code) + '</span><span class="nm">' + x.lab + '</span><span class="wh">' + x.deja + '</span></button>').join('') + '</div>';
    $('#bandX').onclick = closePop;
    $('#band').onclick = e => { const o = e.target.closest('.stp'); if (!o || o.classList.contains('cur')) return; const code = o.dataset.e; closePop(); applyStep(m, code); };
    $('#mBand').classList.add('on');
  }
  const redraw = () => { drawCards(); if (phone()) mobRender(); };
  async function applyStep(m, code) {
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
    if (!i || sig !== signature() || !writer(i.m)) return;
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
    if (e.target.closest('a, input, select, textarea, label') || (e.target.closest('button') && !e.target.closest('.mcb'))) return;
    const i = info(c); if (!i) return;
    lp = {i, sig: signature(), x: e.clientX, y: e.clientY, t: setTimeout(fire, e.pointerType === 'mouse' ? HOLD_SOURIS : HOLD)};
  }, true);
  document.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > MOVE) stop(); }, true);
  const up = () => { stop(); if (eat) { clearTimeout(eatT); eatT = setTimeout(() => { eat = false; }, 60); } };   // le « clic » du relâchement ne doit rien ouvrir
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  ['dragstart', 'wheel'].forEach(ev => document.addEventListener(ev, stop, {capture: true, passive: true}));
  document.addEventListener('contextmenu', e => { if ((lp || SEL.on || eat) && caseDe(e.target) && (phone() || e.pointerType === 'touch' || matchMedia('(hover:none)').matches)) e.preventDefault(); }, true);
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
  if (main) new MutationObserver(() => { if (SEL.on) setTimeout(sync, 0); }).observe(main, {childList: true});

  const css = document.createElement('style');
  css.textContent = `
html.selmode :is(#main .card,#mob .mc){position:relative!important;cursor:pointer;-webkit-user-select:none;user-select:none}
html.selmode :is(#main .card,#mob .mc).selc{outline:3px solid #2F6FDE!important;outline-offset:-1px}
html.selmode:not(#z#z#z) :is(#main .card,#mob .mc).selc{opacity:1!important;filter:none!important}   /* un dossier en attente (grisé) reste bien visible une fois coché */
html.selmode :is(#main .card,#mob .mc)>.selk{display:block!important;position:absolute!important;top:6px!important;right:6px!important;left:auto!important;bottom:auto!important;width:24px!important;height:24px!important;min-width:0!important;margin:0!important;padding:0!important;border-radius:50%!important;border:2px solid #8a93a3!important;background:#fff!important;box-shadow:0 1px 4px rgba(0,0,0,.25);z-index:6;pointer-events:none;box-sizing:border-box!important}
html.selmode :is(#main .card,#mob .mc).selc>.selk{border-color:#2F6FDE!important;background:#2F6FDE!important}
html.selmode :is(#main .card,#mob .mc).selc>.selk::after{content:'';position:absolute;left:6px;top:2px;width:5px;height:11px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(45deg)}
html.selmode #mob .mc :is(.mse,.hpsp){visibility:hidden}
html[data-mob="1"] #mob .mc{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
@media (hover:none){#main .card{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}}
#selBar{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:18;display:flex;align-items:center;gap:6px;max-width:calc(100vw - 20px);padding:8px 10px;border-radius:16px;background:#1f2430;color:#fff;box-shadow:0 12px 34px rgba(10,20,40,.35);font:600 15px/1.2 var(--body);white-space:nowrap;animation:selin .18s ease}
@keyframes selin{from{opacity:0;margin-bottom:-14px}to{opacity:1;margin-bottom:0}}
html:not(#z#z#z) #selBar button{display:flex;align-items:center;justify-content:center;gap:7px;min-height:40px;margin:0;padding:8px 14px;border:0!important;border-radius:11px!important;background:rgba(255,255,255,.12)!important;color:#fff!important;font:inherit;cursor:pointer;box-shadow:none!important}
html:not(#z#z#z) #selBar button:hover{background:rgba(255,255,255,.22)!important}
html:not(#z#z#z) #selBar button.dng{background:#c93a41!important}
html:not(#z#z#z) #selBar button.off{opacity:.4}
html:not(#z#z#z) #selBar button.selx{padding:8px 10px;background:transparent!important}
#selBar svg{width:19px;height:19px;flex:none}
#selBar .seln{padding:0 8px 0 2px;font-size:17px}
#selBar .seln small{font-weight:600;font-size:14px;opacity:.75}
html[data-mob="1"] #selBar{left:0;right:0;bottom:0;transform:none;max-width:none;z-index:17;border-radius:16px 16px 0 0;gap:6px;padding:9px 8px calc(9px + env(safe-area-inset-bottom));font-size:14px}
html[data-mob="1"]:not(#z#z#z) #selBar button{flex:1 1 0;min-width:0;flex-direction:column;gap:3px;min-height:56px;padding:6px 2px}
html[data-mob="1"]:not(#z#z#z) #selBar button.selx{flex:0 0 40px}
html[data-mob="1"] #selBar svg{width:23px;height:23px}
html[data-mob="1"] #selBar .seln{display:flex;flex-direction:column;align-items:center;padding:0 4px;font-size:20px}
html[data-mob="1"] #selBar .seln small{font-size:11px}
html[data-mob="1"].selmode #mob .mbody{padding-bottom:110px}
html[data-mob="1"].selmode #mob .mnav{visibility:hidden}
`;
  document.head.appendChild(css);
})();
