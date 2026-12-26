/* v4.435 — repérer la case ouverte, carte au survol de la version, fenêtre « mise à jour disponible ». */
(function () {
  'use strict';
  const ver = document.getElementById('verBtn');
  const mob = () => typeof MOB !== 'undefined' && MOB.on;
  const doux = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const q = s => document.querySelector(s);
  const ORANGE = '#E8740C';

  // ------------------------------------------------------------ 1. La case ouverte : projecteur, puis retour vers la case
  let choix = null, spot = null, verif = 0;
  const sel = id => '#main [data-id="' + CSS.escape(String(id)) + '"]';
  function caseDe(id) {
    for (const c of document.querySelectorAll(sel(id))) {
      if (c.parentElement && c.parentElement.closest(sel(id))) continue;   // on garde l'élément le plus large
      if (c.offsetWidth && c.offsetHeight) return c;
    }
    return null;
  }
  const retient = e => {
    const t = e.target; if (mob() || !t || !t.closest || t.closest('.modal, #mBand, #wxMenu, #wxVer')) return;
    const c = t.closest('#main [data-id]'); if (c) choix = {id: c.dataset.id, t: Date.now()};
  };
  document.addEventListener('click', retient, true);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') retient(e); }, true);

  const feuille = m => m.querySelector(':scope > .sheet, :scope > .drawer');
  const visible = r => r.bottom > 40 && r.top < innerHeight - 10 && r.right > 0 && r.left < innerWidth;

  function place() {
    if (!spot) return;
    const c = caseDe(spot.id), t = spot.trou;
    if (!c) { t.style.display = 'none'; return; }
    const r = c.getBoundingClientRect();
    if (!visible(r)) { t.style.display = 'none'; return; }
    const s = t.style;
    s.display = 'block'; s.left = r.left + 'px'; s.top = r.top + 'px'; s.width = r.width + 'px'; s.height = r.height + 'px';
    s.borderRadius = getComputedStyle(c).borderRadius;
    const f = feuille(spot.m); if (f) spot.rect = f.getBoundingClientRect();
  }
  // la fenêtre se pousse (à côté, en dessous ou au-dessus) pour laisser voir la case
  function ecarte() {
    if (!spot || spot.m.matches('.right, .mm, .top') || innerWidth < 800) return;
    const c = caseDe(spot.id), f = feuille(spot.m); if (!c || !f) return;
    const r = c.getBoundingClientRect(), w = f.offsetWidth, h = f.offsetHeight;
    const g = (innerWidth - w) / 2, haut = (innerHeight - h) / 2;
    if (r.right <= g || r.left >= g + w || r.bottom <= haut || r.top >= haut + h) return;   // déjà visible
    const pose = (k, v) => f.style.setProperty(k, v, 'important');
    spot.f = f;
    const aGauche = r.left + r.width / 2 < innerWidth / 2;
    const x = aGauche ? r.right + 16 : r.left - 16 - w;
    if (x >= 10 && x + w <= innerWidth - 10) { spot.m.style.justifyContent = 'flex-start'; pose('margin-left', x + 'px'); return; }
    const dessous = innerHeight - r.bottom - 24, dessus = r.top - 24, besoin = Math.max(340, Math.min(h, 520));
    const bas = dessous >= besoin || (dessus < besoin && dessous >= 320 && dessous >= dessus);
    if (bas || dessus >= 320) {
      const place2 = bas ? dessous : dessus;
      spot.m.style.alignItems = 'flex-start';
      pose('margin-top', (bas ? r.bottom + 14 : Math.max(10, r.top - 14 - Math.min(h, place2))) + 'px');
      pose('max-height', (bas ? place2 : r.top - 14 - Math.max(10, r.top - 14 - Math.min(h, place2))) + 'px');
      pose('overflow-y', 'auto');
      return;
    }
    const proche = aGauche ? Math.min(r.right + 16, innerWidth - 10 - w) : Math.max(r.left - 16 - w, 10);   // au mieux : on découvre un bord
    spot.m.style.justifyContent = 'flex-start'; pose('margin-left', Math.max(10, proche) + 'px');
  }
  function range(s) {
    s.m.style.justifyContent = ''; s.m.style.alignItems = '';
    if (s.f) ['margin-left', 'margin-top', 'max-height', 'overflow-y'].forEach(k => s.f.style.removeProperty(k));
  }
  function allume(m) {
    if (!choix || Date.now() - choix.t > 2500 || mob() || !caseDe(choix.id)) return;
    const trou = document.createElement('div'); trou.className = 'wx-trou'; trou.setAttribute('aria-hidden', 'true');
    m.insertBefore(trou, m.firstChild); m.classList.add('wx-spot');
    spot = {id: choix.id, m, trou, rect: null, f: null};
    choix = null;
    ecarte(); place();
    spot.tic = setInterval(place, 120);
  }
  function eteint(s) {
    clearInterval(s.tic);
    setTimeout(() => {
      if (s.m.classList.contains('on') && spot && spot.m === s.m) return;
      s.trou.remove(); s.m.classList.remove('wx-spot'); range(s);
    }, 260);
  }
  function anneau(c) {
    const r = c.getBoundingClientRect(), a = document.createElement('div');
    a.className = 'wx-anneau'; a.setAttribute('aria-hidden', 'true');
    Object.assign(a.style, {left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(c).borderRadius});
    document.body.appendChild(a);
    const fort = '0 0 0 4px ' + ORANGE + ', 0 0 26px 10px rgba(232,116,12,.65)', faible = '0 0 0 2px ' + ORANGE + ', 0 0 8px 2px rgba(232,116,12,.3)';
    a.animate([{boxShadow: fort, opacity: 1}, {boxShadow: faible, opacity: 1, offset: .3}, {boxShadow: fort, opacity: 1, offset: .6}, {boxShadow: fort, opacity: 0}], {duration: 1000, easing: 'ease-in-out'}).onfinish = () => a.remove();
  }
  function retour(s) {
    let c = caseDe(s.id); if (!c) return;
    if (!visible(c.getBoundingClientRect())) c.scrollIntoView({block: 'nearest'});
    const a = s.rect, b = c.getBoundingClientRect();
    if (!a || doux()) return anneau(c);
    const g = document.createElement('div'); g.className = 'wx-vol'; g.setAttribute('aria-hidden', 'true'); document.body.appendChild(g);
    const de = {left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', opacity: .95};
    const vers = {left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', opacity: .6};
    Object.assign(g.style, vers);
    g.animate([de, vers], {duration: 620, easing: 'cubic-bezier(.45,0,.2,1)'}).onfinish = () => { g.remove(); const n = caseDe(s.id); if (n) anneau(n); };
  }
  function suit() {
    verif = 0;
    if (!spot) return;
    if (spot.m.classList.contains('on')) return;
    const s = spot, autre = q('.modal.on'); spot = null;
    eteint(s);
    if (autre) { choix = {id: s.id, t: Date.now()}; allume(autre); return; }   // une autre fenêtre prend la suite
    retour(s);
  }
  new MutationObserver(list => {
    for (const x of list) {
      const m = x.target; if (!m.classList || !m.classList.contains('modal')) continue;
      if (m.classList.contains('on') && !spot) allume(m);
      else if (spot && !verif) verif = setTimeout(suit, 60);
    }
  }).observe(document.body, {subtree: true, attributes: true, attributeFilter: ['class']});

  // ------------------------------------------------------------ 2. Carte au survol du numéro de version
  let carte = null;
  const cache2 = () => { if (carte) { carte.remove(); carte = null; } };
  const num = v => (String(v).match(/[0-9]+/g) || []).map(Number);
  const plusRecente = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  const majDispo = () => {   // seulement un numéro plus grand : une copie ancienne servie par le réseau n'est pas une mise à jour
    const b = q('#bUpd'), v = b && !b.classList.contains('hide') ? (b.title.match(/v[0-9.]+/) || [''])[0] : '';
    return v && plusRecente(v, ver ? ver.textContent : '') ? v : '';
  };
  function montre() {
    cache2();
    const neuve = majDispo(), dernier = typeof MAJ !== 'undefined' && MAJ[0] ? MAJ[0][2] : '';
    carte = document.createElement('div'); carte.id = 'wxVer'; carte.setAttribute('role', 'tooltip');
    carte.innerHTML = '<div class="wxv-h"><span class="wlg" style="--lw:38px" aria-hidden="true"></span><div><b>Watson ' + esc(ver.textContent.trim()) + '</b><small>Mise à jour du ' + esc(typeof APP_DATE !== 'undefined' ? APP_DATE : '') + '</small></div></div>' +
      '<div class="wxv-e' + (neuve ? ' neuf' : '') + '"><i></i>' + (neuve ? 'Version ' + esc(neuve) + ' disponible' : 'Tu as la dernière version') + '</div>' +
      (dernier ? '<p>' + esc(dernier) + '</p>' : '') + '<small class="wxv-f">Clique pour voir l’historique</small>';
    document.body.appendChild(carte);
    const r = ver.getBoundingClientRect();
    carte.style.left = Math.max(10, r.left - 8) + 'px'; carte.style.bottom = (innerHeight - r.top + 12) + 'px';
  }
  if (ver) {
    ver.removeAttribute('title'); ver.removeAttribute('data-tip'); ver.setAttribute('aria-label', 'Version ' + ver.textContent.trim() + ', à propos de Watson');
    ver.addEventListener('mouseenter', () => { if (matchMedia('(hover:hover)').matches) montre(); });
    ver.addEventListener('mouseleave', cache2); ver.addEventListener('blur', cache2); ver.addEventListener('click', cache2);
    ver.addEventListener('focus', () => { if (ver.matches(':focus-visible')) montre(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') cache2(); }, true);
  }

  // ------------------------------------------------------------ 3. Mise à jour disponible : fenêtre qui bloque, seulement quand rien n'est en cours
  let geste = 0, boite = null;
  ['keydown', 'pointerdown', 'input', 'wheel', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { geste = Date.now(); }, {capture: true, passive: true}));
  function libre() {
    if (document.hidden || typeof ME === 'undefined' || !ME) return false;
    if (typeof pending !== 'undefined' && pending > 0) return false;
    if (Date.now() - geste < 4000) return false;                              // on ne coupe pas quelqu'un en plein geste
    if (q('.modal.on, .prdg, #mBand.on, .mew.open, #seg .gw.open, .hlpov, .drg, #wxMenu')) return false;
    if (typeof det !== 'undefined' && det) return false;
    if (typeof ENT !== 'undefined' && ENT.edit) return false;
    const a = document.activeElement;
    if (a && (a.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value))) return false;
    for (const f of document.querySelectorAll('#main input, #main textarea, #mob input, #mob textarea')) {
      if (!f.offsetParent || /^(checkbox|radio|button|submit|file|range|hidden)$/.test(f.type)) continue;
      if (f.value !== f.defaultValue) return false;                           // quelque chose est tapé et pas encore envoyé
    }
    return true;
  }
  function essaiRecent(v) {
    try { const e = JSON.parse(sessionStorage.getItem('wxMajTry') || 'null'); return !!e && e.v === v && Date.now() - e.t < 180000; } catch (err) { return false; }
  }
  function ouvreMaj(v) {
    boite = document.createElement('div'); boite.id = 'wxMaj'; boite.setAttribute('role', 'alertdialog'); boite.setAttribute('aria-modal', 'true'); boite.setAttribute('aria-labelledby', 'wxMajT');
    boite.innerHTML = '<div class="wxm"><div class="wxm-i" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg></div>' +
      '<h3 id="wxMajT">Mise à jour de Watson</h3><p class="wxm-v">La version <b>' + esc(v) + '</b> est prête.</p><p class="wxm-n"></p><button type="button">Mettre à jour maintenant</button></div>';
    document.body.appendChild(boite);
    for (const el of document.body.children) if (el !== boite) el.setAttribute('inert', '');
    const bt = boite.querySelector('button'); bt.focus();
    bt.onclick = () => {
      const b = q('#bUpd'); if (!b || !b.onclick) return location.reload();
      if (typeof pending !== 'undefined' && pending > 0) return void b.onclick();
      try { sessionStorage.setItem('wxMajTry', JSON.stringify({v, t: Date.now()})); } catch (e) {}
      bt.disabled = true; bt.textContent = 'Mise à jour…'; b.onclick();
    };
    fetch('index.html', {cache: 'no-cache'}).then(r => r.text()).then(t => {
      const m = t.match(/const MAJ = \[\s*\['[0-9.]+', '[^']*', '((?:[^'\\]|\\.)*)'/);
      if (m && boite) boite.querySelector('.wxm-n').textContent = m[1].replace(/\\(.)/g, '$1');
    }).catch(() => {});
  }
  window.addEventListener('keydown', e => {
    if (!boite || e.ctrlKey || e.metaKey || e.key === 'F5' || e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  setInterval(() => {
    if (boite) return;
    const v = majDispo(); if (v && !essaiRecent(v) && libre()) ouvreMaj(v);
  }, 1500);
})();
