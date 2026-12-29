/* Watson – Debrief > Analyse. Logique des anomalies reprise de « Check Debrief ». Code seul : aucune donnée ici. */

/* ===== Check Debrief : logique d'analyse (fonctions pures) ===== */
const CD = (() => {
  const strip = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const clean = s => strip(s).replace(/[^A-Z0-9]+/g, ' ').trim();

  const ABBR = { R: 'RUE', RTE: 'ROUTE', AV: 'AVENUE', AVE: 'AVENUE', BD: 'BOULEVARD', BLD: 'BOULEVARD', BVD: 'BOULEVARD',
    PL: 'PLACE', CHEM: 'CHEMIN', IMP: 'IMPASSE', ST: 'SAINT', STE: 'SAINTE', ALL: 'ALLEE', QU: 'QUAI', FG: 'FAUBOURG', ZA: 'ZONE', ZAC: 'ZONE', ZI: 'ZONE' };
  const STREET = new Set(['RUE', 'ROUTE', 'AVENUE', 'BOULEVARD', 'PLACE', 'CHEMIN', 'IMPASSE', 'ALLEE', 'QUAI', 'FAUBOURG', 'PASSAGE', 'COURS', 'SQUARE', 'RUELLE', 'QUARTIER']);
  const ADDR_STOP = new Set(['DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'L', 'D', 'ET', 'EN', 'A', 'AU', 'AUX', 'SUR', 'SOUS', 'CHEZ', 'BP', 'CS', 'FRANCE', 'FR', 'BAS', 'RHIN',
    'ZONE', 'ARTISANALE', 'INDUSTRIELLE', 'COMMERCIALE', 'BATIMENT', 'BAT', 'ETAGE', 'EE', 'CEDEX']);
  const NAME_STOP = new Set(['DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'L', 'D', 'ET', 'EN', 'AU', 'AUX', 'SAS', 'SARL', 'SA', 'EURL', 'SASU', 'SNC', 'GMBH', 'SCI', 'STE', 'SOCIETE',
    'FRANCE', 'STRASBOURG', 'MAGASIN', 'CHEZ', 'ANCIEN', 'ANCIENNE']);

  function addrParse(raw) {
    const toks = clean(raw).split(' ').filter(Boolean).map(t => ABBR[t] || t);
    let cp = null;
    for (const t of toks) if (/^\d{5}$/.test(t)) cp = t;
    // numéro de voie : nombre juste avant un mot de voie, sinon premier nombre court
    let num = null, numIdx = -1;
    for (let i = 0; i < toks.length - 1; i++) {
      if (/^\d{1,4}$/.test(toks[i]) && (STREET.has(toks[i + 1]) || (toks[i + 1] === 'BIS' || toks[i + 1] === 'TER'))) { num = toks[i]; numIdx = i; break; }
    }
    if (num === null && toks.length && /^\d{1,4}$/.test(toks[0])) { num = toks[0]; numIdx = 0; }
    const set = new Set();
    toks.forEach((t, i) => {
      if (i === numIdx || t === cp || STREET.has(t) || ADDR_STOP.has(t) || t === 'BIS' || t === 'TER') return;
      if (t.length === 1) return;
      set.add(t);
    });
    return { cp, num, set };
  }
  // égalité tolérante : une faute de frappe sur un mot long (LINDBERG / LINDBERGH)
  function lev1(x, y) {
    if (x === y) return true;
    if (Math.abs(x.length - y.length) > 1 || Math.min(x.length, y.length) < 6) return false;
    let i = 0, j = 0, d = 0;
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
    }
    return d + (x.length - i) + (y.length - j) <= 1;
  }
  const hasTok = (set, t) => { if (set.has(t)) return true; for (const u of set) if (lev1(t, u)) return true; return false; };
  function addrMatch(a, b) {
    if (a.cp && b.cp && a.cp !== b.cp) return { ok: false, score: 0 };
    if (!a.set.size || !b.set.size) return { ok: false, score: 0 };
    let shared = 0; a.set.forEach(t => { if (hasTok(b.set, t)) shared++; });
    const score = shared / Math.min(a.set.size, b.set.size);
    const numClash = a.num && b.num && a.num !== b.num;
    const need = Math.min(2, a.set.size, b.set.size);
    const ok = !numClash && shared >= need && score >= 0.6;
    return { ok, score, shared, numSame: !!(a.num && b.num && a.num === b.num) };
  }
  function nameParse(raw) {
    return new Set(clean(raw).split(' ').filter(t => t && t.length > 1 && !NAME_STOP.has(t)));
  }
  // on retire du nom les mots qui sont déjà dans l'adresse (ville, rue) pour ne pas comparer deux sociétés sur leur ville
  function minus(n, aset) { const r = new Set([...n].filter(t => !aset.has(t))); return r.size ? r : n; }
  function nameShared(a, b) {
    let n = 0; a.forEach(t => { if (b.has(t)) n++; });
    if (n) return n;
    // noms collés ou séparés (FLENDERGRAFFENSTADEN / FLENDER GRAFFENSTADEN)
    const ka = [...a].join(''), kb = [...b].join('');
    const [s, l] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
    return s.length >= 5 && l.includes(s) ? 1 : 0;
  }
  // nom très proche, quand l'adresse est la même : un mot à une lettre près (SENSTRONIC / SENTRONIC) ou collé à la suite (EUROFINS / EUROFINSANALYSES)
  function nameNear(a, b) {
    for (const x of a) for (const y of b) {
      if (lev1(x, y)) return true;
      const [s, l] = x.length <= y.length ? [x, y] : [y, x];
      if (s.length >= 5 && s !== l && l.startsWith(s)) return true;
    }
    return false;
  }
  // même adresse au sens large : même numéro et même rue, même si la commune diffère (Molsheim / Altorf) ou que la rue est écrite autrement (LAFAYETTE / LA FAYETTE)
  function streetKey(raw) {
    const toks = clean(raw).split(' ').filter(Boolean).map(t => ABBR[t] || t);
    const nums = toks.filter(t => /^\d{1,4}[A-Z]?$/.test(t)).map(t => String(parseInt(t, 10)));
    let key = '';
    const i = toks.findIndex(t => STREET.has(t));
    if (i >= 0) for (let j = i + 1; j < toks.length && !/\d/.test(toks[j]); j++) key += toks[j];
    return { nums, key };
  }
  function sameStreet(x, y) {
    const a = streetKey(x), b = streetKey(y);
    if (!a.key || !b.key) return false;
    if (a.nums.length && b.nums.length && !a.nums.some(n => b.nums.includes(n))) return false;
    let k = 0; while (k < a.key.length && k < b.key.length && a.key[k] === b.key[k]) k++;
    return k >= 5 && k >= Math.min(8, a.key.length, b.key.length);
  }

  /* ---- 1. Faux Duplicate Booking ---- */
  const digits = v => String(v == null ? '' : v).replace(/\D/g, '');
  // lignes qui RESSEMBLENT à un faux DB (sans être un doublon certain) : même adresse, mots communs, même téléphone
  const NEAR_GENERIC = new Set(['TABAC', 'PRESSE', 'PHARMACIE', 'BOULANGERIE', 'CARREFOUR', 'EXPRESS', 'CITY', 'MARKET', 'SUPER', 'BOUTIQUE', 'RESTAURANT', 'HOTEL', 'GARAGE', 'CENTRE', 'MAISON', 'AUTO', 'COLIS', 'RELAIS', 'POINT', 'SERVICE', 'SERVICES', 'LOGISTICS', 'TRANSPORT', 'GROUPE', 'GROUP', 'EUROPE', 'FRANCE', 'ALSACE']);
  function nearLines(row, a, n, n2, prep) {
    const res = [], ph = digits(row.phone);
    for (const k of Object.keys(prep)) for (const p of prep[k]) {
      const why = []; let sc = 0;
      const am = addrMatch(a, p.a);
      if (am.ok) { why.push('Adresse identique'); sc += 3; }
      else if ((am.shared >= 2 || (am.shared >= 1 && am.numSame)) && am.score >= 0.34 && !(a.num && p.a.num && a.num !== p.a.num)) { why.push('Adresse proche'); sc += 2; }
      const words = [...n].filter(t => !NEAR_GENERIC.has(t) && hasTok(p.n, t));
      if (words.length) { why.push('Mots communs : ' + words.slice(0, 4).join(', ')); sc += 1.5 * Math.min(words.length, 3); }
      else if (nameShared(new Set([...n2].filter(t => !NEAR_GENERIC.has(t))), new Set([...p.n2].filter(t => !NEAR_GENERIC.has(t))))) { why.push('Nom très proche'); sc += 1.5; }
      const pp = digits(p.r.phone); if (ph.length >= 8 && pp.length >= 8 && ph.slice(-9) === pp.slice(-9)) { why.push('Même téléphone'); sc += 2; }
      if (!why.length) continue;
      if (String(p.r.route || '').trim() === String(row.route || '').trim()) { why.push('Même route'); sc += 0.5; }
      res.push({ src: k, customer: p.r.customer, address: p.r.address, route: p.r.route, hwb: p.r.hwb || '', why, sc });
    }
    res.sort((x, y) => y.sc - x.sc);
    return res.slice(0, 8).map(x => { delete x.sc; return x; });
  }
  function checkDB(dbRows, pools) {
    // pools: { NR:[{customer,address,...}], FP:[...], OK:[...] }
    const prep = {};
    for (const k of Object.keys(pools)) prep[k] = pools[k].map(r => { const a = addrParse(r.address), n = nameParse(r.customer); return { r, a, n, n2: minus(n, a.set) }; });
    const out = [];
    for (const row of dbRows) {
      const a = addrParse(row.address), n = nameParse(row.customer), n2 = minus(n, a.set);
      const matches = [];
      for (const k of Object.keys(prep)) {
        for (const p of prep[k]) {
          const m = addrMatch(a, p.a);
          if (!m.ok) continue;
          const sh = nameShared(n2, p.n2) || (nameNear(n2, p.n2) ? 1 : 0);
          if (sh >= 1) { matches.push({ src: k, customer: p.r.customer, address: p.r.address, route: p.r.route }); break; }
        }
      }
      // même n° de compte le même jour, à la même adresse : vrai doublon (le nom peut différer : « STRASBOURG » pour BA&SH)
      const acc = String(row.acc || '').trim();
      if (!matches.length && acc) for (const k of Object.keys(prep)) {
        const p = prep[k].find(p => String(p.r.acc || '').trim() === acc && (addrMatch(a, p.a).ok || sameStreet(row.address, p.r.address)));
        if (p) { matches.push({ src: k, customer: p.r.customer, address: p.r.address, route: p.r.route, how: 'compte' }); break; }
      }
      out.push({ row, matches, near: matches.length ? [] : nearLines(row, a, n, n2, prep) });
    }
    return out;
  }

  /* ---- 4. Signataires ---- */
  const COMPANY = /\b(SAS|SARL|SA|EURL|SASU|SNC|SCI|GMBH|STE|SOCIETE|SERVICES?|MAGASIN|ACCUEIL|RECEPTION|RECEPTIONIST|CONCIERGE|PHARMACIE|MAIRIE|ECOLE|COLLEGE|LYCEE|HOTEL|BOULANGERIE|BANQUE|CABINET|AGENCE|GARAGE|ENTREPRISE|GROUPE|CLINIQUE|HOPITAL|LABORATOIRE|MAISON|LIBRAIRIE|BUREAU|DEPOT|DRIVE|TABAC|RESTAURANT|SUPERMARCHE|GARDIEN|SECRETARIAT|COMPTOIR|STANDARD|LOGISTIQUE|ASSOCIATION|MEDIATHEQUE|COMMERCE)\b/;
  const GENERIC = /^(CONTACT|NA|N A|NONE|NULL|NIL|RECORD|SIGNATURE|DESTINATAIRE|CLIENT|SAFE PLACE.*|AS AUTHORI[SZ]ED.*|AUTORISE.*|VOISIN|INCONNU|XX+|\?+)$/;
  const authIssue = remark => /^AS AUTHORI[SZ]ED BY (CONSIGNEE|SHIPPER)\b/.test(clean(remark));
  function signerIssue(remark, customer) {
    const raw = String(remark == null ? '' : remark).trim();
    if (!raw) return 'Signataire vide';
    const c = clean(raw);
    if (/^(RECEPTIONIST CONCIERGE|CONCIERGE RECEPTIONIST)$/.test(c)) return null; // mention standard du terminal : pas une signature non conforme
    if (/RECEPTION/.test(c)) return null; // v4.339 : toute mention « réception » (majuscules et accents ignorés) n'est pas une signature non conforme
    if (!/[A-Za-zÀ-ſ]/.test(raw)) return 'Valeur sans nom (« ' + raw + ' »)';
    if (/^SAFE PLACE/.test(c)) return null; // dépôt en lieu sûr : pas une anomalie
    if (GENERIC.test(c)) return 'Valeur générique';
    if (COMPANY.test(c)) {
      // « Accueil DeLucas Anna », « Amelie CATELOT Laboratoire » : un nom et un prénom restent après les mots de fonction → accepté
      const legal = /\b(SAS|SARL|SA|EURL|SASU|SNC|SCI|GMBH|STE|SOCIETE)\b/.test(c);
      const rest = c.replace(new RegExp(COMPANY.source, 'g'), ' ').split(' ').filter(w => w.length >= 3 && !/^(DES?|DU|LES?|LA|ET|CHEZ|SUR|AUX?)$/.test(w));
      if (!legal && rest.length >= 2) return null;
      return 'Ressemble à une entreprise ou une fonction';
    }
    const words = raw.split(/[\s,.;/]+/).filter(w => /[A-Za-zÀ-ſ]/.test(w));
    if (words.length <= 1) {
      const cc = clean(customer || '');
      if (cc && cc.split(' ').includes(c)) return 'Un seul mot, repris du nom du client (entreprise ?)';
      return 'Un seul mot (prénom ou nom seul)';
    }
    return null;
  }

  /* ---- Routes ---- */
  const routeBase = r => String(r || '').trim().replace(/-[AB]$/i, '');
  const routeSuffix = r => { const m = String(r || '').trim().match(/-([AB])$/i); return m ? m[1].toUpperCase() : ''; };

  /* ---- Lecture de tableaux ---- */
  // Depuis le 16/12, des exports DHL portent les noms techniques des colonnes (DataFields.…) : on les ramène aux noms habituels.
  const COLS = { 'DataFields.routeId': 'Route ID', 'DataFields.hwb': 'HWB', 'DataFields.bookingRef': 'Bkg Ref', 'DataFields.accountNumber': 'Acc No', 'DataFields.type': 'Type', 'DataFields.event': 'Event',
    'DataFields.customer': 'Customer', 'DataFields.shipper': 'Shipper', 'DataFields.address': 'Address', 'DataFields.phone': 'Phone', 'DataFields.remark': 'Remark', 'DataFields.instruction': 'Instruction',
    'DataFields.checkpointTime': 'Chkpt Time', 'DataFields.twDifference': 'TW Diff', 'DataFields.twType': 'TW Type', 'TimeWindow.tw': 'TW', 'TimeWindow.product': 'Product' };
  function toObjects(aoa) {
    const nom = c => { const t = String(c == null ? '' : c).trim(); return COLS[t] || t; };
    let h = aoa.findIndex(r => r && r.some(c => nom(c) === 'Route ID'));
    if (h < 0) return { header: [], rows: [] };
    const header = aoa[h].map(nom);
    const rows = [];
    for (let i = h + 1; i < aoa.length; i++) {
      const r = aoa[i]; if (!r || r.every(c => c == null || c === '')) continue;
      const o = {}; header.forEach((k, j) => { if (k) o[k] = r[j] == null ? '' : r[j]; });
      rows.push(o);
    }
    return { header, rows };
  }
  function parseNotes(aoa) {
    const out = []; let cur = null;
    for (const r of aoa) {
      if (!r) continue;
      const a = r[0] == null ? '' : String(r[0]).trim();
      if (/^SX\w+-[AB]$/i.test(a) && (r[1] == null || r[1] === '') && (r[2] == null || r[2] === '')) { cur = a; continue; }
      if (!cur || !a || a === 'Performed By' || a === 'No Records Found') continue;
      out.push({ route: cur, by: a, when: r[1], note: r[2] == null ? '' : String(r[2]) });
    }
    return out;
  }
  const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
  // Onglet « Route Status » : par route, type (Service Partner = entreprise, Courier = livreur DHL) et nom du Sign On
  function parsePartners(aoa) {
    const out = {}; let cur = null;
    for (const row of aoa || []) {
      const a = String(row[0] == null ? '' : row[0]).trim(), b = String(row[1] == null ? '' : row[1]).trim(), c = String(row[2] == null ? '' : row[2]).trim();
      if (/^SX\w+-[AB]$/i.test(a)) { cur = a; out[cur] = { kind: /courier/i.test(b) ? 'L' : (/partner/i.test(b) ? 'E' : ''), name: '' }; continue; }
      if (!cur || out[cur].name) continue;
      if (/^sign on$/i.test(a) && c) out[cur].name = c.split(/\s+/).filter((t, i, arr) => !(i === arr.length - 1 && arr.length > 1 && t.length >= 6 && /\d/.test(t))).join(' ');
    }
    return out;
  }
  function parseMeta(aoa, fileName) {
    let date = '', fac = '';
    for (const r of (aoa || []).slice(0, 6)) {
      if (!r) continue;
      if (r[0] === 'Date' && r[1]) { const m = String(r[1]).match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/); date = m && MON[m[2].toUpperCase()] ? String(m[1]).padStart(2, '0') + '/' + String(MON[m[2].toUpperCase()]).padStart(2, '0') + '/' + m[3] : String(r[1]); }
      if (r[0] === 'Facility' && r[1]) fac = String(r[1]);
    }
    const n = String(fileName || '');
    if (!date) { const m = n.match(/(\d{2})(\d{2})(20\d{2})/); if (m) date = m[1] + '/' + m[2] + '/' + m[3]; }
    if (!fac) { const m = n.match(/_(SX[A-Z]{2,6})_/); if (m) fac = m[1]; }
    return { date, fac };
  }
  // HWB : seulement quand il est clairement identifiable dans le texte libre (10 chiffres suivis d'un JD, ou précédés de AWB/HWB/WAYBILL)
  function idOf(ins, rem) {
    const t = String(ins || '') + ' ' + String(rem || '');
    const m = t.match(/(?:^|[^\dA-Za-z])(\d{10})(?=\s+JD\d)/i) || t.match(/\b(?:AWB|HWB|WAYBILL)\s*[:#]?\s*(\d{10})(?!\d)/i);
    return { hwb: m ? m[1] : '', jd: jdOf(t) };
  }
  const jdOf = s => { const m = String(s || '').match(/JD\d{10,}/i); return m ? m[0].toUpperCase() : ''; };

  /* ---- ODD « point relais » et dépôts en point relais ---- */
  const kOf = t => { const m = String(t || '').toUpperCase().match(/\bK\d{3,5}\b/); return m ? m[0] : ''; };
  const sxbOf = t => { const m = String(t || '').toUpperCase().match(/\bSXB-[A-Z0-9]{2,5}\b/); return m ? m[0] : ''; };
  // Instruction « ODD-1/SVPDlv/NOM DU RELAIS (Relais Colis K2193)/SXB-07I/adresse/ville/CP »
  function oddSvp(ins) {
    const p = String(ins || '').split('/').map(x => x.trim());
    if (!/^ODD/i.test(p[0] || '') || !/^SVPDlv$/i.test(p[1] || '')) return null;
    return { name: p[2] || '', sxb: sxbOf(p[3] || '') || sxbOf(ins), k: kOf(p[2] || ''), addr: p.slice(4).join(' ').trim() };
  }

  /* ---- Rapport de Debrief : horaires (onglet Route Status) et totaux par route ---- */
  const hmin = v => { if (typeof v === 'number' && v >= 0 && v < 1) return Math.round(v * 1440); const m = String(v == null ? '' : v).match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const dur = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
  function parseRouteStatus(aoa) {
    const out = {}; let cur = null;
    for (const row of aoa || []) {
      const a = String(row[0] == null ? '' : row[0]).trim();
      if (/^SX\w+-[A-Z0-9]$/i.test(a)) { cur = out[a] = { kind: /courier/i.test(row[1]) ? 'L' : (/partner/i.test(row[1]) ? 'E' : ''), ev: [] }; continue; }
      if (!cur || !a || /^event$/i.test(a)) continue;
      const t = hmin(row[1]); if (t === null) continue;
      cur.ev.push({ e: a, t, by: String(row[2] == null ? '' : row[2]).trim() });
    }
    return out;
  }
  // onglets Deliveries, Pickups, Delivery Exceptions, Pickup Exceptions : une ligne par route, une colonne par compteur
  function parseTotals(get) {
    const out = {};
    [['Deliveries', 'L'], ['Pickups', 'P'], ['Delivery Exceptions', 'DX'], ['Pickup Exceptions', 'PX']].forEach(([n, p]) => {
      const aoa = get(n); if (!aoa) return;
      const hi = aoa.findIndex(r => r && String(r[0] == null ? '' : r[0]).trim() === '' && r.slice(1).some(v => String(v == null ? '' : v).trim()));
      if (hi < 0) return;
      const head = aoa[hi].map(v => String(v == null ? '' : v).trim());
      for (const r of aoa.slice(hi + 1)) {
        const rt = String(r[0] == null ? '' : r[0]).trim(); if (!/^SX\w+-[A-Z0-9]$/i.test(rt)) continue;
        const o = out[rt] || (out[rt] = {});
        head.forEach((h, i) => { if (!i || !h) return; const v = parseInt(r[i], 10); o[p + ':' + h] = isNaN(v) ? 0 : v; });
      }
    });
    return out;
  }
  // totaux utiles d'une route (pour les journées enregistrées)
  function totSum(t) {
    if (!t) return null;
    const g = k => +t[k] || 0;
    return { liv: g('L:Completed'), ho: g('L:Handed Over'), dex: g('L:Exceptions'), nh: g('DX:NH'), ca: g('DX:CA'), nd: g('DX:ND'), pu: g('P:Completed'), pux: g('P:Exceptions'), nr: g('PX:NR'), fp: g('PX:FP'), db: g('PX:DB'), vol: g('P:Completed') + g('P:Exceptions') };
  }

  /* ---- Analyse complète ---- */
  // data: { NR, DB, FP : objets[] ; DLV (livraisons completed), PCK (ramasses completed, optionnel) ; notes : [] }
  function analyse(data, opts) {
    opts = opts || {};
    const anomalies = []; let seq = 0;
    const add = (type, o) => anomalies.push(Object.assign({ id: type + '|' + (++seq), type }, o));

    const dec = v => String(v == null ? '' : v).replace(/&apos;|&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const norm = (rows, cp) => (rows || []).filter(r => String(r['Shipper'] || r['Customer'] || r['Address'] || '').trim()).map(r => ({ route: r['Route ID'], customer: dec(r['Shipper'] || r['Customer'] || ''), address: dec(r['Address'] || ''),
      hwb: r['HWB'] || idOf(r['Instruction'], r['Remark']).hwb || idOf(r['Instruction'], r['Remark']).jd || '', ref: r['Bkg Ref'] || '', acc: String(r['Acc No'] == null ? '' : r['Acc No']).trim(), cp: cp || r['Event'] || r['Chkpt'] || '', remark: r['Remark'], phone: String(r['Phone'] == null ? '' : r['Phone']).trim(), tw: String(r['TW Diff'] == null ? '' : r['TW Diff']).trim(), ins: String(r['Instruction'] == null ? '' : r['Instruction']).trim(),
      time: String(r['Chkpt Time'] || r['Event Time'] || '').trim() }));
    const NR = norm(data.NR, 'NR'), FP = norm(data.FP, 'FP'), DB = norm(data.DB, 'DB');
    const DLV = norm(data.DLV, 'OK'), PCK = norm(data.PCK, 'OK');

    // 1. Faux DB
    const res = checkDB(DB, { NR, FP, OK: PCK });
    let dbFaux = 0;
    for (const { row, matches, near } of res) {
      if (matches.length) continue;
      dbFaux++;
      add('DB', { route: row.route, customer: row.customer, address: row.address, bordereau: row.hwb || '', hwbs: row.hwb ? [row.hwb] : [], ref: row.ref, members: [{ customer: row.customer, address: row.address, hwb: row.hwb || '', ref: row.ref || '' }], checkpoint: 'DB', comment: 'Faux DB', near: near || [] });
    }

    // 4. Signataires (livraisons completed ; ramasses completed si demandé)
    const groups = new Map();
    for (const r of DLV) {
      const isAuth = authIssue(r.remark);
      const why = isAuth ? 'Autorisation de dépôt en BAL demandé' : signerIssue(r.remark, r.customer); if (!why) continue;
      const key = [isAuth ? 'A' : 'S', clean(r.customer), clean(String(r.remark).trim())].join('|');
      if (!groups.has(key)) groups.set(key, { r, why, hwbs: [], routes: [], members: [], auth: isAuth });
      const g0 = groups.get(key); g0.members.push({ customer: r.customer, address: r.address, hwb: r.hwb || '', ref: r.ref || '' }); g0.hwbs.push(r.hwb); if (!g0.routes.includes(r.route)) g0.routes.push(r.route);
    }
    groups.forEach(g => add(g.auth ? 'AUTH' : 'SIGN', { phone: g.r.phone, members: g.members, route: g.routes.join(' / '), routes: g.routes, customer: g.r.customer, address: g.r.address,
      bordereau: [...new Set(g.hwbs.filter(Boolean))].join(', '), hwbs: [...new Set(g.hwbs.filter(Boolean))], checkpoint: 'OK', signataire: String(g.r.remark).trim() || '(vide)', comment: g.why, count: g.hwbs.length }));

    // 6. Remises en point relais (export DEL Handed Over) : autre relais que celui demandé par le client
    const HO = (data.HO || []).filter(r => String(r['Customer'] || r['Address'] || '').trim()).map(r => ({ route: r['Route ID'], customer: dec(r['Customer'] || ''), address: dec(r['Address'] || ''),
      hwb: String(r['HWB'] == null ? '' : r['HWB']).trim(), remark: String(r['Remark'] == null ? '' : r['Remark']).trim(), ins: dec(String(r['Instruction'] == null ? '' : r['Instruction']).trim()),
      phone: String(r['Phone'] == null ? '' : r['Phone']).trim(), time: String(r['Chkpt Time'] == null ? '' : r['Chkpt Time']).trim(), pro: /^(y|yes|oui|true|1)$/i.test(String(r['Proactive'] == null ? '' : r['Proactive']).trim()) }));
    const sxbN = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    for (const r of HO) {
      const m = r.remark.match(/SERVICE\s+POINT\s+([A-Za-z0-9-]+)/i), rel = m ? m[1].toUpperCase() : '';
      const at = rel ? 'déposé au ' + rel : 'déposé en relais', tail = r.pro ? ' · Proactif' : '';
      const o = { route: r.route, customer: r.customer, address: r.address, bordereau: r.hwb, hwbs: r.hwb ? [r.hwb] : [], ref: '', phone: r.phone,
        members: [{ customer: r.customer, address: r.address, hwb: r.hwb, ref: '' }], checkpoint: 'HN', count: 1, relais: rel, ins: r.ins, pro: r.pro, time: r.time };
      const p = r.ins.split('/').map(x => x.trim());
      if (!/^ODD/i.test(p[0] || '')) continue;
      const t = p[1] || '';
      if (/^SVPDlv$/i.test(t)) {
        const od = oddSvp(r.ins);
        if (od && od.sxb && rel && sxbN(od.sxb) === sxbN(rel)) continue;
        add('PRAU', Object.assign(o, { odd: od, comment: 'Relais demandé ' + ((od && od.sxb) || '?') + (od && od.name ? ' (' + od.name + ')' : '') + ' · ' + at + (od && od.sxb ? '' : ', code du relais demandé absent : à vérifier') + tail }));
        continue;
      }
    }

    // 7. Échecs de livraison (export DEL Exceptions) : une carte par échec, mentions et excuses d'office
    const DEX = (data.DEX || []).filter(r => String(r['Customer'] || r['Address'] || '').trim()).map(r => ({ route: r['Route ID'], customer: dec(r['Customer'] || ''), address: dec(r['Address'] || ''),
      hwb: String(r['HWB'] == null ? '' : r['HWB']).trim(), cp: String(r['Chkpt'] == null ? '' : r['Chkpt']).trim().toUpperCase(), time: String(r['Chkpt Time'] == null ? '' : r['Chkpt Time']).trim(),
      remark: dec(String(r['Remark'] == null ? '' : r['Remark']).trim()), ins: dec(String(r['Instruction'] == null ? '' : r['Instruction']).trim()), phone: String(r['Phone'] == null ? '' : r['Phone']).trim(),
      tw: String(r['TW'] == null ? '' : r['TW']).trim(), twd: String(r['TW Diff'] == null ? '' : r['TW Diff']).trim() }));
    const livres = new Set(DLV.map(r => String(r.hwb || '').trim()).filter(Boolean));
    const CPL = { NH: 'Absent (NH)', CA: 'Fermé (CA)', ND: 'Non livré (ND)', BA: 'Mauvaise adresse (BA)' };
    for (const r of DEX) {
      const p = r.ins.split('/').map(x => x.trim()), odd = /^ODD/i.test(p[0] || ''), t = odd ? (p[1] || '') : '';
      let dem = '';
      if ((r.cp === 'NH' || r.cp === 'CA') && odd) {
        if (/^SVPDlv$/i.test(t)) { const od = oddSvp(r.ins); dem = od && /DHL EXPRESS/i.test(od.name) ? 'retrait au dépôt DHL' : 'relais ' + ((od && od.sxb) || '?') + (od && od.name ? ' (' + od.name + ')' : ''); }
        else if (/^SigRel$/i.test(t)) dem = 'dépôt sans signature' + (p[2] ? ' (' + p[2] + ')' : '');
        else if (/^AltAdr$/i.test(t)) dem = 'livraison à une autre adresse';
        else if (/^Nghbor$/i.test(t)) dem = 'livraison chez un voisin' + (p[2] ? ' (' + p[2] + ')' : '');
      }
      const hc = r.twd && r.cp !== 'ND' ? 'créneau ' + (r.tw || '?') + ', écart ' + r.twd : '';
      const aj = r.cp === 'ND' && /BAD\s*WEATHER/i.test(r.remark);
      let exc = '';
      if (r.cp === 'ND' && /CONSIGNEE\s+REQUEST/i.test(r.remark) && odd) exc = 'demande du client (' + (t || 'ODD') + ')';
      else if (r.cp === 'ND' && /ROUTE\s+MISSORT/i.test(r.remark)) exc = 'erreur de tri du dépôt';
      else if (r.hwb && livres.has(r.hwb)) exc = 'livré plus tard le même jour';
      add('DEX', { route: r.route, customer: r.customer, address: r.address, bordereau: r.hwb, hwbs: r.hwb ? [r.hwb] : [], ref: '', phone: r.phone,
        members: [{ customer: r.customer, address: r.address, hwb: r.hwb, ref: '' }], checkpoint: r.cp, count: 1, time: r.time, remark: r.remark, ins: r.ins, tw: r.tw, twDiff: r.twd,
        dem, hc, aj, autoExc: exc, xkey: r.cp,
        comment: (CPL[r.cp] || r.cp || '?') + ' · ' + (r.remark || 'sans motif') + (dem ? ' · Demande non suivie : ' + dem : '') + (hc ? ' · Hors créneau (' + hc + ')' : '') + (aj ? ' · À justifier' : '') });
    }

    // 9. Pauses (onglet Route Status) : moins de H.pauseMin min de pause, quelle que soit la durée de la tournée (v4.434)
    const H = Object.assign({ pauseMin: 29, ampMin: 360 }, opts.hor || {});
    const RS = data.RS || {};
    if (Object.keys(RS).length) {
      const EVL = { 'Sign On': 'Prise de poste', 'Depart': 'Départ', 'On Break': 'Pause', 'Break End': 'Fin de pause', 'Arrive': 'Retour', 'Sign Off': 'Fin de service', 'Debrief': 'Debrief' };
      Object.keys(RS).forEach(route => {
        const ev = RS[route].ev.map((x, i) => Object.assign({ i }, x)).sort((p, q) => p.t - q.t || p.i - q.i);
        const deps = ev.filter(x => x.e === 'Depart');
        if (!deps.length) return;
        const tl = ev.map(x => (EVL[x.e] || x.e) + ' ' + hhmm(x.t) + (x.e === 'Debrief' && x.by ? ' (' + x.by + ')' : '')).join(' · ');
        const brk = []; let open = null;
        ev.forEach(x => { if (/^on break$/i.test(x.e)) { if (open === null) open = x.t; } else if (/^break end$/i.test(x.e) && open !== null) { brk.push([open, x.t]); open = null; } });
        const pause = brk.reduce((n, b) => n + b[1] - b[0], 0);
        const arrs = ev.filter(x => x.e === 'Arrive');
        const son = ev.find(x => x.e === 'Sign On'), t0 = son ? son.t : deps[0].t, t1 = ev[ev.length - 1].t, amp = t1 - t0;
        const d0 = deps[0].t, a1 = arrs.length ? arrs[arrs.length - 1].t : null, tour = a1 !== null ? a1 - d0 : null;
        const hor = (code, comment, detail) => add('HOR', { route, customer: '', address: '', bordereau: '', hwbs: [], ref: '', checkpoint: '', count: 1, xkey: code, comment, detail, tl, pause, amp, tour });
        if (pause < H.pauseMin) hor('PMIN', pause ? 'Pause de ' + pause + ' min' : 'Aucune pause déclarée', 'Moins de ' + H.pauseMin + ' min de pause pour ' + dur(amp) + ' de présence (' + hhmm(t0) + ' – ' + hhmm(t1) + ')' + (open !== null ? ' ; pause commencée à ' + hhmm(open) + ' et jamais fermée' : ''));
      });
    }

    // 3. Route en /A : une seule anomalie par route
    const ra = new Map();
    for (const r of [].concat(NR, DB, FP, DLV, PCK)) {
      if (routeSuffix(r.route) !== 'A') continue;
      if (!ra.has(r.route)) ra.set(r.route, []);
      ra.get(r.route).push({ customer: r.customer, address: r.address, hwb: r.hwb, cp: r.cp });
    }
    ra.forEach((items, route) => {
      const stops = new Set(items.map(i => i.customer + '|' + i.address)).size;
      add('ROUTEA', { route, customer: '', address: '', bordereau: '', hwbs: [], checkpoint: [...new Set(items.map(i => i.cp))].join(' / '),
        comment: 'Route en /A', stops, parcels: items.length, count: items.length, items });
    });

    // Hors TW : écart « TW Diff » (HH:MM, signé) des Not Ready et Futile Pickup ; le seuil d'affichage se choisit dans la page
    for (const r of NR.concat(FP)) {
      const m = String(r.tw).match(/^([+-])?\s*(\d{1,3}):(\d{2})$/); if (!m) continue;
      const min = parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
      add('TW', { route: r.route, customer: r.customer, address: r.address, bordereau: '', hwbs: [], ref: r.ref, checkpoint: r.cp, twDiff: String(r.tw).trim(), twMin: min, xkey: r.cp + '|' + r.tw + '|' + r.ref, comment: 'Hors TW (' + String(r.tw).trim() + ')' });
    }
    // Géoloc KO : tous les NR et FP (regroupés ensuite par la passe commune)
    for (const r of NR.concat(FP)) add('GEO', { route: r.route, customer: r.customer, address: r.address, bordereau: '', hwbs: [], ref: r.ref, members: [{ customer: r.customer, address: r.address, hwb: '', ref: r.ref || '', cp: r.cp }], checkpoint: r.cp, cpc: { [r.cp]: 1 }, count: 1, comment: 'Géoloc KO' });

    // Regroupement dans une même route : même client et même adresse, ou même adresse et client presque identique (HEPPNER / HEPPNER HOERDT)
    const mergeType = (type, opts) => {
      const out = [], absorbed = new Set();
      for (const a of anomalies) {
        if (a.type !== type) continue;
        a._pa = addrParse(a.address); a._n = minus(nameParse(a.customer), a._pa.set);
        const g = out.find(x => x.route === a.route && (!opts.sig || x.signataire === a.signataire) && (!opts.cmt || x.comment === a.comment) && (
          (addrMatch(x._pa, a._pa).ok && (clean(x.customer) === clean(a.customer) || nameShared(x._n, a._n) >= 1)) ||
          (opts.sameName && clean(x.customer) === clean(a.customer))));
        if (!g) { a.names = [a.customer]; a.merged = 1; out.push(a); continue; }
        absorbed.add(a.id); g.merged++;
        if (!g.names.some(n => clean(n) === clean(a.customer))) g.names.push(a.customer);
        if (a.customer.length < g.customer.length) { g.customer = a.customer; g._n = a._n; }
        g.count = (g.count || 1) + (a.count || 1);
        g.members = (g.members || []).concat(a.members || []);
        if (a.near && a.near.length) g.near = (g.near || []).concat(a.near).slice(0, 10);
        for (const h of a.hwbs || []) if (!g.hwbs.includes(h)) g.hwbs.push(h);
        if (type === 'SIGN' || type === 'AUTH' || /^PR(SD|AU|MD)$/.test(type) || type === 'DEX') g.bordereau = g.hwbs.join(', ');
        if (a.cpc) for (const c of Object.keys(a.cpc)) g.cpc[c] = (g.cpc[c] || 0) + a.cpc[c];
      }
      for (let i = anomalies.length - 1; i >= 0; i--) if (absorbed.has(anomalies[i].id)) anomalies.splice(i, 1);
      out.forEach(a => { delete a._pa; delete a._n; });
    };
    mergeType('DB', {}); mergeType('SIGN', { sig: true }); mergeType('AUTH', { sig: true }); mergeType('GEO', { sameName: true });
    mergeType('PRAU', { sameName: true, cmt: true }); mergeType('DEX', { sameName: true, cmt: true });
    anomalies.filter(a => a.type === 'GEO').forEach(a => { a.checkpoint = Object.keys(a.cpc).join(' / '); a.cpsText = Object.keys(a.cpc).map(c => c + (a.cpc[c] > 1 ? ' ×' + a.cpc[c] : '')).join(' · '); });
    anomalies.forEach(a => { a.routeLabel = a.routes ? [...new Set(a.routes.map(routeBase))].join(', ') : routeBase(a.route); });
    const notes = (data.notes || []).map(n => Object.assign({}, n, { routeLabel: routeBase(n.route) }));
    return { anomalies, notes, stats: { NR: NR.length, DB: DB.length, FP: FP.length, DLV: DLV.length, PCK: PCK.length, HO: HO.length, DEX: DEX.length, dbFaux, dbTrue: DB.length - dbFaux }, dbDetail: res };
  }

  /* ---- Fichier LB : prénom du livreur en face de chaque route ----
     On prend la dernière feuille (la plus récente) qui a les colonnes « Nom » et « Route » ; la mise en page et le nombre de lignes peuvent changer. */
  function lbDate(v) {
    if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
    if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    const m = String(v == null ? '' : v).match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
    return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
  }
  function parseLivreurs(names, aoaOf) {
    for (let i = (names || []).length - 1; i >= 0; i--) {
      let a; try { a = aoaOf(names[i]) || []; } catch (e) { continue; }
      let hr = -1, cn = -1, cr = -1, date = '';
      for (let r = 0; r < Math.min(a.length, 40) && hr < 0; r++) {
        const row = a[r] || [], up = row.map(v => clean(v));
        const d = up.indexOf('DATE'); if (d >= 0 && !date) for (let j = d + 1; j < row.length && !date; j++) date = lbDate(row[j]);
        const n = up.indexOf('NOM'), ro = up.indexOf('ROUTE');
        if (n >= 0 && ro >= 0) { hr = r; cn = n; cr = ro; }
      }
      if (hr < 0) continue;
      const routes = {};
      for (let r = hr + 1; r < a.length; r++) {
        const row = a[r] || [];
        const m = String(row[cr] == null ? '' : row[cr]).toUpperCase().replace(/\s+/g, '').match(/^([A-Z]{2}[A-Z0-9]{2})(?:-[A-Z0-9])?$/);
        const nom = String(row[cn] == null ? '' : row[cn]).replace(/\s+/g, ' ').trim();
        if (!m || !nom) continue;
        routes[m[1]] = routes[m[1]] && routes[m[1]] !== nom ? routes[m[1]] + ' / ' + nom : nom;
      }
      if (Object.keys(routes).length) return { feuille: String(names[i]), date, routes };
    }
    return null;
  }

  return { analyse, toObjects, parseNotes, parsePartners, parseRouteStatus, parseTotals, totSum, hmin, hhmm, parseMeta, parseLivreurs, authIssue, addrParse, addrMatch, nameParse, signerIssue, routeBase, routeSuffix, clean };
})();



const DBF = (() => {
'use strict';
const CSS = "/* Debrief > Analyse : même habillage que le reste de Watson (variables, .s .p .card .grid .tag .modal .sheet .seg2 viennent de l'application) */\n.dbfhost{display:block;--dbo:255,138,31}\n.dbf-off{background:#fff;color:#1a1a1a;text-align:left}\n.dbf-off table{background:#fff!important;border-radius:0!important;overflow:visible!important;width:auto}\n.dbf-off tr:hover td{background:transparent!important}\n.dbf .mu{color:var(--mut);font-size:var(--fs);font-weight:400}\n.dbf .dbf-tools{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-bottom:12px}\n.dbf .dbf-tools .seg2,.dbf .dbf-r{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n.dbf select,.dbf .seuils input{width:auto}\n.dbf .dbf-r label{margin:0}\n.dbf .dbf-r select{padding:9px 12px}\n.dbf .stk{position:sticky;top:0;z-index:6}\n.dbf .cubes{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;padding:2px 0 12px;background:var(--panel)}\n.dbf .cube{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;overflow:hidden;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:9px 14px 9px 18px;color:var(--ink);font:inherit;cursor:pointer;transition:transform .22s var(--ease),border-color .22s,background .22s,box-shadow .22s}\n.dbf .cube:before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--rail)}\n.dbf .cube:hover{transform:translateY(-3px);border-color:var(--bd2);background:var(--hov);box-shadow:0 10px 26px rgba(0,0,0,.28)}\n.dbf .cube .l{font-size:var(--fs);color:var(--mut);line-height:1.25}\n.dbf .cube .n{font:700 var(--fs-t) var(--disp);color:var(--hi)}\n.dbf .cube.ok{--rail:var(--green)}.dbf .cube.wn{--rail:rgb(var(--dbo))}.dbf .cube.ko{--rail:var(--red)}.dbf .cube.dbnt{--rail:var(--blue)}\n@media (min-width:701px){.dbf .cubes{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(74px,1fr);gap:6px;padding:4px 0 8px;overflow-x:auto}.dbf .cube{flex-wrap:wrap;align-content:center;column-gap:4px;row-gap:0;min-width:0;border-radius:10px;padding:5px 7px 5px 10px}.dbf .cube:before{width:4px}.dbf .cube .l{flex:1 1 0;min-width:min-content;font-size:calc(var(--fs) - 2px);line-height:1.15}.dbf .cube .n{font-size:calc(var(--fs-t) * .72);line-height:1.15}}\n#dbfBar{container-type:inline-size}\n@media (min-width:701px){@container (max-width:999px){.dbf .cubes{grid-auto-columns:minmax(64px,1fr);gap:4px}.dbf .cube{flex-direction:column;flex-wrap:nowrap;align-items:flex-start;justify-content:space-between;padding:5px 3px 5px 8px}.dbf .cube:before{width:3px}.dbf .cube .l{flex:0 0 auto;font-size:11px}}}\n.dbf .zone{margin:0 0 20px;scroll-margin-top:90px}\n.dbf .zh{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}\n.dbf .zh h2{display:flex;align-items:center;gap:9px;margin:0;font:700 var(--fs-t)/1.2 var(--disp);color:var(--hi)}\n.dbf .tb{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n.dbf .dbic{display:inline-grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;background:rgba(var(--dbo),.16);color:rgb(var(--dbo))}\n.dbf svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}\n.dbf .dbic svg{width:19px;height:19px}\n.dbf .panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;min-width:0}\n.dbf .empty{padding:18px 0}\n.dbf .banner{border:1px solid var(--line);border-left:6px solid var(--blue);border-radius:10px;background:var(--panel);padding:10px 14px;margin:0 0 10px;font-size:var(--fs)}\n.dbf .banner.bad{border-left-color:var(--red)}.dbf .banner.ok{border-left-color:var(--green)}.dbf .banner.wn,.dbf .partial{border-left-color:rgb(var(--dbo))}\n.dbf .partial{border:1px solid var(--line);border-left:6px solid rgb(var(--dbo));border-radius:10px;padding:8px 14px;margin:0 0 10px;font-size:var(--fs);color:var(--mut)}\n.dbf .drop{border:1.5px dashed var(--bd3);border-radius:14px;background:var(--panel);padding:18px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;transition:border-color .18s,background .18s}\n.dbf .drop p{margin:0}.dbf .drop.over{border-color:var(--blue);background:var(--hov)}\n.dbf .ftiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin-top:12px}\n.dbf .ftiles .card{flex-direction:row;align-items:center;justify-content:space-between;gap:10px;cursor:default;--rail:var(--line)}\n.dbf .ftiles .card.on{--rail:var(--green)}\n.dbf .ftiles .dbok{width:24px;height:24px;color:var(--green);stroke-width:3}\n.dbf .filelist{list-style:none;padding:0;margin:12px 0 0}\n.dbf .filelist li{display:flex;flex-wrap:wrap;gap:10px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px}\n.dbf .filelist .fn{flex:1;min-width:180px}\n.dbf .card{--rail:rgb(var(--dbo));gap:3px}\n.dbf .card.s-conf{--rail:var(--red)}.dbf .card.s-chk{--rail:#e8b30c}.dbf .card.green{--rail:var(--green)}.dbf .card.red{--rail:var(--red)}.dbf .card.blue{--rail:var(--blue)}\n.dbf .card.excused{--rail:var(--line);opacity:.62}.dbf .card.excused:hover{opacity:.9}\n.dbf .card.still{cursor:default}.dbf .card.still:hover{transform:none}\n.dbf .card .name{white-space:normal;overflow-wrap:anywhere}\n.dbf .card .rcat span,.card.dbfc .rcat span{color:#fff;opacity:.95}\n.dbf .card.excused .rcat span{color:var(--ink)}\n.dbf .card .r2{flex-wrap:wrap;gap:6px;margin-top:6px}\n.dbf .card .m{margin:0}\n.dbf .grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr))}\n.dbf .tag,.dbfm .tag{display:inline-flex;align-items:center;gap:5px}\n.dbf .tag.wn,.dbfm .tag.wn{background:rgba(255,150,60,.2);color:#ffb27a}\nhtml[data-theme=light] .dbf .tag.wn,html[data-theme=light] .dbfm .tag.wn{color:#B45309}\n.dbf .nbtn{cursor:pointer}.dbf .nbtn.g{color:var(--green);border-color:var(--green)}\n.dbf .nbtn svg{width:15px;height:15px}\n.dbf .usernote{align-self:flex-start;max-width:100%;border-radius:10px;padding:4px 11px;background:rgba(var(--dbo),.14);border:1px solid rgba(var(--dbo),.38);font-size:var(--fs);overflow-wrap:anywhere}\n.dbf .mono{font-variant-numeric:tabular-nums}\n.dbf a.hl,.dbfm a.hl{color:#9cc3ff;font-weight:700;text-decoration:none}.dbf a.hl:hover,.dbfm a.hl:hover{text-decoration:underline}\nhtml[data-theme=light] .dbf a.hl,html[data-theme=light] .dbfm a.hl{color:#1D5FC4}\n.dbf .rn{border-top:1px solid var(--hair);padding:7px 0}.dbf .rn:first-of-type{border-top:0}\n.dbf .tw{overflow-x:auto;border:1px solid var(--line);border-radius:14px}\n.dbf .tw table{background:var(--panel)}\n.dbf td,.dbf th{padding:9px 12px;font-size:var(--fs);vertical-align:top}\n.dbf th{color:var(--mut)}\n.dbf .rh{font:700 var(--fs-b) var(--disp);color:var(--hi);margin:16px 0 8px}\n.dbf .rtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-bottom:16px}\n.dbf .rtiles .card{cursor:default;gap:6px}.dbf .rtiles .card.on{--rail:var(--blue);border-color:var(--blue)}\n.dbf .rsec{display:flex;align-items:center;gap:9px;margin:20px 0 6px;font:700 var(--fs-b) var(--disp)}\n.dbf .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:18px}\n.dbf .kpi{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:2px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px 14px 10px 20px;transition:transform .22s var(--ease),border-color .22s,box-shadow .22s}\n.dbf .kpi:before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:6px;background:rgb(var(--dbo))}\n.dbf .kpi:hover{transform:translateY(-3px);border-color:var(--bd2);box-shadow:0 10px 26px rgba(0,0,0,.28)}\n.dbf .kpi b{font:700 26px/1.15 var(--disp);color:var(--hi)}.dbf .kpi.off{opacity:.65}.dbf .kpi.off:before{background:var(--line)}\n.dbf .kl{font-size:var(--fs);color:var(--mut);font-weight:700}\n.dbf .kd{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--mut)}\n.dbf .dbdl{font-weight:700;white-space:nowrap;font-size:13px}.dbf .dbdl.ko{color:var(--red)}.dbf .dbdl.ok{color:var(--green)}.dbf .dbdl.dbnt{color:var(--mut)}\n.dbf .actl{margin:0;padding:0;list-style:none}.dbf .actl li{padding:8px 0;border-top:1px solid var(--hair)}.dbf .actl li:first-child{border-top:0}\n.dbf .lk{font:inherit;font-weight:700;color:var(--ink);background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-decoration-color:rgb(var(--dbo));text-underline-offset:3px}\n.dbf .chart{display:block;width:100%;max-width:820px;height:auto}\n.dbf .chart text{fill:var(--mut);stroke:none;font-size:12px}.dbf .chart text.v{fill:var(--hi);font-weight:700}\n.dbf .chart .gl{stroke:var(--line);stroke-width:1}.dbf .chart .ln{fill:none;stroke:rgb(var(--dbo));stroke-width:2.5}.dbf .chart .pt{fill:rgb(var(--dbo));stroke:none}\n.dbf .split{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start}\n.dbf tr.pick{cursor:pointer}.dbf tr.sel td{background:rgba(58,140,255,.16)}\n.dbf .score{display:inline-block;min-width:36px;text-align:center;font-weight:700;border-radius:8px;padding:1px 7px;background:rgba(62,207,142,.18);color:var(--green)}\n.dbf .score.s2{background:rgba(255,150,60,.2);color:#ff9f43}.dbf .score.s3{background:rgba(255,80,80,.2);color:var(--red)}\n.dbf .seuils{display:grid;gap:8px;max-width:680px}.dbf .seuils label{display:flex;justify-content:space-between;gap:12px;align-items:center;margin:0;color:var(--ink)}.dbf .seuils input{width:96px;flex:none}\n.dbf .expl{margin:0 0 8px;padding-left:18px}\n.dbfm .sheet.xw .mgrid{display:grid;grid-template-columns:minmax(0,1fr) 290px;gap:18px}\n.dbfm .det{grid-template-columns:130px 1fr}\n.dbfm textarea{min-height:84px;resize:vertical}\n.dbfm .nbox{border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px;background:var(--bg)}.dbfm .nbox.g{border-color:var(--green)}\n.dbfm .mu{color:var(--mut);font-size:var(--fs)}\n.dbfm .tw{overflow:auto;border:1px solid var(--line);border-radius:10px}.dbfm td,.dbfm th{padding:7px 10px;font-size:var(--fs)}\n.dbfm .cma{flex-wrap:wrap;margin-top:16px}\n.dbfm .sheet .cma .s.dg,.dbfm .sheet .cma .s.dr,.dbfm .sheet .cma .s.do{border:0!important;color:#fff!important}\n.dbfm .sheet .cma .s.dg{background:#1c8f4e!important}.dbfm .sheet .cma .s.dg:hover{background:#167a41!important}\n.dbfm .sheet .cma .s.dr{background:#c4141d!important}.dbfm .sheet .cma .s.dr:hover{background:#a80f17!important}\n.dbfm .sheet .cma .s.do{background:#c97700!important}.dbfm .sheet .cma .s.do:hover{background:#aa6400!important}\n.dbfm .rrow{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--hair)}\n.dbfm .chkl{display:flex;gap:9px;align-items:flex-start;margin:8px 0 0;color:var(--ink)}.dbfm .chkl input{width:20px;height:20px;padding:0;flex:none}\n.dbfm .banner{border:1px solid var(--line);border-left:6px solid rgb(255,138,31);border-radius:10px;padding:9px 13px;margin-top:10px;font-size:var(--fs)}\n.dbfm .status{margin-top:8px;font-size:var(--fs);color:var(--mut)}\n@media (max-width:980px){.dbf .split{grid-template-columns:minmax(0,1fr)}}\n@media (max-width:700px){.dbfm .sheet.xw .mgrid{grid-template-columns:minmax(0,1fr)}.dbf .cubes{grid-template-columns:repeat(3,minmax(0,1fr))}.dbf .cube{flex-direction:column;align-items:flex-start;gap:0;padding:7px 8px 7px 13px}.dbf .stk{position:static}}\n.dbf .seg{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}\n.dbf .rfilt{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:0 0 12px}.dbf .rsel{position:relative}.dbf .rsel-m{display:none;position:absolute;left:0;top:calc(100% + 4px);z-index:30;min-width:300px;max-width:calc(100vw - 40px);max-height:min(480px,60vh);overflow:auto;padding:6px;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 14px 34px rgba(0,0,0,.3)}.dbf .rfilt.on .rsel-m{display:block}.dbf .rsel-m label{display:flex;gap:10px;align-items:center;margin:0;padding:7px 8px;border-radius:7px;cursor:pointer;color:var(--ink)}.dbf .rsel-m input{width:auto;flex:none;margin:0}.dbf .rsel-f .s{white-space:nowrap}.dbf .rsel-m label:hover{background:var(--hov)}.dbf .rsel-m label .mu{margin-left:auto}.dbf .rsel-f{display:flex;gap:6px;position:sticky;bottom:-6px;margin:6px -6px -6px;padding:8px;background:var(--panel);border-top:1px solid var(--line)}.dbf .rsel-f .s{flex:1}\n.dbf .card .qa{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.dbf .card .qa .s{flex:1 1 auto;border:0!important;color:#fff!important;min-height:34px}\n.dbf .card .qa .s.dg{background:#1c8f4e!important}.dbf .card .qa .s.dg:hover{background:#167a41!important}.dbf .card .qa .s.dr{background:#c4141d!important}.dbf .card .qa .s.dr:hover{background:#a80f17!important}\n.dbf .card .qa .s.on{box-shadow:0 0 0 2px var(--panel),0 0 0 4px currentColor!important}\n\n/* v4.285 : routes plus grandes */\n.dbfhost .card .rcat{width:40px}.dbfhost .card .rcat span{font-size:14px;width:2.4em}.dbfhost .card.hascat{padding-left:54px}.dbfhost .card.hascat:before{width:40px}.dbfhost .card.hascat:hover:before{width:43px}html[data-dense=\"1\"] .dbfhost .card.hascat{padding-left:50px}html[data-ultra=\"1\"] .dbfhost .card.hascat{padding-left:46px}\n\n/* v4.299 : barre du haut regroupée (onglets + journée, puis barre d'actions) */\n.dbf .dbf-act{flex:1 1 100%;width:100%;box-sizing:border-box}\n.dbf .dbf-day{display:flex;align-items:center;gap:8px}\n.dbf .dbf-day .dbf-dlab{display:inline-flex;align-items:center;gap:6px;margin:0;color:var(--mut);font-size:var(--fs)}\n.dbf .dbf-day #daySel{display:inline-flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;min-width:200px;white-space:nowrap}\n.dbf .dbf-day .dbf-chev{color:var(--mut)}\n#overlayCal .sheet{width:94vw;max-width:340px}\n.dbfm .cal-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}\n.dbfm .cal-head b{flex:1;text-align:center;text-transform:capitalize}\n.dbfm .dpg button.has{background:var(--raised);font-weight:800;color:var(--ink);position:relative}\n.dbfm .dpg button.has::after{content:\"\";position:absolute;left:50%;bottom:3px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:var(--green)}\n.dbfm .dpg button.on{background:var(--blue);color:#fff}\n.dbfm .dpg button.on::after{background:#fff}\n.dbfm .dpg button:disabled{opacity:.32;cursor:default;background:transparent}\n.dbfm .cal-foot button{white-space:nowrap}\n.dbfm .cal-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px}\n.dbfm .cal-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--green);margin-right:6px}\n.dbf .bi{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}\n.dbf .dbf-act{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px 14px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:8px 10px 8px 14px;margin:0 0 12px}\n.dbf .dbf-left{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;min-width:0}.dbf .dbf-info{display:flex;align-items:center;gap:11px;min-width:0;flex:1 1 180px}\n.dbf .dbf-info>span:last-child{min-width:0}\n.dbf .dbf-info b{display:block;font-size:var(--fs);color:var(--hi);font-weight:700}\n.dbf .dbf-info small{display:block;color:var(--mut);font-size:calc(var(--fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dbf .dbf-info .dot{width:10px;height:10px;border-radius:50%;background:var(--mut);flex:none;box-shadow:0 0 0 4px rgba(127,127,127,.16)}\n.dbf .dbf-info .dot.ok{background:var(--green);box-shadow:0 0 0 4px rgba(47,179,107,.18)}\n.dbf .dbf-info .dot.wn{background:rgb(var(--dbo));box-shadow:0 0 0 4px rgba(var(--dbo),.22)}\n.dbf .dbf-view{display:inline-flex;gap:4px;justify-self:center}\n.dbf .dbf-view button,.dbf .dbf-btns>button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}\n.dbf .dbf-btns{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap}\n.dbf .dbf-btns>button[aria-pressed=\"true\"]{border-color:var(--blue)}\n.dbf .dbf-more{position:relative}\n.dbf .dbf-more .dbf-mb{display:inline-flex;align-items:center;justify-content:center;padding:8px 11px;min-width:40px}\n.dbf .dbf-more .dbf-mb .bi{width:18px;height:18px}\n.dbf .dbf-more .dbf-menu{display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:30;min-width:250px;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 14px 34px rgba(0,0,0,.3);padding:6px}\n.dbf .dbf-more.on .dbf-menu{display:block;animation:dbfMn .14s ease}\n#dbfHead button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}#dbfHead .bi{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}#dbfHead button[aria-pressed=\"true\"]{border-color:var(--blue)}\n.dbfm#overlay .dbfm .cma .dbfm .mgrid.go{animation:dbfGo .22s ease}@keyframes dbfGo{from{opacity:0;transform:translateX(14px)}}\n@keyframes dbfMn{from{opacity:0;transform:translateY(-4px)}}\n.dbf .dbf-menu button{display:flex;width:100%;align-items:center;gap:10px;background:none;border:0;border-radius:8px;padding:9px 10px;color:var(--ink);font:inherit;font-size:var(--fs);text-align:left;cursor:pointer}\n.dbf .dbf-menu button:hover{background:var(--hov)}\n.dbf .dbf-menu button.dg{color:var(--red)}\n@media (max-width:1080px){.dbf .dbf-act{grid-template-columns:1fr auto}.dbf .dbf-btns{grid-column:1/-1;justify-content:flex-start}}\n@media (max-width:640px){.dbf .dbf-act{grid-template-columns:1fr}.dbf .dbf-view{justify-self:start}}\n/* v4.299 : fenêtre d'une anomalie plus large */\n.dbfm#overlay .sheet{max-width:1180px;width:96vw}\n.dbfm#overlay .sheet.xw .mgrid{grid-template-columns:minmax(0,1fr) 360px;gap:22px}\n.dbfm#overlay .det{grid-template-columns:180px 1fr}\n.dbfm#overlay .tw{max-height:380px!important}\n.dbfm#overlay textarea{min-height:90px}\n@media (max-width:760px){.dbfm#overlay .sheet.xw .mgrid{grid-template-columns:minmax(0,1fr)}.dbfm#overlay .det{grid-template-columns:120px 1fr}}\n\n.dbfm .sheet.geo{max-width:1040px;width:96vw}\n.dbfm .groute{border:1px solid var(--line);border-radius:12px;margin-top:8px;overflow:hidden}\n.dbfm .ghead{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;width:100%;padding:11px 14px;background:var(--panel);border:0;color:var(--ink);font:inherit;text-align:left;cursor:pointer}\n.dbfm .ghead:hover{background:var(--hov)}\n.dbfm .ghead b{min-width:72px;color:var(--hi)}\n.dbfm .gtags{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}\n.dbfm .gbody{padding:10px 14px 14px;border-top:1px solid var(--line)}\n.dbfm .gsub{margin:12px 0 6px}\n.dbfm .glist{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:start;margin-top:8px}\n.dbfm .glist .groute{margin-top:0;min-width:0}\n.dbfm .glist .groute.on{grid-column:1/-1}\n.dbfm .glist .groute.got{border-left:4px solid var(--green)}\n.dbfm .glist .ghead{flex-wrap:nowrap;justify-content:space-between;gap:6px;padding:11px 10px}\n.dbfm .glist .ghead b{min-width:0;white-space:nowrap}\n.dbfm .gn{font-weight:800;font-size:16px}\n.dbfm tr[data-gid]{cursor:pointer}\n.dbfm tr[data-gid]:hover td{background:var(--hov)}\n.dbfm #g-body .banner{margin:8px 0 0}\n.dbfm #g-body .banner.wn{border-left-color:rgb(255,138,31)}\n";
var LS='watson.dbf.decisions'+(window.ME&&ME.agence&&ME.agence!=='ag0001'?'.'+ME.agence:'');
var TG={ko:'u',ok:'ok',wn:'wn',nt:'',cp:'go'}, lastA=null, host=null, root=null, lhost=null, layer=null, mode='import', dayDate='', daySt={}, stash=null;
var PRX={}, PRXF=null, PRPH={};
var LIV=null, IDX=null, SET={}, idxBusy=false, tab='anom', headEl=null, saveT=null, TOUT=false, ANCIEN=0;   /* v4.438 : 3 mois à l'ouverture */
function idxReq(){ return TOUT?{tout:true}:{}; }
var $=function(s){ if(s.charAt(0)==='#'){ var p=s.split(' '), e=document.getElementById(p[0].slice(1))||root.querySelector(p[0])||(layer&&layer.querySelector(p[0])); return p.length>1&&e?e.querySelector(p.slice(1).join(' ')):e; } return root.querySelector(s)||(layer&&layer.querySelector(s)); };
var libs={};
function script(src){return libs[src]||(libs[src]=new Promise(function(ok,ko){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){delete libs[src];ko(new Error('bibliothèque non chargée (connexion bloquée ?)'));};document.head.appendChild(s);}));}
function loadXlsx(){return window.XLSX?Promise.resolve():chargeExt('xlsx');}
function loadPdf(){return (window.jspdf?Promise.resolve():chargeExt('jspdf')).then(function(){ return window.jspdf.jsPDF.API.autoTable?null:chargeExt('table'); });}
function dlBlob(name,blob){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1500);}
var store={}; try{store=JSON.parse(localStorage.getItem(LS)||'{}')||{};}catch(e){store={};}
/* v4.338 : les décisions de l'écran d'import (confirmé, excusé, à vérifier, commentaire) ne valent que pour une journée.
   Elles repartent de zéro quand le jour change (date du poste) ou quand on charge les fichiers d'une autre journée (date du rapport).
   Les « Toujours excusés » (rules) ne sont pas concernés : ils sont enregistrés à part et restent. */
var LSD=LS+'.jour', dsj={}; try{dsj=JSON.parse(localStorage.getItem(LSD)||'{}')||{};}catch(e){dsj={};}
function todayIso(){var d=new Date(),p=function(n){return (n<10?'0':'')+n;};return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
function newDay(rep){
  var j=todayIso(), cut=false;
  if(dsj.j!==j){ cut=true; dsj.r=''; }
  else if(rep&&dsj.r&&dsj.r!==rep){ cut=true; }
  if(cut&&Object.keys(store).length){ store={}; try{localStorage.setItem(LS,'{}');}catch(e){} }
  dsj.j=j; if(rep) dsj.r=rep;
  try{localStorage.setItem(LSD,JSON.stringify(dsj));}catch(e){}
  return cut;
}
newDay('');
var rules={};
function saveRules(ajout,retrait){ var snap=JSON.parse(JSON.stringify(rules)); var p={cle:'regles',valeur:snap,ajout:ajout||{},retrait:retrait||[]}; enqueue(function(){ return api('dbf_cfg_save',p); }, function(e){ if(typeof netErr==='function'&&netErr(e)) return; api('dbf_index',idxReq()).then(function(x){ if(x&&!x._same){ useIdx(x); render(); } },function(){}); }, 'dbf'); if(mode==='day') saveDay(true); }
/* statut effectif : décision explicite > règle « toujours excuser » */
function dec(a){
  var d=mode==='day'?(a.d&&!a.d.auto?a.d:{comment:a.d&&a.d.comment}):(store[keyOf(a)]||{});
  if(d.status) return d;
  if(hasRule(a)||a.autoExc||prxOf(a)) return {status:'excused',auto:true,comment:d.comment};
  return d;
}

var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
var DIC={
 gear:'<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
 up:'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
 dup:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
 pen:'<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>',
 rte:'<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
 note:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
 fnh:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><circle cx="12" cy="16.6" r=".7"/>',
 pin:'<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
 odd:'<path d="M4 12h11"/><path d="M11 7l5 5-5 5"/><path d="M20 5v14"/>',
 box:'<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
 boxx:'<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M9 10l6 6M15 10l-6 6"/>',
 home:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 13l4 4M14 13l-4 4"/>',
 save:'<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
 files:'<path d="M4 5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M12 9v6M9 12h6"/>',
 xls:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 12l6 6M15 12l-6 6"/>',
 more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
 ok:'<path d="M4 12.5l5 5L20 6.5"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
 undo:'<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
 doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
 bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 ecran:'<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
 stats:'<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V7M18 17v-8"/>',
 news:'<path d="M3 10v4h3l9 5V5L6 10z"/><path d="M18.500 9a4 4 0 0 1 0 6"/><path d="M7 14l1 6h3l-1-4.500"/>',
 team:'<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0"/><path d="M16 4.500a3.500 3.500 0 0 1 0 7M18 14a6 6 0 0 1 3.500 6"/>'
};
var dico=function(n,s){return '<span class="dbic'+(s?' '+s:'')+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+DIC[n]+'</svg></span>';};

var KINDS={NR:'NR',DB:'DB',FP:'FP',PCK:'PU Completed',DLV:'DEL Completed',HO:'DEL Handed Over',DEX:'DEL Exceptions',DEBRIEF:'Rapport de Debrief',MP:'MP (ignoré)',UNK:'À préciser'};
var SECTIONS=[
 {type:'DB',ic:'dup',title:'Faux DB',desc:'Aucune ligne du même client (nom et adresse) dans les NR, FP ou PU Completed.',cols:['route','customer','address','why','cmt','st']},
 {type:'SIGN',ic:'pen',title:'Signature NC',desc:'Colonne Remark des Completed : prénom seul, entreprise, fonction, « Contact », « ... ». Les mentions contenant « réception » sont ignorées.',cols:['route','customer','bord','sig','why','cmt','st']},
 {type:'AUTH',ic:'mail',title:'Dépôt BAL',desc:'Livraisons dont la mention est « AS AUTHORISED BY CONSIGNEE » ou « AS AUTHORISED BY SHIPPER ».',cols:['route','customer','phone','bord','cmt','st']},
 {type:'TW',ic:'clock',title:'Hors TW',desc:'',cols:['route','customer','address','cp','tw','cmt','st']},
 {type:'GEO',ic:'pin',title:'Géoloc KO',desc:'',cols:['route','customer','address','cp','cmt','st']},
 {type:'FNH',ic:'fnh',title:'Faux NH',desc:'NH avec une mauvaise géolocalisation, suivi d\'un dépôt en relais (HN).',cols:['route','customer','address','bord','nhhn','gap','dnh','cmt','st']},
{type:'PRAU',ic:'odd',title:'Autre relais',desc:'Le client avait demandé un point relais, le colis a été remis dans un autre.',cols:['route','customer','address','bord','why','cmt','st']},
 {type:'DEX',ic:'home',title:'Échecs de livraison',desc:'Une carte par échec de livraison (NH, CA, ND, BA...)',cols:['route','customer','address','cp','bord','why','cmt','st']},
 {type:'HOR',ic:'clock',title:'Pauses',desc:'Moins de 29 min de pause.',cols:['route','why','det','cmt','st']},
 {type:'ROUTEA',ic:'rte',title:'Route en /A',desc:'Une ligne par route dont le nom se termine par -A.',cols:['route','why','lines','cmt','st']}
];
/* types d'anomalies retirés (ODD, PR sans ODD, lieu sûr, créneaux, GPS bêta, relais sans demande, relais malgré la demande) : ignorés dans les journées enregistrées avant leur retrait */
var OLD_TYPES={ODD:1,PRSO:1,SAFE:1,CRN:1,GPS:1,PRSD:1,PRMD:1};
var HEAD={route:'Route',customer:'Nom du client',address:'Adresse',bord:'Bordereau (HWB)',cp:'Checkpoint',why:'Anomalie',sig:'Signataire',rem:'Mention',phone:'Téléphone',lines:'Lignes concernées',tw:'Écart TW',det:'Détail',time:'Heure',cmt:'Commentaire',st:'Statut'};
/* colonnes des exports : Excel (avec statut) et mail (sans statut) */
var CV={
 route:['Route',function(a){return a.routeLabel;}],
 partner:['Sous-traitant / livreur',function(a){return pLabel(partnerOf(a));}],
 customer:['Nom du client',function(a){return custLabel(a);}],
 address:['Adresse',function(a){return a.address;}],
 bord:['Bordereau (HWB)',function(a){return a.bordereau||(a.hwbs||[]).join(', ');}],
 sig:['Signataire',function(a){return a.signataire||'';}],
 cp:['Checkpoint',function(a){return a.checkpoint+(estFaux(a)?' · Faux NH':'');}],
 nhhn:['NH → HN',function(a){return a.nhTime?a.nhTime+' → '+a.time+' ('+(a.delta?a.delta+' min':'même minute')+')':'';}],
 gap:['Adresse → NH',function(a){return a.ecart!=null?geoTxt(a.ecart):'';}],
 dnh:['Distance NH → HN',function(a){return a.dhn!=null?geoTxt(a.dhn):'';}],
 tw:['Écart TW',function(a){return a.twDiff||'';}],
 phone:['Téléphone',function(a){return a.phone||'';}],
 rem:['Mention',function(a){return a.signataire||'';}],
 why:['Anomalie',function(a){return a.comment+((a.type==='SIGN'||a.type==='AUTH')&&a.count>1?' ('+a.count+' colis)':'');}],
 det:['Détail',function(a){return a.detail||'';}],
 time:['Heure',function(a){return a.time||'';}],
 lines:['Lignes concernées',function(a){return a.stops+' arrêt'+(a.stops>1?'s':'')+' · '+a.parcels+' colis';}],
 status:['Statut',function(a){var s=dec(a).status;return s==='confirmed'?'Confirmée':(s==='check'?'À vérifier':'À statuer');}],
 cmt:['Commentaire',function(a){return dec(a).comment||'';}]
};
var XCOLS={FNH:['route','partner','customer','address','bord','nhhn','gap','dnh','status','cmt'],DB:['route','partner','customer','address','why','status','cmt'],SIGN:['route','partner','customer','bord','sig','why','status','cmt'],AUTH:['route','partner','customer','phone','bord','status','cmt'],TW:['route','partner','customer','address','cp','tw','status','cmt'],GEO:['route','partner','customer','address','cp','bord','status','cmt'],PRAU:['route','partner','customer','address','bord','why','status','cmt'],DEX:['route','partner','customer','address','cp','bord','why','status','cmt'],HOR:['route','partner','why','det','status','cmt'],ROUTEA:['route','partner','why','lines','status','cmt']};
var MCOLS={FNH:['route','customer','address','bord','nhhn','gap','dnh','cmt'],DB:['route','customer','address','cmt'],SIGN:['route','customer','bord','sig','why','cmt'],AUTH:['route','customer','phone','bord','cmt'],TW:['route','customer','address','cp','tw','cmt'],GEO:['route','customer','address','cp','cmt'],PRAU:['route','customer','address','bord','why','cmt'],DEX:['route','customer','address','cp','bord','why','cmt'],HOR:['route','why','det','cmt'],ROUTEA:['route','lines','cmt']};

var loading=false, files=[], result=null, showExc={}, uid=0, view='work', errs=[], showFiles=true;
function persist(){try{localStorage.setItem(LS,JSON.stringify(store));}catch(e){}}
function keyOf(a){return [a.type,a.route,a.customer,a.address,a.bordereau,a.signataire||''].join('|')+(a.xkey?'|'+a.xkey:'');}
function nmsOf(a){return (a.names&&a.names.length)?a.names:[a.customer];}
function ruleKeys(a){return nmsOf(a).map(function(n){return a.type+'|'+CD.clean(n);});}
function custLabel(a){return nmsOf(a).length>1?nmsOf(a).join(' / '):a.customer;}
function hasRule(a){return !!(a.customer&&a.type!=='ROUTEA'&&ruleKeys(a).some(function(k){return rules[k];}));}
/* PR jamais en anomalie « Autre relais » : liste commune (réglage prexc), d'après le code du PR demandé par le client */
function prCle(t){return String(t||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^SXB/,'');}
function prxCle(a){ if(!a||a.type!=='PRAU') return ''; var c=a.odd&&a.odd.sxb; if(!c){var m=/Relais demandé (SXB-[A-Za-z0-9]+)/.exec(a.comment||''); c=m&&m[1];} return prCle(c); }
function prxOf(a){var k=prxCle(a); return k&&Object.prototype.hasOwnProperty.call(PRX,k)?PRX[k]:null;}
function prxAdm(){return !!(window.ME&&ME.rights&&ME.rights.DEBRIEF==='admin');}
/* sous-traitant (entreprise) ou livreur DHL de chaque route, lu dans l'onglet Route Status */
var SST={};   /* v4.381 : changements de la journée affichée, route → {kind,name} */
function partnerMap(){var m=partnerBase(); Object.keys(SST).forEach(function(k){m[k]=SST[k];}); return m;}
function partnerBase(){var m={}; files.forEach(function(f){ if(f.kind==='DEBRIEF'&&f.partners) Object.keys(f.partners).forEach(function(k){ if(!m[k]) m[k]=f.partners[k]; }); }); return m;}
function partnerOfRoute(r){var p=partnerMap()[String(r||'').split(' / ')[0].trim()]; return p&&p.name?p:null;}
function partnerOf(a){return partnerOfRoute(a.route);}
function pLabel(p){return p?p.name:'';}
function pKey(p){return !p?'?':(p.kind==='L'?'L|DHL':'E|'+p.name);}
/* les livreurs DHL ont un seul rapport : leur nom est rappelé à côté de chaque route */
function drvName(key,r){ if(key!=='L|DHL') return ''; var p=partnerOfRoute(r); return p?p.name:''; }
/* notes de route : logo à côté de la route, vert si la note ressemble au client, au bordereau ou au signataire */
var NSTOP={SAS:1,SARL:1,SA:1,EURL:1,SCI:1,ET:1,LES:1,DES:1,POUR:1,AVEC:1,CHEZ:1,RUE:1,SAFE:1,PLACE:1,DELIVERY:1,CONTACT:1,CLIENT:1,FRANCE:1,GROUPE:1};
function toks(s,min){return CD.clean(s).split(' ').filter(function(w){return w.length>=min&&!NSTOP[w];});}
function noteMatch(a,n){
  if(a.type==='ROUTEA') return false;
  var txt=' '+CD.clean(n.note)+' ', tk=txt.trim().split(' ');
  var hit=function(w){return tk.indexOf(w)>=0;};
  var hs=(a.hwbs||[]).concat(a.bordereau?String(a.bordereau).split(/,\s*/):[]);
  for(var i=0;i<hs.length;i++){ var d=String(hs[i]).replace(/\D/g,''); if(d.length>=6&&String(n.note).replace(/\D/g,'').indexOf(d)>=0) return true; }
  if(nmsOf(a).some(function(n){return toks(n,4).some(hit);})) return true;
  if(a.type==='SIGN'&&a.signataire&&toks(a.signataire,3).some(hit)) return true;
  return false;
}
function notesOfLabel(l){return result.notes.filter(function(n){return n.routeLabel===l;});}
function notesOfA(a){var out=[]; String(a.routeLabel).split(', ').forEach(function(l){out=out.concat(notesOfLabel(l));}); return out;}
function noteBtn(label,green){
  if(!result||!notesOfLabel(label).length) return '';
  return '<button type="button" class="nbtn'+(green?' g':'')+'" data-note="'+esc(label)+'" aria-label="Voir les notes de la route '+esc(label)+(green?' (une note correspond à l\'anomalie)':'')+'" title="Notes de la route '+esc(label)+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+DIC.note+'</svg></button>';
}
function noteBtnA(a){
  var s=String(a.routeLabel).split(', ');
  return s.map(function(l){return noteBtn(l,notesOfLabel(l).some(function(n){return noteMatch(a,n);}));}).join('');
}
function noteRoutes(){return new Set(result.notes.map(function(n){return n.routeLabel;})).size;}
/* un bordereau = lien vers Sherloc, dans un nouvel onglet */
var SHERLOC='https://sherloc.dhl.com/#/hwb/';
/* v4.379 : une référence « 8 chiffres . 6 chiffres » s'ouvre dans FSC */
function refUrl(h){return (/^\d{8}\.\d{6}$/.test(h)?'http://fsc.avi-dc.dhl.com/app?translateUrl=true&reference=':SHERLOC)+encodeURIComponent(h);}
function hwbLink(h,inl){
  h=String(h==null?'':h).trim(); if(!h) return '—';
  if(!/^(\d{8,}|\d{8}\.\d{6})$/.test(h)) return esc(h);
  return '<a class="hl" href="'+refUrl(h)+'" target="_blank" rel="noopener noreferrer"'+(inl?' style="color:#0b57d0"':'')+'>'+esc(h)+'</a>';
}
function hwbLinks(v,inl){
  var l=Array.isArray(v)?v:String(v==null?'':v).split(/,\s*/);
  l=l.filter(function(x){return String(x).trim();});
  return l.length?l.map(function(x){return hwbLink(x,inl);}).join(', '):'—';
}
var TWDEF=5, twTol=TWDEF, twUser=false;   /* v4.382 : tolérance par défaut = réglage SET.twTol (0 = strict), 5 mn sans réglage ; twUser = choisie à la main dans les anomalies */
function twDef(){ var v=SET&&SET.twTol; return v===0||v===5||v===15?v:TWDEF; }
function twSync(){ if(!twUser) twTol=twDef(); }
function anoms(){return result.anomalies.filter(function(a){return a.type!=='TW'||a.twMin>twTol;});}
function twLabel(){return twTol===0?'Strict':twTol+' mn';}
function has(k){return files.some(function(f){return f.kind===k;});}
function sectionOf(t){return SECTIONS.filter(function(s){return s.type===t;})[0];}

/* ---------- lecture des fichiers ---------- */
function classify(sheet,name,rows){
  var s=(sheet+' '+name).toUpperCase();
  if(/HANDED[_ ]?OVER/.test(s)) return 'HO';
  if(/DELIVER\w*[_ ]EXCEPTION/.test(s)) return 'DEX';
  if(/COMPLETED/.test(s)){ if(/DELIVER/.test(s)) return 'DLV'; if(/PICK/.test(s)) return 'PCK'; return 'DLV'; }
  var m=s.match(/EXCEPTIONS[_ ](NR|DB|FP|MP)\b/); if(m) return m[1];
  if(rows.length&&rows[0]['Event']){ var e=String(rows[0]['Event']).toUpperCase(); if(KINDS[e]) return e; }
  return 'UNK';
}
function readFile(f){
  return loadXlsx().then(function(){ return readFile0(f); });
}
function readFile0(f){
  return f.arrayBuffer().then(function(buf){
    if(!window.XLSX) throw new Error("la bibliothèque de lecture Excel n'a pas pu se charger (connexion bloquée ?)");
    var wb=XLSX.read(buf,{type:'array'});
    var aoaOf=function(n){return XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''});};
    if(wb.SheetNames.indexOf('Route Notes')>=0){ var a=aoaOf('Route Notes'); var pt={}; if(wb.SheetNames.indexOf('Route Status')>=0) pt=CD.parsePartners(aoaOf('Route Status')); var rs=wb.SheetNames.indexOf('Route Status')>=0?CD.parseRouteStatus(aoaOf('Route Status')):{}, tot=CD.parseTotals(function(n){return wb.SheetNames.indexOf(n)>=0?aoaOf(n):null;}); return {id:++uid,name:f.name,kind:'DEBRIEF',notes:CD.parseNotes(a),partners:pt,rs:rs,tot:tot,meta:CD.parseMeta(a,f.name)}; }
    var sn=wb.SheetNames[0], a0=aoaOf(sn);
    if(isMapView(a0)) return {id:++uid,name:f.name,kind:'MV',mv:parseMapView(a0,f.name)};
    var tb=CD.toObjects(a0), rows=tb.rows, kind=classify(sn,f.name,rows);
    /* export DHL dont les colonnes ne sont plus reconnues : le dire, au lieu d'afficher 0 anomalie */
    if(/^(NR|DB|FP|DLV|PCK|HO|DEX)$/.test(kind)&&!tb.header.some(function(k){return k==='Shipper'||k==='Customer'||k==='Address';})&&a0.filter(function(r){return r.some(function(c){return c!=='';});}).length>1)
      throw new Error('colonnes non reconnues, aucune ligne lue. DHL a sans doute changé la présentation de cet export.');
    if(kind==='UNK'){ var lb=CD.parseLivreurs(wb.SheetNames,aoaOf); if(lb) return {id:++uid,name:f.name,kind:'LB',lb:lb}; }
    return {id:++uid,name:f.name,kind:kind,rows:rows,meta:CD.parseMeta([],f.name)};
  });
}
function addFiles(list){
  var arr=Array.prototype.slice.call(list), bad=[];
  Promise.all(arr.map(function(f){return readFile(f).then(function(e){files.push(e);}).catch(function(err){bad.push(f.name+' : '+err.message);});}))
   .then(function(){ var had=!!result; errs=bad; run(); if(!had&&result){ loading=true; render(); setTimeout(function(){loading=false;showFiles=false;render();},3000); } });
}
function meta(){
  var m={date:'',fac:''};
  files.slice().sort(function(a,b){return (b.kind==='DEBRIEF')-(a.kind==='DEBRIEF');}).forEach(function(f){ if(!m.date&&f.meta&&f.meta.date) m.date=f.meta.date; if(!m.fac&&f.meta&&f.meta.fac) m.fac=f.meta.fac; });
  return m;
}
function dateLabel(){
  var m=meta().date; if(m) return m;
  var d=new Date(), p=function(n){return (n<10?'0':'')+n;}; return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear();
}

/* ---------- contrôles possibles selon les fichiers chargés (affichés seulement quand un contrôle est partiel ou impossible) ---------- */
function checks(){
  var list=[];
  var src=[['NR','NR'],['FP','FP'],['PCK','PU Completed']];
  if(!has('DB')) list.push({s:'nt',d:'Fichier DB absent.'});
  else{
    var used=src.filter(function(x){return has(x[0]);}).map(function(x){return x[1];}), lack=src.filter(function(x){return !has(x[0]);}).map(function(x){return x[1];});
    if(!used.length) list.push({s:'nt',d:'Aucun fichier de comparaison (NR, FP, PU Completed).'});
    else if(lack.length) list.push({s:'wn',d:'Comparé à : '+used.join(', ')+'. Manque : '+lack.join(', ')+' (des faux positifs sont possibles).'});
    else list.push({s:'ok',d:''});
  }
  list.push(has('DLV')?{s:'ok',d:''}:{s:'nt',d:'DEL Completed absent.'});
  var any=files.some(function(f){return f.kind!=='DEBRIEF'&&f.kind!=='UNK'&&f.kind!=='MP';});
  list.push(any?{s:'ok',d:''}:{s:'nt',d:'Aucun fichier de lignes chargé.'});
  list.push((has('NR')||has('FP'))?{s:'ok',d:''}:{s:'nt',d:'NR et FP absents.'});
  list.push(has('HO')?{s:'ok',d:''}:{s:'nt',d:'DEL Handed Over absent.'});
  list.push(has('DEX')?{s:'ok',d:''}:{s:'nt',d:'DEL Exceptions absent.'});
  list.push(files.some(function(f){return f.kind==='DEBRIEF'&&(mode==='day'||(f.rs&&Object.keys(f.rs).length));})?{s:'ok',d:''}:{s:'nt',d:'Rapport de Debrief absent.'});
  list.push(fnhVu()?{s:'ok',d:''}:{s:'nt',d:'Fichiers Map View absents.'});
  return list;
}
function checkRan(type){return checks()[{DB:0,SIGN:1,AUTH:1,ROUTEA:2,TW:3,GEO:3,PRAU:4,DEX:5,HOR:6,FNH:7}[type]].s!=='nt';}
/* routes dont le Map View a été lu avant que les paires NH → HN soient gardées : contrôle Faux NH impossible */
function fnhAnciens(){
  if(mode!=='day') return [];
  return Object.keys(daySt).filter(function(r){var d=daySt[r], v=geoMv(r); return v&&!v.fnh&&!(d.c&&!d.c.hn);});
}
function partialMsg(type){
  if(type==='FNH'){
    var vieux=fnhAnciens().length, txt='';
    if(vieux) txt='<div class="partial">Contrôle non fait pour '+vieux+' route'+(vieux>1?'s':'')+' : Map View lu par une ancienne version. Renvoie '+(vieux>1?'ces fichiers':'ce fichier')+' avec le bouton Géoloc KO.</div>';
    if(!fnhVu()) return txt;
    var hn=Object.keys(hnRoutes()), manque=hn.filter(function(r){return !geoMv(r);}).length;
    return txt+(manque?'<div class="partial">Contrôle partiel — Map View manquant pour '+manque+' route'+(manque>1?'s':'')+' sur '+hn.length+' avec des dépôts en relais.</div>':'');
  }
  if(type!=='DB') return '';
  var c=checks()[0]; return c.s==='wn'?'<div class="partial">Contrôle partiel — '+esc(c.d)+'</div>':'';
}

/* ---------- affichage ---------- */
function counts(type){
  var c={todo:0,conf:0,chk:0,exc:0,all:0};
  anoms().forEach(function(a){ if(a.type!==type) return; c.all++; var s=dec(a).status; if(s==='excused')c.exc++; else if(s==='confirmed')c.conf++; else if(s==='check')c.chk++; else c.todo++; });
  return c;
}
function stPill(d){
  return d.status==='confirmed'?'<span class="tag u">Confirmée</span>':(d.status==='check'?'<span class="tag wn">À vérifier</span>':(d.status==='excused'?'<span style="color:var(--ok);font-weight:700;font-size:13px">Excusée</span>':''));
}
function cell(col,a,o){
  o=o||{}; var d=dec(a);
  switch(col){
    case 'route': var p=partnerOf(a); return '<td class="route">'+esc(a.routeLabel)+noteBtnA(a)+(p?'<div class="mu" style="font-weight:400">'+esc(p.name)+'</div>':'')+'</td>';
    case 'customer': return '<td>'+esc(custLabel(a))+'</td>';
    case 'address': return '<td class="addr">'+esc(a.address)+'</td>';
    case 'bord': return '<td class="bord">'+(o.hwb!=null?hwbLink(o.hwb):hwbLinks(a.bordereau))+'</td>';
    case 'why': return '<td class="why">'+esc(a.comment)+(a.count>1&&!o.flat&&(a.type==='SIGN'||a.type==='AUTH')?' <span class="mu">('+a.count+' colis)</span>':'')+'</td>';
    case 'lines': return '<td>'+a.stops+' arrêt'+(a.stops>1?'s':'')+' · '+a.parcels+' colis</td>';
    case 'cp': return '<td><span class="tag go">'+esc(a.checkpoint)+'</span>'+(estFaux(a)?' <span class="tag u">Faux NH</span>':'')+'</td>';
    case 'nhhn': return '<td class="mono">'+esc(CV.nhhn[1](a))+'</td>';
    case 'gap': return '<td class="mono">'+fnhB1(a)+'</td>';
    case 'dnh': return '<td class="mono">'+fnhB2(a)+'</td>';
    case 'phone': return '<td class="mono">'+esc(a.phone||'—')+'</td>';
    case 'tw': return '<td class="mono">'+esc(a.twDiff||'')+'</td>';
    case 'sig': return '<td class="sig">'+esc(a.signataire)+'</td>';
    case 'cmt': return '<td class="cmt">'+(d.comment?'<div class="usernote">'+esc(d.comment)+'</div>':'')+'</td>';
    case 'st': return '<td>'+stPill(d)+'</td>';
    case 'det': return '<td>'+esc(a.detail||'')+'</td>';
    case 'time': return '<td class="mono">'+esc(a.time||'')+'</td>';
    case 'win': return '<td class="mono">'+esc(a.win||'')+'</td>';
  }
  return '<td></td>';
}
function sortFn(x,y){return (x.routeLabel+x.customer).localeCompare(y.routeLabel+y.customer);}

/* par HWB : un tableau, une ligne par HWB */
function twSeg(){
  return '<div class="seg" role="group" aria-label="Tolérance TW" style="margin-top:6px"><span class="mu">Écart toléré</span>'+[[0,'Strict'],[5,'5 mn'],[15,'15 mn']].map(function(o){return '<button type="button" class="'+(twTol===o[0]?'p':'s')+'" data-tw="'+o[0]+'" aria-pressed="'+(twTol===o[0])+'">'+o[1]+'</button>';}).join('')+'</div>';
}
function rcat(r){return '<div class="rcat" aria-hidden="true"><span class="rci"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8"/></svg></span></div>';}
function stCls(d){return d.status==='excused'?' excused':(d.status==='confirmed'?' s-conf':(d.status==='check'?' s-chk':''));}
function rowHTML(a){
  var d=dec(a), pp=partnerOf(a), s=sectionOf(a.type);
  var h='<div class="card hascat'+stCls(d)+(dirtyIds[a.id]?' sync':'')+'" data-id="'+esc(a.id)+'" tabindex="0">'+rcat(a.routeLabel)+
    '<div class="rstp">'+esc(a.routeLabel)+'</div>'+
     '<div class="r1"><div class="name">'+esc(custLabel(a)||a.comment)+(a.merged>1?' <span class="mu">×'+a.merged+'</span>':'')+'</div>'+stPill(d)+'</div>';
  var rl=/^PR(SD|AU|MD)$/.test(a.type), dx=a.type==='DEX';
  if(a.type==='DB'||a.type==='TW'||a.type==='GEO'||a.type==='FNH'||rl||dx) h+='<div class="m">'+esc(a.address)+'</div>';
  if(a.type==='FNH') h+='<div class="m">NH à <b>'+esc(a.nhTime)+'</b>, dépôt en relais à <b>'+esc(a.time)+'</b></div>';
  if(a.type==='HOR') h+='<div class="m">'+esc(a.detail)+'</div>';
  if(rl) h+='<div class="m">'+esc(a.comment)+'</div>';
  if(dx){ h+='<div class="m">'+esc(a.remark||'Sans motif')+'</div>'; if(a.dem) h+='<div class="m">Demande du client : <b>'+esc(a.dem)+'</b></div>'; if(a.hc) h+='<div class="m">Hors créneau : <b>'+esc(a.hc)+'</b></div>'; if(a.autoExc) h+='<div class="m mu">Excusé d\'office : '+esc(a.autoExc)+'</div>'; }
  if(a.type==='SIGN') h+='<div class="m">Signataire : <b>'+esc(a.signataire)+'</b></div>';
  if(a.type==='AUTH') h+='<div class="m">'+esc(a.phone||'—')+'</div>';
  if((a.type==='AUTH'||a.type==='SIGN'||rl||dx)&&a.bordereau) h+='<div class="m mono">'+hwbLinks(a.bordereau)+'</div>';
  if((a.type==='GEO'||a.type==='FNH')&&a.hwbs&&a.hwbs.length) h+='<div class="m mono">'+hwbLinks(a.hwbs)+'</div>';
  if(a.type==='ROUTEA') h+='<div class="m">'+a.stops+' arrêt'+(a.stops>1?'s':'')+' · '+a.parcels+' colis</div>';
  var px=prxOf(a); if(px) h+='<div class="m mu">PR jamais signalé : '+esc(px.motif)+'</div>';
  if(d.comment) h+='<div class="usernote">'+esc(d.comment)+'</div>';
  var foot='';
  if(a.type==='TW') foot+='<span class="tag u">'+esc(a.twDiff)+'</span><span class="tag go" title="Checkpoint">'+esc(a.checkpoint)+'</span>';
  if(a.type==='DB'&&a.near) foot+=a.near.length?'<span class="tag wn" title="Lignes NR, FP ou PU Completed qui ressemblent : clique pour les voir">'+a.near.length+' ligne'+(a.near.length>1?'s':'')+' proche'+(a.near.length>1?'s':'')+'</span>':'<span class="tag ok" title="Aucune ligne ne ressemble">Aucune proche</span>';
  if(dx){ foot+='<span class="tag go" title="Checkpoint">'+esc(a.checkpoint)+(a.time?' · '+esc(a.time):'')+'</span>'; if(a.dem) foot+='<span class="tag u">Demande non suivie</span>'; if(a.hc) foot+='<span class="tag u">Hors créneau</span>'; if(a.aj) foot+='<span class="tag wn">À justifier</span>'; }
  if(rl&&a.relais) foot+='<span class="tag go" title="Point relais du dépôt">'+esc(a.relais)+(a.time?' · '+esc(a.time):'')+'</span>';
  if(rl&&a.pro) foot+='<span class="tag wn" title="Colonne Proactive = Yes dans l\'export">Proactif</span>';
  if(a.type==='GEO') foot+=String(a.checkpoint).split(' / ').map(function(c){return '<span class="tag go">'+esc(c)+'</span>';}).join('');
  if(estFaux(a)) foot+='<span class="tag u" title="NH loin de l\'adresse puis dépôt en relais dans les 15 minutes">Faux NH</span>';
  if(a.type==='FNH') foot+=fnhB1(a,'Adresse → NH ')+fnhB2(a,'NH → HN ')+'<span class="tag go" title="Temps entre le NH et le dépôt en relais">'+(a.delta?a.delta+' min':'même minute')+'</span>'+(a.relais?'<span class="tag go" title="Point relais du dépôt">'+esc(a.relais)+'</span>':'');
  var gg=a.type==='GEO'&&(a.geo||d.geo);
  if(gg){ if(gg.r==='na'){ if(d.comment!=='Pas de géoloc') foot+='<span class="tag wn">Pas de géoloc</span>'; } else if(!d.comment||d.comment!=='Écart '+geoTxt(gg.m)) foot+='<span class="tag '+(gg.r==='ko'?'u':'ok')+'" title="Écart entre la géoloc prévue et la réelle">'+geoTxt(gg.m)+'</span>'; }
  if(pp) foot+='<span class="tag" title="'+(pp.kind==='L'?'Livreur DHL':'Sous-traitant')+'">'+esc(pp.name)+'</span>';
  var nl=String(a.routeLabel).split(', ').filter(function(l){return notesOfLabel(l).length;});
  foot+=nl.map(function(l){var g=notesOfLabel(l).some(function(n){return noteMatch(a,n);}); return '<button type="button" class="tag nbtn'+(g?' g':'')+'" data-note="'+esc(l)+'" title="Notes de la route '+esc(l)+(g?' (une note correspond)':'')+'" aria-label="Notes de la route '+esc(l)+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+DIC.note+'</svg>Notes</button>';}).join('');
  var q=function(st,l,c){return '<button type="button" class="s '+c+(d.status===st&&!d.auto?' on':'')+'" data-qa="'+st+'" aria-pressed="'+(d.status===st&&!d.auto)+'">'+l+'</button>';};
  return h+(foot?'<div class="r2">'+foot+'</div>':'')+'<div class="qa">'+q('excused','Excuser','dg')+q('confirmed','Confirmer l\'anomalie','dr')+'</div></div>';
}
/* échecs de livraison : demande non suivie, puis hors créneau, puis à justifier, en tête de liste */
function prio(a){return a.type!=='DEX'?0:(a.dem?0:(a.hc?1:(a.aj?2:3)));}
function cardsHTML(list){
  return '<div class="grid">'+list.slice().sort(function(x,y){return prio(x)-prio(y)||sortFn(x,y);}).map(rowHTML).join('')+'</div>';
}
/* cubes fixés en haut : nom + nombre (hors excusées), couleur selon la quantité */
function barHTML(){
  var h='<div class="cubes">';
  SECTIONS.forEach(function(s){
    var c=counts(s.type), n=c.todo+c.conf+c.chk, cls=n===0?'ok':(n<=5?'wn':'ko');
    if(s.type==='FNH'&&(!fnhVu()||(n===0&&fnhAnciens().length))){ n='—'; cls='dbnt'; }
    h+='<button type="button" class="cube '+cls+'" data-go="'+s.type+'" aria-label="'+esc(s.title)+' : '+n+'"><span class="l">'+esc(s.title)+'</span><span class="n">'+n+'</span></button>';
  });
  return h+'<button type="button" class="cube dbnt" data-go="NOTES" aria-label="Route Notes : '+noteRoutes()+' routes"><span class="l">Route Notes</span><span class="n">'+noteRoutes()+'</span></button></div>';
}
function filesZone(closable){
  var items=[['NR','NR'],['DB','DB'],['FP','FP'],['PCK','PU Completed'],['DLV','DEL Completed'],['HO','DEL Handed Over'],['DEX','DEL Exceptions'],['DEBRIEF','Rapport de Debrief']];
  var h='<section class="zone"><div class="zh"><h2>'+dico('up')+'<span class="u">Fichiers du jour</span></h2><div class="tb">'+(closable?'<button class="p" type="button" id="closeFiles">Fermer</button>':'')+'</div></div>';
  h+='<div class="drop" id="drop"><p><strong>Glisse les fichiers ici</strong>, ou choisis-les. Tu peux en ajouter plusieurs fois.</p><div class="tb"><button class="p" id="pick" type="button">Choisir des fichiers</button><button class="s" id="reset" type="button">Tout effacer</button></div><input type="file" id="file" accept=".xlsx,.xlsm" multiple hidden></div>';
  var unk=files.filter(function(f){return f.kind==='UNK';});
  if(unk.length){
    h+='<ul class="filelist">'+unk.map(function(f){
      var opts=Object.keys(KINDS).map(function(k){return '<option value="'+k+'"'+(k===f.kind?' selected':'')+'>'+esc(KINDS[k])+'</option>';}).join('');
      var n=f.kind==='DEBRIEF'?(f.notes.length+' note'+(f.notes.length>1?'s':'')):((f.rows||[]).length+' lignes');
      return '<li><span class="fn">'+esc(f.name)+' <span class="mu">· '+n+'</span></span><select data-fid="'+f.id+'" aria-label="Type du fichier '+esc(f.name)+'">'+opts+'</select><button class="s" type="button" data-rm="'+f.id+'">Retirer</button></li>';
    }).join('')+'</ul>';
  }
  var lv=LIV?'<div class="card still on" title="'+esc((LIV.fichier||'')+(LIV.par?' · envoyé par '+LIV.par:''))+'"><b>Livreurs (LB)</b><svg class="dbok" viewBox="0 0 24 24" aria-label="à jour"><path d="M4 12.5l5 5L20 6.5"/></svg><span class="mu">feuille '+esc(LIV.feuille)+' · '+Object.keys(LIV.routes).length+' routes</span></div>':'<div class="card still"><b>Livreurs (LB)</b><span class="mu">facultatif</span></div>';
  return h+'<div class="ftiles">'+items.map(function(it){var on=has(it[0]);return '<div class="card still'+(on?' on':'')+'"><b>'+esc(it[1])+'</b>'+(on?'<svg class="dbok" viewBox="0 0 24 24" aria-label="chargé"><path d="M4 12.5l5 5L20 6.5"/></svg>':'<span class="mu">à charger</span>')+'</div>';}).join('')+lv+'</div></section>';
}
function sectionHTML(s){
  var all=anoms().filter(function(a){return a.type===s.type;}).sort(sortFn);
  var c=counts(s.type), se=!!showExc[s.type];
  var list=all.filter(function(a){return se||dec(a).status!=='excused';});
  var h='<section class="zone" id="sec-'+s.type+'"><div class="zh"><div><h2>'+dico(s.ic)+'<span class="u">'+esc(s.title)+'</span> <span class="tag">'+(c.todo+c.conf+c.chk)+'</span></h2>'+(s.type==='TW'?twSeg():'')+'</div>'+(c.exc?'<button class="s" type="button" data-toggle="'+s.type+'">'+(se?'Masquer':'Afficher')+' les '+c.exc+' excusée'+(c.exc>1?'s':'')+'</button>':'')+(s.type==='PRAU'?'<button class="s" type="button" data-prxlist>PR jamais signalés'+(Object.keys(PRX).length?' ('+Object.keys(PRX).length+')':'')+'</button>':'')+'</div>'+partialMsg(s.type);
  if(list.length){
    h+=cardsHTML(list);
  } else h+='<div class="empty">'+(all.length?'Toutes les anomalies de cette liste ont été excusées.':(s.type==='FNH'&&fnhAnciens().length?'Aucun Faux NH sur les routes contrôlées.':checkRan(s.type)?'Aucune anomalie détectée.':(s.type==='FNH'?'Contrôle non fait : envoie les fichiers Map View avec le bouton Géoloc KO.':'Contrôle non fait (fichier manquant).')))+'</div>';
  return h+'</section>';
}
function workView(){
  var h='';
  if(mode!=='day'&&(!result||showFiles)) h+=filesZone(!!result);
  if(loading) return h;
  errs.forEach(function(e){h+='<div class="banner bad">Fichier non lu — '+esc(e)+'</div>';});
  if(files.some(function(f){return f.kind==='UNK';})) h+='<div class="banner bad">Un fichier n\'a pas été reconnu : choisis son type dans la liste des fichiers.</div>';
  if(!result) return h;
  SECTIONS.forEach(function(s){h+=sectionHTML(s);});
  h+='<section class="zone" id="sec-NOTES"><div class="zh"><div><h2>'+dico('note')+'<span class="u">Route Notes</span> <span class="tag">'+noteRoutes()+' route'+(noteRoutes()>1?'s':'')+'</span></h2></div></div>'+notesCards()+'</section>';
  return h;
}
function notesCards(){
  if(!has('DEBRIEF')&&!result.notes.length) return '<div class="empty">Rapport de Debrief non chargé.</div>';
  if(!result.notes.length) return '<div class="empty">Aucune note de route.</div>';
  var g={}, order=[];
  result.notes.forEach(function(n){ if(!g[n.routeLabel]){g[n.routeLabel]=[];order.push(n.routeLabel);} g[n.routeLabel].push(n); });
  order.sort();
  return '<div class="grid">'+order.map(function(r){
    var l=g[r], pp=partnerOfRoute(l[0].route);
    return '<div class="card hascat still blue">'+rcat(r)+'<div class="rstp">'+esc(r)+'</div>'+'<div class="r1"><div class="name">'+esc(pp?pp.name:'Route '+r)+'</div><span class="tag">'+l.length+' note'+(l.length>1?'s':'')+'</span></div>'+
      l.map(function(n){return '<div class="rn"><div class="mu mono">'+esc(fmtWhen(n.when))+' · '+esc(n.by)+'</div><div>'+esc(n.note)+'</div></div>';}).join('')+'</div>';
  }).join('')+'</div>';
}
function fmtWhen(v){
  var p=function(n){return (n<10?'0':'')+n;};
  if(typeof v==='number'&&v>20000){var d=new Date(Math.round((v-25569)*864e5)); return p(d.getUTCDate())+'/'+p(d.getUTCMonth()+1)+'/'+d.getUTCFullYear()+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes());}
  var s=String(v==null?'':v), m=s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if(m) return m[3]+'/'+m[2]+'/'+m[1]+' '+m[4]+':'+m[5];
  return s;
}


/* v4.320 : tableau par sous-traitant (routes en lignes, codes d'échec et pauses courtes en colonnes) */
var MXBASE=['ND','BA','CM','NH','CA','RD','DM'], MXMON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function matrixModel(key){
  var dex=has('DEX'), hor=checkRan('HOR'); if(!dex&&!hor) return null;
  var pm=partnerMap(), routes=Object.keys(pm).filter(function(r){return pm[r]&&pm[r].name&&pKey(pm[r])===key;});
  if(!routes.length) return null;
  routes.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});});
  var cnt={}, pau={}, seen={};
  anoms().forEach(function(a){
    var rk=String(a.route||'').split(' / ')[0].trim(); if(routes.indexOf(rk)<0||dec(a).status==='excused') return;   // v4.434 : sans les excusées
    if(a.type==='DEX'){ var c=String(a.checkpoint||'?').toUpperCase(); seen[c]=1; (cnt[rk]=cnt[rk]||{})[c]=((cnt[rk]||{})[c]||0)+(a.count||1); }
    else if(a.type==='HOR'&&a.xkey==='PMIN') pau[rk]=(typeof a.pause==='number'?a.pause:0)+' min';
  });
  var codes=MXBASE.concat(Object.keys(seen).filter(function(c){return MXBASE.indexOf(c)<0;}).sort());
  return {codes:codes, dex:dex, hor:hor, pmin:horS().pauseMin, rows:routes.map(function(r){
    var c=cnt[r]||{}, tot=0; codes.forEach(function(k){tot+=c[k]||0;}); var p=pau[r]||'';
    return {route:r,c:c,p:p,none:!tot&&!p&&dex&&hor};
  })};
}
function mxDate(){
  var dl=dateLabel(), m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dl);
  return m? m[1]+'-'+MXMON[+m[2]-1]+'-'+m[3] : dl;
}
function mxHTML(mx,F){
  var LN='#d9dde3', B='border:1px solid '+LN+';padding:6px 12px;font-size:14px;line-height:1.3;'+F;
  var nc=mx.codes.length+1, o='<table cellspacing="0" cellpadding="6" style="border-collapse:collapse;margin:0;background:#fff;width:auto;min-width:420px;border:1px solid '+LN+'">';
  var info=function(l,v){ return '<tr><td bgcolor="#f4f5f8" style="'+B+'background:#f4f5f8;color:#6b7280;font-weight:bold;font-size:12px;text-transform:uppercase;letter-spacing:.4px">'+l+'</td><td colspan="'+nc+'" bgcolor="#f4f5f8" style="'+B+'background:#f4f5f8;color:#1a1a1a;font-weight:bold">'+esc(v)+'</td></tr>'; };
  o+=info('Date',mxDate())+info('Facility',meta().fac||'');
  var H='border:1px solid #1f2937;padding:7px 12px;font-size:13px;font-weight:bold;text-align:center;background:#1f2937;color:#ffcc00;letter-spacing:.5px;'+F;
  o+='<tr><td bgcolor="#1f2937" style="'+H+'">&nbsp;</td>'+mx.codes.map(function(k){return '<td bgcolor="#1f2937" align="center" style="'+H+'"><font color="#ffcc00">'+esc(k)+'</font></td>';}).join('')+'<td bgcolor="#1f2937" align="center" title="Pauses de moins de '+mx.pmin+' min" style="'+H+'"><font color="#ffcc00">PAUSE &lt; '+mx.pmin+' MIN</font></td></tr>';
  mx.rows.forEach(function(r,i){
    var bg=i%2?'#f7f8fa':'#ffffff';
    o+='<tr><td bgcolor="#eceef2" style="'+B+'background:#eceef2;color:#1a1a1a;font-weight:bold;white-space:nowrap">'+esc(r.route)+'</td>';
    if(r.none) o+='<td colspan="'+nc+'" bgcolor="'+bg+'" style="'+B+'background:'+bg+';color:#9aa1ad;font-style:italic">No Records Found</td>';
    else{
      mx.codes.forEach(function(k){ var v=mx.dex?(r.c[k]||''):'—'; o+='<td align="center" bgcolor="'+bg+'" style="'+B+'background:'+bg+';text-align:center;font-weight:bold;color:'+(v&&v!=='—'?'#c4141d':'#9aa1ad')+'">'+v+'</td>'; });
      var p=mx.hor?(r.p||''):'—'; o+='<td align="center" bgcolor="'+bg+'" style="'+B+'background:'+bg+';text-align:center;font-weight:bold;color:'+(p&&p!=='—'?'#b86a00':'#9aa1ad')+'">'+p+'</td>';
    }
    o+='</tr>';
  });
  return o+'</table>';
}
function copyIcon(){return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';}
function copyPiece(btn,key,idx){
  var html=repMailHTML(key,true,idx);
  var off=document.createElement('div'); off.className='horsch'; off.style.cssText='position:absolute;left:-10000px;top:0;width:1000px;background:#fff;color:#1a1a1a'; off.innerHTML=html; document.body.appendChild(off);
  var fin=function(){ if(off.parentNode) off.parentNode.removeChild(off); };
  var fallback=function(){ var ok=false; try{ var r=document.createRange(); r.selectNodeContents(off); var sl=window.getSelection(); sl.removeAllRanges(); sl.addRange(r); off.style.left='0'; off.style.opacity='0'; ok=document.execCommand('copy'); }catch(e){} fin(); flashBtn(btn,ok?'Copié ✓':'Copie refusée'); };
  try{
    if(navigator.clipboard&&window.ClipboardItem){
      var txt=off.innerText;
      navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([txt],{type:'text/plain'})})]).then(function(){fin();flashBtn(btn,'Copié ✓');},fallback);
    } else fallback();
  }catch(e){ fallback(); }
}
/* ---------- v4.380 : suivi dans le temps, d'après les journées enregistrées (Perf dialog et synthèses des rapports) ----------
   Jour J = la journée regardée ; J-1, J-2, J-3 = les journées enregistrées juste avant ; semaines du lundi au dimanche ;
   moyenne = par journée enregistrée où la route (ou le sous-traitant) a roulé. Un tiret = rien d'enregistré. */
var JSEM=['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
function isoOf(d){var p=function(n){return (n<10?'0':'')+n;}; return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
function dPlus(iso,n){var d=new Date(iso+'T12:00:00'); d.setDate(d.getDate()+n); return isoOf(d);}
function dLun(iso){return dPlus(iso,-((new Date(iso+'T12:00:00').getDay()+6)%7));}
function dCourt(iso){return iso.slice(8,10)+'/'+iso.slice(5,7);}
function dJour(iso){return JSEM[new Date(iso+'T12:00:00').getDay()]+' '+dCourt(iso);}
function rtLab(r){return CD.routeBase(r);}
var SXC={src:null,l:[]};
/* v4.382 : Hors TW avec une tolérance. Les journées enregistrées avant n'ont que le nombre strict : leurs écarts sont relus une fois (dbf_day), puis gardés sur ce poste */
var TWH={}, twP=null, twErr=false; try{TWH=JSON.parse(localStorage.getItem('watson.dbf.tw')||'{}')||{};}catch(e){TWH={};}
function twOf(r){ if(r.tw) return r.tw; var h=TWH[r.d+'|'+r.route]; return h&&h.m===r.maj?h:null; }
function sxTwN(r,f){ var n=r[f].TW||0; if(!n||!twTol||r.live) return n; var h=twOf(r); return h?h[f==='cf'?'c':'a'].filter(function(m){return m>twTol;}).length:NaN; }
function twManque(){ if(!twTol||IDX===null) return []; var o={}; sxRows().forEach(function(r){ if((r.an.TW||r.cf.TW)&&!twOf(r)) o[r.d]=1; }); return Object.keys(o).sort().reverse().slice(0,45); }
function sxFill(){
  if(twP) return twP; var l=twErr?[]:twManque(); if(!l.length) return Promise.resolve();
  twP=l.reduce(function(p,d){ return p.then(function(){ return api('dbf_day',{date:d}); }).then(function(rows){
    (rows||[]).forEach(function(r){ var t=stats(parseData(r)).tw||{a:[],c:[]}; TWH[d+'|'+r.route]={m:String(r.maj_le||''),a:t.a,c:t.c}; }); }); },Promise.resolve())
    .then(function(){ if(twManque().length) twErr=true; },function(){ twErr=true; })
    .then(function(){ twP=null; try{localStorage.setItem('watson.dbf.tw',JSON.stringify(TWH));}catch(e){} if(root&&root.isConnected&&view==='report'&&result&&tab==='anom') render(); svDraw(); });
  return twP;
}
function twNote(){ return twManque().length?(twErr?'Hors TW : des journées précédentes n\'ont pas pu être relues, comparaison incomplète.':'Hors TW : lecture des journées précédentes…'):''; }
function sxRows(){   /* une ligne par route et par journée, lue une seule fois */
  if(SXC.src===IDX) return SXC.l;
  SXC={src:IDX,l:(IDX||[]).filter(function(r){return /^\d{4}-\d\d-\d\d$/.test(r.date);}).map(function(r){
    var s={}; try{s=(typeof r.stats==='string'?JSON.parse(r.stats||'{}'):r.stats)||{};}catch(e){}
    return {d:r.date,route:r.route,lab:rtLab(r.route),pk:pKey(r.partenaire?{name:r.partenaire,kind:r.kind}:null),nom:r.partenaire||'',an:s.an||{},cf:s.cf||{},tw:s.tw||null,maj:String(r.maj_le||'')};
  })}; return SXC.l;
}
/* la journée affichée (import pas encore enregistré, ou journée ouverte) : comptée sur l'écran, pas sur la copie enregistrée */
function sxLive(iso){
  var pm=partnerMap(), m={};
  var get=function(r,p){return m[r]||(m[r]={d:iso,route:r,lab:rtLab(r),pk:pKey(p&&p.name?p:null),nom:p&&p.name||'',an:{},cf:{},live:true});};
  Object.keys(pm).forEach(function(r){get(r,pm[r]);});
  anoms().forEach(function(a){ var s=dec(a).status; if(s==='excused') return; var o=get(route0(a),partnerOf(a)); o.an[a.type]=(o.an[a.type]||0)+1; if(s==='confirmed') o.cf[a.type]=(o.cf[a.type]||0)+1; });
  return Object.keys(m).map(function(k){return m[k];});
}
/* o = {rows, iso, types, keep(ligne), cf, tol} → {j:[J,J-1…J-6], w:[semaine en cours,S-1…S-5]} ; chaque case = {type:nombre, T:total} ou null */
function sxModel(o){
  var by={}, dates={}, f=o.cf?'cf':'an';
  o.rows.forEach(function(r){ if(r.d>o.iso) return; dates[r.d]=1; if(!o.keep(r)) return; var c=by[r.d]||(by[r.d]={T:0});
    o.types.forEach(function(t){ var n=t==='TW'?sxTwN(r,f):(r[o.rep&&t==='DEX'?'cf':f][t]||0); c[t]=(c[t]||0)+n; c.T+=n; }); });
  var ds=Object.keys(dates).sort(), av=ds.filter(function(d){return d<o.iso;}).reverse(), lun=dLun(o.iso);
  var jour=function(d){return {d:d||'',v:d&&by[d]||null};};
  var sem=function(k){ var a=dPlus(lun,-7*k), b=k?dPlus(a,6):o.iso, l=ds.filter(function(d){return d>=a&&d<=b;}), u=l.filter(function(d){return by[d];}), v=null;
    if(u.length){ v={T:0}; o.types.concat('T').forEach(function(t){v[t]=u.reduce(function(s,d){return s+(by[d][t]||(by[d][t]!==by[d][t]?NaN:0));},0)/u.length;}); }
    return {a:a,b:k?dPlus(a,4):o.iso,l:l,n:u.length,v:v}; };
  return {iso:o.iso,j:[jour(o.iso)].concat([0,1,2,3,4,5].map(function(k){return jour(av[k]);})),w:[0,1,2,3,4,5].map(sem)};
}
function sxVal(c,t){var x=c&&c.v?c.v[t]:null; return x==null||x!==x?null:x;}
function sxN(x){return x==null?'—':(Math.round(x*10)/10).toString().replace('.',',');}
/* tendance : {s:1 hausse, -1 baisse, 0 pareil, t:'+3'} ; une hausse d'anomalies est en rouge, une baisse en vert */
function sxTr(x,ref){ if(x==null||ref==null) return null; var d=Math.round((Math.round(x*10)/10-Math.round(ref*10)/10)*10)/10; return {s:d>0?1:(d<0?-1:0),t:d>0?'+'+sxN(d):(d<0?'-'+sxN(-d):'=')}; }
function sxTrH(tr,mail){ if(!tr) return ''; var c=tr.s>0?'#d92d3a':(tr.s<0?'#1f9a57':'#8b93a7'), x=(tr.s>0?'▲ ':(tr.s<0?'▼ ':''))+tr.t.replace('-','−');
  return mail?' <span style="color:'+c+';font-weight:bold;font-size:11px;white-space:nowrap">'+x+'</span>':'<span class="dpf-t '+(tr.s>0?'dpf-up':(tr.s<0?'dpf-dn':'dpf-eq'))+'">'+x+'</span>'; }
/* v4.383 : fond de chaque case (v4.385 : Total et « Synthèse par route » aussi) : '0' = zéro, 'v' = en baisse par rapport à la période d'avant, 'r' = en hausse, '' = pareil ou rien à comparer */
function sxFond(x,ref){ if(x===0) return '0'; var t=sxTr(x,ref); return !t||!t.s?'':t.s<0?'v':'r'; }
function sxFs(x){ return [sxFond(x.s1,x.s2),sxFond(x.s,x.s1),sxFond(x.j1,x.j2),sxFond(x.j,x.j1)]; }   /* rapports : S-1, S, J-1, J */
var SXF={'0':'#a9dcbd','v':'#e3f4ea','r':'#fde6e7'};   /* mail et PDF */
/* récap d'un rapport : semaine en cours / S-1 et J / J-1, par catégorie et par route */
function repIso(){ if(mode==='day'&&dayDate) return dayDate; var m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateLabel()); return m?m[3]+'-'+m[2]+'-'+m[1]:todayIso(); }
function repRecap(key){
  sxFill();
  var iso=repIso(), live=sxLive(iso), rows=sxRows().filter(function(r){return r.d!==iso;}).concat(live).filter(function(r){return r.pk===key;});
  /* les dates J-1… restent celles de l'agence : une ligne « témoin » par journée enregistrée */
  savedDates().forEach(function(d){ if(d<iso) rows.push({d:d,pk:'',lab:'',an:{},cf:{},tem:true}); });
  var types=SECTIONS.filter(function(s){return selOn(s.type);}).map(function(s){return s.type;});
  var mk=function(keep){return sxModel({rows:rows,iso:iso,types:types,rep:true,keep:function(r){return !r.tem&&keep(r);}});};
  var pick=function(m,t){return {s:sxVal(m.w[0],t),s1:sxVal(m.w[1],t),j:sxVal(m.j[0],t),j1:sxVal(m.j[1],t),s2:sxVal(m.w[2],t),j2:sxVal(m.j[2],t)};}, vu=function(x){return !!(x.s||x.s1||x.j||x.j1);};
  var all=mk(function(){return true;}), T={}; SECTIONS.forEach(function(s){T[s.type]=s;});
  var cats=types.map(function(t){ var x=pick(all,t); x.type=t; x.title=T[t].title; x.ic=T[t].ic; x.nr=new Set(live.filter(function(r){return r.pk===key&&r[t==='DEX'?'cf':'an'][t];}).map(function(r){return r.lab;})).size; return x; }).filter(vu);
  var labs={}; rows.forEach(function(r){ if(!r.tem) labs[r.lab]=1; });
  var routes=Object.keys(labs).sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}).map(function(l){
    var m=mk(function(r){return r.lab===l;}), x=pick(m,'T'); x.route=l; x.det=types.filter(function(t){return sxVal(m.j[0],t);}).map(function(t){return T[t].title+' '+sxVal(m.j[0],t);}).join('  ·  '); return x;
  }).filter(vu);
  var w=all.w, tot=pick(all,'T'); tot.nr=routes.filter(function(r){return r.j;}).length;
  var per=function(x){return x.l.length?(x.l.length>1?dCourt(x.l[0])+' au '+dCourt(x.l[x.l.length-1]):dCourt(x.l[0])):'';};
  return {iso:iso,cats:cats,routes:routes,tot:tot,j:dJour(iso),j1:all.j[1].d?dJour(all.j[1].d):'',ps:per(w[0]),ps1:per(w[1]),tol:types.indexOf('TW')>=0?twNote():''};
}
function recapHTML(rc,quoi,cpb){   /* à l'écran, en haut du rapport */
  var cat=quoi==='cat', L=cat?rc.cats:rc.routes; if(!L.length) return '';
  var th=function(a,b,c){return '<th class="dpf-n'+(c?' '+c:'')+'">'+esc(a)+(b?'<small>'+esc(b)+'</small>':'')+'</th>';}, td=function(x,tr,c){return '<td class="dpf-n'+(c?' '+c:'')+'"><b>'+sxN(x)+'</b>'+sxTrH(tr)+'</td>';};
  var nums=function(x){var f=sxFs(x).map(function(c){return c?' dpf-f'+c:'';}); return td(x.s1,null,'dpf-dl'+f[0])+td(x.s,sxTr(x.s,x.s1),'dpf-gg'+f[1])+td(x.j1,null,f[2])+td(x.j,sxTr(x.j,x.j1),'dpf-gg'+f[3]+(cat?'':' dpf-dr'));}, rts=function(x){return cat?'<td class="dpf-n">'+(x.nr||'—')+'</td>':'';};
  return '<h2 class="rsec"><span class="u">'+(cat?'Synthèse par catégorie':'Synthèse par route')+'</span>'+cpb+'</h2><div class="tw"><table class="simple dpf-r"><thead><tr><th>'+(cat?'Catégorie':'Route')+'</th>'+(cat?'<th class="dpf-n">Routes</th>':'')+
    th('S-1',(rc.ps1?rc.ps1+' · ':'')+'moy. par jour','dpf-dl')+th('Semaine en cours',(rc.ps?rc.ps+' · ':'')+'moy. par jour','dpf-gg')+th(rc.j1||'J-1',rc.j1?'J-1':'')+th(rc.j,'Jour J','dpf-gg'+(cat?'':' dpf-dr'))+(cat?'':'<th>Détail du jour</th>')+'</tr></thead><tbody>'+
    L.map(function(x){return '<tr><td><span class="dpf-c">'+(cat?dico(x.ic):'')+'<b>'+esc(cat?x.title:x.route)+'</b></span></td>'+rts(x)+nums(x)+(cat?'':'<td>'+esc(x.det||'—')+'</td>')+'</tr>';}).join('')+
    '</tbody><tfoot><tr><td><b>Total</b></td>'+rts(rc.tot)+nums(rc.tot)+(cat?'':'<td></td>')+'</tr></tfoot></table></div>'+
    (cat&&rc.tol?'<p class="mu">'+esc(rc.tol)+'</p>':'');
}
function recapMail(rc,quoi,tbl,titre){
  var cat=quoi==='cat', L=cat?rc.cats:rc.routes; if(!L.length) return '';
  var n=function(x,tr){return '<b>'+sxN(x)+'</b>'+sxTrH(tr,true);}, row=function(nom,x,fin){var bg=sxFs(x).map(function(c){return SXF[c]||'';}), l, v=[n(x.s1),n(x.s,sxTr(x.s,x.s1)),n(x.j1),n(x.j,sxTr(x.j,x.j1))]; l=['<b>'+esc(nom)+'</b>'].concat(cat?[fin].concat(v):v.concat([fin])); l.bg=(cat?['','']:['']).concat(bg); return l;};
  return titre(cat?'Synthèse par catégorie':'Synthèse par route')+tbl([cat?'Catégorie':'Route'].concat(cat?['Routes']:[],['S-1 (moy./jour)','Semaine en cours (moy./jour)',rc.j1?rc.j1+' (J-1)':'J-1',rc.j],cat?[]:['Détail du jour']),
    L.map(function(x){return row(cat?x.title:x.route,x,cat?String(x.nr||'—'):esc(x.det||'—'));}).concat([row('Total',rc.tot,cat?String(rc.tot.nr||'—'):'')]));
}

/* ---------- Perf dialog : anomalies par période (accessible aussi à la « Lecture ») ---------- */
var SV={g:'ag',st:'',rt:'',cf:false,no:''}, svMn=false, svBox=null, svErr='';
try{ var sv0=JSON.parse(localStorage.getItem(LS+'.suivi')||'null'); if(sv0) Object.keys(SV).forEach(function(k){ if(typeof sv0[k]===typeof SV[k]) SV[k]=sv0[k]; }); }catch(e){}
function svSave(){try{localStorage.setItem(LS+'.suivi',JSON.stringify(SV));}catch(e){}}
/* v4.430 : à gauche les 3 chiffres puis le tableau, à droite News, Team et les demandes sans réponse */
function svPage(h,rows){ return '<div class="pp-cols"><div class="pp-g">'+ppTop()+h+'</div><aside class="pp-d">'+ppZones()+pdHTML(rows)+'</aside></div>'; }
function svDraw(){
  if(!svBox||!svBox.isConnected) return;
  if(IDX===null){ svBox.innerHTML=svErr?'<div class="banner bad">'+esc(svErr)+' <button type="button" class="s" data-sv="again">Réessayer</button></div>':(window.SK?SK.cards(4):'<p class="mu">Chargement…</p>'); return; }
  var rows=sxRows(), ds=savedDates();
  if(!ds.length){ svBox.innerHTML=svPage('<div class="empty">Aucune journée enregistrée pour l\'instant. Le tableau se remplit à chaque « Enregistrer la journée » dans Analyse.</div>',rows); return; }
  var iso=ds[ds.length-1], nat=function(x,y){return x.localeCompare(y,undefined,{numeric:true});};
  /* listes de choix */
  var st={}, rt={}; rows.forEach(function(r){ if(!st[r.pk]) st[r.pk]=r.pk==='?'?'Non identifié':(r.pk==='L|DHL'?'DHL (tous les livreurs)':r.nom); if(!rt[r.lab]||rt[r.lab].d<=r.d) rt[r.lab]={d:r.d,nom:r.nom}; });
  var stK=Object.keys(st).sort(function(x,y){var k=function(z){return z==='L|DHL'?0:(z==='?'?2:1);}; return k(x)-k(y)||nat(st[x],st[y]);}), rtK=Object.keys(rt).sort(nat);
  if(!st[SV.st]) SV.st=stK[0]; if(!rt[SV.rt]) SV.rt=rtK[0];
  var no=SV.no.split(','), secs=SECTIONS.filter(function(s){return no.indexOf(s.type)<0;}), types=secs.map(function(s){return s.type;}); sxFill();   /* v4.383 : anomalies cochées, choix propre à Perf dialog, gardé sur ce poste */
  var m=sxModel({rows:rows,iso:iso,types:types,cf:SV.cf,keep:SV.g==='st'?function(r){return r.pk===SV.st;}:(SV.g==='rt'?function(r){return r.lab===SV.rt;}:function(){return true;})});
  var lien=function(k,l){return '<button type="button" class="'+(SV.g===k?'on':'')+'" data-sv="g" data-v="'+k+'" aria-pressed="'+(SV.g===k)+'">'+l+'</button>';};
  var opt=function(l,v,f){return l.map(function(k){return '<option value="'+esc(k)+'"'+(k===v?' selected':'')+'>'+esc(f(k))+'</option>';}).join('');};
  var h='<div class="dpf-h"><div class="seg2" role="group" aria-label="Périmètre">'+lien('ag','Toute l\'agence')+lien('st','Par sous-traitant')+lien('rt','Par route')+'</div>'+
    (SV.g==='st'?'<select data-svs="st" aria-label="Sous-traitant">'+opt(stK,SV.st,function(k){return st[k];})+'</select>':'')+
    (SV.g==='rt'?'<select data-svs="rt" aria-label="Route">'+opt(rtK,SV.rt,function(k){return k+(rt[k].nom?' · '+rt[k].nom:'');})+'</select>':'')+
    '<div class="rfilt dpf-w1'+(svMn?' on':'')+'"><span class="mu" id="svMnL">Anomalies :</span><div class="rsel"><button type="button" class="s" data-svm="btn" aria-expanded="'+svMn+'" aria-controls="svMenu">'+(secs.length===SECTIONS.length?'Toutes':secs.length?secs.length+' sur '+SECTIONS.length:'Aucune')+'<span class="dbf-chev" aria-hidden="true">▾</span></button><div class="rsel-m" id="svMenu" role="group" aria-labelledby="svMnL">'+
      SECTIONS.map(function(s){return '<label><input type="checkbox" data-svt="'+s.type+'"'+(no.indexOf(s.type)<0?' checked':'')+'>'+esc(s.title)+'</label>';}).join('')+
      '<div class="rsel-f"><button type="button" class="s" data-svm="1"'+(secs.length===SECTIONS.length?' disabled':'')+'>Tout cocher</button><button type="button" class="s" data-svm="0"'+(secs.length?'':' disabled')+'>Tout décocher</button></div></div></div></div>'+
    '<div class="seg2 dpf-m" role="group" aria-label="Anomalies comptées"><button type="button" class="'+(SV.cf?'':'on')+'" data-sv="cf" data-v="0" aria-pressed="'+!SV.cf+'" title="Toutes les anomalies, sauf les excusées (comme dans les rapports)">Toutes</button><button type="button" class="'+(SV.cf?'on':'')+'" data-sv="cf" data-v="1" aria-pressed="'+SV.cf+'" title="Seulement les anomalies marquées « Confirmée »">Confirmées</button></div></div>';
  /* v4.381 : une ligne par anomalie, une colonne par période, de la plus ancienne à la plus récente ; chaque période a sa tendance par rapport à la précédente */
  var ws=function(w){return w.l.length?(w.l.length>1?dCourt(w.l[0])+' au '+dCourt(w.l[w.l.length-1]):dCourt(w.l[0])):dCourt(w.a)+' au '+dCourt(w.b);}, nj=function(w){return w.n?w.n+' jour'+(w.n>1?'s':''):'aucun jour';};
  /* v4.430 : S-1, la semaine en cours, puis ses jours (lundi à vendredi, samedi et dimanche s'ils sont enregistrés) ; un jour à venir reste vide */
  var lun=dLun(iso), P=[{t:'S-1',a:ws(m.w[1]),b:nj(m.w[1]),c:m.w[1],r:m.w[2],x:'S-2',cl:''},{t:'Semaine en cours',a:ws(m.w[0]),b:nj(m.w[0]),c:m.w[0],r:m.w[1],x:'S-1',cl:'dpf-hl dpf-fin'}]
    .concat([0,1,2,3,4,5,6].map(function(i){return dPlus(lun,i);}).filter(function(d,i){return i<5||(d<=iso&&ds.indexOf(d)>=0);}).map(function(d){
      var k=-1; m.j.forEach(function(j,n){if(j.d===d) k=n;}); return {t:dJour(d),a:d===iso?'Jour J':'',c:k<0?null:m.j[k],r:k<0?null:m.j[k+1],x:k<0||!m.j[k+1]||!m.j[k+1].d?'':dJour(m.j[k+1].d),cl:d===iso?'dpf-hl':'',vide:d>iso}; }));
  var ligne=function(nom,ic,t){ return '<tr'+(t==='T'?' class="dpf-tt"':'')+'><th scope="row"><span class="dpf-c">'+(ic?dico(ic):'')+'<b>'+esc(nom)+'</b></span></th>'+P.map(function(p){var x=sxVal(p.c,t), tr=sxTr(x,sxVal(p.r,t)); if(p.vide) return '<td class="dpf-na"></td>'; return '<td class="'+p.cl+' dpf-f'+sxFond(x,sxVal(p.r,t))+(x===0?' dpf-z':'')+(x==null?' dpf-na':'')+'"'+(tr?' title="'+esc(tr.s?tr.t.replace('-','−')+' par rapport à '+p.x:'Pareil que '+p.x)+'"':'')+'><b>'+sxN(x)+'</b>'+sxTrH(tr)+'</td>';}).join('')+'</tr>'; };
  h+='<div class="tw"><table class="dpf-g"><thead><tr><th scope="col">Anomalie</th>'+P.map(function(p){return '<th scope="col" class="'+p.cl+'">'+esc(p.t).replace(/ (?=\d|en cours)/,'<br>')+(p.a?'<small>'+esc(p.a)+'</small>':'')+(p.b?'<small>'+esc(p.b)+'</small>':'')+'</th>';}).join('')+'</tr></thead><tbody>'+
    (secs.length?secs.map(function(s){return ligne(s.title,s.ic,s.type);}).join('')+ligne('Total','','T'):'<tr><td colspan="'+(P.length+1)+'" class="mu">Aucune anomalie cochée.</td></tr>')+'</tbody></table></div>'+(twManque().length?'<p class="mu dpf-p">'+esc(twNote())+'</p>':'');
  var sc=svBox.querySelector('.tw'), x0=sc?sc.scrollLeft:0; var y0=svBox.closest('.pgbody'); y0=y0?y0.scrollTop:0; var mv=svBox.querySelector('.rsel-m'), my=mv?mv.scrollTop:0; svBox.innerHTML=svPage(h,rows); svFit(); if((mv=svBox.querySelector('.rsel-m'))) mv.scrollTop=my; { var pb=svBox.closest('.pgbody'); if(pb) pb.scrollTop=y0; } svBox.querySelector('.tw').scrollLeft=sc?x0:9999;   /* écran étroit : on arrive sur le jour J, à droite */
}
/* ---------- v4.383 : demandes du Suivi Spark sans réponse le jour même (jours ouvrés ; « remis à demain » fait repartir de la date de reprise) ---------- */
var PD={d:null,err:'',vu:false};
function pdLoad(){ PD.err=''; api('perf_demandes').then(function(x){ PD.d=x&&x.items?x:{auj:todayIso(),items:[]}; svDraw(); ppPgDraw(); },function(e){ PD.err=e.message||'Chargement impossible'; svDraw(); ppPgDraw(); }); }
function pdW(){ return !!(window.ME&&ME.rights&&(ME.rights.DEBRIEF==='admin'||ME.rights.DEBRIEF==='ecriture')); }
function pdGo(id,non){ var i=PD.d&&PD.d.items.filter(function(x){return x.id===id;})[0]; if(!i) return; var av=i.ex; i.ex=!non; svDraw();
  enqueue(function(){ return api('perf_excuse',non?{id:id,non:true}:{id:id}); },function(){ i.ex=av; svDraw(); },'dbf'); }
var PDT='Demandes sans réponse en jour J';
/* les non excusées, la plus récente en haut (Perf dialog et page « Perf Dialog Debrief ») */
function pdListe(ex){ return PD.d.items.filter(function(i){return !!i.ex===!!ex;}).sort(function(x,y){return y.dem.localeCompare(x.dem);}); }
function pdHTML(rows){
  var sec=function(n,x){return '<section class="pp-z pp-q"><div class="pp-zh">'+dico('clock')+'<b>'+PDT+'</b>'+(n==null?'':'<span class="pp-n">'+n+'</span>')+'</div>'+x+'</section>';};
  if(PD.err&&!PD.d) return sec(null,'<div class="banner bad">'+esc(PD.err)+' <button type="button" class="s" data-pd="again">Réessayer</button></div>');
  if(!PD.d) return sec(null,'<p class="mu">Chargement…</p>');
  /* sous-traitant d'une route : le dernier connu */
  var stR={}; rows.forEach(function(r){ var l=stR[r.lab]; if(!l||l.d<=r.d) stR[r.lab]={d:r.d,pk:r.pk}; });
  var base=function(x){return rtLab(String(x||'').trim().toUpperCase());}, w=pdW();
  var ici=function(i){ return SV.g==='ag'||i.routes.some(function(r){var b=base(r); return SV.g==='rt'?b===SV.rt:!!stR[b]&&stR[b].pk===SV.st;}); };
  var L=pdListe(false).filter(ici), X=pdListe(true).filter(ici);
  var dh=function(v){var d=new Date(v); return JSEM[d.getDay()].slice(0,3).toLowerCase()+'. '+dCourt(isoOf(d))+' à '+String(d.getHours()).padStart(2,'0')+'\u00a0h\u00a0'+String(d.getMinutes()).padStart(2,'0');};
  var li=function(i){
    var nom=i.titre||i.client||i.bord[0]||'Suivi', sous=[i.titre&&i.client&&i.client!==i.titre?i.client:''].concat(i.bord.filter(function(x){return x!==nom;}).slice(0,2)).filter(Boolean).join(' · ')+(i.bord.length>3?' · +'+(i.bord.length-3):''), qui=[i.routes.join(', '),i.pour.join(', ')].filter(Boolean).join(' · ');
    return '<li'+(i.ex?' class="dpf-qx"':'')+'>'+(w?'<button type="button" class="s" data-pdx="'+esc(i.id)+'" data-non="'+(i.ex?1:0)+'">'+(i.ex?'Remettre':'Excuser')+'</button>':'')+'<div class="pp-x"><b>'+esc(nom)+'</b>'+(sous?'<small>'+esc(sous)+'</small>':'')+(qui?'<small>'+esc(qui)+'</small>':'')+'<small>Demandé '+dh(i.dem)+(i.report?' (après « remis à demain »)':'')+'</small><small>'+(i.rep?'Répondu '+dh(i.rep):'<span class="dpf-qa">En attente</span>')+' · <b>'+i.j+' jour'+(i.j>1?'s':'')+'</b></small></div></li>'; };
  return sec(L.length,(SV.g==='ag'?'':'<p class="mu">Filtré comme le tableau : '+esc(SV.g==='rt'?SV.rt:(rows.filter(function(r){return r.pk===SV.st;})[0]||{}).nom||'DHL')+'</p>')+
    (L.length?'<ul>'+L.map(li).join('')+'</ul>':'<p class="mu">Aucune demande à excuser.</p>')+
    (X.length&&w?'<button type="button" class="pp-l" data-pd="vu" aria-pressed="'+PD.vu+'">'+(PD.vu?'Masquer les excusées':'Voir les excusées ('+X.length+')')+'</button>'+(PD.vu?'<ul>'+X.map(li).join('')+'</ul>':''):''));
}
function svLoad(){
  svErr=''; svDraw(); pdLoad(); ppLoad();
  api('dbf_index',idxReq()).then(function(x){ if(x&&x._same&&IDX!==null) return; useIdx(x); svDraw(); ppPgDraw(); },function(e){ if(IDX===null){ svErr=e.message||'Chargement impossible'; svDraw(); } });
}
function suivi(box){
  css(); closeAll(); ppFerme(); plBox=null; ppHead(box,'perf'); ppPeek();
  svBox=document.createElement('div'); svBox.className='dbf dpf-w'; box.innerHTML=''; box.appendChild(svBox);
  svMn=false;
  svBox.addEventListener('click',function(e){ if(ppClic(e)) return; var sm=e.target.closest('[data-svm]'); if(sm){ var mk=sm.getAttribute('data-svm'); if(mk==='btn') svTog(!svMn); else svSel(mk==='1'?[]:SECTIONS.map(function(s){return s.type;}),'[data-svm="'+(mk==='1'?0:1)+'"]'); return; }
    var pq=e.target.closest('[data-pd]'); if(pq){ if(pq.getAttribute('data-pd')==='again') pdLoad(); else { PD.vu=!PD.vu; svDraw(); } return; }
    var px=e.target.closest('[data-pdx]'); if(px){ pdGo(px.getAttribute('data-pdx'),px.getAttribute('data-non')==='1'); return; }
    var b=e.target.closest('[data-sv]'); if(!b) return; var k=b.getAttribute('data-sv'), v=b.getAttribute('data-v');
    if(k==='again') return svLoad();
    if(k==='g') SV.g=v; else if(k==='cf') SV.cf=v==='1';
    svSave(); svDraw(); var n=svBox.querySelector('[data-sv="'+k+'"][data-v="'+v+'"]'); if(n) n.focus({preventScroll:true}); });
  svBox.addEventListener('change',function(e){ var tk=e.target.getAttribute&&e.target.getAttribute('data-svt'); if(tk){ var nn=SV.no.split(',').filter(function(x){return x&&x!==tk;}); if(!e.target.checked) nn.push(tk); svSel(nn,'[data-svt="'+tk+'"]'); return; }
    var s=e.target.getAttribute&&e.target.getAttribute('data-svs'); if(!s) return; SV[s]=e.target.value; svSave(); svDraw(); var n=svBox.querySelector('[data-svs="'+s+'"]'); if(n) n.focus({preventScroll:true}); });
  if(IDX===null){ var pk=null; try{ pk=window.lcPeek&&window.lcPeek('dbf_index',{}); }catch(e){} if(pk&&pk.rows) useIdx(pk); }
  svLoad();
}
/* ---------- v4.392 : Perf dialog (KPI du jour, News, Team), onglet « PU loupés », page « Perf Dialog Debrief » ----------
   Les % sont saisis dans Analyse, un PU loupé = une ligne de l'onglet « PU loupés ». Toujours au niveau de l'agence : les filtres du tableau ne changent pas les KPI. */
var PP={d:null,err:'',n:0,sale:false,q:''}, ppLay=null, plBox=null, ppF0=null, ppJ='', ppJ0='', ppSetGo=false, ppPg=null, ppSt='';
var PPK=[{k:'dex',t:'Delivery Exception',pc:true,b:-1,ic:'home'},{k:'spk',t:'Spark 4h',pc:true,b:1,ic:'bolt'},{k:'pul',t:'PU loupés',pc:false,b:-1,ic:'boxx'}];
var PPZ={news:{t:'News',ic:'news',v:'Aucune news pour l\'instant.',a:'Ajouter une news',m:'Modifier la news'},team:{t:'Team',ic:'team',v:'Rien pour l\'équipe pour l\'instant.',a:'Ajouter une info Team',m:'Modifier l\'info Team'}};
function ppUse(x){ var k={}; (x.kpi||[]).forEach(function(r){k[r.d]=r;}); PP.d={auj:x.auj||todayIso(),cible:x.cible||{},kpi:k,pul:x.pul||[],infos:x.infos||[]}; PP.sale=false; PP.err=''; }
function ppPeek(){ if(PP.d) return; try{ var x=window.lcPeek&&window.lcPeek('perf_plus',{}); if(x&&x.pul) ppUse(x); }catch(e){} }
function ppLoad(){ api('perf_plus').then(function(x){ if(PP.n||!x||!x.pul) return; if(x._same&&PP.d&&!PP.sale) return; ppUse(x); ppDraw(); },function(e){ if(PP.n) return; PP.err=e.message||'Chargement impossible'; ppDraw(); }); }
function ppDraw(){ if(svBox&&svBox.isConnected) svDraw(); plDraw(); ppInDraw(); ppPgDraw(); if(PP.d&&tab==='set'&&host&&host.isConnected&&ppAdm()&&host.querySelector('[data-cib]:disabled')) render(); }
/* envoi en arrière-plan : l'écran change tout de suite, puis tout est relu quand le dernier envoi est passé */
function ppEnv(act,p,ok){ PP.n++; PP.sale=true; ppDraw(); Promise.resolve(enqueue(function(){ return api(act,p).then(function(){ if(ok) toast(ok); }); },function(e){ if(typeof netErr==='function'&&netErr(e)) return; setTimeout(function(){ ppRouvre(act,p); },900); },'dbf')).finally(function(){ PP.n--; if(!PP.n) ppLoad(); }); }
/* v4.436 : refusé par le serveur : le formulaire se rouvre avec le texte */
function ppRouvre(act,p){
  if(!PP.d||document.querySelector('.modal.on:not(#mErr)')) return;
  var put=function(id,v){ var x=ppLay.querySelector('#'+id); if(x) x.value=v||''; }, a=function(l){ return l.some(function(x){return x.id===p.id;}); };
  if(act==='pinfo_save'){ ppInfo(p.zone,a(PP.d.infos)?p.id:null); put('pi-x',p.t); put('pi-f',p.fin); var b=ppLay.querySelector('#pi-b [data-ic="'+(p.ic||'')+'"]'); if(b) b.click(); }
  else if(act==='pul_save'){ ppPu(a(PP.d.pul)?p.id:null); put('pu-d',p.date); put('pu-c',p.client); put('pu-r',p.route); put('pu-p',p.part); put('pu-x',p.detail); }
  else return;
  var m=ppLay.querySelector('.modal.on'); if(m) m.dataset.saisie='1';
  toast('Non enregistré : ton texte est dans le formulaire.');
}
var ppId=function(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);};
var ppAdm=function(){return !!(window.ME&&ME.rights&&ME.rights.DEBRIEF==='admin');};
var ppK=function(k){return PPK.filter(function(x){return x.k===k;})[0];};
var ppR=function(K,v){var m=K.pc?100:10; return Math.round(v*m)/m;};
function ppN(K,v,u){ return v==null?'—':String(ppR(K,v)).replace('.',',')+(K.pc&&u!==0?'\u00a0%':''); }
function ppCib(K){ var c=PP.d&&PP.d.cible[K.k]; return typeof c==='number'?c:null; }
function ppCl(K,v){ var c=ppCib(K); return v==null||c==null?'':((K.b>0?ppR(K,v)>=c:ppR(K,v)<=c)?'pp-ok':'pp-ko'); }
function ppCibT(K){ var c=ppCib(K); return c==null?'':'Target '+(K.b>0?'≥':'≤')+'\u00a0'+ppN(K,c)+(K.pc?'':' par jour'); }
/* tendance : verte si ça va dans le bon sens (Spark 4h : mieux quand il monte), rouge sinon */
function ppTr(K,x,ref){ if(x==null||ref==null) return null; var d=ppR(K,ppR(K,x)-ppR(K,ref)); return {s:d>0?1:(d<0?-1:0),g:d*K.b,t:d?(d>0?'▲ +':'▼ −')+String(Math.abs(d)).replace('.',',')+(K.pc?' pt':''):'= stable'}; }
function ppTrH(tr){ return tr?'<span class="pp-t '+(tr.g>0?'pp-up':(tr.g<0?'pp-dn':'pp-eq'))+'">'+tr.t+'</span>':''; }
/* journées renseignées : Debrief enregistré, % saisi ou PU loupé noté */
function ppJours(){ var o={}, D=PP.d; savedDates().forEach(function(d){o[d]=1;}); Object.keys(D.kpi).forEach(function(d){var r=D.kpi[d]; if(r.dex!=null||r.spk!=null) o[d]=1;}); D.pul.forEach(function(p){o[p.d]=1;}); return Object.keys(o).filter(function(d){return d<=D.auj;}).sort(); }
/* jour J : dernière journée enregistrée ou dernier jour avec un % saisi (un PU loupé noté ce matin ne fait pas passer au jour suivant) */
function ppJJ(){ var D=PP.d, l=savedDates().concat(Object.keys(D.kpi).filter(function(d){var r=D.kpi[d]; return r.dex!=null||r.spk!=null;})).filter(function(d){return d<=D.auj;}).sort(); return l.length?l[l.length-1]:(ppJours().pop()||D.auj); }
function ppCalc(K,J){
  var D=PP.d, Jr=ppJours(), deb=K.k==='pul'?D.pul.reduce(function(m,p){return !m||p.d<m?p.d:m;},''):'';
  var val=function(d){ if(K.k!=='pul'){var r=D.kpi[d]; return r&&r[K.k]!=null?r[K.k]:null;} return d===J||(deb&&d>=deb&&Jr.indexOf(d)>=0)?D.pul.filter(function(p){return p.d===d;}).length:null; };   /* avant la première ligne notée : pas de chiffre plutôt que zéro */
  var L=Jr.slice(); if(L.indexOf(J)<0) L.push(J); L=L.filter(function(d){return d<=J&&val(d)!=null;}).sort();
  var lun=dLun(J), av=L.filter(function(d){return d<J;}), moy=function(a,b){var l=L.filter(function(d){return d>=a&&d<=b;}); return {n:l.length,v:l.length?l.reduce(function(s,d){return s+val(d);},0)/l.length:null};};
  return {J:J,v:val(J),pd:av.length?av[av.length-1]:'',pv:av.length?val(av[av.length-1]):null,s:moy(lun,J),s1:moy(dPlus(lun,-7),dPlus(lun,-1)),lun:lun,val:val};
}
/* ---------- haut du Perf dialog ---------- */
function ppTop(){
  if(!PP.d) return '<div class="pp-top"><div class="pp-in0">'+(PP.err?'<div class="banner bad">'+esc(PP.err)+' <button type="button" class="s" data-pp="again">Réessayer</button></div>':(window.SK?SK.cards(3):'<p class="mu">Chargement…</p>'))+'</div></div>';
  var w=pdW(), J=ppJJ();
  var tuiles=PPK.map(function(K){
    var c=ppCalc(K,J), plus=K.k==='pul'?PP.d.pul.filter(function(p){return p.d>J&&p.d<=PP.d.auj;}).length:0;
    var cib=ppCib(K)==null?'':'<span>'+ppCibT(K)+'</span>', liste=K.k==='pul'?'<button type="button" class="pp-l" data-pp="pul">'+'Voir la liste'+(plus?' (+'+plus+' depuis)':'')+'</button>':'';
    return '<div class="pp-k"><div class="pp-kt">'+dico(K.ic)+'<b>'+K.t+'</b></div>'+
      '<div class="pp-kl"><div class="pp-kv '+ppCl(K,c.v)+'">'+ppN(K,c.v)+'</div>'+
      '<div class="pp-kd">'+(c.v==null?(w?'<button type="button" class="pp-l" data-pp="saisir">À saisir dans Analyse</button>':'<span class="mu">Pas encore saisi</span>'):c.pv==null?'<span class="mu">Pas de jour d\'avant à comparer</span>':'<span title="'+esc(dJour(c.pd))+' : '+ppN(K,c.pv)+'">'+ppTrH(ppTr(K,c.v,c.pv))+' <span class="mu">vs '+dCourt(c.pd)+'</span></span>')+'</div></div>'+'<div class="pp-ks pp-kc"><span>'+esc(dJour(J))+'</span>'+cib+liste+'</div>'+
      '<div class="pp-kw"><span class="mu">'+(K.pc?'Moyenne semaine':'Moyenne par jour')+'</span><b class="'+ppCl(K,c.s.v)+'">'+ppN(K,c.s.v)+'</b>'+(c.s.v==null?'':c.s1.v==null?'<span class="mu">Pas de S-1</span>':'<span title="S-1 : '+ppN(K,c.s1.v)+'">'+ppTrH(ppTr(K,c.s.v,c.s1.v))+' <span class="mu">vs S-1</span></span>')+'</div>'+
      '</div>'; }).join('');
  return '<div class="pp-top"><div class="pp-in0"><div class="pp-kg">'+tuiles+'</div></div></div>';
}
/* v4.430 : colonne de droite, News et Team (les demandes sans réponse viennent dessous : pdHTML) */
function ppZones(){
  if(!PP.d) return ''; var w=pdW();
  var zone=function(z){ var Z=PPZ[z], l=PP.d.infos.filter(function(i){return i.zone===z&&(!i.fin||i.fin>=PP.d.auj);});
    return '<section class="pp-z"><div class="pp-zh">'+dico(Z.ic)+'<b>'+Z.t+'</b>'+(w?'<button type="button" class="s" data-pp="add" data-z="'+z+'" title="'+Z.a+'">'+bi('plus')+'Ajouter</button>':'')+'</div>'+
      (l.length?'<ul>'+l.map(function(i){return '<li>'+(ppIc(i.ic)?'<span class="pp-i">'+ppIc(i.ic)+'</span>':'<span class="pp-i pp-pt"></span>')+'<div class="pp-x">'+esc(i.t)+(i.fin?'<small>Jusqu\'au '+dCourt(i.fin)+'</small>':'')+'</div>'+(w?'<span class="pp-a"><button type="button" class="ico sm" data-pp="mod" data-id="'+esc(i.id)+'" title="Modifier" aria-label="Modifier">'+bi('pen')+'</button><button type="button" class="ico sm" data-pp="sup" data-id="'+esc(i.id)+'" title="Enlever" aria-label="Enlever">'+bi('trash')+'</button></span>':'')+'</li>';}).join('')+'</ul>':'<p class="mu">'+Z.v+'</p>')+'</section>'; };
  return zone('news')+zone('team');
}
function ppIc(k){ try{ return k&&window.rmIcons?window.rmIcons.svg(k):''; }catch(e){ return ''; } }
function ppClic(e){
  var b=e.target.closest('[data-pp]'); if(!b) return false; var a=b.getAttribute('data-pp'), id=b.getAttribute('data-id');
  if(a==='again'){ PP.err=''; ppDraw(); ppLoad(); }
  else if(a==='saisir') ppVers(0);
  else if(a==='pul') ppVers(2);
  else if(a==='add') ppInfo(b.getAttribute('data-z'));
  else if(a==='mod') ppInfo('',id);
  else if(a==='sup') ppInfoSup(id);
  else if(a==='pu') ppPu(id);
  else if(a==='pusup') ppPuSup(id);
  return true;
}
function ppVers(i){ try{ PGT.DEBRIEF=i; renderPg('DEBRIEF'); }catch(e){} }
/* ---------- v4.433 : la page jaune en PDF, A4 paysage, une page ----------
   La même page est mise en forme à part, dans un cadre caché, avec ses seuls styles. On cherche la largeur (à partir de 1440)
   pour laquelle toute la page tient au format A4 paysage, puis on la photographie en haute définition. */
var PDFIC='<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>', ppPdfOn=false;
function ppPdfCss(l,h){ return PPCSS+BASCSS+'*{-webkit-print-color-adjust:exact}html,body{margin:0;padding:0;background:#F1F2F4}.pd.on{position:relative;inset:auto;z-index:auto;overflow:hidden;width:'+l+'px;min-height:'+h+'px}.pd button{font-family:inherit}.pd .pd-qs{max-height:none;overflow:visible}'; }
async function ppPdf(btn,neuf){
  if(ppPdfOn) return;
  if(!PP.d||IDX===null||(!PD.d&&!PD.err)){ toast('Chargement en cours, réessaie dans un instant'); return; }
  ppPdfOn=true; if(btn) btn.disabled=true; toast('Création du PDF…');
  var fr=null, R=297/210;
  try{
    if(neuf) ppSt='';
    await loadPdf();
    var html=ppPgHTML(true), J=ppJJ();
    fr=document.createElement('iframe'); fr.setAttribute('aria-hidden','true'); fr.tabIndex=-1; fr.style.cssText='position:fixed;left:-20000px;top:0;width:1440px;height:1018px;border:0;visibility:hidden'; document.body.appendChild(fr);
    var d=fr.contentDocument; d.open(); d.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><style id="c"></style></head><body><div id="ppPage" class="pd on">'+html+'</div></body></html>'); d.close();
    var L=1440, H=0, el=d.getElementById('ppPage'), st=d.getElementById('c');
    for(;;){ H=Math.round(L/R); fr.style.width=L+'px'; fr.style.height=H+'px'; st.textContent=ppPdfCss(L,0); try{ if(d.fonts&&d.fonts.ready) await d.fonts.ready; }catch(x){}
      if(el.offsetHeight<=H||L>=2600) break; L+=60; }
    var h=Math.max(H,el.offsetHeight), xml=new XMLSerializer().serializeToString(el);
    var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+L+'" height="'+h+'" viewBox="0 0 '+L+' '+h+'"><foreignObject x="0" y="0" width="'+L+'" height="'+h+'"><div xmlns="http://www.w3.org/1999/xhtml"><style>'+ppPdfCss(L,h).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</style>'+xml+'</div></foreignObject></svg>';
    var img=new Image(); await new Promise(function(ok,ko){ img.onload=ok; img.onerror=function(){ko(new Error('Le PDF n\'a pas pu être créé'));}; img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); });
    try{ await img.decode(); }catch(x){} await new Promise(function(r){setTimeout(r,250);});
    var k=Math.min(3,5200/L), c=document.createElement('canvas'); c.width=Math.round(L*k); c.height=Math.round(h*k);
    var g=c.getContext('2d'); g.fillStyle='#F1F2F4'; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height);
    var pdf=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true}), e=Math.min(297/L,210/h), w=L*e, hh=h*e;
    pdf.setFillColor(241,242,244); pdf.rect(0,0,297,210,'F'); pdf.addImage(c.toDataURL('image/jpeg',.93),'JPEG',(297-w)/2,(210-hh)/2,w,hh);
    pdf.setProperties({title:'Perf Dialog Debrief du '+dCourt(J),creator:'Watson'}); pdf.save('Perf Dialog Debrief '+J.split('-').reverse().join('-')+'.pdf');
    toast('PDF téléchargé');
  }catch(x){ toast(x&&x.message||'Le PDF n\'a pas pu être créé'); }
  if(fr) fr.remove(); ppPdfOn=false; if(btn) btn.disabled=false;
}
/* boutons à droite des onglets « Perf dialog » et « PU loupés » */
function ppHead(box,quoi){
  var pg=box.closest('.pg'), tabs=pg&&pg.querySelector('.pgtabs'); headEl=null; if(!tabs||tabs.querySelector('#dbfHead')) return;
  tabs.classList.add('svtabs'); var ab=document.createElement('div'); ab.className='abr'; ab.id='dbfHead';
  ab.innerHTML=quoi==='perf'?'<button type="button" class="s" id="ppBig" title="Afficher la page de présentation">'+bi('ecran')+'Perf Dialog Debrief</button><button type="button" class="s" id="ppPdfB" title="Télécharger la page Perf Dialog Debrief en PDF (A4 paysage)">'+PDFIC+'PDF</button>'+(ppAdm()?'<button type="button" class="s" id="ppSet" title="Réglages" aria-label="Réglages">'+bi('gear')+'<span class="pp-lb">Réglages</span></button>':''):(pdW()?'<button type="button" class="s nvb" data-pp="pu">'+bi('plus')+'Nouveau PU loupé</button>':'');
  tabs.appendChild(ab);
  ab.addEventListener('click',function(e){ if(e.target.closest('#ppBig')) ppPgOuvre(); else if(e.target.closest('#ppPdfB')) ppPdf(e.target.closest('#ppPdfB'),true); else if(e.target.closest('#ppSet')){ ppSetGo=true; ppVers(0); } else ppClic(e); });
}
/* ---------- fenêtres : info News ou Team, PU loupé ---------- */
function ppLayer(){
  if(ppLay) return; ppLay=document.createElement('div'); ppLay.id='dbfLayer2';
  ppLay.innerHTML=fen('overlayInfo',' id="pi-t">News','<div id="pi-b"></div>')+fen('overlayPu',' id="pu-t">PU loupé','<div id="pu-b"></div>');
  var ref=document.getElementById('mDet'); ref.parentNode.insertBefore(ppLay,ref);
  ppLay.addEventListener('mousedown',function(e){ if(e.target.classList.contains('modal')&&!e.target.dataset.saisie) ppFerme(); });   // texte commencé : un clic à côté ne ferme pas
  ppLay.addEventListener('click',function(e){ var t=e.target.closest('button'); if(!t) return;
    if(t.hasAttribute('data-x')||t.id==='pp-no') return ppFerme();
    if(t.id==='pp-go') return ppF0&&ppF0.go();
    if(t.id==='pp-del'){ var f=ppF0; return f&&f.del&&f.del(); }
    var ic=t.getAttribute('data-ic'); if(ic!=null&&ppF0){ ppF0.ic=ic; ppLay.querySelectorAll('[data-ic]').forEach(function(x){var on=x.getAttribute('data-ic')===ic; x.classList.toggle('on',on); x.setAttribute('aria-pressed',on);}); } });
  ppLay.addEventListener('keydown',function(e){ if(e.key==='Enter'&&e.target.tagName==='INPUT'&&ppF0){ e.preventDefault(); ppF0.go(); } });
  ppLay.addEventListener('input',function(e){ var mm=e.target.closest('.modal'); if(mm) mm.dataset.saisie='1'; if(e.target.id==='pu-r') ppPart(); if(e.target.id==='pu-p') e.target.removeAttribute('data-auto'); });
  document.addEventListener('keydown',function(e){ if(e.key!=='Escape'||e.cancelBubble||document.querySelector('#mAsk.on,#mDp.on')) return;
    if(ppLay.querySelector('.modal.on')){ e.stopPropagation(); ppFerme(); } },true);
}
function ppFerme(){ ppF0=null; if(!ppLay) return; ppLay.querySelectorAll('.modal').forEach(function(m){m.classList.remove('on'); delete m.dataset.saisie;}); ppLay.querySelector('#pi-b').innerHTML=''; ppLay.querySelector('#pu-b').innerHTML=''; }
var ppBas=function(id){return '<div class="cma">'+(id?'<button type="button" class="s" id="pp-del">'+bi('trash')+'Supprimer</button>':'')+'<button type="button" class="s" id="pp-no">Annuler</button><button type="button" class="p" id="pp-go">Enregistrer</button></div>';};
var ppVal=function(id){return ppLay.querySelector('#'+id).value.trim();};
function ppManque(id,msg){ toast(msg); var x=ppLay.querySelector('#'+id); if(x) x.focus(); }
function ppInfo(z,id){
  ppLayer(); var i=id&&PP.d.infos.filter(function(x){return x.id===id;})[0]; if(id&&!i) return; if(i) z=i.zone; var Z=PPZ[z], ic=i?i.ic:'', R=window.rmIcons;
  ppLay.querySelector('#pi-t').textContent=i?Z.m:Z.a;
  ppLay.querySelector('#pi-b').innerHTML='<label for="pi-x">Texte</label><textarea id="pi-x" maxlength="600" placeholder="'+(z==='news'?'Ex : visite client jeudi à 10 h':'Ex : bienvenue à Julie, arrivée lundi')+'">'+esc(i?i.t:'')+'</textarea>'+
    '<label for="pi-f">Afficher jusqu\'au (facultatif)</label><input type="date" id="pi-f" min="'+todayIso()+'" value="'+esc(i?i.fin:'')+'"><p class="mu pp-h">Sans date, l\'info reste jusqu\'à ce que tu l\'enlèves. Avec une date, elle disparaît toute seule le lendemain.</p>'+
    '<label>Icône</label><div class="pp-ig"><button type="button" data-ic="" class="'+(ic?'':'on')+'" aria-pressed="'+!ic+'" title="Sans icône"><i class="pp-pt"></i><small>Sans</small></button>'+(R?R.list.map(function(x){return '<button type="button" data-ic="'+x[0]+'" class="'+(ic===x[0]?'on':'')+'" aria-pressed="'+(ic===x[0])+'" title="'+esc(x[1])+'">'+R.raw(x)+'<small>'+esc(x[1])+'</small></button>';}).join(''):'')+'</div>'+ppBas(id);
  ppF0={ic:ic,go:function(){ var t=ppVal('pi-x'), f=ppVal('pi-f'); if(!t) return ppManque('pi-x','Écris le texte'); if(f&&f<todayIso()) return ppManque('pi-f','La date est déjà passée');
      var n={id:i?i.id:ppId(),zone:z,ic:ppF0.ic,t:t,fin:f}; if(i){ var k=PP.d.infos.indexOf(i); if(k<0) k=PP.d.infos.findIndex(function(x){return x.id===i.id;}); if(k<0) PP.d.infos.push(n); else PP.d.infos[k]=n; } else PP.d.infos.push(n);
      ppFerme(); ppEnv('pinfo_save',n,Z.t+' : '+(i?'modifié':'ajouté')); },
    del:function(){ ppInfoSup(i.id); }};
  ppLay.querySelector('#overlayInfo').classList.add('on'); if(!i) ppLay.querySelector('#pi-x').focus();
}
function ppInfoSup(id){ var i=PP.d.infos.filter(function(x){return x.id===id;})[0]; if(!i) return;
  ask('Enlever cette info ?',i.t.slice(0,160),'Enlever').then(function(o){ if(!o) return; ppFerme(); PP.d.infos=PP.d.infos.filter(function(x){return x.id!==id;}); ppEnv('pinfo_del',{id:id},'Info enlevée'); }); }
/* partenaire d'une route : le dernier connu dans les journées enregistrées */
function ppRoutes(){ var o={}; sxRows().forEach(function(r){ var l=o[r.lab]; if(!l||l.d<=r.d) o[r.lab]={d:r.d,n:r.pk==='L|DHL'?'DHL':r.nom}; }); return o; }
function ppPart(){ var r=ppLay.querySelector('#pu-r'), p=ppLay.querySelector('#pu-p'); if(p.value&&!p.hasAttribute('data-auto')) return; var x=ppRoutes()[rtLab(r.value.trim().toUpperCase())]; p.value=x?x.n:''; p.setAttribute('data-auto','1'); }
function ppPu(id){
  ppLayer(); var i=id&&PP.d.pul.filter(function(x){return x.id===id;})[0]; if(id&&!i) return; if(!PP.d) return;
  var R=ppRoutes(), nat=function(x,y){return x.localeCompare(y,undefined,{numeric:true});}, uniq=function(l){return [...new Set(l.filter(Boolean))].sort(nat);}, dl=function(n,l){return '<datalist id="'+n+'">'+l.map(function(x){return '<option value="'+esc(x)+'"></option>';}).join('')+'</datalist>';};
  ppLay.querySelector('#pu-t').textContent=i?'Modifier le PU loupé':'Nouveau PU loupé';
  ppLay.querySelector('#pu-b').innerHTML='<label for="pu-d">Date</label><input type="date" id="pu-d" max="'+todayIso()+'" value="'+(i?i.d:todayIso())+'"><label for="pu-c">Nom du client</label><input id="pu-c" list="pu-lc" maxlength="150" autocomplete="off" value="'+esc(i?i.client:'')+'">'+
    '<div class="pp-2"><div><label for="pu-r">Route</label><input id="pu-r" list="pu-lr" maxlength="40" autocomplete="off" spellcheck="false" placeholder="Ex : SXVB" value="'+esc(i?i.route:'')+'"></div><div><label for="pu-p">Partenaire</label><input id="pu-p" list="pu-lp" maxlength="120" autocomplete="off" value="'+esc(i?i.part:'')+'"></div></div>'+
    '<label for="pu-x">Détail</label><textarea id="pu-x" maxlength="1500" placeholder="Ex : client fermé à 17 h, chauffeur passé à 17 h 20">'+esc(i?i.detail:'')+'</textarea>'+
    dl('pu-lc',uniq(PP.d.pul.map(function(x){return x.client;})))+dl('pu-lr',Object.keys(R).sort(nat))+dl('pu-lp',uniq(Object.keys(R).map(function(k){return R[k].n;}).concat(PP.d.pul.map(function(x){return x.part;}))))+ppBas(id);
  ppF0={go:function(){ var d=ppVal('pu-d'), c=ppVal('pu-c'); if(!d||d>todayIso()) return ppManque('pu-d',d?'La date est dans le futur':'Choisis la date'); if(!c) return ppManque('pu-c','Écris le nom du client');
      var n={id:i?i.id:ppId(),d:d,client:c,route:ppVal('pu-r').toUpperCase(),part:ppVal('pu-p'),detail:ppVal('pu-x'),par:i?i.par:(ME.prenom||'')};
      if(i){ PP.d.pul=PP.d.pul.map(function(x){return x.id===i.id?n:x;}); } else PP.d.pul.push(n);
      ppFerme(); ppEnv('pul_save',{id:n.id,date:d,client:c,route:n.route,part:n.part,detail:n.detail},i?'PU loupé modifié':'PU loupé ajouté'); },
    del:function(){ ppPuSup(i.id); }};
  ppLay.querySelector('#overlayPu').classList.add('on'); if(!i) ppLay.querySelector('#pu-c').focus();
}
function ppPuSup(id){ var i=PP.d.pul.filter(function(x){return x.id===id;})[0]; if(!i) return;
  ask('Supprimer ce PU loupé ?',i.client+(i.route?' · '+i.route:'')+' · '+dJour(i.d),'Supprimer').then(function(o){ if(!o) return; ppFerme(); PP.d.pul=PP.d.pul.filter(function(x){return x.id!==id;}); ppEnv('pul_del',{id:id},'PU loupé supprimé'); }); }
/* ---------- onglet « PU loupés » ---------- */
function plListe(){
  var q=PP.q.trim().toLowerCase(), l=PP.d.pul.filter(function(p){return !q||[p.client,p.route,p.part,p.detail,dJour(p.d)].join(' ').toLowerCase().indexOf(q)>=0;}), w=pdW(), by={};
  l.forEach(function(p){(by[p.d]=by[p.d]||[]).push(p);});
  if(!l.length) return '<div class="empty">'+(q?'Aucun PU loupé ne correspond à la recherche.':'Aucun PU loupé noté pour l\'instant.'+(w?' Le bouton « Nouveau PU loupé », en haut à droite, en ajoute un.':''))+'</div>';
  return '<div class="tw"><table class="simple pp-tb"><thead><tr><th>Client</th><th>Route</th><th>Partenaire</th><th>Détail</th><th>Noté par</th>'+(w?'<th></th>':'')+'</tr></thead>'+Object.keys(by).sort().reverse().map(function(d){
    return '<tbody><tr class="pp-j"><th colspan="'+(w?6:5)+'" scope="rowgroup">'+esc(dJour(d))+' <span class="tag">('+by[d].length+')</span></th></tr>'+by[d].map(function(p){
      return '<tr><td><b>'+esc(p.client)+'</b></td><td>'+esc(p.route||'—')+'</td><td>'+esc(p.part||'—')+'</td><td class="pp-dt">'+esc(p.detail||'—')+'</td><td>'+esc(p.par||'—')+'</td>'+(w?'<td class="pp-a"><button type="button" class="ico sm" data-pp="pu" data-id="'+esc(p.id)+'" title="Modifier" aria-label="Modifier">'+bi('pen')+'</button><button type="button" class="ico sm" data-pp="pusup" data-id="'+esc(p.id)+'" title="Supprimer" aria-label="Supprimer">'+bi('trash')+'</button></td>':'')+'</tr>';}).join('')+'</tbody>';}).join('')+'</table></div>';
}
function plRes(){ var D=PP.d, a=D.auj, l=dLun(a), n=function(x,y){return D.pul.filter(function(p){return p.d>=x&&p.d<=y;}).length;}, c=function(t,v){return '<span class="pp-c">'+t+' <b>'+v+'</b></span>';}; return c('Aujourd\'hui',n(a,a))+c('Cette semaine',n(l,a))+c('Semaine -1',n(dPlus(l,-7),dPlus(l,-1))); }
function plDraw(){
  if(!plBox||!plBox.isConnected) return; var r=plBox.querySelector('#plR'), t=plBox.querySelector('#plT');
  if(!PP.d){ r.innerHTML=''; t.innerHTML=PP.err?'<div class="banner bad">'+esc(PP.err)+' <button type="button" class="s" data-pp="again">Réessayer</button></div>':(window.SK?SK.cards(4):'<p class="mu">Chargement…</p>'); return; }
  r.innerHTML=plRes(); t.innerHTML=plListe();
}
function pul(box){
  css(); closeAll(); ppFerme(); svBox=null; PP.q='';
  plBox=document.createElement('div'); plBox.className='dbf dpf-w pp-w'; box.innerHTML=''; box.appendChild(plBox);
  plBox.innerHTML='<div class="pp-b"><div id="plR"></div><input type="search" id="plQ" placeholder="Chercher un client, une route, un partenaire" aria-label="Chercher dans les PU loupés" autocomplete="off"></div><div id="plT"></div>';
  plBox.addEventListener('click',ppClic); plBox.querySelector('#plQ').addEventListener('input',function(e){ PP.q=e.target.value; plDraw(); });
  ppHead(box,'pul'); ppPeek(); plDraw(); ppLoad();
  if(IDX===null){ var pk=null; try{ pk=window.lcPeek&&window.lcPeek('dbf_index',{}); }catch(e){} if(pk&&pk.rows) useIdx(pk); else api('dbf_index',idxReq()).then(useIdx,function(){}); }
}
/* ---------- Analyse : saisie des % du jour (enregistrée dès qu'on quitte la case) ---------- */
function ppInDef(){ if(mode==='day'&&dayDate) return dayDate; if(result) return repIso(); var s=savedDates(); return s.length?s[s.length-1]:todayIso(); }
var ppInSig=function(){ var r=PP.d.kpi[ppJ]||{}; return [ppJ,r.dex,r.spk,PP.d.pul.filter(function(p){return p.d===ppJ;}).length].join('|'); };
function ppInDraw(){
  var z=host&&host.querySelector('#dbfKpi'); if(!z) return;
  if(tab!=='anom'||view==='report'||IDX===null||!PP.d){ z.innerHTML=''; z.removeAttribute('data-s'); return; }
  var def=ppInDef(); if(def!==ppJ0){ ppJ0=def; ppJ=def; }
  if(z.contains(document.activeElement)&&/^(INPUT)$/.test(document.activeElement.tagName)&&(z.getAttribute('data-s')||'').split('|')[0]===ppJ) return;   /* saisie en cours : on ne touche à rien */
  if(z.getAttribute('data-s')===ppInSig()) return;
  var r=PP.d.kpi[ppJ]||{}, n=PP.d.pul.filter(function(p){return p.d===ppJ;}).length; z.setAttribute('data-s',ppInSig());
  z.innerHTML='<div class="pp-s"><b class="pp-st">'+bi('stats')+'KPI du jour</b><label>Journée<input type="date" id="pp-j" max="'+todayIso()+'" value="'+ppJ+'"></label>'+
    PPK.filter(function(K){return K.pc;}).map(function(K){return '<label>'+K.t+'<span class="pp-pc"><input inputmode="decimal" autocomplete="off" data-ppk="'+K.k+'" value="'+(r[K.k]==null?'':String(r[K.k]).replace('.',','))+'" placeholder="—">%</span></label>';}).join('')+
    '<span class="pp-sp">PU loupés <b>'+n+'</b><button type="button" class="s" data-pp="pul">Voir la liste</button></span></div>';
}
function ppInChange(e){
  var t=e.target; if(t.id==='pp-j'){ if(/^\d{4}-\d\d-\d\d$/.test(t.value)&&t.value<=todayIso()) ppJ=t.value; else toast('Choisis une date passée'); t.blur(); ppInDraw(); return; }
  var k=t.getAttribute&&t.getAttribute('data-ppk'); if(!k) return; var s=t.value.replace('%','').replace(',','.').trim(), v=s===''?null:Number(s), K=ppK(k), r=PP.d.kpi[ppJ]||{d:ppJ,dex:null,spk:null};
  if(v!=null&&(!isFinite(v)||v<0||v>100)){ toast('Écris un % entre 0 et 100'); t.value=r[k]==null?'':String(r[k]).replace('.',','); return; }
  if(v!=null) v=Math.round(v*100)/100; t.value=v==null?'':String(v).replace('.',','); if(v===r[k]) return;
  r[k]=v; PP.d.kpi[ppJ]=r; root.querySelector('#dbfKpi').setAttribute('data-s',ppInSig());   /* passer d'une case à l'autre avec Tab : rien n'est redessiné */
  var p={date:ppJ}; p[k]=v==null?'':v; ppEnv('pkpi_save',p,K.t+' du '+dCourt(ppJ)+(v==null?' effacé':' : '+ppN(K,v)));
}
/* réglages : targets */
function ppSetHTML(){
  var a=ppAdm(), c=(PP.d&&PP.d.cible)||{}; return '<section class="zone panel"><div class="zh"><h2>Targets des KPI</h2>'+(a&&PP.d?'<div class="tb"><button type="button" class="p" id="ppcsave">Enregistrer les targets</button></div>':'')+'</div><div class="seuils">'+
    PPK.map(function(K){return '<label><span>'+K.t+' : '+(K.b>0?'au moins':'au plus')+(K.pc?' (%)':' (nombre par jour)')+'</span><input inputmode="decimal" autocomplete="off" data-cib="'+K.k+'" placeholder="Aucune" value="'+(c[K.k]==null?'':String(c[K.k]).replace('.',','))+'"'+(a&&PP.d?'':' disabled')+'></label>';}).join('')+'</div><div class="mu" style="margin-top:8px">'+(a?'Dans Perf dialog, un chiffre est vert quand la target est atteinte, rouge sinon. Case vide : pas de couleur.':'Seul un administrateur du Debrief peut les changer.')+'</div></section>';
}
function ppSetSave(){
  var o={}, ko=null; root.querySelectorAll('[data-cib]').forEach(function(i){ var k=i.getAttribute('data-cib'), s=i.value.replace('%','').replace(',','.').trim(), v=Number(s); if(s==='') return; if(!isFinite(v)||v<0||v>(ppK(k).pc?100:999)) ko=ko||i; else o[k]=Math.round(v*100)/100; });
  if(ko){ toast('Valeur à corriger'); ko.focus(); return; } PP.d.cible=o; ppEnv('perf_cible',{cible:o},'Targets enregistrées'); render();
}
/* ---------- page « Perf Dialog Debrief » : présentation en plein écran, au niveau de l'agence, anomalies filtrées par sous-traitant ---------- */
function ppCourbe(K,c){
  var j=[0,1,2,3,4,5,6].map(function(i){var d=dPlus(c.lun,i); return {d:d,i:i,v:d<=c.J?c.val(d):null};}).filter(function(x){return x.i<5||x.v!=null;}), P=j.filter(function(x){return x.v!=null;}), cib=ppCib(K), P1=j.map(function(x){return {k:j.indexOf(x),v:c.val(dPlus(x.d,-7))};}).filter(function(x){return x.v!=null;});
  var W=320, x0=20, x1=252, y0=18, y1=52, X=function(k){return x0+(x1-x0)*k/(j.length-1);}, vs=P.concat(P1).map(function(p){return p.v;}).concat(cib==null?[]:[cib]), mn=Math.min.apply(null,vs), mx=Math.max.apply(null,vs), e=mx-mn||1, Y=function(v){return !vs.length?60:mx===mn?(y0+y1)/2:y1-(v-mn)/e*(y1-y0);};
  var pt=P.map(function(p){return {x:X(j.indexOf(p)),y:Y(p.v),v:p.v,d:p.d};}), s='';
  if(pt.length>1) s+='<path d="M'+pt[0].x+' 72L'+pt.map(function(p){return p.x.toFixed(1)+' '+p.y.toFixed(1);}).join('L')+'L'+pt[pt.length-1].x+' 72Z" fill="#F0F0F1"/>';
  s+='<path d="M'+(x0-10)+' 72H'+(x1+10)+'" stroke="#D9DADD"/>';
  if(cib!=null) s+='<path d="M'+(x0-10)+' '+Y(cib).toFixed(1)+'H'+(x1+10)+'" stroke="#D40511" stroke-width="1.8" stroke-dasharray="5 4"/><text x="'+(x1+15)+'" y="'+(Y(cib)-2).toFixed(1)+'" class="pd-c">target</text><text x="'+(x1+15)+'" y="'+(Y(cib)+11).toFixed(1)+'" class="pd-c">'+ppN(K,cib)+'</text>';
  if(P1.length>1) s+='<path d="M'+P1.map(function(p){return X(p.k).toFixed(1)+' '+Y(p.v).toFixed(1);}).join('L')+'" fill="none" stroke="#B4B8C0" stroke-width="1.8" stroke-linejoin="round"/>';
  if(pt.length>1) s+='<path d="M'+pt.map(function(p){return p.x.toFixed(1)+' '+p.y.toFixed(1);}).join('L')+'" fill="none" stroke="#1D1D1B" stroke-width="2.2" stroke-linejoin="round"/>';
  pt.forEach(function(p,i){ var g=pt[i-1], h=pt[i+1], bas=(g||h)&&(!g||g.y<p.y)&&(!h||h.y<p.y), cl=ppCl(K,p.v), J=p.d===c.J; s+='<circle cx="'+p.x.toFixed(1)+'" cy="'+p.y.toFixed(1)+'" r="'+(J?5.5:4)+'" fill="'+(cl==='pp-ok'?'#137A45':cl==='pp-ko'?'#C8101C':'#1D1D1B')+'" stroke="#fff" stroke-width="1.5"/><text x="'+p.x.toFixed(1)+'" y="'+(bas?p.y+17:p.y-10).toFixed(1)+'" class="pd-v">'+ppN(K,p.v,0)+'</text>'; });
  s+=j.map(function(x,k){return '<text x="'+X(k).toFixed(1)+'" y="88" class="pd-j'+(x.d===c.J?' on':'')+'">'+['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'][x.i]+'</text>';}).join('');
  return '<svg viewBox="0 0 '+W+' 92" role="img" aria-label="'+esc(K.t+', semaine en cours : '+(P.length?P.map(function(p){return dJour(p.d)+' '+ppN(K,p.v);}).join(', '):'pas de chiffre'))+'">'+s+(P1.length>1?'<path d="M'+(x1+24)+' 84h12" stroke="#B4B8C0" stroke-width="1.8"/><text x="'+(x1+40)+'" y="88">S-1</text>':'')+(P.length||P1.length>1?'':'<text x="'+(x0+x1)/2+'" y="40" class="pd-j">Pas encore de chiffre cette semaine</text>')+'</svg>';
}
function ppPgOuvre(){
  if(!PP.d||IDX===null){ toast('Chargement en cours, réessaie dans un instant'); return; }
  if(!ppPg){ ppPg=document.createElement('div'); ppPg.id='ppPage'; ppPg.className='pd'; ppPg.setAttribute('role','dialog'); ppPg.setAttribute('aria-modal','true'); ppPg.setAttribute('aria-label','Perf Dialog Debrief'); document.body.appendChild(ppPg);
    ppPg.addEventListener('click',function(e){ if(e.target.closest('#pdX')) return ppPgFerme(); if(e.target.closest('#pdP')) return ppPdf(e.target.closest('#pdP')); if(e.target.closest('#pdF')){ try{ if(document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }catch(x){} return; }
      var s=e.target.closest('[data-pdst]'); if(s){ ppSt=s.getAttribute('data-pdst'); ppPgDraw(); var n=[].filter.call(ppPg.querySelectorAll('[data-pdst]'),function(x){return x.getAttribute('data-pdst')===ppSt;})[0]; if(n) n.focus({preventScroll:true}); } });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&ppPg.classList.contains('on')&&!document.querySelector('#mAsk.on')){ e.stopPropagation(); ppPgFerme(); } },true);
    document.addEventListener('fullscreenchange',function(){ if(ppPg.classList.contains('on')) ppPgDraw(); }); addEventListener('resize',ppPgZoom); }
  ppSt=''; ppPg.classList.add('on'); ppPgZoom(); ppPgDraw(); ppPg.scrollTop=0; ppPg.querySelector('#pdX').focus({preventScroll:true});
}
function ppPgFerme(){ if(!ppPg||!ppPg.classList.contains('on')) return; ppPg.classList.remove('on'); ppPg.innerHTML=''; try{ if(document.fullscreenElement) document.exitFullscreen(); }catch(e){} var b=document.getElementById('ppBig'); if(b) b.focus({preventScroll:true}); }
/* taille calée sur l'écran : la page tient en entier, et grossit sur un grand écran */
function ppPgZoom(){ if(!ppPg||!ppPg.classList.contains('on')) return; var z=parseFloat(document.documentElement.style.zoom)||1, k=Math.min(innerWidth/1440,innerHeight/800); ppPg.style.zoom=innerWidth<1080?1/z:Math.min(2.4,Math.max(.88,k))/z; }
/* v4.430 : sur la page jaune, les mêmes demandes que dans Perf dialog (non excusées, la plus récente en haut) */
function ppPgDem(){
  var t=function(x,c){return '<section class="pd-g pd-q"><div class="pd-gh"><h2>'+PDT+'</h2>'+x+'</div>'+c+'</section>';};
  if(!PD.d) return t('','<p class="pd-0">'+esc(PD.err||'Chargement…')+'</p>');
  var S=pdListe(false), dh=function(v){var d=new Date(v); return dCourt(isoOf(d))+' à '+String(d.getHours()).padStart(2,'0')+' h '+String(d.getMinutes()).padStart(2,'0');};
  return t('<span><b>'+S.length+'</b></span>', S.length?'<div class="pd-qs"><table><thead><tr><th scope="col">Demande</th><th scope="col">Route</th><th scope="col">Pour</th><th scope="col">Demandé le</th><th scope="col">Répondu le</th><th scope="col">Délai</th></tr></thead><tbody>'+S.map(function(i){
    var nom=i.titre||i.client||i.bord[0]||'Suivi';
    return '<tr><td title="'+esc(nom)+'">'+esc(nom)+'</td><td>'+esc(i.routes.join(', ')||'—')+'</td><td title="'+esc(i.pour.join(', '))+'">'+esc(i.pour.join(', ')||'—')+'</td><td>'+dh(i.dem)+'</td><td>'+(i.rep?dh(i.rep):'<em>En attente</em>')+'</td><td>'+i.j+' j</td></tr>'; }).join('')+'</tbody></table></div>':'<p class="pd-0">Aucune demande sans réponse.</p>');
}
function ppPgDraw(){
  if(!ppPg||!ppPg.classList.contains('on')||!PP.d) return;
  var y=ppPg.scrollTop; ppPg.innerHTML=ppPgHTML(false); ppPg.scrollTop=y;
}
/* contenu de la page jaune ; pdf : sans les boutons du haut */
function ppPgHTML(pdf){
  var J=ppJJ(), rows=sxRows(), lun=dLun(J), nat=function(x,y){return x.localeCompare(y,undefined,{numeric:true});};
  var ic=function(n){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+DIC[n]+'</svg>';};
  var bloc=function(t,v,cl,x){return '<div class="pd-b '+cl+'"><small>'+t+'</small><b>'+v+'</b><span>'+x+'</span></div>';}, tr=function(t,x){return t?'<em class="'+(t.g>0?'g':t.g<0?'r':'')+'">'+t.t+'</em> '+x:x;};
  var tuiles=PPK.map(function(K){ var c=ppCalc(K,J), cl=function(v){return ppCl(K,v).replace('pp-ok','g').replace('pp-ko','r');};
    return '<section class="pd-k"><div class="pd-kh"><h2>'+K.t+'</h2><span>'+(ppCib(K)==null?'Pas de target':ppCibT(K))+'</span></div><div class="pd-kb">'+
      bloc(esc(dJour(J)),ppN(K,c.v),cl(c.v),c.v==null?'pas encore saisi':c.pv==null?'pas de veille':tr(ppTr(K,c.v,c.pv),'vs '+dCourt(c.pd)))+
      bloc(K.pc?'Moyenne semaine':'Moyenne par jour',ppN(K,c.s.v),cl(c.s.v),c.s.v==null?'pas de chiffre':c.s1.v==null?'pas de S-1':tr(ppTr(K,c.s.v,c.s1.v),'vs S-1'))+'</div>'+ppCourbe(K,c)+'</section>'; }).join('');
  /* sous-traitants présents cette semaine ou la semaine d'avant */
  var st={}; rows.forEach(function(r){ if(r.d>=dPlus(lun,-7)&&r.d<=J) st[r.pk]=r.pk==='?'?'Non identifié':(r.pk==='L|DHL'?'DHL':r.nom); });
  var stK=Object.keys(st).sort(function(a,b){var k=function(z){return z==='L|DHL'?0:(z==='?'?2:1);}; return k(a)-k(b)||nat(st[a],st[b]);}); if(ppSt&&!st[ppSt]) ppSt='';
  var no=SV.no.split(','), secs=SECTIONS.filter(function(s){return no.indexOf(s.type)<0;}), types=secs.map(function(s){return s.type;}), keep=ppSt?function(r){return r.pk===ppSt;}:function(){return true;};
  var M=function(iso){return sxModel({rows:rows,iso:iso,types:types,cf:SV.cf,keep:keep});}, S=M(J), saved=savedDates();
  var js=[0,1,2,3,4,5,6].map(function(i){return dPlus(lun,i);}).filter(function(d,i){return i<5||(d<=J&&saved.indexOf(d)>=0);}).map(function(d){return {d:d,m:d<=J&&saved.indexOf(d)>=0?M(d):null};});
  var fond=function(x,ref){var f=sxFond(x,ref); return f==='0'||f==='v'?'g':(f==='r'?'r':'n');};
  var lg=function(t,nom,i){ var s=sxVal(S.w[0],t), p=sxVal(S.w[1],t), q=sxTr(s,p); return '<tr class="'+(t==='T'?'pd-tt':'')+'"><th scope="row"><div>'+(i?ic(i):'')+esc(nom)+'</div></th>'+js.map(function(x){ var v=x.m?sxVal(x.m.j[0],t):null; return '<td><div class="'+(v==null?'':fond(v,sxVal(x.m.j[1],t)))+'">'+(v==null?'':sxN(v))+'</div></td>'; }).join('')+
    '<td class="pd-m"><div class="'+(s==null?'':fond(s,p))+'">'+(s==null?'':'<b>'+sxN(s)+'</b>'+(q?'<small>vs S-1 '+(q.s>0?'▲ ':q.s<0?'▼ ':'')+(q.s?q.t.replace('-','−'):'= stable')+'</small>':''))+'</div></td></tr>'; };
  var tab='<section class="pd-g"><div class="pd-gh"><h2>Anomalies</h2><div class="pd-f" role="group" aria-label="Sous-traitant">'+[['','Toute l\'agence']].concat(stK.map(function(k){return [k,st[k]];})).map(function(o){return '<button type="button" data-pdst="'+esc(o[0])+'" class="'+(ppSt===o[0]?'on':'')+'" aria-pressed="'+(ppSt===o[0])+'">'+esc(o[1])+'</button>';}).join('')+'</div></div>'+
    (secs.length?'<div class="pd-tw"><table><thead><tr><th scope="col">Anomalie</th>'+js.map(function(x){return '<th scope="col"'+(x.d===J?' class="on"':'')+'>'+JSEM[new Date(x.d+'T12:00:00').getDay()].slice(0,3)+' '+dCourt(x.d).slice(0,2)+'</th>';}).join('')+'<th scope="col">Moyenne par jour</th></tr></thead><tbody>'+secs.map(function(s){return lg(s.type,s.title,s.ic);}).join('')+lg('T','Total','')+'</tbody></table></div>':'<p class="pd-0">Aucune anomalie cochée dans Perf dialog.</p>')+
    '<p class="pd-n">'+(SV.cf?'Anomalies confirmées seulement.':'Toutes les anomalies, sauf les excusées.')+' Vert : zéro ou en baisse par rapport au jour d\'avant. Rouge : en hausse.'+(secs.length<SECTIONS.length?' '+secs.length+' types affichés sur '+SECTIONS.length+'.':'')+'</p></section>';
  var zone=function(z){ var l=PP.d.infos.filter(function(i){return i.zone===z&&(!i.fin||i.fin>=PP.d.auj);}); return '<section class="pd-z"><h2><i>'+ic(PPZ[z].ic)+'</i>'+PPZ[z].t+'</h2>'+(l.length?'<ul>'+l.map(function(i){return '<li>'+(ppIc(i.ic)||'<i class="pp-pt"></i>')+'<span>'+esc(i.t)+'</span></li>';}).join('')+'</ul>':'<p class="pd-0">Rien à signaler</p>')+'</section>'; };
  return '<div class="pd-h"><svg class="pd-lg" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 34V24M17 34V19M26 34V22M35 34V13" stroke="#1D1D1B" stroke-width="6"/><path d="M5 17l9-7 8 5L34 4M27 3.500h8v8" fill="none" stroke="#D40511" stroke-width="3"/></svg><h1>Perf Dialog Debrief</h1><p>Données du '+esc(jour(J))+'</p>'+(pdf?'':'<span class="pd-r"><button type="button" id="pdP" title="Télécharger cette page en PDF (A4 paysage)">PDF</button>'+(document.fullscreenEnabled?'<button type="button" id="pdF">'+(document.fullscreenElement?'Quitter le plein écran':'Plein écran')+'</button>':'')+'<button type="button" id="pdX">Fermer</button></span>')+'</div>'+
    '<div class="pd-p"><div class="pd-l"><div class="pd-ks">'+tuiles+'</div>'+tab+ppPgDem()+'</div><div class="pd-d">'+zone('news')+zone('team')+'</div></div>';
}
var PPCSS=".dbf .pp-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(290px,25%);gap:14px;align-items:start}.dbf .pp-g,.dbf .pp-d{min-width:0}.dbf .pp-d{display:flex;flex-direction:column;gap:12px}.dbf .pp-d .pp-q ul{max-height:none}.dbf .pp-d .pp-q li{display:block}.dbf .pp-d .pp-q li>.s{position:relative;z-index:1;float:right;margin:0 0 4px 8px}.dbf .pp-d .pp-q .pp-x>small{line-height:1.45}.dbf .pp-n{margin-left:auto;font-weight:700}.dbf .pp-q .dpf-qx .pp-x{opacity:.6}@media(max-width:1180px){.dbf .pp-cols{grid-template-columns:minmax(0,1fr)}}.pd .pd-qs{max-height:300px;overflow:auto}.dbf .pp-top{container-type:inline-size;margin:0 0 14px}.dbf .pp-in0{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:stretch}.dbf .pp-kg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.dbf .pp-k,.dbf .pp-z{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px;min-width:0;display:flex;flex-direction:column}.dbf .pp-kt,.dbf .pp-zh{display:flex;align-items:center;gap:9px;min-width:0;min-height:32px}.dbf .pp-kt b,.dbf .pp-zh b{font:700 var(--fs) var(--disp);color:var(--hi);line-height:1.2;min-width:0}.dbf .pp-kt .dbic,.dbf .pp-zh .dbic{width:28px;height:28px;border-radius:8px;flex:none}.dbf .pp-kt .dbic svg,.dbf .pp-zh .dbic svg{width:16px;height:16px}.dbf .pp-kv{font:700 32px/1.1 var(--disp);color:var(--ink);margin:0 0 2px;white-space:nowrap;font-variant-numeric:tabular-nums}.dbf .pp-ks{font-size:12.5px;color:var(--mut)}.dbf .pp-kt+.pp-ks{margin-top:8px}.dbf .pp-kd{margin:2px 0;line-height:1.35}.dbf .pp-kd+.pp-ks{margin-bottom:2px}.dbf .pp-kw{border-top:1px solid var(--line);padding-top:8px;margin-top:10px;display:grid;gap:1px;line-height:1.35}.dbf .pp-kw b{font:700 18px/1.25 var(--disp);color:var(--ink)}.dbf .pp-top .mu,.dbf .pp-t{font-size:12.5px}.dbf .pp-t{font-weight:700;white-space:nowrap;color:var(--mut)}.dbf .pp-top .pp-ok,.dbf .pp-t.pp-up{color:#14824a}.dbf .pp-top .pp-ko,.dbf .pp-t.pp-dn{color:#cf2230}html[data-theme=dark] .dbf .pp-top .pp-ok,html[data-theme=dark] .dbf .pp-t.pp-up{color:#5fd394}html[data-theme=dark] .dbf .pp-top .pp-ko,html[data-theme=dark] .dbf .pp-t.pp-dn{color:#ff7b84}.dbf .pp-l{appearance:none;background:none!important;border:0!important;box-shadow:none!important;padding:0!important;margin:6px 0 0;min-height:0!important;height:auto!important;color:var(--ink)!important;font-family:inherit!important;font-size:12.5px!important;font-weight:600!important;text-decoration:underline;text-underline-offset:3px;cursor:pointer;text-align:left;align-self:flex-start}.dbf .pp-kd .pp-l{margin:0}.dbf .pp-l:hover{text-decoration-thickness:2px}.dbf .pp-zh .s{margin:0 0 0 auto;display:inline-flex;align-items:center;gap:6px;flex:none}.dbf .pp-z ul{list-style:none;margin:8px 0 0;padding:0;max-height:300px;overflow:auto}.dbf .pp-z li{display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-top:1px solid var(--line);margin:0}.dbf .pp-z ul li:first-child{border-top:0;padding-top:4px}.dbf .pp-z>.mu{margin:10px 0 0}.dbf .pp-i{width:20px;height:20px;flex:none;display:grid;place-items:center;margin-top:1px;color:var(--ink)}.dbf .pp-i svg{width:20px;height:20px}.pp-pt::before,.dbfm i.pp-pt::before{content:\"\";width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.55;display:block}.dbf .pp-x{flex:1;min-width:0;white-space:pre-line;overflow-wrap:anywhere;line-height:1.4;color:var(--ink)}.dbf .pp-x small{display:block;color:var(--mut);font-size:12px}.dbf .pp-a{display:inline-flex;gap:2px;flex:none}.dbf .pp-a .ico{width:28px;height:28px;min-width:0;min-height:0;margin:0}.dbf td.pp-a{display:table-cell;white-space:nowrap;text-align:right;width:1%}.dbf td.pp-a .ico{display:inline-grid;place-items:center}@container (max-width:1040px){.dbf .pp-in0{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.dbf .pp-kg{grid-column:1/-1}}@container (max-width:1040px) and (min-width:781px){.dbf .pp-k{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:12px;align-content:start}.dbf .pp-kt,.dbf .pp-k>.pp-l{grid-column:1/-1}.dbf .pp-k>:is(.pp-ks,.pp-kv,.pp-kd){grid-column:1}.dbf .pp-kw{grid-column:2;grid-row:2/6;align-content:start;margin:8px 0 0;padding:0 0 0 12px;border-top:0;border-left:1px solid var(--line)}}@container (max-width:600px){.dbf .pp-k{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:12px;align-content:start}.dbf .pp-kt,.dbf .pp-k>.pp-l{grid-column:1/-1}.dbf .pp-k>:is(.pp-ks,.pp-kv,.pp-kd){grid-column:1}.dbf .pp-kw{grid-column:2;grid-row:2/6;align-content:start;margin:8px 0 0;padding:0 0 0 12px;border-top:0;border-left:1px solid var(--line)}.dbf .pp-in0{grid-template-columns:minmax(0,1fr)}.dbf .pp-kg{grid-template-columns:minmax(0,1fr)}}@media(max-width:1120px){#dbfHead .pp-lb{display:none}#dbfHead{flex-wrap:nowrap}#dbfHead button{white-space:nowrap}}.dbf .pp-b{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:space-between;margin:0 0 12px}.dbf .pp-b #plR{display:flex;flex-wrap:wrap;gap:8px 18px}.dbf .pp-b input{flex:0 1 340px;width:auto;min-width:0;margin:0}.dbf .pp-c{color:var(--mut)}.dbf .pp-c b{color:var(--ink);font-size:18px;margin-left:3px}.dbf .pp-tb{width:100%}.dbf .pp-tb td{vertical-align:middle}.dbf .pp-tb .pp-j th{text-align:left;background:color-mix(in srgb,var(--mut) 8%,var(--panel));color:var(--ink)!important;font-weight:700}.dbf .pp-dt{white-space:pre-line;overflow-wrap:anywhere;min-width:220px}.dbf #dbfKpi:not(:empty){margin-top:-12px}.dbf .pp-s{display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px 14px;margin:0 0 12px}.dbf .pp-s label{display:inline-flex;align-items:center;gap:8px;margin:0;color:var(--ink);font-size:var(--fs);font-weight:400;white-space:nowrap}.dbf .pp-s input{width:auto;margin:0}.dbf .pp-s .pp-pc input{width:78px;text-align:right}.dbf .pp-st{display:inline-flex;align-items:center;gap:8px;font:700 var(--fs) var(--disp);color:var(--hi)}.dbf .pp-pc{display:inline-flex;align-items:center;gap:6px}.dbf .pp-sp{display:inline-flex;align-items:center;gap:8px;margin-left:auto;white-space:nowrap}.dbf .pp-sp .s{margin:0}.dbfm#overlayInfo .sheet,.dbfm#overlayPu .sheet{max-width:640px}.dbfm .pp-h{margin:6px 0 0}.dbfm .pp-2{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}@media(max-width:560px){.dbfm .pp-2{grid-template-columns:1fr}}.dbfm .pp-ig{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px;max-height:236px;overflow:auto;padding:2px}.dbfm .pp-ig button{appearance:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:60px;padding:6px 4px;border-radius:10px;border:1px solid var(--line);background:color-mix(in srgb,var(--mut) 9%,transparent);color:var(--ink);cursor:pointer;font:inherit;min-width:0}.dbfm .pp-ig button:hover{border-color:var(--mut)}.dbfm .pp-ig button.on{border-color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--ink);background:color-mix(in srgb,var(--mut) 24%,transparent)}.dbfm .pp-ig svg{width:21px;height:21px}.dbfm .pp-ig i{width:21px;height:21px;display:grid;place-items:center}.dbfm .pp-ig small{font-size:11px;line-height:1.15;text-align:center;overflow-wrap:anywhere}.dbfm #pp-del{margin-right:auto;display:inline-flex;align-items:center;gap:6px}.pd{display:none;position:fixed;inset:0;z-index:78;background:#F1F2F4;color:#1D1D1B;overflow:auto;font:500 15px/1.35 'Barlow W',Barlow,Arial,sans-serif;font-variant-numeric:tabular-nums}.pd.on{display:flex;flex-direction:column}.pd *{box-sizing:border-box}.pd :is(h1,h2,p,ul,b,small,span,em,th,td,button,li){font-family:inherit!important;letter-spacing:0}.pd h1,.pd h2,.pd p{margin:0;color:inherit}.pd .pd-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;background:#FFCC00;border-bottom:3px solid #D40511;padding:9px 34px;flex:none}.pd .pd-lg{width:34px;height:34px;flex:none}.pd h1{font-size:25px;font-weight:700;line-height:1.1}.pd .pd-h p{font-size:16px;font-weight:600}.pd .pd-r{margin-left:auto;display:flex;gap:8px}.pd .pd-h button{appearance:none;background:transparent;border:1.5px solid #1D1D1B;border-radius:99px;color:#1D1D1B;font-size:14px!important;font-weight:600;line-height:1.2!important;padding:5px 15px!important;min-height:32px!important;margin:0!important;cursor:pointer}.pd .pd-h button:hover{background:#1D1D1B;color:#FFCC00}.pd button:focus-visible{outline:3px solid #1D1D1B;outline-offset:2px}.pd .pd-p{flex:1 0 auto;display:grid;grid-template-columns:minmax(0,2.35fr) minmax(280px,1fr);gap:14px;padding:14px 34px 18px;align-items:stretch}.pd .pd-l{display:flex;flex-direction:column;gap:14px;min-width:0}.pd .pd-d{display:flex;flex-direction:column;gap:14px;min-width:0}.pd .pd-ks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.pd section{background:#fff;border:1px solid #D3D5DA;border-radius:14px;min-width:0}.pd .pd-k{padding:11px 12px 6px;display:flex;flex-direction:column}.pd .pd-kh{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin-bottom:9px}.pd .pd-kh h2{background:#FFCC00;border-radius:99px;padding:3px 12px;font-size:15px;font-weight:700}.pd .pd-kh span{color:#5F6470;font-size:13.5px}.pd .pd-kb{display:grid;grid-template-columns:1fr 1fr;gap:6px}.pd .pd-b{border:1.5px solid #E1E3E7;background:#F2F3F5;border-radius:9px;padding:6px 6px 7px;text-align:center;display:flex;flex-direction:column;min-width:0}.pd .pd-b small{font-size:12.5px;color:inherit;font-weight:600}.pd .pd-b b{font-size:25px;font-weight:700;line-height:1.15}.pd .pd-b span{font-size:12.5px;font-weight:600}.pd em{font-style:normal;font-weight:700;white-space:nowrap;color:#4A4F5A}.pd em.g{color:#0F6E3D}.pd em.r{color:#B80D19}.pd .g{background:#D9EFE1;border-color:#A3D1B4!important;color:#0F6E3D}.pd .r{background:#FADCDE;border-color:#EBA5AA!important;color:#B80D19}.pd .n{background:#E9EBEF;border-color:#D0D4DB!important;color:#1D1D1B}.pd em.g,.pd em.r{background:none}.pd .pd-b span{color:#3F434C}.pd .pd-k svg{width:100%;height:auto;display:block;margin-top:auto}.pd svg text{font-family:'Barlow W',Barlow,Arial,sans-serif;font-size:12.5px;fill:#5F6470}.pd svg .pd-v{text-anchor:middle;font-weight:600;fill:#1D1D1B;font-size:13px;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.pd svg .pd-j{text-anchor:middle}.pd svg .pd-j.on{font-weight:700;fill:#1D1D1B}.pd svg .pd-c{font-weight:600;fill:#C8101C}.pd .pd-g{padding:11px 10px 9px;display:flex;flex-direction:column;flex:1 0 auto}.pd .pd-gh{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:0 4px;margin-bottom:4px}.pd .pd-gh h2{font-size:20px;font-weight:700}.pd .pd-f{display:flex;flex-wrap:wrap;gap:6px}.pd .pd-f button{appearance:none;background:#fff;border:1.5px solid #C2C6CE;border-radius:99px;color:#1D1D1B;font-size:14px!important;font-weight:600;line-height:1.2!important;padding:5px 13px!important;min-height:31px!important;margin:0!important;cursor:pointer}.pd .pd-f button:hover{border-color:#1D1D1B}.pd .pd-f button.on{background:#FFCC00;border-color:#FFCC00}.pd .pd-tw{flex:1;display:flex;overflow-x:auto}.pd table{width:100%;border-collapse:separate;border-spacing:3px;background:none;table-layout:fixed;min-width:640px;height:100%}.pd th,.pd td{padding:0!important;border:0!important;background:none!important;height:27px;font-size:15px!important;line-height:1.2!important;text-align:center;vertical-align:middle}.pd thead th{height:26px;color:#5F6470!important;font-size:13.5px!important;text-transform:none!important;font-weight:600}.pd thead th.on{color:#1D1D1B!important;font-weight:700}.pd thead th:first-child{width:25%}.pd thead th:last-child{width:19%}.pd td>div,.pd tbody th>div{height:100%;min-height:27px;border-radius:8px;border:1.5px solid #F6F6F8;background:#F6F6F8;display:flex;align-items:center;justify-content:center;font-weight:600}.pd tbody th>div{justify-content:flex-start;gap:9px;background:#F2F3F5;border-color:#F2F3F5;padding:2px 11px;text-align:left;color:#1D1D1B;line-height:1.15}.pd tbody th svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.pd td>div.g{background:#D9EFE1}.pd td>div.r{background:#FADCDE}.pd td>div.n{background:#E9EBEF}.pd .pd-m>div{gap:9px}.pd .pd-m b{font-size:17px;font-weight:700}.pd .pd-m small{font-size:12.5px;font-weight:600;white-space:nowrap}.pd .pd-tt th>div{background:#FFCC00;border-color:#FFCC00;font-weight:700}.pd .pd-n{color:#5F6470;font-size:13px;padding:6px 5px 0}.pd .pd-0{color:#5F6470;padding:6px 4px}.pd .pd-z{border-top:6px solid #1D1D1B;padding:13px 14px 8px}.pd .pd-z h2{display:flex;align-items:center;gap:11px;font-size:21px;font-weight:700;margin-bottom:5px}.pd .pd-z h2 i{width:34px;height:34px;border-radius:8px;background:#1D1D1B;color:#FFCC00;display:grid;place-items:center;flex:none}.pd .pd-z svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}.pd .pd-z ul{list-style:none;margin:0;padding:0}.pd .pd-z li{display:flex;gap:11px;align-items:flex-start;padding:10px 0;border-top:1px solid #D3D5DA;font-size:16.5px;margin:0}.pd .pd-z li:first-child{border-top:0}.pd .pd-z li span{white-space:pre-line;overflow-wrap:anywhere;min-width:0}.pd .pd-z li svg,.pd .pd-z li i{margin-top:1px}.pd .pd-z li i{width:20px;height:20px;display:grid;place-items:center;flex:none}@media(max-width:1080px){.pd .pd-p{grid-template-columns:minmax(0,1fr);padding:12px 14px}.pd .pd-h{padding:9px 14px}.pd .pd-d{display:grid;grid-template-columns:1fr 1fr;align-items:start}}@media(max-width:760px){.pd .pd-ks,.pd .pd-d{grid-template-columns:minmax(0,1fr)}}@font-face{font-family:'Barlow W';font-weight:500;font-display:swap;src:url(data:font/woff2;base64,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) format('woff2')}@font-face{font-family:'Barlow W';font-weight:600;font-display:swap;src:url(data:font/woff2;base64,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) format('woff2')}@font-face{font-family:'Barlow W';font-weight:700;font-display:swap;src:url(data:font/woff2;base64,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) format('woff2')}";
var SVCSS='.dbf .dpf-r th small,.dbf .dpf-g th small{display:block;font-weight:400;color:var(--mut);font-size:12px;letter-spacing:0;text-transform:none;white-space:nowrap}.dbf .dpf-r .dpf-n,.dbf .dpf-g td{text-align:center;white-space:nowrap}.dbf .dpf-r .dpf-c{display:inline-flex;align-items:center;gap:9px}.dbf .dpf-r .dbic{width:26px;height:26px;border-radius:8px}.dbf .dpf-r .dbic svg{width:15px;height:15px}.dbf .dpf-r .dpf-gg{background:rgba(128,138,158,.12)}.dbf .dpf-r .dpf-dl{border-left:4px double var(--mut)!important}.dbf .dpf-r .dpf-dr{border-right:4px double var(--mut)!important}.dbf .dpf-r tfoot td{border-top:2px solid var(--line)}'+
  '.dbf .dpf-t{display:inline-block;margin-left:7px;font-weight:700;font-size:12px;white-space:nowrap}.dbf .dpf-t.dpf-up{color:#d92d3a}.dbf .dpf-t.dpf-dn{color:#1f9a57}.dbf .dpf-t.dpf-eq{color:var(--mut)}html[data-theme=dark] .dbf .dpf-t.dpf-up{color:#ff7b84}html[data-theme=dark] .dbf .dpf-t.dpf-dn{color:#5fd394}'+
  '.dbf .dpf-h{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin:0 0 12px}.dbf .dpf-h .seg2{flex-wrap:wrap}.dbf .dpf-h select{width:auto;max-width:100%;margin:0}.dbf .dpf-h .dpf-m{margin-left:auto}'+
  '.dbf td.dpf-f0{background:color-mix(in srgb,#22a35a 40%,var(--panel))!important}.dbf td.dpf-fv{background:color-mix(in srgb,#22a35a 13%,var(--panel))!important}.dbf td.dpf-fr{background:color-mix(in srgb,#e5484d 13%,var(--panel))!important}.dbf td.dpf-f0,.dbf td.dpf-f0 b,.dbf td.dpf-f0 .dpf-t,.dbf .dpf-g tbody tr[class]>th b{color:var(--ink)!important;opacity:1}.dbf .dpf-w1{margin:0}.dbf .dpf-qh{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between;margin:26px 0 0}.dbf .dpf-h2{font:700 var(--fs-t) var(--disp);margin:0;color:var(--hi)}.dbf .dpf-h3{font:700 var(--fs) var(--disp);margin:14px 0 8px}.dbf .dpf-h3 .mu,.dbf .dpf-h3 .tag{font-weight:400}.dbf .dpf-q td,.dbf .dpf-q th{vertical-align:middle}.dbf .dpf-q small{display:block;color:var(--mut);font-size:12px}.dbf .dpf-q td:last-child .s{margin:0}.dbf .dpf-qx td{opacity:.5}.dbf .dpf-qx td:last-child{opacity:1}.dbf .dpf-qa{display:inline-block;padding:3px 10px;border-radius:999px;background:color-mix(in srgb,#e5484d 16%,var(--panel));color:var(--ink);font-weight:700}.dbf .dpf-q0{margin:0 0 6px}.dbf .dpf-g{width:100%;border-collapse:separate;border-spacing:0;overflow:visible!important}.dbf .dpf-g th,.dbf .dpf-g td{padding:3px 6px;line-height:1.2;vertical-align:middle;border-bottom:1px solid var(--line);font-size:var(--fs)}.dbf .dpf-g thead th{vertical-align:bottom;text-align:center;font-weight:700;white-space:nowrap}.dbf .dpf-g th:first-child{position:sticky;left:0;z-index:2;text-align:left;background:var(--panel);border-right:1px solid var(--line)}.dbf .dpf-g tbody th{white-space:nowrap;color:var(--ink)}.dbf .dpf-g thead small{font-size:11.5px!important}.dbf .dpf-g .dpf-c{display:inline-flex;align-items:center;gap:8px}.dbf .dpf-g .dbic{width:26px;height:26px;border-radius:8px}.dbf .dpf-g .dbic svg{width:15px;height:15px}.dbf .dpf-g .dpf-fin{border-right:4px double var(--mut)!important}.dbf .dpf-g .dpf-hl{background:rgba(128,138,158,.12)}.dbf .dpf-g td>b{display:block}.dbf .dpf-g .dpf-t{margin:1px 0 0}.dbf .dpf-g .dpf-tt>*{border-top:2px solid var(--bd2,var(--line))}.dbf .dpf-g tbody tr:last-child>*{border-bottom:0}.dbf .dpf-g .dpf-z b,.dbf .dpf-g .dpf-na b{color:var(--mut);font-weight:400}.dbf .dpf-p{margin:8px 2px 0}';
/* v4.393 : tuiles KPI et lignes du tableau du Perf dialog plus basses ; demandes sur la page jaune */
var BASCSS=".dbf .pp-cols .dpf-g td,.dbf .pp-cols .dpf-g tbody th{height:38px;padding-top:4px;padding-bottom:4px}.dbf .pp-cols .dpf-g thead th{padding-top:8px;padding-bottom:8px}.dbf .dpf-g td b,.dbf .dpf-g td .dpf-t{display:inline-block!important;vertical-align:baseline}.dbf .dpf-g td .dpf-t{margin:0 0 0 4px!important;font-size:11px}.dbf .pp-top{margin-bottom:10px}.dbf .pp-in0,.dbf .pp-kg{gap:8px}.dbf .pp-k,.dbf .pp-z{padding:6px 10px!important}.dbf .pp-kt,.dbf .pp-zh{min-height:24px;gap:7px}.dbf .pp-kt .dbic,.dbf .pp-zh .dbic{width:22px;height:22px;border-radius:6px}.dbf .pp-kt .dbic svg,.dbf .pp-zh .dbic svg{width:13px;height:13px}.dbf .pp-kt b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}@container (min-width:900px){.dbf .pp-in0{grid-template-columns:minmax(0,1fr)}}.dbf .pp-kt+.pp-kl{margin-top:2px}.dbf .pp-kl{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 10px}.dbf .pp-kv{font-size:22px;line-height:1.15;margin:0}.dbf .pp-kd{margin:0}.dbf .pp-kc{display:flex;flex-wrap:wrap;gap:0 10px;line-height:1.3}.dbf .pp-kc .pp-l{margin:0!important;padding:0!important;min-height:0!important;height:auto!important;line-height:1.3}.dbf .pp-kw{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;margin-top:4px;padding-top:4px;line-height:1.25}.dbf .pp-kw b{font-size:14px}.dbf .dpf-g th,.dbf .dpf-g td{padding:0 6px!important;height:23px;line-height:1.15!important;font-size:13px!important}.dbf .dpf-g thead th{padding-bottom:3px!important;line-height:1.2!important}.dbf .dpf-g .dpf-c{display:inline-flex;align-items:center;gap:6px}.dbf .dpf-g .dbic{width:18px;height:18px;border-radius:5px}.dbf .dpf-g .dbic svg{width:12px;height:12px}.dbf table.dpf-q th,.dbf table.dpf-q td{padding:2px 8px!important;line-height:1.2!important}.dbf table.dpf-q td .s{min-height:0!important;height:22px!important;padding:0 8px!important}"
  +".pd .pd-k svg{overflow:visible;box-sizing:border-box;padding-top:9px}.pd .pd-k{padding:7px 10px 3px}.pd .pd-kh{margin-bottom:5px}.pd .pd-kh h2{padding:1px 10px}.pd .pd-b{padding:2px 6px 3px}.pd .pd-b b{font-size:20px;line-height:1.1}.pd .pd-b small,.pd .pd-b span{font-size:12px;line-height:1.25}"
  +".pd .pd-q{flex:none}.pd .pd-gh span{color:#5F6470;font-size:13.5px}.pd .pd-q table{height:auto;border-spacing:0;min-width:0}.pd .pd-q th,.pd .pd-q td{height:23px;font-size:13.5px!important;text-align:left;padding:0 6px!important;border-bottom:1px solid #E9EBEF!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pd .pd-q thead th{width:auto}.pd .pd-q thead th:first-child{width:30%}.pd .pd-q thead th:last-child{width:8%}.pd .pd-q em{font-style:normal;font-weight:700;color:#C8101C}";
var DISTCSS="\n.dists{display:inline-flex;flex-wrap:wrap;gap:6px}\n:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root .tag.dist.dr{background:rgba(229,72,77,.2)!important;border:1px solid rgba(229,72,77,.75)!important;color:#ff9a9e!important}\n:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root .tag.dist.do{background:rgba(245,140,30,.2)!important;border:1px solid rgba(245,140,30,.75)!important;color:#ffb56b!important}\n:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root .tag.dist.dg{background:rgba(34,163,90,.2)!important;border:1px solid rgba(34,163,90,.75)!important;color:#7fdba5!important}\n:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root[data-theme=light] .tag.dist.dr{color:#b01e26!important;background:rgba(229,72,77,.16)!important}\n:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root[data-theme=light] .tag.dist.do{color:#9a4a00!important;background:rgba(245,140,30,.2)!important}\n:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root:root[data-theme=light] .tag.dist.dg{color:#11663a!important;background:rgba(34,163,90,.17)!important}";
function css(){ if(document.getElementById('dbfCss')) return; var st=document.createElement('style'); st.id='dbfCss'; st.textContent=CSS+LIVCSS+PRXCSS+SVCSS+PPCSS+BASCSS+DISTCSS; document.head.appendChild(st); }

/* ---------- rapport final ---------- */
/* rapport : un onglet par partenaire, une section par anomalie, un tableau par route */
var repTab=null;
function repContent(key){
  mailG=key;
  var gl=(groups().filter(function(g){return g.key===key;})[0]||{}).label||'';
  var h='<h1 style="font:700 var(--fs-t) var(--disp);margin:0">Rapport Debrief — '+esc(gl)+'</h1>';
  var any=false, N=0;
  var cpb=function(i){return '<button type="button" class="s" data-rcp="'+i+'" data-rkey="'+esc(key)+'" title="Copier ce tableau" aria-label="Copier ce tableau" style="margin-left:8px;vertical-align:middle">'+copyIcon()+'</button>';};
  var byRoute=function(list,fn){
    var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);});
    o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});
  };
  var mx=matrixModel(key);
  var rc=repRecap(key);
  if(rc.cats.length){ h+=recapHTML(rc,'cat',cpb(N++))+recapHTML(rc,'route',cpb(N++)); }
  if(mx){ any=true; h+='<h2 class="rsec"><span class="u">Échecs de livraison et pauses par route</span>'+cpb(N++)+'</h2><div class="tw">'+mxHTML(mx,'font-family:Calibri,Arial,sans-serif;')+'</div>'; }
  SECTIONS.forEach(function(s){
    var list=mailList(s); if(!list.length) return; any=true;
    var cols=MCOLS[s.type].filter(function(k){return k!=='route';});
    if(s.type!=='ROUTEA'&&s.type!=='AUTH'&&s.type!=='HOR'&&cols.indexOf('bord')<0) cols.splice(cols.indexOf('cmt')<0?cols.length:cols.indexOf('cmt'),0,'bord');
    h+='<h2 class="rsec">'+dico(s.ic)+'<span class="u">'+esc(s.title+(s.type==='TW'?' — tolérance '+twLabel():''))+'</span> <span class="tag">('+list.length+')</span></h2>';
    byRoute(list,function(a){return a.routeLabel;}).forEach(function(rg){
      var l=rg[1], cc=cols.filter(function(k){return k!=='cmt'||l.some(function(a){return dec(a).comment;});});
      var withSt=l.some(function(a){var x=dec(a).status;return x==='confirmed'||x==='check';});
      var head=cc.map(function(k){return k==='bord'?'Bordereau / Bkg Ref':CV[k][0];}); if(withSt) head.push('Statut');
      var rows=l.map(function(a){
        return '<tr data-id="'+esc(a.id)+'" tabindex="0">'+cc.map(function(k){
          if(k==='bord') return '<td class="bord">'+(a.hwbs&&a.hwbs.length?hwbLinks(a.hwbs):(a.bordereau?hwbLinks(a.bordereau):(a.ref?'Bkg '+esc(a.ref):'—')))+'</td>';
          if(k==='customer') return '<td>'+esc(custLabel(a))+(a.merged>1?' <span class="mu">×'+a.merged+'</span>':'')+'</td>';
          return '<td>'+esc(CV[k][1](a))+'</td>';
        }).join('')+(withSt?'<td>'+stPill(dec(a))+'</td>':'')+'</tr>';
      });
      var dn=drvName(key,l[0].route);
      h+='<h3 class="rh">Route '+esc(rg[0])+' <span class="mu">('+l.length+')'+(dn?' · '+esc(dn):'')+'</span>'+cpb(N++)+'</h3><div class="tw"><table class="simple"><thead><tr>'+head.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    });
  });
  var nl=mailNotes();
  if(nl.length){ any=true;
    h+='<h2 class="rsec">'+dico('note')+'<span class="u">Route Notes</span> <span class="tag">('+nl.length+')</span></h2>';
    byRoute(nl,function(n){return n.routeLabel;}).forEach(function(rg){
      var dn=drvName(key,rg[1][0].route);
      h+='<h3 class="rh">Route '+esc(rg[0])+' <span class="mu">('+rg[1].length+')'+(dn?' · '+esc(dn):'')+'</span>'+cpb(N++)+'</h3><div class="tw"><table class="simple"><thead><tr><th>Note</th><th>Date et heure</th><th>Saisi par</th></tr></thead><tbody>'+rg[1].map(function(n){return '<tr><td>'+esc(n.note)+'</td><td>'+esc(fmtWhen(n.when))+'</td><td>'+esc(n.by)+'</td></tr>';}).join('')+'</tbody></table></div>';
    });
  }
  if(!any) h+='<div class="empty">Rien à afficher pour cet onglet.</div>';
  return h;
}
function reportView(){
  var gs=groups(), flt=selHTML();
  if(!gs.length) return flt+'<section class="zone"><div class="empty">'+(SECTIONS.some(function(s){return selOn(s.type);})||selOn('NOTES')?'Aucune anomalie retenue.':'Aucun type d\'anomalie coché.')+'</div></section>';
  if(repTab&&!gs.some(function(g){return g.key===repTab;})) repTab=null;
  var h=flt+'<div class="rtiles">'+gs.map(function(g){
    return '<div class="card'+(g.key===repTab?' on':'')+'"><div class="name">'+esc(g.label)+'</div><div class="mu">'+g.n+' anomalie'+(g.n>1?'s':'')+'</div><div class="tb">'+
      '<button type="button" class="'+(g.key===repTab?'p':'s')+'" data-ract="show" data-rkey="'+esc(g.key)+'">Afficher</button>'+
      '<button type="button" class="s" data-ract="pdf" title="Télécharger en PDF" aria-label="Télécharger en PDF" data-rkey="'+esc(g.key)+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 15h6M9 18h4"/></svg></button>'+
      '<button type="button" class="s" data-ract="copy" title="Copier le rapport" aria-label="Copier le rapport" data-rkey="'+esc(g.key)+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg></button></div></div>';
  }).join('')+'</div>';
  if(repTab) h+='<section class="zone panel" id="repCopy">'+repContent(repTab)+'</section>';
  else h+='<div class="empty">Clique sur « Afficher » pour voir le rapport d\'un livreur ou d\'un sous-traitant.</div>';
  return h;
}
/* ---------- fenêtre d'une anomalie ---------- */
var cur=null;
function findA(id){return result&&result.anomalies.filter(function(a){return a.id===id;})[0];}
function openModal(id){
  var a=findA(id); if(!a) return; cur=a; var d=dec(a), rule=hasRule(a);
  $('#m-title').textContent=sectionOf(a.type).title;
  $('#m-sub').textContent='Route '+a.routeLabel+(partnerOf(a)?' · '+partnerOf(a).name:'');
  var rows=[['Route',a.routeLabel]];
  if(a.customer) rows.push(['Nom du client',custLabel(a)]);
  if(a.address&&a.type!=='AUTH') rows.push(['Adresse',a.address]);
  if(a.type==='AUTH') rows.push(['Téléphone',a.phone||'—']);
  if(a.type!=='ROUTEA'){ if(a.hwbs&&a.hwbs.length) rows.push(['Bordereau',a.hwbs.join(', ')]); else if(a.ref) rows.push(['Bkg Ref',a.ref]); }
  var pp=partnerOf(a); if(pp) rows.push([pp.kind==='L'?'Livreur DHL':'Sous-traitant',pp.name]);
  var lvn=livOf(a.route); if(lvn) rows.push(['Livreur (liste '+LIV.feuille+')',lvn]);
  if(a.signataire!=null&&a.type!=='AUTH') rows.push(['Signataire',a.signataire]);
  if(a.type==='TW'){ rows.push(['Écart TW',a.twDiff]); rows.push(['Checkpoint',a.checkpoint]); }
  if(a.type==='DEX'){ rows.push(['Checkpoint',a.checkpoint+(a.time?' à '+a.time:'')]); rows.push(['Motif',a.remark||'—']); rows.push(['Demande du client',a.ins||'Aucune']); if(a.tw||a.twDiff) rows.push(['Créneau du client',(a.tw||'—')+(a.twDiff?' (écart '+a.twDiff+')':'')]); if(a.autoExc) rows.push(['Excusé d\'office',a.autoExc]); }
  if(/^PR(SD|AU|MD)$/.test(a.type)){ rows.push(['Déposé au relais',(a.relais||'—')+(a.time?' à '+a.time:'')]); rows.push(['Demande du client',a.ins||'Aucune']); if(a.pro) rows.push(['Proactive','Oui']); }
  if(a.type==='FNH'){ rows.push(['NH',a.nhTime+' · à '+geoTxt(a.ecart)+' de l\'adresse']); rows.push(['Dépôt en relais (HN)',(a.relais?a.relais+' ':'')+'à '+a.time+(a.delta?' ('+a.delta+' min après)':' (même minute)')]); rows.push(['Distances','']); }
  if(a.type==='GEO'){ rows.push(['Lignes',a.cpsText+(estFaux(a)?' · Faux NH':'')]); var gg=a.geo||d.geo; if(gg) rows.push(['Écart géoloc',gg.r==='na'?'Pas de géoloc':geoTxt(gg.m)]); }
  if(a.type==='HOR'){ rows.push(['Constat',a.detail||'—']); rows.push(['Horaires du jour',a.tl||'—']); }
  if(a.comment||a.type!=='FNH') rows.push(['Anomalie',a.comment+(a.type==='ROUTEA'?' ('+a.stops+' arrêt'+(a.stops>1?'s':'')+', '+a.parcels+' colis)':'')]);
  $('#m-dl').innerHTML=rows.map(function(r){var v=r[0]==='Distances'?'<span class="dists">'+fnhB1(a,'Adresse → NH ')+fnhB2(a,'NH → HN ')+'</span>':r[0]==='Bordereau'?hwbLinks(a.hwbs):(r[0]==='Anomalie'?'<span class="tag u">'+esc(r[1])+'</span>':esc(r[1])); return '<dt>'+esc(r[0])+'</dt><dd>'+v+'</dd>';}).join('');
  var x='';
  if(a.items){
    x='<div class="mu" style="margin-bottom:4px">Lignes de cette route</div><div class="tw" style="max-height:220px;overflow:auto"><table><thead><tr><th>Nom du client</th><th>Adresse</th><th>Bordereau</th><th>Checkpoint</th></tr></thead><tbody>'+
      a.items.map(function(i){return '<tr><td>'+esc(i.customer)+'</td><td>'+esc(i.address)+'</td><td class="bord">'+hwbLink(i.hwb)+'</td><td><span class="tag go">'+esc(i.cp)+'</span></td></tr>';}).join('')+'</tbody></table></div>';
  } else if(a.hwbs&&a.hwbs.length>1){
    x='<div class="mu">La décision s\'applique aux '+a.hwbs.length+' colis de cet arrêt.</div>';
  }
  if(a.members&&a.members.length>1){
    x+='<div class="mu" style="margin:8px 0 4px">Lignes regroupées ('+a.members.length+')</div><div class="tw" style="max-height:240px;overflow:auto"><table class="simple"><thead><tr><th>Nom du client</th><th>Bordereau / Bkg Ref</th></tr></thead><tbody>'+a.members.map(function(m){return '<tr><td>'+esc(m.customer)+'</td><td class="bord">'+(m.hwb?hwbLink(m.hwb):(m.ref?'Bkg '+esc(m.ref):'—'))+'</td></tr>';}).join('')+'</tbody></table></div>';
  }
  if(a.type==='DB'){
    var SRC={NR:'NR',FP:'FP',OK:'PU Completed'};
    x+='<div class="mu" style="margin:10px 0 4px">Lignes proches (NR, FP, PU Completed) : pour juger si c\'est un vrai faux DB</div>';
    if(a.near===undefined) x+='<div class="mu">Détail non disponible : cette journée a été enregistrée avant cette fonction (réimporte les fichiers pour l\'obtenir).</div>';
    else if(!a.near.length) x+='<div class="status" style="color:var(--ok)">Aucune ligne proche trouvée : c\'est très probablement un vrai faux DB.</div>';
    else x+='<div class="tw" style="max-height:260px;overflow:auto"><table class="simple"><thead><tr><th>Source</th><th>Route</th><th>Nom du client</th><th>Adresse</th><th>Ressemblance</th></tr></thead><tbody>'+a.near.map(function(n){return '<tr><td><span class="tag go">'+esc(SRC[n.src]||n.src)+'</span></td><td>'+esc(n.route)+'</td><td>'+esc(n.customer)+'</td><td>'+esc(n.address)+'</td><td>'+esc((n.why||[]).join(' · '))+'</td></tr>';}).join('')+'</tbody></table></div>';
  }
  if(rule) x+='<div class="status" style="color:var(--ok)">Ce client est toujours excusé pour ce type d\'anomalie.</div>';
  var pk=prxCle(a), px=prxOf(a);
  if(px) x+='<div class="status" style="color:var(--ok)">Le PR SXB-'+esc(pk)+' n\'est jamais signalé en anomalie : '+esc(px.motif)+'</div>'+prxImg(pk,px);
  $('#m-extra').innerHTML=x;
  $('#m-comment').value=d.comment||'';
  var ns=notesOfA(a), side=$('#m-notes');
  if(ns.length){
    side.hidden=false; $('#overlay .sheet').classList.add('xw');
    side.innerHTML='<h3>Route Notes</h3>'+ns.map(function(n){return '<div class="nbox'+(noteMatch(a,n)?' g':'')+'"><div class="mu"><span class="mono">'+esc(fmtWhen(n.when))+'</span> · '+esc(n.by)+'</div><div>'+esc(n.note)+'</div></div>';}).join('');
  } else { side.hidden=true; side.innerHTML=''; $('#overlay .sheet').classList.remove('xw'); }
  $('#m-actions').innerHTML=(d.status||rule?'<button class="s" type="button" id="m-reset">Remettre à statuer</button>':'')+
    (a.customer&&a.type!=='ROUTEA'&&!rule?'<button class="s" type="button" id="m-always">Toujours excuser ce client</button>':'')+
    (rule?'<button class="s" type="button" id="m-unrule">Ne plus toujours excuser ce client</button>':'')+
    (pk&&prxAdm()?'<button class="s" type="button" id="m-prx">'+(px?'Modifier ce PR':'Ne plus signaler le PR SXB-'+esc(pk))+'</button>':'')+
    '<button class="s dg" type="button" id="m-exc">Excuser</button>'+
    '<button class="s do" type="button" id="m-chk">À vérifier</button>'+
    '<button class="s dr" type="button" id="m-conf">Confirmer l\'anomalie</button>';
  $('#overlay').classList.add('on'); 
  if(window.matchMedia('(min-width:800px)').matches) setTimeout(function(){$('#m-comment').focus();},60);
}
function closeModal(save){
  var a=cur; cur=null; $('#overlay').classList.remove('on');
  if(!a) return;
  if(save!==false){ var avant=etat(a); commit(a,undefined); if(etat(a)!==avant){ render(); fx('mod',a.id); } }
}
function commit(a,status,keep){
  var day=mode==='day';
  var k=keyOf(a), d=day?JSON.parse(JSON.stringify(a.d||{})):(store[k]||{}), c=keep?'':$('#m-comment').value.trim(), avant=JSON.stringify(d);
  if(d.auto){delete d.auto;delete d.status;}
  if(status!==undefined){ if(status===null) delete d.status; else d.status=status; }
  if(!keep){ if(c) d.comment=c; else delete d.comment; }
  if(day){ var chg=JSON.stringify(d)!==avant; a.d=d; if(chg||status!==undefined) saveDay(false); return; }
  if(!d.status&&!d.comment) delete store[k]; else store[k]=d;
  persist();
}
/* fenêtre des notes d'une route : cadre vert si la note ressemble à une anomalie de la route */
function openNotes(label){
  var ns=notesOfLabel(label), p=partnerOfRoute(ns[0]&&ns[0].route);
  var anos=anoms().filter(function(a){return a.type!=='ROUTEA'&&String(a.routeLabel).split(', ').indexOf(label)>=0&&dec(a).status!=='excused';});
  $('#n-title').textContent='Route Notes'; $('#n-sub').textContent='Route '+label+(p?' · '+p.name:'');
  $('#n-body').innerHTML=ns.map(function(n){
    var m=anos.filter(function(a){return noteMatch(a,n);});
    return '<div class="nbox'+(m.length?' g':'')+'"><div class="mu"><span class="mono">'+esc(fmtWhen(n.when))+'</span> · '+esc(n.by)+'</div><div>'+esc(n.note)+'</div>'+(m.length?'<div class="mu" style="margin-top:4px">Correspond à : '+m.slice(0,3).map(function(a){return esc(a.customer);}).join(', ')+'</div>':'')+'</div>';
  }).join('');
  $('#overlayNote').classList.add('on'); 
}
/* liste des clients « toujours excusés » */
function openRules(){
  var keys=Object.keys(rules), h='';
  if(!keys.length) h='<p class="mu">Aucun client pour l\'instant. Dans la fenêtre d\'une anomalie, « Toujours excuser ce client » l\'ajoute ici.</p>';
  else h=keys.map(function(k){var r=rules[k], s=sectionOf(r.type); return '<div class="rrow"><span><b>'+esc(r.name)+'</b> <span class="mu">· '+esc(s?s.title:r.type)+'</span></span><button class="s" type="button" data-unrule="'+esc(k)+'">Retirer</button></div>';}).join('');
  h+='<p class="mu" style="margin-top:10px">Cette liste est enregistrée dans Watson, commune aux admins Debrief.</p>';
  $('#r-body').innerHTML=h;
  $('#overlayRules').classList.add('on'); 
}

/* ---------- sous-traitant d'une route, changé pour la journée affichée seulement ---------- */
function sstNom(p){ return !p||!p.name?'Non identifié':(p.kind==='L'?'Livreurs DHL':p.name); }
function sstVal(p){ return p&&p.name?(p.kind==='L'?'L|':'E|'+p.name):''; }
function sstRoutes(){
  var m=partnerBase(); if(mode==='day') Object.keys(daySt).forEach(function(r){m[r]=m[r]||null;});
  Object.keys(SST).forEach(function(r){m[r]=m[r]||null;});
  anoms().forEach(function(a){var r=route0(a); if(r) m[r]=m[r]||null;}); result.notes.forEach(function(n){var r=String(n.route||'').split(' / ')[0].trim(); if(r) m[r]=m[r]||null;});
  return Object.keys(m).sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});});
}
function sstNoms(){ /* sous-traitants du jour, puis ceux des journées enregistrées */
  var o={}, b=partnerMap(), c=partnerBase(); [b,c].forEach(function(m){Object.keys(m).forEach(function(r){var p=m[r]; if(p&&p.name&&p.kind!=='L') o[p.name]=1;});});
  (IDX||[]).forEach(function(r){ if(r.partenaire&&r.kind!=='L') o[r.partenaire]=1; });
  return Object.keys(o).sort(function(x,y){return x.localeCompare(y);});
}
/* changements du dernier jour enregistré avant celui-ci, qui ne sont pas déjà en place */
function sstProp(){
  var iso=repIso(), d=savedDates().filter(function(x){return x<iso;}).pop(), pm=partnerMap(), l=[]; if(!d) return {d:'',l:l};
  var ici={}; sstRoutes().forEach(function(r){ici[r]=1;});
  IDX.forEach(function(r){ if(r.date!==d||!r.partenaire||!ici[r.route]) return; var s={}; try{s=(typeof r.stats==='string'?JSON.parse(r.stats||'{}'):r.stats)||{};}catch(e){}
    var p={kind:r.kind,name:r.partenaire}; if(s.p0&&sstVal(pm[r.route])!==sstVal(p)) l.push({r:r.route,p:p}); });
  l.sort(function(x,y){return x.r.localeCompare(y.r,undefined,{numeric:true});}); return {d:d,l:l};
}
function sstLab(r,all){ var l=rtLab(r); return all.filter(function(x){return rtLab(x)===l;}).length>1?r:l; }
function openSst(){ if(!result) return; $('#sst-body').innerHTML=''; sstDraw(); $('#overlaySst').classList.add('on'); }
function sstDraw(){
  var b=$('#sst-body'), all=sstRoutes(), base=partnerBase(), pm=partnerMap(), noms=sstNoms(), P=sstProp(), q=$('#sst-q')?$('#sst-q').value:'', lst=b.querySelector('.sst-l'), y=lst?lst.scrollTop:0;
  $('#sst-sub').textContent='Pour la journée du '+fdate(repIso())+' seulement';
  var h='';
  if(P.l.length) h+='<div class="sst-p"><b>Changements du '+esc(jour(P.d))+'</b>'+P.l.map(function(x){return '<label><input type="checkbox" data-sstp="'+esc(x.r)+'" checked><span><b>'+esc(sstLab(x.r,all))+'</b> : '+esc(sstNom(pm[x.r]))+' → <b>'+esc(sstNom(x.p))+'</b></span></label>';}).join('')+'<button type="button" class="p" id="sst-ok">Appliquer à cette journée</button></div>';
  h+='<input type="search" id="sst-q" placeholder="Chercher une route ou un sous-traitant" aria-label="Chercher une route ou un sous-traitant" value="'+esc(q)+'">';
  h+='<div class="sst-l">'+all.map(function(r){
    var v=sstVal(pm[r]), ch=!!SST[r], l=sstLab(r,all);
    return '<div class="sst-r'+(ch?' ch':'')+'" data-q="'+esc((l+' '+sstNom(pm[r])+' '+sstNom(base[r])).toLowerCase())+'"><div class="sst-n"><b>'+esc(l)+'</b>'+(ch?'<small>Rapport : '+esc(sstNom(base[r]))+'</small>':'')+'</div>'+
      '<select data-sst="'+esc(r)+'" aria-label="Sous-traitant de la route '+esc(l)+'">'+(v?'':'<option value="" selected>Non identifié</option>')+'<option value="L|"'+(v==='L|'?' selected':'')+'>Livreurs DHL</option>'+noms.map(function(n){return '<option value="E|'+esc(n)+'"'+(v==='E|'+n?' selected':'')+'>'+esc(n)+'</option>';}).join('')+'</select>'+
      (ch?'<button type="button" class="s" data-sst0="'+esc(r)+'" title="Remettre le sous-traitant du rapport">Annuler</button>':'')+'</div>';
  }).join('')+'</div>';
  b.innerHTML=h; sstFilt(); if((lst=b.querySelector('.sst-l'))) lst.scrollTop=y;
}
function sstFilt(){ var q=$('#sst-q').value.trim().toLowerCase(); layer.querySelectorAll('.sst-r').forEach(function(x){x.hidden=!!q&&x.getAttribute('data-q').indexOf(q)<0;}); }
/* v = 'L|', 'E|nom' ou '' (retour au rapport) */
function sstSet(r,v){
  var b=partnerBase()[r]||null, p=v?(v==='L|'?{kind:'L',name:b&&b.kind==='L'&&b.name||'Livreur DHL'}:{kind:'E',name:v.slice(2)}):null;
  if(!p||sstVal(p)===sstVal(b)) delete SST[r]; else SST[r]=p;
  if(mode==='day'&&daySt[r]){ var d=daySt[r]; if(SST[r]){d.p0=b||{}; d.p=SST[r];} else {d.p=b; delete d.p0;} dirty[r]=1; }
}
function sstFin(){ if(mode==='day') flushDay(); render(); sstDraw(); }
function sstPick(r,v){ sstSet(r,v); sstFin(); var s=[].filter.call(layer.querySelectorAll('[data-sst]'),function(x){return x.getAttribute('data-sst')===r;})[0]; if(s) s.focus({preventScroll:true}); }
function sstLast(){
  var on={}; layer.querySelectorAll('[data-sstp]').forEach(function(x){if(x.checked) on[x.getAttribute('data-sstp')]=1;});
  var l=sstProp().l.filter(function(x){return on[x.r];}); if(!l.length){ toast('Coche au moins une route'); return; }
  l.forEach(function(x){sstSet(x.r,sstVal(x.p));}); sstFin(); toast(l.length+(l.length>1?' routes modifiées':' route modifiée'));
}

/* ---------- PR jamais signalés (« Autre relais ») ---------- */
function prxRelais(code){ try{ return (cache.PR||[]).filter(function(r){return prCle(r.code_pr)===prCle(code);})[0]||null; }catch(e){ return null; } }
function prxImg(k,o){
  if(!o||!o.photo) return '';
  var src=PRPH[o.photo];
  return '<div class="prxph"><button type="button" data-prximg="'+esc(k)+'" title="Agrandir la photo">'+(src?'<img alt="Photo du PR" src="'+src+'">':'<span data-prxwait="'+esc(k)+'">Voir la photo</span>')+'</button></div>';
}
/* les photos sont chargées une à une, puis gardées en mémoire */
function prxLoadImg(k,big){
  var o=PRX[k]; if(!o||!o.photo) return Promise.resolve();
  var put=function(){ lhost.querySelectorAll('[data-prximg="'+k+'"]').forEach(function(b){ if(!b.querySelector('img')) b.innerHTML='<img alt="Photo du PR" src="'+PRPH[o.photo]+'">'; if(big) b.parentNode.classList.add('big'); }); };
  if(PRPH[o.photo]){ put(); return Promise.resolve(); }
  return api('dbf_pr_photo',{code:k}).then(function(x){ if(x&&x.b64){ PRPH[o.photo]='data:'+(x.mime||'image/jpeg')+';base64,'+x.b64; put(); } }).catch(function(e){ toast(e.message); });
}
function openPrx(code,nom){
  PRXF=code===undefined?null:prxForm(code,nom);
  prxDraw(); $('#overlayPrx').classList.add('on');
  try{ if(window.ME&&ME.rights.PR&&!cache.PR) prLoad().then(function(){ if($('#overlayPrx').classList.contains('on')){ if(PRXF) prxHint(); else prxDraw(); } }); }catch(e){}
  if(!PRXF) Object.keys(PRX).reduce(function(p,k){ return p.then(function(){ return prxLoadImg(k); }); }, Promise.resolve());
}
function prxForm(code,nom){
  var k=prCle(code), o=k&&PRX[k];
  return {cle:o?k:'', code:o?o.code:(code||''), nom:(o&&o.nom)||nom||'', motif:o?o.motif:'', photo:(o&&o.photo)||'', file:null, sans:false, busy:false};
}
function prxHint(){
  var el=$('#prx-nom'); if(!el||!PRXF) return;
  var r=prxRelais($('#prx-code').value), n=r?r.nom+(r.adresse?' · '+r.adresse:''):(prCle($('#prx-code').value)===prCle(PRXF.code)?PRXF.nom:'');
  el.textContent=n;
}
function prxPreview(){
  var el=$('#prx-prev'); if(!el||!PRXF) return;
  var h='';
  if(PRXF.file) h='<div class="prxph"><img alt="Nouvelle photo" src="data:image/jpeg;base64,'+PRXF.file.b64+'"></div><button type="button" class="s" data-prxnophoto>Retirer la photo</button>';
  else if(PRXF.photo&&!PRXF.sans) h=prxImg(PRXF.cle,PRX[PRXF.cle])+'<button type="button" class="s" data-prxnophoto>Retirer la photo</button>';
  el.innerHTML=h;
  if(!PRXF.file&&PRXF.photo&&!PRXF.sans) prxLoadImg(PRXF.cle);
}
function prxDraw(){
  var b=$('#p-body'), adm=prxAdm();
  if(PRXF){
    var liste=[]; try{ liste=(cache.PR||[]).filter(function(r){return r.code_pr;}); }catch(e){}
    b.innerHTML='<div class="prxf"><label for="prx-code">Code du PR demandé par le client</label><input id="prx-code" type="text" list="prx-dl" autocomplete="off" placeholder="Ex : SXB-07I" value="'+esc(PRXF.code)+'"'+(PRXF.cle?' readonly':'')+'>'+
      '<datalist id="prx-dl">'+liste.map(function(r){return '<option value="'+esc(r.code_pr)+'">'+esc(r.nom||'')+'</option>';}).join('')+'</datalist><div class="mu" id="prx-nom"></div>'+
      '<label for="prx-motif">Pourquoi ?</label><textarea id="prx-motif" maxlength="500" placeholder="Ex : relais fermé, dépôt au relais voisin convenu…">'+esc(PRXF.motif)+'</textarea>'+
      '<label for="prx-file">Photo (facultatif)</label><input id="prx-file" type="file" accept="image/*"><div id="prx-prev"></div>'+
      '<div class="cma"><button class="s" type="button" data-prxback>Annuler</button><button class="p" type="button" id="prx-go">Enregistrer</button></div></div>';
    prxHint(); prxPreview();
    return;
  }
  var keys=Object.keys(PRX).sort(), h='<p class="mu">Les dépôts « Autre relais » ne sont plus signalés quand le client avait demandé l\'un de ces PR. Ils restent visibles avec « Afficher les excusées ».</p>';
  if(adm) h+='<button type="button" class="p" data-prxnew>Ajouter un PR</button>';
  h+=keys.length?keys.map(function(k){
    var o=PRX[k], r=prxRelais(o.code), quand=o.le?new Date(o.le).toLocaleDateString('fr-FR'):'', qui=String(o.par||'').split('@')[0];
    return '<div class="rrow prxrow">'+prxImg(k,o)+'<div class="prxt"><b>'+esc(o.code)+'</b> <span class="mu">'+esc(o.nom||(r&&r.nom)||'')+'</span><div>'+esc(o.motif)+'</div><div class="mu">'+esc([qui,quand].filter(Boolean).join(' · '))+'</div></div>'+
      (adm?'<div class="prxb"><button type="button" class="s" data-prxed="'+esc(k)+'">Modifier</button><button type="button" class="s" data-prxdel="'+esc(k)+'">Retirer</button></div>':'')+'</div>';
  }).join(''):'<p class="mu">Aucun PR pour l\'instant.</p>';
  b.innerHTML=h;
}
/* après un changement de la liste : écran à jour et chiffres de la journée ouverte réenregistrés */
function prxApply(list){ PRX=list||{}; render(); if(mode==='day') saveDay(true); }
function prxSave(){
  var F=PRXF; if(!F||F.busy) return;
  var code=$('#prx-code').value.trim(), motif=$('#prx-motif').value.trim(), k=prCle(code);
  if(!/^[A-Z0-9]{2,5}$/.test(k)){ toast('Saisis le code du PR (ex : SXB-07I)'); $('#prx-code').focus(); return; }
  if(!motif){ toast('Écris le pourquoi'); $('#prx-motif').focus(); return; }
  if(!F.cle&&PRX[k]){ toast('Ce PR est déjà dans la liste : utilise « Modifier »'); return; }
  var r=prxRelais(code), p={code:code, motif:motif, nom:(r&&r.nom)||(k===prCle(F.code)?F.nom:'')};
  if(F.file){ p.b64=F.file.b64; p.mime=F.file.mime; } else if(F.sans) p.sans_photo=true;
  F.busy=true; var go=$('#prx-go'); go.disabled=true; go.textContent='Enregistrement…';
  api('dbf_pr_save',p).then(function(list){
    if(F.file&&list[k]&&list[k].photo) PRPH[list[k].photo]='data:'+F.file.mime+';base64,'+F.file.b64;
    PRXF=null; prxApply(list); toast('SXB-'+k+' ne sera plus signalé');
    if($('#overlayPrx').classList.contains('on')){ prxDraw(); Object.keys(PRX).reduce(function(q,x){ return q.then(function(){ return prxLoadImg(x); }); }, Promise.resolve()); }
  }).catch(function(e){ F.busy=false; go.disabled=false; go.textContent='Enregistrer'; toast(e.message); });
}
function prxClick(t){
  var k=t.getAttribute('data-prximg');
  if(k){ var voir=function(){ var o=PRX[k]; if(o&&PRPH[o.photo]) viewImg(PRPH[o.photo],'PR-'+k); }; if(t.querySelector('img')) voir(); else prxLoadImg(k).then(voir); return true; }
  if(t.hasAttribute('data-prxnew')){ PRXF=prxForm('',''); prxDraw(); $('#prx-code').focus(); return true; }
  if(t.hasAttribute('data-prxback')){ PRXF=null; openPrx(); return true; }
  if(t.hasAttribute('data-prxnophoto')){ PRXF.file=null; PRXF.sans=true; $('#prx-file').value=''; prxPreview(); return true; }
  if(t.id==='prx-go'){ prxSave(); return true; }
  k=t.getAttribute('data-prxed'); if(k){ PRXF=prxForm(k); prxDraw(); return true; }
  k=t.getAttribute('data-prxdel');
  if(k){ var o=PRX[k]; ask('Retirer ce PR ?', (o?o.code:k)+' sera de nouveau signalé en anomalie'+(o&&o.photo?', et sa photo sera supprimée':'')+'.','Retirer').then(function(ok){
      if(!ok) return; t.disabled=true;
      api('dbf_pr_del',{code:k}).then(function(list){ prxApply(list); prxDraw(); }).catch(function(e){ t.disabled=false; toast(e.message); });
    }); return true; }
  return false;
}

/* ---------- export Excel ---------- */
var dlNs=null;
function stamp(){var d=new Date(), p=function(n){return (n<10?'0':'')+n;}; var m=meta().date.split('/'); return m.length===3? m[2]+m[1]+m[0] : d.getFullYear()+p(d.getMonth()+1)+p(d.getDate());}
function buildXlsx(){
  var wb=XLSX.utils.book_new(), m=meta();
  var syn=[['Rapport Check Debrief'],[(m.fac?m.fac+' · ':'')+'journée du '+dateLabel()],[],['Type d\'anomalie','Retenues','Confirmées','À vérifier','À statuer','Excusées']];
  SECTIONS.filter(function(s){return selOn(s.type);}).forEach(function(s){var c=counts(s.type); syn.push([s.title+(s.type==='TW'?' (tolérance : '+twLabel()+')':''),repN(s.type),c.conf,c.chk,c.todo,c.exc]);});
  if(selOn('NOTES')) syn.push(['Route Notes (routes concernées)',noteRoutes()]);
  var ws=XLSX.utils.aoa_to_sheet(syn); ws['!cols']=[{wch:30},{wch:12},{wch:12},{wch:12},{wch:12}]; XLSX.utils.book_append_sheet(wb,ws,'Synthèse');
  var names={DB:'Faux DB',SIGN:'Signature NC',AUTH:'Dépôt BAL',TW:'Hors TW',GEO:'Géoloc KO',FNH:'Faux NH',PRAU:'Autre relais',DEX:'Échecs de livraison',HOR:'Pauses',ROUTEA:'Route en A'};
  SECTIONS.filter(function(s){return selOn(s.type);}).forEach(function(s){
    var cols=XCOLS[s.type], rows=[cols.map(function(k){return CV[k][0];})];
    listOf(s).forEach(function(a){rows.push(cols.map(function(k){return CV[k][1](a);}));});
    var w=XLSX.utils.aoa_to_sheet(rows);
    w['!cols']=cols.map(function(k){return {wch:{route:8,partner:26,customer:34,address:48,bord:24,sig:26,why:30,lines:22,status:12,cmt:40}[k]||20};});
    XLSX.utils.book_append_sheet(wb,w,names[s.type]);
  });
  var nrows=[['Route','Sous-traitant / livreur','Date et heure','Saisi par','Note']];
  result.notes.slice().sort(function(x,y){return x.routeLabel.localeCompare(y.routeLabel);}).forEach(function(n){nrows.push([n.routeLabel,pLabel(partnerOfRoute(n.route)),fmtWhen(n.when),n.by,n.note]);});
  if(selOn('NOTES')){ var wn=XLSX.utils.aoa_to_sheet(nrows); wn['!cols']=[{wch:8},{wch:26},{wch:18},{wch:16},{wch:70}]; XLSX.utils.book_append_sheet(wb,wn,'Route Notes'); }
  return XLSX.write(wb,{bookType:'xlsx',type:'array'});
}
/* ---------- mail Outlook : un mail par sous-traitant (entreprise), un pour les livreurs DHL ---------- */
var mailG=null;
/* types d'anomalies retenus dans les rapports (copie, PDF, Excel) : cases à cocher, mémorisées sur ce poste */
var repSel={}; try{repSel=JSON.parse(localStorage.getItem('watson.dbf.repsel')||'{}')||{};}catch(e){repSel={};}
function selOn(t){return repSel[t]!==false;}
function selSave(){try{localStorage.setItem('watson.dbf.repsel',JSON.stringify(repSel));}catch(e){}}
function selHTML(){
  var one=function(t,l,n){return '<label><input type="checkbox" data-rsel="'+t+'"'+(selOn(t)?' checked':'')+'>'+esc(l)+' <span class="mu">('+n+')</span></label>';};
  var all=SECTIONS.map(function(s){return s.type;}).concat(['NOTES']), nb=all.filter(selOn).length;
  return '<div class="rfilt'+(selOpen?' on':'')+'"><span class="mu" id="rselLab">Dans les rapports :</span><div class="rsel"><button type="button" class="s" id="rselBtn" aria-expanded="'+selOpen+'" aria-controls="rselMenu">'+(nb===all.length?'Tout':nb?nb+' sur '+all.length:'Rien')+'<span class="dbf-chev" aria-hidden="true">▾</span></button>'+
    '<div class="rsel-m" id="rselMenu" role="group" aria-labelledby="rselLab">'+SECTIONS.map(function(s){return one(s.type,s.title+(s.type==='DEX'?' confirmés':''),repN(s.type));}).join('')+one('NOTES','Route Notes',noteRoutes())+
    '<div class="rsel-f"><button type="button" class="s" data-rall="1"'+(nb===all.length?' disabled':'')+'>Tout cocher</button><button type="button" class="s" data-rall="0"'+(nb?'':' disabled')+'>Tout décocher</button></div></div></div></div>';
}
var selOpen=false;
function selTog(v){ selOpen=v; var x=root&&root.querySelector('.rfilt'); if(x){ x.classList.toggle('on',v); x.querySelector('#rselBtn').setAttribute('aria-expanded',v); selFit(); } }
/* hauteur du menu : la place qui reste sous le bouton */
function selFit(){ rselFit(root.querySelector('.rfilt.on .rsel-m')); }
function svFit(){ if(svBox) rselFit(svBox.querySelector('.rfilt.on .rsel-m')); }
function svTog(v){ svMn=v; var x=svBox&&svBox.querySelector('.rfilt'); if(x){ x.classList.toggle('on',v); x.querySelector('[data-svm=btn]').setAttribute('aria-expanded',v); svFit(); } }
function svSel(l,q){ SV.no=l.join(','); svSave(); svDraw(); var f=svBox.querySelector(q); if(!f||f.disabled) f=svBox.querySelector('[data-svm=btn]'); if(f) f.focus({preventScroll:true}); }
function rselFit(m){ if(!m) return; var p=m.parentNode, b=innerHeight; while((p=p.parentElement)){ if(/auto|scroll|hidden/.test(getComputedStyle(p).overflowY)) b=Math.min(b,p.getBoundingClientRect().bottom); } m.style.maxHeight=Math.max(200,Math.min(480,b-m.getBoundingClientRect().top-10))+'px'; }
/* nouvel affichage après une coche : le menu garde sa position et le clavier reste sur la même case */
function selDraw(q){ var m=root.querySelector('.rsel-m'), y=m?m.scrollTop:0; render(); selFit(); m=root.querySelector('.rsel-m'); if(m) m.scrollTop=y; var f=root.querySelector(q); if(f&&!f.disabled) f.focus({preventScroll:true}); else if((f=root.querySelector('#rselBtn'))) f.focus({preventScroll:true}); }
document.addEventListener('pointerdown',function(e){ if(svMn&&!(e.target.closest&&e.target.closest('.rsel'))) svTog(false); if(selOpen&&!(e.target.closest&&e.target.closest('.rsel'))) selTog(false); },true);
document.addEventListener('keydown',function(e){ if(svMn&&svBox&&svBox.isConnected&&e.key==='Escape'){ e.stopPropagation(); svTog(false); var sb=svBox.querySelector('[data-svm=btn]'); if(sb) sb.focus(); return; } if(selOpen&&e.key==='Escape'){ e.stopPropagation(); selTog(false); var b=root&&root.querySelector('#rselBtn'); if(b) b.focus(); } },true);
/* ce qui entre dans les rapports : tout sauf les excusées ; échecs de livraison : seulement les confirmés (v4.382) */
function repOk(a){ var s=dec(a).status; return a.type==='DEX'?s==='confirmed':s!=='excused'; }
function repN(t){ var c=counts(t); return t==='DEX'?c.conf:c.todo+c.conf+c.chk; }
function groups(){
  var m={}, order=[];
  var add=function(p){var k=pKey(p); if(!m[k]){m[k]={key:k,label:k==='?'?'Partenaire non identifié':(p.kind==='L'?'Livreurs DHL':p.name),n:0};order.push(k);} return m[k];};
  anoms().forEach(function(a){ if(selOn(a.type)&&repOk(a)) add(partnerOf(a)).n++; });
  if(selOn('NOTES')) result.notes.forEach(function(n){ add(partnerOfRoute(n.route)); });
  var arr=order.map(function(k){return m[k];});
  arr.sort(function(x,y){var r=function(g){return g.key.indexOf('L|')===0?1:(g.key==='?'?2:0);}; return r(x)-r(y)||x.label.localeCompare(y.label);});
  return arr;
}
function inGroup(p){return pKey(p)===mailG;}
function listOf(s){return selOn(s.type)?anoms().filter(function(a){return a.type===s.type&&repOk(a);}).sort(sortFn):[];}
function mailList(s){return listOf(s).filter(function(a){return inGroup(partnerOf(a));});}
function mailNotes(){return !selOn('NOTES')?[]:result.notes.filter(function(n){return inGroup(partnerOfRoute(n.route));}).sort(function(x,y){return x.routeLabel.localeCompare(y.routeLabel);});}
function repMailHTML(key,cp,only){
  var keep=mailG; mailG=key; var N=0, pc=function(x){var i=N++; return only==null||only===i?x:'';};
  var F='font-family:Calibri,Arial,sans-serif;color:#1a1a1a;', gl=(groups().filter(function(g){return g.key===key;})[0]||{}).label||'';
  var th=(cp?'':'')+'border:1px solid #000;padding:1px 4px;background:#ffcc00;text-align:center;font-weight:bold;font-size:12px;line-height:1.25;'+F;
  var td='border:1px solid #000;padding:1px 4px;vertical-align:middle;font-size:12px;line-height:1.25;'+F;
  var h='<div style="'+F+'font-size:12px">';
  if(only==null) h+='<div style="'+F+'font-size:20px;font-weight:bold;border-bottom:3px solid #d40511;padding:0 0 6px;margin:0 0 4px">Rapport Debrief — '+esc(gl)+'</div>';
  if(only==null) h+='<div style="'+F+'font-size:12px;color:#666b73;margin:0 0 10px">'+esc((meta().fac?meta().fac+' · ':'')+'journée du '+dateLabel())+'</div>';
  var SP='<p style="margin:0;font-size:12px">&nbsp;</p>';
  var tbl=function(head,rows){
    return '<table cellspacing="0" cellpadding="2" style="border-collapse:collapse;margin:0"><thead><tr>'+head.map(function(x){return '<th'+(cp?' bgcolor="#ffcc00"':'')+' style="'+th+'">'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+r.map(function(c,ic){var bg=r.bg&&r.bg[ic]||''; return '<td'+(bg?' bgcolor="'+bg+'"':'')+' style="'+td+(bg?'background:'+bg+';':'')+'">'+c+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table>';
  };
  var sec=function(title,n){ if(cp) return SP+SP+'<table cellspacing="0" cellpadding="0" width="100%" style="border-collapse:collapse;width:100%"><tr><td bgcolor="#1a1a1a" style="'+F+'background:#1a1a1a;color:#ffcc00;padding:4px 10px;font-size:16px;font-weight:bold">'+esc(title)+' ('+n+')</td></tr></table>'; return '<div style="'+F+'font-size:16px;font-weight:bold;background:#1a1a1a;color:#ffcc00;padding:4px 8px;margin:28px 0 4px">'+esc(title)+' ('+n+')</div>';};
  var rt=function(r,n,dn){ var dh=dn?' <span style="font-weight:normal;color:#666b73">· '+esc(dn)+'</span>':''; if(cp) return SP+'<p style="margin:0 0 4px;'+F+'font-size:14px;font-weight:bold;color:#d40511"><b><font color="#d40511" style="color:#d40511;font-weight:bold">Route '+esc(r)+'</font></b> <span style="font-weight:normal;color:#666b73">('+n+')</span>'+dh+'</p>'; return '<div style="'+F+'font-size:14px;font-weight:bold;margin:16px 0 3px">Route '+esc(r)+' <span style="font-weight:normal;color:#666b73">('+n+')</span>'+dh+'</div>';};
  var byRoute=function(list,fn){var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);}); o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});};
  var any=false;
  var mx=matrixModel(key);
  var rc=repRecap(key), titre=function(t){return '<p style="margin:0 0 4px;'+F+'font-size:14px;font-weight:bold"><b>'+esc(t)+'</b></p>';};
  if(rc.cats.length){ h+=pc(recapMail(rc,'cat',tbl,titre)+SP); h+=pc(recapMail(rc,'route',tbl,titre)+SP); }
  if(mx){ any=true; h+=pc(mxHTML(mx,F)); }
  SECTIONS.forEach(function(s){
    var list=mailList(s); if(!list.length) return; any=true;
    var cols=MCOLS[s.type].filter(function(k){return k!=='route';});
    if(s.type!=='ROUTEA'&&s.type!=='AUTH'&&s.type!=='HOR'&&cols.indexOf('bord')<0) cols.splice(cols.indexOf('cmt')<0?cols.length:cols.indexOf('cmt'),0,'bord');
    if(only==null) h+=sec(s.title+(s.type==='TW'?' — tolérance '+twLabel():''),list.length);
    byRoute(list,function(a){return a.routeLabel;}).forEach(function(rg){
      var l=rg[1], cc=cols.filter(function(k){return k!=='cmt'||l.some(function(a){return dec(a).comment;});});
      var withSt=l.some(function(a){var x=dec(a).status;return x==='confirmed'||x==='check';});
      var head=cc.map(function(k){return k==='bord'?'Bordereau / Bkg Ref':CV[k][0];}); if(withSt) head.push('Statut');
      var rows=l.map(function(a){
        var r=cc.map(function(k){
          if(k==='bord') return a.hwbs&&a.hwbs.length?hwbLinks(a.hwbs,true):(a.bordereau?hwbLinks(a.bordereau,true):(a.ref?'Bkg '+esc(a.ref):'—'));
          if(k==='customer') return '<b>'+esc(custLabel(a))+'</b>'+(a.merged>1?' ×'+a.merged:'');
          return esc(CV[k][1](a));
        });
        if(withSt){var x=dec(a).status; r.push(x==='confirmed'?'<b style="color:#c4141d">Confirmée</b>':(x==='check'?'<b style="color:#a15c00">À vérifier</b>':''));}
        return r;
      });
      h+=pc(rt(rg[0],l.length,drvName(key,l[0].route))+tbl(head,rows));
    });
  });
  var nl=mailNotes();
  if(nl.length){ any=true; if(only==null) h+=sec('Route Notes',nl.length);
    byRoute(nl,function(n){return n.routeLabel;}).forEach(function(rg){
      h+=pc(rt(rg[0],rg[1].length,drvName(key,rg[1][0].route))+tbl(['Note','Date et heure','Saisi par'],rg[1].map(function(n){return [esc(n.note),esc(fmtWhen(n.when)),esc(n.by)];})));
    });
  }
  if(!any) h+='<div style="'+F+'">Aucune anomalie pour ce partenaire.</div>';
  mailG=keep; return h+'</div>';
}
function mkOff(key){
  var d=document.createElement('div'); d.className='dbf-off'; d.style.cssText='position:absolute;left:-10000px;top:0;width:1000px;background:#fff;color:#1a1a1a;text-align:left;padding:14px;box-sizing:border-box'; d.innerHTML=repMailHTML(key); document.body.appendChild(d); return d;
}
function flashBtn(btn,msg){ var o=btn.getAttribute('data-lbl')!=null?btn.getAttribute('data-lbl'):btn.innerHTML; btn.setAttribute('data-lbl',o); btn.textContent=msg; setTimeout(function(){ if(btn.isConnected){btn.innerHTML=o;btn.removeAttribute('data-lbl');} },3000); }
function copyReport(btn,key){
  mailG=key;
  var off=mkOff(key), fin=function(){ if(off.parentNode) off.parentNode.removeChild(off); };
  var fallback=function(){
    var ok=false;
    try{ var r=document.createRange(); r.selectNodeContents(off); var s=window.getSelection(); s.removeAllRanges(); s.addRange(r); off.style.left='0';off.style.opacity='0'; ok=document.execCommand('copy'); }catch(e){}
    fin(); flashBtn(btn,ok?'Copié ✓':'Copie refusée');
  };
  try{
    if(navigator.clipboard&&window.ClipboardItem){
      var html=Promise.resolve(repMailHTML(key,true)), txt=off.innerText;
      navigator.clipboard.write([new ClipboardItem({
        'text/html':html.then(function(h){return new Blob([h],{type:'text/html'});}),
        'text/plain':Promise.resolve(new Blob([txt],{type:'text/plain'}))
      })]).then(function(){fin();flashBtn(btn,'Copié ✓');},fallback);
    } else fallback();
  }catch(e){ fallback(); }
}
/* ---------- rapport PDF : mise en page native (jsPDF + autoTable), une catégorie par page ---------- */
var PDFC={DB:[212,5,17],SIGN:[123,63,228],AUTH:[47,111,222],TW:[224,122,0],GEO:[14,154,167],FNH:[190,30,90],PRAU:[182,95,207],DEX:[91,100,117],HOR:[46,139,87],ROUTEA:[61,68,81],NOTES:[31,41,55]};
/* texte compatible avec les polices standard du PDF (pas d'emoji ni de caractères hors Latin-1) */
function pdfT(v){
  return String(v==null?'':v).replace(/[‘’‛′]/g,"'").replace(/[“”„″]/g,'"').replace(/[–—−]/g,'-').replace(/…/g,'...').replace(/→/g,'->').replace(/←/g,'<-')
    .replace(/œ/g,'oe').replace(/Œ/g,'OE').replace(/€/g,'EUR').replace(/[   ]/g,' ').replace(/•/g,'-').replace(/[^\u0000-ÿ]/g,'');
}
function pdfBuild(jsPDF,M,IC,secPages){
  var doc=new jsPDF({unit:'pt',format:'a4'}), W=doc.internal.pageSize.getWidth(), H=doc.internal.pageSize.getHeight(), L=36, R=W-36, CW=R-L;
  var INK=[26,26,26], MUT=[102,107,115], LINE=[214,219,226], SOFT=[246,247,250], YEL=[255,204,0], RED=[212,5,17];
  var tint=function(c,k){return c.map(function(x){return Math.round(x+(255-x)*k);});};
  var fill=function(c){doc.setFillColor(c[0],c[1],c[2]);}, ink=function(c){doc.setTextColor(c[0],c[1],c[2]);}, draw=function(c){doc.setDrawColor(c[0],c[1],c[2]);};
  var font=function(st,sz){doc.setFont('helvetica',st);doc.setFontSize(sz);};
  var y=0, pages={};
  var foot=H-30;
  var need=function(h){ if(y+h>foot-10){ doc.addPage(); y=64; } };
  var icon=function(t,x,yy,s){ if(IC&&IC[t]) try{doc.addImage(IC[t],'PNG',x,yy,s,s);}catch(e){} };
  var logo=function(x,yy,s){ if(IC&&IC.LOGO) try{doc.addImage(IC.LOGO,'PNG',x,yy,s,s,'wlogo','FAST');}catch(e){} };

  /* ===== page 1 : résumé ===== */
  fill(RED); doc.rect(0,84,W,3,'F');
  font('bold',10); ink(RED); doc.text('RAPPORT DEBRIEF',L,30,{charSpace:1.2});
  font('bold',22); ink(INK); doc.text(doc.splitTextToSize(pdfT(M.label),CW-10)[0],L,55);
  font('normal',10.5); ink([60,60,60]); doc.text(pdfT((M.fac?M.fac+'  -  ':'')+'Journée du '+M.day),L,72);
  font('normal',8.5); ink(MUT); doc.text(pdfT('Généré le '+M.at),R,30,{align:'right'}); var qui=parQui(); if(qui) doc.text(pdfT('par '+qui),R,41,{align:'right'});
  y=106;
  var tiles=[['Anomalies',M.tot.n,INK],['Routes concernées',M.tot.routes,[47,111,222]]];
  var gap=10, tw=(CW-gap*(tiles.length-1))/tiles.length;
  tiles.forEach(function(t,i){
    var x=L+i*(tw+gap);
    fill(SOFT); draw(LINE); doc.setLineWidth(0.6); doc.roundedRect(x,y,tw,64,6,6,'FD');
    fill(t[2]); doc.rect(x+0.3,y+10,3,44,'F');
    font('bold',24); ink(t[2]); doc.text(String(t[1]),x+14,y+34);
    font('normal',8.5); ink(MUT); doc.text(pdfT(t[0]),x+14,y+51);
  });
  y+=92;
  font('bold',13); ink(INK); doc.text(pdfT('Synthèse par catégorie'),L,y); y+=8;
  /* v4.380 : semaine en cours // S-1, puis J // J-1 (tendances : rouge = hausse, vert = baisse) */
  var RC=M.rc, UP=[200,25,38], DN=[24,132,74], SOFTG=[236,239,244];
  var num=function(x,ref,g){return {content:' ',nb:sxN(x),tr:ref===undefined?null:sxTr(x,ref),styles:g?{fillColor:SOFTG}:{}};};
  var nums=function(x){return [num(x.s1),num(x.s,x.s1,1),num(x.j1),num(x.j,x.j1,1)];};   /* v4.381 : S-1, semaine en cours, J-1, J */
  var hd=function(prem,fin){return [prem.concat(['S-1'+(RC.ps1?'\n'+RC.ps1:'')+'\nmoy. / jour',pdfT('Semaine en cours')+(RC.ps?'\n'+RC.ps:'')+'\nmoy. / jour',(RC.j1?pdfT(RC.j1)+'\n':'')+'J-1',pdfT(RC.j)+'\nJour J'],fin)];};
  /* double ligne verticale sur le bord gauche d'une colonne */
  var dble=function(d,cols){ if(cols.indexOf(d.column.index)<0) return; var x=d.cell.x, a=d.cell.y, b=a+d.cell.height, hh=d.section==='head';
    fill(hh?[31,41,55]:[255,255,255]); doc.rect(x-1.5,a,3,b-a,'F'); draw(hh?[255,255,255]:[31,41,55]); doc.setLineWidth(0.8); doc.line(x-1.5,a,x-1.5,b); doc.line(x+1.5,a,x+1.5,b); };
  var dessine=function(d){ var o=d.cell.raw; if(!o||o.nb===undefined) return;
    var cy=d.cell.y+d.cell.height/2+3.3, cx=d.cell.x+d.cell.width/2, nb=pdfT(o.nb), tr=o.tr; font('bold',10); var w1=doc.getTextWidth(nb), w2=0, tt='';
    if(tr){ tt=tr.t; font('bold',8); w2=doc.getTextWidth(tt)+(tr.s?14:7); }
    var x=cx-(w1+w2)/2; font('bold',10); ink(o.nb==='—'?MUT:INK); doc.text(nb,x,cy);
    if(tr){ var c=d.cell.styles.fillColor===SXF['0']?INK:tr.s>0?UP:(tr.s<0?DN:MUT), tx=x+w1+6; font('bold',8); ink(c); fill(c);
      if(tr.s>0) doc.triangle(tx,cy-0.6,tx+5,cy-0.6,tx+2.5,cy-5.2,'F'); else if(tr.s<0) doc.triangle(tx,cy-5.2,tx+5,cy-5.2,tx+2.5,cy-0.6,'F');
      doc.text(tt,tx+(tr.s?7:0),cy-0.3); }
  };
  var HS={fillColor:[31,41,55],textColor:255,fontStyle:'bold',fontSize:8,halign:'center',valign:'middle',cellPadding:{top:5,bottom:5,left:3,right:3}};
  var catRows=RC.cats.map(function(s){return ['',pdfT(s.title),s.nr?String(s.nr):'-'].concat(nums(s)).concat([secPages&&secPages[s.type]?'p. '+secPages[s.type]:'']);});
  catRows.push(['','Total',RC.tot.nr?String(RC.tot.nr):'-'].concat(nums(RC.tot)).concat(['']));
  doc.autoTable({startY:y,margin:{left:L,right:L,top:64,bottom:44},theme:'grid',head:hd([{content:pdfT('Catégorie'),colSpan:2,styles:{halign:'left',cellPadding:{left:7}}},'Routes'],['Page']),body:catRows,
    styles:{font:'helvetica',fontSize:9.5,cellPadding:{top:6,bottom:6,left:5,right:5},lineColor:LINE,lineWidth:0.5,textColor:INK,valign:'middle'},headStyles:HS,
    columnStyles:{0:{cellWidth:28},1:{fontStyle:'bold'},2:{halign:'center',cellWidth:40},3:{cellWidth:66},4:{cellWidth:86},5:{cellWidth:66},6:{cellWidth:78},7:{halign:'center',cellWidth:36,textColor:[47,111,222]}},
    didParseCell:function(d){ var sf=d.section==='body'&&(RC.cats[d.row.index]||RC.tot), cf=sf&&SXF[sxFs(sf)[d.column.index-3]]; if(cf) d.cell.styles.fillColor=cf; if(d.section==='body'&&d.row.index===RC.cats.length){ d.cell.styles.fontStyle='bold'; d.cell.styles.lineWidth={top:1.4,right:0.5,bottom:0.5,left:0.5}; } },
    didDrawCell:function(d){ dble(d,[3,7]); if(d.section!=='body') return; dessine(d); var s=RC.cats[d.row.index]; if(!s) return;
      if(d.column.index===0){ var c=PDFC[s.type]||INK, sz=16, x=d.cell.x+(d.cell.width-sz)/2, yy=d.cell.y+(d.cell.height-sz)/2; fill(c); doc.roundedRect(x,yy,sz,sz,3,3,'F'); icon(s.type,x+2.5,yy+2.5,sz-5); }
      if(secPages&&secPages[s.type]) doc.link(d.cell.x,d.cell.y,d.cell.width,d.cell.height,{pageNumber:secPages[s.type]});
    }});
  y=doc.lastAutoTable.finalY+14;
  font('normal',8); ink(MUT); doc.text(doc.splitTextToSize(pdfT('Moyennes par journée enregistrée. Rouge : plus d\'anomalies, vert : moins. Couleur de chaque case : vert = 0, vert clair = en baisse, rouge clair = en hausse par rapport à la période d\'avant.'+(RC.tol?' '+RC.tol:'')),CW),L,y); y+=20;
  if(RC.routes.length){
    doc.addPage(); y=66; font('bold',13); ink(INK); doc.text(pdfT('Synthèse par route'),L,y); y+=8;   /* v4.380 : toujours en haut d'une page */
    var rr=RC.routes.map(function(r){return [pdfT(r.route)].concat(nums(r)).concat([pdfT(r.det||'-')]);}); rr.push(['Total'].concat(nums(RC.tot)).concat(['']));
    doc.autoTable({startY:y,margin:{left:L,right:L,top:64,bottom:44},theme:'grid',rowPageBreak:'avoid',head:hd([{content:'Route',styles:{halign:'left',cellPadding:{left:7}}}],[{content:pdfT('Détail du jour'),styles:{halign:'left',cellPadding:{left:7}}}]),body:rr,
      styles:{font:'helvetica',fontSize:9,cellPadding:{top:5,bottom:5,left:7,right:5},lineColor:LINE,lineWidth:0.5,textColor:INK,valign:'middle'},headStyles:HS,
      columnStyles:{0:{fontStyle:'bold',cellWidth:56},1:{cellWidth:64},2:{cellWidth:82},3:{cellWidth:64},4:{cellWidth:76},5:{textColor:[60,64,72],fontSize:8.4}},
      didParseCell:function(d){ var sf=d.section==='body'&&(RC.routes[d.row.index]||RC.tot), cf=sf&&SXF[sxFs(sf)[d.column.index-1]]; if(cf) d.cell.styles.fillColor=cf; if(d.section==='body'&&d.row.index===RC.routes.length){ d.cell.styles.fontStyle='bold'; d.cell.styles.lineWidth={top:1.4,right:0.5,bottom:0.5,left:0.5}; } },
      didDrawCell:function(d){ dble(d,[1,5]); if(d.section==='body') dessine(d); }});
    y=doc.lastAutoTable.finalY+26;
  }

  if(M.mx){
    var X=M.mx, BLUE=[31,41,55];
    doc.addPage(); y=66; font('bold',13); ink(INK); doc.text(pdfT('Échecs de livraison et pauses par route'),L,y); y+=8;   /* v4.380 : toujours en haut d'une page */
    var nc=X.codes.length+1;
    var W0={fillColor:[244,245,248],textColor:[26,26,26],fontStyle:'bold',halign:'left'};
    var body=[];
    X.rows.forEach(function(r){
      var row=[{content:pdfT(r.route),styles:{fontStyle:'bold',fillColor:[236,238,242]}}];
      if(r.none) row.push({content:'No Records Found',colSpan:nc,styles:{halign:'left'}});
      else{ X.codes.forEach(function(k){row.push(X.dex?(r.c[k]?String(r.c[k]):''):'-');}); row.push(X.hor?(r.p?String(r.p):''):'-'); }
      body.push(row);
    });
    var hd=[''].concat(X.codes).concat(['PAUSE < '+X.pmin+' MIN']);
    doc.autoTable({startY:y,margin:{left:L,right:L,top:64,bottom:44},theme:'grid',head:[[{content:'Date',styles:W0},{content:pdfT(X.date),colSpan:nc,styles:W0}],[{content:'Facility',styles:W0},{content:pdfT(X.fac),colSpan:nc,styles:W0}],hd.map(function(t){return {content:pdfT(t),styles:{fillColor:BLUE,textColor:[255,204,0],fontStyle:'bold',halign:'center'}};})],body:body,
      styles:{font:'helvetica',fontSize:9,cellPadding:{top:4,bottom:4,left:6,right:6},lineColor:[217,221,227],lineWidth:0.5,textColor:[26,26,26],valign:'middle',halign:'center'},alternateRowStyles:{fillColor:[247,248,250]},
      headStyles:{fillColor:BLUE,textColor:[255,204,0],fontStyle:'bold',fontSize:8.5,halign:'center'},columnStyles:{0:{halign:'left',cellWidth:84}},
      didParseCell:function(d){ if(d.section==='body'&&d.column.index>0&&d.cell.raw&&d.cell.raw.content!=='No Records Found'){ d.cell.styles.fontStyle='bold'; var cv=String(d.cell.raw.content==null?d.cell.raw:d.cell.raw.content); if(cv&&cv!=='-') d.cell.styles.textColor=/min$/.test(cv)?[184,106,0]:[196,20,29]; } },
      didDrawPage:function(){} });
    y=doc.lastAutoTable.finalY+20;
  }

  /* ===== une page par catégorie ===== */
  var section=function(s,cols){
    doc.addPage(); pages[s.type]=doc.internal.getNumberOfPages(); y=60;
    var c=PDFC[s.type]||INK;
    fill(c); doc.roundedRect(L,y,CW,50,8,8,'F');
    fill(tint(c,0.22)); doc.roundedRect(L+12,y+11,28,28,6,6,'F'); icon(s.type,L+17,y+16,18);
    font('bold',17); ink([255,255,255]); doc.text(pdfT(s.title),L+52,y+31);
    font('bold',10); doc.text(pdfT(s.n+' '+(s.unit||('anomalie'+(s.n>1?'s':'')))),R-14,y+24,{align:'right'});
    var chips=[s.routes.length+' route'+(s.routes.length>1?'s':'')];
    font('normal',8.5); doc.text(pdfT(chips.join('  -  ')),R-14,y+37,{align:'right'});
    y+=68;
    if(s.desc){ font('normal',9.5); ink(MUT); var dl=doc.splitTextToSize(pdfT(s.desc),CW); doc.text(dl,L,y); y+=dl.length*12+8; }
    s.routes.forEach(function(rg){
      need(70);
      fill(c); doc.rect(L,y-9,3,13,'F');
      font('bold',11.5); ink(INK); doc.text(pdfT('Route '+rg.route),L+10,y+1.5);
      var rw=doc.getTextWidth(pdfT('Route '+rg.route));
      font('normal',9.5); ink(MUT); doc.text(pdfT('('+rg.rows.length+')'+(rg.partner?'  -  '+rg.partner:'')),L+16+rw,y+1.5);
      y+=9;
      var keys=rg.keys, cs={};
      keys.forEach(function(k,i){ var w={bord:78,cp:62,tw:46,phone:78,when:92,by:92,sig:80,lines:118,nhhn:94,gap:50,dnh:50}[k]; cs[i]={}; if(w) cs[i].cellWidth=w; if(k==='customer'){cs[i].fontStyle='bold';cs[i].minCellWidth=84;} if(k==='address') cs[i].minCellWidth=100; if(k==='cmt'||k==='why'||k==='det'||k==='note') cs[i].minCellWidth=80; if(k==='tw') cs[i].halign='center'; if(k==='bord') cs[i].textColor=[11,87,208]; if(k==='cmt') cs[i].textColor=[60,64,72]; });
      doc.autoTable({startY:y,margin:{left:L,right:L,top:64,bottom:44},theme:'grid',rowPageBreak:'avoid',
        head:[rg.head.map(pdfT)],body:rg.rows.map(function(r){return r.map(pdfT);}),
        styles:{font:'helvetica',fontSize:8.6,cellPadding:{top:4.5,bottom:4.5,left:6,right:6},lineColor:LINE,lineWidth:0.5,textColor:INK,valign:'middle',overflow:'linebreak'},
        headStyles:{fillColor:tint(c,0.86),textColor:INK,fontStyle:'bold',fontSize:8.2,lineColor:tint(c,0.6)},alternateRowStyles:{fillColor:SOFT},columnStyles:cs,
        didDrawCell:function(d){ if(d.section!=='body'||keys[d.column.index]!=='bord') return; var lh=d.cell.styles.fontSize*doc.getLineHeightFactor(), tl=d.cell.text||[], top=d.cell.y+d.cell.height/2-tl.length*lh/2;
          tl.forEach(function(t,i){ t=String(t).replace(/,\s*$/,'').trim(); if(/^(\d{8,}|\d{8}\.\d{6})$/.test(t)) doc.link(d.cell.x,top+i*lh,d.cell.width,lh,{url:refUrl(t)}); }); }
      });
      y=doc.lastAutoTable.finalY+20;
    });
  };
  M.secs.forEach(function(s){section(s);});
  if(M.notes) section(M.notes);

  /* ===== en-têtes et pieds de page ===== */
  var n=doc.internal.getNumberOfPages();
  for(var p=1;p<=n;p++){
    doc.setPage(p);
    if(p>1){ font('bold',8.5); ink(RED); doc.text('RAPPORT DEBRIEF',L,30,{charSpace:0.8}); font('normal',8.5); ink(MUT); doc.text(pdfT(M.label+'  -  '+(M.fac?M.fac+'  -  ':'')+M.date),R,30,{align:'right'}); draw(LINE); doc.setLineWidth(0.6); doc.line(L,38,R,38); }
    draw(LINE); doc.setLineWidth(0.6); doc.line(L,H-30,R,H-30);
    logo(L-2,H-27,15); font('bold',8.5); ink(INK); doc.text('Watson v4',L+14,H-17); var xf=L+14+doc.getTextWidth('Watson v4');
    font('normal',8); ink(MUT); doc.text(pdfT('  -  Rapport Debrief  -  '+M.label+'  -  '+M.date),xf,H-17); doc.text('Page '+p+' / '+n,R,H-17,{align:'right'});
  }
  return {doc:doc,pages:pages};
}
/* données du rapport d'un partenaire, prêtes pour le PDF */
function repModel(key){
  var keep=mailG; mailG=key;
  var g=groups().filter(function(x){return x.key===key;})[0]||{label:'Rapport'};
  var byRoute=function(list,fn){var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);}); o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});};
  var p2=function(n){return (n<10?'0':'')+n;}, now=new Date(), dl=dateLabel(), dm=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dl);
  var M={label:g.label,fac:meta().fac||'',date:dl,day:dm?jour(dm[3]+'-'+dm[2]+'-'+dm[1]):dl,at:p2(now.getDate())+'/'+p2(now.getMonth()+1)+'/'+now.getFullYear()+' à '+p2(now.getHours())+':'+p2(now.getMinutes()),sherloc:SHERLOC,secs:[],notes:null,tot:{n:0,routes:0},byRoute:[]};
  var RT={}, add=function(r,t){ var o=RT[r]||(RT[r]={route:r,n:0,c:{},o:[]}); if(!o.c[t]){o.c[t]=0;o.o.push(t);} o.c[t]++; if(t!=='Notes') o.n++; };
  var DESC={HOR:'Moins de '+horS().pauseMin+' min de pause.',TW:'Écart « TW Diff » des Not Ready et Futile Pickup '+(twTol?'au-delà de la tolérance de '+twLabel():'(strict, sans tolérance)')+'.',GEO:'Ramasses (NR, FP) et livraisons (NH, CA) dont la géolocalisation du scan ne correspond pas à l\'adresse.'};
  SECTIONS.forEach(function(s){
    var list=mailList(s); if(!list.length) return;
    var cols=MCOLS[s.type].filter(function(k){return k!=='route';});
    if(s.type!=='ROUTEA'&&s.type!=='AUTH'&&s.type!=='HOR'&&cols.indexOf('bord')<0) cols.splice(cols.indexOf('cmt')<0?cols.length:cols.indexOf('cmt'),0,'bord');
    var sec={type:s.type,title:s.title,desc:DESC[s.type]||s.desc,n:list.length,routes:[]};
    list.forEach(function(a){ add(a.routeLabel,s.title); });
    byRoute(list,function(a){return a.routeLabel;}).forEach(function(rg){
      var l=rg[1], keys=cols.filter(function(k){return k!=='cmt'||l.some(function(a){return dec(a).comment;});});
      sec.routes.push({route:rg[0],partner:drvName(key,l[0].route),keys:keys,head:keys.map(function(k){return k==='bord'?'Bordereau / Bkg Ref':CV[k][0];}),rows:l.map(function(a){return keys.map(function(k){
        if(k==='bord') return a.hwbs&&a.hwbs.length?a.hwbs.join('\n'):(a.bordereau?String(a.bordereau).split(/,\s*/).join('\n'):(a.ref?'Bkg '+a.ref:'-'));
        if(k==='customer') return custLabel(a)+(a.merged>1?' (x'+a.merged+')':'');
        return CV[k][1](a)||'';
      });})});
    });
    M.secs.push(sec); M.tot.n+=sec.n;
  });
  var nl=mailNotes();
  if(nl.length){
    nl.forEach(function(n){add(n.routeLabel,'Notes');});
    M.notes={type:'NOTES',title:'Route Notes',desc:'',unit:'note'+(nl.length>1?'s':''),n:nl.length,routes:byRoute(nl,function(n){return n.routeLabel;}).map(function(rg){return {route:rg[0],partner:drvName(key,rg[1][0].route),keys:['note','when','by'],head:['Note','Date et heure','Saisi par'],rows:rg[1].map(function(n){return [n.note||'',fmtWhen(n.when)||'',n.by||''];})};})};
  }
  M.byRoute=Object.keys(RT).sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}).map(function(r){var o=RT[r]; return {route:r,n:o.n,det:o.o.map(function(t){return t+' '+o.c[t];}).join('  ·  ')};});
  M.tot.routes=M.byRoute.length; M.rc=repRecap(key);
  var mx=matrixModel(key); if(mx) M.mx={date:mxDate(),fac:meta().fac||'',codes:mx.codes,pmin:mx.pmin,dex:mx.dex,hor:mx.hor,rows:mx.rows};
  mailG=keep; return M;
}
/* pictogrammes blancs des catégories (une fois par session) */
var PDFI=null;
function pdfIcons(){
  if(PDFI) return Promise.resolve(PDFI);
  var map={NOTES:'note'}, out={}; SECTIONS.forEach(function(s){map[s.type]=s.ic;});
  var wlg=new Promise(function(ok){ var im=new Image(); im.onload=function(){ try{ var c=document.createElement('canvas'); c.width=c.height=192; c.getContext('2d').drawImage(im,0,0,192,192); out.LOGO=c.toDataURL('image/png'); }catch(e){} ok(); }; im.onerror=function(){ok();}; im.src='icon-192.png'; });
  return Promise.all([wlg].concat(Object.keys(map).map(function(t){ return new Promise(function(ok){
    var im=new Image(); im.onload=function(){ try{ var c=document.createElement('canvas'); c.width=c.height=96; c.getContext('2d').drawImage(im,0,0,96,96); out[t]=c.toDataURL('image/png'); }catch(e){} ok(); }; im.onerror=function(){ok();};
    im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+DIC[map[t]]+'</svg>');
  }); }))).then(function(){ PDFI=out; return out; });
}
/* « Prénom Nom » de la personne connectée, sous la date du PDF */
function parQui(){ var c=function(t){return String(t||'').trim().toLowerCase().replace(/(^|[\s'’-])(\S)/g,function(x,a,b){return a+b.toUpperCase();});}; try{ return (c(ME.prenom)+' '+c(ME.nom)).trim(); }catch(e){ return ''; } }
function pdfReport(btn,key){
  flashBtn(btn,'…');
  var label=(groups().filter(function(g){return g.key===key;})[0]||{label:'rapport'}).label;
  loadPdf().then(sxFill).then(pdfIcons).then(function(IC){
    var M=repModel(key), J=window.jspdf.jsPDF, b=pdfBuild(J,M,IC,null); b=pdfBuild(J,M,IC,b.pages); /* 2e passe : numéros de page de la synthèse */
    dlBlob('rapport-debrief-'+label.replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+stamp()+'.pdf',b.doc.output('blob'));
  }).then(function(){flashBtn(btn,'PDF prêt ✓');},function(e){ try{console.error(e);}catch(x){} flashBtn(btn,'Échec PDF'); });
}
/* ---------- analyse des fichiers ---------- */
/* liste des points relais de Watson (codes SXB… ↔ Relais Colis K…) pour comparer l'ODD et le dépôt */
function run(){
  var d={NR:[],DB:[],FP:[],DLV:[],PCK:[],HO:[],DEX:[],notes:[],RS:{}};
  files.forEach(function(f){ if(f.kind==='DEBRIEF'){ d.notes=d.notes.concat(f.notes); if(f.rs) Object.keys(f.rs).forEach(function(r){ if(!d.RS[r]) d.RS[r]=f.rs[r]; }); } else if(d[f.kind]) d[f.kind]=d[f.kind].concat(f.rows); });
  result=files.some(function(f){return f.kind!=='UNK'&&f.kind!=='MP';}) ? CD.analyse(d,{hor:horS()}) : null;
  if(newDay(meta().date)) SST={};   /* autre journée : décisions et changements de SST de la veille effacés */
  if(result){ geoLivImport(); geoReseuil(); }
  if(!files.length||!result){view='work';showFiles=true;}
  render();
}

try{ localStorage.removeItem('watson.dbf.gps'); localStorage.removeItem('watson.dbf.geo2'); localStorage.removeItem('watson.dbf.geo'); }catch(e){}
var route0=function(a){return String((a.routes&&a.routes[0])||a.route||'').split(' / ')[0].trim();};
var C=function(s){return CD.clean(s);};
var lineKey=function(l){return [l.f,l.ref,C(l.c),C(l.ad)].join('|');};
var noteKey=function(n){return [n.route,n.when,n.by,n.note].join('|');};
var mKey=function(m){return [m.ref||'',m.hwb||'',C(m.customer),C(m.address),m.cp||''].join('|');};
function srcNow(){var s={}; files.forEach(function(f){ if(f.kind!=='UNK'&&f.kind!=='MP') s[f.kind]=1; }); return s;}
/* colis par route : DEL Completed (c, livrés) et DEL Handed Over (hn, en point relais) */
function livRoutes(){
  var out={}, has={}, vus={};
  files.forEach(function(f){
    if((f.kind!=='DLV'&&f.kind!=='HO')||!f.rows||!f.rows.length) return;
    has[f.kind]=1; var ici=[];
    f.rows.forEach(function(r){
      var rt=String(r['Route ID']||'').trim(); if(!rt) return;
      var h=String(r['HWB']==null?'':r['HWB']).trim(), sig=[f.kind,rt,h,r['Chkpt Time'],r['Pcs'],r['Customer'],r['Address'],r['Remark']].join('|');
      if(vus[sig]) return; ici.push(sig);   /* même fichier chargé deux fois : compté une fois */
      var o=out[rt]||(out[rt]={}), p=parseInt(r['Pcs'],10)||1;
      if(f.kind==='HO'){ o.hn=(o.hn||0)+p; return; }
      o.c=(o.c||0)+p;
    });
    ici.forEach(function(s){vus[s]=1;});
  });
  return {r:out,has:has};
}
function livData(){
  var par={}, tot={n:0,hn:0}, colis=true, noms=false;
  var add=function(p,n,hn){
    var k=!p?'?':(p.kind==='L'?'DHL':(p.name||'?')); if(k!=='?') noms=true;
    var o=par[k]||(par[k]={name:k==='?'?'Non identifié':k,n:0,hn:0}); o.n+=n; o.hn+=hn; tot.n+=n; tot.hn+=hn;
  };
  if(mode==='day'){
    var routes=Object.keys(daySt);
    colis=routes.some(function(r){return daySt[r].c&&daySt[r].c.c!=null;});
    routes.forEach(function(r){
      var d=daySt[r], c=d.c||{}, t=CD.totSum(d.t);
      add(d.p, colis?(c.c||0):(t?t.liv:0), c.hn!=null?c.hn:(t?t.ho:0));
    });
  }else{
    var lv=livRoutes(); if(!lv.has.DLV) return null;
    var pm=partnerMap();
    Object.keys(lv.r).forEach(function(r){ var x=lv.r[r]; add(pm[r],x.c||0,x.hn||0); });
  }
  var l=Object.keys(par).map(function(k){return par[k];}).filter(function(o){return o.n||o.hn;}).sort(function(a,b){return b.n-a.n||a.name.localeCompare(b.name);});
  return {tot:tot,par:noms?l:[],colis:colis,noms:noms};
}
function livHTML(){
  var L=livData(); if(!L||!L.tot.n) return '';
  var nb=function(v){return v.toLocaleString('fr-FR');};
  var tile=function(cls,titre,n,sous){return '<div class="lv'+cls+'"><span class="lvl">'+esc(titre)+'</span><span class="lvn">'+nb(n)+'</span>'+(sous?'<span class="lvs">'+sous+'</span>':'')+'</div>';};
  var relais=function(v){return v?'+ '+nb(v)+' en point relais':'';};
  var h='<div class="livr">'+tile(' tot',L.colis?'Colis livrés':'Envois livrés',L.tot.n,relais(L.tot.hn));
  h+=L.par.map(function(p){return tile('',p.name,p.n,relais(p.hn));}).join('')+'</div>';
  if(!L.noms) h+='<p class="mu livn">Charge le Rapport de Debrief pour le détail par sous-traitant.</p>';
  if(!L.colis) h+='<p class="mu livn">Envois lus dans le Rapport de Debrief. Pour le nombre de colis, réimporte les fichiers du jour et enregistre.</p>';
  return h;
}
var LIVCSS='.dbf .livr{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 12px}.dbf .lv{display:flex;flex-direction:column;gap:2px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:9px 14px}.dbf .lv.tot{border-color:var(--green);border-width:2px}.dbf .lvl{font-size:var(--fs);color:var(--mut);line-height:1.25}.dbf .lvn{font:700 var(--fs-t) var(--disp);color:var(--hi)}.dbf .lvs{font-size:.82em;color:var(--mut)}.dbf .livn{margin:-4px 0 12px}@media (max-width:700px){.dbf .livr{grid-template-columns:repeat(2,minmax(0,1fr))}.dbf .lv.tot{grid-column:1/-1}}';
/* tout ce que contiennent les fichiers chargés, rangé par route */
function collect(complet){
  var by={}, src=srcNow(), fac=meta().fac, parts=partnerMap(), base=partnerBase();
  var get=function(r){r=String(r||'').trim(); return by[r]||(by[r]=Object.assign({a:[],n:[],l:[],s:Object.assign({},src),ok:!!complet,fac:fac,p:parts[r]||null}, SST[r]?{p0:base[r]||{}}:{}));};
  var line=function(f,route,c,ad,ref,rem){ if(!route) return; get(route).l.push({f:f,c:c,ad:ad,ref:String(ref||''),m:C(rem).slice(0,40)}); };
  var dec_=function(v){return String(v==null?'':v).replace(/&apos;|&#0?39;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&');};
  files.forEach(function(f){
    if(f.kind==='DEBRIEF'){ Object.keys(f.partners||{}).forEach(function(r){get(r);}); Object.keys(f.tot||{}).forEach(function(r){get(r).t=f.tot[r];}); return; }
    if(!f.rows||f.kind==='UNK'||f.kind==='MP') return;
    f.rows.forEach(function(r){
      if(!String(r['Shipper']||r['Customer']||r['Address']||'').trim()) return;
      var route=String(r['Route ID']||'').trim(); if(!route) return;
      get(route);
      if(f.kind==='NR'||f.kind==='FP') line(f.kind,route,dec_(r['Shipper']||r['Customer']),dec_(r['Address']),r['Bkg Ref'],r['Remark']);
    });
  });
  (result.dbDetail||[]).forEach(function(x){ if(!x.matches.length) line('DB',String(x.row.route||'').trim(),x.row.customer,x.row.address,x.row.ref,x.row.remark); });
  result.anomalies.forEach(function(a){
    var r=route0(a); if(!r) return; var o=JSON.parse(JSON.stringify(a)); delete o.id; var d=dec(a); o.d={}; if(d.status){o.d.status=d.status;} if(d.auto) o.d.auto=true; if(d.comment) o.d.comment=d.comment; if(d.geo&&!o.geo) o.geo=d.geo; get(r).a.push(o);
  });
  result.notes.forEach(function(n){ var r=String(n.route||'').trim(); if(r) get(r).n.push(n); });
  var lv=livRoutes();
  if(lv.has.DLV||lv.has.HO){ Object.keys(lv.r).forEach(function(r){get(r);}); Object.keys(by).forEach(function(r){ var x=lv.r[r]||{}, c={}; if(lv.has.DLV){c.c=x.c||0;} if(lv.has.HO) c.hn=x.hn||0; by[r].c=c; }); }
  Object.keys(by).forEach(function(r){ var m=geoMv(r.toUpperCase()); if(m) by[r].mv=m; });
  Object.keys(by).forEach(function(r){ var seen={}; by[r].l=by[r].l.filter(function(l){var k=lineKey(l); if(seen[k]) return false; seen[k]=1; return true;}); });
  return by;
}
/* « compléter » : on ajoute ce qui manque, rien n'est compté deux fois */
function sameAnomaly(x,y){
  if(x.type!==y.type) return false;
  if(keyOf(x)===keyOf(y)) return true;
  if(!x.members||!y.members||(x.type!=='GEO'&&x.type!=='DB'&&x.type!=='SIGN'&&x.type!=='AUTH'&&!/^PR(SD|AU|MD)$/.test(x.type)&&x.type!=='DEX'&&x.type!=='FNH')) return false;
  if((x.signataire||'')!==(y.signataire||'')) return false;
  var k={}; x.members.forEach(function(m){k[mKey(m)]=1;}); return y.members.some(function(m){return k[mKey(m)];});
}
function union(a,b,key){var seen={}, out=[]; (a||[]).concat(b||[]).forEach(function(v){var k=key(v); if(!seen[k]){seen[k]=1;out.push(v);}}); return out;}
function merge(old,neu){
  var o=JSON.parse(JSON.stringify(old));
  o.s=Object.assign({},o.s,neu.s); o.ok=o.ok||neu.ok; o.fac=o.fac||neu.fac; if(neu.p0){o.p=neu.p; o.p0=o.p0||neu.p0;} else if(!o.p0) o.p=(o.p&&o.p.name)?o.p:neu.p;
  o.l=union(o.l,neu.l,lineKey); o.n=union(o.n,neu.n,noteKey); o.t=neu.t||o.t; if(neu.mv) o.mv=neu.mv; if(neu.c) o.c=Object.assign({},o.c,neu.c);
  neu.a.forEach(function(a){
    var e=o.a.filter(function(x){return sameAnomaly(x,a);})[0];
    if(!e){o.a.push(a);return;}
    if(a.geo) e.geo=a.geo;
    if(a.dhn!==undefined&&(a.dhn!==null||e.dhn===undefined)) e.dhn=a.dhn;
    if(a.near){e.near=union(e.near,a.near,function(n){return [n.src,C(n.customer),C(n.address)].join('|');}).slice(0,10);}
    if(a.members){e.members=union(e.members,a.members,mKey); if(e.type==='GEO'){e.cpc={}; e.members.forEach(function(m){e.cpc[m.cp]=(e.cpc[m.cp]||0)+1;}); e.checkpoint=Object.keys(e.cpc).join(' / '); e.cpsText=Object.keys(e.cpc).map(function(c){return c+(e.cpc[c]>1?' ×'+e.cpc[c]:'');}).join(' · '); e.count=e.members.length;}}
    if(a.hwbs){e.hwbs=union(e.hwbs,a.hwbs,String); if(e.type==='SIGN'||e.type==='AUTH'||/^PR(SD|AU|MD)$/.test(e.type)||e.type==='DEX'){e.bordereau=e.hwbs.join(', '); e.count=Math.max(e.count||1,a.count||1,e.hwbs.length);}}
    if(a.items){e.items=union(e.items,a.items,function(i){return [i.cp,i.hwb,C(i.customer),C(i.address)].join('|');}); e.parcels=e.count=e.items.length; e.stops=new Set(e.items.map(function(i){return i.customer+'|'+i.address;})).size;}
    e.d=e.d||{};
    if(a.d&&a.d.status&&!a.d.auto){e.d.status=a.d.status;delete e.d.auto;}
    if(a.d&&a.d.comment) e.d.comment=a.d.comment;
  });
  return o;
}
function effective(a){ var d=a.d||{}; if(d.status&&!d.auto) return d.status; return (hasRule(a)||a.autoExc||prxOf(a))?'excused':''; }
/* chiffres d'une route : un PU loupé = ligne NR, FP ou faux DB non excusée */
function stats(d){
  var st={pu:null,nr:0,fp:0,db:0,exc:0,an:{},m:{},md:{}};
  var exc=d.a.filter(function(a){return (a.type==='GEO'||a.type==='DB'||a.type==='TW')&&effective(a)==='excused';});
  var n=0;
  d.l.forEach(function(l){
    var t=l.f==='DB'?'DB':'GEO';
    var same=function(m){return C(m.customer)===C(l.c)&&C(m.address)===C(l.ad);};
    var out=exc.some(function(a){
      /* Hors TW : une carte = une ligne NR ou FP */
      if(a.type==='TW') return a.checkpoint===l.f&&(a.ref&&l.ref?String(a.ref)===l.ref:same(a));
      return a.type===t&&(a.members||[]).some(function(m){
        if(t==='GEO'&&m.cp&&m.cp!==l.f) return false;
        return (m.ref&&l.ref&&String(m.ref)===l.ref)||same(m);});});
    if(out){st.exc++;return;}
    n++; st[l.f.toLowerCase()]++; st.m[l.f]=(st.m[l.f]||0)+1;
    if(l.m){var k=l.f+' · '+l.m; st.md[k]=(st.md[k]||0)+1;}
  });
  if(d.ok||(d.s.NR&&d.s.FP&&d.s.DB)) st.pu=n;
  st.cf={};
  d.a.forEach(function(a){ var e=effective(a); if(e!=='excused') st.an[a.type]=(st.an[a.type]||0)+1; if(e==='confirmed') st.cf[a.type]=(st.cf[a.type]||0)+1; });
  if(d.t) st.t=CD.totSum(d.t);
  if(d.p0) st.p0=d.p0;
  var tws=d.a.filter(function(a){return a.type==='TW'&&effective(a)!=='excused';}), twm=function(a){return +a.twMin||0;};
  if(tws.length) st.tw={a:tws.map(twm),c:tws.filter(function(a){return effective(a)==='confirmed';}).map(twm)};
  return st;
}
function toRow(route,d){ var p=d.p||{}, x=CD.totSum(d.t); return {route:route,partenaire:p.name||'',kind:p.kind||'',vol:x?x.vol:'',nh:x?x.nh:'',ca:x?x.ca:'',stats:JSON.stringify(stats(d)),data:JSON.stringify({a:d.a,n:d.n,l:d.l,s:d.s,ok:d.ok,fac:d.fac,p:d.p,p0:d.p0,t:d.t,mv:d.mv,c:d.c})}; }
function parseData(r){ var d={}; try{d=JSON.parse(r.data||'{}')||{};}catch(e){} d.a=(d.a||[]).filter(keepOld); d.a.forEach(newLabel);d.l=d.l||[];d.n=d.n||[];d.s=d.s||{}; return d; }
/* journées enregistrées : types retirés ignorés ; pause courte recalculée avec le seuil actuel (moins de 29 min par défaut) */
/* journées enregistrées avant le changement de libellé */
function newLabel(a){ if(a.type==='GEO'&&/^G[ée]oloc [àa] v[ée]rifier$/.test(a.comment||'')) a.comment='Géoloc KO'; }
function keepOld(a){ if(!a||OLD_TYPES[a.type]) return false; if(a.type==='SIGN'&&/RECEPTION/.test(CD.clean(a.signataire||''))) return false; if(a.type==='HOR'&&a.xkey&&a.xkey!=='PMIN') return false; if(a.type==='HOR'&&a.xkey==='PMIN'&&typeof a.pause==='number'&&a.pause>=horS().pauseMin) return false; return true; }
var fdate=function(d){return d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'';};
var jour=function(d){return d?new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'';};
var savedDates=function(){return IDX?[...new Set(IDX.map(function(r){return r.date;}))].sort():[];};

/* ---------- enregistrer / ouvrir / supprimer ---------- */
/* attente bloquante : celle de Watson (logo) ; le compteur de Watson doit rester équilibré */
var attDoux=false, TOUCHE=0;
function patiente(v,doux){ v=!!v; if(v===loading) return; loading=v; if(v) attDoux=!!doux; busy(v,attDoux); }
/* v4.446 : dernier geste de l'utilisateur, pour ne pas changer d'écran sous ses doigts après un enregistrement en arrière-plan */
['pointerdown','keydown'].forEach(function(t){ document.addEventListener(t,function(){ TOUCHE=Date.now(); },true); });
/* animations de Watson (case ajoutée, modifiée, retirée) */
var sel=function(id){return FX.card(id);}, CUBES='#main .dbf .cubes';
function fx(kind,id){ FX.on(kind,sel(id)); }
function etat(a){var d=dec(a); return (d.status||'')+'|'+(d.comment||'');}
/* décision prise dans la fenêtre : même mouvement que dans les autres pages */
function decide(a,status,action){
  var excuse=status==='excused'||action==='rule';
  var part=excuse&&!showExc[a.type];
  cur=null; $('#overlay').classList.remove('on');
  if(part) FX.out('mod',sel(a.id));
  if(action==='rule'){ var plus={}; nmsOf(a).forEach(function(n){var k=a.type+'|'+CD.clean(n); rules[k]=plus[k]={type:a.type,name:n};}); commit(a,null); saveRules(plus); }
  else if(action==='unrule'){ var moins=ruleKeys(a); moins.forEach(function(k){delete rules[k];}); commit(a,null); saveRules(null,moins); }
  else commit(a,status);
  render();
  if(!part) fx('mod',a.id);
}
/* décision prise directement sur la carte : un second clic sur le bouton déjà actif remet à statuer */
function quick(a,status){
  var d=dec(a), next=(d.status===status&&!d.auto)?null:status;
  if(next===null&&(hasRule(a)||prxOf(a))) next='todo';
  var part=next==='excused'&&!showExc[a.type];
  if(part) FX.out('mod',sel(a.id));
  lastA=a; commit(a,next,true); render(); if(!part) fx('mod',a.id);
}
function openSave(){
  if(mode!=='import'||!result) return;
  var by=collect(false), routes=Object.keys(by), src=srcNow();
  var miss=['NR','FP','DB'].filter(function(k){return !src[k];});
  var pu=routes.reduce(function(t,r){var d=by[r]; return t+(stats(Object.assign({},d,{ok:true})).pu||0);},0);
  var rep=meta().date;
  $('#s-body').innerHTML='<label class="lbl" for="s-date">Date de la journée</label><input type="date" id="s-date">'+
    (rep?'<div class="mu" style="margin-top:4px">Date lue dans le rapport : '+esc(rep)+'</div>':'')+
    '<div class="status">'+routes.length+' route'+(routes.length>1?'s':'')+' · '+pu+' PU loupé'+(pu>1?'s':'')+' · '+result.anomalies.length+' cartes d\'anomalie</div>'+
    '<div id="s-warn"></div>'+
    (miss.length?'<div class="banner" style="margin-top:10px">Fichier'+(miss.length>1?'s':'')+' non chargé'+(miss.length>1?'s':'')+' : '+miss.join(', ')+'. Sans eux, le nombre de PU loupés de cette journée ne sera pas pris en compte.<label class="chkl"><input type="checkbox" id="s-ok"> Il n\'y avait aucune ligne '+miss.join(' / ')+' ce jour-là : compter la journée</label></div>':'')+
    '<div class="actions"><button type="button" class="s" id="s-no">Annuler</button><button type="button" class="p" id="s-go" disabled>Enregistrer</button></div>';
  $('#overlaySave').classList.add('on');
}
function saveWarn(){
  var d=$('#s-date').value, rep=meta().date, w='';
  if(d&&savedDates().indexOf(d)>=0) w+='<div class="banner" style="margin-top:10px">Cette date est déjà enregistrée : elle sera complétée avec les éléments nouveaux, rien ne sera compté deux fois.</div>';
  if(d&&rep&&rep!==fdate(d)) w+='<div class="banner" style="margin-top:10px">La date choisie n\'est pas celle du rapport ('+esc(rep)+').</div>';
  $('#s-warn').innerHTML=w; $('#s-go').disabled=!d;
}
async function doSave(){
  var date=$('#s-date').value; if(!date) return;
  var ok=!!($('#s-ok')&&$('#s-ok').checked), by=collect(ok);
  $('#overlaySave').classList.remove('on');
  /* v4.446 : la fenêtre se ferme tout de suite, la journée s'envoie en arrière-plan ; elle s'ouvre toute seule si tu n'as rien touché entre-temps */
  var t0=Date.now(), res=result, tout=TOUT;
  var vu=function(){ return !!(host&&host.isConnected&&host.offsetParent!==null); };
  var libre=function(){ return TOUCHE<=t0&&result===res&&mode==='import'&&vu(); };
  toast('Enregistrement de la journée du '+fdate(date)+'…');
  enqueue(async function(){
    var old={}; (await api('dbf_day',{date:date})).forEach(function(r){old[r.route]=parseData(r);});
    var rows=Object.keys(by).map(function(r){return toRow(r,old[r]?merge(old[r],by[r]):by[r]);});
    IDX=(await api('dbf_save',{date:date,rows:rows,tout:tout})).rows;
    var fait='Journée du '+fdate(date)+' enregistrée';
    if(libre()&&await openDay(date,libre)){ toast(fait); FX.on('add',CUBES); }
    else { render(); toast(fait, vu()&&!(mode==='day'&&dayDate===date)?{label:'Ouvrir',fn:function(){openDay(date);}}:null); }
  }, null, 'dbf');
}
function leaveDay(){
  if(mode!=='day') return;
  flushDay(); mode='import'; dayDate=''; daySt={}; files=stash.files; result=stash.result; showFiles=stash.showFiles; SST=stash.sst; stash=null; view='work'; repTab=null; showExc={};
}
async function openDay(date,si){
  if(!si) patiente(true,true);
  try{
    var rows=await api('dbf_day',{date:date});
    if(si&&!si()) return false;
    leaveDay();
    stash={files:files,result:result,showFiles:showFiles,sst:SST}; SST={};
    mode='day'; dayDate=date; daySt={}; view='work'; repTab=null; showExc={};
    var an=[], notes=[], src={}, partners={}, fac='', seq=0;
    rows.sort(function(a,b){return a.route.localeCompare(b.route);}).forEach(function(r){
      var d=parseData(r); daySt[r.route]=d; Object.assign(src,d.s); fac=fac||d.fac; if(d.p||d.p0) partners[r.route]=d.p0||d.p; if(d.p0&&d.p&&d.p.name) SST[r.route]=d.p;
      d.a.forEach(function(a){var o=JSON.parse(JSON.stringify(a)); o.id=o.type+'|'+(++seq); o.r0=r.route; an.push(o);});
      d.n.forEach(function(n){notes.push(n);});
    });
    var m={date:fdate(date),fac:fac||''};
    files=Object.keys(src).filter(function(k){return k!=='DEBRIEF';}).map(function(k){return {id:++uid,kind:k,name:k,rows:[],meta:m};});
    files.push({id:++uid,kind:'DEBRIEF',name:'Rapport',notes:notes,partners:partners,meta:m});
    if(!src.DEBRIEF&&!notes.length&&!Object.keys(partners).length) files[files.length-1].kind='META';
    result={anomalies:an,notes:notes,stats:{},dbDetail:[]}; showFiles=false;
    var ajout=0;
    Object.keys(daySt).forEach(function(r){ if(!daySt[r].mv) return; geoLivAdd(daySt[r].mv,r,r).forEach(function(x){ geoLivSet(x); dirty[r]=1; dirtyIds[x.a.id]=1; ajout++; }); fnhAdd(daySt[r].mv,r,r).forEach(function(a){ dirty[r]=1; dirtyIds[a.id]=1; ajout++; }); });
    if(geoReseuil()) ajout++;
    if(ajout) flushDay();
  }catch(e){ toast(e.message||'Chargement impossible'); }
  if(!si) patiente(false); render(); return true;
}
var dirty={}, dirtyIds={};
function saveDay(all){
  if(mode!=='day') return;
  if(all) Object.keys(daySt).forEach(function(r){dirty[r]=1;});
  else if(cur){ dirty[cur.r0]=1; dirtyIds[cur.id]=1; }
  else if(lastA){ dirty[lastA.r0]=1; dirtyIds[lastA.id]=1; }
  flushDay();
}
function flushDay(){
  var l=Object.keys(dirty); dirty={}; if(!l.length||mode!=='day') return;
  var date=dayDate, ids=Object.keys(dirtyIds);
  var snaps=l.filter(function(r){return daySt[r];}).map(function(r){
    var d=daySt[r], ref=result.anomalies.filter(function(a){return a.r0===r;});
    d.a=ref.map(function(a){var o=JSON.parse(JSON.stringify(a)); delete o.id; delete o.r0; var x=dec(a); o.d={}; if(x.status)o.d.status=x.status; if(x.auto)o.d.auto=true; if(x.comment)o.d.comment=x.comment; return o;});
    return {r:r, d:Object.assign({},d,{a:d.a}), ref:ref};
  });
  var fin=function(){ ids.forEach(function(id){ delete dirtyIds[id]; var c=document.querySelector(sel(id)); if(c) c.classList.remove('sync'); }); };
  // v4.436 : les décisions que je n'ai pas touchées sont reprises du serveur (un collègue travaille peut-être sur la même journée)
  var recu=false;
  /* v4.439 (n 53) : après une coupure, l'enregistrement a souvent réussi : on relit la journée avant d'annoncer une erreur */
  var passe=function(lu){ var srv={}; (lu||[]).forEach(function(r){ srv[r.route]=parseData(r); });
    var trace=function(a){ return (a||[]).map(function(x){return keyOf(x)+'='+JSON.stringify(x.d||{});}).sort().join('|'); };
    return snaps.every(function(s){ return srv[s.r]&&trace(srv[s.r].a)===trace(s.d.a); }); };
  var envoi=function(){ var rows=snaps.map(function(s){return toRow(s.r,s.d);}); return api('dbf_save',{date:date,rows:rows,tout:TOUT}).then(function(x){IDX=x.rows; fin(); if(recu) montre(date);}, function(e){
    if(!(typeof netErr==='function'&&netErr(e))) throw e;
    return new Promise(function(ok){setTimeout(ok,4000);}).then(function(){return api('dbf_day',{date:date});}).then(function(lu){ if(!passe(lu)) throw e; fin(); }, function(){ throw e; });
  }); };
  if(snaps.length) enqueue(function(){ return api('dbf_day',{date:date}).then(function(lu){ recu=reprend(snaps,lu,ids,date); },function(){}).then(envoi); }, function(e){ fin(); if(typeof netErr==='function'&&netErr(e)) return; revenir(date); }, 'dbf');
}
/* v4.436 : décision refusée : l'écran revient à ce que le serveur a vraiment gardé */
function revenir(date){ if(mode!=='day'||dayDate!==date||document.querySelector('.modal.on:not(#mErr), #overlay.on')) return; openDay(date).then(function(){ toast('La décision n’a pas été enregistrée.'); }); }
function manuel(x){ return !!(x&&((x.status&&!x.auto)||x.comment)); }
function reprend(snaps,lu,ids,date){
  var srv={}, change=false; (lu||[]).forEach(function(r){ srv[r.route]=parseData(r); });
  snaps.forEach(function(s){
    var o=srv[s.r]; if(!o) return; var par={};
    o.a.forEach(function(a){ (par[keyOf(a)]=par[keyOf(a)]||[]).push(a); });
    s.d.a.forEach(function(a,i){
      var x=par[keyOf(a)]&&par[keyOf(a)].shift(), loc=s.ref[i];
      if(!x||ids.indexOf(loc.id)>=0) return;
      var eux=x.d||{}; if(!manuel(eux)&&!manuel(a.d)) return;
      if(JSON.stringify(eux)===JSON.stringify(a.d)) return;
      a.d=JSON.parse(JSON.stringify(eux));
      if(mode==='day'&&dayDate===date){ loc.d=JSON.parse(JSON.stringify(eux)); change=true; }
    });
  });
  return change;
}
/* montre les décisions reçues, sans déranger une fenêtre ouverte */
function montre(date){ if(mode==='day'&&dayDate===date&&!document.querySelector('.modal.on, #overlay.on')) render(); }
async function delDay(){
  var d=dayDate; if(!d||!await ask('Supprimer la journée ?','Les chiffres et anomalies du '+fdate(d)+' seront définitivement effacés.','Supprimer')) return;
  var avant=IDX; dirty={}; dirtyIds={};
  FX.out('del',CUBES); leaveDay(); IDX=IDX.filter(function(r){return r.date!==d;}); render();
  enqueue(function(){ return api('dbf_del',{date:d,tout:TOUT}).then(function(x){IDX=x.rows; render(); toast('Journée supprimée');}); }, function(){ IDX=avant; render(); }, 'dbf');
}
async function resetImport(){
  if(!await ask('Remettre à zéro ?','Les fichiers chargés et les décisions non enregistrées seront effacés de cet écran.','Remettre à zéro')) return;
  FX.out('del',CUBES); mvMem={}; SST={}; store={};persist();showExc={};files=[];errs=[];result=null;view='work';showFiles=true;run();
}
function downloadXlsx(){ loadXlsx().then(function(){ dlBlob('rapport-debrief-'+stamp()+'.xlsx',new Blob([buildXlsx()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); }).catch(function(e){toast(e.message);}); }

/* ---------- écran ---------- */
var menuOn=false;
var bi=function(n){return '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true">'+DIC[n]+'</svg>';};
/* boutons à droite de la ligne « Analyse | Perf dialog » de la page */
function headBox(box){
  var pg=box.closest('.pg'), tabs=pg&&pg.querySelector('.pgtabs'); headEl=null; if(!tabs) return;
  var ab=tabs.querySelector('#dbfHead');
  if(!ab){ tabs.classList.add('svtabs'); ab=document.createElement('div'); ab.className='abr'; ab.id='dbfHead'; tabs.appendChild(ab); ab.addEventListener('click',onHead); }
  headEl=ab;
}
function headHTML(){
  var n=geoList().length;
  return '<button type="button" class="'+(n?'p':'s')+'" id="dbfGeo" title="Géoloc KO : routes concernées et fichiers Map View">'+bi('pin')+'Géoloc KO'+(result?' ('+n+')':'')+'</button>'+
    '<button type="button" class="s" id="dbfSet" title="Réglages" aria-label="Réglages" aria-pressed="'+(tab==='set')+'">'+bi('gear')+'<span class="pp-lb">Réglages</span></button>';
}
function onHead(e){
  if(e.target.closest('#dbfSet')){ tab=tab==='set'?'anom':'set'; menuOn=false; render(); }
  else if(e.target.closest('#dbfGeo')) geoOpen();
}
/* ---------- Géoloc KO : un fichier Map View par route (géoloc prévue et réelle de chaque checkpoint) ---------- */
var GEO_SEUIL=750, mvMem={}, geoMsg=[], geoVu={};
function isMapView(aoa){ var h=(aoa&&aoa[0])||[]; return h.indexOf('Chkpt Geocode')>=0&&h.indexOf('SD Geocode')>=0; }
function geoPt(v){ var m=String(v==null?'':v).split(','); if(m.length!==2) return null; var a=parseFloat(m[0]), b=parseFloat(m[1]); return isFinite(a)&&isFinite(b)&&(a||b)?[a,b]:null; }
function geoDist(p,q){
  var k=Math.PI/180, x=Math.sin((q[0]-p[0])*k/2), y=Math.sin((q[1]-p[1])*k/2);
  return 12742000*Math.asin(Math.sqrt(x*x+Math.cos(p[0]*k)*Math.cos(q[0]*k)*y*y));
}
function geoTxt(m){ return m<1000?Math.round(m)+' m':(m/1000).toFixed(2).replace('.',',')+' km'; }
function parseMapView(aoa,name){
  var m=String(name).match(/MAP_VIEW_[A-Z]+_[A-Z0-9]+_([A-Z0-9]+(?:-[A-Z0-9]+)?)_(\d{2})(\d{2})(\d{4})/i);
  if(!m) throw new Error('nom de fichier non reconnu (attendu : MAP_VIEW_FR_SXBSXB_ROUTE_JJMMAAAA)');
  var h=aoa[0].map(function(x){return String(x).trim();});
  var col=function(r,k){var i=h.indexOf(k); return i<0||r[i]==null?'':String(r[i]).trim();};
  var txt=function(v){return v.replace(/&apos;|&#0?39;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/\s+/g,' ');};
  var rows=aoa.slice(1).map(function(r){
    var p=geoPt(col(r,'SD Geocode')), q=geoPt(col(r,'Chkpt Geocode'));
    return {time:col(r,'Time'),cp:col(r,'Chkpt').toUpperCase(),ref:col(r,'BkgRef'),hwb:col(r,'HWB'),sv:col(r,'SVP ID'),customer:txt(col(r,'Customer Name')),address:txt(col(r,'Address')),d:p&&q?geoDist(p,q):null,q:q};
  }).filter(function(r){return r.cp&&r.cp!=='DEPAR'&&r.cp!=='ARRVD';});
  return {route:m[1].toUpperCase(),date:m[2]+'/'+m[3]+'/'+m[4],rows:rows};
}
/* Faux NH : NH à plus de FNH_SEUIL de l'adresse, puis dépôt en relais (HN) du même bordereau dans les 15 minutes.
   Toutes les paires NH → HN sont gardées avec leur distance : un seuil changé plus tard s'applique sans renvoyer les fichiers.
   Seul le Map View garde les deux : l'export DEL Exceptions perd le NH dès que le HN est saisi. */
var FNH_MIN=15, FNH_SEUIL=750;   /* distance propre aux Faux NH */
function mvSec(t){ var s=String(t==null?'':t).trim(), m=s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/); if(m) return (+m[1])*3600+(+m[2])*60+(+(m[3]||0)); var n=Number(s); return s&&n>=0&&n<1?Math.round(n*86400):null; }
function mvHm(sec){ var p=function(n){return (n<10?'0':'')+n;}; return p(Math.floor(sec/3600))+':'+p(Math.floor(sec/60)%60); }
function geoFaux(rows){
  var nh={}, out=[], vu={};
  rows.forEach(function(r){ var t=mvSec(r.time); if(r.cp==='NH'&&r.hwb&&t!==null&&r.d!=null) (nh[r.hwb]=nh[r.hwb]||[]).push({r:r,t:t}); });
  rows.forEach(function(r){
    var t=mvSec(r.time); if(r.cp!=='HN'||!r.hwb||t===null||vu[r.hwb]) return;
    var x=(nh[r.hwb]||[]).filter(function(x){return t>=x.t&&t-x.t<=FNH_MIN*60;}).sort(function(a,b){return b.t-a.t;})[0];
    if(!x) return; vu[r.hwb]=1;
    out.push({n:x.r.customer,ad:x.r.address,h:r.hwb,nh:mvHm(x.t),hn:mvHm(t),dm:Math.floor((t-x.t)/60),m:Math.round(x.r.d),dhn:x.r.q&&r.q?Math.round(geoDist(x.r.q,r.q)):null,sv:r.sv||''});
  });
  return out;
}
/* Couleurs des deux bulles de distance.
   Adresse → NH : rouge au-delà de 1 km, sinon orange.
   NH → HN : rouge si plus petite qu'adresse → NH, sinon orange sous 2 km, sinon vert. */
function fnhC1(a){ return a.ecart>1000?'dr':'do'; }
function fnhC2(a){ return a.dhn<a.ecart?'dr':(a.dhn<2000?'do':'dg'); }
function fnhB1(a,l){ return a.ecart==null?'':'<span class="tag dist '+fnhC1(a)+'" title="Distance entre l\'adresse et le NH">'+(l||'')+geoTxt(a.ecart)+'</span>'; }
/* dhn absent : journée enregistrée avant cette mesure (rien) ; null : le fichier n'a pas la géoloc du HN */
function fnhB2(a,l){ return a.dhn===undefined?'':(a.dhn===null?'<span class="tag wn" title="Pas de géoloc sur le HN">'+(l||'')+'?</span>':'<span class="tag dist '+fnhC2(a)+'" title="Distance entre le NH et le dépôt en relais (HN)">'+(l||'')+geoTxt(a.dhn)+'</span>'); }
/* crée les dossiers Faux NH manquants d'après un fichier reçu (ou enregistré avec la journée) */
function fnhAdd(rec,route,r0){
  var neufs=[];
  (rec.fnh||[]).filter(function(y){return y.m>FNH_SEUIL;}).forEach(function(y){
    var k=C(y.n)+'|'+C(y.ad);
    var a=result.anomalies.filter(function(a){return a.type==='FNH'&&geoSame(geoRoute(a),route)&&C(a.customer)+'|'+C(a.address)===k;})[0];
    if(!a){
      a={id:'FNH|'+(++uid),type:'FNH',xkey:'fnh',route:route,routeLabel:CD.routeBase(route),customer:y.n,address:y.ad,names:[y.n],merged:1,bordereau:'',hwbs:[],ref:'',members:[{customer:y.n,address:y.ad,hwb:'',ref:''}],
        nhTime:y.nh,time:y.hn,delta:y.dm,ecart:y.m,dhn:y.dhn,relais:y.sv,comment:''};
      if(r0) a.r0=r0;
      result.anomalies.push(a); neufs.push(a);
    }
    if(y.h&&a.hwbs.indexOf(y.h)<0) a.hwbs.push(y.h);
    a.count=a.hwbs.length||1;
    if(y.dhn!==undefined&&(a.dhn==null||(y.dhn!==null&&y.m>=a.ecart))) a.dhn=y.dhn;
    if(y.m>a.ecart) a.ecart=y.m;
  });
  return neufs;
}
/* mention « Faux NH » sur le Géoloc KO correspondant, tant que le Faux NH n'est pas excusé */
function estFaux(a){
  if(a.type!=='GEO'||a.xkey!=='liv'||!result) return false;
  var k=C(a.customer)+'|'+C(a.address);
  return result.anomalies.some(function(x){return x.type==='FNH'&&geoSame(geoRoute(x),geoRoute(a))&&C(x.customer)+'|'+C(x.address)===k&&dec(x).status!=='excused';});
}
/* contrôle possible seulement avec des Map View ; partiel tant qu'il en manque pour des routes avec dépôts en relais */
function hnRoutes(){
  var o={};
  if(mode==='day') Object.keys(daySt).forEach(function(r){ var c=daySt[r].c; if(c&&c.hn) o[r.toUpperCase()]=c.hn; });
  else { var lv=livRoutes(); Object.keys(lv.r).forEach(function(r){ if(lv.r[r].hn) o[r.toUpperCase()]=lv.r[r].hn; }); }
  return o;
}
function fnhVu(){
  if(!result) return false;
  if(result.anomalies.some(function(a){return a.type==='FNH';})) return true;
  if(mode==='day') return Object.keys(daySt).some(function(r){return daySt[r].mv&&daySt[r].mv.fnh;});
  var day=geoJour(); return Object.keys(mvMem).some(function(k){return !day||mvMem[k].date===day;});
}
var geoRoute=function(a){return String(a.r0||a.route||'').trim().toUpperCase();};
var geoSame=function(x,y){return x===y||x===y.replace(/-[A-Z0-9]$/,'')||y===x.replace(/-[A-Z0-9]$/,'');};
var geoRef=function(v){return String(v==null?'':v).trim().replace(/^0+/,'');};
var geoJour=function(){return mode==='day'?fdate(dayDate):(meta().date||'');};
function geoDossiers(){ return result?anoms().filter(function(a){return a.type==='GEO';}):[]; }
/* fichier déjà reçu pour cette route (en mémoire, ou enregistré avec la journée) */
function geoMv(route){
  var day=geoJour(), k=Object.keys(mvMem).filter(function(k){var v=mvMem[k]; return (!day||v.date===day)&&geoSame(v.route,route);})[0];
  if(k) return mvMem[k];
  return mode==='day'&&daySt[route]?daySt[route].mv||null:null;
}
/* décision d'un dossier d'après le fichier : une décision prise à la main (confirmé, excusé) est gardée */
function geoSet(a,r,max){
  var d=dec(a), g=a.geo||d.geo, mine=!!(g&&g.st&&g.st===d.status&&!d.auto);
  var manuel=!!d.status&&d.status!=='check'&&!mine;
  var geo={r:r,m:max==null?null:Math.round(max),st:'',c:''}, nd={};
  if(d.status&&!d.auto) nd.status=d.status;
  if(d.comment) nd.comment=d.comment;
  if(!manuel){
    var st=r==='ko'?'confirmed':(r==='ok'?'excused':'');
    var txt=r==='ko'?'Écart '+geoTxt(geo.m):(r==='na'?'Pas de géoloc':'');
    if(!nd.comment||(g&&g.c===nd.comment)){ if(txt) nd.comment=txt; else delete nd.comment; geo.c=txt; }
    if(st) nd.status=st; else if(mine) delete nd.status;
    geo.st=st;
  }
  a.geo=geo;
  if(mode==='day'){ a.d=nd; dirty[a.r0]=1; dirtyIds[a.id]=1; }
  else store[keyOf(a)]=Object.assign({},nd,{geo:geo});
  return manuel;
}
function geoApply(mv){
  var res={n:0,ko:0,ok:0,na:0,abs:0,kept:0};
  geoDossiers().filter(function(a){return geoSame(geoRoute(a),mv.route);}).forEach(function(a){
    res.n++;
    var mem=(a.members&&a.members.length)?a.members:[{ref:a.ref,cp:a.checkpoint,customer:a.customer,address:a.address}];
    var max=null, na=false, abs=false;
    mem.forEach(function(m){
      var cps=m.cp?[m.cp]:String(a.checkpoint).split(' / ');
      var rows=mv.rows.filter(function(r){
        if(cps.indexOf(r.cp)<0) return false;
        return m.ref&&r.ref?geoRef(r.ref)===geoRef(m.ref):C(r.customer)===C(m.customer)&&(a.xkey!=='liv'||C(r.address)===C(m.address));
      });
      if(!rows.length){abs=true;return;}
      var ds=rows.map(function(r){return r.d;}).filter(function(v){return v!=null;});
      if(!ds.length){na=true;return;}
      var v=Math.max.apply(null,ds); if(max==null||v>max) max=v;
    });
    var r=max!=null&&max>GEO_SEUIL?'ko':(na?'na':(abs?'abs':'ok'));
    if(r==='abs'){res.abs++;return;}
    res[r]++;
    if(geoSet(a,r,max)) res.kept++;
  });
  return res;
}
/* tous les checkpoints du fichier au-delà du seuil (une ligne par arrêt et client) */
function geoGaps(rows){
  var seen={}, out=[];
  rows.forEach(function(r){
    if(r.d==null||r.d<=GEO_SEUIL) return;
    var k=[r.cp,C(r.customer),C(r.address),Math.round(r.d)].join('|');
    if(seen[k]){seen[k].q++;return;}
    out.push(seen[k]={t:r.time,c:r.cp,n:r.customer,ad:r.address,m:Math.round(r.d),q:1});
  });
  return out.slice(0,60);
}
/* NH et CA dont la géoloc est au-delà du seuil (ou absente) : des dossiers Géoloc KO distincts de ceux des ramasses NR / FP */
var GEO_LIV=/^(NH|CA)$/;
function geoLiv(rows){
  return rows.filter(function(r){return GEO_LIV.test(r.cp)&&(r.d==null||r.d>GEO_SEUIL);}).map(function(r){return {c:r.cp,n:r.customer,ad:r.address,h:r.hwb,m:r.d==null?null:Math.round(r.d)};});
}
/* crée les dossiers manquants d'après un fichier reçu (ou enregistré avec la journée) ; renvoie les nouveaux, avec leur plus grand écart */
function geoLivAdd(rec,route,r0){
  var list=(rec.liv||(rec.g||[]).filter(function(g){return GEO_LIV.test(g.c);}).map(function(g){return {c:g.c,n:g.n,ad:g.ad,h:'',m:g.m};})).filter(function(x){return x.m==null||x.m>GEO_SEUIL;});
  var by={}, neufs=[];
  list.forEach(function(x){ var k=C(x.n)+'|'+C(x.ad); (by[k]=by[k]||[]).push(x); });
  Object.keys(by).forEach(function(k){
    var l=by[k], x=l[0], max=null;
    var a=result.anomalies.filter(function(a){return a.type==='GEO'&&a.xkey==='liv'&&geoSame(geoRoute(a),route)&&C(a.customer)+'|'+C(a.address)===k;})[0], neuf=!a;
    if(neuf){
      a={id:'GEO|L'+(++uid),type:'GEO',xkey:'liv',route:route,routeLabel:CD.routeBase(route),customer:x.n,address:x.ad,names:[x.n],merged:1,bordereau:'',hwbs:[],ref:'',members:[],cpc:{},comment:'Géoloc KO'};
      if(r0) a.r0=r0;
      result.anomalies.push(a);
    }
    l.forEach(function(y){
      if(!a.members.some(function(m){return m.cp===y.c;})){ a.members.push({customer:a.customer,address:a.address,hwb:'',ref:'',cp:y.c}); a.cpc[y.c]=1; }
      if(y.h&&a.hwbs.indexOf(y.h)<0) a.hwbs.push(y.h);
      if(y.m!=null&&(max==null||y.m>max)) max=y.m;
    });
    a.count=a.members.length; a.checkpoint=Object.keys(a.cpc).join(' / '); a.cpsText=a.checkpoint;
    if(neuf) neufs.push({a:a,max:max});
  });
  return neufs;
}
/* seuil relevé : les décisions prises d'office entre l'ancien et le nouveau seuil sont revues ; celles prises à la main restent */
function geoReseuil(){
  var sortent=[], change=0;
  result.anomalies.forEach(function(a){
    if(a.type!=='GEO') return;
    var d=dec(a), g=a.geo||d.geo;
    if(!g||g.r!=='ko'||g.m==null||g.m>GEO_SEUIL) return;
    if(d.status&&!d.auto&&d.status!==g.st) return;
    if(a.xkey==='liv') sortent.push(a); else geoSet(a,'ok',g.m);
    change++; if(a.r0){ dirty[a.r0]=1; dirtyIds[a.id]=1; }
  });
  /* Faux NH sous le seuil : retirés, sauf décision ou commentaire saisis à la main */
  result.anomalies.forEach(function(a){
    if(a.type!=='FNH'||a.ecart==null||a.ecart>FNH_SEUIL) return;
    var d=dec(a);
    if((d.status&&!d.auto)||d.comment) return;
    sortent.push(a); change++; if(a.r0){ dirty[a.r0]=1; dirtyIds[a.id]=1; }
  });
  if(sortent.length) result.anomalies=result.anomalies.filter(function(a){return sortent.indexOf(a)<0;});
  return change;
}
var geoLivSet=function(x){ geoSet(x.a,x.max==null?'na':'ko',x.max); };
/* nouvel import : l'analyse est recalculée, les NH / CA des fichiers déjà reçus sont remis */
function geoLivImport(){
  var day=meta().date;
  Object.keys(mvMem).forEach(function(k){ var v=mvMem[k]; if(day&&v.date!==day) return; geoLivAdd(v,v.route).forEach(function(x){ if(!store[keyOf(x.a)]) geoLivSet(x); }); fnhAdd(v,v.route); });
}
function geoReceive(got,bad){
  var day=geoJour(), msg=(bad||[]).map(function(t){return {k:'bad',t:t};}), lus=0, faux=0;
  got.forEach(function(x){
    var mv=x.mv;
    if(!result){ msg.push({k:'bad',t:x.name+' : charge d\'abord les fichiers du jour, ou choisis une journée enregistrée.'}); return; }
    if(day&&mv.date!==day){ msg.push({k:'bad',t:mv.route+' : fichier du '+mv.date+', la journée affichée est du '+day+'. Ignoré.'}); return; }
    if(!mv.rows.length){ msg.push({k:'bad',t:mv.route+' : fichier vide, à retélécharger (il n\'a pas été pris en compte).'}); return; }
    var rec={f:x.name,route:mv.route,date:mv.date,g:geoGaps(mv.rows),liv:geoLiv(mv.rows),fnh:geoFaux(mv.rows)}, r0='';
    if(mode==='day'){
      r0=Object.keys(daySt).filter(function(r){return geoSame(r.toUpperCase(),mv.route);})[0];
      if(!r0){ r0=mv.route; daySt[r0]={a:[],n:[],l:[],s:{},ok:false,fac:meta().fac,p:null}; }
    }
    geoLivAdd(rec,r0||mv.route,r0).forEach(function(n){ if(n.a.r0){ dirty[n.a.r0]=1; dirtyIds[n.a.id]=1; } });
    fnhAdd(rec,r0||mv.route,r0).forEach(function(a){ if(a.r0){ dirty[a.r0]=1; dirtyIds[a.id]=1; } });
    geoApply(mv);
    mvMem[mv.date+'|'+mv.route]=rec;
    if(mode==='day') Object.keys(daySt).forEach(function(r){ if(geoSame(r.toUpperCase(),mv.route)){ daySt[r].mv=rec; dirty[r]=1; } });
    lus++; faux+=result.anomalies.filter(function(a){return a.type==='FNH'&&geoSame(geoRoute(a),mv.route);}).length;
  });
  if(mode==='day') flushDay(); else persist();
  if(lus) msg.unshift({k:'ok',t:lus+' fichier'+(lus>1?'s lus':' lu')+(faux?' · '+faux+' Faux NH':'')});
  geoMsg=msg; render(); if(result){ geoRender(); $('#overlayGeo').classList.add('on'); }
  else if(msg.length) toast(msg[0].t);
}
function geoRead(list){
  var arr=Array.prototype.slice.call(list), bad=[], got=[];
  patiente(true);
  Promise.all(arr.map(function(f){return readFile(f).then(function(x){ if(x.kind==='MV') got.push(x); else bad.push(f.name+' : ce n\'est pas un fichier Map View'); }).catch(function(err){bad.push(f.name+' : '+err.message);});}))
   .then(function(){ patiente(false); got.sort(function(a,b){return a.mv.route.localeCompare(b.mv.route);}); geoReceive(got,bad); });
}
function geoList(){ return geoDossiers().filter(function(a){return !dec(a).status;}); }
function geoOpen(){
  if(!result){ toast('Charge d\'abord les fichiers du jour, ou choisis une journée enregistrée.'); return; }
  geoMsg=[]; geoVu={}; geoRender(); $('#overlayGeo').classList.add('on');
}
function geoEcart(a){
  var g=a.geo||dec(a).geo; if(!g) return '<span class="mu">—</span>';
  if(g.r==='na') return '<span class="tag wn">Pas de géoloc</span>';
  return '<span class="tag '+(g.r==='ko'?'u':'ok')+'">'+geoTxt(g.m)+'</span>';
}
var GEOST={confirmed:'Confirmé',excused:'Excusé',check:'À vérifier'};
function geoRender(){
  var by={}, day=geoJour();
  geoDossiers().forEach(function(a){var r=geoRoute(a); (by[r]=by[r]||[]).push(a);});
  Object.keys(mvMem).forEach(function(k){var v=mvMem[k]; if((!day||v.date===day)&&!Object.keys(by).some(function(r){return geoSame(r,v.route);})) by[v.route]=[];});
  var nh={};
  result.anomalies.forEach(function(a){ if(a.type==='DEX'&&GEO_LIV.test(a.checkpoint)){ var r=geoRoute(a); nh[r]=(nh[r]||0)+1; } });
  Object.keys(nh).forEach(function(r){ if(!Object.keys(by).some(function(k){return geoSame(k,r);})) by[r]=[]; });
  var hn=hnRoutes(), hnDe=function(r){return Object.keys(hn).filter(function(k){return geoSame(k,r);}).reduce(function(t,k){return t+hn[k];},0);};
  Object.keys(hn).forEach(function(r){ if(!Object.keys(by).some(function(k){return geoSame(k,r);})) by[r]=[]; });
  var routes=Object.keys(by).sort(function(x,y){return by[y].length-by[x].length||x.localeCompare(y,undefined,{numeric:true});});   /* les routes les plus chargées en premier */
  var avec=routes.filter(function(r){return by[r].length||nh[r]||hnDe(r);}), recus=avec.filter(geoMv).length;
  var tot=avec.reduce(function(t,r){return t+by[r].length;},0), reste=geoList().length;
  var h='<div class="drop" id="g-drop"><p><strong>Glisse les fichiers Map View ici</strong> (un par route), ou choisis-les.</p><div class="tb"><button class="p" type="button" id="g-pick">Choisir les fichiers</button></div><input type="file" id="g-file" accept=".xlsx,.xlsm" multiple hidden></div>';
  h+=geoMsg.map(function(m){return '<div class="banner '+m.k+'">'+esc(m.t)+'</div>';}).join('');
  h+='<div class="status">'+avec.length+' route'+(avec.length>1?'s':'')+' concernée'+(avec.length>1?'s':'')+' · '+tot+' dossier'+(tot>1?'s':'')+' · '+recus+' fichier'+(recus>1?'s':'')+' sur '+avec.length+' · '+reste+' à traiter</div>';
  /* à 0 dossier : affichée seulement tant que son Map View reste à envoyer */
  var vues=routes.filter(function(r){return by[r].length||(!geoMv(r)&&(nh[r]||hnDe(r)));});
  if(!vues.length) h+='<p class="mu">Aucun Géoloc KO sur cette journée.</p>';
  h+='<div class="glist">'+vues.map(function(r){
    var l=by[r].slice().sort(function(x,y){return String(x.customer).localeCompare(String(y.customer));}), mv=geoMv(r);
    var out='<div class="groute'+(geoVu[r]?' on':'')+(mv?' got':'')+'"><button type="button" class="ghead" data-gr="'+esc(r)+'" aria-expanded="'+!!geoVu[r]+'"><b>'+esc(r)+'</b><span class="gn">'+l.length+'</span></button>';
    if(geoVu[r]){
      out+='<div class="gbody">';
      if(l.length) out+='<div class="tw"><table class="simple"><thead><tr><th>Nom du client</th><th>Checkpoint</th><th>Bordereau / Bkg Ref</th><th>Écart</th><th>Statut</th></tr></thead><tbody>'+l.map(function(a){
        return '<tr data-gid="'+esc(a.id)+'" tabindex="0"><td>'+esc(custLabel(a))+'</td><td>'+esc(a.cpsText||a.checkpoint)+(estFaux(a)?' <span class="tag u">Faux NH</span>':'')+'</td><td class="bord">'+(a.hwbs&&a.hwbs.length?hwbLinks(a.hwbs):(a.ref?'Bkg '+esc(a.ref):(a.xkey==='liv'?'<span class="mu">renvoie le Map View</span>':'—')))+'</td><td>'+geoEcart(a)+'</td><td>'+(GEOST[dec(a).status]||'À traiter')+'</td></tr>';}).join('')+'</tbody></table></div>';
      if(mv){
        var gap=mv.g.filter(function(g){return g.m>GEO_SEUIL;});
        out+='<div class="mu gsub">Écarts de plus de '+GEO_SEUIL+' m dans le fichier, tous checkpoints ('+gap.length+')</div>';
        out+=gap.length?'<div class="tw"><table class="simple"><thead><tr><th>Heure</th><th>Checkpoint</th><th>Nom du client</th><th>Adresse</th><th>Écart</th></tr></thead><tbody>'+gap.map(function(g){
          return '<tr><td class="mono">'+esc(g.t)+'</td><td><span class="tag go">'+esc(g.c)+'</span></td><td>'+esc(g.n)+(g.q>1?' <span class="mu">×'+g.q+'</span>':'')+'</td><td>'+esc(g.ad)+'</td><td><b>'+geoTxt(g.m)+'</b></td></tr>';}).join('')+'</tbody></table></div>':'<div class="mu">Aucun.</div>';
      }
      out+='</div>';
    }
    return out+'</div>';
  }).join('')+'</div>';
  $('#g-sub').textContent=(day?day+' · ':'')+'géoloc prévue comparée à la réelle, seuil '+GEO_SEUIL+' m';
  $('#g-body').innerHTML=h;
}
function dayHTML(){
  var on=mode==='day';
  return '<div class="dbf-day"><span class="dbf-dlab">'+bi('cal')+'Journée</span><button type="button" class="s" id="daySel" aria-haspopup="dialog" data-day="'+(on?dayDate:'')+'" title="Choisir la journée dans le calendrier">'+(on?fdate(dayDate)+' (enregistrée)':'Nouvel import')+'<span class="dbf-chev" aria-hidden="true">▾</span></button></div>';
}
/* choix de la journée : un calendrier ; seules les journées enregistrées sont cliquables */
var calY=0, calM=0;
function calOpen(){
  var dates=savedDates(), d=(mode==='day'&&dayDate)||dates[dates.length-1], x=d?new Date(d+'T12:00:00'):new Date();
  calY=x.getFullYear(); calM=x.getMonth(); calDraw(); $('#overlayCal').classList.add('on');
}
function calDraw(){
  var dates=savedDates(), t=new Date(), deux=function(n){return String(n).padStart(2,'0');};
  var today=t.getFullYear()+'-'+deux(t.getMonth()+1)+'-'+deux(t.getDate()), mois=calY+'-'+deux(calM+1);
  var off=(new Date(calY,calM,1).getDay()+6)%7, n=new Date(calY,calM+1,0).getDate(), cells=[];
  for(var i=0;i<off;i++) cells.push('<i></i>');
  for(var k=1;k<=n;k++){
    var iso=mois+'-'+deux(k), has=dates.indexOf(iso)>=0;
    var cls=(has?'has ':'')+(mode==='day'&&iso===dayDate?'on ':'')+(iso===today?'td ':'')+((off+k-1)%7>4?'we':'');
    cells.push('<button type="button" class="'+cls.trim()+'"'+(has?' data-cal="'+iso+'" aria-label="'+esc(jour(iso))+', journée enregistrée"':' disabled')+'>'+k+'</button>');
  }
  var avant=ANCIEN>0||dates.some(function(d){return d.slice(0,7)<mois;}), apres=dates.some(function(d){return d.slice(0,7)>mois;})||mois<today.slice(0,7);
  var nb=dates.filter(function(d){return d.slice(0,7)===mois;}).length;
  $('#c-body').innerHTML='<div class="cal-head"><button type="button" class="s" data-cm="-1" aria-label="Mois précédent"'+(avant?'':' disabled')+'>‹</button><b>'+esc(new Date(calY,calM,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))+'</b><button type="button" class="s" data-cm="1" aria-label="Mois suivant"'+(apres?'':' disabled')+'>›</button></div>'+
    '<div class="dpg">'+['L','M','M','J','V','S','D'].map(function(j){return '<b>'+j+'</b>';}).join('')+cells.join('')+'</div>'+
    '<div class="cal-foot"><span class="mu"><i class="cal-dot"></i>'+(nb?nb+' journée'+(nb>1?'s':'')+' enregistrée'+(nb>1?'s':''):'Aucune journée enregistrée ce mois-ci')+'</span><button type="button" class="s" id="c-new">Nouvel import</button></div>';
}
function calPick(iso){
  $('#overlayCal').classList.remove('on');
  if(iso){ if(!(mode==='day'&&dayDate===iso)) openDay(iso); }
  else if(mode==='day'){ leaveDay(); render(); }
}
/* barre d'actions de l'onglet Anomalies : où on en est (à gauche), vue (au milieu), actions (à droite, les moins courantes dans « … ») */
function actHTML(){
  var nf=files.filter(function(f){return f.kind!=='UNK'&&f.kind!=='LB';}).length, nr=Object.keys(rules).length, info, main='', more='';
  if(mode==='day') info='<span class="dot ok"></span><span><b>Journée enregistrée</b><small>'+esc(cap1(jour(dayDate)))+' · tes décisions sont sauvegardées automatiquement</small></span>';
  else if(result) info='<span class="dot wn"></span><span><b>Nouvel import du '+esc(dateLabel())+'</b><small>'+nf+' fichier'+(nf>1?'s':'')+' · pas encore enregistré</small></span>';
  else info='<span class="dot"></span><span><b>Nouvel import</b><small>Glisse les fichiers du jour ci-dessous</small></span>';
  var seg=result?'<div class="seg2 dbf-view" role="group" aria-label="Affichage"><button type="button" class="'+(view!=='report'?'on':'')+'" data-view="work" aria-pressed="'+(view!=='report')+'">'+bi('list')+'Anomalies</button><button type="button" class="'+(view==='report'?'on':'')+'" data-view="report" aria-pressed="'+(view==='report')+'">'+bi('doc')+'Rapports</button></div>':'<span></span>';
  if(result&&mode==='import') main+='<button type="button" class="s" id="filesBtn" aria-pressed="'+showFiles+'">'+bi('files')+'Fichiers</button>';
  if(result&&view==='report') main+='<button type="button" class="s" id="xlsBtn">'+bi('xls')+'Excel</button>';
  if(result&&mode==='import') main+='<button type="button" class="p" id="saveBtn">'+bi('save')+'Enregistrer la journée</button>';
  more+='<button type="button" id="rulesBtn" role="menuitem">'+bi('ok')+'Clients toujours excusés'+(nr?' <span class="mu">('+nr+')</span>':'')+'</button>';
  more+='<button type="button" id="prxBtn" role="menuitem">'+bi('ok')+'PR jamais signalés'+(Object.keys(PRX).length?' <span class="mu">('+Object.keys(PRX).length+')</span>':'')+'</button>';
  if(result){ var ns=Object.keys(SST).length; more+='<button type="button" id="sstBtn" role="menuitem">'+bi('undo')+'Modifier le SST d\'une route'+(ns?' <span class="mu">('+ns+')</span>':'')+'</button>'; }
  if(mode==='day') more+='<button type="button" class="dg" id="delDay" role="menuitem">'+bi('trash')+'Supprimer la journée</button>';
  else if(files.length||result) more+='<button type="button" class="dg" id="resetBtn" role="menuitem">'+bi('undo')+'Remettre à zéro</button>';
  return '<div class="dbf-act"><div class="dbf-left">'+dayHTML()+'<div class="dbf-info">'+info+'</div></div>'+seg+'<div class="dbf-btns">'+main+'<div class="dbf-more'+(menuOn?' on':'')+'"><button type="button" class="s dbf-mb" id="moreBtn" title="Autres actions" aria-label="Autres actions" aria-haspopup="true" aria-expanded="'+menuOn+'">'+bi('more')+'</button><div class="dbf-menu" role="menu">'+more+'</div></div></div></div>';
}
var cap1=function(t){t=String(t||''); return t.charAt(0).toUpperCase()+t.slice(1);};
function render(){
  if(!root) return;
  if(headEl) headEl.innerHTML=headHTML();
  ppInDraw();
  if(IDX===null){ $('#dbfTools').innerHTML=''; $('#dbfLiv').innerHTML=''; $('#dbfBar').innerHTML=''; $('#dbfMain').innerHTML=idxBusy?(window.SK?SK.cards(4):''):'<div class="banner bad">Données non chargées. <button type="button" class="s" id="retry">Réessayer</button></div>'; return; }
  $('#dbfTools').innerHTML=tab==='anom'?actHTML():'';
  $('#dbfLiv').innerHTML=tab==='anom'&&result&&view==='work'&&!loading?livHTML():'';
  $('#dbfBar').innerHTML=tab==='anom'&&result&&view==='work'&&!loading?barHTML():'';
  $('#dbfMain').innerHTML=tab==='set'?setView():(view==='report'&&result?reportView():workView());
  var og=layer&&$('#overlayGeo'); if(og&&og.classList.contains('on')){ if(result) geoRender(); else og.classList.remove('on'); }
}

var HSEUILS={pauseMin:29};
var HLAB=[['pauseMin','Pause trop courte : moins de (min)']];
function horS(){ var o={}; Object.keys(HSEUILS).forEach(function(k){ o[k]=SET&&SET[k]>0?+SET[k]:HSEUILS[k]; }); if(o.pauseMin===30) o.pauseMin=29; return o; }
function setView(){
  var h=ppSetHTML()+'<section class="zone panel"><div class="zh"><h2>Pauses</h2><div class="tb"><button type="button" class="s" id="sdef">Valeur de départ</button><button type="button" class="p" id="ssave">Enregistrer le seuil</button></div></div><div class="seuils">'+HLAB.map(function(s){return '<label><span>'+esc(s[1])+'</span><input type="number" min="1" step="1" data-seuil="'+s[0]+'" value="'+esc(horS()[s[0]])+'"></label>';}).join('')+'</div><div class="mu" style="margin-top:8px">S\'applique à la prochaine analyse des fichiers.</div></section>'+
    '<section class="zone panel"><div class="zh"><h2>Hors TW</h2></div><div class="seg" role="group" aria-label="Écart toléré par défaut"><span class="mu">Écart toléré par défaut</span>'+[[0,'Strict'],[5,'5 mn'],[15,'15 mn']].map(function(o){return '<button type="button" class="'+(twDef()===o[0]?'p':'s')+'" data-twd="'+o[0]+'" aria-pressed="'+(twDef()===o[0])+'">'+o[1]+'</button>';}).join('')+'</div><div class="mu" style="margin-top:8px">Utilisé à l\'ouverture du Debrief, pour les anomalies, les rapports et Perf dialog. Dans les anomalies, tu peux le changer pour la visite en cours : les rapports suivent.</div></section>';
  return h;
}

/* ---------- événements ---------- */
function onClick(e){
  var t=e.target; if(ppClic(e)) return; if(t.closest('#ppcsave')){ ppSetSave(); return; }
  if(t.closest('a.hl')||t.closest('a[target="_blank"]')) return;
  if(t.closest('#moreBtn')){menuOn=!menuOn; var mm=t.closest('.dbf-more'); mm.classList.toggle('on',menuOn); t.closest('#moreBtn').setAttribute('aria-expanded',menuOn); return;}
  if(menuOn){ menuOn=false; var mo0=root.querySelector('.dbf-more'); if(mo0) mo0.classList.remove('on'); }
  if(t.closest('#rselBtn')){selTog(!selOpen);return;}
  var ral=t.closest('[data-rall]'); if(ral){ var rv=ral.getAttribute('data-rall'); SECTIONS.forEach(function(s){repSel[s.type]=rv==='1';}); repSel.NOTES=rv==='1'; selSave(); selDraw('[data-rall="'+(rv==='1'?0:1)+'"]'); return; }
  if(t.closest('#daySel')){calOpen();return;}
  if(t.closest('#retry')){loadIndex();return;}
  if(t.closest('#pick')){$('#file').click();return;}
  if(t.closest('#reset')){mvMem={};SST={};files=[];errs=[];showFiles=true;run();return;}
  if(t.closest('#closeFiles')){showFiles=false;render();return;}
  if(t.closest('#filesBtn')){showFiles=!showFiles;view='work';render();return;}
  if(t.closest('#saveBtn')){openSave();return;}
  if(t.closest('#rulesBtn')){openRules();return;}
  if(t.closest('#sstBtn')){openSst();return;}
  if(t.closest('#prxBtn')||t.closest('[data-prxlist]')){openPrx();return;}
  if(t.closest('#resetBtn')){resetImport();return;}
  if(t.closest('#delDay')){delDay();return;}
  var vw=t.closest('[data-view]'); if(vw){view=vw.getAttribute('data-view'); menuOn=false; render(); return;}
  if(t.closest('#xlsBtn')){downloadXlsx();return;}
  if(t.closest('#sdef')){var gt=SET.twTol; SET=gt===undefined?{}:{twTol:gt};render();return;}
  if(t.closest('#ssave')){
    var o={}; root.querySelectorAll('[data-seuil]').forEach(function(i){var v=parseFloat(i.value); if(v>0) o[i.getAttribute('data-seuil')]=v;});
    if(SET&&SET.twTol!==undefined) o.twTol=SET.twTol;
    SET=o; if(mode!=='day'&&files.length) run(); render(); FX.on('mod','#main .dbf .seuils');
    enqueue(function(){ return api('dbf_cfg_save',{cle:'seuils',valeur:o}).then(function(){toast('Seuil enregistré');}); }, null, 'dbf'); return;
  }
  var rcp=t.closest('[data-rcp]'); if(rcp){ copyPiece(rcp,rcp.getAttribute('data-rkey'),+rcp.getAttribute('data-rcp')); return; }
  var ra=t.closest('[data-ract]'); if(ra){var k=ra.getAttribute('data-rkey'), ac=ra.getAttribute('data-ract'); if(ac==='show'){repTab=k;render();} else if(ac==='copy') copyReport(ra,k); else pdfReport(ra,k); return;}
  var tw=t.closest('[data-tw]'); if(tw){twTol=+tw.getAttribute('data-tw');twUser=true;render();return;}
  var twd=t.closest('[data-twd]'); if(twd){ SET=Object.assign({},SET,{twTol:+twd.getAttribute('data-twd')}); twUser=false; twSync(); render(); enqueue(function(){ return api('dbf_cfg_save',{cle:'seuils',valeur:SET}).then(function(){toast('Tolérance par défaut : '+twLabel());}); }, null, 'dbf'); return; }
  var rm=t.closest('[data-rm]'); if(rm){var id=+rm.getAttribute('data-rm'); FX.out('del',rm.closest('li')); files=files.filter(function(x){return x.id!==id;}); run(); return;}
  var tg=t.closest('[data-toggle]'); if(tg){var k2=tg.getAttribute('data-toggle'); showExc[k2]=!showExc[k2]; render(); return;}
  var nb=t.closest('[data-note]'); if(nb){e.stopPropagation(); openNotes(nb.getAttribute('data-note')); return;}
  var go=t.closest('[data-go]'); if(go){var el=$('#sec-'+go.getAttribute('data-go')); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); return;}
  var qa=t.closest('[data-qa]'); if(qa){ e.stopPropagation(); var qa0=findA(qa.closest('[data-id]').getAttribute('data-id')); if(qa0) quick(qa0,qa.getAttribute('data-qa')); return; }
  var row=t.closest('[data-id]'); if(row) openModal(row.getAttribute('data-id'));
}
function addFiles(list){
  var arr=Array.prototype.slice.call(list), bad=[], got=[];
  patiente(true);
  /* v4.439 (n 50) : empreinte du contenu, pour reconnaître un fichier déjà chargé même renommé */
  Promise.all(arr.map(function(f){return readFile(f).then(function(x){x.sig=JSON.stringify(Object.assign({},x,{id:0,name:'',meta:0}));got.push(x);}).catch(function(err){bad.push(f.name+' : '+err.message);});}))
   .then(function(){
     patiente(false);
     var lbs=got.filter(function(x){return x.kind==='LB';}), mvs=got.filter(function(x){return x.kind==='MV';}), oth=got.filter(function(x){return x.kind!=='LB'&&x.kind!=='MV';});
     if(lbs.length) saveLivreurs(lbs[lbs.length-1]);
     if(!oth.length&&!bad.length){ render(); if(mvs.length) geoReceive(mvs); return; }
     if(mode==='day') leaveDay();
     var vus={}, dbl=[]; files.forEach(function(x){ if(x.sig) vus[x.sig]=1; });
     oth=oth.filter(function(x){ if(vus[x.sig]){dbl.push(x.name); return false;} vus[x.sig]=1; return true; });
     if(dbl.length) toast(dbl.length>1?dbl.length+' fichiers déjà chargés : ignorés':'« '+dbl[0]+' » est déjà chargé : ignoré');
     tab='anom'; oth.forEach(function(x){files.push(x);}); errs=bad; showFiles=true; run(); if(result&&oth.length) FX.on('add',CUBES); if(mvs.length) geoReceive(mvs);
   });
}
/* Livreurs par route (fichier LB) : partagé avec la recherche de Watson */
function setLiv(v){ LIV=v&&v.routes?v:null; try{ if(typeof LIVR!=='undefined'&&LIV){ LIVR.v=LIV; LIVR.t=Date.now(); } }catch(e){} }
function livOf(route){ if(!LIV) return ''; var k=String(route||'').split(/[ \/,]/)[0].trim().toUpperCase().replace(/-[A-Z0-9]$/,''); return LIV.routes[k]||''; }
function saveLivreurs(x){
  var v=x.lb, n=Object.keys(v.routes).length;
  v.fichier=x.name; v.maj=new Date().toISOString(); try{ v.par=(window.ME&&(ME.prenom||ME.email))||''; }catch(e){ v.par=''; }
  setLiv(v); render(); FX.on('add','#main .dbf .ftiles');
  enqueue(function(){ return api('dbf_cfg_save',{cle:'livreurs',valeur:v}).then(function(){ toast('Livreurs à jour : '+n+' routes (feuille '+v.feuille+')'); }); }, null, 'dbf');
}
function closeAll(){ if(layer) ['#overlay','#overlayNote','#overlayRules','#overlayPrx','#overlaySst','#overlaySave','#overlayGeo','#overlayCal'].forEach(function(s){$(s).classList.remove('on');}); cur=null; }
var PRXCSS='.dbfm .sst-p{border:1px solid var(--blue);border-radius:10px;padding:10px 12px;margin:10px 0}.dbfm .sst-p label{display:flex;gap:10px;align-items:center;margin:8px 0;font-weight:400;cursor:pointer}.dbfm .sst-p input{width:auto;flex:none;margin:0}.dbfm .sst-p .p{margin-top:4px}.dbfm #sst-q{width:100%;box-sizing:border-box;margin:10px 0}.dbfm .sst-l{max-height:min(52vh,560px);overflow:auto;border:1px solid var(--line);border-radius:10px}.dbfm .sst-r{display:flex;gap:10px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--line)}.dbfm .sst-r[hidden]{display:none}.dbfm .sst-r:last-child{border-bottom:0}.dbfm .sst-r.ch{box-shadow:inset 4px 0 0 var(--blue);background:var(--hov)}.dbfm .sst-n{flex:0 0 150px;min-width:0}.dbfm .sst-n small{display:block;color:var(--mut)}.dbfm .sst-r select{flex:1;min-width:0;width:auto;margin:0}'+
  '.dbfm .prxf label{display:block;margin:12px 0 5px;font-weight:700}.dbfm .prxf input[type=text],.dbfm .prxf textarea{width:100%;box-sizing:border-box}.dbfm .prxf input[readonly]{opacity:.7}'+
  '.dbfm .prxf .cma{margin-top:16px}.dbfm .prxph{margin:8px 0}.dbfm .prxph button{padding:0;border:0;background:none;color:inherit;cursor:pointer;text-decoration:underline}'+
  '.dbfm .prxph img{display:block;width:84px;height:84px;object-fit:cover;border-radius:10px}.dbfm .prxph.big{flex-basis:100%}.dbfm .prxph.big img{width:100%;height:auto;max-height:60vh;object-fit:contain}'+
  '.dbfm .prxrow{justify-content:flex-start;align-items:flex-start;flex-wrap:wrap}.dbfm .prxrow .prxph{margin:0}.dbfm .prxt{flex:1;min-width:160px;overflow-wrap:anywhere}.dbfm .prxb{display:flex;gap:8px;margin-left:auto}';
function fen(id,titre,corps,cls,sub){ return '<div class="modal dbfm" id="'+id+'"><div class="sheet '+(cls||'')+'" role="dialog" aria-modal="true"><div class="sh"><div class="tt"><h3'+titre+'</h3>'+(sub||'')+'</div><button class="ico sm" type="button" data-x title="Fermer" aria-label="Fermer">'+IC.close+'</button></div>'+corps+'</div></div>'; }
function build(){
  css();
  host=document.createElement('div'); host.className='dbfhost dbf';
  host.innerHTML='<div id="dbfTools" class="dbf-tools"></div><div id="dbfKpi"></div><div id="dbfLiv"></div><div class="stk"><div id="dbfBar"></div></div><div id="dbfMain"></div>'; root=host;
  lhost=document.createElement('div'); lhost.id='dbfLayer';
  lhost.innerHTML=
    fen('overlayGeo','>Géoloc KO','<div id="g-body" style="margin-top:10px"></div>','wide geo','<div class="sub" id="g-sub"></div>')+
    fen('overlay',' id="m-title">Anomalie','<div class="mgrid"><div><dl id="m-dl" class="det"></dl><div id="m-extra"></div><label for="m-comment">Commentaire</label><textarea id="m-comment" placeholder="Ex : client prévenu par SMS, adresse correcte…"></textarea></div><aside id="m-notes" hidden></aside></div><div class="cma" id="m-actions"></div>','wide','<div class="sub" id="m-sub"></div>')+
    fen('overlayNote',' id="n-title">Route Notes','<div id="n-body" style="margin-top:8px"></div>','','<div class="sub" id="n-sub"></div>')+
    fen('overlayRules','>Clients toujours excusés','<div id="r-body" style="margin-top:8px"></div>')+
    fen('overlaySave','>Enregistrer la journée','<div id="s-body"></div>')+
    fen('overlayPrx','>PR jamais signalés','<div id="p-body" style="margin-top:8px"></div>')+
    fen('overlaySst','>Modifier le SST d\'une route','<div id="sst-body"></div>','','<div class="sub" id="sst-sub"></div>')+
    fen('overlayCal','>Choisir la journée','<div id="c-body" style="margin-top:10px"></div>','cal');
  /* avant les fenêtres de Watson : la confirmation et le calendrier passent par-dessus les nôtres */
  var ref=document.getElementById('mDet'); ref.parentNode.insertBefore(lhost,ref); layer=lhost;
  var r=host, l=lhost;
  r.addEventListener('click',onClick); r.addEventListener('change',ppInChange); r.addEventListener('keydown',function(e){ if(e.key==='Enter'&&e.target.getAttribute&&e.target.getAttribute('data-ppk')){ e.preventDefault(); e.target.blur(); } });
  r.addEventListener('change',function(e){
    var t=e.target;
    if(t.hasAttribute&&t.hasAttribute('data-rsel')){ var rk=t.getAttribute('data-rsel'); repSel[rk]=t.checked; selSave(); selDraw('[data-rsel="'+rk+'"]'); return; }
    if(t.id==='file'){ if(t.files.length) addFiles(t.files); t.value=''; return; }
    var fid=t.getAttribute('data-fid');
    if(fid){ var f=files.filter(function(x){return x.id===+fid;})[0]; if(f){f.kind=t.value; run();} }
  });
  r.addEventListener('keydown',function(e){var row=e.target.closest&&e.target.closest('[data-id]'); if(row&&!(e.target.closest('button'))&&(e.key==='Enter'||e.key===' ')){e.preventDefault(); openModal(row.getAttribute('data-id'));}});
  var over=function(e,on){var d=e.target.closest&&e.target.closest('#drop'); if(d) d.classList.toggle('over',on);};
  r.addEventListener('dragenter',function(e){over(e,true);}); r.addEventListener('dragleave',function(e){over(e,false);});
  r.addEventListener('dragover',function(e){e.preventDefault(); over(e,true);});
  r.addEventListener('drop',function(e){e.preventDefault(); over(e,false); if(tab==='anom'&&e.dataTransfer&&e.dataTransfer.files.length) addFiles(e.dataTransfer.files);});
  l.addEventListener('input',function(e){ if(e.target.id==='s-date') saveWarn(); if(e.target.id==='prx-code') prxHint(); });
  l.addEventListener('change',function(e){ if(e.target.id!=='prx-file'||!PRXF) return; var f=e.target.files[0]; if(!f) return; var F=PRXF; compressImg(f).then(function(x){ if(PRXF!==F) return; F.file=x; F.sans=false; prxPreview(); }).catch(function(err){ toast(err.message); }); });
  l.addEventListener('change',function(e){ if(e.target.id==='s-date') saveWarn(); var sr=e.target.getAttribute&&e.target.getAttribute('data-sst'); if(sr) sstPick(sr,e.target.value); });
  l.addEventListener('input',function(e){ if(e.target.id==='sst-q') sstFilt(); });
  l.addEventListener('mousedown',function(e){ if(!e.target.classList.contains('modal')) return; if(e.target.id==='overlay') closeModal(true); else e.target.classList.remove('on'); });
  var gdz=function(e,on){var d=e.target.closest&&e.target.closest('#g-drop'); if(d) d.classList.toggle('over',on);};
  l.addEventListener('dragenter',function(e){gdz(e,true);}); l.addEventListener('dragleave',function(e){gdz(e,false);});
  l.addEventListener('dragover',function(e){ if(e.target.closest&&e.target.closest('#overlayGeo')){ e.preventDefault(); gdz(e,true); } });
  l.addEventListener('drop',function(e){ if(e.target.closest&&e.target.closest('#overlayGeo')){ e.preventDefault(); gdz(e,false); if(e.dataTransfer&&e.dataTransfer.files.length) geoRead(e.dataTransfer.files); } });
  l.addEventListener('change',function(e){ if(e.target.id==='g-file'){ if(e.target.files.length) geoRead(e.target.files); e.target.value=''; } });
  l.addEventListener('keydown',function(e){ var tr=e.target.closest&&e.target.closest('[data-gid]'); if(tr&&(e.key==='Enter'||e.key===' ')){ e.preventDefault(); openModal(tr.getAttribute('data-gid')); } });
  l.addEventListener('click',function(e){
    if(e.target.closest('a')) return;
    var tr=e.target.closest('[data-gid]'); if(tr){ openModal(tr.getAttribute('data-gid')); return; }
    var t=e.target.closest('button'); if(!t) return;
    if(t.id==='g-pick'){ $('#g-file').click(); return; }
    var jj=t.getAttribute('data-cal'); if(jj){ calPick(jj); return; }
    if(t.id==='c-new'){ calPick(''); return; }
    var cm=t.getAttribute('data-cm'); if(cm){ var av=+cm<0&&ANCIEN>0&&!savedDates().some(function(z){return z.slice(0,7)<calY+'-'+String(calM+1).padStart(2,'0');}); calM+=+cm; if(calM<0){calM=11; calY--;} if(calM>11){calM=0; calY++;} calDraw(); if(av){ TOUT=true; toast('Chargement des journées plus anciennes…'); api('dbf_index',idxReq()).then(function(x){ useIdx(x); calDraw(); },function(e){ TOUT=false; toast(e.message||'Chargement impossible'); }); } return; }
    var gr=t.getAttribute('data-gr'); if(gr){ geoVu[gr]=!geoVu[gr]; geoRender(); return; }
    if(prxClick(t)) return;
    if(t.id==='sst-ok'){ sstLast(); return; }
    var s0=t.getAttribute('data-sst0'); if(s0){ sstPick(s0,''); return; }
    var m=t.closest('.modal'), id=t.id;
    if(t.hasAttribute('data-x')||id==='s-no'){ if(m.id==='overlay') closeModal(true); else m.classList.remove('on'); return; }
    if(id==='s-go'){doSave();return;}
    var u=t.getAttribute('data-unrule'); if(u){ FX.out('del',t.closest('.rrow')); delete rules[u]; saveRules(null,[u]); openRules(); render(); return; }
    if(!cur) return;
    var a=cur; lastA=a;
    if(id==='m-exc') decide(a,'excused');
    else if(id==='m-chk') decide(a,'check');
    else if(id==='m-conf') decide(a,'confirmed');
    else if(id==='m-reset') decide(a,(hasRule(a)||a.autoExc||prxOf(a))?'todo':null);
    else if(id==='m-prx'){ var pc='SXB-'+prxCle(a), pn=a.odd&&a.odd.name; closeModal(true); openPrx(pc,pn); }
    else if(id==='m-always') decide(a,null,'rule');
    else if(id==='m-unrule') decide(a,null,'unrule');
  });
  document.addEventListener('keydown',function(e){ if(e.key!=='Escape'||e.cancelBubble||!layer.querySelector('.modal.on')||document.querySelector('#mAsk.on,#mDp.on')) return; e.stopPropagation(); if($('#overlay').classList.contains('on')){ closeModal(true); if($('#overlayGeo').classList.contains('on')) return; } closeAll(); },true);
}
function useIdx(x){ IDX=x.rows||[]; ANCIEN=x.ancien||0; SET=(x.cfg&&x.cfg.seuils)||{}; twSync(); rules=(x.cfg&&x.cfg.regles)||{}; PRX=(x.cfg&&x.cfg.prexc)||{}; if(x.cfg&&x.cfg.livreurs) setLiv(x.cfg.livreurs); }
function loadIndex(){
  if(idxBusy) return; idxBusy=true; render();   /* v4.326 : écran squelette à la place du voile d'attente */
  api('dbf_index',idxReq()).then(function(x){ useIdx(x); idxBusy=false; render(); },function(e){ idxBusy=false; render(); toast(e.message||'Chargement impossible'); });
}
function mount(box){
  if(!host) build();
  if(box.firstChild!==host){ box.innerHTML=''; box.appendChild(host); }
  closeAll(); ppFerme(); svBox=plBox=null; tab=ppSetGo?'set':'anom'; ppSetGo=false; menuOn=false; headBox(box); ppPeek(); ppLoad();
  /* v4.299 : à la première ouverture, on affiche tout de suite la copie locale du poste, puis la version du serveur si elle a changé */
  if(IDX===null){ var pk=null; try{ pk=window.lcPeek&&window.lcPeek('dbf_index',{}); }catch(e){} if(pk&&pk.rows) useIdx(pk); }
  if(IDX===null) loadIndex(); else { render(); api('dbf_index',idxReq()).then(function(x){ if(x&&x._same) return; useIdx(x); if(!layer||!layer.querySelector('.modal.on')) render(); }).catch(function(){}); }
}
function leave(){ ppFerme(); ppPgFerme(); if(layer){ if(mode==='day') flushDay(); closeAll(); } }
return {mount:mount, suivi:suivi, pul:pul, leave:leave, _:{addFiles:function(l){addFiles(l);}, entries:function(list){list.forEach(function(x){x.id=++uid;files.push(x);}); tab='anom'; run();}, collect:collect, stats:stats, merge:merge}};

})();
