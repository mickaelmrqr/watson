// v4.434 : bouton « Télécharger » (PDF ou Excel) sur les pages avec une liste.
// Il télécharge ce que la page montre, avec les droits de la personne connectée.
(function () {
  'use strict';

  // ---------------------------------------------------------- Outils
  const txt = v => String(v == null ? '' : v).trim();
  const jour = v => { try { return v ? fdate(v) : ''; } catch (e) { return txt(v); } };
  const qui = v => { try { return v ? txt(who(v)) : ''; } catch (e) { return txt(v); } };
  const rgb = h => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(txt(h)); return m ? [1, 2, 3].map(i => parseInt(m[i], 16)) : [240, 130, 20]; };
  const GRIS = '#8a94a6', ORANGE = '#f08214', VERT = '#28a05f', ROUGE = '#e0424a', BLEU = '#2f6fde';
  const liste = v => txt(v).split(';').map(x => x.trim()).filter(Boolean).join(', ');
  // une colonne : [clé, titre, largeur Excel, rôle dans le PDF : titre | puce | meta | texte]
  const COL = (k, n, w, r) => ({k, n, w, r: r || 'texte'});

  const COLS_DOSSIER = [
    COL('nom', 'Nom', 32, 'titre'), COL('etape', 'Étape', 22, 'meta'), COL('cat', 'Catégorie', 20, 'meta'),
    COL('wb', 'Bordereau', 22, 'puce'), COL('pid', 'PID', 22, 'puce'), COL('adresse', 'Adresse', 36),
    COL('problemes', 'Problèmes', 30), COL('location', 'Étagère', 12), COL('remarque', 'Remarque', 40), COL('commentaire', 'Commentaire', 40),
    COL('contact', 'Contact', 30), COL('cree', 'Créé le', 12, 'meta'), COL('par', 'Créé par', 14, 'meta')
  ];
  function dossier(m, r, groupe, couleur) {
    const M = MODS[m] || {};
    let cat = '';
    try { if (r.categorie_id) cat = ((ME.categories_awb || []).find(c => c.id === r.categorie_id) || {}).libelle || ''; } catch (e) {}
    const nom = txt((M.name && M.name(r)) || r.nom_client || r.nom_dest || r.titre || r.reference || r.waybill || r.pid || '-').toUpperCase();
    return {
      _id: String(r.id), _g: groupe, _c: couleur, nom: nom, etape: r.etape ? txt(stLabel(r.etape, m, r.categorie_id)) : '', cat: cat,
      wb: [r.waybill, r.waybill_atr, r.waybill_rt, r.bordereau].map(txt).filter(Boolean).join(' '), pid: txt(r.pid),
      adresse: txt(r.adresse), problemes: liste(r.problemes), location: txt(r.location),
      remarque: txt(r.remarque || r.description), commentaire: txt(r.commentaire),
      contact: [r.ctc_details, r.ctc_commercial].map(txt).filter(Boolean).join(' / '),
      cree: jour(r.cree_le), par: qui(r.cree_par)
    };
  }

  // ---------------------------------------------------------- Une source par page
  function srcTodo(pg) {
    const b = pg.dataset.board, titre = txt((pg.querySelector('.abh h3') || {}).textContent) || b;
    return {titre: titre, cols: COLS_DOSSIER, lignes: () => {
      const out = [], vus = {};
      tdCols().forEach(col => {
        const keep = [cur, rows];
        cur = col.m; rows = cache[key()] || [];
        const l = tdList(col);
        if (l) l.act.concat(l.done).forEach(r => { if (!vus[r.id]) { vus[r.id] = 1; out.push(dossier(col.m, r, col.label, col.color)); } });
        cur = keep[0]; rows = keep[1];
      });
      return out;
    }};
  }

  const COLS_SCMS = [
    COL('nom', 'Bordereau', 22, 'titre'), COL('etape', 'Étape', 22, 'meta'), COL('dec', 'Découvert le', 14, 'meta'), COL('scms', 'SCMS créé le', 14, 'meta'),
    COL('motif', 'Motif', 40), COL('contact', 'Contact client', 36), COL('par', 'Créé par', 14, 'meta')
  ];
  function srcScms() {
    return {titre: showArch ? 'SCMS archivés' : 'SCMS', note: 'Seuls les SCMS sont téléchargés (pas les CCTV).', cols: COLS_SCMS, lignes: async () => {
      const k = 'SECURITY' + (showArch ? '_a' : '');
      if (!cache[k]) cache[k] = await api('list', {module: 'SECURITY', archives: showArch});
      return cache[k].map(r => ligneScms(r, showArch));
    }};
  }
  function ligneScms(r, arch) {
    const fin = kindOfM('SECURITY', r) === 'ok';
    return {
      _id: String(r.id), _g: arch ? 'Archives' : fin ? 'Terminés' : 'En cours', _c: arch ? GRIS : fin ? VERT : ROUGE,
      nom: txt(r.waybill) || '-', etape: r.etape ? txt(stLabel(r.etape, 'SECURITY')) : '', dec: jour(r.date_decouverte), scms: jour(r.scms_le),
      motif: [r.motif_cb === true ? 'Carte bancaire' : '', r.motif_cash === true ? 'Argent liquide' : '', txt(r.motif_libre)].filter(Boolean).join(', '),
      contact: r.contact_fait_le ? [jour(r.contact_fait_le), r.contact_moyen, r.contact_commentaire].map(txt).filter(Boolean).join(' - ') : (r.contacter_client === true ? 'À contacter' : ''),
      par: qui(r.cree_par)
    };
  }

  // les seuls dossiers cochés (bouton « Télécharger » de la sélection)
  const COLS_CCTV = [
    COL('nom', 'Bordereau', 22, 'titre'), COL('etape', 'Étape', 22, 'meta'), COL('demande', 'Demande', 60), COL('cree', 'Créé le', 14, 'meta'), COL('par', 'Créé par', 14, 'meta')
  ];
  window.wxSpecDossiers = (m, records, arch) => {
    const suffixe = arch ? ' (archives)' : '';
    if (m === 'SECURITY') return {titre: 'SCMS' + suffixe, cols: COLS_SCMS, lignes: () => records.map(r => ligneScms(r, arch))};
    const groupe = r => { const fin = r.etape && kindOfM(m, r) === 'ok'; return [arch ? 'Archives' : fin ? 'Terminés' : 'En cours', arch ? GRIS : fin ? VERT : ORANGE]; };
    if (m === 'CCTV') return {titre: 'CCTV' + suffixe, cols: COLS_CCTV, lignes: () => records.map(r => {
      const g = groupe(r);
      return {_g: g[0], _c: g[1], nom: txt(r.waybill) || '-', etape: r.etape ? txt(stLabel(r.etape, m)) : '', demande: txt(r.demande), cree: jour(r.cree_le), par: qui(r.cree_par)};
    })};
    return {titre: txt((MODS[m] || {}).label || m) + suffixe, cols: COLS_DOSSIER, lignes: () => records.map(r => { const g = groupe(r); return dossier(m, r, g[0], g[1]); })};
  };

  function srcListe(pg) {
    const m = pg.dataset.m, titre = txt((pg.querySelector('.abh h3') || {}).textContent) || m;
    return {titre: titre + (showArch ? ' (archives)' : ''), cols: COLS_DOSSIER, lignes: () => (rows || []).map(r => {
      const fin = r.etape && kindOfM(m, r) === 'ok';
      return dossier(m, r, showArch ? 'Archives' : fin ? 'Terminés' : 'En cours', showArch ? GRIS : fin ? VERT : ORANGE);
    })};
  }

  function srcEntreprises() {
    return {titre: 'Entreprises', cols: [
      COL('nom', 'Entreprise', 32, 'titre'), COL('routes', 'Routes', 26, 'meta'), COL('adresse', 'Adresse', 36), COL('commentaire', 'Commentaire', 30),
      COL('comptes', 'Comptes', 24, 'puce'), COL('pu', 'PU réguliers', 60), COL('maj', 'Mise à jour', 16, 'meta')
    ], lignes: () => entFiltered().map(r => ({
      _g: 'Entreprises', _c: ORANGE, nom: txt(r.nom), adresse: txt(r.adresse), commentaire: txt(r.commentaire),
      comptes: entC(r).map(c => txt(c.numero)).filter(Boolean).join(' '),
      routes: entR(r).map(x => txt(x.nom)).filter(Boolean).join(', '),
      pu: entP(r).map(p => [(p.debut || p.fin) ? (p.debut || '…') + '-' + (p.fin || '…') : '', jLbl(p.jours), puRoute(r, p), p.contact, p.tel, p.remarques].map(txt).filter(Boolean).join(' | ')).join('\n'),
      maj: jour(r.modifie_le)
    }))};
  }

  function srcRelais() {
    return {titre: 'Points relais', cols: [
      COL('nom', 'Nom', 30, 'titre'), COL('route', 'Route', 14, 'meta'), COL('code', 'Code point relais', 16, 'puce'), COL('relais', 'Code relais colis', 16, 'puce'),
      COL('adresse', 'Adresse', 40), COL('instructions', 'Instructions', 50)
    ], lignes: () => prRows().map(r => ({
      _g: 'Points relais', _c: ORANGE, nom: txt(r.nom) || txt(r.code_pr), route: txt(r.route), code: txt(r.code_pr), relais: txt(r.code_relais),
      adresse: txt(r.adresse), instructions: txt(r.instructions)
    }))};
  }

  function srcBiblio() {
    return {titre: 'Bibliothèque', cols: [
      COL('nom', 'Titre', 34, 'titre'), COL('tags', 'Mots-clés', 30, 'meta'), COL('texte', 'Texte', 60), COL('liens', 'Liens', 50),
      COL('fichiers', 'Fichiers', 36), COL('par', 'Ajouté par', 14, 'meta')
    ], lignes: () => {
      const affiches = [...document.querySelectorAll('#lgrid .card[data-id]')].map(c => c.dataset.id);
      return libItems().filter(it => affiches.indexOf(String(it.id)) >= 0).map(it => {
        let liens = [];
        try { liens = JSON.parse(it.liens || '[]'); } catch (e) {}
        const d = document.createElement('div');
        d.innerHTML = String(it.texte || '').replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '');
        return {_g: 'Bibliothèque', _c: BLEU, nom: txt(it.titre), tags: libTags(it).join(', '), texte: txt(d.textContent),
          liens: liens.map(l => [l.titre, l.url].map(txt).filter(Boolean).join(' : ')).join('\n'),
          fichiers: (it.fichiers || []).map(f => f.nom).join('\n'), par: txt(it.par)};
      });
    }};
  }

  function srcTodoListe() {
    const COUL = {todo: ['À faire', ORANGE], doing: ['En cours', BLEU], done: ['Terminé', VERT]};
    return {titre: 'Todo List', cols: [COL('nom', 'Todo', 40, 'titre'), COL('etape', 'État', 14, 'meta'), COL('wb', 'Bordereaux', 30, 'puce'), COL('texte', 'Détails', 60), COL('liens', 'Liens', 40)],
      lignes: () => {
        const jourJ = absIso(new Date()), items = (ME.prefs && ME.prefs.tdl && ME.prefs.tdl.items) || [];
        return items.filter(x => x && x.t).map(x => {
          const s = x.r === 'once' ? (x.s || 'todo') : (x.sd === jourJ && x.s ? x.s : 'todo'), g = COUL[s] || COUL.todo;
          return {_id: String(x.id), _g: g[0], _c: g[1], _o: Object.keys(COUL).indexOf(s), nom: txt(x.t), etape: g[0], wb: (x.b || []).join(' '), texte: txt(x.x), liens: (x.l || []).map(l => txt(l.u)).join('\n')};
        }).sort((a, b) => a._o - b._o);
      }};
  }

  // pour la sélection : la liste de la page, réduite aux cases cochées
  const reduit = (s, records) => { const ids = new Set(records.map(r => String(r.id))); return Object.assign({}, s, {note: '', pdf: null, lignes: async () => (await s.lignes()).filter(l => ids.has(l._id))}); };
  window.wxSpecGrid = records => Object.assign(reduit(srcGrid(), records), {pdf: () => window.grdPdf(records.map(r => String(r.id)))});
  window.wxSpecTodo = records => reduit(srcTodoListe(), records);
  window.wxSpecSuivi = records => reduit(window.svListe(), records);

  // planning des absences : on reprend le tableau affiché
  function srcAbsences(table) {
    const entetes = table.tHead ? [...table.tHead.rows] : [];
    const jours = entetes.length ? [...entetes[entetes.length - 1].cells].slice(1).map(c => txt(c.innerText).replace(/\s+/g, ' ')) : [];
    return {titre: 'Planning des absences', tableau: true, cols: [COL('nom', 'Personne', 22, 'titre')].concat(jours.map((j, i) => COL('j' + i, j, 7))),
      lignes: () => [...table.tBodies].reduce((a, b) => a.concat([...b.rows]), []).filter(tr => tr.cells.length > 1).map(tr => {
        const o = {nom: txt(tr.cells[0].innerText), _g: 'Absences', _c: ORANGE};
        [...tr.cells].slice(1).forEach((c, i) => { o['j' + i] = txt(c.innerText).replace(/\s+/g, ' '); });
        return o;
      })};
  }

  function srcGrid() {
    return {titre: 'GRID', pdf: () => { const b = document.querySelector('#main [data-gr="pdf"]'); if (b) b.click(); }, cols: [
      COL('nom', 'GRID', 26, 'titre'), COL('etape', 'Étape', 14), COL('fin', 'Échéance', 14), COL('demande', 'Demande', 60), COL('wb', 'Bordereaux', 60), COL('photos', 'Photos', 8), COL('fichiers', 'Fichiers', 8)
    ], lignes: () => {
      const d = window.grdListe ? window.grdListe() : [];
      const E = {afaire: 'À faire', encours: 'En cours', termine: 'Terminé'};
      return d.map(g => ({_id: String(g.id), _g: E[g.etat] || 'À faire', _c: ORANGE, nom: txt(g.numero), etape: E[g.etat] || 'À faire', fin: jour(g.fin), demande: txt(g.demande), wb: (g.b || []).join(' '), photos: String((g.p || []).length), fichiers: String((g.d || []).length)}));
    }};
  }

  function source() {
    const main = document.getElementById('main');
    if (!main || !ME || !ME.rights) return null;
    const pg = main.querySelector('.pg');
    if (!pg) return null;
    const m = pg.dataset.m || '';
    if (pg.id === 'tdPage') return srcTodo(pg);
    if (pg.id === 'secPage') return ME.rights.SECURITY ? srcScms() : null;
    const abs = pg.querySelector('table.abt');
    if (abs && abs.offsetParent) return srcAbsences(abs);
    if (pg.querySelector('#tdlBody')) return srcTodoListe();
    if (m === 'GRID') return srcGrid();
    if (m === 'SUIVI') return window.svListe ? window.svListe() : null;
    if (m === 'ENTREPRISES') return srcEntreprises();
    if (m === 'PR' && pg.querySelector('#prBox')) return srcRelais();
    if (m === 'LIBRARY') return srcBiblio();
    if (MODS[m] && pg.querySelector(':scope > #list')) return srcListe(pg);
    return null;
  }

  // la page a-t-elle un bouton ? (vrai aussi pendant qu'elle se charge : le bouton ne disparaît pas entre deux dessins)
  function disponible(pg) {
    if (!pg || typeof ME === 'undefined' || !ME || !ME.rights) return false;
    const m = pg.dataset.m || '';
    if (pg.id === 'tdPage') return true;
    if (pg.id === 'secPage') return !!ME.rights.SECURITY;
    if (pg.classList.contains('accpg')) return true;
    if (m === 'GRID' || m === 'ENTREPRISES' || m === 'LIBRARY') return true;
    if (m === 'SUIVI') return !!window.svListe;
    if (m === 'PR') return !!pg.querySelector('#prBox');
    return !!(typeof MODS !== 'undefined' && MODS[m] && pg.querySelector(':scope > #list'));
  }

  // ---------------------------------------------------------- Excel : un tableau simple
  const X = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lettre = i => (i >= 26 ? lettre(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
  function classeur(nom, cols, lignes) {
    const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const REL = 'http://schemas.openxmlformats.org/package/2006/relationships', HD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const cell = (v, i, n, st) => '<c r="' + lettre(i) + n + '" t="inlineStr" s="' + st + '"><is><t xml:space="preserve">' + X(String(v == null ? '' : v).slice(0, 32000)) + '</t></is></c>';
    const sheet = HD + '<worksheet xmlns="' + NS + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'
      + cols.map((c, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + c.w + '" customWidth="1"/>').join('') + '</cols><sheetData><row r="1">'
      + cols.map((c, i) => cell(c.n, i, 1, 1)).join('') + '</row>'
      + lignes.map((l, k) => '<row r="' + (k + 2) + '">' + cols.map((c, i) => cell(l[c.k], i, k + 2, 0)).join('') + '</row>').join('')
      + '</sheetData><autoFilter ref="A1:' + lettre(cols.length - 1) + (lignes.length + 1) + '"/></worksheet>';
    const styles = HD + '<styleSheet xmlns="' + NS + '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEFF3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const feuille = X(nom.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31));
    return zipStore([
      {name: '[Content_Types].xml', text: HD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
      {name: '_rels/.rels', text: HD + '<Relationships xmlns="' + REL + '"><Relationship Id="rId1" Type="' + OD + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
      {name: 'xl/workbook.xml', text: HD + '<workbook xmlns="' + NS + '" xmlns:r="' + OD + '"><sheets><sheet name="' + feuille + '" sheetId="1" r:id="rId1"/></sheets></workbook>'},
      {name: 'xl/_rels/workbook.xml.rels', text: HD + '<Relationships xmlns="' + REL + '"><Relationship Id="rId1" Type="' + OD + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + OD + '/styles" Target="styles.xml"/></Relationships>'},
      {name: 'xl/styles.xml', text: styles},
      {name: 'xl/worksheets/sheet1.xml', text: sheet}
    ]);
  }

  // ---------------------------------------------------------- PDF : même mise en page que la liste des GRID
  // les polices du PDF ne connaissent que l'alphabet latin
  const net = v => String(v == null ? '' : v).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/€/g, 'EUR').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '').trim();
  const ENCRE = [24, 27, 34], GRISF = [107, 114, 128], TRAIT = [224, 228, 235], ORAF = [255, 138, 31], BLANC = [255, 255, 255];
  const teinte = c => c.map(v => Math.round(v + (255 - v) * .88));
  const dateDuJour = () => new Date().toLocaleDateString('fr-FR');

  function pdfDoc(J, spec, lignes) {
    const paysage = !!spec.tableau;
    const doc = new J({orientation: paysage ? 'landscape' : 'portrait', unit: 'mm', format: 'a4'});
    const W = paysage ? 297 : 210, H = paysage ? 210 : 297, M = 12, L = W - 2 * M, HAUT = 19, BAS = H - 16;
    const fond = c => doc.setFillColor(c[0], c[1], c[2]), trait = c => doc.setDrawColor(c[0], c[1], c[2]);
    const police = (taille, gras, c, nom) => { const t = c || ENCRE; doc.setFont(nom || 'helvetica', gras ? 'bold' : 'normal').setFontSize(taille).setTextColor(t[0], t[1], t[2]); };
    const titre = net(spec.titre), date = 'Édité le ' + dateDuJour();
    fond(ENCRE); doc.rect(0, 0, W, 34, 'F'); fond(ORAF); doc.rect(0, 34, W, 1.4, 'F');
    police(9, true, ORAF); doc.text('WATSON', M, 12, {charSpace: 1.4});
    police(23, true, BLANC); doc.text(titre, M, 25);
    police(9, false, [190, 196, 208]); doc.text(date, W - M, 19, {align: 'right'});
    police(13, true, BLANC); doc.text(lignes.length + (lignes.length > 1 ? ' lignes' : ' ligne'), W - M, 26, {align: 'right'});
    let y = 43;
    const nouvellePage = () => {
      doc.addPage();
      police(10, true); doc.text(titre, M, 11); police(8, false, GRISF); doc.text(date, W - M, 11, {align: 'right'});
      fond(ORAF); doc.rect(M, 13.6, L, .6, 'F');
      y = HAUT;
    };
    const groupes = [];
    lignes.forEach(l => { let g = groupes.find(x => x.label === l._g); if (!g) groupes.push(g = {label: l._g, c: rgb(l._c), l: []}); g.l.push(l); });

    if (spec.tableau) {
      const cols = spec.cols, w0 = 40, w = (L - w0) / Math.max(1, cols.length - 1), x = i => i ? M + w0 + (i - 1) * w : M;
      const tete = () => { fond([238, 240, 244]); doc.rect(M, y, L, 9, 'F'); police(6.5, true); cols.forEach((c, i) => { if (!i) return doc.text(net(c.n), M + 2, y + 5.5); doc.text(doc.splitTextToSize(net(c.n), w - .5).slice(0, 2), x(i) + w / 2, y + 3.8, {align: 'center'}); }); y += 9; };
      tete();
      lignes.forEach(l => {
        if (y + 6.5 > BAS) { nouvellePage(); tete(); }
        cols.forEach((c, i) => {
          const v = net(l[c.k]);
          trait(TRAIT); doc.setLineWidth(.2); doc.rect(x(i), y, i ? w : w0, 6.5, 'S');
          if (!v) return;
          if (i) { fond(teinte(ORAF)); doc.rect(x(i) + .4, y + .4, w - .8, 5.7, 'F'); police(6.5, true); doc.text(v.slice(0, 5), x(i) + w / 2, y + 4.3, {align: 'center'}); }
          else { police(8.5, true); doc.text(v.slice(0, 24), x(i) + 2, y + 4.4); }
        });
        y += 6.5;
      });
    } else {
      // compteurs par groupe
      const n = Math.min(groupes.length, 4), tw = (L - 4 * (Math.max(n, 3) - 1)) / Math.max(n, 3);
      if (groupes.length > 1) {
        groupes.forEach((g, i) => {
          const x = M + (i % 4) * (tw + 4), yy = y + Math.floor(i / 4) * 19;
          fond(teinte(g.c)); doc.roundedRect(x, yy, tw, 16, 2.5, 2.5, 'F');
          police(20, true, g.c); doc.text(String(g.l.length), x + 5, yy + 11); const larg = doc.getTextWidth(String(g.l.length));
          police(9, true); doc.text(doc.splitTextToSize(net(g.label), tw - larg - 11)[0] || '', x + 8 + larg, yy + 9.8);
        });
        y += Math.ceil(groupes.length / 4) * 19 + 4;
      }
      const cTitre = spec.cols.find(c => c.r === 'titre') || spec.cols[0];
      const carte = l => {
        const r = [], x0 = M + 7, large = L - 12, vide = h => r.push({h, voir: () => {}});
        const meta = net(spec.cols.filter(c => c.r === 'meta' && txt(l[c.k])).map(c => c.k === 'cree' ? 'Créé le ' + l[c.k] : c.k === 'maj' ? 'Mis à jour le ' + l[c.k] : String(l[c.k])).join('  ·  '));
        police(11.5, true);
        const lt = doc.splitTextToSize(net(l[cTitre.k]) || '-', large - 4);
        lt.forEach(t => r.push({h: 5.6, voir: yy => { police(11.5, true); doc.text(t, x0, yy + 4.2); }}));
        if (meta) { police(8); doc.splitTextToSize(meta, large).forEach(t => r.push({h: 3.9, voir: yy => { police(8, false, GRISF); doc.text(t, x0, yy + 3); }})); }
        const puces = [];
        spec.cols.filter(c => c.r === 'puce').forEach(c => txt(l[c.k]).split(/[\s,;]+/).filter(Boolean).forEach(t => puces.push(net(t))));
        if (puces.length) {
          police(8.5, true, ENCRE, 'courier');
          const rangs = [[]]; let pris = 0;
          puces.forEach(t => { const w = Math.min(large, doc.getTextWidth(t) + 5); if (pris + w > large && pris) { rangs.push([]); pris = 0; } rangs[rangs.length - 1].push([t, pris, w]); pris += w + 2; });
          vide(1.5);
          rangs.forEach(rg => r.push({h: 6.4, voir: yy => rg.forEach(([t, dx, w]) => { fond([238, 240, 244]); doc.roundedRect(x0 + dx, yy, w, 5.2, 1.6, 1.6, 'F'); police(8.5, true, ENCRE, 'courier'); doc.text(t, x0 + dx + 2.5, yy + 3.7); })}));
        }
        spec.cols.filter(c => c.r === 'texte' && net(l[c.k])).forEach(c => {
          police(9);
          doc.splitTextToSize(c.n + ' : ' + net(l[c.k]), large).slice(0, 60).forEach(t => r.push({h: 4.2, voir: yy => { police(9, false, [60, 66, 80]); doc.text(t, x0, yy + 3.4); }}));
        });
        return r;
      };
      groupes.forEach(g => {
        g.l.forEach((l, num) => {
          const r = carte(l), total = r.reduce((a, x) => a + x.h, 0) + 6;
          const entete = num ? 0 : 11;
          if (y + entete + Math.min(total, BAS - HAUT - entete) > BAS) nouvellePage();
          if (!num) {
            police(10.5, true, BLANC); const t = net(g.label) + '  ·  ' + g.l.length, pw = doc.getTextWidth(t) + 11;
            fond(g.c); doc.roundedRect(M, y, pw, 7.4, 3.7, 3.7, 'F'); police(10.5, true, BLANC); doc.text(t, M + 5.5, y + 5.1);
            trait(g.c); doc.setLineWidth(.5); doc.line(M + pw + 3, y + 3.7, W - M, y + 3.7);
            y += 11;
          }
          let i = 0;
          while (i < r.length) {
            let h = 6, j = i;
            while (j < r.length && y + h + r[j].h <= BAS) h += r[j++].h;
            if (j === i) { nouvellePage(); continue; }
            trait(TRAIT); doc.setLineWidth(.35); fond(BLANC); doc.roundedRect(M, y, L, h, 2.5, 2.5, 'FD');
            fond(g.c); doc.roundedRect(M, y, 2.2, h, 1.1, 1.1, 'F');
            let yy = y + 3;
            for (; i < j; i++) { r[i].voir(yy); yy += r[i].h; }
            y += h + 3;
            if (i < r.length) nouvellePage();
          }
        });
        y += 2;
      });
    }
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); trait(TRAIT); doc.setLineWidth(.3); doc.line(M, H - 12, W - M, H - 12);
      police(8, false, GRISF); doc.text('Watson  ·  ' + titre, M, H - 7.5); doc.text('Page ' + i + ' / ' + pages, W - M, H - 7.5, {align: 'right'});
    }
    return doc;
  }

  async function jspdf() {
    if (!window.jspdf) await chargeExt('jspdf');
    return window.jspdf.jsPDF;
  }

  let enCours = false;
  // téléphone : la feuille de partage (Fichiers, e-mail, impression) ; sinon téléchargement direct
  async function donner(blob, nom) {
    if (typeof MOB !== 'undefined' && MOB.on && navigator.canShare) {
      const f = new File([blob], nom, {type: blob.type});
      if (navigator.canShare({files: [f]})) {
        try { await navigator.share({files: [f]}); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nom;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  async function telecharger(format, choisie) {
    if (enCours) return;
    const spec = choisie || source();
    if (!spec) return toast('Rien à télécharger sur cette page');
    enCours = true;
    try {
      if (format === 'pdf' && spec.pdf) return spec.pdf();   // GRID : son PDF avec les photos
      const lignes = await spec.lignes();
      if (!lignes.length) return toast('Rien à télécharger : la liste est vide.');
      const nom = spec.titre.replace(/[^\wÀ-ÿ]+/g, '-').replace(/^-+|-+$/g, '') + '-' + new Date().toLocaleDateString('sv-SE');
      if (format === 'pdf') { await jspdf(); await donner(pdfDoc(window.jspdf.jsPDF, spec, lignes).output('blob'), nom + '.pdf'); }
      else {
        const x = classeur(spec.titre, spec.cols, lignes);
        await donner(new Blob([x], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), nom + '.xlsx');
      }
    } catch (e) { toast('Téléchargement impossible : ' + e.message); }
    finally { enCours = false; }
  }
  window.wxSelection = (spec, format) => telecharger(format, spec);

  // ---------------------------------------------------------- Bouton et choix du format
  let menu = null;
  function ferme() { if (menu) { menu.remove(); menu = null; } }
  function ouvre(btn) {
    if (menu) return ferme();
    const spec = source();
    if (!spec) return toast('Rien à télécharger pour le moment.');
    if (spec.note) toast(spec.note);
    menu = document.createElement('div');
    menu.id = 'wxMenu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = '<button type="button" role="menuitem" data-f="pdf">PDF</button><button type="button" role="menuitem" data-f="xlsx">Excel</button>';
    document.body.appendChild(menu);
    const r = btn.getBoundingClientRect(), z = window.wxEchelle ? window.wxEchelle() : 1;
    menu.style.top = ((r.bottom + 6) / z) + 'px';
    menu.style.left = (Math.max(8, r.right - menu.getBoundingClientRect().width) / z) + 'px';
    menu.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; ferme(); telecharger(b.dataset.f); };
    menu.querySelector('button').focus();
  }
  document.addEventListener('click', e => { if (menu && !e.target.closest('#wxMenu, #wxBtn')) ferme(); }, true);
  document.addEventListener('keydown', e => { if (menu && e.key === 'Escape') { e.stopPropagation(); ferme(); } }, true);

  // le bouton se place avec les autres boutons en haut à droite de la page
  function place() {
    if (typeof MOB !== 'undefined' && MOB.on) return;
    const main = document.getElementById('main'), ancien = document.getElementById('wxBtn');
    const pg = main && main.querySelector('.pg');
    if (!disponible(pg)) { if (ancien) ancien.remove(); ferme(); return; }
    let barre = pg.querySelector('#prBox .prtb') || pg.querySelector('#svAbr') || pg.querySelector(':scope > .abh > .abr') || pg.querySelector(':scope > .pgtabs > .abr');
    if (!barre) {
      const abh = pg.querySelector(':scope > .abh') || pg.querySelector('.abh');
      if (!abh) return;
      barre = document.createElement('div'); barre.className = 'abr'; abh.appendChild(barre);
    }
    // les anciens boutons PDF (GRID) et Excel (Entreprises) sont remplacés
    pg.querySelectorAll('[data-gr="pdf"], #eXls').forEach(b => { b.style.display = 'none'; });
    const bsc = pg.querySelector('.bsc[aria-label="Dossiers affichés"]');   // le bouton se met juste à gauche de « Actifs / Archives »
    if (bsc) barre = bsc.parentNode;
    if (ancien && ancien.parentNode === barre && (!bsc || ancien.nextElementSibling === bsc)) return;
    if (ancien) ancien.remove();
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'wxBtn'; b.className = 's wxdl'; b.title = 'Télécharger la liste (PDF ou Excel)'; b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-haspopup', 'menu');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/></svg>';
    b.onclick = e => { e.stopPropagation(); ouvre(b); };
    const nouveau = barre.querySelector('.nvb');
    if (bsc) barre.insertBefore(b, bsc); else if (nouveau && nouveau.parentNode === barre) barre.insertBefore(b, nouveau); else barre.appendChild(b);
  }
  // replacé tout de suite après chaque redessin, avant l'affichage à l'écran (avec une sécurité contre les boucles)
  let t = 0, n = 0, t0 = 0;
  const bientot = () => { if (!t) t = setTimeout(() => { t = 0; try { place(); } catch (e) {} }, 200); };
  const suivre = () => {
    const now = Date.now(); if (now - t0 > 1000) { t0 = now; n = 0; }
    if (++n > 60) return bientot();
    try { place(); } catch (e) {}
  };
  const main = document.getElementById('main');
  if (main) new MutationObserver(suivre).observe(main, {childList: true, subtree: true});
  bientot();

  window.wxp = {source, classeur, pdfDoc, telecharger};
})();
