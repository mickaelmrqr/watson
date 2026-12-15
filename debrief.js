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
  function toObjects(aoa) {
    let h = aoa.findIndex(r => r && r.some(c => String(c || '').trim() === 'Route ID'));
    if (h < 0) return { header: [], rows: [] };
    const header = aoa[h].map(c => String(c == null ? '' : c).trim());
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

    // 9. Pauses (onglet Route Status) : moins de H.pauseMin min de pause pour au moins 6 h de présence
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
        if (amp >= H.ampMin && pause < H.pauseMin) hor('PMIN', pause ? 'Pause de ' + pause + ' min' : 'Aucune pause déclarée', 'Moins de ' + H.pauseMin + ' min de pause pour ' + dur(amp) + ' de présence (' + hhmm(t0) + ' – ' + hhmm(t1) + ')' + (open !== null ? ' ; pause commencée à ' + hhmm(open) + ' et jamais fermée' : ''));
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
    // Géoloc à vérifier : tous les NR et FP (regroupés ensuite par la passe commune)
    for (const r of NR.concat(FP)) add('GEO', { route: r.route, customer: r.customer, address: r.address, bordereau: '', hwbs: [], ref: r.ref, members: [{ customer: r.customer, address: r.address, hwb: '', ref: r.ref || '', cp: r.cp }], checkpoint: r.cp, cpc: { [r.cp]: 1 }, count: 1, comment: 'Géoloc à vérifier' });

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



/* ===== Analyse des journées enregistrées (fonctions pures) ===== */
const AN = (() => {
  const SEUILS = { hautMin: 3, hautRatio: 2, recid: 3, degr: 2, amel: 2, base: 5, rechute: 10 };
  const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
  const num = v => v === '' || v === null || v === undefined || isNaN(+v) ? null : +v;
  const parse = s => { try { return typeof s === 'string' ? JSON.parse(s || '{}') : (s || {}); } catch (e) { return {}; } };
  const iso = d => d.toISOString().slice(0, 10);
  // lundi → dimanche de la semaine qui précède la date
  function prevWeek(date) {
    const d = new Date(date + 'T12:00:00Z'), wd = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - wd - 7); const a = iso(d); d.setUTCDate(d.getUTCDate() + 6); return [a, iso(d)];
  }
  // motifs suivis : la mention détaillée quand elle existe, sinon la famille NR / FP / DB
  function motifs(st) {
    const out = Object.assign({}, st.md || {}), det = {};
    Object.keys(st.md || {}).forEach(k => { const f = k.split(' · ')[0]; det[f] = (det[f] || 0) + st.md[k]; });
    Object.keys(st.m || {}).forEach(f => { const rest = st.m[f] - (det[f] || 0); if (rest > 0) out[f] = rest; });
    return out;
  }
  function build(rows, seuils) {
    const S = Object.assign({}, SEUILS, seuils || {});
    const dates = [...new Set(rows.map(r => r.date))].sort();
    const routes = {};
    rows.forEach(r => {
      const st = parse(r.stats), pu = num(st.pu), vol = num(r.vol);
      const o = routes[r.route] || (routes[r.route] = { route: r.route, partner: '', days: {} });
      if (r.partenaire) o.partner = r.partenaire;
      o.days[r.date] = { date: r.date, pu, vol, nh: num(r.nh), ca: num(r.ca), rate: pu !== null && vol ? pu / vol * 100 : null, st, motifs: motifs(st) };
    });
    // moyenne de toutes les routes observées, par date
    const avg = {};
    dates.forEach(d => {
      const l = Object.values(routes).map(r => r.days[d]).filter(x => x && x.pu !== null);
      avg[d] = { pu: mean(l.map(x => x.pu)), rate: mean(l.filter(x => x.rate !== null).map(x => x.rate)), total: l.length ? l.reduce((a, x) => a + x.pu, 0) : null, routes: l.length };
    });
    Object.values(routes).forEach(r => {
      const obs = dates.map(d => r.days[d]).filter(x => x && x.pu !== null);
      r.obs = obs; r.events = [];
      let surv = false, lastExit = -99, wasAmel = false;
      obs.forEach((x, i) => {
        const prev = obs.slice(Math.max(0, i - S.base), i).map(y => y.pu);
        const base = prev.length >= 2 ? mean(prev) : null;
        const a = avg[x.date];
        const ratio = x.rate !== null && a.rate ? x.rate / a.rate : (a.pu ? x.pu / a.pu : 0);
        const haut = x.pu >= S.hautMin && a.routes > 1 && ratio >= S.hautRatio;
        const degr = base !== null && x.pu - base >= S.degr;
        const streaks = {};
        Object.keys(x.motifs).forEach(m => { let n = 0; for (let j = i; j >= 0 && obs[j].motifs[m]; j--) n++; streaks[m] = n; });
        const recid = Object.keys(streaks).filter(m => streaks[m] >= S.recid).sort((p, q) => streaks[q] - streaks[p]);
        let amel = false, avant = null, apres = null;
        if (i >= 3) {
          const before = obs.slice(Math.max(0, i - 4), i - 1).map(y => y.pu), recent = obs.slice(i - 1, i + 1).map(y => y.pu);
          if (before.length >= 2) { avant = mean(before); apres = mean(recent); amel = avant - apres >= S.amel; }
        }
        const reasons = [];
        if (degr) reasons.push({ t: 'degr', l: 'Forte dégradation', d: x.pu + ' PU loupés contre ' + fmt(base) + ' en moyenne' });
        if (recid.length) reasons.push({ t: 'recid', l: 'Récidive du même motif', d: recid[0] + ' : ' + streaks[recid[0]] + ' jours saisis de suite', motif: recid[0] });
        if (haut) reasons.push({ t: 'haut', l: x.rate !== null ? 'Taux anormalement élevé' : 'Nombre anormalement élevé', d: x.rate !== null && a.rate ? fmt(x.rate) + ' % contre ' + fmt(a.rate) + ' % en moyenne' : x.pu + ' PU loupés, moyenne des routes ' + fmt(a.pu) });
        const now = reasons.length > 0;
        const win = obs.slice(Math.max(0, i - 9), i + 1);
        const score = Math.round(Math.max(0, Math.min(100,
          35 * Math.min(1, mean(obs.slice(Math.max(0, i - 4), i + 1).map(y => y.pu)) / (2 * Math.max(1, S.hautMin))) +
          20 * (win.filter(y => y.pu > 0).length / Math.max(win.length, 5)) +
          25 * Math.min(1, Math.max(0, ...Object.values(streaks).map(n => n > 1 ? n : 0)) / Math.max(1, S.recid)) +
          20 * Math.min(1, base === null ? 0 : Math.max(0, x.pu - base) / (2 * Math.max(1, S.degr))) -
          (amel ? 15 : 0))));
        let event = null;
        if (now && !surv) event = i - lastExit <= S.rechute ? { t: 'rechute', l: 'Récidive : retour en surveillance' } : { t: 'entree', l: 'Entrée en surveillance' };
        else if (!now && surv) { event = { t: 'sortie', l: 'Sortie de surveillance' }; lastExit = i; }
        if (event) r.events.push(Object.assign({ date: x.date, route: r.route, why: reasons.map(z => z.l).join(', ') || 'plus d\'alerte ce jour-là' }, event));
        if (amel && !wasAmel) r.events.push({ date: x.date, route: r.route, t: 'amel', l: 'Amélioration', why: 'de ' + fmt(avant) + ' à ' + fmt(apres) + ' PU loupés en moyenne' });
        surv = now; wasAmel = amel;
        Object.assign(x, { base, haut, degr, recid, streaks, amel, avant, apres, reasons, surv, score, event });
      });
    });
    return { S, dates, routes, avg };
  }
  function fmt(v) { return v === null || v === undefined ? '—' : String(Math.round(v * 10) / 10).replace('.', ','); }
  // J-1 : dernière journée saisie avant la date ; S-1 : moyenne des jours saisis de la semaine précédente
  function compare(series, dates, date) {
    const has = d => series(d) !== null && series(d) !== undefined;
    const before = dates.filter(d => d < date && has(d));
    const j1 = before.length ? series(before[before.length - 1]) : null;
    const w = prevWeek(date), sw = dates.filter(d => d >= w[0] && d <= w[1] && has(d)).map(series);
    return { cur: has(date) ? series(date) : null, j1, j1Date: before.length ? before[before.length - 1] : null, s1: mean(sw), s1N: sw.length };
  }
  return { SEUILS, build, compare, prevWeek, motifs, fmt, mean };
})();


