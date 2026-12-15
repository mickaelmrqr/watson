/* Watson : écrans « squelette » (v4.326).
   Une forme grise qui brille, à la place du texte ou de l'image qui arrive, partout où l'on attend des données.
   Tout le style est ici ; index.html ne fait qu'appeler SK.* (page, cartes, photos, commentaires, lignes, bulles…).
   Pour tout remettre comme avant : retirer la ligne <script src="skeleton.js"> d'index.html (les anciens indicateurs reviennent d'eux-mêmes). */
(function () {
  'use strict';
  var css = [
    ':root{--skb:rgba(163,174,194,.17);--skh:rgba(255,255,255,.11)}',
    'html[data-theme=light]{--skb:rgba(90,102,124,.14);--skh:rgba(255,255,255,.78)}',
    '@keyframes skw{to{transform:translateX(100%)}}',
    '@keyframes skin{to{opacity:1}}@keyframes skhide{to{visibility:hidden}}',
    /* brique de base : une forme grise avec un reflet qui passe */
    '.skz,.m.ld .srl i,.skel{position:relative;overflow:hidden;background:var(--skb)}',
    '.skz::after,.m.ld .srl i::after,.skel::after,.htn .d3s::after,small[id^=cnt_] .d3s::after{content:"";position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,var(--skh),transparent);animation:skw 1.5s ease-in-out infinite}',
    '.skz{display:block;border-radius:7px;flex:none}',
    '.skl{height:13px}.sks{height:9px;border-radius:5px}',
    '.skpill{width:62px;height:18px;border-radius:999px}.skdot{width:18px;height:18px;border-radius:50%}',
    '.skimg{width:76px;height:76px;border-radius:14px}',
    '.w15{width:15%}.w25{width:25%}.w35{width:35%}.w45{width:45%}.w55{width:55%}.w70{width:70%}.w85{width:85%}.w95{width:95%}',
    /* case de dossier : image à gauche, pastille, 2 barres longues, 2 fines, rond + barre */
    '.skc{display:flex;gap:14px;align-items:stretch;padding:13px 16px;border:1px solid var(--line);border-radius:14px;min-height:112px;position:relative;overflow:hidden;background-color:var(--panel);background-image:radial-gradient(circle,rgba(128,138,160,.24) 1px,transparent 1.3px);background-size:14px 14px}',
    '.skc .skb{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;justify-content:center}',
    '.skf{display:flex;align-items:center;gap:8px;margin-top:2px}',
    '.skc.skm{min-height:0;padding:10px 12px}.skc.skm .skb{gap:7px}',
    'html[data-dense="1"] .skc{padding:9px 12px;gap:10px;min-height:88px}html[data-dense="1"] .skimg{width:58px;height:58px}',
    'html[data-ultra="1"] .skc{padding:6px 9px;min-height:70px}html[data-ultra="1"] .skimg{width:46px;height:46px}',
    '.skgrid{display:grid;gap:14px;grid-template-columns:1fr}@media(min-width:800px){.skgrid{grid-template-columns:repeat(auto-fill,minmax(400px,1fr))}}html[data-dense="1"] .skgrid{gap:9px}',
    /* colonnes (Suivi Spark, pages Todo) */
    '.skbd{display:grid;gap:14px;grid-template-columns:repeat(var(--skn,3),minmax(0,1fr));align-items:start}@media(max-width:800px){.skbd{grid-template-columns:1fr}.skbd .skcol:nth-child(n+2){display:none}}',
    '.skcol{border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:9px;background:var(--panel)}',
    '.skcol .skh{display:flex;align-items:center;gap:8px;margin-bottom:2px}.skcol .skc{background-color:var(--bg)}',
    /* photos, commentaires, lignes, fiche, bulles, recherche */
    '.skphs{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px;padding:4px 0}.skph{aspect-ratio:4/3;border-radius:10px;width:100%}',
    '.skcm{display:flex;gap:10px;padding:8px 0;align-items:flex-start}.skcm .skb{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}.skcm .skdot{width:28px;height:28px}',
    '.skrw{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid var(--line)}.skrw .skb{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}.skrw .sksq{width:30px;height:30px;border-radius:9px}',
    '.skin{display:grid;grid-template-columns:minmax(70px,110px) 1fr;gap:10px;padding:7px 0;align-items:center}',
    '.skmb{display:flex;flex-direction:column;gap:9px;padding:6px 2px}.skmb .skz{height:38px;border-radius:14px;width:58%}.skmb .skz:nth-child(even){margin-left:auto;width:46%}.skmb .skz:nth-child(3n){height:56px}',
    '.sksg{display:flex;align-items:center;gap:10px;padding:8px 12px}.sksg .skb{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}.sksg .sksq{width:34px;height:34px;border-radius:10px}',
    '.skstk{display:flex;flex-direction:column;gap:9px}.pgrid>.skphs{grid-column:1/-1}',
    '.skhd{display:flex;gap:12px;align-items:center;margin-bottom:12px}',
    '.skpg{display:flex;flex-direction:column;gap:12px}',
    /* « Chargement… » existant : les trois points deviennent trois barres */
    '.m.ld{text-align:left!important;padding:6px 0!important}',
    '.m.ld .srl{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:9px!important;width:100%!important;height:auto!important;max-width:520px;background:none!important;animation:none!important;padding:2px 0}',
    '.m.ld .srl i{display:block!important;width:90%;height:13px;border-radius:7px;animation:none!important}.m.ld .srl i:nth-child(2){width:68%}.m.ld .srl i:nth-child(3){width:42%;height:9px}',
    /* compteurs de l'accueil et du menu : une pastille au lieu de trois points */
    '.htn .d3s,small[id^=cnt_] .d3s{position:relative;overflow:hidden;display:inline-block;vertical-align:middle;border-radius:6px;background:var(--skb)}',
    '.htn .d3s{width:34px;height:20px}small[id^=cnt_] .d3s{width:20px;height:10px;border-radius:4px}',
    '.htn .d3s i,small[id^=cnt_] .d3s i{display:none}',
    /* case modifiée en attente du serveur : elle se recouvre d\'un squelette (au bout de 0,5 s, pour ne pas clignoter) */
    '.card>.skov,.skov{position:absolute;inset:0;z-index:7;display:flex;gap:14px;align-items:stretch;padding:13px 16px;border-radius:inherit;background-color:var(--panel);background-image:radial-gradient(circle,rgba(128,138,160,.24) 1px,transparent 1.3px);background-size:14px 14px;opacity:0;animation:skin .25s .5s forwards;pointer-events:none;overflow:hidden}',
    '.skov .skb{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;justify-content:center}',
    '.card.skp{pointer-events:none}.card.skp>*:not(.skov){animation:skhide 0s .5s forwards}',
    '.skov.skd{inset:auto 0 0 0;border-radius:0 0 inherit inherit;flex-direction:column;gap:12px;padding:16px 20px;background-image:none;background-color:var(--panel)}',
    '#sDet.skp .xb,#sDet.skp>*:not(.sh):not(.skov){animation:skhide 0s .5s forwards}',
    '@media (prefers-reduced-motion:reduce){.skz::after,.m.ld .srl i::after,.skel::after,.htn .d3s::after,small[id^=cnt_] .d3s::after{animation:none;display:none}.skov{animation:none;opacity:1}}'
  ].join('\n');
  var st = document.createElement('style'); st.id = 'skCss'; st.textContent = css; (document.head || document.documentElement).appendChild(st);

  var s = function (c) { return '<span class="skz ' + c + '" aria-hidden="true"></span>'; };
  var wrap = function (cls, inner, lab) { return '<div class="' + cls + '" role="status" aria-busy="true" aria-label="' + (lab || 'Chargement') + '">' + inner + '</div>'; };
  var rep = function (n, f) { var o = ''; for (var i = 0; i < n; i++) o += f(i); return o; };
  var W = ['w85', 'w95', 'w70', 'w85', 'w55'], W2 = ['w55', 'w35', 'w45', 'w25', 'w35'];

  // Une case de dossier : image à gauche ; pastille, deux barres, deux fines, rond + barre à droite
  var card = function (o) {
    o = o || {}; var i = o.i || 0;
    return '<div class="skc' + (o.small ? ' skm' : '') + '" aria-hidden="true">' + (o.small || o.img === false ? '' : s('skimg')) +
      '<div class="skb">' + s('skpill') + s('skl ' + W[i % 5]) + s('skl ' + W[(i + 2) % 5]) + s('sks ' + W2[i % 5]) + (o.small ? '' : s('sks ' + W2[(i + 1) % 5]) + '<div class="skf">' + s('skdot') + s('sks w25') + '</div>') + '</div></div>';
  };
  var SK = window.SK = {
    on: true,
    s: s, card: card,
    // grille de cases (pages de listes)
    cards: function (n, o) { return wrap('skgrid', rep(n || 6, function (i) { return card(Object.assign({i: i}, o || {})); })); },
    // une page entière : le vrai titre, le squelette dessous
    page: function (title, mod, n) { return '<div class="pg absb" data-m="' + (mod || '') + '"><div class="abh"><h3>' + (title || '') + '</h3><div class="abr"></div></div>' + SK.cards(n || 6) + '</div>'; },
    // colonnes de cases compactes (Suivi Spark, pages Todo)
    board: function (cols, per) { return wrap('skbd', rep(cols || 3, function (c) { return '<div class="skcol"><div class="skh">' + s('skl w35') + s('skdot') + '</div>' + rep(per || 3, function (i) { return card({small: true, i: i + c}); }) + '</div>'; }), 'Chargement').replace('class="skbd"', 'class="skbd" style="--skn:' + (cols || 3) + '"'); },
    // pile de cases dans une colonne
    stack: function (n) { return wrap('skstk', rep(n || 3, function (i) { return card({i: i}); }), 'Chargement'); },
    photos: function (n) { return wrap('skphs', rep(n || 4, function () { return s('skph'); }), 'Chargement des photos'); },
    comments: function (n) { return wrap('skcl', rep(n || 2, function (i) { return '<div class="skcm" aria-hidden="true">' + s('skdot') + '<div class="skb">' + s('sks w25') + s('skl ' + W[i % 5]) + (i % 2 ? '' : s('skl w55')) + '</div></div>'; }), 'Chargement des commentaires'); },
    rows: function (n, lab) { return wrap('skrws', rep(n || 4, function (i) { return '<div class="skrw" aria-hidden="true">' + s('sksq') + '<div class="skb">' + s('skl ' + W[i % 5]) + s('sks ' + W2[i % 5]) + '</div></div>'; }), lab); },
    info: function (n) { return wrap('skinf', rep(n || 5, function (i) { return '<div class="skin" aria-hidden="true">' + s('sks w85') + s('skl ' + W[i % 5]) + '</div>'; }), 'Chargement'); },
    msgs: function (n) { return wrap('skmb', rep(n || 5, function () { return s(''); }), 'Chargement des messages'); },
    sug: function (n) { return wrap('sksg0', rep(n || 3, function (i) { return '<div class="sksg" aria-hidden="true">' + s('sksq') + '<div class="skb">' + s('skl ' + W[i % 5]) + s('sks ' + W2[i % 5]) + '</div></div>'; }), 'Recherche en cours'); },
    // en-tête de fiche (titre + pastille) puis informations : contenu d'une fenêtre qui se charge
    detail: function () { return wrap('skpg', '<div class="skhd" aria-hidden="true">' + s('skimg') + '<div class="skb" style="flex:1;display:flex;flex-direction:column;gap:8px">' + s('skpill') + s('skl w70') + s('sks w45') + '</div></div>' + SK.info(5), 'Chargement'); },
    // voile d'une case modifiée, en attente du serveur
    ov: function (kind) { return kind === 'det' ? '<div class="skov skd" aria-hidden="true">' + SK.info(6) + '</div>' : '<div class="skov" aria-hidden="true">' + s('skimg') + '<div class="skb">' + s('skpill') + s('skl w85') + s('skl w70') + s('sks w45') + '<div class="skf">' + s('skdot') + s('sks w25') + '</div></div></div>'; },
    // case ou fenêtre : pose ou retire le voile
    mark: function (el, on, kind) {
      if (!el || !SK.on) return;
      var had = el.querySelector(':scope>.skov');
      if (on && !had) { el.classList.add('skp'); el.insertAdjacentHTML('beforeend', SK.ov(kind)); if (kind === 'det') { var sh = el.querySelector(':scope>.sh'), v = el.querySelector(':scope>.skov'); if (v) v.style.top = (sh ? Math.round(sh.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop) : 56) + 'px'; } }
      else if (!on && had) { el.classList.remove('skp'); had.remove(); }
      else if (!on) el.classList.remove('skp');
    }
  };
})();
