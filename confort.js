/* v4.445 — à la fermeture, la fenêtre rentre dans sa case, carte au survol de la version, fenêtre « mise à jour disponible ». */
(function () {
  'use strict';
  const ver = document.getElementById('verBtn');
  const mob = () => typeof MOB !== 'undefined' && MOB.on;
  const doux = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const q = s => document.querySelector(s);
  const ORANGE = '#E8740C';

  // ------------------------------------------------------------ 1. À la fermeture, la fenêtre rentre dans la case d'où elle vient
  // v4.445 : un seul mouvement (la fenêtre elle-même rétrécit vers la case en s'effaçant), puis un fin liseré
  // v4.441 : plus de projecteur pendant que la fenêtre est ouverte ; elle garde sa place habituelle, sur un fond plus foncé (charte.css)
  let choix = null, ouv = null, vol = null;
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
  // réglage « Taille » : les mesures sont en pixels de l'écran, les styles en pixels agrandis ; ce rapport passe de l'un à l'autre
  function echelle() {
    const p = document.createElement('div'); p.style.cssText = 'position:fixed;left:0;top:0;width:100px;height:0;visibility:hidden';
    document.body.appendChild(p); const k = p.getBoundingClientRect().width / 100; p.remove();
    return k > 0 ? k : 1;
  }
  window.wxEchelle = echelle;
  const cadre = r => { const k = echelle(); return {left: r.left / k + 'px', top: r.top / k + 'px', width: r.width / k + 'px', height: r.height / k + 'px'}; };

  const mesure = () => { const f = ouv && feuille(ouv.m); if (!f) return; const r = f.getBoundingClientRect(); if (r.width && r.height) ouv.rect = r; };
  function suitFenetre(m) {
    if (!choix || Date.now() - choix.t > 2500 || mob() || !caseDe(choix.id)) return;
    ouv = {id: choix.id, m, rect: null}; choix = null;
    mesure(); ouv.tic = setInterval(mesure, 200);
  }
  function lisere(c) {
    const a = document.createElement('div');
    a.className = 'wx-anneau'; a.setAttribute('aria-hidden', 'true');
    Object.assign(a.style, cadre(c.getBoundingClientRect()), {borderRadius: getComputedStyle(c).borderRadius, boxShadow: '0 0 0 2px ' + ORANGE, opacity: 0});
    document.body.appendChild(a);
    a.animate([{opacity: 0}, {opacity: .7, offset: .25}, {opacity: 0}], {duration: 700, easing: 'ease-out'}).onfinish = () => a.remove();
  }
  function arrete() {   // fin (ou abandon) du mouvement : la fenêtre retrouve ses réglages
    if (!vol) return; const v = vol; vol = null;
    clearTimeout(v.tl); v.anims.forEach(x => x.cancel()); v.styles.forEach(([el, t]) => el.style.transition = t);
  }
  function retour(s) {
    const c = caseDe(s.id); if (!c) return;
    if (!visible(c.getBoundingClientRect())) c.scrollIntoView({block: 'nearest'});
    const f = feuille(s.m), r = s.rect;
    if (!f || !r || doux()) return lisere(c);
    arrete();
    const cr = c.getBoundingClientRect(), k = echelle();
    const dx = (cr.left + cr.width / 2 - r.left - r.width / 2) / k, dy = (cr.top + cr.height / 2 - r.top - r.height / 2) / k;
    const z = Math.max(.3, Math.min(.6, cr.width / r.width));
    const styles = [s.m, f].map(el => [el, el.style.transition]);
    styles.forEach(([el]) => el.style.transition = 'none');   // sinon le fondu d'origine passe devant le mouvement
    const d = {duration: 260, fill: 'forwards'};
    const anims = [
      f.animate([{transform: 'none'}, {transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + z + ')'}], {...d, easing: 'cubic-bezier(.4,0,.2,1)'}),
      s.m.animate([{opacity: 1}, {opacity: 0}], {...d, easing: 'cubic-bezier(.4,0,.6,1)'})];
    vol = {id: s.id, t0: Date.now(), anims, styles};
    vol.tl = setTimeout(() => { const n = caseDe(s.id); if (n) lisere(n); }, 180);
    anims[1].onfinish = arrete;
  }
  function suit() {
    if (!ouv || ouv.m.classList.contains('on')) return;
    const s = ouv, autre = q('.modal.on'); ouv = null; clearInterval(s.tic);
    if (autre) { choix = {id: s.id, t: Date.now()}; suitFenetre(autre); return; }   // une autre fenêtre prend la suite
    retour(s);
  }
  new MutationObserver(list => {
    for (const x of list) {
      const m = x.target; if (!m.classList || !m.classList.contains('modal')) continue;
      if (vol && m.classList.contains('on')) {   // une fenêtre s'ouvre pendant le mouvement : on l'arrête
        if (Date.now() - vol.t0 < 150) choix = {id: vol.id, t: Date.now()};
        arrete();
      }
      if (m.classList.contains('on') && !ouv) suitFenetre(m);
      else if (ouv) suit();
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
    const k = echelle();
    carte.style.left = Math.max(10, r.left - 8) / k + 'px'; carte.style.bottom = (innerHeight - r.top + 12) / k + 'px';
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
    if (boite || document.getElementById('wxNew')) return;
    const v = majDispo(); if (v && !essaiRecent(v) && libre()) ouvreMaj(v);
  }, 1500);

  // ------------------------------------------------------------ 4. Annonces de nouveautés : une fois par appareil, avec un aperçu (une seule par ouverture de Watson)
  let annonce = null, raté = false, déjàUne = false;
  const lu = c => { try { return !!localStorage.getItem(c); } catch (e) { return true; } };
  const nacreChoisi = () => { try { return localStorage.getItem('wstyle') === 'nacre'; } catch (e) { return false; } };
  const partenaire = () => !!(typeof ME !== 'undefined' && ME && ME.rights && ME.rights.PARTENAIRE);
  const ANNONCES = [
    { // v4.450 : les deux nouveaux outils
      cle: 'wnew-outils', fin: Date.parse('2027-03-01'), large: true,
      pour: () => !partenaire() && !!window.cldInit && !!window.dcpInit,
      images: () => ['cloud', 'decoupe'].map(n => 'outils-apercu-' + n + (mob() ? '-tel' : '') + '.webp?v=1'),
      html: () => {
        const fig = (titre, texte) => '<figure><figcaption><b>' + titre + '</b><span>' + texte + '</span></figcaption></figure>';
        return '<h3 id="wxNewT">Deux nouveaux outils</h3><div class="wxm-2">' +
          fig('Cloud Watson', 'Dépose un fichier, reprends-le sur un autre appareil ou un autre compte. Effacé après une semaine.') +
          fig('Découper un PDF', 'Garde seulement les pages voulues, par exemple 11 à 14.') + '</div>' +
          '<p class="wxm-n">Ils sont dans ' + (mob() ? 'Plus.' : 'Outils.') + '</p>';
      },
      alts: ['Aperçu de Cloud Watson', 'Aperçu de Découper un PDF'],
      non: () => 'Fermer', oui: () => 'Voir les outils',
      action: () => { if (mob()) mobGo('more'); else { PGT.OUTILS = 'cld'; openMod('OUTILS'); } }
    },
    { // v4.448 : le style Nacre
      cle: 'wnew-nacre', fin: Date.parse('2027-02-01'),
      pour: () => true,
      images: () => [(mob() ? 'nacre-apercu-tel.webp' : 'nacre-apercu.webp') + '?v=1'],
      html: () => '<h3 id="wxNewT">Nouveau style disponible : Nacre</h3>' +
        '<p>Un style clair, avec des boutons et des cartes en relief. ' + (nacreChoisi() ? 'Tu l’utilises déjà.' : 'Essaie-le : tu peux revenir en arrière quand tu veux.') + '</p>' +
        '<p class="wxm-n">Pour changer de style : ' + (mob() ? 'Plus ▸ Réglages' : 'ta pastille en haut à droite ▸ Paramètres ▸ Affichage') + '.</p>',
      alts: ['Aperçu du style Nacre : fond clair, cartes en relief et touches orange'],
      non: () => nacreChoisi() ? '' : 'Plus tard', oui: () => nacreChoisi() ? 'Fermer' : 'Essayer Nacre',
      action: () => { if (!nacreChoisi()) setLocal('wstyle', 'nacre'); }
    }
  ];
  function ouvreNouveau(A, imgs) {
    const non = A.non(), action = A.action;
    annonce = document.createElement('div'); annonce.id = 'wxNew'; annonce.setAttribute('role', 'dialog'); annonce.setAttribute('aria-modal', 'true'); annonce.setAttribute('aria-labelledby', 'wxNewT');
    if (A.large) annonce.className = 'wxm-large';
    annonce.innerHTML = '<div class="wxm">' + A.html() + '<div class="wxm-b">' + (non ? '<button type="button" class="wxm-non">' + non + '</button>' : '') + '<button type="button" class="wxm-oui">' + A.oui() + '</button></div></div>';
    imgs.forEach((img, i) => { img.alt = A.alts[i] || ''; });
    const figs = annonce.querySelectorAll('figure');
    if (figs.length) imgs.forEach((img, i) => { if (figs[i]) figs[i].prepend(img); });
    else annonce.querySelector('h3').after(imgs[0]);
    const avant = document.activeElement;
    const inertes = [...document.body.children].filter(el => !el.hasAttribute('inert'));
    document.body.appendChild(annonce);
    for (const el of inertes) el.setAttribute('inert', '');
    const touche = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); ferme(); } else if (!e.ctrlKey && !e.metaKey && !['F5', 'Tab', 'Enter', ' '].includes(e.key)) e.stopImmediatePropagation(); };
    function ferme() {
      window.removeEventListener('keydown', touche, true);
      for (const el of inertes) el.removeAttribute('inert');
      annonce.remove(); annonce = null;
      try { avant && avant.focus && avant.focus(); } catch (e) {}
    }
    window.addEventListener('keydown', touche, true);
    try { localStorage.setItem(A.cle, '1'); } catch (e) {}
    déjàUne = true;
    const bNon = annonce.querySelector('.wxm-non'), bOui = annonce.querySelector('.wxm-oui');
    if (bNon) bNon.onclick = ferme;
    bOui.onclick = () => { ferme(); action(); };
    bOui.focus({preventScroll: true});
  }
  const àMontrer = () => ANNONCES.find(A => !lu(A.cle) && Date.now() < A.fin);
  const nouveauPossible = () => !annonce && !boite && !raté && !déjàUne && !majDispo() && libre();
  const veille = setInterval(() => {
    if (déjàUne || !àMontrer()) return void clearInterval(veille);
    if (!nouveauPossible()) return;
    const A = ANNONCES.find(a => !lu(a.cle) && Date.now() < a.fin && a.pour());
    if (!A) return;
    raté = true;                                             // une seule tentative de chargement à la fois
    Promise.all(A.images().map(src => new Promise((ok, ko) => { const img = new Image(); img.onload = () => ok(img); img.onerror = ko; img.src = src; })))
      .then(imgs => { raté = false; if (nouveauPossible()) ouvreNouveau(A, imgs); }, () => {});   // image absente : pas d'annonce cette fois
  }, 1500);
})();