const DBF = (() => {
'use strict';
const CSS = "/* Debrief > Analyse : même habillage que le reste de Watson (variables, .s .p .card .grid .tag .modal .sheet .seg2 viennent de l'application) */\n.dbfhost{display:block;--dbo:255,138,31}\n.dbf-off{background:#fff;color:#1a1a1a;text-align:left}\n.dbf-off table{background:#fff!important;border-radius:0!important;overflow:visible!important;width:auto}\n.dbf-off tr:hover td{background:transparent!important}\n.dbf .mu{color:var(--mut);font-size:var(--fs);font-weight:400}\n.dbf .dbf-tools{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-bottom:12px}\n.dbf .dbf-tools .seg2,.dbf .dbf-r{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n.dbf select,.dbf .seuils input{width:auto}\n.dbf .dbf-r label{margin:0}\n.dbf .dbf-r select{padding:9px 12px}\n.dbf .stk{position:sticky;top:0;z-index:6}\n.dbf .cubes{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;padding:2px 0 12px;background:var(--panel)}\n.dbf .cube{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;overflow:hidden;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:9px 14px 9px 18px;color:var(--ink);font:inherit;cursor:pointer;transition:transform .22s var(--ease),border-color .22s,background .22s,box-shadow .22s}\n.dbf .cube:before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--rail)}\n.dbf .cube:hover{transform:translateY(-3px);border-color:var(--bd2);background:var(--hov);box-shadow:0 10px 26px rgba(0,0,0,.28)}\n.dbf .cube .l{font-size:var(--fs);color:var(--mut);line-height:1.25}\n.dbf .cube .n{font:700 var(--fs-t) var(--disp);color:var(--hi)}\n.dbf .cube.ok{--rail:var(--green)}.dbf .cube.wn{--rail:rgb(var(--dbo))}.dbf .cube.ko{--rail:var(--red)}.dbf .cube.dbnt{--rail:var(--blue)}\n.dbf .zone{margin:0 0 20px;scroll-margin-top:90px}\n.dbf .zh{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}\n.dbf .zh h2{display:flex;align-items:center;gap:9px;margin:0;font:700 var(--fs-t)/1.2 var(--disp);color:var(--hi)}\n.dbf .tb{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n.dbf .dbic{display:inline-grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;background:rgba(var(--dbo),.16);color:rgb(var(--dbo))}\n.dbf svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}\n.dbf .dbic svg{width:19px;height:19px}\n.dbf .panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;min-width:0}\n.dbf .empty{padding:18px 0}\n.dbf .banner{border:1px solid var(--line);border-left:6px solid var(--blue);border-radius:10px;background:var(--panel);padding:10px 14px;margin:0 0 10px;font-size:var(--fs)}\n.dbf .banner.bad{border-left-color:var(--red)}.dbf .banner.ok{border-left-color:var(--green)}.dbf .banner.wn,.dbf .partial{border-left-color:rgb(var(--dbo))}\n.dbf .partial{border:1px solid var(--line);border-left:6px solid rgb(var(--dbo));border-radius:10px;padding:8px 14px;margin:0 0 10px;font-size:var(--fs);color:var(--mut)}\n.dbf .drop{border:1.5px dashed var(--bd3);border-radius:14px;background:var(--panel);padding:18px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;transition:border-color .18s,background .18s}\n.dbf .drop p{margin:0}.dbf .drop.over{border-color:var(--blue);background:var(--hov)}\n.dbf .ftiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin-top:12px}\n.dbf .ftiles .card{flex-direction:row;align-items:center;justify-content:space-between;gap:10px;cursor:default;--rail:var(--line)}\n.dbf .ftiles .card.on{--rail:var(--green)}\n.dbf .ftiles .dbok{width:24px;height:24px;color:var(--green);stroke-width:3}\n.dbf .filelist{list-style:none;padding:0;margin:12px 0 0}\n.dbf .filelist li{display:flex;flex-wrap:wrap;gap:10px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px}\n.dbf .filelist .fn{flex:1;min-width:180px}\n.dbf .card{--rail:rgb(var(--dbo));gap:3px}\n.dbf .card.s-conf{--rail:var(--red)}.dbf .card.s-chk{--rail:#e8b30c}.dbf .card.green{--rail:var(--green)}.dbf .card.red{--rail:var(--red)}.dbf .card.blue{--rail:var(--blue)}\n.dbf .card.excused{--rail:var(--line);opacity:.62}.dbf .card.excused:hover{opacity:.9}\n.dbf .card.still{cursor:default}.dbf .card.still:hover{transform:none}\n.dbf .card .name{white-space:normal;overflow-wrap:anywhere}\n.dbf .card .rcat span,.card.dbfc .rcat span{color:#fff;opacity:.95}\n.dbf .card.excused .rcat span{color:var(--ink)}\n.dbf .card .r2{flex-wrap:wrap;gap:6px;margin-top:6px}\n.dbf .card .m{margin:0}\n.dbf .grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr))}\n.dbf .tag,.dbfm .tag{display:inline-flex;align-items:center;gap:5px}\n.dbf .tag.wn,.dbfm .tag.wn{background:rgba(255,150,60,.2);color:#ffb27a}\nhtml[data-theme=light] .dbf .tag.wn,html[data-theme=light] .dbfm .tag.wn{color:#B45309}\n.dbf .nbtn{cursor:pointer}.dbf .nbtn.g{color:var(--green);border-color:var(--green)}\n.dbf .nbtn svg{width:15px;height:15px}\n.dbf .usernote{align-self:flex-start;max-width:100%;border-radius:10px;padding:4px 11px;background:rgba(var(--dbo),.14);border:1px solid rgba(var(--dbo),.38);font-size:var(--fs);overflow-wrap:anywhere}\n.dbf .mono{font-variant-numeric:tabular-nums}\n.dbf a.hl,.dbfm a.hl{color:#9cc3ff;font-weight:700;text-decoration:none}.dbf a.hl:hover,.dbfm a.hl:hover{text-decoration:underline}\nhtml[data-theme=light] .dbf a.hl,html[data-theme=light] .dbfm a.hl{color:#1D5FC4}\n.dbf .rn{border-top:1px solid var(--hair);padding:7px 0}.dbf .rn:first-of-type{border-top:0}\n.dbf .tw{overflow-x:auto;border:1px solid var(--line);border-radius:14px}\n.dbf .tw table{background:var(--panel)}\n.dbf td,.dbf th{padding:9px 12px;font-size:var(--fs);vertical-align:top}\n.dbf th{color:var(--mut)}\n.dbf .rh{font:700 var(--fs-b) var(--disp);color:var(--hi);margin:16px 0 8px}\n.dbf .rtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-bottom:16px}\n.dbf .rtiles .card{cursor:default;gap:6px}.dbf .rtiles .card.on{--rail:var(--blue);border-color:var(--blue)}\n.dbf .rsec{display:flex;align-items:center;gap:9px;margin:20px 0 6px;font:700 var(--fs-b) var(--disp)}\n.dbf .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:18px}\n.dbf .kpi{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:2px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px 14px 10px 20px;transition:transform .22s var(--ease),border-color .22s,box-shadow .22s}\n.dbf .kpi:before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:6px;background:rgb(var(--dbo))}\n.dbf .kpi:hover{transform:translateY(-3px);border-color:var(--bd2);box-shadow:0 10px 26px rgba(0,0,0,.28)}\n.dbf .kpi b{font:700 26px/1.15 var(--disp);color:var(--hi)}.dbf .kpi.off{opacity:.65}.dbf .kpi.off:before{background:var(--line)}\n.dbf .kl{font-size:var(--fs);color:var(--mut);font-weight:700}\n.dbf .kd{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--mut)}\n.dbf .dbdl{font-weight:700;white-space:nowrap;font-size:13px}.dbf .dbdl.ko{color:var(--red)}.dbf .dbdl.ok{color:var(--green)}.dbf .dbdl.dbnt{color:var(--mut)}\n.dbf .actl{margin:0;padding:0;list-style:none}.dbf .actl li{padding:8px 0;border-top:1px solid var(--hair)}.dbf .actl li:first-child{border-top:0}\n.dbf .lk{font:inherit;font-weight:700;color:var(--ink);background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-decoration-color:rgb(var(--dbo));text-underline-offset:3px}\n.dbf .chart{display:block;width:100%;max-width:820px;height:auto}\n.dbf .chart text{fill:var(--mut);stroke:none;font-size:12px}.dbf .chart text.v{fill:var(--hi);font-weight:700}\n.dbf .chart .gl{stroke:var(--line);stroke-width:1}.dbf .chart .ln{fill:none;stroke:rgb(var(--dbo));stroke-width:2.5}.dbf .chart .pt{fill:rgb(var(--dbo));stroke:none}\n.dbf .split{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start}\n.dbf tr.pick{cursor:pointer}.dbf tr.sel td{background:rgba(58,140,255,.16)}\n.dbf .score{display:inline-block;min-width:36px;text-align:center;font-weight:700;border-radius:8px;padding:1px 7px;background:rgba(62,207,142,.18);color:var(--green)}\n.dbf .score.s2{background:rgba(255,150,60,.2);color:#ff9f43}.dbf .score.s3{background:rgba(255,80,80,.2);color:var(--red)}\n.dbf .seuils{display:grid;gap:8px;max-width:680px}.dbf .seuils label{display:flex;justify-content:space-between;gap:12px;align-items:center;margin:0;color:var(--ink)}.dbf .seuils input{width:96px;flex:none}\n.dbf .expl{margin:0 0 8px;padding-left:18px}\n.dbfm .sheet.xw .mgrid{display:grid;grid-template-columns:minmax(0,1fr) 290px;gap:18px}\n.dbfm .det{grid-template-columns:130px 1fr}\n.dbfm textarea{min-height:84px;resize:vertical}\n.dbfm .nbox{border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px;background:var(--bg)}.dbfm .nbox.g{border-color:var(--green)}\n.dbfm .mu{color:var(--mut);font-size:var(--fs)}\n.dbfm .tw{overflow:auto;border:1px solid var(--line);border-radius:10px}.dbfm td,.dbfm th{padding:7px 10px;font-size:var(--fs)}\n.dbfm .cma{flex-wrap:wrap;margin-top:16px}\n.dbfm .sheet .cma .s.dg,.dbfm .sheet .cma .s.dr,.dbfm .sheet .cma .s.do{border:0!important;color:#fff!important}\n.dbfm .sheet .cma .s.dg{background:#1c8f4e!important}.dbfm .sheet .cma .s.dg:hover{background:#167a41!important}\n.dbfm .sheet .cma .s.dr{background:#c4141d!important}.dbfm .sheet .cma .s.dr:hover{background:#a80f17!important}\n.dbfm .sheet .cma .s.do{background:#c97700!important}.dbfm .sheet .cma .s.do:hover{background:#aa6400!important}\n.dbfm .rrow{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--hair)}\n.dbfm .chkl{display:flex;gap:9px;align-items:flex-start;margin:8px 0 0;color:var(--ink)}.dbfm .chkl input{width:20px;height:20px;padding:0;flex:none}\n.dbfm .banner{border:1px solid var(--line);border-left:6px solid rgb(255,138,31);border-radius:10px;padding:9px 13px;margin-top:10px;font-size:var(--fs)}\n.dbfm .status{margin-top:8px;font-size:var(--fs);color:var(--mut)}\n@media (max-width:980px){.dbf .split{grid-template-columns:minmax(0,1fr)}}\n@media (max-width:700px){.dbfm .sheet.xw .mgrid{grid-template-columns:minmax(0,1fr)}.dbf .cubes{grid-template-columns:repeat(3,minmax(0,1fr))}.dbf .cube{flex-direction:column;align-items:flex-start;gap:0;padding:7px 8px 7px 13px}.dbf .stk{position:static}}\n.dbf .seg{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}\n.dbf .rfilt{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;margin:0 0 12px}.dbf .rfilt label{display:inline-flex;gap:6px;align-items:center;cursor:pointer}\n.dbf .card .qa{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.dbf .card .qa .s{flex:1 1 auto;border:0!important;color:#fff!important;min-height:34px}\n.dbf .card .qa .s.dg{background:#1c8f4e!important}.dbf .card .qa .s.dg:hover{background:#167a41!important}.dbf .card .qa .s.dr{background:#c4141d!important}.dbf .card .qa .s.dr:hover{background:#a80f17!important}\n.dbf .card .qa .s.on{box-shadow:0 0 0 2px var(--panel),0 0 0 4px currentColor!important}\n\n/* v4.285 : routes plus grandes */\n.dbfhost .card .rcat{width:40px}.dbfhost .card .rcat span{font-size:14px;width:2.4em}.dbfhost .card.hascat{padding-left:54px}.dbfhost .card.hascat:before{width:40px}.dbfhost .card.hascat:hover:before{width:43px}html[data-dense=\"1\"] .dbfhost .card.hascat{padding-left:50px}html[data-ultra=\"1\"] .dbfhost .card.hascat{padding-left:46px}\n\n/* v4.299 : barre du haut regroupée (onglets + journée, puis barre d'actions) */\n.dbf .dbf-top,.dbf .dbf-act{flex:1 1 100%;width:100%;box-sizing:border-box}\n.dbf .dbf-top{display:flex;flex-wrap:wrap;gap:10px 16px;justify-content:space-between;align-items:center;margin-bottom:10px}\n.dbf .dbf-top .seg2{display:flex;flex-wrap:wrap;gap:6px}\n.dbf .dbf-day{display:flex;align-items:center;gap:8px}\n.dbf .dbf-day label{display:inline-flex;align-items:center;gap:6px;margin:0;color:var(--mut);font-size:var(--fs)}\n.dbf .dbf-day select{padding:8px 12px;min-width:200px}\n.dbf .bi{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}\n.dbf .dbf-act{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px 14px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:8px 10px 8px 14px;margin:0 0 12px}\n.dbf .dbf-info{display:flex;align-items:center;gap:11px;min-width:0}\n.dbf .dbf-info>span:last-child{min-width:0}\n.dbf .dbf-info b{display:block;font-size:var(--fs);color:var(--hi);font-weight:700}\n.dbf .dbf-info small{display:block;color:var(--mut);font-size:calc(var(--fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dbf .dbf-info .dot{width:10px;height:10px;border-radius:50%;background:var(--mut);flex:none;box-shadow:0 0 0 4px rgba(127,127,127,.16)}\n.dbf .dbf-info .dot.ok{background:var(--green);box-shadow:0 0 0 4px rgba(47,179,107,.18)}\n.dbf .dbf-info .dot.wn{background:rgb(var(--dbo));box-shadow:0 0 0 4px rgba(var(--dbo),.22)}\n.dbf .dbf-view{display:inline-flex;gap:4px;justify-self:center}\n.dbf .dbf-view button,.dbf .dbf-btns>button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}\n.dbf .dbf-btns{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap}\n.dbf .dbf-btns>button[aria-pressed=\"true\"]{border-color:var(--blue)}\n.dbf .dbf-more{position:relative}\n.dbf .dbf-more .dbf-mb{display:inline-flex;align-items:center;justify-content:center;padding:8px 11px;min-width:40px}\n.dbf .dbf-more .dbf-mb .bi{width:18px;height:18px}\n.dbf .dbf-more .dbf-menu{display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:30;min-width:250px;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 14px 34px rgba(0,0,0,.3);padding:6px}\n.dbf .dbf-more.on .dbf-menu{display:block;animation:dbfMn .14s ease}\n@keyframes dbfMn{from{opacity:0;transform:translateY(-4px)}}\n.dbf .dbf-menu button{display:flex;width:100%;align-items:center;gap:10px;background:none;border:0;border-radius:8px;padding:9px 10px;color:var(--ink);font:inherit;font-size:var(--fs);text-align:left;cursor:pointer}\n.dbf .dbf-menu button:hover{background:var(--hov)}\n.dbf .dbf-menu button.dg{color:var(--red)}\n@media (max-width:1080px){.dbf .dbf-act{grid-template-columns:1fr auto}.dbf .dbf-btns{grid-column:1/-1;justify-content:flex-start}}\n@media (max-width:640px){.dbf .dbf-act{grid-template-columns:1fr}.dbf .dbf-view{justify-self:start}}\n/* v4.299 : fenêtre d'une anomalie plus large */\n.dbfm#overlay .sheet{max-width:1180px;width:96vw}\n.dbfm#overlay .sheet.xw .mgrid{grid-template-columns:minmax(0,1fr) 360px;gap:22px}\n.dbfm#overlay .det{grid-template-columns:180px 1fr}\n.dbfm#overlay .tw{max-height:380px!important}\n.dbfm#overlay textarea{min-height:90px}\n@media (max-width:760px){.dbfm#overlay .sheet.xw .mgrid{grid-template-columns:minmax(0,1fr)}.dbfm#overlay .det{grid-template-columns:120px 1fr}}\n";
var LS='watson.dbf.decisions'+(window.ME&&ME.agence&&ME.agence!=='ag0001'?'.'+ME.agence:'');
var TG={ko:'u',ok:'ok',wn:'wn',nt:'',cp:'go'}, lastA=null, host=null, root=null, lhost=null, layer=null, mode='import', dayDate='', daySt={}, stash=null;
var LIV=null, IDX=null, SET={}, idxBusy=false, tab=null, anDate='', selRoute='', selMotif='', saveT=null;
var $=function(s){ if(s.charAt(0)==='#'){ var p=s.split(' '), e=document.getElementById(p[0].slice(1))||root.querySelector(p[0])||(layer&&layer.querySelector(p[0])); return p.length>1&&e?e.querySelector(p.slice(1).join(' ')):e; } return root.querySelector(s)||(layer&&layer.querySelector(s)); };
var libs={};
function script(src){return libs[src]||(libs[src]=new Promise(function(ok,ko){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){delete libs[src];ko(new Error('bibliothèque non chargée (connexion bloquée ?)'));};document.head.appendChild(s);}));}
function loadXlsx(){return window.XLSX?Promise.resolve():script('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');}
function loadPdf(){return (window.jspdf?Promise.resolve():script('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')).then(function(){ return window.jspdf.jsPDF.API.autoTable?null:script('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'); });}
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
function saveRules(){ var snap=JSON.parse(JSON.stringify(rules)); enqueue(function(){ return api('dbf_cfg_save',{cle:'regles',valeur:snap}); }, null, 'dbf'); if(mode==='day') saveDay(true); }
/* statut effectif : décision explicite > règle « toujours excuser » */
function dec(a){
  var d=mode==='day'?(a.d&&!a.d.auto?a.d:{comment:a.d&&a.d.comment}):(store[keyOf(a)]||{});
  if(d.status) return d;
  if(hasRule(a)||a.autoExc) return {status:'excused',auto:true,comment:d.comment};
  return d;
}

var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
var DIC={
 up:'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
 dup:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
 pen:'<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>',
 rte:'<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
 note:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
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
 doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'
};
var dico=function(n,s){return '<span class="dbic'+(s?' '+s:'')+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+DIC[n]+'</svg></span>';};

var KINDS={NR:'NR',DB:'DB',FP:'FP',PCK:'PU Completed',DLV:'DEL Completed',HO:'DEL Handed Over',DEX:'DEL Exceptions',DEBRIEF:'Rapport de Debrief',MP:'MP (ignoré)',UNK:'À préciser'};
var SECTIONS=[
 {type:'DB',ic:'dup',title:'Faux DB',desc:'Aucune ligne du même client (nom et adresse) dans les NR, FP ou PU Completed.',cols:['route','customer','address','why','cmt','st']},
 {type:'SIGN',ic:'pen',title:'Signature NC',desc:'Colonne Remark des Completed : prénom seul, entreprise, fonction, « Contact », « ... ». Les mentions contenant « réception » sont ignorées.',cols:['route','customer','bord','sig','why','cmt','st']},
 {type:'AUTH',ic:'mail',title:'Dépôt BAL',desc:'Livraisons dont la mention est « AS AUTHORISED BY CONSIGNEE » ou « AS AUTHORISED BY SHIPPER ».',cols:['route','customer','phone','bord','cmt','st']},
 {type:'TW',ic:'clock',title:'Hors TW',desc:'',cols:['route','customer','address','cp','tw','cmt','st']},
 {type:'GEO',ic:'pin',title:'Géoloc à vérifier',desc:'',cols:['route','customer','address','cp','cmt','st']},
 {type:'PRAU',ic:'odd',title:'Autre relais',desc:'Le client avait demandé un point relais, le colis a été remis dans un autre.',cols:['route','customer','address','bord','why','cmt','st']},
 {type:'DEX',ic:'home',title:'Échecs de livraison',desc:'Une carte par échec de livraison (NH, CA, ND, BA…) de l\'export DEL Exceptions.',cols:['route','customer','address','cp','bord','why','cmt','st']},
 {type:'HOR',ic:'clock',title:'Pauses',desc:'Onglet Route Status du Rapport de Debrief : moins de 29 min de pause pour au moins 6 h de présence.',cols:['route','why','det','cmt','st']},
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
 bord:['Bordereau (HWB)',function(a){return a.bordereau||'';}],
 sig:['Signataire',function(a){return a.signataire||'';}],
 cp:['Checkpoint',function(a){return a.checkpoint;}],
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
var XCOLS={DB:['route','partner','customer','address','why','status','cmt'],SIGN:['route','partner','customer','bord','sig','why','status','cmt'],AUTH:['route','partner','customer','phone','bord','status','cmt'],TW:['route','partner','customer','address','cp','tw','status','cmt'],GEO:['route','partner','customer','address','cp','status','cmt'],PRAU:['route','partner','customer','address','bord','why','status','cmt'],DEX:['route','partner','customer','address','cp','bord','why','status','cmt'],HOR:['route','partner','why','det','status','cmt'],ROUTEA:['route','partner','why','lines','status','cmt']};
var MCOLS={DB:['route','customer','address','cmt'],SIGN:['route','customer','bord','sig','why','cmt'],AUTH:['route','customer','phone','bord','cmt'],TW:['route','customer','address','cp','tw','cmt'],GEO:['route','customer','address','cp','cmt'],PRAU:['route','customer','address','bord','why','cmt'],DEX:['route','customer','address','cp','bord','why','cmt'],HOR:['route','why','det','cmt'],ROUTEA:['route','lines','cmt']};

var loading=false, files=[], result=null, showExc={}, uid=0, view='work', errs=[], showFiles=true;
function persist(){try{localStorage.setItem(LS,JSON.stringify(store));}catch(e){}}
function keyOf(a){return [a.type,a.route,a.customer,a.address,a.bordereau,a.signataire||''].join('|')+(a.xkey?'|'+a.xkey:'');}
function nmsOf(a){return (a.names&&a.names.length)?a.names:[a.customer];}
function ruleKeys(a){return nmsOf(a).map(function(n){return a.type+'|'+CD.clean(n);});}
function custLabel(a){return nmsOf(a).length>1?nmsOf(a).join(' / '):a.customer;}
function hasRule(a){return !!(a.customer&&a.type!=='ROUTEA'&&ruleKeys(a).some(function(k){return rules[k];}));}
/* sous-traitant (entreprise) ou livreur DHL de chaque route, lu dans l'onglet Route Status */
function partnerMap(){var m={}; files.forEach(function(f){ if(f.kind==='DEBRIEF'&&f.partners) Object.keys(f.partners).forEach(function(k){ if(!m[k]) m[k]=f.partners[k]; }); }); return m;}
function partnerOfRoute(r){var p=partnerMap()[String(r||'').split(' / ')[0].trim()]; return p&&p.name?p:null;}
function partnerOf(a){return partnerOfRoute(a.route);}
function pLabel(p){return p?p.name:'';}
function pKey(p){return !p?'?':(p.kind==='L'?'L|':'E|')+p.name;}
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
function hwbLink(h,inl){
  h=String(h==null?'':h).trim(); if(!h) return '—';
  if(!/^\d{8,}$/.test(h)) return esc(h);
  return '<a class="hl" href="'+SHERLOC+encodeURIComponent(h)+'" target="_blank" rel="noopener noreferrer"'+(inl?' style="color:#0b57d0"':'')+'>'+esc(h)+'</a>';
}
function hwbLinks(v,inl){
  var l=Array.isArray(v)?v:String(v==null?'':v).split(/,\s*/);
  l=l.filter(function(x){return String(x).trim();});
  return l.length?l.map(function(x){return hwbLink(x,inl);}).join(', '):'—';
}
var twTol=0;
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
    var sn=wb.SheetNames[0], rows=CD.toObjects(aoaOf(sn)).rows, kind=classify(sn,f.name,rows);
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
  return list;
}
function checkRan(type){return checks()[{DB:0,SIGN:1,AUTH:1,ROUTEA:2,TW:3,GEO:3,PRAU:4,DEX:5,HOR:6}[type]].s!=='nt';}
function partialMsg(type){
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
    case 'cp': return '<td><span class="tag go">'+esc(a.checkpoint)+'</span></td>';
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
function rcat(r){return '<div class="rcat" aria-hidden="true"><span>'+esc(r)+'</span></div>';}
function stCls(d){return d.status==='excused'?' excused':(d.status==='confirmed'?' s-conf':(d.status==='check'?' s-chk':''));}
function rowHTML(a){
  var d=dec(a), pp=partnerOf(a), s=sectionOf(a.type);
  var h='<div class="card hascat'+stCls(d)+(dirtyIds[a.id]?' sync':'')+'" data-id="'+esc(a.id)+'" tabindex="0">'+rcat(a.routeLabel)+
    '<div class="r1"><div class="name">'+esc(custLabel(a)||a.comment)+(a.merged>1?' <span class="mu">×'+a.merged+'</span>':'')+'</div>'+stPill(d)+'</div>';
  var rl=/^PR(SD|AU|MD)$/.test(a.type), dx=a.type==='DEX';
  if(a.type==='DB'||a.type==='TW'||a.type==='GEO'||rl||dx) h+='<div class="m">'+esc(a.address)+'</div>';
  if(a.type==='HOR') h+='<div class="m">'+esc(a.detail)+'</div>';
  if(rl) h+='<div class="m">'+esc(a.comment)+'</div>';
  if(dx){ h+='<div class="m">'+esc(a.remark||'Sans motif')+'</div>'; if(a.dem) h+='<div class="m">Demande du client : <b>'+esc(a.dem)+'</b></div>'; if(a.hc) h+='<div class="m">Hors créneau : <b>'+esc(a.hc)+'</b></div>'; if(a.autoExc) h+='<div class="m mu">Excusé d\'office : '+esc(a.autoExc)+'</div>'; }
  if(a.type==='SIGN') h+='<div class="m">Signataire : <b>'+esc(a.signataire)+'</b></div>';
  if(a.type==='AUTH') h+='<div class="m">'+esc(a.phone||'—')+'</div>';
  if((a.type==='AUTH'||a.type==='SIGN'||rl||dx)&&a.bordereau) h+='<div class="m mono">'+hwbLinks(a.bordereau)+'</div>';
  if(a.type==='ROUTEA') h+='<div class="m">'+a.stops+' arrêt'+(a.stops>1?'s':'')+' · '+a.parcels+' colis</div>';
  if(d.comment) h+='<div class="usernote">'+esc(d.comment)+'</div>';
  var foot='';
  if(a.type==='TW') foot+='<span class="tag u">'+esc(a.twDiff)+'</span><span class="tag go" title="Checkpoint">'+esc(a.checkpoint)+'</span>';
  if(a.type==='DB'&&a.near) foot+=a.near.length?'<span class="tag wn" title="Lignes NR, FP ou PU Completed qui ressemblent : clique pour les voir">'+a.near.length+' ligne'+(a.near.length>1?'s':'')+' proche'+(a.near.length>1?'s':'')+'</span>':'<span class="tag ok" title="Aucune ligne ne ressemble">Aucune proche</span>';
  if(dx){ foot+='<span class="tag go" title="Checkpoint">'+esc(a.checkpoint)+(a.time?' · '+esc(a.time):'')+'</span>'; if(a.dem) foot+='<span class="tag u">Demande non suivie</span>'; if(a.hc) foot+='<span class="tag u">Hors créneau</span>'; if(a.aj) foot+='<span class="tag wn">À justifier</span>'; }
  if(rl&&a.relais) foot+='<span class="tag go" title="Point relais du dépôt">'+esc(a.relais)+(a.time?' · '+esc(a.time):'')+'</span>';
  if(rl&&a.pro) foot+='<span class="tag wn" title="Colonne Proactive = Yes dans l\'export">Proactif</span>';
  if(a.type==='GEO') foot+=String(a.checkpoint).split(' / ').map(function(c){return '<span class="tag go">'+esc(c)+'</span>';}).join('');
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
  var h='<section class="zone" id="sec-'+s.type+'"><div class="zh"><div><h2>'+dico(s.ic)+'<span class="u">'+esc(s.title)+'</span> <span class="tag">'+(c.todo+c.conf+c.chk)+'</span></h2>'+(s.type==='TW'?twSeg():'')+'</div>'+(c.exc?'<button class="s" type="button" data-toggle="'+s.type+'">'+(se?'Masquer':'Afficher')+' les '+c.exc+' excusée'+(c.exc>1?'s':'')+'</button>':'')+'</div>'+partialMsg(s.type);
  if(list.length){
    h+=cardsHTML(list);
  } else h+='<div class="empty">'+(all.length?'Toutes les anomalies de cette liste ont été excusées.':(checkRan(s.type)?'Aucune anomalie détectée.':'Contrôle non fait (fichier manquant).'))+'</div>';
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
    return '<div class="card hascat still blue">'+rcat(r)+'<div class="r1"><div class="name">'+esc(pp?pp.name:'Route '+r)+'</div><span class="tag">'+l.length+' note'+(l.length>1?'s':'')+'</span></div>'+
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
    var rk=String(a.route||'').split(' / ')[0].trim(); if(routes.indexOf(rk)<0) return;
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
  var off=document.createElement('div'); off.style.cssText='position:absolute;left:-10000px;top:0;width:1000px;background:#fff;color:#1a1a1a'; off.innerHTML=html; document.body.appendChild(off);
  var fin=function(){ if(off.parentNode) off.parentNode.removeChild(off); };
  var fallback=function(){ var ok=false; try{ var r=document.createRange(); r.selectNodeContents(off); var sl=window.getSelection(); sl.removeAllRanges(); sl.addRange(r); off.style.left='0'; off.style.opacity='0'; ok=document.execCommand('copy'); }catch(e){} fin(); flashBtn(btn,ok?'Copié ✓':'Copie refusée'); };
  try{
    if(navigator.clipboard&&window.ClipboardItem){
      var txt=off.innerText;
      navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([txt],{type:'text/plain'})})]).then(function(){fin();flashBtn(btn,'Copié ✓');},fallback);
    } else fallback();
  }catch(e){ fallback(); }
}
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
      h+='<h3 class="rh">Route '+esc(rg[0])+' <span class="mu">('+l.length+')</span>'+cpb(N++)+'</h3><div class="tw"><table class="simple"><thead><tr>'+head.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    });
  });
  var nl=mailNotes();
  if(nl.length){ any=true;
    h+='<h2 class="rsec">'+dico('note')+'<span class="u">Route Notes</span> <span class="tag">('+nl.length+')</span></h2>';
    byRoute(nl,function(n){return n.routeLabel;}).forEach(function(rg){
      h+='<h3 class="rh">Route '+esc(rg[0])+' <span class="mu">('+rg[1].length+')</span>'+cpb(N++)+'</h3><div class="tw"><table class="simple"><thead><tr><th>Note</th><th>Date et heure</th><th>Saisi par</th></tr></thead><tbody>'+rg[1].map(function(n){return '<tr><td>'+esc(n.note)+'</td><td>'+esc(fmtWhen(n.when))+'</td><td>'+esc(n.by)+'</td></tr>';}).join('')+'</tbody></table></div>';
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
  if(a.type==='GEO') rows.push(['Lignes',a.cpsText]);
  if(a.type==='HOR'){ rows.push(['Constat',a.detail||'—']); rows.push(['Horaires du jour',a.tl||'—']); }
  rows.push(['Anomalie',a.comment+(a.type==='ROUTEA'?' ('+a.stops+' arrêt'+(a.stops>1?'s':'')+', '+a.parcels+' colis)':'')]);
  $('#m-dl').innerHTML=rows.map(function(r){var v=r[0]==='Bordereau'?hwbLinks(a.hwbs):(r[0]==='Anomalie'?'<span class="tag u">'+esc(r[1])+'</span>':esc(r[1])); return '<dt>'+esc(r[0])+'</dt><dd>'+v+'</dd>';}).join('');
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

/* ---------- export Excel ---------- */
var dlNs=null;
function stamp(){var d=new Date(), p=function(n){return (n<10?'0':'')+n;}; var m=meta().date.split('/'); return m.length===3? m[2]+m[1]+m[0] : d.getFullYear()+p(d.getMonth()+1)+p(d.getDate());}
function buildXlsx(){
  var wb=XLSX.utils.book_new(), m=meta();
  var syn=[['Rapport Check Debrief'],[(m.fac?m.fac+' · ':'')+'journée du '+dateLabel()],[],['Type d\'anomalie','Retenues','Confirmées','À vérifier','À statuer','Excusées']];
  SECTIONS.filter(function(s){return selOn(s.type);}).forEach(function(s){var c=counts(s.type); syn.push([s.title+(s.type==='TW'?' (tolérance : '+twLabel()+')':''),c.todo+c.conf+c.chk,c.conf,c.chk,c.todo,c.exc]);});
  if(selOn('NOTES')) syn.push(['Route Notes (routes concernées)',noteRoutes()]);
  var ws=XLSX.utils.aoa_to_sheet(syn); ws['!cols']=[{wch:30},{wch:12},{wch:12},{wch:12},{wch:12}]; XLSX.utils.book_append_sheet(wb,ws,'Synthèse');
  var names={DB:'Faux DB',SIGN:'Signature NC',AUTH:'Dépôt BAL',TW:'Hors TW',GEO:'Géoloc à vérifier',PRAU:'Autre relais',DEX:'Échecs de livraison',HOR:'Pauses',ROUTEA:'Route en A'};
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
  return '<div class="rfilt"><span class="mu">Dans les rapports :</span>'+SECTIONS.map(function(s){var c=counts(s.type); return one(s.type,s.title,c.todo+c.conf+c.chk);}).join('')+one('NOTES','Route Notes',noteRoutes())+'</div>';
}
function groups(){
  var m={}, order=[];
  var add=function(p){var k=pKey(p); if(!m[k]){m[k]={key:k,label:k==='?'?'Partenaire non identifié':(p.kind==='L'?p.name+' (DHL)':p.name),n:0};order.push(k);} return m[k];};
  anoms().forEach(function(a){ if(selOn(a.type)&&dec(a).status!=='excused') add(partnerOf(a)).n++; });
  if(selOn('NOTES')) result.notes.forEach(function(n){ add(partnerOfRoute(n.route)); });
  var arr=order.map(function(k){return m[k];});
  arr.sort(function(x,y){var r=function(g){return g.key.indexOf('L|')===0?1:(g.key==='?'?2:0);}; return r(x)-r(y)||x.label.localeCompare(y.label);});
  return arr;
}
function inGroup(p){return pKey(p)===mailG;}
function listOf(s){return selOn(s.type)?anoms().filter(function(a){return a.type===s.type&&dec(a).status!=='excused';}).sort(sortFn):[];}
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
    return '<table cellspacing="0" cellpadding="2" style="border-collapse:collapse;margin:0"><thead><tr>'+head.map(function(x){return '<th'+(cp?' bgcolor="#ffcc00"':'')+' style="'+th+'">'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+r.map(function(c){return '<td style="'+td+'">'+c+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table>';
  };
  var sec=function(title,n){ if(cp) return SP+SP+'<table cellspacing="0" cellpadding="0" width="100%" style="border-collapse:collapse;width:100%"><tr><td bgcolor="#1a1a1a" style="'+F+'background:#1a1a1a;color:#ffcc00;padding:4px 10px;font-size:16px;font-weight:bold">'+esc(title)+' ('+n+')</td></tr></table>'; return '<div style="'+F+'font-size:16px;font-weight:bold;background:#1a1a1a;color:#ffcc00;padding:4px 8px;margin:28px 0 4px">'+esc(title)+' ('+n+')</div>';};
  var rt=function(r,n){ if(cp) return SP+'<p style="margin:0 0 4px;'+F+'font-size:14px;font-weight:bold;color:#d40511"><b><font color="#d40511" style="color:#d40511;font-weight:bold">Route '+esc(r)+'</font></b> <span style="font-weight:normal;color:#666b73">('+n+')</span></p>'; return '<div style="'+F+'font-size:14px;font-weight:bold;margin:16px 0 3px">Route '+esc(r)+' <span style="font-weight:normal;color:#666b73">('+n+')</span></div>';};
  var byRoute=function(list,fn){var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);}); o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});};
  var any=false;
  var mx=matrixModel(key);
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
      h+=pc(rt(rg[0],l.length)+tbl(head,rows));
    });
  });
  var nl=mailNotes();
  if(nl.length){ any=true; if(only==null) h+=sec('Route Notes',nl.length);
    byRoute(nl,function(n){return n.routeLabel;}).forEach(function(rg){
      h+=pc(rt(rg[0],rg[1].length)+tbl(['Note','Date et heure','Saisi par'],rg[1].map(function(n){return [esc(n.note),esc(fmtWhen(n.when)),esc(n.by)];})));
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
var PDFC={DB:[212,5,17],SIGN:[123,63,228],AUTH:[47,111,222],TW:[224,122,0],GEO:[14,154,167],PRAU:[182,95,207],DEX:[91,100,117],HOR:[46,139,87],ROUTEA:[61,68,81],NOTES:[31,41,55]};
/* texte compatible avec les polices standard du PDF (pas d'emoji ni de caractères hors Latin-1) */
function pdfT(v){
  return String(v==null?'':v).replace(/[‘’‛′]/g,"'").replace(/[“”„″]/g,'"').replace(/[–—−]/g,'-').replace(/…/g,'...').replace(/→/g,'->').replace(/←/g,'<-')
    .replace(/œ/g,'oe').replace(/Œ/g,'OE').replace(/€/g,'EUR').replace(/[   ]/g,' ').replace(/•/g,'-').replace(/[^\u0000-ÿ]/g,'');
}
function pdfBuild(jsPDF,M,IC,secPages){
  var doc=new jsPDF({unit:'pt',format:'a4'}), W=doc.internal.pageSize.getWidth(), H=doc.internal.pageSize.getHeight(), L=36, R=W-36, CW=R-L;
  var INK=[26,26,26], MUT=[102,107,115], LINE=[214,219,226], SOFT=[246,247,250], YEL=[255,204,0], RED=[212,5,17];
  var ST={conf:[196,20,29],chk:[178,106,0]};
  var tint=function(c,k){return c.map(function(x){return Math.round(x+(255-x)*k);});};
  var fill=function(c){doc.setFillColor(c[0],c[1],c[2]);}, ink=function(c){doc.setTextColor(c[0],c[1],c[2]);}, draw=function(c){doc.setDrawColor(c[0],c[1],c[2]);};
  var font=function(st,sz){doc.setFont('helvetica',st);doc.setFontSize(sz);};
  var y=0, pages={};
  var foot=H-30;
  var need=function(h){ if(y+h>foot-10){ doc.addPage(); y=64; } };
  var icon=function(t,x,yy,s){ if(IC&&IC[t]) try{doc.addImage(IC[t],'PNG',x,yy,s,s);}catch(e){} };

  /* ===== page 1 : résumé ===== */
  fill(YEL); doc.rect(0,0,W,118,'F'); fill(RED); doc.rect(0,118,W,4,'F');
  font('bold',10); ink(RED); doc.text('RAPPORT DEBRIEF',L,40,{charSpace:1.2});
  font('bold',25); ink(INK); doc.text(doc.splitTextToSize(pdfT(M.label),CW-10)[0],L,72);
  font('normal',11); ink([60,60,60]); doc.text(pdfT((M.fac?M.fac+'  -  ':'')+'Journée du '+M.day),L,96);
  font('normal',8.5); ink([90,80,30]); doc.text(pdfT('Généré le '+M.at),R,40,{align:'right'});
  y=146;
  var tiles=[['Anomalies',M.tot.n,INK],['Confirmées',M.tot.conf,ST.conf],['À vérifier',M.tot.chk,ST.chk],['Routes concernées',M.tot.routes,[47,111,222]],['Route Notes',M.tot.notes,PDFC.NOTES]];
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
  var catRows=M.secs.map(function(s){return ['',pdfT(s.title),String(s.n),s.conf?String(s.conf):'-',s.chk?String(s.chk):'-',String(s.routes.length),secPages&&secPages[s.type]?'p. '+secPages[s.type]:''];});
  doc.autoTable({startY:y,margin:{left:L,right:L},theme:'grid',head:[['','Catégorie','Total','Confirmées','À vérifier','Routes','Page']].map(function(r){return r.map(pdfT);}),body:catRows,
    styles:{font:'helvetica',fontSize:9.5,cellPadding:{top:6,bottom:6,left:7,right:7},lineColor:LINE,lineWidth:0.5,textColor:INK,valign:'middle'},
    headStyles:{fillColor:[31,41,55],textColor:255,fontStyle:'bold',fontSize:8.5},alternateRowStyles:{fillColor:SOFT},
    columnStyles:{0:{cellWidth:30},1:{fontStyle:'bold'},2:{halign:'center',cellWidth:48,fontStyle:'bold'},3:{halign:'center',cellWidth:66},4:{halign:'center',cellWidth:62},5:{halign:'center',cellWidth:50},6:{halign:'center',cellWidth:44,textColor:[47,111,222]}},
    didParseCell:function(d){ if(d.section==='body'){ if(d.column.index===3&&d.cell.raw!=='-'){d.cell.styles.textColor=ST.conf;d.cell.styles.fontStyle='bold';} if(d.column.index===4&&d.cell.raw!=='-'){d.cell.styles.textColor=ST.chk;d.cell.styles.fontStyle='bold';} } },
    didDrawCell:function(d){ if(d.section!=='body') return; var s=M.secs[d.row.index];
      if(d.column.index===0){ var c=PDFC[s.type]||INK, sz=16, x=d.cell.x+(d.cell.width-sz)/2, yy=d.cell.y+(d.cell.height-sz)/2; fill(c); doc.roundedRect(x,yy,sz,sz,3,3,'F'); icon(s.type,x+2.5,yy+2.5,sz-5); }
      if(secPages&&secPages[s.type]) doc.link(d.cell.x,d.cell.y,d.cell.width,d.cell.height,{pageNumber:secPages[s.type]});
    }});
  y=doc.lastAutoTable.finalY+26;
  if(M.byRoute.length){
    need(80); font('bold',13); ink(INK); doc.text(pdfT('Synthèse par route'),L,y); y+=8;
    doc.autoTable({startY:y,margin:{left:L,right:L,top:64,bottom:44},theme:'grid',head:[['Route','Anomalies','Confirmées','Détail'].map(pdfT)],
      body:M.byRoute.map(function(r){return [pdfT(r.route),String(r.n),r.conf?String(r.conf):'-',pdfT(r.det)];}),
      styles:{font:'helvetica',fontSize:9,cellPadding:{top:5,bottom:5,left:7,right:7},lineColor:LINE,lineWidth:0.5,textColor:INK,valign:'middle'},
      headStyles:{fillColor:[31,41,55],textColor:255,fontStyle:'bold',fontSize:8.5},alternateRowStyles:{fillColor:SOFT},
      columnStyles:{0:{fontStyle:'bold',cellWidth:110},1:{halign:'center',cellWidth:62,fontStyle:'bold'},2:{halign:'center',cellWidth:66},3:{textColor:[60,64,72]}},
      didParseCell:function(d){ if(d.section==='body'&&d.column.index===2&&d.cell.raw!=='-'){d.cell.styles.textColor=ST.conf;d.cell.styles.fontStyle='bold';} }});
    y=doc.lastAutoTable.finalY+26;
  }

  if(M.mx){
    var X=M.mx, BLUE=[31,41,55];
    need(90); font('bold',13); ink(INK); doc.text(pdfT('Échecs de livraison et pauses par route'),L,y); y+=8;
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
    var chips=[]; if(s.conf) chips.push(s.conf+' confirmée'+(s.conf>1?'s':'')); if(s.chk) chips.push(s.chk+' à vérifier'); chips.push(s.routes.length+' route'+(s.routes.length>1?'s':''));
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
      keys.forEach(function(k,i){ var w={bord:78,cp:62,tw:46,phone:78,st:58,when:92,by:92,sig:80,lines:118}[k]; cs[i]={}; if(w) cs[i].cellWidth=w; if(k==='customer'){cs[i].fontStyle='bold';cs[i].minCellWidth=84;} if(k==='address') cs[i].minCellWidth=100; if(k==='cmt'||k==='why'||k==='det'||k==='note') cs[i].minCellWidth=80; if(k==='st'||k==='tw') cs[i].halign='center'; if(k==='bord') cs[i].textColor=[11,87,208]; if(k==='cmt') cs[i].textColor=[60,64,72]; });
      doc.autoTable({startY:y,margin:{left:L,right:L,top:64,bottom:44},theme:'grid',rowPageBreak:'avoid',
        head:[rg.head.map(pdfT)],body:rg.rows.map(function(r){return r.map(pdfT);}),
        styles:{font:'helvetica',fontSize:8.6,cellPadding:{top:4.5,bottom:4.5,left:6,right:6},lineColor:LINE,lineWidth:0.5,textColor:INK,valign:'middle',overflow:'linebreak'},
        headStyles:{fillColor:tint(c,0.86),textColor:INK,fontStyle:'bold',fontSize:8.2,lineColor:tint(c,0.6)},alternateRowStyles:{fillColor:SOFT},columnStyles:cs,
        didParseCell:function(d){ if(d.section==='body'&&keys[d.column.index]==='st'){ var v=d.cell.raw; if(/^Confirm/.test(v)){d.cell.styles.textColor=ST.conf;d.cell.styles.fontStyle='bold';} else if(v){d.cell.styles.textColor=ST.chk;d.cell.styles.fontStyle='bold';} } },
        didDrawCell:function(d){ if(d.section!=='body'||keys[d.column.index]!=='bord') return; var lh=d.cell.styles.fontSize*doc.getLineHeightFactor(), tl=d.cell.text||[], top=d.cell.y+d.cell.height/2-tl.length*lh/2;
          tl.forEach(function(t,i){ t=String(t).replace(/,\s*$/,'').trim(); if(/^\d{8,}$/.test(t)) doc.link(d.cell.x,top+i*lh,d.cell.width,lh,{url:M.sherloc+t}); }); }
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
    if(p>1){ fill(YEL); doc.rect(0,0,W,6,'F'); font('bold',8.5); ink(RED); doc.text('RAPPORT DEBRIEF',L,30,{charSpace:0.8}); font('normal',8.5); ink(MUT); doc.text(pdfT(M.label+'  -  '+(M.fac?M.fac+'  -  ':'')+M.date),R,30,{align:'right'}); draw(LINE); doc.setLineWidth(0.6); doc.line(L,38,R,38); }
    draw(LINE); doc.setLineWidth(0.6); doc.line(L,H-30,R,H-30);
    font('normal',8); ink(MUT); doc.text(pdfT('Watson  -  Rapport Debrief  -  '+M.label+'  -  '+M.date),L,H-17); doc.text('Page '+p+' / '+n,R,H-17,{align:'right'});
  }
  return {doc:doc,pages:pages};
}
/* données du rapport d'un partenaire, prêtes pour le PDF */
function repModel(key){
  var keep=mailG; mailG=key;
  var g=groups().filter(function(x){return x.key===key;})[0]||{label:'Rapport'};
  var byRoute=function(list,fn){var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);}); o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});};
  var p2=function(n){return (n<10?'0':'')+n;}, now=new Date(), dl=dateLabel(), dm=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dl);
  var M={label:g.label,fac:meta().fac||'',date:dl,day:dm?jour(dm[3]+'-'+dm[2]+'-'+dm[1]):dl,at:p2(now.getDate())+'/'+p2(now.getMonth()+1)+'/'+now.getFullYear()+' à '+p2(now.getHours())+':'+p2(now.getMinutes()),sherloc:SHERLOC,secs:[],notes:null,tot:{n:0,conf:0,chk:0,routes:0,notes:0},byRoute:[]};
  var RT={}, add=function(r,t,cf){ var o=RT[r]||(RT[r]={route:r,n:0,conf:0,c:{},o:[]}); if(!o.c[t]){o.c[t]=0;o.o.push(t);} o.c[t]++; if(t!=='Notes'){o.n++; if(cf) o.conf++;} };
  var DESC={TW:'Écart « TW Diff » des Not Ready et Futile Pickup au-delà de la tolérance ('+twLabel()+').',GEO:'Lignes Not Ready et Futile Pickup dont la géolocalisation du scan est à contrôler.'};
  SECTIONS.forEach(function(s){
    var list=mailList(s); if(!list.length) return;
    var cols=MCOLS[s.type].filter(function(k){return k!=='route';});
    if(s.type!=='ROUTEA'&&s.type!=='AUTH'&&s.type!=='HOR'&&cols.indexOf('bord')<0) cols.splice(cols.indexOf('cmt')<0?cols.length:cols.indexOf('cmt'),0,'bord');
    var sec={type:s.type,title:s.title,desc:DESC[s.type]||s.desc,n:list.length,conf:0,chk:0,routes:[]};
    list.forEach(function(a){ var x=dec(a).status; if(x==='confirmed') sec.conf++; else if(x==='check') sec.chk++; add(a.routeLabel,s.title,x==='confirmed'); });
    byRoute(list,function(a){return a.routeLabel;}).forEach(function(rg){
      var l=rg[1], keys=cols.filter(function(k){return k!=='cmt'||l.some(function(a){return dec(a).comment;});});
      if(l.some(function(a){var x=dec(a).status;return x==='confirmed'||x==='check';})) keys.push('st');
      sec.routes.push({route:rg[0],keys:keys,head:keys.map(function(k){return k==='bord'?'Bordereau / Bkg Ref':(k==='st'?'Statut':CV[k][0]);}),rows:l.map(function(a){return keys.map(function(k){
        if(k==='bord') return a.hwbs&&a.hwbs.length?a.hwbs.join('\n'):(a.bordereau?String(a.bordereau).split(/,\s*/).join('\n'):(a.ref?'Bkg '+a.ref:'-'));
        if(k==='customer') return custLabel(a)+(a.merged>1?' (x'+a.merged+')':'');
        if(k==='st'){ var x=dec(a).status; return x==='confirmed'?'Confirmée':(x==='check'?'À vérifier':''); }
        return CV[k][1](a)||'';
      });})});
    });
    M.secs.push(sec); M.tot.n+=sec.n; M.tot.conf+=sec.conf; M.tot.chk+=sec.chk;
  });
  var nl=mailNotes();
  if(nl.length){
    nl.forEach(function(n){add(n.routeLabel,'Notes');});
    M.notes={type:'NOTES',title:'Route Notes',desc:'',unit:'note'+(nl.length>1?'s':''),n:nl.length,conf:0,chk:0,routes:byRoute(nl,function(n){return n.routeLabel;}).map(function(rg){return {route:rg[0],keys:['note','when','by'],head:['Note','Date et heure','Saisi par'],rows:rg[1].map(function(n){return [n.note||'',fmtWhen(n.when)||'',n.by||''];})};})};
    M.tot.notes=nl.length;
  }
  M.byRoute=Object.keys(RT).sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}).map(function(r){var o=RT[r]; return {route:r,n:o.n,conf:o.conf,det:o.o.map(function(t){return t+' '+o.c[t];}).join('  ·  ')};});
  M.tot.routes=M.byRoute.length;
  var mx=matrixModel(key); if(mx) M.mx={date:mxDate(),fac:meta().fac||'',codes:mx.codes,pmin:mx.pmin,dex:mx.dex,hor:mx.hor,rows:mx.rows};
  mailG=keep; return M;
}
/* pictogrammes blancs des catégories (une fois par session) */
var PDFI=null;
function pdfIcons(){
  if(PDFI) return Promise.resolve(PDFI);
  var map={NOTES:'note'}, out={}; SECTIONS.forEach(function(s){map[s.type]=s.ic;});
  return Promise.all(Object.keys(map).map(function(t){ return new Promise(function(ok){
    var im=new Image(); im.onload=function(){ try{ var c=document.createElement('canvas'); c.width=c.height=96; c.getContext('2d').drawImage(im,0,0,96,96); out[t]=c.toDataURL('image/png'); }catch(e){} ok(); }; im.onerror=function(){ok();};
    im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+DIC[map[t]]+'</svg>');
  }); })).then(function(){ PDFI=out; return out; });
}
function pdfReport(btn,key){
  flashBtn(btn,'…');
  var label=(groups().filter(function(g){return g.key===key;})[0]||{label:'rapport'}).label;
  loadPdf().then(pdfIcons).then(function(IC){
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
  newDay(meta().date);   /* autre journée : décisions de la veille effacées */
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
/* tout ce que contiennent les fichiers chargés, rangé par route */
function collect(complet){
  var by={}, src=srcNow(), fac=meta().fac, parts=partnerMap();
  var get=function(r){r=String(r||'').trim(); return by[r]||(by[r]={a:[],n:[],l:[],s:Object.assign({},src),ok:!!complet,fac:fac,p:parts[r]||null});};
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
    var r=route0(a); if(!r) return; var o=JSON.parse(JSON.stringify(a)); delete o.id; var d=dec(a); o.d={}; if(d.status){o.d.status=d.status;} if(d.auto) o.d.auto=true; if(d.comment) o.d.comment=d.comment; get(r).a.push(o);
  });
  result.notes.forEach(function(n){ var r=String(n.route||'').trim(); if(r) get(r).n.push(n); });
  Object.keys(by).forEach(function(r){ var seen={}; by[r].l=by[r].l.filter(function(l){var k=lineKey(l); if(seen[k]) return false; seen[k]=1; return true;}); });
  return by;
}
/* « compléter » : on ajoute ce qui manque, rien n'est compté deux fois */
function sameAnomaly(x,y){
  if(x.type!==y.type) return false;
  if(keyOf(x)===keyOf(y)) return true;
  if(!x.members||!y.members||(x.type!=='GEO'&&x.type!=='DB'&&x.type!=='SIGN'&&x.type!=='AUTH'&&!/^PR(SD|AU|MD)$/.test(x.type)&&x.type!=='DEX')) return false;
  if((x.signataire||'')!==(y.signataire||'')) return false;
  var k={}; x.members.forEach(function(m){k[mKey(m)]=1;}); return y.members.some(function(m){return k[mKey(m)];});
}
function union(a,b,key){var seen={}, out=[]; (a||[]).concat(b||[]).forEach(function(v){var k=key(v); if(!seen[k]){seen[k]=1;out.push(v);}}); return out;}
function merge(old,neu){
  var o=JSON.parse(JSON.stringify(old));
  o.s=Object.assign({},o.s,neu.s); o.ok=o.ok||neu.ok; o.fac=o.fac||neu.fac; o.p=(o.p&&o.p.name)?o.p:neu.p;
  o.l=union(o.l,neu.l,lineKey); o.n=union(o.n,neu.n,noteKey); o.t=neu.t||o.t;
  neu.a.forEach(function(a){
    var e=o.a.filter(function(x){return sameAnomaly(x,a);})[0];
    if(!e){o.a.push(a);return;}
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
function effective(a){ var d=a.d||{}; if(d.status&&!d.auto) return d.status; return (hasRule(a)||a.autoExc)?'excused':''; }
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
  return st;
}
function toRow(route,d){ var p=d.p||{}, x=CD.totSum(d.t); return {route:route,partenaire:p.name||'',kind:p.kind||'',vol:x?x.vol:'',nh:x?x.nh:'',ca:x?x.ca:'',stats:JSON.stringify(stats(d)),data:JSON.stringify({a:d.a,n:d.n,l:d.l,s:d.s,ok:d.ok,fac:d.fac,p:d.p,t:d.t})}; }
function parseData(r){ var d={}; try{d=JSON.parse(r.data||'{}')||{};}catch(e){} d.a=(d.a||[]).filter(keepOld);d.l=d.l||[];d.n=d.n||[];d.s=d.s||{}; return d; }
/* journées enregistrées : types retirés ignorés ; pause courte recalculée avec le seuil actuel (moins de 29 min par défaut) */
function keepOld(a){ if(!a||OLD_TYPES[a.type]) return false; if(a.type==='SIGN'&&/RECEPTION/.test(CD.clean(a.signataire||''))) return false; if(a.type==='HOR'&&a.xkey&&a.xkey!=='PMIN') return false; if(a.type==='HOR'&&a.xkey==='PMIN'&&typeof a.pause==='number'&&a.pause>=horS().pauseMin) return false; return true; }
var fdate=function(d){return d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'';};
var jour=function(d){return d?new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'';};
var savedDates=function(){return IDX?[...new Set(IDX.map(function(r){return r.date;}))].sort():[];};

/* ---------- enregistrer / ouvrir / supprimer ---------- */
/* attente bloquante : celle de Watson (logo) ; le compteur de Watson doit rester équilibré */
function patiente(v){ v=!!v; if(v===loading) return; loading=v; busy(v); }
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
  if(action==='rule'){ nmsOf(a).forEach(function(n){rules[a.type+'|'+CD.clean(n)]={type:a.type,name:n};}); commit(a,null); saveRules(); }
  else if(action==='unrule'){ ruleKeys(a).forEach(function(k){delete rules[k];}); commit(a,null); saveRules(); }
  else commit(a,status);
  render(); if(!part) fx('mod',a.id);
}
/* décision prise directement sur la carte : un second clic sur le bouton déjà actif remet à statuer */
function quick(a,status){
  var d=dec(a), next=(d.status===status&&!d.auto)?null:status;
  if(next===null&&hasRule(a)) next='todo';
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
  $('#overlaySave').classList.remove('on'); patiente(true);
  try{
    var old={}; (await api('dbf_day',{date:date})).forEach(function(r){old[r.route]=parseData(r);});
    var rows=Object.keys(by).map(function(r){return toRow(r,old[r]?merge(old[r],by[r]):by[r]);});
    IDX=(await api('dbf_save',{date:date,rows:rows})).rows;
    anDate=date;
    await openDay(date);
    patiente(false); render(); toast('Journée du '+fdate(date)+' enregistrée'); FX.on('add',CUBES);
  }catch(e){ patiente(false); render(); syncErr(e); }
}
function leaveDay(){
  if(mode!=='day') return;
  flushDay(); mode='import'; dayDate=''; daySt={}; files=stash.files; result=stash.result; showFiles=stash.showFiles; stash=null; view='work'; repTab=null; showExc={};
}
async function openDay(date){
  patiente(true);
  try{
    var rows=await api('dbf_day',{date:date});
    leaveDay();
    stash={files:files,result:result,showFiles:showFiles};
    mode='day'; dayDate=date; daySt={}; view='work'; repTab=null; showExc={};
    var an=[], notes=[], src={}, partners={}, fac='', seq=0;
    rows.sort(function(a,b){return a.route.localeCompare(b.route);}).forEach(function(r){
      var d=parseData(r); daySt[r.route]=d; Object.assign(src,d.s); fac=fac||d.fac; if(d.p) partners[r.route]=d.p;
      d.a.forEach(function(a){var o=JSON.parse(JSON.stringify(a)); o.id=o.type+'|'+(++seq); o.r0=r.route; an.push(o);});
      d.n.forEach(function(n){notes.push(n);});
    });
    var m={date:fdate(date),fac:fac||''};
    files=Object.keys(src).filter(function(k){return k!=='DEBRIEF';}).map(function(k){return {id:++uid,kind:k,name:k,rows:[],meta:m};});
    files.push({id:++uid,kind:'DEBRIEF',name:'Rapport',notes:notes,partners:partners,meta:m});
    if(!src.DEBRIEF&&!notes.length&&!Object.keys(partners).length) files[files.length-1].kind='META';
    result={anomalies:an,notes:notes,stats:{},dbDetail:[]}; showFiles=false;
  }catch(e){ toast(e.message||'Chargement impossible'); }
  patiente(false); render();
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
  var rows=l.filter(function(r){return daySt[r];}).map(function(r){
    var d=daySt[r];
    d.a=result.anomalies.filter(function(a){return a.r0===r;}).map(function(a){var o=JSON.parse(JSON.stringify(a)); delete o.id; delete o.r0; var x=dec(a); o.d={}; if(x.status)o.d.status=x.status; if(x.auto)o.d.auto=true; if(x.comment)o.d.comment=x.comment; return o;});
    return toRow(r,d);
  });
  var fin=function(){ ids.forEach(function(id){ delete dirtyIds[id]; var c=document.querySelector(sel(id)); if(c) c.classList.remove('sync'); }); };
  if(rows.length) enqueue(function(){ return api('dbf_save',{date:date,rows:rows}).then(function(x){IDX=x.rows; fin();}); }, fin, 'dbf');
}
async function delDay(){
  var d=dayDate; if(!d||!await ask('Supprimer la journée ?','Les chiffres et anomalies du '+fdate(d)+' seront définitivement effacés.','Supprimer')) return;
  var avant=IDX; dirty={}; dirtyIds={};
  FX.out('del',CUBES); leaveDay(); anDate=''; IDX=IDX.filter(function(r){return r.date!==d;}); render();
  enqueue(function(){ return api('dbf_del',{date:d}).then(function(x){IDX=x.rows; render(); toast('Journée supprimée');}); }, function(){ IDX=avant; render(); }, 'dbf');
}
async function resetImport(){
  if(!await ask('Remettre à zéro ?','Les fichiers chargés et les décisions non enregistrées seront effacés de cet écran.','Remettre à zéro')) return;
  FX.out('del',CUBES); store={};persist();showExc={};files=[];errs=[];result=null;view='work';showFiles=true;run();
}
function downloadXlsx(){ loadXlsx().then(function(){ dlBlob('rapport-debrief-'+stamp()+'.xlsx',new Blob([buildXlsx()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); }).catch(function(e){toast(e.message);}); }

/* ---------- écran ---------- */
var TABS=[['brief','Briefing'],['anom','Anomalies'],['routes','Routes'],['motifs','Motifs'],['set','Réglages']];
var menuOn=false;
var bi=function(n){return '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true">'+DIC[n]+'</svg>';};
function toolsHTML(){
  var dates=savedDates().slice().reverse();
  var h='<div class="dbf-top"><div class="seg2" role="tablist">'+TABS.map(function(t){return '<button type="button" class="'+(tab===t[0]?'on':'')+'" role="tab" aria-selected="'+(tab===t[0])+'" data-tab="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div><div class="dbf-day">';
  if(tab==='anom') h+='<label for="daySel">'+bi('cal')+'Journée</label><select id="daySel" aria-label="Journée affichée"><option value="">Nouvel import</option>'+dates.map(function(d){return '<option value="'+d+'"'+(mode==='day'&&dayDate===d?' selected':'')+'>'+fdate(d)+' (enregistrée)</option>';}).join('')+'</select>';
  else if(tab!=='set'&&dates.length) h+='<label for="anSel">'+bi('cal')+'Journée</label><select id="anSel">'+dates.map(function(d){return '<option value="'+d+'"'+(anDate===d?' selected':'')+'>'+fdate(d)+'</option>';}).join('')+'</select>';
  h+='</div></div>';
  return tab==='anom'?h+actHTML():h;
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
  if(mode==='day') more+='<button type="button" class="dg" id="delDay" role="menuitem">'+bi('trash')+'Supprimer la journée</button>';
  else if(files.length||result) more+='<button type="button" class="dg" id="resetBtn" role="menuitem">'+bi('undo')+'Remettre à zéro</button>';
  return '<div class="dbf-act"><div class="dbf-info">'+info+'</div>'+seg+'<div class="dbf-btns">'+main+'<div class="dbf-more'+(menuOn?' on':'')+'"><button type="button" class="s dbf-mb" id="moreBtn" title="Autres actions" aria-label="Autres actions" aria-haspopup="true" aria-expanded="'+menuOn+'">'+bi('more')+'</button><div class="dbf-menu" role="menu">'+more+'</div></div></div></div>';
}
var cap1=function(t){t=String(t||''); return t.charAt(0).toUpperCase()+t.slice(1);};
function render(){
  if(!root) return;
  var dates=savedDates();
  if(tab===null&&IDX!==null) tab=dates.length?'brief':'anom';
  if(!anDate||dates.indexOf(anDate)<0) anDate=dates[dates.length-1]||'';
  if(IDX===null){ $('#dbfTools').innerHTML=''; $('#dbfBar').innerHTML=''; $('#dbfMain').innerHTML=idxBusy?(window.SK?SK.cards(4):''):'<div class="banner bad">Données non chargées. <button type="button" class="s" id="retry">Réessayer</button></div>'; return; }
  $('#dbfTools').innerHTML=toolsHTML();
  $('#dbfBar').innerHTML=tab==='anom'&&result&&view==='work'&&!loading?barHTML():'';
  var main=$('#dbfMain');
  main.innerHTML=tab==='anom'?(view==='report'&&result?reportView():workView()):tab==='set'?setView():!dates.length?'<section class="zone"><div class="empty">Aucune journée enregistrée. Importe les fichiers dans « Anomalies » puis clique sur « Enregistrer ».</div></section>':tab==='brief'?briefView():tab==='routes'?routesView():motifsView();
}

/* ---------- chiffres, tendances ---------- */
function an(){ return AN.build(IDX,SET); }
function delta(cur,ref){
  if(cur===null||ref===null||ref===undefined) return '<span class="dbdl dbnt">—</span>';
  var d=Math.round((cur-ref)*10)/10;
  return d===0?'<span class="dbdl dbnt">= stable</span>':'<span class="dbdl '+(d>0?'ko':'ok')+'">'+(d>0?'▲ +':'▼ ')+AN.fmt(d)+'</span>';
}
function tile(label,c){
  return '<div class="kpi"><span class="kl">'+esc(label)+'</span><b>'+AN.fmt(c.cur)+'</b><div class="kd"><span>J-1 '+AN.fmt(c.j1)+'</span>'+delta(c.cur,c.j1)+'</div><div class="kd"><span>S-1 '+AN.fmt(c.s1)+'</span>'+delta(c.cur,c.s1)+'</div></div>';
}
function daySum(A,f){ return function(d){ var l=Object.values(A.routes).map(function(r){return r.days[d];}).filter(function(x){return x&&x.pu!==null;}); return l.length?l.reduce(function(t,x){return t+(f(x)||0);},0):null; }; }
/* totaux du Rapport de Debrief (journées enregistrées depuis la v4.293) */
function daySumT(A,f){ return function(d){ var l=Object.values(A.routes).map(function(r){return r.days[d];}).filter(function(x){return x&&x.st&&x.st.t;}); return l.length?l.reduce(function(n,x){return n+(f(x.st.t)||0);},0):null; }; }
/* anomalies confirmées (decision « Confirmer l'anomalie ») : null quand la journée a été enregistrée avant ce suivi */
function cfOf(x,t){ return x&&x.st&&x.st.cf?(x.st.cf[t]||0):null; }
function daySumCf(A,t){ return function(d){ var l=Object.values(A.routes).map(function(r){return r.days[d];}).filter(function(x){return x&&x.pu!==null&&cfOf(x,t)!==null;}); return l.length?l.reduce(function(n,x){return n+cfOf(x,t);},0):null; }; }
function cfTotal(x){ return x&&x.st&&x.st.cf?CF_TYPES.reduce(function(n,k){return n+(x.st.cf[k]||0);},0):null; }
var CF_TYPES=['DB','SIGN','AUTH','TW','GEO','PRAU','DEX','HOR'];
function chart(dates,vals,label){
  var have=vals.filter(function(v){return v!==null;});
  if(!have.length) return '<div class="empty">Pas encore de données.</div>';
  var W=640,H=190,l=34,r=14,t=16,b=26, max=Math.max(4,Math.ceil(Math.max.apply(null,have)*1.1)), n=dates.length;
  var X=function(i){return n===1?(W+l-r)/2:l+i*(W-l-r)/(n-1);}, Y=function(v){return t+(H-t-b)*(1-v/max);};
  var g='', step=Math.max(1,Math.ceil(n/8));
  [0,max/2,max].forEach(function(v){g+='<line x1="'+l+'" x2="'+(W-r)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" class="gl"/><text x="'+(l-6)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+AN.fmt(v)+'</text>';});
  var seg=[], paths='';
  var flush=function(){ if(seg.length>1) paths+='<polyline class="ln" points="'+seg.join(' ')+'"/>'; seg=[]; };
  vals.forEach(function(v,i){ if(v===null){flush();return;} seg.push(X(i)+','+Y(v)); paths+='<circle class="pt" cx="'+X(i)+'" cy="'+Y(v)+'" r="3.5"><title>'+fdate(dates[i])+' : '+AN.fmt(v)+'</title></circle>'; if(n<=15) paths+='<text class="v" x="'+X(i)+'" y="'+(Y(v)-7)+'" text-anchor="middle">'+AN.fmt(v)+'</text>'; });
  flush();
  dates.forEach(function(d,i){ if(i%step===0) g+='<text x="'+X(i)+'" y="'+(H-8)+'" text-anchor="middle">'+d.slice(8,10)+'/'+d.slice(5,7)+'</text>'; });
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(label)+'">'+g+paths+'</svg>';
}
function badge(x){ if(!x) return '<span class="tag">pas de données</span>'; if(x.surv) return '<span class="tag u">Sous surveillance</span>'; if(x.amel) return '<span class="tag ok">En amélioration</span>'; return '<span class="tag">RAS</span>'; }
var EV={entree:'ko',rechute:'ko',sortie:'ok',amel:'ok'};
function eventsHTML(list,withRoute){
  if(!list.length) return '<div class="empty">Aucun changement de statut pour l\'instant.</div>';
  return '<div class="tw"><table class="simple"><thead><tr><th>Date</th>'+(withRoute?'<th>Route</th>':'')+'<th>Changement</th><th>Pourquoi</th></tr></thead><tbody>'+list.map(function(e){return '<tr><td>'+fdate(e.date)+'</td>'+(withRoute?'<td><button type="button" class="lk" data-route="'+esc(e.route)+'">'+esc(e.route)+'</button></td>':'')+'<td><span class="tag '+TG[EV[e.t]]+'">'+esc(e.l)+'</span></td><td>'+esc(e.why)+'</td></tr>';}).join('')+'</tbody></table></div>';
}
var IB={warn:'<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17v.5"/>',up:'<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',aim:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>'};
function bico(n){return '<span class="dbic"><svg viewBox="0 0 24 24" aria-hidden="true">'+IB[n]+'</svg></span>';}
function briefView(){
  var A=an(), D=anDate, dates=A.dates.filter(function(d){return d<=D;});
  var cmp=function(f){return AN.compare(f,A.dates,D);};
  var day=Object.values(A.routes).map(function(r){return {r:r,x:r.days[D]};}).filter(function(o){return o.x;});
  var incomplete=day.filter(function(o){return o.x.pu===null;}).length;
  var att=day.filter(function(o){return o.x.surv;}).sort(function(p,q){return q.x.score-p.x.score;});
  var good=day.map(function(o){var ex=o.x.event&&o.x.event.t==='sortie'; return (o.x.amel&&!o.x.surv)||ex?{r:o.r,t:ex?'retour à un niveau normal':'baisse des PU loupés (de '+AN.fmt(o.x.avant)+' à '+AN.fmt(o.x.apres)+' en moyenne)'}:null;}).filter(Boolean);
  var act=[];
  att.forEach(function(o){
    var x=o.x, R=o.r.route, who=o.r.partner?' ('+o.r.partner+')':'';
    if(x.degr) act.push('Recontacter le responsable de '+R+who+'.');
    if(x.recid.length) act.push('Vérifier le motif « '+x.recid[0]+' » sur '+R+'.');
    if(x.haut&&!x.degr) act.push((x.event?'Faire le point sur la route ':'Maintenir la surveillance de ')+R+'.');
  });
  var h='<section class="zone brief"><div class="zh"><h2>Briefing qualité quotidien <span class="tag">'+esc(jour(D))+'</span></h2></div>';
  if(incomplete) h+='<div class="partial">'+incomplete+' route'+(incomplete>1?'s':'')+' sans chiffre complet ce jour-là (NR, FP ou DB manquant) : non comptée'+(incomplete>1?'s':'')+'.</div>';
  h+='<div class="kpis">'+tile('PU loupés',cmp(function(d){return A.avg[d]?A.avg[d].total:null;}))+tile('Not Ready',cmp(daySum(A,function(x){return x.st.nr;})))+tile('Futile Pickup',cmp(daySum(A,function(x){return x.st.fp;})))+tile('Faux DB',cmp(daySum(A,function(x){return x.st.db;})))+tile('NH + CA (Rapport)',cmp(daySumT(A,function(t){return t.nh+t.ca;})))+'</div>';
  var cfTiles='<h3 class="rh">Anomalies confirmées</h3><div class="kpis">'+CF_TYPES.map(function(t){return tile(sectionOf(t).title,cmp(daySumCf(A,t)));}).join('')+'</div><div class="mu" style="margin:-4px 0 10px">Confirmées = celles que tu as marquées « Confirmer l\'anomalie » (hors excusées et à statuer). Les journées enregistrées avant ce suivi n\'ont pas ce chiffre.</div>';
  var zone=function(ic,t,corps){return '<section class="zone"><div class="zh"><h2>'+bico(ic)+esc(t)+'</h2></div>'+corps+'</section>';};
  var carte=function(r,cls,titre,droite,detail){return '<div class="card hascat '+cls+'" data-route="'+esc(r.route)+'" tabindex="0">'+rcat(r.route)+'<div class="r1"><div class="name">'+esc(titre)+'</div>'+droite+'</div><div class="m">'+esc(detail)+'</div>'+(r.partner?'<div class="r2"><span class="tag">'+esc(r.partner)+'</span></div>':'')+'</div>';};
  var cap=function(t){return t.charAt(0).toUpperCase()+t.slice(1);};
  h+=cfTiles;
  var cfr=day.filter(function(o){return cfTotal(o.x)>0;}).sort(function(p,q){return cfTotal(q.x)-cfTotal(p.x);});
  h+=zone('warn','Anomalies confirmées par route',cfr.length?'<div class="grid">'+cfr.map(function(o){var cf=o.x.st.cf; return '<div class="card hascat red" data-route="'+esc(o.r.route)+'" tabindex="0">'+rcat(o.r.route)+'<div class="r1"><div class="name">'+cfTotal(o.x)+' anomalie'+(cfTotal(o.x)>1?'s':'')+' confirmée'+(cfTotal(o.x)>1?'s':'')+'</div></div><div class="r2">'+CF_TYPES.filter(function(t){return cf[t];}).map(function(t){return '<span class="tag u">'+esc(sectionOf(t).title)+' : '+cf[t]+'</span>';}).join('')+(o.r.partner?'<span class="tag">'+esc(o.r.partner)+'</span>':'')+'</div></div>';}).join('')+'</div>':'<div class="empty">Aucune anomalie confirmée ce jour-là.</div>');
  h+=zone('warn','Routes nécessitant une attention',att.length?'<div class="grid">'+att.map(function(o){return carte(o.r,'red',cap(o.x.reasons.map(function(z){return z.l.toLowerCase();}).join(' · ')),'<span class="score s'+(o.x.score>=60?3:o.x.score>=35?2:1)+'">'+o.x.score+'/100</span>',o.x.reasons.map(function(z){return z.d;}).join(' ; '));}).join('')+'</div>':'<div class="empty">Aucune route à signaler.</div>');
  h+=zone('up','Améliorations constatées',good.length?'<div class="grid">'+good.map(function(o){return carte(o.r,'green',cap(o.t),'<span class="tag ok">Mieux</span>','Route '+o.r.route);}).join('')+'</div>':'<div class="empty">Pas d\'amélioration marquante.</div>');
  h+=recurZones(D);
  h+=zone('aim','Actions recommandées',act.length?'<div class="panel"><ul class="actl">'+act.map(function(a){return '<li>'+esc(a)+'</li>';}).join('')+'</ul></div>':'<div class="empty">Rien de particulier à faire.</div>');
  if(dates.length<3) h+='<div class="mu" style="margin-top:8px">'+dates.length+' journée'+(dates.length>1?'s':'')+' enregistrée'+(dates.length>1?'s':'')+' : les alertes de récidive et de dégradation deviennent fiables à partir de 3 journées.</div>';
  h+='</section>';
  var tot=A.dates.map(function(d){return A.avg[d].total;});
  h+='<section class="zone panel"><div class="zh"><h2>PU loupés, toutes routes</h2></div>'+chart(A.dates,tot,'PU loupés par journée')+'</section>';
  var ev=[]; Object.values(A.routes).forEach(function(r){ev=ev.concat(r.events);}); ev=ev.filter(function(e){return e.date<=D;}).sort(function(a,b){return b.date.localeCompare(a.date)||a.route.localeCompare(b.route);}).slice(0,60);
  return h+'<section class="zone panel"><div class="zh"><h2>Historique des statuts</h2></div>'+eventsHTML(ev,true)+'</section>';
}
/* ---------- clients récurrents (NR / FP / faux DB sur plusieurs journées) ---------- */
function lineOut(d,l){
  var t=l.f==='DB'?'DB':'GEO';
  var same=function(m){return C(m.customer)===C(l.c)&&C(m.address)===C(l.ad);};
  return d.a.some(function(a){
    if(!((a.type==='GEO'||a.type==='DB'||a.type==='TW')&&effective(a)==='excused')) return false;
    if(a.type==='TW') return a.checkpoint===l.f&&(a.ref&&l.ref?String(a.ref)===l.ref:same(a));
    return a.type===t&&(a.members||[]).some(function(m){
      if(t==='GEO'&&m.cp&&m.cp!==l.f) return false;
      return (m.ref&&l.ref&&String(m.ref)===l.ref)||same(m);});});
}
/* regroupe les lignes d'un même client (même adresse et nom proche) sur les journées enregistrées jusqu'à D, fenêtre de 30 jours */
function recurrents(D,only){
  var all=[]; (IDX||[]).forEach(function(r){ if(!r.date||r.date>D) return; var d=parseData(r); d.l.forEach(function(l){ if(only&&l.f!==only) return; if(lineOut(d,l)) return; all.push({date:r.date,route:r.route,f:l.f,c:l.c,ad:l.ad}); }); });
  var lim=new Date(D+'T12:00:00'); lim.setDate(lim.getDate()-30); var from=lim.toISOString().slice(0,10);
  all=all.filter(function(x){return x.date>=from;});
  var cl=[];
  all.forEach(function(x){
    var pa=CD.addrParse(x.ad), pn=CD.nameParse(x.c), g=null;
    for(var i=0;i<cl.length&&!g;i++){ var c=cl[i], m=CD.addrMatch(c.pa,pa).ok, shared=false; c.pn.forEach(function(t){if(pn.has(t)) shared=true;});
      if(m&&(shared||C(c.name)===C(x.c))) g=c; }
    if(!g){ g={name:x.c,ad:x.ad,pa:pa,pn:pn,dates:{},routes:{},n:{NR:0,FP:0,DB:0},lines:0}; cl.push(g); }
    g.dates[x.date]=1; g.routes[x.route]=(g.routes[x.route]||0)+1; g.n[x.f]=(g.n[x.f]||0)+1; g.lines++;
    if(x.c.length<g.name.length) g.name=x.c;
  });
  return cl.filter(function(g){return Object.keys(g.dates).length>=2;}).map(function(g){ var ds=Object.keys(g.dates).sort(); return {name:g.name,ad:g.ad,days:ds.length,dates:ds,last:ds[ds.length-1],routes:Object.keys(g.routes).sort(function(a,b){return g.routes[b]-g.routes[a];}),n:g.n,lines:g.lines}; })
    .sort(function(a,b){return b.days-a.days||b.lines-a.lines;}).slice(0,25);
}
function recurTable(list,cols){
  if(!list.length) return '<div class="empty">Aucun client concerné sur les 30 derniers jours enregistrés.</div>';
  return '<div class="tw"><table class="simple"><thead><tr><th>Client</th><th>Adresse</th><th>Jours</th>'+cols.map(function(k){return '<th>'+k+'</th>';}).join('')+'<th>Routes</th><th>Dernier</th></tr></thead><tbody>'+list.map(function(g){
    return '<tr><td>'+esc(g.name)+'</td><td>'+esc(g.ad)+'</td><td><b>'+g.days+'</b></td>'+cols.map(function(k){return '<td>'+(g.n[k]||0)+'</td>';}).join('')+'<td>'+g.routes.slice(0,3).map(function(r){return esc(CD.routeBase(r));}).join(', ')+(g.routes.length>3?' …':'')+'</td><td>'+esc(fdate(g.last))+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function recurZones(D){
  var a=recurrents(D), b=recurrents(D,'DB');
  return '<section class="zone"><div class="zh"><h2>'+bico('warn')+'Clients récurrents (NR · FP · faux DB)</h2></div><div class="mu" style="margin-bottom:8px">Même client sur au moins 2 journées enregistrées, 30 derniers jours. Hors lignes excusées.</div>'+recurTable(a,['NR','FP','DB'])+'</section>'
    +'<section class="zone"><div class="zh"><h2>'+bico('warn')+'Faux DB qui reviennent (à corriger à la source)</h2></div><div class="mu" style="margin-bottom:8px">Clients pour lesquels un faux DB est revenu sur au moins 2 journées : le doublon de réservation vient sans doute de la création des bookings.</div>'+recurTable(b,['DB'])+'</section>';
}
function topMotif(x){ var k=Object.keys(x.motifs).sort(function(a,b){return x.motifs[b]-x.motifs[a];})[0]; return k?k+' (×'+x.motifs[k]+')':'—'; }
/* motifs d'une série de journées (route ou ensemble) : nouveau, en hausse, persistant */
function motifTable(dates,get,D,S,clic,lab){
  var names={}; dates.forEach(function(d){var m=get(d); if(m) Object.keys(m).forEach(function(k){names[k]=1;});});
  var obs=dates.filter(function(d){return d<=D&&get(d);});
  var l=Object.keys(names).map(function(k){
    var f=function(d){var m=get(d); return m?(m[k]||0):null;};
    var c=AN.compare(f,dates,D), prev=obs.filter(function(d){return d<D;}).slice(-10), n=0;
    for(var i=obs.length-1;i>=0&&get(obs[i])[k];i--) n++;
    var tags=[];
    if(c.cur>0&&prev.length&&!prev.some(function(d){return get(d)[k];})) tags.push(['ko','Nouveau']);
    else if(c.cur>0&&c.j1!==null&&c.cur>c.j1) tags.push(['wn','En hausse']);
    else if(c.j1!==null&&c.cur!==null&&c.cur<c.j1) tags.push(['ok','En baisse']);
    if(n>=S.recid) tags.push(['ko','Persiste ('+n+' j)']);
    return {k:k,c:c,tags:tags};
  }).filter(function(o){return o.c.cur>0||o.c.j1>0;}).sort(function(a,b){return (b.c.cur||0)-(a.c.cur||0)||a.k.localeCompare(b.k);});
  if(!l.length) return '<div class="empty">Aucun motif ce jour-là.</div>';
  return '<div class="tw"><table class="simple"><thead><tr><th>'+(lab||'Motif')+'</th><th>Ce jour</th><th>J-1</th><th>Moy. S-1</th><th>Évolution</th></tr></thead><tbody>'+l.map(function(o){return '<tr'+(clic&&selMotif===o.k?' class="sel"':'')+'><td>'+(clic?'<button type="button" class="lk" data-motif="'+esc(o.k)+'">'+esc(o.k)+'</button>':esc(o.k))+'</td><td><b>'+AN.fmt(o.c.cur)+'</b></td><td>'+AN.fmt(o.c.j1)+'</td><td>'+AN.fmt(o.c.s1)+'</td><td>'+o.tags.map(function(t){return '<span class="tag '+TG[t[0]]+'">'+t[1]+'</span>';}).join(' ')+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function routesView(){
  var A=an(), D=anDate;
  var l=Object.values(A.routes).map(function(r){return {r:r,x:r.days[D]&&r.days[D].pu!==null?r.days[D]:null};});
  l.sort(function(p,q){return (q.x?q.x.score:-1)-(p.x?p.x.score:-1)||p.r.route.localeCompare(q.r.route);});
  if(!selRoute||!A.routes[selRoute]) selRoute=l[0]?l[0].r.route:'';
  var h='<div class="split"><section class="zone panel"><div class="zh"><h2>Routes</h2><span class="mu">classées par note de surveillance</span></div><div class="tw"><table class="simple"><thead><tr><th>Route</th><th>Note</th><th>Statut</th><th>PU</th><th title="PU loupés / ramasses du jour (Rapport)">Taux</th><th title="Absents / fermés (Rapport)">NH / CA</th><th>J-1</th><th>S-1</th><th>Confirmées</th><th>Motif principal</th></tr></thead><tbody>';
  l.forEach(function(o){
    var r=o.r, c=AN.compare(function(d){var x=r.days[d]; return x?x.pu:null;},A.dates,D), x=o.x;
    h+='<tr data-route="'+esc(r.route)+'" tabindex="0" class="pick'+(selRoute===r.route?' sel':'')+'"><td><b>'+esc(r.route)+'</b>'+(r.partner||livOf(r.route)?'<div class="mu">'+esc([r.partner,livOf(r.route)].filter(Boolean).join(' · '))+'</div>':'')+'</td><td>'+(x?'<span class="score s'+(x.score>=60?3:x.score>=35?2:1)+'">'+x.score+'</span>':'—')+'</td><td>'+badge(x)+'</td><td><b>'+AN.fmt(c.cur)+'</b></td>'+totTds(x)+'<td>'+delta(c.cur,c.j1)+'</td><td>'+delta(c.cur,c.s1)+'</td><td>'+(x&&cfTotal(x)!==null?(cfTotal(x)?'<span class="tag u">'+cfTotal(x)+'</span>':'0'):'—')+'</td><td>'+esc(x?topMotif(x):'—')+'</td></tr>';
  });
  h+='</tbody></table></div></section>';
  var r=A.routes[selRoute];
  if(r){
    var x=r.days[D], dts=A.dates;
    h+='<section class="zone panel" id="rdet"><div class="zh"><div><h2>'+esc(r.route)+'</h2>'+(r.partner||livOf(r.route)?'<div class="mu">'+esc([r.partner,livOf(r.route)].filter(Boolean).join(' · '))+'</div>':'')+'</div>'+badge(x&&x.pu!==null?x:null)+'</div>';
    if(x&&x.reasons&&x.reasons.length) h+=x.reasons.map(function(z){return '<div class="banner bad">'+esc(z.l)+' — '+esc(z.d)+'</div>';}).join('');
    h+='<h3 class="rh">PU loupés par journée</h3>'+chart(dts,dts.map(function(d){var y=r.days[d];return y?y.pu:null;}),'PU loupés de la route '+r.route);
    h+='<h3 class="rh">Motifs au '+fdate(D)+'</h3>'+motifTable(dts,function(d){var y=r.days[d];return y&&y.pu!==null?y.motifs:null;},D,A.S,false);
    h+='<h3 class="rh">Changements de statut</h3>'+eventsHTML(r.events.filter(function(e){return e.date<=D;}).slice().reverse(),false);
    if(x&&x.st&&x.st.t){ var tt=x.st.t; h+='<h3 class="rh">Totaux du Rapport au '+fdate(D)+'</h3><div class="tb">'+[['Livrés',tt.liv],['En relais',tt.ho],['NH',tt.nh],['CA',tt.ca],['ND',tt.nd],['Ramasses faites',tt.pu],['NR',tt.nr],['FP',tt.fp],['DB',tt.db]].map(function(z){return '<span class="tag'+(z[1]&&/^(NH|CA|ND|NR|FP)$/.test(z[0])?' wn':'')+'">'+z[0]+' : '+z[1]+'</span>';}).join('')+'</div>'; }
    h+='<h3 class="rh">Autres anomalies au '+fdate(D)+'</h3><div class="tb">'+(x&&x.st.an?SECTIONS.map(function(s){var n=x.st.an[s.type]||0, cf=x.st.cf?(x.st.cf[s.type]||0):0; return '<span class="tag '+TG[n?'wn':'nt']+'">'+esc(s.title)+' : '+n+(cf?' · '+cf+' confirmée'+(cf>1?'s':''):'')+'</span>';}).join(''):'<span class="mu">pas de données</span>')+'</div></section>';
  }
  return h+'</div>'+partnerTable(D);
}
function totTds(x){
  if(!x) return '<td>—</td><td>—</td>';
  return '<td>'+(x.rate!==null&&x.rate!==undefined?AN.fmt(x.rate)+' %<div class="mu">'+x.vol+' ramasse'+(x.vol>1?'s':'')+'</div>':'—')+'</td><td>'+(x.nh!==null||x.ca!==null?(x.nh||0)+' / '+(x.ca||0):'—')+'</td>';
}
/* totaux du Rapport par sous-traitant (livreurs DHL ensemble), pour Perf dialog */
var PCOLS=[['routes','Routes'],['liv','Livrés'],['ho','En relais'],['nh','NH'],['ca','CA'],['nd','ND'],['pu','Ramasses'],['nr','NR'],['fp','FP'],['db','DB'],['miss','PU loupés'],['cf','Anomalies confirmées']];
function partnerRows(D){
  var g={}, o=[];
  (IDX||[]).forEach(function(r){
    if(r.date!==D) return;
    var st={}; try{ st=typeof r.stats==='string'?JSON.parse(r.stats||'{}'):(r.stats||{}); }catch(e){ st={}; }
    var k=r.kind==='L'?'Livreurs DHL':(r.partenaire||'Sans sous-traitant');
    var x=g[k]; if(!x){ x=g[k]={n:k,routes:0,tot:0,miss:0,cf:0,liv:0,ho:0,nh:0,ca:0,nd:0,pu:0,nr:0,fp:0,db:0}; o.push(x); }
    x.routes++;
    if(st.t){ x.tot++; ['liv','ho','nh','ca','nd','pu','nr','fp','db'].forEach(function(f){ x[f]+=+st.t[f]||0; }); }
    if(st.pu!==null&&st.pu!==undefined) x.miss+=+st.pu||0;
    if(st.cf) Object.keys(st.cf).forEach(function(t){ x.cf+=+st.cf[t]||0; });
  });
  return o.sort(function(a,b){ return (a.n==='Livreurs DHL')-(b.n==='Livreurs DHL')||b.routes-a.routes||a.n.localeCompare(b.n); });
}
function partnerTable(D){
  var o=partnerRows(D); if(!o.length) return '';
  var tot=o.some(function(x){return x.tot;});
  var h='<section class="zone panel"><div class="zh"><h2>Par sous-traitant au '+fdate(D)+'</h2><div class="tb"><button type="button" class="s" id="pcopy" title="Copier le tableau pour Perf dialog">Copier</button></div></div>';
  if(!tot) h+='<div class="mu" style="margin-bottom:6px">Les totaux du Rapport (livrés, relais, NH, CA, ramasses) s\'affichent pour les journées enregistrées avec le Rapport de Debrief, à partir de la v4.293.</div>';
  h+='<div class="tw"><table class="simple"><thead><tr><th>Sous-traitant</th>'+PCOLS.map(function(c){return '<th>'+c[1]+'</th>';}).join('')+'</tr></thead><tbody>'+
    o.map(function(x){ return '<tr><td><b>'+esc(x.n)+'</b></td>'+PCOLS.map(function(c){ var v=x[c[0]]; var noT=!x.tot&&/^(liv|ho|nh|ca|nd|pu|nr|fp|db)$/.test(c[0]); return '<td>'+(noT?'—':v)+'</td>'; }).join('')+'</tr>'; }).join('')+'</tbody></table></div></section>';
  return h;
}
function copyPartners(){
  var o=partnerRows(anDate); if(!o.length) return;
  var t=['Sous-traitant'].concat(PCOLS.map(function(c){return c[1];})).join('\t')+'\n'+o.map(function(x){ return [x.n].concat(PCOLS.map(function(c){ return !x.tot&&/^(liv|ho|nh|ca|nd|pu|nr|fp|db)$/.test(c[0])?'':x[c[0]]; })).join('\t'); }).join('\n');
  (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){ toast('Tableau copié : colle-le dans Perf dialog ou Excel'); },function(){ toast('Copie impossible sur cet appareil'); });
}
function motifsView(){
  var A=an(), D=anDate;
  var total=function(d){ var out=null, who={}; Object.values(A.routes).forEach(function(r){var x=r.days[d]; if(!x||x.pu===null) return; out=out||{}; Object.keys(x.motifs).forEach(function(k){out[k]=(out[k]||0)+x.motifs[k];});}); return out; };
  var cache={}, get=function(d){return d in cache?cache[d]:(cache[d]=total(d));};
  var h='<div class="split"><section class="zone panel"><div class="zh"><h2>Motifs, toutes routes</h2></div>'+motifTable(A.dates,get,D,A.S,true)+'</section><section class="zone panel"><div class="zh"><h2>'+esc(selMotif||'Courbe d\'un motif')+'</h2></div>';
  if(selMotif){
    h+=chart(A.dates,A.dates.map(function(d){var m=get(d);return m?(m[selMotif]||0):null;}),'Évolution du motif '+selMotif);
    var rs=Object.values(A.routes).map(function(r){var x=r.days[D];return {r:r.route,n:x&&x.pu!==null?(x.motifs[selMotif]||0):0};}).filter(function(o){return o.n;}).sort(function(a,b){return b.n-a.n;});
    h+='<h3 class="rh">Routes concernées le '+fdate(D)+'</h3>'+(rs.length?'<div class="tb">'+rs.map(function(o){return '<button type="button" class="s" data-route="'+esc(o.r)+'">'+esc(o.r)+' ×'+o.n+'</button>';}).join('')+'</div>':'<div class="empty">Aucune.</div>');
  } else h+='<div class="empty">Clique sur un motif pour voir sa courbe et les routes concernées.</div>';
  h+='</section></div>';
  var cfTot=function(d){ var out=null; Object.values(A.routes).forEach(function(r){var x=r.days[d]; if(!x||x.pu===null||!x.st.cf) return; out=out||{}; CF_TYPES.forEach(function(t){ if(x.st.cf[t]) out[sectionOf(t).title]=(out[sectionOf(t).title]||0)+x.st.cf[t]; }); }); return out; };
  var cc={}, getCf=function(d){return d in cc?cc[d]:(cc[d]=cfTot(d));};
  return h+'<section class="zone panel"><div class="zh"><h2>Anomalies confirmées, toutes routes</h2></div>'+motifTable(A.dates,getCf,D,A.S,false,'Anomalie')+'</section>';
}
var SLAB=[['hautMin','Taux élevé : minimum de PU loupés sur la journée'],['hautRatio','Taux élevé : combien de fois la moyenne des routes'],['recid','Récidive : même motif tant de jours saisis de suite'],['degr','Dégradation : PU loupés en plus par rapport à la moyenne récente'],['base','Dégradation : nombre de journées de cette moyenne récente'],['amel','Amélioration : baisse moyenne de PU loupés'],['rechute','Retour en surveillance = récidive s\'il revient avant tant de journées']];
var HSEUILS={pauseMin:29};
var HLAB=[['pauseMin','Pause trop courte : moins de (min), pour au moins 6 h de présence']];
function horS(){ var o={}; Object.keys(HSEUILS).forEach(function(k){ o[k]=SET&&SET[k]>0?+SET[k]:HSEUILS[k]; }); if(o.pauseMin===30) o.pauseMin=29; return o; }
function setView(){
  var S=Object.assign({},AN.SEUILS,HSEUILS,SET,{pauseMin:horS().pauseMin});
  var h='<section class="zone panel"><div class="zh"><h2>Seuils des alertes</h2><div class="tb"><button type="button" class="s" id="sdef">Valeurs de départ</button><button type="button" class="p" id="ssave">Enregistrer les seuils</button></div></div><div class="seuils">'+SLAB.map(function(s){return '<label><span>'+esc(s[1])+'</span><input type="number" min="1" step="'+(s[0]==='hautRatio'?'0.5':'1')+'" data-seuil="'+s[0]+'" value="'+esc(S[s[0]])+'"></label>';}).join('')+'</div></section>';
  h+='<section class="zone panel"><div class="zh"><h2>Pauses</h2><span class="mu">s\'appliquent à la prochaine analyse des fichiers</span></div><div class="seuils">'+HLAB.map(function(s){return '<label><span>'+esc(s[1])+'</span><input type="number" min="1" step="1" data-seuil="'+s[0]+'" value="'+esc(S[s[0]])+'"></label>';}).join('')+'</div></section>';
  h+='<section class="zone panel"><div class="zh"><h2>Note de surveillance (sur 100)</h2></div><ul class="expl"><li>Niveau de PU loupés sur les dernières journées : jusqu\'à 35 points</li><li>Fréquence des journées avec PU loupés : jusqu\'à 20 points</li><li>Récurrence d\'un même motif : jusqu\'à 25 points</li><li>Dégradation récente : jusqu\'à 20 points</li><li>Amélioration en cours : 15 points en moins</li></ul><div class="mu">Une journée sans données n\'est jamais comptée comme zéro. Les journées sont conservées 6 mois.</div></section>';
  return h;
}

/* ---------- événements ---------- */
function onClick(e){
  var t=e.target;
  if(t.closest('a.hl')||t.closest('a[target="_blank"]')) return;
  if(t.closest('#moreBtn')){menuOn=!menuOn; var mm=t.closest('.dbf-more'); mm.classList.toggle('on',menuOn); t.closest('#moreBtn').setAttribute('aria-expanded',menuOn); return;}
  if(menuOn){ menuOn=false; var mo0=root.querySelector('.dbf-more'); if(mo0) mo0.classList.remove('on'); }
  var tb=t.closest('[data-tab]'); if(tb){tab=tb.getAttribute('data-tab'); render(); return;}
  if(t.closest('#retry')){loadIndex();return;}
  if(t.closest('#pick')){$('#file').click();return;}
  if(t.closest('#reset')){files=[];errs=[];showFiles=true;run();return;}
  if(t.closest('#closeFiles')){showFiles=false;render();return;}
  if(t.closest('#filesBtn')){showFiles=!showFiles;view='work';render();return;}
  if(t.closest('#saveBtn')){openSave();return;}
  if(t.closest('#rulesBtn')){openRules();return;}
  if(t.closest('#resetBtn')){resetImport();return;}
  if(t.closest('#delDay')){delDay();return;}
  var vw=t.closest('[data-view]'); if(vw){view=vw.getAttribute('data-view'); menuOn=false; render(); return;}
  if(t.closest('#xlsBtn')){downloadXlsx();return;}
  if(t.closest('#sdef')){SET={};render();return;}
  if(t.closest('#pcopy')){copyPartners();return;}
  if(t.closest('#ssave')){
    var o={}; root.querySelectorAll('[data-seuil]').forEach(function(i){var v=parseFloat(i.value); if(v>0) o[i.getAttribute('data-seuil')]=v;});
    SET=o; if(mode!=='day'&&files.length) run(); render(); FX.on('mod','#main .dbf .seuils');
    enqueue(function(){ return api('dbf_cfg_save',{cle:'seuils',valeur:o}).then(function(){toast('Seuils enregistrés');}); }, null, 'dbf'); return;
  }
  var mo=t.closest('[data-motif]'); if(mo){selMotif=mo.getAttribute('data-motif');render();return;}
  var ro=t.closest('[data-route]'); if(ro){selRoute=ro.getAttribute('data-route');tab='routes';render(); var d=$('#rdet'); if(d&&(!t.closest('tr.pick')||host.clientWidth<980)) d.scrollIntoView({block:'nearest'});return;}
  var rcp=t.closest('[data-rcp]'); if(rcp){ copyPiece(rcp,rcp.getAttribute('data-rkey'),+rcp.getAttribute('data-rcp')); return; }
  var ra=t.closest('[data-ract]'); if(ra){var k=ra.getAttribute('data-rkey'), ac=ra.getAttribute('data-ract'); if(ac==='show'){repTab=k;render();} else if(ac==='copy') copyReport(ra,k); else pdfReport(ra,k); return;}
  var tw=t.closest('[data-tw]'); if(tw){twTol=+tw.getAttribute('data-tw');render();return;}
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
  Promise.all(arr.map(function(f){return readFile(f).then(function(x){got.push(x);}).catch(function(err){bad.push(f.name+' : '+err.message);});}))
   .then(function(){
     patiente(false);
     var lbs=got.filter(function(x){return x.kind==='LB';}), oth=got.filter(function(x){return x.kind!=='LB';});
     if(lbs.length) saveLivreurs(lbs[lbs.length-1]);
     if(!oth.length&&!bad.length){ render(); return; }
     if(mode==='day') leaveDay();
     tab='anom'; oth.forEach(function(x){files.push(x);}); errs=bad; showFiles=true; run(); if(result) FX.on('add',CUBES);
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
function closeAll(){ if(layer) ['#overlay','#overlayNote','#overlayRules','#overlaySave'].forEach(function(s){$(s).classList.remove('on');}); cur=null; }
function fen(id,titre,corps,cls,sub){ return '<div class="modal dbfm" id="'+id+'"><div class="sheet '+(cls||'')+'" role="dialog" aria-modal="true"><div class="sh"><div class="tt"><h3'+titre+'</h3>'+(sub||'')+'</div><button class="ico sm" type="button" data-x title="Fermer" aria-label="Fermer">'+IC.close+'</button></div>'+corps+'</div></div>'; }
function build(){
  var st=document.createElement('style'); st.id='dbfCss'; st.textContent=CSS; document.head.appendChild(st);
  host=document.createElement('div'); host.className='dbfhost dbf';
  host.innerHTML='<div id="dbfTools" class="dbf-tools"></div><div class="stk"><div id="dbfBar"></div></div><div id="dbfMain"></div>'; root=host;
  lhost=document.createElement('div'); lhost.id='dbfLayer';
  lhost.innerHTML=
    fen('overlay',' id="m-title">Anomalie','<div class="mgrid"><div><dl id="m-dl" class="det"></dl><div id="m-extra"></div><label for="m-comment">Commentaire</label><textarea id="m-comment" placeholder="Ex : client prévenu par SMS, adresse correcte…"></textarea></div><aside id="m-notes" hidden></aside></div><div class="cma" id="m-actions"></div>','wide','<div class="sub" id="m-sub"></div>')+
    fen('overlayNote',' id="n-title">Route Notes','<div id="n-body" style="margin-top:8px"></div>','','<div class="sub" id="n-sub"></div>')+
    fen('overlayRules','>Clients toujours excusés','<div id="r-body" style="margin-top:8px"></div>')+
    fen('overlaySave','>Enregistrer la journée','<div id="s-body"></div>');
  /* avant les fenêtres de Watson : la confirmation et le calendrier passent par-dessus les nôtres */
  var ref=document.getElementById('mDet'); ref.parentNode.insertBefore(lhost,ref); layer=lhost;
  var r=host, l=lhost;
  r.addEventListener('click',onClick);
  r.addEventListener('change',function(e){
    var t=e.target;
    if(t.hasAttribute&&t.hasAttribute('data-rsel')){ repSel[t.getAttribute('data-rsel')]=t.checked; selSave(); render(); return; }
    if(t.id==='file'){ if(t.files.length) addFiles(t.files); t.value=''; return; }
    if(t.id==='daySel'){ if(t.value) openDay(t.value); else { leaveDay(); render(); } return; }
    if(t.id==='anSel'){ anDate=t.value; render(); return; }
    var fid=t.getAttribute('data-fid');
    if(fid){ var f=files.filter(function(x){return x.id===+fid;})[0]; if(f){f.kind=t.value; run();} }
  });
  r.addEventListener('keydown',function(e){var row=e.target.closest&&e.target.closest('tr[data-route],[data-id]'); if(row&&!(e.target.closest('button'))&&(e.key==='Enter'||e.key===' ')){e.preventDefault(); if(row.hasAttribute('data-id')) openModal(row.getAttribute('data-id')); else row.click();}});
  var over=function(e,on){var d=e.target.closest&&e.target.closest('#drop'); if(d) d.classList.toggle('over',on);};
  r.addEventListener('dragenter',function(e){over(e,true);}); r.addEventListener('dragleave',function(e){over(e,false);});
  r.addEventListener('dragover',function(e){e.preventDefault(); over(e,true);});
  r.addEventListener('drop',function(e){e.preventDefault(); over(e,false); if(tab==='anom'&&e.dataTransfer&&e.dataTransfer.files.length) addFiles(e.dataTransfer.files);});
  l.addEventListener('input',function(e){ if(e.target.id==='s-date') saveWarn(); });
  l.addEventListener('change',function(e){ if(e.target.id==='s-date') saveWarn(); });
  l.addEventListener('mousedown',function(e){ if(!e.target.classList.contains('modal')) return; if(e.target.id==='overlay') closeModal(true); else e.target.classList.remove('on'); });
  l.addEventListener('click',function(e){
    var t=e.target.closest('button'); if(!t) return;
    var m=t.closest('.modal'), id=t.id;
    if(t.hasAttribute('data-x')||id==='s-no'){ if(m.id==='overlay') closeModal(true); else m.classList.remove('on'); return; }
    if(id==='s-go'){doSave();return;}
    var u=t.getAttribute('data-unrule'); if(u){ FX.out('del',t.closest('.rrow')); delete rules[u]; saveRules(); openRules(); render(); return; }
    if(!cur) return;
    var a=cur; lastA=a;
    if(id==='m-exc') decide(a,'excused');
    else if(id==='m-chk') decide(a,'check');
    else if(id==='m-conf') decide(a,'confirmed');
    else if(id==='m-reset') decide(a,(hasRule(a)||a.autoExc)?'todo':null);
    else if(id==='m-always') decide(a,null,'rule');
    else if(id==='m-unrule') decide(a,null,'unrule');
  });
  document.addEventListener('keydown',function(e){ if(e.key!=='Escape'||e.cancelBubble||!layer.querySelector('.modal.on')||document.querySelector('#mAsk.on,#mDp.on')) return; e.stopPropagation(); if($('#overlay').classList.contains('on')) closeModal(true); closeAll(); },true);
}
function useIdx(x){ IDX=x.rows||[]; SET=(x.cfg&&x.cfg.seuils)||{}; rules=(x.cfg&&x.cfg.regles)||{}; if(x.cfg&&x.cfg.livreurs) setLiv(x.cfg.livreurs); }
function loadIndex(){
  if(idxBusy) return; idxBusy=true; render();   /* v4.326 : écran squelette à la place du voile d'attente */
  api('dbf_index').then(function(x){ useIdx(x); idxBusy=false; render(); },function(e){ idxBusy=false; render(); toast(e.message||'Chargement impossible'); });
}
function mount(box){
  if(!host) build();
  if(box.firstChild!==host){ box.innerHTML=''; box.appendChild(host); }
  closeAll();
  /* v4.299 : à la première ouverture, on affiche tout de suite la copie locale du poste, puis la version du serveur si elle a changé */
  if(IDX===null){ var pk=null; try{ pk=window.lcPeek&&window.lcPeek('dbf_index',{}); }catch(e){} if(pk&&pk.rows) useIdx(pk); }
  if(IDX===null) loadIndex(); else { render(); api('dbf_index').then(function(x){ if(x&&x._same) return; useIdx(x); if(!layer||!layer.querySelector('.modal.on')) render(); }).catch(function(){}); }
}
function leave(){ if(layer){ if(mode==='day') flushDay(); closeAll(); } }
return {mount:mount, leave:leave, _:{addFiles:function(l){addFiles(l);}, entries:function(list){list.forEach(function(x){x.id=++uid;files.push(x);}); tab='anom'; run();}, collect:collect, stats:stats, merge:merge}};

})();
