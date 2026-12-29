/* v4.449 — Outils › Découper un PDF : garder certaines pages (numéros tapés ou miniatures cliquées).
   Tout se passe dans le navigateur : le PDF n'est envoyé nulle part. PC (#main) et téléphone (#mob). */
(function () {
  'use strict';
  // Dessin des miniatures : pdf.js, vérifié par son empreinte avant d'être exécuté (chargé à la première ouverture d'un PDF)
  const PJ = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/';
  const PJ_SRI = {'pdf.min.mjs': 'sha384-z/XbAtvhBXJoK+yvYimnFuTCF6/2wTCDSIFD09/HtIfwFtvDKOMdAe5Z3wOChkmW',
    'pdf.worker.min.mjs': 'sha384-vbNBYP03jHFPlgtK4qSXtazEmGfmpTWlSsfq9OiU20MroW/Q9TbaEXiM7PpeWg+6'};
  let pj = null;
  function pdfjs() {
    if (pj) return pj;
    const f = n => fetch(PJ + n, {integrity: PJ_SRI[n], mode: 'cors'}).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then(b => URL.createObjectURL(new Blob([b], {type: 'text/javascript'})));
    pj = Promise.all([f('pdf.min.mjs'), f('pdf.worker.min.mjs')]).then(([m, w]) => import(m).then(lib => { lib.GlobalWorkerOptions.workerSrc = w; return lib; }));
    pj.catch(() => { pj = null; });
    return pj;
  }

  const S = {tok: 0};
  function vide() {
    if (S.pdf) { try { S.pdf.destroy(); } catch (e) {} }
    Object.assign(S, {tok: S.tok + 1, nom: '', taille: 0, buf: null, n: 0, txt: '', sel: new Set(), perr: '', err: '', busy: '', msg: '',
      thumbs: [], pdf: null, sansVues: false, nomSortie: '', dernier: 0, fait: null});
    file.length = 0;
  }
  const file = [];                       // miniatures à dessiner
  let H = null, io = null, pompeEnCours = false;
  vide();

  const mob = () => !!(H && H.closest('#mob'));
  const h = s => esc(String(s));
  const mo = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const pl = n => n + ' page' + (n > 1 ? 's' : '');

  // « 11-14 », « 11 à 14 », « 1-3, 7 », « 5 à la fin »…
  function lire(txt, n) {
    const set = new Set();
    let s = String(txt || '').toLowerCase().replace(/\b(pages?|de|du|la|les)\b|p\./g, ' ').replace(/\bfin\b/g, String(n))
      .replace(/\bet\b|[;+]/g, ',').replace(/\s*(?:->|–|—|-|à|\bau\b|\ba\b)\s*/g, '-');
    for (const t of s.split(/[\s,]+/).filter(Boolean)) {
      const m = /^(\d*)-(\d*)$/.exec(t);
      let a, b;
      if (/^\d+$/.test(t)) a = b = +t;
      else if (m && (m[1] || m[2])) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : n; }
      else return {set: new Set(), err: '« ' + t + ' » n’est pas un numéro de page.'};
      if (a > b) [a, b] = [b, a];
      if (a < 1 || b > n) return {set: new Set(), err: 'La page ' + (a < 1 ? a : b) + ' n’existe pas : ce PDF a ' + pl(n) + '.'};
      for (let i = a; i <= b; i++) set.add(i);
    }
    return {set, err: ''};
  }
  function ecrire(set) {                 // {1,2,3,7} → « 1-3, 7 »
    const l = [...set].sort((a, b) => a - b), out = [];
    for (let i = 0; i < l.length; i++) {
      let j = i; while (l[j + 1] === l[j] + 1) j++;
      out.push(i === j ? String(l[i]) : l[i] + '-' + l[j]); i = j;
    }
    return out.join(', ');
  }
  function nomAuto() {
    const base = S.nom.replace(/\.pdf$/i, ''), t = ecrire(S.sel);
    if (!S.sel.size) return base;
    return base + ' - ' + (t.length > 30 ? pl(S.sel.size) : (S.sel.size > 1 ? 'pages ' : 'page ') + t);
  }

  async function ouvrir(f) {
    if (!f) return;
    if (!(f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''))) { toast('Seuls les fichiers PDF sont acceptés'); return; }
    vide(); const tok = S.tok;
    S.busy = 'Lecture du PDF…'; dessine();
    try {
      const buf = await f.arrayBuffer();
      await dsLib();
      const doc = await window.PDFLib.PDFDocument.load(buf, {updateMetadata: false});
      if (tok !== S.tok) return;
      Object.assign(S, {nom: f.name || 'document.pdf', taille: f.size, buf, n: doc.getPageCount(), busy: ''});
    } catch (e) {
      if (tok !== S.tok) return;
      S.busy = '';
      S.err = /encrypt/i.test(String(e && (e.name + ' ' + e.message))) ? 'Ce PDF est protégé : impossible de le découper.'
        : /Biblioth/.test(String(e && e.message)) ? e.message : 'Fichier illisible : ce n’est peut-être pas un vrai PDF.';
      return dessine();
    }
    dessine();
    try {
      const lib = await pdfjs();
      const pdf = await lib.getDocument({data: new Uint8Array(S.buf.slice(0)), isEvalSupported: false}).promise;
      if (tok !== S.tok) { pdf.destroy(); return; }
      S.pdf = pdf; pompe();
    } catch (e) { if (tok !== S.tok) return; S.sansVues = true; dessine(); }
  }

  // ---------- miniatures : dessinées seulement quand elles arrivent à l'écran
  function guette() {
    if (io) io.disconnect();
    if (!H) return;
    io = new IntersectionObserver(es => {
      es.forEach(e => { const i = +e.target.dataset.p; if (e.isIntersecting && !S.thumbs[i] && !file.includes(i)) file.push(i); });
      pompe();
    }, {rootMargin: '300px'});
    H.querySelectorAll('.dcv').forEach(x => { if (!S.thumbs[+x.dataset.p]) io.observe(x); });
  }
  async function pompe() {
    if (pompeEnCours || !S.pdf) return;
    pompeEnCours = true;
    const tok = S.tok;
    while (file.length && tok === S.tok) {
      const i = file.shift();
      if (S.thumbs[i]) continue;
      try {
        const page = await S.pdf.getPage(i), v0 = page.getViewport({scale: 1});
        const vp = page.getViewport({scale: 150 * Math.min(2, window.devicePixelRatio || 1) / v0.width});
        const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        await page.render({canvasContext: c.getContext('2d'), viewport: vp}).promise;
        if (tok !== S.tok) break;
        S.thumbs[i] = c.toDataURL('image/jpeg', 0.75);
      } catch (e) { if (tok !== S.tok) break; S.thumbs[i] = 'x'; }
      poser(i);
    }
    pompeEnCours = false;
    if (file.length) pompe();
  }
  function poser(i) {
    const b = H && H.querySelector('.dcv[data-p="' + i + '"] .dci');
    if (b && S.thumbs[i] && S.thumbs[i] !== 'x') b.innerHTML = '<img src="' + S.thumbs[i] + '" alt="">';
  }

  // ---------- nouveau PDF
  async function fabriquer() {
    await dsLib();
    const P = window.PDFLib, src = await P.PDFDocument.load(S.buf, {updateMetadata: false}), out = await P.PDFDocument.create();
    const idx = [...S.sel].sort((a, b) => a - b).map(p => p - 1), garde = new Set(idx), N = k => P.PDFName.of(k);
    // Les pages écartées sont vidées avant la copie : un lien ou un formulaire ne peut pas les emporter en cachette
    src.getPages().forEach((pg, i) => {
      if (garde.has(i)) return;
      try {
        const an = pg.node.Annots();
        if (an) for (let k = 0; k < an.size(); k++) { const a = an.lookup(k); if (a instanceof P.PDFDict) ['AP', 'V', 'DV', 'Contents', 'RC'].forEach(c => a.delete(N(c))); }
      } catch (e) {}
      ['Contents', 'Annots', 'Thumb', 'B', 'AA', 'Metadata', 'PieceInfo'].forEach(k => pg.node.delete(N(k)));
      pg.node.set(N('Resources'), src.context.obj({}));
    });
    (await out.copyPages(src, idx)).forEach(p => out.addPage(p));
    out.setProducer('Watson'); out.setCreator('Watson');
    return new Blob([await out.save()], {type: 'application/pdf'});
  }
  async function telecharger() {
    if (S.busy || !S.sel.size || S.perr) return;
    const tok = S.tok;
    S.busy = 'Préparation du PDF…'; S.msg = ''; S.fait = null; maj();
    try {
      const blob = await fabriquer();
      if (tok !== S.tok) return;
      const nom = (String(S.nomSortie || nomAuto()).trim().replace(/[\\/:*?"<>|]+/g, '_') || 'document').replace(/\.pdf$/i, '') + '.pdf';
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 180000);
      S.fait = new File([blob], nom, {type: 'application/pdf'});
      S.msg = '✓ « ' + nom + ' » : ' + pl(S.sel.size) + ', ' + mo(blob.size);
    } catch (e) { if (tok !== S.tok) return; S.msg = 'La découpe a échoué : ' + ((e && e.message) || e); }
    S.busy = ''; maj();
  }
  const partageable = () => { try { return mob() && !!S.fait && !!navigator.canShare && navigator.canShare({files: [S.fait]}); } catch (e) { return false; } };

  // ---------- page
  function dessine() {
    if (!H || !H.isConnected) return;
    const m = mob(), go = m ? 'mgo' : 's go', ok = !!S.buf;
    const fichier = '<section class="itxc"><h4><i>1</i>Fichier PDF</h4>' +
      (ok ? '<div class="itxrow"><div class="mrgico">PDF</div><div class="dcf"><b title="' + h(S.nom) + '">' + h(S.nom) + '</b><span class="itpn">' + pl(S.n) + ' · ' + mo(S.taille) + '</span></div><button type="button" class="s" data-d="autre">Autre PDF</button></div>'
        : '<div class="itpdz" data-d="choisir" tabindex="0" role="button"><b>' + (S.busy ? h(S.busy) : 'Choisir un PDF') + '</b><small>' + (m ? 'depuis ton téléphone' : 'ou glisse-le ici') + '</small></div>') +
      (S.err ? '<div class="dcerr" role="alert">' + h(S.err) + '</div>' : '') +
      '<input type="file" id="dcpIn" accept="application/pdf,.pdf" hidden></section>';
    const pages = !ok ? '' : '<section class="itxc"><h4><i>2</i>Pages à garder</h4>' +
      '<input type="text" id="dcpTxt" value="' + h(S.txt) + '" placeholder="ex. 11-14 ou 1-3, 7" aria-label="Pages à garder" autocomplete="off" enterkeyhint="done">' +
      '<div class="itxrow"><button type="button" class="s" data-d="tout">Tout</button><button type="button" class="s" data-d="rien">Aucune</button></div>' +
      '<div id="dcpCnt" aria-live="polite"></div></section>';
    // Téléphone : le bouton reste collé en bas de l'écran, au-dessus du menu, pendant qu'on touche les miniatures
    const boutons = '<div class="itxrow" id="dcpB"><button type="button" class="' + go + '" data-d="dl">Télécharger le PDF</button></div><span class="itpn" id="dcpMsg" aria-live="polite"></span>';
    const sortie = !ok ? '' : '<section class="itxc"><h4><i>3</i>Ton nouveau PDF</h4>' +
      '<input type="text" id="dcpNom" maxlength="90" aria-label="Nom du fichier" value="' + h(S.nomSortie || nomAuto()) + '">' + (m ? '' : boutons) + '</section>';
    const barre = ok && m ? '<div class="dcbar">' + boutons + '</div>' : '';
    const vues = !ok ? '' : '<section class="itxc"><h4>Pages <span>' + (S.sansVues ? 'miniatures indisponibles (connexion ?) : tape les numéros' : (m ? 'touche pour choisir' : 'clique pour choisir · Maj + clic pour une suite')) + '</span></h4><div class="dcg">' +
      Array.from({length: S.n}, (_, k) => { const i = k + 1, t = S.thumbs[i];
        return '<div class="dcv" role="button" tabindex="0" data-p="' + i + '" aria-pressed="false" aria-label="Page ' + i + '"><div class="dci">' + (t && t !== 'x' ? '<img src="' + t + '" alt="">' : '') + '</div><b>' + i + '</b></div>'; }).join('') + '</div></section>';
    const note = '<div class="itpn">Rien n’est envoyé : le PDF reste sur ton appareil.</div>';
    H.innerHTML = m || !ok ? '<div class="dcp dcp1">' + fichier + pages + vues + sortie + note + barre + '</div>'
      : '<div class="itp2 dcp"><div class="itx-c1">' + fichier + pages + sortie + note + '</div><div class="itx-c2">' + vues + '</div></div>';
    maj(); guette();
  }
  function maj() {
    if (!H || !H.isConnected) return;
    const q = s => H.querySelector(s);
    H.querySelectorAll('.dcv').forEach(x => { const on = S.sel.has(+x.dataset.p); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    const c = q('#dcpCnt');
    if (c) { c.className = S.perr ? 'dcerr' : 'itpn'; c.textContent = S.perr || (S.sel.size ? pl(S.sel.size) + ' sur ' + S.n + ' : ' + ecrire(S.sel) : 'Aucune page choisie pour l’instant.'); }
    const n = q('#dcpNom'); if (n && !S.nomSortie && document.activeElement !== n) n.value = nomAuto();
    const d = q('[data-d="dl"]'); if (d) { d.disabled = !!S.busy || !S.sel.size || !!S.perr; d.textContent = S.busy || (S.sel.size ? 'Télécharger (' + pl(S.sel.size) + ')' : 'Télécharger le PDF'); }
    // « Partager » n'existe que sur téléphone, une fois le PDF fait
    let p = q('[data-d="share"]');
    if (partageable()) { if (!p && d) { p = document.createElement('button'); p.type = 'button'; p.className = 's'; p.dataset.d = 'share'; p.textContent = 'Partager'; d.after(p); } }
    else if (p) p.remove();
    const g = q('#dcpMsg'); if (g) g.textContent = S.msg;
  }
  function choisirPage(i, suite) {
    if (S.perr) S.sel = new Set();
    if (suite && S.dernier) { const on = S.sel.has(S.dernier); for (let k = Math.min(i, S.dernier); k <= Math.max(i, S.dernier); k++) on ? S.sel.add(k) : S.sel.delete(k); }
    else S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i);
    S.dernier = i; pose(ecrire(S.sel));
  }
  function pose(txt) {                   // sélection changée par les miniatures ou les boutons : le champ suit
    S.txt = txt; S.perr = ''; S.msg = ''; S.fait = null;
    const t = H.querySelector('#dcpTxt'); if (t) t.value = txt;
    maj();
  }
  const clic = e => {
    const v = e.target.closest('.dcv'); if (v) return choisirPage(+v.dataset.p, e.shiftKey);
    const b = e.target.closest('[data-d]'); if (!b) return;
    const a = b.dataset.d;
    if (a === 'choisir' || a === 'autre') { const i = H.querySelector('#dcpIn'); i.value = ''; i.click(); }
    else if (a === 'tout') { S.sel = new Set(Array.from({length: S.n}, (_, k) => k + 1)); pose(ecrire(S.sel)); }
    else if (a === 'rien') { S.sel = new Set(); pose(''); }
    else if (a === 'dl') telecharger();
    else if (a === 'share' && S.fait) navigator.share({files: [S.fait], title: S.fait.name}).catch(() => {});
  };
  const saisie = e => {
    if (e.target.id === 'dcpTxt') { const r = lire(e.target.value, S.n); S.txt = e.target.value; S.sel = r.set; S.perr = r.err; S.msg = ''; S.fait = null; maj(); }
    else if (e.target.id === 'dcpNom') { S.nomSortie = e.target.value; S.fait = null; maj(); }
  };
  const touche = e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.dcv, .itpdz')) { e.preventDefault(); e.target.click(); }
    else if (e.key === 'Enter' && (e.target.id === 'dcpTxt' || e.target.id === 'dcpNom')) { e.preventDefault(); if (mob()) e.target.blur(); else telecharger(); }
  };
  const fichiers = e => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].indexOf('Files') >= 0);

  window.dcpInit = host => {
    if (!host) return;
    style(); H = host;
    if (!host.dataset.dcp) {
      host.dataset.dcp = '1';
      host.addEventListener('click', clic);
      host.addEventListener('input', saisie);
      host.addEventListener('keydown', touche);
      host.addEventListener('change', e => { if (e.target.id === 'dcpIn') ouvrir(e.target.files[0]); });
      host.addEventListener('dragover', e => { if (fichiers(e)) { e.preventDefault(); const z = host.querySelector('.itpdz'); if (z) z.classList.add('ov'); } });
      host.addEventListener('dragleave', () => { const z = host.querySelector('.itpdz'); if (z) z.classList.remove('ov'); });
      host.addEventListener('drop', e => { if (!fichiers(e)) return; e.preventDefault(); ouvrir(e.dataTransfer.files[0]); });
    }
    dessine();
  };
  window.dcpMob = () => mobHead('Découper un PDF', true) + '<div class="mbody"><div id="dcpBox"></div></div>';

  let css = false;
  function style() {
    if (css) return; css = true;
    const s = document.createElement('style');
    s.textContent = [
      '#dcpBox{min-height:100%}',
      '#dcpBox .dcp1{display:flex;flex-direction:column;gap:12px;max-width:560px}',
      '#dcpBox .itp2.dcp{grid-template-columns:minmax(300px,380px) minmax(0,1fr);max-width:1400px}',
      '#dcpBox .itp2.dcp .itx-c1{position:sticky;top:0}',
      '#dcpBox .itp2.dcp .itx-c2{position:static}',
      '#dcpBox .dcf{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '#dcpBox .dcf b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#dcpBox input[type=text]{width:100%;box-sizing:border-box}',
      '#dcpBox .dcerr{color:var(--c-rouge,#c5221f);font-weight:600}',
      '#dcpBox .dcg{display:grid;grid-template-columns:repeat(auto-fill,minmax(116px,1fr));gap:10px}',
      '#dcpBox .dcv{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 6px 4px;border:2px solid var(--line);border-radius:12px;cursor:pointer;min-width:0;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}',
      '#dcpBox .dci{width:100%;aspect-ratio:3/4;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:6px;overflow:hidden}',
      '#dcpBox .dci img{display:block;max-width:100%;max-height:100%}',
      '#dcpBox .dcv b{font:700 14px var(--disp)}',
      '#dcpBox .dcv.on{border-color:var(--c-bleu,#1565c0);background:color-mix(in srgb,var(--c-bleu,#1565c0) 16%,transparent)}',
      '#dcpBox .dcv.on::after{content:"✓";position:absolute;top:2px;right:2px;width:24px;height:24px;border-radius:50%;background:var(--c-bleu,#1565c0);color:#fff;font:700 14px/24px var(--body);text-align:center}',
      'html[data-nacre] #dcpBox .dcv.on{border-color:var(--orange);background:color-mix(in srgb,var(--orange) 14%,transparent)}',
      'html[data-nacre] #dcpBox .dcv.on::after{background:var(--orange)}',
      '@media (max-width:860px){#dcpBox .itp2.dcp{grid-template-columns:1fr}#dcpBox .itp2.dcp .itx-c1{position:static}}',
      '#mob #dcpBox .dcg{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
      '#mob #dcpBox :is(.itxc h4,.itpdz b,.dcf b,.dcerr,.itxrow .s,input[type=text]){font-size:16px}',
      '#mob #dcpBox :is(.itpn,.itxc h4 span,.itpdz small){font-size:14px}',
      '#mob #dcpBox .itxrow{flex-wrap:nowrap}',
      '#mob #dcpBox .itxrow .mgo{margin-top:0;flex:1}',
      '#mob #dcpBox .dcbar{position:sticky;bottom:0;z-index:2;display:flex;flex-direction:column;gap:4px;padding:8px;border-radius:16px;background:var(--bg);box-shadow:0 -4px 18px rgba(0,0,0,.18)}',
      '#mob #dcpBox .dcbar #dcpMsg:empty{display:none}',
      '#mob #dcpBox input[type=text]{height:46px}'
    ].join('\n');
    document.head.appendChild(s);
  }
})();
