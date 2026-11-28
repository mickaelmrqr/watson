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

  /* ---- 1. Faux Duplicate Booking ---- */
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
          const sh = nameShared(n2, p.n2);
          if (sh >= 1) { matches.push({ src: k, customer: p.r.customer, address: p.r.address, route: p.r.route }); break; }
        }
      }
      out.push({ row, matches });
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

  /* ---- Analyse complète ---- */
  // data: { NR, DB, FP : objets[] ; DLV (livraisons completed), PCK (ramasses completed, optionnel) ; notes : [] }
  function analyse(data, opts) {
    opts = opts || {};
    const anomalies = []; let seq = 0;
    const add = (type, o) => anomalies.push(Object.assign({ id: type + '|' + (++seq), type }, o));

    const dec = v => String(v == null ? '' : v).replace(/&apos;|&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const norm = (rows, cp) => (rows || []).filter(r => String(r['Shipper'] || r['Customer'] || r['Address'] || '').trim()).map(r => ({ route: r['Route ID'], customer: dec(r['Shipper'] || r['Customer'] || ''), address: dec(r['Address'] || ''),
      hwb: r['HWB'] || idOf(r['Instruction'], r['Remark']).hwb || idOf(r['Instruction'], r['Remark']).jd || '', ref: r['Bkg Ref'] || '', cp: cp || r['Event'] || r['Chkpt'] || '', remark: r['Remark'], phone: String(r['Phone'] == null ? '' : r['Phone']).trim(), tw: String(r['TW Diff'] == null ? '' : r['TW Diff']).trim() }));
    const NR = norm(data.NR, 'NR'), FP = norm(data.FP, 'FP'), DB = norm(data.DB, 'DB');
    const DLV = norm(data.DLV, 'OK'), PCK = norm(data.PCK, 'OK');

    // 1. Faux DB
    const res = checkDB(DB, { NR, FP, OK: PCK });
    let dbFaux = 0;
    for (const { row, matches } of res) {
      if (matches.length) continue;
      dbFaux++;
      add('DB', { route: row.route, customer: row.customer, address: row.address, bordereau: row.hwb || '', hwbs: row.hwb ? [row.hwb] : [], ref: row.ref, members: [{ customer: row.customer, address: row.address, hwb: row.hwb || '', ref: row.ref || '' }], checkpoint: 'DB', comment: 'Faux DB' });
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
        const g = out.find(x => x.route === a.route && (!opts.sig || x.signataire === a.signataire) && (
          (addrMatch(x._pa, a._pa).ok && (clean(x.customer) === clean(a.customer) || nameShared(x._n, a._n) >= 1)) ||
          (opts.sameName && clean(x.customer) === clean(a.customer))));
        if (!g) { a.names = [a.customer]; a.merged = 1; out.push(a); continue; }
        absorbed.add(a.id); g.merged++;
        if (!g.names.some(n => clean(n) === clean(a.customer))) g.names.push(a.customer);
        if (a.customer.length < g.customer.length) { g.customer = a.customer; g._n = a._n; }
        g.count = (g.count || 1) + (a.count || 1);
        g.members = (g.members || []).concat(a.members || []);
        for (const h of a.hwbs || []) if (!g.hwbs.includes(h)) g.hwbs.push(h);
        if (type === 'SIGN' || type === 'AUTH') g.bordereau = g.hwbs.join(', ');
        if (a.cpc) for (const c of Object.keys(a.cpc)) g.cpc[c] = (g.cpc[c] || 0) + a.cpc[c];
      }
      for (let i = anomalies.length - 1; i >= 0; i--) if (absorbed.has(anomalies[i].id)) anomalies.splice(i, 1);
      out.forEach(a => { delete a._pa; delete a._n; });
    };
    mergeType('DB', {}); mergeType('SIGN', { sig: true }); mergeType('AUTH', { sig: true }); mergeType('GEO', { sameName: true });
    anomalies.filter(a => a.type === 'GEO').forEach(a => { a.checkpoint = Object.keys(a.cpc).join(' / '); a.cpsText = Object.keys(a.cpc).map(c => c + (a.cpc[c] > 1 ? ' ×' + a.cpc[c] : '')).join(' · '); });
    anomalies.forEach(a => { a.routeLabel = a.routes ? [...new Set(a.routes.map(routeBase))].join(', ') : routeBase(a.route); });
    const notes = (data.notes || []).map(n => Object.assign({}, n, { routeLabel: routeBase(n.route) }));
    return { anomalies, notes, stats: { NR: NR.length, DB: DB.length, FP: FP.length, DLV: DLV.length, PCK: PCK.length, dbFaux, dbTrue: DB.length - dbFaux }, dbDetail: res };
  }

  return { analyse, toObjects, parseNotes, parsePartners, parseMeta, authIssue, addrParse, addrMatch, nameParse, signerIssue, routeBase, routeSuffix, clean };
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
const CSS = "\n/* Charte reprise du Brief Debrief : bandeau jaune \u00e0 filet rouge, Barlow, cartes \u00e0 filet haut \u00e9pais, pastilles arrondies. */\n:host{box-sizing:border-box;\n--card:var(--panel);--tx:var(--ink);--mu:var(--mut);--bd:var(--line);--ac:#d40511;--hd:rgb(var(--mc));\n--ok:#14783f;--wn:#a15c00;--ko:#c4141d;--okb:#e2f3e8;--wnb:#fdefd2;--kob:#fde3e4;--gk:#fde4e4;--gkc:#d40511;color-scheme:light}\n:host(.dk){--ac:#ff5a62;\n--ok:#5dd08c;--wn:#f0b44c;--ko:#ff7078;--okb:#16301f;--wnb:#35290f;--kob:#3a1618;--gk:#33191b;--gkc:#ff5a62;color-scheme:dark}\n*{box-sizing:border-box}\n:host{display:block;color:var(--tx);font:inherit;line-height:1.45;text-align:left}\n.stk{position:sticky;top:0;z-index:5}\n#bar .rf{font-size:12px;padding:0 10px;min-height:24px}\n#bar .tb{gap:5px}\n#bar:not(:empty){background:var(--bg);border-bottom:1px solid var(--bd);padding:8px 14px;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;box-shadow:0 4px 10px rgba(0,0,0,.06)}\n#main{width:100%;display:flex;flex-direction:column;gap:12px;padding-bottom:6px}\nh2{margin:0;font-size:21px;font-weight:700;display:flex;align-items:center;gap:10px}\n.u{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px}\n.mu{color:var(--mu);font-size:13px}\n.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}\n.ico{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;background:rgba(var(--mc),.18);color:var(--tx)}\n.ico svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}\n\n.zone{background:var(--card);border:1px solid var(--bd);border-top:4px solid rgb(var(--mc));border-radius:12px;padding:14px;scroll-margin-top:120px}\n.zh{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;margin-bottom:8px}\n.rf{font:inherit;font-size:13px;font-weight:600;color:var(--tx);background:transparent;border:1.5px solid var(--tx);border-radius:99px;padding:3px 14px;cursor:pointer;min-height:30px;text-decoration:none;display:inline-flex;align-items:center}\n.rf.pri{background:rgb(var(--mc));color:#1a1a1a;border-color:#1a1a1a}\n.rf:focus-visible,[tabindex]:focus-visible,select:focus-visible,textarea:focus-visible,.cube:focus-visible{outline:3px solid var(--ac);outline-offset:2px}\n.rf[hidden]{display:none}\n.tb{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n.ml{margin-left:auto}\n\n/* cubes fix\u00e9s en haut : couleur selon la quantit\u00e9 */\n.cubes{display:flex;flex-wrap:nowrap;gap:8px;flex:1 1 100%;width:100%}\n.cube{font:inherit;color:var(--tx);cursor:pointer;flex:1 1 0;min-width:0;max-width:none;border-radius:12px;border:1px solid var(--bd);border-top:6px solid var(--c);background:var(--cb);background:linear-gradient(160deg,var(--cb) 0%,color-mix(in srgb,var(--c) 32%,var(--cb)) 100%);padding:4px 12px 6px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:0;text-align:center}\n.cube .n{margin-top:auto;font-size:34px;font-weight:700;line-height:1.05;color:var(--c);font-variant-numeric:tabular-nums}\n.cube .l{overflow-wrap:anywhere;font-size:clamp(11px,1.15vw,15px);font-weight:700;line-height:1.15}\n.cube.ok{--c:var(--ok);--cb:var(--okb)}.cube.wn{--c:var(--wn);--cb:var(--wnb)}.cube.ko{--c:var(--gkc);--cb:var(--gk)}.cube.nt{--c:var(--tx);--cb:var(--card)}\n.cube:hover{filter:brightness(.97)}\n.seg{display:inline-flex;gap:6px;align-items:center}\n\n/* import */\n.drop{border:2px dashed var(--bd);border-radius:10px;padding:14px;display:flex;flex-wrap:wrap;gap:10px 20px;align-items:center;justify-content:space-between;background:var(--bg)}\n.drop.over{border-color:var(--tx);background:var(--card)}\n.drop p{margin:0}\n.checklist{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;margin:12px 0 0;padding:0;list-style:none}\n.checklist li{display:flex;gap:8px;align-items:center;padding:7px 10px;border:1px solid var(--bd);border-radius:8px;font-size:14px}\n.chk{width:20px;height:20px;flex:none}\n.dot{width:10px;height:10px;border-radius:50%;background:var(--bd);flex:none}\n.checklist li.on .dot{background:var(--ok)}\n.filelist{display:flex;flex-direction:column;gap:6px;margin:12px 0 0;padding:0;list-style:none}\n.filelist li{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:14px}\n.filelist .fn{flex:1 1 280px;min-width:0;overflow-wrap:anywhere}\nselect{font:inherit;font-size:14px;padding:4px 8px;border-radius:8px;border:1px solid var(--bd);background:var(--card);color:var(--tx);min-height:32px}\n.banner{padding:10px 14px;border-radius:10px;background:var(--wnb);color:var(--wn);font-size:14.5px;font-weight:600}\n.banner.bad{background:var(--kob);color:var(--ko)}\n\n/* pastilles */\n.b{display:inline-block;font-size:12.5px;font-weight:600;padding:1px 9px;border-radius:99px;white-space:nowrap}\n.b.ok{background:var(--okb);color:var(--ok)}.b.wn{background:var(--wnb);color:var(--wn)}.b.ko{background:var(--kob);color:var(--ko)}\n.b.nt{background:var(--bg);color:var(--mu);border:1px solid var(--bd)}\n.b.cp{background:var(--bg);color:var(--tx);border:1px solid var(--bd);font-family:ui-monospace,Menlo,Consolas,monospace}\n\n/* tableaux */\n.tw{overflow-x:auto}\ntable{border-collapse:collapse;width:100%;font-size:14.5px}\nth{text-align:left;font-weight:600;font-size:13px;color:var(--mu);padding:8px 10px;border-bottom:2px solid var(--bd);white-space:nowrap}\ntd{padding:8px 10px;border-bottom:1px solid var(--bd);vertical-align:top}\ntbody tr[data-id]{cursor:pointer}\ntbody tr[data-id]:hover{background:var(--bg)}\ntd.route{font-weight:700;white-space:nowrap}\ntd.addr{min-width:200px}\ntd.bord{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;min-width:110px;overflow-wrap:anywhere}\ntd.cmt{min-width:160px}\ntr.excused td{background:var(--okb)}\n.why{font-weight:600}\n.sig{font-weight:700;min-width:150px;overflow-wrap:break-word}\ntd.why{min-width:150px}\n.usernote{padding:3px 8px;border-left:3px solid #d40511;color:#c4141d;font-weight:600;background:var(--bg);border-radius:0 6px 6px 0;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}\n.empty{padding:10px 2px;color:var(--mu)}\n.partial{margin:0 0 8px;padding:6px 10px;border-radius:8px;background:var(--wnb);color:var(--wn);font-size:13.5px;font-weight:600}\n\n/* cases par route */\n.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-items:start}\n.rcard{border:1px solid var(--bd);border-top:6px solid rgb(var(--mc));border-radius:12px;padding:12px;background:var(--card);background:color-mix(in srgb,rgb(var(--mc)) 6%,var(--card));display:flex;flex-direction:column;gap:8px}\n.rch{display:flex;justify-content:space-between;align-items:center;font-size:20px}\n.rn{padding-top:8px;border-top:1px solid var(--bd);overflow-wrap:anywhere}\n.rn:first-of-type{border-top:0;padding-top:0}\n.arow{padding:8px 10px;border:1px solid var(--bd);border-radius:10px;display:flex;flex-direction:column;gap:3px;cursor:pointer;background:var(--bg);overflow-wrap:anywhere}\n.arow:hover{border-color:var(--tx)}\n.arow.excused{background:var(--okb);border-color:var(--ok)}\n.a1{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}\n\n/* fen\u00eatres */\n.md{position:fixed;inset:0;z-index:50;display:none;align-items:flex-start;justify-content:center;padding:5vh 16px;overflow:auto;background:rgba(0,0,0,.55)}\n.md.on{display:flex}\n.mb{position:relative;background:var(--card);border-top:6px solid var(--tx);border-radius:12px;padding:18px;width:min(720px,100%)}\n.mb.wide{width:min(900px,100%)}\n.mb h2{margin:0 36px 10px 0;font-size:22px}\n.mx{position:absolute;top:10px;right:12px;font:inherit;font-size:26px;line-height:1;background:none;border:0;color:var(--mu);cursor:pointer;padding:2px 8px}\ndl{margin:0 0 12px;display:grid;grid-template-columns:110px 1fr;gap:6px 12px;font-size:15px}\ndt{color:var(--mu)}dd{margin:0;overflow-wrap:anywhere}\nlabel.lbl{font-size:14px;font-weight:600;display:block;margin-bottom:4px}\ntextarea{width:100%;min-height:84px;font:inherit;padding:8px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--bg);color:var(--tx);resize:vertical}\n.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;justify-content:flex-end}\n.rrow{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid var(--bd)}\n.rrow:first-of-type{border-top:0}\n.mailprev{border:1px solid var(--bd);border-radius:8px;padding:10px;background:#fff;color:#1a1a1a;max-height:320px;overflow:auto;margin:8px 0}\n.step{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}\n.step .n{width:24px;height:24px;border-radius:50%;background:#1a1a1a;color:#ffcc00;display:grid;place-items:center;font-weight:700;font-size:13px;flex:none}\n.status{font-size:13.5px;font-weight:600;margin-top:8px}\n@media (max-width:560px){dl{grid-template-columns:1fr}dt{margin-top:4px}}\n\n/* rapport */\n.rep{display:flex;flex-direction:column;gap:12px}\n.rep .rt{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline;justify-content:space-between}\n.rep h1{margin:0;font-size:26px;font-weight:700}\n#loading{position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}\n#loading.on{display:flex}\n.ld{background:var(--card);border-top:6px solid #ffcc00;border-radius:14px;padding:26px 40px;display:flex;flex-direction:column;align-items:center;gap:12px;font-weight:700;font-size:20px;box-shadow:0 10px 30px rgba(0,0,0,.3)}\n.spin{width:46px;height:46px;border-radius:50%;border:5px solid var(--bd);border-top-color:#d40511;animation:sp 0.9s linear infinite}\n@keyframes sp{to{transform:rotate(360deg)}}\n#overlay .mb{border-top:0;border-radius:18px;padding:0;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.35)}\n#overlay .mb>h2{margin:0;padding:16px 56px 14px 20px;background:linear-gradient(135deg,#ffcc00 0%,#ffdf5c 100%);border-bottom:3px solid #d40511;font-size:21px;color:#1a1a1a}\n#overlay .mb>h2 .ico{width:34px;height:34px;border-radius:10px}\n#overlay .mx{top:12px;color:#1a1a1a}\n#overlay .mgrid{padding:16px 20px 0}\n#overlay .actions{margin:0;padding:14px 20px 16px;border-top:1px solid var(--bd);background:var(--bg)}\n.kvs{display:flex;flex-direction:column;margin-bottom:14px}\n.kv{display:grid;grid-template-columns:128px minmax(0,1fr);gap:12px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--bd)}\n.kv:last-child{border-bottom:0}\n.kv>span{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--mu)}\n.kv>b{font-size:16px;font-weight:600;overflow-wrap:anywhere}\n.chip{display:inline-block;background:rgb(var(--mc));color:#1a1a1a;border-radius:8px;padding:1px 10px;font-weight:700}\n.nside{background:linear-gradient(160deg,var(--bg),color-mix(in srgb,#ffcc00 12%,var(--bg)));border:1px solid var(--bd);border-radius:14px;padding:12px;align-self:start}\n#overlay label.lbl{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--mu)}\n#overlay textarea{border-radius:12px;border:1.5px solid var(--bd);background:var(--card);min-height:90px}\n#overlay textarea:focus{outline:none;border-color:#d40511;box-shadow:0 0 0 3px rgba(212,5,17,.15)}\n#m-comment:not(:placeholder-shown){color:#c4141d;font-weight:600;border-left:4px solid #d40511}\n@media (max-width:560px){.kv{grid-template-columns:1fr;gap:2px}}\n.hb{margin-left:auto;display:flex;gap:8px;align-items:center}\n.ib{position:relative;min-width:36px;height:36px;padding:0 8px;border-radius:12px;background:#1a1a1a;color:#ffcc00;border:0;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;font:inherit;font-weight:700;font-size:13px}\n.ib[hidden]{display:none}\n.ib svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}\n.ib:hover{filter:brightness(1.25)}\n.ib.on{background:#d40511;color:#fff}\n.ib.arm{background:#c4141d;color:#fff}\n.ib:focus-visible{outline:3px solid #d40511;outline-offset:2px}\n.bdg[hidden]{display:none}\n.bdg{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;border-radius:9px;background:#16a34a;color:#fff;font-size:11px;font-weight:700;display:grid;place-items:center;padding:0 4px}\n.ftiles{display:grid;grid-template-columns:1fr;gap:10px;margin-top:14px}\n.ftile{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-radius:14px;border:1.5px dashed var(--bd);background:linear-gradient(135deg,var(--card),var(--bg));color:var(--mu);font-weight:700;font-size:17px}\n.ftile.on{border:0;background:linear-gradient(135deg,#34d57a 0%,#16a34a 55%,#0e7a40 100%);color:#fff;box-shadow:0 6px 16px rgba(22,163,74,.35)}\n.ftile .chk{width:26px;height:26px;flex:none}\n.ftile .dot{width:14px;height:14px}\n.lead{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}\n.twb{font-size:13px;padding:1px 10px;font-family:ui-monospace,Menlo,Consolas,monospace}\n.cpc{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:rgb(var(--mc));color:#1a1a1a;font-weight:700;font-size:12.5px;flex:none;box-shadow:inset 0 0 0 2px rgba(0,0,0,.12)}\n.tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}\n.rtiles{display:grid;gap:8px;padding:2px 2px 8px;margin-bottom:10px}\n.rtile{background:var(--card);border:1px solid var(--bd);border-top:5px solid var(--hd);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:3px;min-width:0}\n.rtile.on{border-top-color:var(--ac);box-shadow:0 0 0 2px var(--hd)}\n.rtn{font-weight:700;font-size:16px;line-height:1.2}.rtile .mu{font-size:13px}\n.rtb{display:flex;gap:6px;margin-top:6px}\n.rtb .rf{padding:2px 12px;min-height:28px;font-size:13px}\n.rh{margin:18px 0 6px;font-size:18px;font-weight:700}\n.rh:first-child{margin-top:0}\nh2.rsec{display:flex;align-items:center;gap:8px;margin:26px 0 4px;font-size:20px}h2.rsec:first-of-type{margin-top:6px}h2.rsec svg{width:22px;height:22px}\ntable.simple{font-size:14px}\ntable.simple th{background:var(--bg);color:var(--tx);border-bottom:1px solid var(--bd);border-top:1px solid var(--bd)}\ntable.simple td{padding:6px 10px}\n.rf.o{background:#e08a00;color:#fff;border-color:#e08a00}\n.arow.sg{padding:4px 10px;gap:0}\n.arow.sg .a1 b{font-size:14.5px}\n.sgn{font-size:13.5px;color:var(--mu)}\n.arow.s-conf{background:var(--kob);border-color:var(--ko)}\n.arow.s-chk{background:var(--wnb);border-color:#f59e0b;animation:blinkO 2.4s ease-in-out infinite}\ntr.s-conf td{background:var(--kob)}\ntr.s-chk td{animation:blinkO 2.4s ease-in-out infinite}\n@keyframes blinkO{0%,100%{background-color:var(--wnb);box-shadow:0 0 0 0 rgba(245,158,11,0)}50%{background-color:color-mix(in srgb,#f59e0b 40%,var(--wnb));box-shadow:0 0 0 3px rgba(245,158,11,.4)}}\n@media (prefers-reduced-motion:reduce){.arow.s-chk,tr.s-chk td{animation:none}}\n.rf.g{background:#14783f;color:#fff;border-color:#14783f}\n.rf.r{background:#c4141d;color:#fff;border-color:#c4141d}\n.nbtn{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:8px;background:#1a1a1a;color:#ffcc00;border:0;cursor:pointer;vertical-align:middle;margin-left:8px;padding:0;flex:none}\n.nbtn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}\n.nbtn.g{background:linear-gradient(135deg,#34d57a,#16a34a);color:#fff;box-shadow:0 0 0 2px rgba(34,197,94,.3)}\n.nbtn:focus-visible{outline:3px solid var(--ac);outline-offset:2px}\n.nbox{border:2px solid var(--tx);border-radius:10px;padding:8px 10px;background:var(--bg);overflow-wrap:anywhere}\n.nbox.g{border-color:#22c55e;background:linear-gradient(135deg,var(--okb) 0%,color-mix(in srgb,#22c55e 38%,var(--okb)) 100%);box-shadow:0 0 0 3px rgba(34,197,94,.22),0 3px 10px rgba(34,197,94,.28)}\n.nbox+.nbox{margin-top:8px}\n.mgrid{display:grid;grid-template-columns:1fr;gap:16px}\n.mb.xw{width:min(1000px,100%)}\n.mb.xw .mgrid{grid-template-columns:minmax(0,1fr) minmax(240px,320px)}\n.nside h3{margin:0 0 6px;font-size:15px}\n@media (max-width:700px){.mb.xw .mgrid{grid-template-columns:1fr}}\n@media (prefers-reduced-motion:no-preference){.rf{transition:background .12s}}\n\n/* ---- Watson ---- */\n:host{--ok:#14783f;--wn:#a15c00;--ko:#c4141d}\n:host(.dk){--ok:#5dd08c;--wn:#f0b44c;--ko:#ff7078;--okb:#16301f;--wnb:#35290f;--kob:#3a1618;--gk:#33191b;--gkc:#ff5a62;color-scheme:dark}\n*{box-sizing:border-box}\n.dbt{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-bottom:10px}\n.dbtabs,.dbr{display:flex;flex-wrap:wrap;gap:8px;align-items:center}\n.dbtab{font:inherit;font-weight:600;color:var(--mu);background:transparent;border:0;border-bottom:3px solid transparent;padding:4px 8px;cursor:pointer}\n.dbtab.on{color:var(--tx);border-bottom-color:rgb(var(--mc))}\n.rf{border:1px solid var(--bd);background:var(--card)}\n.rf:hover{border-color:var(--tx)}\n.rf.pri{border-color:rgb(var(--mc));color:#15181f}\n.rf.r{background:#c4141d;border-color:#c4141d;color:#fff}\n.rf.g{background:#14783f;border-color:#14783f;color:#fff}\n.rf.o{background:#e08a00;border-color:#e08a00;color:#fff}\n.rf:disabled{opacity:.45;cursor:default}\n.cube{border-radius:10px}\n.cube .n{font-size:26px}\n.banner.ok{background:var(--okb);color:var(--ok)}\n.chkl{display:flex;gap:8px;align-items:flex-start;margin-top:8px;color:var(--tx)}\ninput[type=date],input[type=number]{font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--card);color:var(--tx);color-scheme:inherit}\n.mb h2,.zone h2{color:var(--tx)}\n.md{color:var(--tx);z-index:1400}\n#loading{z-index:1500}\n.u{text-decoration:none}\n.dbadge{font-size:13px;font-weight:600;border:1px solid var(--bd);border-radius:99px;padding:2px 12px;color:var(--mu)}\n.dbadge::first-letter{text-transform:uppercase}\n.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}\n.kpi{border:1px solid var(--bd);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;background:var(--card)}\n.kpi b{font-size:30px;line-height:1.1;font-variant-numeric:tabular-nums}\n.kpi.off{opacity:.65}\n.kl{font-size:13px;font-weight:600;color:var(--mu)}\n.kd{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--mu)}\n.dl{font-weight:700;white-space:nowrap;font-size:12.5px}.dl.ko{color:var(--ko)}.dl.ok{color:var(--ok)}.dl.nt{color:var(--mu);font-weight:600}\n.bblocks{display:flex;flex-direction:column;margin-top:12px;border:1px solid var(--bd);border-radius:12px}\n.bbl{display:flex;gap:14px;padding:14px;border-top:1px solid var(--bd)}.bbl:first-child{border-top:0}\n.bbl h3{margin:0 0 6px;font-size:16px}.bbl ul{margin:0;padding-left:18px}.bbl li{margin:0 0 5px}\n.bic{width:34px;height:34px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--bg);color:var(--mu)}\n.bic.ko{background:var(--kob);color:var(--ko)}.bic.ok{background:var(--okb);color:var(--ok)}\n.bic svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}\n.lk{font:inherit;font-weight:700;color:var(--tx);background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-decoration-color:rgb(var(--mc));text-underline-offset:3px}\n.chart{display:block;width:100%;max-width:820px;height:auto}\n.chart text{fill:var(--mu);font-size:11px}.chart text.v{fill:var(--tx);font-weight:700}\n.chart .gl{stroke:var(--bd);stroke-width:1}.chart .ln{fill:none;stroke:rgb(var(--mc));stroke-width:2.5}.chart .pt{fill:rgb(var(--mc))}\n.split{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:12px;align-items:start}\ntr.pick{cursor:pointer}tr.pick:hover td{background:var(--bg)}tr.sel td{background:rgba(var(--mc),.16)}\n.score{display:inline-block;min-width:34px;text-align:center;font-weight:700;border-radius:8px;padding:1px 6px;background:var(--okb);color:var(--ok)}\n.score.s2{background:var(--wnb);color:var(--wn)}.score.s3{background:var(--kob);color:var(--ko)}\n.seuils{display:grid;gap:8px;max-width:640px}.seuils label{display:flex;justify-content:space-between;gap:12px;align-items:center}.seuils input{width:90px;flex:none}\n.expl{margin:0 0 8px;padding-left:18px}\n@media (max-width:980px){.split{grid-template-columns:minmax(0,1fr)}}\n@media (max-width:700px){.cubes{flex-wrap:wrap}.cube{flex:1 1 30%}}\n#overlay .mb>h2{background:var(--card);border-bottom:2px solid rgb(var(--mc));color:var(--tx)}\n#overlay .mx{color:var(--tx)}\n.chip{color:#15181f}\n";
var LS='watson.dbf.decisions';
var host=null, root=null, lhost=null, layer=null, mode='import', dayDate='', daySt={}, stash=null;
var IDX=null, SET={}, idxBusy=false, tab=null, anDate='', selRoute='', selMotif='', saveT=null;
var $=function(s){return root.querySelector(s)||layer.querySelector(s);};
var libs={};
function script(src){return libs[src]||(libs[src]=new Promise(function(ok,ko){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){delete libs[src];ko(new Error('bibliothèque non chargée (connexion bloquée ?)'));};document.head.appendChild(s);}));}
function loadXlsx(){return window.XLSX?Promise.resolve():script('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');}
function loadPdf(){return Promise.all([window.html2canvas?null:script('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'),window.jspdf?null:script('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')]);}
function dlBlob(name,blob){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1500);}
var store={}; try{store=JSON.parse(localStorage.getItem(LS)||'{}')||{};}catch(e){store={};}
var rules={};
function saveRules(){ api('dbf_cfg_save',{cle:'regles',valeur:rules}).catch(function(e){toast(e.message||'Enregistrement impossible');}); if(mode==='day') saveDay(true); }
/* statut effectif : décision explicite > règle « toujours excuser » */
function dec(a){
  var d=mode==='day'?(a.d&&!a.d.auto?a.d:{comment:a.d&&a.d.comment}):(store[keyOf(a)]||{});
  if(d.status) return d;
  if(hasRule(a)) return {status:'excused',auto:true,comment:d.comment};
  return d;
}

var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
var IC={
 up:'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
 dup:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
 pen:'<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>',
 rte:'<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
 note:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
 pin:'<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'
};
var ico=function(n,s){return '<span class="ico'+(s?' '+s:'')+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+IC[n]+'</svg></span>';};

var KINDS={NR:'NR',DB:'DB',FP:'FP',PCK:'PU Completed',DLV:'DEL Completed',DEBRIEF:'Rapport de Debrief',MP:'MP (ignoré)',UNK:'À préciser'};
var SECTIONS=[
 {type:'DB',ic:'dup',title:'Faux DB',desc:'Aucune ligne du même client (nom et adresse) dans les NR, FP ou PU Completed.',cols:['route','customer','address','why','cmt','st']},
 {type:'SIGN',ic:'pen',title:'Signature NC',desc:'Colonne Remark des Completed : prénom seul, entreprise, fonction, « Contact », « ... ».',cols:['route','customer','bord','sig','why','cmt','st']},
 {type:'AUTH',ic:'mail',title:'Dépôt BAL',desc:'Livraisons dont la mention est « AS AUTHORISED BY CONSIGNEE » ou « AS AUTHORISED BY SHIPPER ».',cols:['route','customer','phone','bord','cmt','st']},
 {type:'TW',ic:'clock',title:'Hors TW',desc:'',cols:['route','customer','address','cp','tw','cmt','st']},
 {type:'GEO',ic:'pin',title:'Géoloc à vérifier',desc:'',cols:['route','customer','address','cp','cmt','st']},
 {type:'ROUTEA',ic:'rte',title:'Route en /A',desc:'Une ligne par route dont le nom se termine par -A.',cols:['route','why','lines','cmt','st']}
];
var HEAD={route:'Route',customer:'Nom du client',address:'Adresse',bord:'Bordereau (HWB)',cp:'Checkpoint',why:'Anomalie',sig:'Signataire',rem:'Mention',phone:'Téléphone',lines:'Lignes concernées',tw:'Écart TW',cmt:'Commentaire',st:'Statut'};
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
 lines:['Lignes concernées',function(a){return a.stops+' arrêt'+(a.stops>1?'s':'')+' · '+a.parcels+' colis';}],
 status:['Statut',function(a){var s=dec(a).status;return s==='confirmed'?'Confirmée':(s==='check'?'À vérifier':'À statuer');}],
 cmt:['Commentaire',function(a){return dec(a).comment||'';}]
};
var XCOLS={DB:['route','partner','customer','address','why','status','cmt'],SIGN:['route','partner','customer','bord','sig','why','status','cmt'],AUTH:['route','partner','customer','phone','bord','status','cmt'],TW:['route','partner','customer','address','cp','tw','status','cmt'],GEO:['route','partner','customer','address','cp','status','cmt'],ROUTEA:['route','partner','why','lines','status','cmt']};
var MCOLS={DB:['route','customer','address','cmt'],SIGN:['route','customer','bord','sig','why','cmt'],AUTH:['route','customer','phone','bord','cmt'],TW:['route','customer','address','cp','tw','cmt'],GEO:['route','customer','address','cp','cmt'],ROUTEA:['route','lines','cmt']};

var resetArm=false, resetT=null, loading=false, files=[], result=null, showExc={}, uid=0, view='work', errs=[], groupBy='route', showFiles=true;
function persist(){try{localStorage.setItem(LS,JSON.stringify(store));}catch(e){}}
function keyOf(a){return [a.type,a.route,a.customer,a.address,a.bordereau,a.signataire||''].join('|')+(a.xkey?'|'+a.xkey:'');}
function ruleKey(a){return a.type+'|'+CD.clean(a.customer);}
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
function aMatches(a){return notesOfA(a).some(function(n){return noteMatch(a,n);});}
function noteBtn(label,green){
  if(!result||!notesOfLabel(label).length) return '';
  return '<button type="button" class="nbtn'+(green?' g':'')+'" data-note="'+esc(label)+'" aria-label="Voir les notes de la route '+esc(label)+(green?' (une note correspond à l\'anomalie)':'')+'" title="Notes de la route '+esc(label)+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+IC.note+'</svg></button>';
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
    if(wb.SheetNames.indexOf('Route Notes')>=0){ var a=aoaOf('Route Notes'); var pt={}; if(wb.SheetNames.indexOf('Route Status')>=0) pt=CD.parsePartners(aoaOf('Route Status')); return {id:++uid,name:f.name,kind:'DEBRIEF',notes:CD.parseNotes(a),partners:pt,meta:CD.parseMeta(a,f.name)}; }
    var sn=wb.SheetNames[0], rows=CD.toObjects(aoaOf(sn)).rows;
    return {id:++uid,name:f.name,kind:classify(sn,f.name,rows),rows:rows,meta:CD.parseMeta([],f.name)};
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
  return list;
}
function checkRan(type){return checks()[{DB:0,SIGN:1,AUTH:1,ROUTEA:2,TW:3,GEO:3}[type]].s!=='nt';}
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
  return d.status==='confirmed'?'<span class="b ko">Confirmée</span>':(d.status==='check'?'<span class="b wn">À vérifier</span>':(d.status==='excused'?'<span style="color:var(--ok);font-weight:700;font-size:13px">Excusée</span>':''));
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
    case 'cp': return '<td><span class="b cp">'+esc(a.checkpoint)+'</span></td>';
    case 'phone': return '<td class="mono">'+esc(a.phone||'—')+'</td>';
    case 'tw': return '<td class="mono">'+esc(a.twDiff||'')+'</td>';
    case 'sig': return '<td class="sig">'+esc(a.signataire)+'</td>';
    case 'cmt': return '<td class="cmt">'+(d.comment?'<div class="usernote">'+esc(d.comment)+'</div>':'')+'</td>';
    case 'st': return '<td>'+stPill(d)+'</td>';
  }
  return '<td></td>';
}
function sortFn(x,y){return (x.routeLabel+x.customer).localeCompare(y.routeLabel+y.customer);}

/* par HWB : un tableau, une ligne par HWB */
function tableHTML(s,list){
  var rows=list.map(function(a){return {a:a,hwb:null};});
  if(s.type==='SIGN'||s.type==='AUTH'){
    rows=[]; list.forEach(function(a){ var hs=a.hwbs&&a.hwbs.length?a.hwbs:['']; hs.forEach(function(h){rows.push({a:a,hwb:h});}); });
    rows.sort(function(x,y){return (x.hwb||'~').localeCompare(y.hwb||'~')||sortFn(x.a,y.a);});
  }
  var h='<div class="tw"><table><thead><tr>'+s.cols.map(function(k){return '<th>'+HEAD[k]+'</th>';}).join('')+'</tr></thead><tbody>';
  rows.forEach(function(r){
    h+='<tr data-id="'+esc(r.a.id)+'" tabindex="0" class="'+stCls(dec(r.a)).trim()+'">'+s.cols.map(function(k){return cell(k,r.a,{hwb:r.hwb,flat:true});}).join('')+'</tr>';
  });
  return h+'</tbody></table></div>';
}
/* par route : une case par route, comme pour les notes */
function twSeg(forReport){
  if(forReport) return '<div class="mu">Tolérance : '+twLabel()+'</div>';
  return '<div class="seg" role="group" aria-label="Tolérance TW" style="margin-top:6px"><span class="mu">Écart toléré</span>'+[[0,'Strict'],[5,'5 mn'],[15,'15 mn']].map(function(o){return '<button type="button" class="rf'+(twTol===o[0]?' pri':'')+'" data-tw="'+o[0]+'" aria-pressed="'+(twTol===o[0])+'">'+o[1]+'</button>';}).join('')+'</div>';
}
function stCls(d){return d.status==='excused'?' excused':(d.status==='confirmed'?' s-conf':(d.status==='check'?' s-chk':''));}
function rowHTML(a){
  var d=dec(a), lead='';
  if(a.type==='TW') lead='<span class="b ko twb">'+esc(a.twDiff)+'</span>';
  if(a.type==='GEO') lead=String(a.checkpoint).split(' / ').map(function(c){return '<span class="cpc">'+esc(c)+'</span>';}).join('');
  var h='<div class="arow'+(a.type==='SIGN'?' sg':'')+stCls(d)+'" data-id="'+esc(a.id)+'" tabindex="0"><div class="a1"><span class="lead">'+lead+'<b>'+esc(a.customer||a.comment)+'</b>'+(a.merged>1?' <span class="mu">×'+a.merged+'</span>':'')+'</span>'+stPill(d)+'</div>';
  if(a.type==='DB'||a.type==='TW'||a.type==='GEO') h+='<div class="mu">'+esc(a.address)+'</div>';
  if(a.type==='SIGN') h+='<div class="sgn">'+esc(a.signataire)+'</div>';
  if(a.type==='AUTH') h+='<div class="mu">'+esc(a.phone||'—')+'</div>'+(a.bordereau?'<div class="mono">'+hwbLinks(a.bordereau)+'</div>':'');
  if(a.type==='ROUTEA') h+='<div>'+a.stops+' arrêt'+(a.stops>1?'s':'')+' · '+a.parcels+' colis</div>';
  if(d.comment) h+='<div class="usernote">'+esc(d.comment)+'</div>';
  return h+'</div>';
}
function cardsHTML(list){
  var g={}, order=[];
  list.forEach(function(a){ if(!g[a.routeLabel]){g[a.routeLabel]=[];order.push(a.routeLabel);} g[a.routeLabel].push(a); });
  order.sort();
  return '<div class="cards">'+order.map(function(r){
    var l=g[r];
    var pp=partnerOf(l[0]);
    return '<div class="rcard"><div class="rch"><span><b>'+esc(r)+'</b>'+noteBtn(r,l.some(function(a){return notesOfLabel(r).some(function(n){return noteMatch(a,n);});}))+'</span><span class="b nt">'+l.length+' anomalie'+(l.length>1?'s':'')+'</span></div>'+(pp?'<div class="mu">'+(pp.kind==='L'?'Livreur DHL':'Sous-traitant')+' : <b>'+esc(pp.name)+'</b></div>':'')+l.map(rowHTML).join('')+'</div>';
  }).join('')+'</div>';
}
function listHTML(s,list,forReport){
  if(forReport&&groupBy==='hwb'&&s.type!=='ROUTEA') return tableHTML(s,list);
  return cardsHTML(list);
}
function segHTML(){
  return '<span class="seg" role="group" aria-label="Regrouper les anomalies"><span class="mu">Afficher</span>'+
   '<button type="button" class="rf'+(groupBy==='route'?' pri':'')+'" data-gb="route" aria-pressed="'+(groupBy==='route')+'">Par route</button>'+
   '<button type="button" class="rf'+(groupBy==='hwb'?' pri':'')+'" data-gb="hwb" aria-pressed="'+(groupBy==='hwb')+'">Par HWB</button></span>';
}
/* cubes fixés en haut : nom + nombre (hors excusées), couleur selon la quantité */
function barHTML(){
  var h='<div class="cubes">';
  SECTIONS.forEach(function(s){
    var c=counts(s.type), n=c.todo+c.conf+c.chk, cls=n===0?'ok':(n<=5?'wn':'ko');
    h+='<button type="button" class="cube '+cls+'" data-go="'+s.type+'" aria-label="'+esc(s.title)+' : '+n+'"><span class="l">'+esc(s.title)+'</span><span class="n">'+n+'</span></button>';
  });
  h+='<button type="button" class="cube nt" data-go="NOTES" aria-label="Route Notes : '+noteRoutes()+' routes"><span class="l">Route Notes</span><span class="n">'+noteRoutes()+'</span></button></div>';
  return h;
}
function filesZone(closable){
  var items=[['NR','NR'],['DB','DB'],['FP','FP'],['PCK','PU Completed'],['DLV','DEL Completed'],['DEBRIEF','Rapport de Debrief']];
  var h='<section class="zone"><div class="zh"><h2>'+ico('up')+'<span class="u">Fichiers du jour</span></h2><div class="tb">'+(closable?'<button class="rf pri" type="button" id="closeFiles">Fermer</button>':'')+'</div></div>';
  h+='<div class="drop" id="drop"><p><strong>Glisse les fichiers ici</strong>, ou choisis-les. Tu peux en ajouter plusieurs fois.</p><div class="tb"><button class="rf pri" id="pick" type="button">Choisir des fichiers</button><button class="rf" id="reset" type="button">Tout effacer</button></div><input type="file" id="file" accept=".xlsx,.xlsm" multiple hidden></div>';
  var unk=files.filter(function(f){return f.kind==='UNK';});
  if(unk.length){
    h+='<ul class="filelist">'+unk.map(function(f){
      var opts=Object.keys(KINDS).map(function(k){return '<option value="'+k+'"'+(k===f.kind?' selected':'')+'>'+esc(KINDS[k])+'</option>';}).join('');
      var n=f.kind==='DEBRIEF'?(f.notes.length+' note'+(f.notes.length>1?'s':'')):((f.rows||[]).length+' lignes');
      return '<li><span class="fn">'+esc(f.name)+' <span class="mu">· '+n+'</span></span><select data-fid="'+f.id+'" aria-label="Type du fichier '+esc(f.name)+'">'+opts+'</select><button class="rf" type="button" data-rm="'+f.id+'">Retirer</button></li>';
    }).join('')+'</ul>';
  }
  return h+'<div class="ftiles">'+items.map(function(it){var on=has(it[0]);return '<div class="ftile'+(on?' on':'')+'"><span class="ft">'+esc(it[1])+'</span>'+(on?'<svg class="chk" viewBox="0 0 24 24" aria-label="chargé"><circle cx="12" cy="12" r="11" fill="#fff"/><path d="M6.5 12.5l3.8 3.8 7.2-8" fill="none" stroke="#0e8f4d" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>':'<span class="dot" aria-label="non chargé"></span>')+'</div>';}).join('')+'</div></section>';
}
function sectionHTML(s,forReport){
  var all=anoms().filter(function(a){return a.type===s.type;}).sort(sortFn);
  var c=counts(s.type), se=!forReport&&!!showExc[s.type];
  var list=all.filter(function(a){return se||dec(a).status!=='excused';});
  var h='<section class="zone" id="sec-'+s.type+'"><div class="zh"><div><h2>'+ico(s.ic)+'<span class="u">'+esc(s.title)+'</span> <span class="mu" style="font-size:16px">('+(c.todo+c.conf+c.chk)+')</span></h2>'+(s.type==='TW'?twSeg(forReport):'')+'</div>'+(!forReport&&c.exc?'<button class="rf" type="button" data-toggle="'+s.type+'">'+(se?'Masquer':'Afficher')+' les '+c.exc+' excusée'+(c.exc>1?'s':'')+'</button>':'')+'</div>'+partialMsg(s.type);
  if(list.length){
    var body=listHTML(s,list,forReport);
    if(forReport) body=body.replace(/ tabindex="0"/g,'').replace(/ data-id="[^"]*"/g,'');
    h+=body;
  } else h+='<div class="empty">'+(all.length?'Toutes les anomalies de cette liste ont été excusées.':(checkRan(s.type)?'Aucune anomalie détectée.':'Contrôle non fait (fichier manquant).'))+'</div>';
  return h+'</section>';
}
function workView(){
  var h=mode==='day'?dayHead():'';
  if(mode!=='day'&&(!result||showFiles)) h+=filesZone(!!result);
  if(loading) return h;
  errs.forEach(function(e){h+='<div class="banner bad">Fichier non lu — '+esc(e)+'</div>';});
  if(files.some(function(f){return f.kind==='UNK';})) h+='<div class="banner bad">Un fichier n\'a pas été reconnu : choisis son type dans la liste des fichiers.</div>';
  if(!result) return h;
  SECTIONS.forEach(function(s){h+=sectionHTML(s,false);});
  h+='<section class="zone" id="sec-NOTES"><div class="zh"><div><h2>'+ico('note')+'<span class="u">Route Notes</span> <span class="mu" style="font-size:16px">('+noteRoutes()+' route'+(noteRoutes()>1?'s':'')+')</span></h2></div></div>'+notesCards()+'</section>';
  return h;
}
function notesCards(){
  if(!has('DEBRIEF')&&!result.notes.length) return '<div class="empty">Rapport de Debrief non chargé.</div>';
  if(!result.notes.length) return '<div class="empty">Aucune note de route.</div>';
  var g={}, order=[];
  result.notes.forEach(function(n){ if(!g[n.routeLabel]){g[n.routeLabel]=[];order.push(n.routeLabel);} g[n.routeLabel].push(n); });
  order.sort();
  return '<div class="cards">'+order.map(function(r){
    var l=g[r], pp=partnerOfRoute(l[0].route);
    return '<div class="rcard"><div class="rch"><b>'+esc(r)+'</b><span class="b nt">'+l.length+' note'+(l.length>1?'s':'')+'</span></div>'+(pp?'<div class="mu">'+(pp.kind==='L'?'Livreur DHL':'Sous-traitant')+' : <b>'+esc(pp.name)+'</b></div>':'')+
      l.map(function(n){return '<div class="rn"><div class="mu"><span class="mono">'+esc(fmtWhen(n.when))+'</span> · '+esc(n.by)+'</div><div>'+esc(n.note)+'</div></div>';}).join('')+'</div>';
  }).join('')+'</div>';
}
function fmtWhen(v){
  var p=function(n){return (n<10?'0':'')+n;};
  if(typeof v==='number'&&v>20000){var d=new Date(Math.round((v-25569)*864e5)); return p(d.getUTCDate())+'/'+p(d.getUTCMonth()+1)+'/'+d.getUTCFullYear()+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes());}
  var s=String(v==null?'':v), m=s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if(m) return m[3]+'/'+m[2]+'/'+m[1]+' '+m[4]+':'+m[5];
  return s;
}

/* ---------- rapport final ---------- */
/* rapport : un onglet par partenaire, une section par anomalie, un tableau par route */
var repTab=null;
function repTable(title,cols,rows,head){
  var h='<h3 class="rh">'+esc(title)+' <span class="mu">('+rows.length+')</span></h3><div class="tw"><table class="simple"><thead><tr>'+head.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>';
  rows.forEach(function(r){h+=r;});
  return h+'</tbody></table></div>';
}
function repContent(key){
  mailG=key;
  var gl=(groups().filter(function(g){return g.key===key;})[0]||{}).label||'';
  var h='<h1 style="font-size:22px;margin:4px 0 0">Rapport Debrief — '+esc(gl)+'</h1>';
  var any=false;
  var byRoute=function(list,fn){
    var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);});
    o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});
  };
  SECTIONS.forEach(function(s){
    var list=mailList(s); if(!list.length) return; any=true;
    var cols=MCOLS[s.type].filter(function(k){return k!=='route';});
    if(s.type!=='ROUTEA'&&s.type!=='AUTH'&&cols.indexOf('bord')<0) cols.splice(cols.indexOf('cmt')<0?cols.length:cols.indexOf('cmt'),0,'bord');
    h+='<h2 class="rsec">'+ico(s.ic)+'<span class="u">'+esc(s.title+(s.type==='TW'?' — tolérance '+twLabel():''))+'</span> <span class="mu" style="font-size:16px">('+list.length+')</span></h2>';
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
      h+='<h3 class="rh">Route '+esc(rg[0])+' <span class="mu">('+l.length+')</span></h3><div class="tw"><table class="simple"><thead><tr>'+head.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    });
  });
  var nl=mailNotes();
  if(nl.length){ any=true;
    h+='<h2 class="rsec">'+ico('note')+'<span class="u">Route Notes</span> <span class="mu" style="font-size:16px">('+nl.length+')</span></h2>';
    byRoute(nl,function(n){return n.routeLabel;}).forEach(function(rg){
      h+='<h3 class="rh">Route '+esc(rg[0])+' <span class="mu">('+rg[1].length+')</span></h3><div class="tw"><table class="simple"><thead><tr><th>Note</th><th>Date et heure</th><th>Saisi par</th></tr></thead><tbody>'+rg[1].map(function(n){return '<tr><td>'+esc(n.note)+'</td><td>'+esc(fmtWhen(n.when))+'</td><td>'+esc(n.by)+'</td></tr>';}).join('')+'</tbody></table></div>';
    });
  }
  if(!any) h+='<div class="empty">Rien à afficher pour cet onglet.</div>';
  return h;
}
function reportView(){
  var gs=groups();
  if(!gs.length) return '<section class="zone"><div class="empty">Aucune anomalie retenue.</div></section>';
  if(repTab&&!gs.some(function(g){return g.key===repTab;})) repTab=null;
  var cols=gs.length<=5?gs.length:Math.ceil(gs.length/2);
  var h='<div class="rtiles" style="grid-template-columns:repeat('+cols+',minmax(0,1fr))">'+gs.map(function(g){
    return '<div class="rtile'+(g.key===repTab?' on':'')+'"><div class="rtn">'+esc(g.label)+'</div><div class="mu">'+g.n+' anomalie'+(g.n>1?'s':'')+'</div><div class="rtb">'+
      '<button type="button" class="rf'+(g.key===repTab?' pri':'')+'" data-ract="show" data-rkey="'+esc(g.key)+'">Afficher</button>'+
      '<button type="button" class="rf" data-ract="pdf" title="Télécharger en PDF" aria-label="Télécharger en PDF" data-rkey="'+esc(g.key)+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 15h6M9 18h4"/></svg></button>'+
      '<button type="button" class="rf g" data-ract="copy" title="Copier le rapport" aria-label="Copier le rapport" data-rkey="'+esc(g.key)+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg></button></div></div>';
  }).join('')+'</div>';
  if(repTab) h+='<section class="zone" id="repCopy">'+repContent(repTab)+'</section>';
  else h+='<div class="empty">Clique sur « Afficher » pour voir le rapport d\'un livreur ou d\'un sous-traitant.</div>';
  return h;
}
/* ---------- fenêtre d'une anomalie ---------- */
var cur=null;
function findA(id){return result&&result.anomalies.filter(function(a){return a.id===id;})[0];}
function openModal(id){
  var a=findA(id); if(!a) return; cur=a; var d=dec(a), rule=hasRule(a);
  $('#m-title').innerHTML=ico(sectionOf(a.type).ic)+'<span>'+esc(sectionOf(a.type).title)+'</span>';
  var rows=[['Route',a.routeLabel]];
  if(a.customer) rows.push(['Nom du client',custLabel(a)]);
  if(a.address&&a.type!=='AUTH') rows.push(['Adresse',a.address]);
  if(a.type==='AUTH') rows.push(['Téléphone',a.phone||'—']);
  if(a.type!=='ROUTEA'){ if(a.hwbs&&a.hwbs.length) rows.push(['Bordereau',a.hwbs.join(', ')]); else if(a.ref) rows.push(['Bkg Ref',a.ref]); }
  var pp=partnerOf(a); if(pp) rows.push([pp.kind==='L'?'Livreur DHL':'Sous-traitant',pp.name]);
  if(a.signataire!=null&&a.type!=='AUTH') rows.push(['Signataire',a.signataire]);
  if(a.type==='TW') rows.push(['Écart TW',a.twDiff]);
  if(a.type==='GEO') rows.push(['Lignes',a.cpsText]);
  rows.push(['Anomalie',a.comment+(a.type==='ROUTEA'?' ('+a.stops+' arrêt'+(a.stops>1?'s':'')+', '+a.parcels+' colis)':'')]);
  $('#m-dl').innerHTML=rows.map(function(r){var v=r[0]==='Bordereau'?hwbLinks(a.hwbs):(r[0]==='Route'?'<span class="chip">'+esc(r[1])+'</span>':(r[0]==='Anomalie'?'<span class="b ko" style="font-size:14px">'+esc(r[1])+'</span>':esc(r[1]))); return '<div class="kv"><span>'+esc(r[0])+'</span><b>'+v+'</b></div>';}).join('');
  var x='';
  if(a.items){
    x='<div class="mu" style="margin-bottom:4px">Lignes de cette route</div><div class="tw" style="max-height:220px;overflow:auto"><table><thead><tr><th>Nom du client</th><th>Adresse</th><th>Bordereau</th><th>Checkpoint</th></tr></thead><tbody>'+
      a.items.map(function(i){return '<tr><td>'+esc(i.customer)+'</td><td>'+esc(i.address)+'</td><td class="bord">'+hwbLink(i.hwb)+'</td><td><span class="b cp">'+esc(i.cp)+'</span></td></tr>';}).join('')+'</tbody></table></div>';
  } else if(a.hwbs&&a.hwbs.length>1){
    x='<div class="mu">La décision s\'applique aux '+a.hwbs.length+' colis de cet arrêt.</div>';
  }
  if(a.members&&a.members.length>1){
    x+='<div class="mu" style="margin:8px 0 4px">Lignes regroupées ('+a.members.length+')</div><div class="tw" style="max-height:240px;overflow:auto"><table class="simple"><thead><tr><th>Nom du client</th><th>Bordereau / Bkg Ref</th></tr></thead><tbody>'+a.members.map(function(m){return '<tr><td>'+esc(m.customer)+'</td><td class="bord">'+(m.hwb?hwbLink(m.hwb):(m.ref?'Bkg '+esc(m.ref):'—'))+'</td></tr>';}).join('')+'</tbody></table></div>';
  }
  if(rule) x+='<div class="status" style="color:var(--ok)">Ce client est toujours excusé pour ce type d\'anomalie.</div>';
  $('#m-extra').innerHTML=x;
  $('#m-comment').value=d.comment||'';
  var ns=notesOfA(a), side=$('#m-notes');
  if(ns.length){
    side.hidden=false; $('#overlay .mb').classList.add('xw');
    side.innerHTML='<h3>Route Notes</h3>'+ns.map(function(n){return '<div class="nbox'+(noteMatch(a,n)?' g':'')+'"><div class="mu"><span class="mono">'+esc(fmtWhen(n.when))+'</span> · '+esc(n.by)+'</div><div>'+esc(n.note)+'</div></div>';}).join('');
  } else { side.hidden=true; side.innerHTML=''; $('#overlay .mb').classList.remove('xw'); }
  $('#m-actions').innerHTML=(d.status||rule?'<button class="rf" type="button" id="m-reset">Remettre à statuer</button>':'')+
    '<button class="rf g" type="button" id="m-exc">Excuser</button>'+
    (a.customer&&a.type!=='ROUTEA'&&!rule?'<button class="rf g" type="button" id="m-always">Toujours excuser ce client</button>':'')+
    (rule?'<button class="rf g" type="button" id="m-unrule">Ne plus toujours excuser ce client</button>':'')+
    '<button class="rf o" type="button" id="m-chk">À vérifier</button>'+
    '<button class="rf r" type="button" id="m-conf">Confirmer l\'anomalie</button>';
  $('#overlay').classList.add('on'); $('#overlay').setAttribute('aria-hidden','false');
  setTimeout(function(){$('#m-comment').focus();},0);
}
function closeModal(save){
  if(cur&&save!==false) commit(cur,undefined);
  cur=null; $('#overlay').classList.remove('on'); $('#overlay').setAttribute('aria-hidden','true'); render();
}
function commit(a,status){
  var day=mode==='day';
  var k=keyOf(a), d=day?JSON.parse(JSON.stringify(a.d||{})):(store[k]||{}), c=$('#m-comment').value.trim(), avant=JSON.stringify(d);
  if(d.auto){delete d.auto;delete d.status;}
  if(status!==undefined){ if(status===null) delete d.status; else d.status=status; }
  if(c) d.comment=c; else delete d.comment;
  if(day){ var chg=JSON.stringify(d)!==avant; a.d=d; if(chg||status!==undefined) saveDay(false); return; }
  if(!d.status&&!d.comment) delete store[k]; else store[k]=d;
  persist();
}
/* fenêtre des notes d'une route : cadre vert si la note ressemble à une anomalie de la route */
function openNotes(label){
  var ns=notesOfLabel(label), p=partnerOfRoute(ns[0]&&ns[0].route);
  var anos=anoms().filter(function(a){return a.type!=='ROUTEA'&&String(a.routeLabel).split(', ').indexOf(label)>=0&&dec(a).status!=='excused';});
  $('#n-title').textContent='Route Notes — '+label;
  $('#n-body').innerHTML=(p?'<div class="mu" style="margin-bottom:8px">'+(p.kind==='L'?'Livreur DHL':'Sous-traitant')+' : <b>'+esc(p.name)+'</b></div>':'')+ns.map(function(n){
    var m=anos.filter(function(a){return noteMatch(a,n);});
    return '<div class="nbox'+(m.length?' g':'')+'"><div class="mu"><span class="mono">'+esc(fmtWhen(n.when))+'</span> · '+esc(n.by)+'</div><div>'+esc(n.note)+'</div>'+(m.length?'<div class="mu" style="margin-top:4px">Correspond à : '+m.slice(0,3).map(function(a){return esc(a.customer);}).join(', ')+'</div>':'')+'</div>';
  }).join('');
  $('#overlayNote').classList.add('on'); $('#overlayNote').setAttribute('aria-hidden','false');
}
/* liste des clients « toujours excusés » */
function openRules(){
  var keys=Object.keys(rules), h='';
  if(!keys.length) h='<p class="mu">Aucun client pour l\'instant. Dans la fenêtre d\'une anomalie, « Toujours excuser ce client » l\'ajoute ici.</p>';
  else h=keys.map(function(k){var r=rules[k], s=sectionOf(r.type); return '<div class="rrow"><span><b>'+esc(r.name)+'</b> <span class="mu">· '+esc(s?s.title:r.type)+'</span></span><button class="rf" type="button" data-unrule="'+esc(k)+'">Retirer</button></div>';}).join('');
  h+='<p class="mu" style="margin-top:10px">Cette liste est enregistrée dans Watson, commune aux admins Debrief.</p>';
  $('#r-body').innerHTML=h;
  $('#overlayRules').classList.add('on'); $('#overlayRules').setAttribute('aria-hidden','false');
}

/* ---------- export Excel ---------- */
var dlNs=null;
function stamp(){var d=new Date(), p=function(n){return (n<10?'0':'')+n;}; var m=meta().date.split('/'); return m.length===3? m[2]+m[1]+m[0] : d.getFullYear()+p(d.getMonth()+1)+p(d.getDate());}
function buildXlsx(){
  var wb=XLSX.utils.book_new(), m=meta();
  var syn=[['Rapport Check Debrief'],[(m.fac?m.fac+' · ':'')+'journée du '+dateLabel()],[],['Type d\'anomalie','Retenues','Confirmées','À vérifier','À statuer','Excusées']];
  SECTIONS.forEach(function(s){var c=counts(s.type); syn.push([s.title+(s.type==='TW'?' (tolérance : '+twLabel()+')':''),c.todo+c.conf+c.chk,c.conf,c.chk,c.todo,c.exc]);});
  syn.push(['Route Notes (routes concernées)',noteRoutes()]);
  var ws=XLSX.utils.aoa_to_sheet(syn); ws['!cols']=[{wch:30},{wch:12},{wch:12},{wch:12},{wch:12}]; XLSX.utils.book_append_sheet(wb,ws,'Synthèse');
  var names={DB:'Faux DB',SIGN:'Signature NC',AUTH:'Dépôt BAL',TW:'Hors TW',GEO:'Géoloc à vérifier',ROUTEA:'Route en A'};
  SECTIONS.forEach(function(s){
    var cols=XCOLS[s.type], rows=[cols.map(function(k){return CV[k][0];})];
    listOf(s).forEach(function(a){rows.push(cols.map(function(k){return CV[k][1](a);}));});
    var w=XLSX.utils.aoa_to_sheet(rows);
    w['!cols']=cols.map(function(k){return {wch:{route:8,partner:26,customer:34,address:48,bord:24,sig:26,why:30,lines:22,status:12,cmt:40}[k]||20};});
    XLSX.utils.book_append_sheet(wb,w,names[s.type]);
  });
  var nrows=[['Route','Sous-traitant / livreur','Date et heure','Saisi par','Note']];
  result.notes.slice().sort(function(x,y){return x.routeLabel.localeCompare(y.routeLabel);}).forEach(function(n){nrows.push([n.routeLabel,pLabel(partnerOfRoute(n.route)),fmtWhen(n.when),n.by,n.note]);});
  var wn=XLSX.utils.aoa_to_sheet(nrows); wn['!cols']=[{wch:8},{wch:26},{wch:18},{wch:16},{wch:70}]; XLSX.utils.book_append_sheet(wb,wn,'Route Notes');
  return XLSX.write(wb,{bookType:'xlsx',type:'array'});
}
/* ---------- mail Outlook : un mail par sous-traitant (entreprise), un pour les livreurs DHL ---------- */
var mailG=null;
function groups(){
  var m={}, order=[];
  var add=function(p){var k=pKey(p); if(!m[k]){m[k]={key:k,label:k==='?'?'Partenaire non identifié':(p.kind==='L'?p.name+' (DHL)':p.name),n:0};order.push(k);} return m[k];};
  anoms().forEach(function(a){ if(dec(a).status!=='excused') add(partnerOf(a)).n++; });
  result.notes.forEach(function(n){ add(partnerOfRoute(n.route)); });
  var arr=order.map(function(k){return m[k];});
  arr.sort(function(x,y){var r=function(g){return g.key.indexOf('L|')===0?1:(g.key==='?'?2:0);}; return r(x)-r(y)||x.label.localeCompare(y.label);});
  return arr;
}
function inGroup(p){return pKey(p)===mailG;}
function listOf(s){return anoms().filter(function(a){return a.type===s.type&&dec(a).status!=='excused';}).sort(sortFn);}
function mailList(s){return listOf(s).filter(function(a){return inGroup(partnerOf(a));});}
function mailNotes(){return result.notes.filter(function(n){return inGroup(partnerOfRoute(n.route));}).sort(function(x,y){return x.routeLabel.localeCompare(y.routeLabel);});}
function mailCols(s){
  var c=MCOLS[s.type].slice();
  return c;
}
function repMailHTML(key,cp){
  var keep=mailG; mailG=key;
  var F='font-family:Calibri,Arial,sans-serif;color:#1a1a1a;', gl=(groups().filter(function(g){return g.key===key;})[0]||{}).label||'';
  var th=(cp?'':'')+'border:1px solid #000;padding:1px 4px;background:#ffcc00;text-align:center;font-weight:bold;font-size:12px;line-height:1.25;'+F;
  var td='border:1px solid #000;padding:1px 4px;vertical-align:middle;font-size:12px;line-height:1.25;'+F;
  var h='<div style="'+F+'font-size:12px">';
  h+='<div style="'+F+'font-size:20px;font-weight:bold;border-bottom:3px solid #d40511;padding:0 0 6px;margin:0 0 4px">Rapport Debrief — '+esc(gl)+'</div>';
  h+='<div style="'+F+'font-size:12px;color:#666b73;margin:0 0 10px">'+esc((meta().fac?meta().fac+' · ':'')+'journée du '+dateLabel())+'</div>';
  var SP='<p style="margin:0;font-size:12px">&nbsp;</p>';
  var tbl=function(head,rows){
    return '<table cellspacing="0" cellpadding="2" style="border-collapse:collapse;margin:0"><thead><tr>'+head.map(function(x){return '<th'+(cp?' bgcolor="#ffcc00"':'')+' style="'+th+'">'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+r.map(function(c){return '<td style="'+td+'">'+c+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table>';
  };
  var sec=function(title,n){ if(cp) return SP+SP+'<table cellspacing="0" cellpadding="0" width="100%" style="border-collapse:collapse;width:100%"><tr><td bgcolor="#1a1a1a" style="'+F+'background:#1a1a1a;color:#ffcc00;padding:4px 10px;font-size:17px;font-weight:bold">'+esc(title)+' ('+n+')</td></tr></table>'; return '<div style="'+F+'font-size:17px;font-weight:bold;background:#1a1a1a;color:#ffcc00;padding:4px 8px;margin:28px 0 4px">'+esc(title)+' ('+n+')</div>';};
  var rt=function(r,n){ if(cp) return SP+'<p style="margin:0 0 4px;'+F+'font-size:14px;font-weight:bold;color:#d40511"><b><font color="#d40511" style="color:#d40511;font-weight:bold">Route '+esc(r)+'</font></b> <span style="font-weight:normal;color:#666b73">('+n+')</span></p>'; return '<div style="'+F+'font-size:14px;font-weight:bold;margin:16px 0 3px">Route '+esc(r)+' <span style="font-weight:normal;color:#666b73">('+n+')</span></div>';};
  var byRoute=function(list,fn){var m={},o=[]; list.forEach(function(x){var k=fn(x); if(!m[k]){m[k]=[];o.push(k);} m[k].push(x);}); o.sort(function(x,y){return x.localeCompare(y,undefined,{numeric:true});}); return o.map(function(k){return [k,m[k]];});};
  var any=false;
  SECTIONS.forEach(function(s){
    var list=mailList(s); if(!list.length) return; any=true;
    var cols=MCOLS[s.type].filter(function(k){return k!=='route';});
    if(s.type!=='ROUTEA'&&s.type!=='AUTH'&&cols.indexOf('bord')<0) cols.splice(cols.indexOf('cmt')<0?cols.length:cols.indexOf('cmt'),0,'bord');
    h+=sec(s.title+(s.type==='TW'?' — tolérance '+twLabel():''),list.length);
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
      h+=rt(rg[0],l.length)+tbl(head,rows);
    });
  });
  var nl=mailNotes();
  if(nl.length){ any=true; h+=sec('Route Notes',nl.length);
    byRoute(nl,function(n){return n.routeLabel;}).forEach(function(rg){
      h+=rt(rg[0],rg[1].length)+tbl(['Note','Date et heure','Saisi par'],rg[1].map(function(n){return [esc(n.note),esc(fmtWhen(n.when)),esc(n.by)];}));
    });
  }
  if(!any) h+='<div style="'+F+'">Aucune anomalie pour ce partenaire.</div>';
  mailG=keep; return h+'</div>';
}
function mkOff(key){
  var d=document.createElement('div'); d.style.cssText='position:absolute;left:-10000px;top:0;width:1000px;background:#fff;color:#1a1a1a;text-align:left;padding:14px;box-sizing:border-box'; d.innerHTML=repMailHTML(key); document.body.appendChild(d); return d;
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
function pdfReport(btn,key){
  flashBtn(btn,'…');
  var off=null, label=(groups().filter(function(g){return g.key===key;})[0]||{label:'rapport'}).label;
  loadPdf().then(function(){ off=mkOff(key); return off; }).then(function(box){
    return html2canvas(box,{scale:2,backgroundColor:'#ffffff',useCORS:true}).then(function(cv){
      if(box.parentNode) box.parentNode.removeChild(box);
      var pdf=new window.jspdf.jsPDF({unit:'pt',format:'a4'}), M=24, iw=595.28-2*M, ratio=iw/cv.width, ph=Math.floor((841.89-2*M)/ratio);
      for(var y=0,p=0;y<cv.height;y+=ph,p++){
        var h=Math.min(ph,cv.height-y), s=document.createElement('canvas'); s.width=cv.width; s.height=h;
        var cx=s.getContext('2d'); cx.fillStyle='#fff'; cx.fillRect(0,0,s.width,h); cx.drawImage(cv,0,y,cv.width,h,0,0,cv.width,h);
        if(p) pdf.addPage();
        pdf.addImage(s.toDataURL('image/jpeg',0.92),'JPEG',M,M,iw,h*ratio);
      }
      var name='rapport-debrief-'+label.replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+stamp()+'.pdf';
      dlBlob(name,pdf.output('blob'));
    });
  }).then(function(){flashBtn(btn,'PDF prêt ✓');},function(){ if(off&&off.parentNode) off.parentNode.removeChild(off); flashBtn(btn,'Échec PDF'); });
}
/* ---------- analyse des fichiers ---------- */
function run(){
  var d={NR:[],DB:[],FP:[],DLV:[],PCK:[],notes:[]};
  files.forEach(function(f){ if(f.kind==='DEBRIEF') d.notes=d.notes.concat(f.notes); else if(d[f.kind]) d[f.kind]=d[f.kind].concat(f.rows); });
  result=files.some(function(f){return f.kind!=='UNK'&&f.kind!=='MP';}) ? CD.analyse(d,{}) : null;
  if(!files.length||!result){view='work';showFiles=true;}
  render();
}

/* ---------- journées : préparation, fusion, chiffres ---------- */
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
    if(f.kind==='DEBRIEF'){ Object.keys(f.partners||{}).forEach(function(r){get(r);}); return; }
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
  if(!x.members||!y.members||(x.type!=='GEO'&&x.type!=='DB'&&x.type!=='SIGN'&&x.type!=='AUTH')) return false;
  if((x.signataire||'')!==(y.signataire||'')) return false;
  var k={}; x.members.forEach(function(m){k[mKey(m)]=1;}); return y.members.some(function(m){return k[mKey(m)];});
}
function union(a,b,key){var seen={}, out=[]; (a||[]).concat(b||[]).forEach(function(v){var k=key(v); if(!seen[k]){seen[k]=1;out.push(v);}}); return out;}
function merge(old,neu){
  var o=JSON.parse(JSON.stringify(old));
  o.s=Object.assign({},o.s,neu.s); o.ok=o.ok||neu.ok; o.fac=o.fac||neu.fac; o.p=(o.p&&o.p.name)?o.p:neu.p;
  o.l=union(o.l,neu.l,lineKey); o.n=union(o.n,neu.n,noteKey);
  neu.a.forEach(function(a){
    var e=o.a.filter(function(x){return sameAnomaly(x,a);})[0];
    if(!e){o.a.push(a);return;}
    if(a.members){e.members=union(e.members,a.members,mKey); if(e.type==='GEO'){e.cpc={}; e.members.forEach(function(m){e.cpc[m.cp]=(e.cpc[m.cp]||0)+1;}); e.checkpoint=Object.keys(e.cpc).join(' / '); e.cpsText=Object.keys(e.cpc).map(function(c){return c+(e.cpc[c]>1?' ×'+e.cpc[c]:'');}).join(' · '); e.count=e.members.length;}}
    if(a.hwbs){e.hwbs=union(e.hwbs,a.hwbs,String); if(e.type==='SIGN'||e.type==='AUTH'){e.bordereau=e.hwbs.join(', '); e.count=Math.max(e.count||1,a.count||1,e.hwbs.length);}}
    if(a.items){e.items=union(e.items,a.items,function(i){return [i.cp,i.hwb,C(i.customer),C(i.address)].join('|');}); e.parcels=e.count=e.items.length; e.stops=new Set(e.items.map(function(i){return i.customer+'|'+i.address;})).size;}
    e.d=e.d||{};
    if(a.d&&a.d.status&&!a.d.auto){e.d.status=a.d.status;delete e.d.auto;}
    if(a.d&&a.d.comment) e.d.comment=a.d.comment;
  });
  return o;
}
function effective(a){ var d=a.d||{}; if(d.status&&!d.auto) return d.status; return hasRule(a)?'excused':''; }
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
  d.a.forEach(function(a){ if(effective(a)!=='excused') st.an[a.type]=(st.an[a.type]||0)+1; });
  return st;
}
function toRow(route,d){ var p=d.p||{}; return {route:route,partenaire:p.name||'',kind:p.kind||'',vol:'',nh:'',ca:'',stats:JSON.stringify(stats(d)),data:JSON.stringify({a:d.a,n:d.n,l:d.l,s:d.s,ok:d.ok,fac:d.fac,p:d.p})}; }
function parseData(r){ var d={}; try{d=JSON.parse(r.data||'{}')||{};}catch(e){} d.a=d.a||[];d.l=d.l||[];d.n=d.n||[];d.s=d.s||{}; return d; }
var fdate=function(d){return d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'';};
var jour=function(d){return d?new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'';};
var savedDates=function(){return IDX?[...new Set(IDX.map(function(r){return r.date;}))].sort():[];};

/* ---------- enregistrer / ouvrir / supprimer ---------- */
function busy(v){loading=v; $('#loading').classList.toggle('on',v);}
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
    '<div class="actions"><button type="button" class="rf" id="s-no">Annuler</button><button type="button" class="rf pri" id="s-go" disabled>Enregistrer</button></div>';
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
  $('#overlaySave').classList.remove('on'); busy(true);
  try{
    var old={}; (await api('dbf_day',{date:date})).forEach(function(r){old[r.route]=parseData(r);});
    var rows=Object.keys(by).map(function(r){return toRow(r,old[r]?merge(old[r],by[r]):by[r]);});
    IDX=(await api('dbf_save',{date:date,rows:rows})).rows;
    anDate=date; toast('Journée du '+fdate(date)+' enregistrée');
    await openDay(date);
  }catch(e){ toast(e.message||'Enregistrement impossible'); }
  busy(false); render();
}
function leaveDay(){
  if(mode!=='day') return;
  flushDay(); mode='import'; dayDate=''; daySt={}; files=stash.files; result=stash.result; showFiles=stash.showFiles; stash=null; view='work'; repTab=null; showExc={};
}
async function openDay(date){
  busy(true);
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
  busy(false); render();
}
var dirty={};
function saveDay(all){
  if(mode!=='day') return;
  if(all) Object.keys(daySt).forEach(function(r){dirty[r]=1;});
  else if(cur) dirty[cur.r0]=1;
  clearTimeout(saveT); saveT=setTimeout(flushDay,700);
}
function flushDay(){
  clearTimeout(saveT); var l=Object.keys(dirty); dirty={}; if(!l.length||mode!=='day') return;
  var rows=l.filter(function(r){return daySt[r];}).map(function(r){
    var d=daySt[r];
    d.a=result.anomalies.filter(function(a){return a.r0===r;}).map(function(a){var o=JSON.parse(JSON.stringify(a)); delete o.id; delete o.r0; var x=dec(a); o.d={}; if(x.status)o.d.status=x.status; if(x.auto)o.d.auto=true; if(x.comment)o.d.comment=x.comment; return o;});
    return toRow(r,d);
  });
  if(rows.length) api('dbf_save',{date:dayDate,rows:rows}).then(function(x){IDX=x.rows;}).catch(function(e){toast(e.message||'Décision non enregistrée');});
}
async function delDay(){
  var d=dayDate; if(!d||!await ask('Supprimer la journée','Les chiffres et anomalies du '+fdate(d)+' seront définitivement effacés.','Supprimer')) return;
  busy(true);
  try{ dirty={}; IDX=(await api('dbf_del',{date:d})).rows; leaveDay(); anDate=''; toast('Journée supprimée'); }catch(e){toast(e.message||'Suppression impossible');}
  busy(false); render();
}
function resetImport(){
  if(!resetArm){resetArm=true;clearTimeout(resetT);resetT=setTimeout(function(){resetArm=false;render();},5000);render();return;}
  clearTimeout(resetT);resetArm=false;store={};persist();showExc={};files=[];errs=[];result=null;view='work';showFiles=true;run();
}
function downloadXlsx(){ loadXlsx().then(function(){ dlBlob('rapport-debrief-'+stamp()+'.xlsx',new Blob([buildXlsx()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); }).catch(function(e){toast(e.message);}); }

/* ---------- écran ---------- */
var TABS=[['brief','Briefing'],['anom','Anomalies'],['routes','Routes'],['motifs','Motifs'],['set','Réglages']];
function toolsHTML(){
  var h='<div class="dbtabs" role="tablist">'+TABS.map(function(t){return '<button type="button" class="dbtab'+(tab===t[0]?' on':'')+'" role="tab" aria-selected="'+(tab===t[0])+'" data-tab="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div><div class="dbr">';
  var dates=savedDates().slice().reverse();
  if(tab==='anom'){
    h+='<select id="daySel" aria-label="Journée affichée"><option value="">Nouvel import</option>'+dates.map(function(d){return '<option value="'+d+'"'+(mode==='day'&&dayDate===d?' selected':'')+'>'+fdate(d)+' (enregistrée)</option>';}).join('')+'</select>';
    if(result){
      if(mode==='import') h+='<button type="button" class="rf pri" id="saveBtn">Enregistrer</button><button type="button" class="rf" id="filesBtn">Fichiers</button>';
      h+='<button type="button" class="rf'+(view==='report'?' pri':'')+'" id="repBtn">Rapports</button>';
      if(view==='report') h+='<button type="button" class="rf" id="xlsBtn">Excel</button>';
    }
    h+='<button type="button" class="rf" id="rulesBtn">Toujours excusés'+(Object.keys(rules).length?' ('+Object.keys(rules).length+')':'')+'</button>';
    if(mode==='day') h+='<button type="button" class="rf r" id="delDay">Supprimer la journée</button>';
    else if(files.length||result) h+='<button type="button" class="rf'+(resetArm?' r':'')+'" id="resetBtn">'+(resetArm?'Confirmer la remise à zéro ?':'Remettre à zéro')+'</button>';
  } else if(tab!=='set'&&dates.length){
    h+='<label class="mu" for="anSel">Journée</label><select id="anSel">'+dates.map(function(d){return '<option value="'+d+'"'+(anDate===d?' selected':'')+'>'+fdate(d)+'</option>';}).join('')+'</select>';
  }
  return h+'</div>';
}
function dayHead(){ return '<div class="banner ok">Journée enregistrée du '+esc(jour(dayDate))+' : tes décisions et commentaires sont sauvegardés automatiquement.</div>'; }
function render(){
  if(!root) return;
  var dates=savedDates();
  if(tab===null&&IDX!==null) tab=dates.length?'brief':'anom';
  if(!anDate||dates.indexOf(anDate)<0) anDate=dates[dates.length-1]||'';
  $('#loading').classList.toggle('on',loading||IDX===null&&idxBusy);
  if(IDX===null){ $('#tools').innerHTML=''; $('#bar').innerHTML=''; $('#main').innerHTML=idxBusy?'':'<div class="banner bad">Données non chargées. <button type="button" class="rf" id="retry">Réessayer</button></div>'; return; }
  $('#tools').innerHTML=toolsHTML();
  $('#bar').innerHTML=tab==='anom'&&result&&view==='work'&&!loading?barHTML():'';
  var main=$('#main');
  main.innerHTML=tab==='anom'?(view==='report'&&result?reportView():workView()):tab==='set'?setView():!dates.length?'<section class="zone"><div class="empty">Aucune journée enregistrée. Importe les fichiers dans « Anomalies » puis clique sur « Enregistrer ».</div></section>':tab==='brief'?briefView():tab==='routes'?routesView():motifsView();
}

/* ---------- chiffres, tendances ---------- */
function an(){ return AN.build(IDX,SET); }
function delta(cur,ref){
  if(cur===null||ref===null||ref===undefined) return '<span class="dl nt">—</span>';
  var d=Math.round((cur-ref)*10)/10;
  return d===0?'<span class="dl nt">= stable</span>':'<span class="dl '+(d>0?'ko':'ok')+'">'+(d>0?'▲ +':'▼ ')+AN.fmt(d)+'</span>';
}
function tile(label,c){
  return '<div class="kpi"><span class="kl">'+esc(label)+'</span><b>'+AN.fmt(c.cur)+'</b><div class="kd"><span>J-1 '+AN.fmt(c.j1)+'</span>'+delta(c.cur,c.j1)+'</div><div class="kd"><span>S-1 '+AN.fmt(c.s1)+'</span>'+delta(c.cur,c.s1)+'</div></div>';
}
function daySum(A,f){ return function(d){ var l=Object.values(A.routes).map(function(r){return r.days[d];}).filter(function(x){return x&&x.pu!==null;}); return l.length?l.reduce(function(t,x){return t+(f(x)||0);},0):null; }; }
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
function badge(x){ if(!x) return '<span class="b nt">pas de données</span>'; if(x.surv) return '<span class="b ko">Sous surveillance</span>'; if(x.amel) return '<span class="b ok">En amélioration</span>'; return '<span class="b nt">RAS</span>'; }
var EV={entree:'ko',rechute:'ko',sortie:'ok',amel:'ok'};
function eventsHTML(list,withRoute){
  if(!list.length) return '<div class="empty">Aucun changement de statut pour l\'instant.</div>';
  return '<div class="tw"><table class="simple"><thead><tr><th>Date</th>'+(withRoute?'<th>Route</th>':'')+'<th>Changement</th><th>Pourquoi</th></tr></thead><tbody>'+list.map(function(e){return '<tr><td>'+fdate(e.date)+'</td>'+(withRoute?'<td><button type="button" class="lk" data-route="'+esc(e.route)+'">'+esc(e.route)+'</button></td>':'')+'<td><span class="b '+EV[e.t]+'">'+esc(e.l)+'</span></td><td>'+esc(e.why)+'</td></tr>';}).join('')+'</tbody></table></div>';
}
var IB={warn:'<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17v.5"/>',up:'<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',aim:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>'};
function bico(n,c){return '<span class="bic '+c+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+IB[n]+'</svg></span>';}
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
  var h='<section class="zone brief"><div class="zh"><h2>Briefing qualité quotidien <span class="dbadge">'+esc(jour(D))+'</span></h2></div>';
  if(incomplete) h+='<div class="partial">'+incomplete+' route'+(incomplete>1?'s':'')+' sans chiffre complet ce jour-là (NR, FP ou DB manquant) : non comptée'+(incomplete>1?'s':'')+'.</div>';
  h+='<div class="kpis">'+tile('PU loupés',cmp(function(d){return A.avg[d]?A.avg[d].total:null;}))+tile('Not Ready',cmp(daySum(A,function(x){return x.st.nr;})))+tile('Futile Pickup',cmp(daySum(A,function(x){return x.st.fp;})))+tile('Faux DB',cmp(daySum(A,function(x){return x.st.db;})))+
    '<div class="kpi off"><span class="kl">Volume · Taux · NH · CA</span><b>—</b><div class="kd"><span>Source à définir dans le Rapport de Debrief</span></div></div></div>';
  var li=function(l,vide){return l.length?'<ul>'+l.join('')+'</ul>':'<div class="empty">'+vide+'</div>';};
  h+='<div class="bblocks"><div class="bbl">'+bico('warn','ko')+'<div><h3>Routes nécessitant une attention</h3>'+li(att.map(function(o){return '<li><button type="button" class="lk" data-route="'+esc(o.r.route)+'">'+esc(o.r.route)+'</button> <span class="b nt">'+o.x.score+'/100</span> '+o.x.reasons.map(function(z){return '<span title="'+esc(z.d)+'">'+esc(z.l.toLowerCase())+'</span>';}).join(' · ')+'<div class="mu">'+esc(o.x.reasons.map(function(z){return z.d;}).join(' ; '))+(o.r.partner?' — '+esc(o.r.partner):'')+'</div></li>';}),'Aucune route à signaler.')+'</div></div>';
  h+='<div class="bbl">'+bico('up','ok')+'<div><h3>Améliorations constatées</h3>'+li(good.map(function(o){return '<li><button type="button" class="lk" data-route="'+esc(o.r.route)+'">'+esc(o.r.route)+'</button> '+esc(o.t)+'</li>';}),'Pas d\'amélioration marquante.')+'</div></div>';
  h+='<div class="bbl">'+bico('aim','nt')+'<div><h3>Actions recommandées</h3>'+li(act.map(function(a){return '<li>'+esc(a)+'</li>';}),'Rien de particulier à faire.')+'</div></div></div>';
  if(dates.length<3) h+='<div class="mu" style="margin-top:8px">'+dates.length+' journée'+(dates.length>1?'s':'')+' enregistrée'+(dates.length>1?'s':'')+' : les alertes de récidive et de dégradation deviennent fiables à partir de 3 journées.</div>';
  h+='</section>';
  var tot=A.dates.map(function(d){return A.avg[d].total;});
  h+='<section class="zone"><div class="zh"><h2>PU loupés, toutes routes</h2></div>'+chart(A.dates,tot,'PU loupés par journée')+'</section>';
  var ev=[]; Object.values(A.routes).forEach(function(r){ev=ev.concat(r.events);}); ev=ev.filter(function(e){return e.date<=D;}).sort(function(a,b){return b.date.localeCompare(a.date)||a.route.localeCompare(b.route);}).slice(0,60);
  return h+'<section class="zone"><div class="zh"><h2>Historique des statuts</h2></div>'+eventsHTML(ev,true)+'</section>';
}
function topMotif(x){ var k=Object.keys(x.motifs).sort(function(a,b){return x.motifs[b]-x.motifs[a];})[0]; return k?k+' (×'+x.motifs[k]+')':'—'; }
/* motifs d'une série de journées (route ou ensemble) : nouveau, en hausse, persistant */
function motifTable(dates,get,D,S,clic){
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
  return '<div class="tw"><table class="simple"><thead><tr><th>Motif</th><th>Ce jour</th><th>J-1</th><th>Moy. S-1</th><th>Évolution</th></tr></thead><tbody>'+l.map(function(o){return '<tr'+(clic&&selMotif===o.k?' class="sel"':'')+'><td>'+(clic?'<button type="button" class="lk" data-motif="'+esc(o.k)+'">'+esc(o.k)+'</button>':esc(o.k))+'</td><td><b>'+AN.fmt(o.c.cur)+'</b></td><td>'+AN.fmt(o.c.j1)+'</td><td>'+AN.fmt(o.c.s1)+'</td><td>'+o.tags.map(function(t){return '<span class="b '+t[0]+'">'+t[1]+'</span>';}).join(' ')+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function routesView(){
  var A=an(), D=anDate;
  var l=Object.values(A.routes).map(function(r){return {r:r,x:r.days[D]&&r.days[D].pu!==null?r.days[D]:null};});
  l.sort(function(p,q){return (q.x?q.x.score:-1)-(p.x?p.x.score:-1)||p.r.route.localeCompare(q.r.route);});
  if(!selRoute||!A.routes[selRoute]) selRoute=l[0]?l[0].r.route:'';
  var h='<div class="split"><section class="zone"><div class="zh"><h2>Routes</h2><span class="mu">classées par note de surveillance</span></div><div class="tw"><table class="simple"><thead><tr><th>Route</th><th>Note</th><th>Statut</th><th>PU</th><th>J-1</th><th>S-1</th><th>Motif principal</th></tr></thead><tbody>';
  l.forEach(function(o){
    var r=o.r, c=AN.compare(function(d){var x=r.days[d]; return x?x.pu:null;},A.dates,D), x=o.x;
    h+='<tr data-route="'+esc(r.route)+'" tabindex="0" class="pick'+(selRoute===r.route?' sel':'')+'"><td><b>'+esc(r.route)+'</b>'+(r.partner?'<div class="mu">'+esc(r.partner)+'</div>':'')+'</td><td>'+(x?'<span class="score s'+(x.score>=60?3:x.score>=35?2:1)+'">'+x.score+'</span>':'—')+'</td><td>'+badge(x)+'</td><td><b>'+AN.fmt(c.cur)+'</b></td><td>'+delta(c.cur,c.j1)+'</td><td>'+delta(c.cur,c.s1)+'</td><td>'+esc(x?topMotif(x):'—')+'</td></tr>';
  });
  h+='</tbody></table></div></section>';
  var r=A.routes[selRoute];
  if(r){
    var x=r.days[D], dts=A.dates;
    h+='<section class="zone" id="rdet"><div class="zh"><div><h2>'+esc(r.route)+'</h2>'+(r.partner?'<div class="mu">'+esc(r.partner)+'</div>':'')+'</div>'+badge(x&&x.pu!==null?x:null)+'</div>';
    if(x&&x.reasons&&x.reasons.length) h+=x.reasons.map(function(z){return '<div class="banner bad">'+esc(z.l)+' — '+esc(z.d)+'</div>';}).join('');
    h+='<h3 class="rh">PU loupés par journée</h3>'+chart(dts,dts.map(function(d){var y=r.days[d];return y?y.pu:null;}),'PU loupés de la route '+r.route);
    h+='<h3 class="rh">Motifs au '+fdate(D)+'</h3>'+motifTable(dts,function(d){var y=r.days[d];return y&&y.pu!==null?y.motifs:null;},D,A.S,false);
    h+='<h3 class="rh">Changements de statut</h3>'+eventsHTML(r.events.filter(function(e){return e.date<=D;}).slice().reverse(),false);
    h+='<h3 class="rh">Autres anomalies au '+fdate(D)+'</h3><div class="tb">'+(x&&x.st.an?SECTIONS.map(function(s){var n=x.st.an[s.type]||0; return '<span class="b '+(n?'wn':'nt')+'">'+esc(s.title)+' : '+n+'</span>';}).join(''):'<span class="mu">pas de données</span>')+'</div></section>';
  }
  return h+'</div>';
}
function motifsView(){
  var A=an(), D=anDate;
  var total=function(d){ var out=null, who={}; Object.values(A.routes).forEach(function(r){var x=r.days[d]; if(!x||x.pu===null) return; out=out||{}; Object.keys(x.motifs).forEach(function(k){out[k]=(out[k]||0)+x.motifs[k];});}); return out; };
  var cache={}, get=function(d){return d in cache?cache[d]:(cache[d]=total(d));};
  var h='<div class="split"><section class="zone"><div class="zh"><h2>Motifs, toutes routes</h2></div>'+motifTable(A.dates,get,D,A.S,true)+'</section><section class="zone"><div class="zh"><h2>'+esc(selMotif||'Courbe d\'un motif')+'</h2></div>';
  if(selMotif){
    h+=chart(A.dates,A.dates.map(function(d){var m=get(d);return m?(m[selMotif]||0):null;}),'Évolution du motif '+selMotif);
    var rs=Object.values(A.routes).map(function(r){var x=r.days[D];return {r:r.route,n:x&&x.pu!==null?(x.motifs[selMotif]||0):0};}).filter(function(o){return o.n;}).sort(function(a,b){return b.n-a.n;});
    h+='<h3 class="rh">Routes concernées le '+fdate(D)+'</h3>'+(rs.length?'<div class="tb">'+rs.map(function(o){return '<button type="button" class="rf" data-route="'+esc(o.r)+'">'+esc(o.r)+' ×'+o.n+'</button>';}).join('')+'</div>':'<div class="empty">Aucune.</div>');
  } else h+='<div class="empty">Clique sur un motif pour voir sa courbe et les routes concernées.</div>';
  return h+'</section></div>';
}
var SLAB=[['hautMin','Taux élevé : minimum de PU loupés sur la journée'],['hautRatio','Taux élevé : combien de fois la moyenne des routes'],['recid','Récidive : même motif tant de jours saisis de suite'],['degr','Dégradation : PU loupés en plus par rapport à la moyenne récente'],['base','Dégradation : nombre de journées de cette moyenne récente'],['amel','Amélioration : baisse moyenne de PU loupés'],['rechute','Retour en surveillance = récidive s\'il revient avant tant de journées']];
function setView(){
  var S=Object.assign({},AN.SEUILS,SET);
  var h='<section class="zone"><div class="zh"><h2>Seuils des alertes</h2><div class="tb"><button type="button" class="rf" id="sdef">Valeurs de départ</button><button type="button" class="rf pri" id="ssave">Enregistrer les seuils</button></div></div><div class="seuils">'+SLAB.map(function(s){return '<label><span>'+esc(s[1])+'</span><input type="number" min="1" step="'+(s[0]==='hautRatio'?'0.5':'1')+'" data-seuil="'+s[0]+'" value="'+esc(S[s[0]])+'"></label>';}).join('')+'</div></section>';
  h+='<section class="zone"><div class="zh"><h2>Note de surveillance (sur 100)</h2></div><ul class="expl"><li>Niveau de PU loupés sur les dernières journées : jusqu\'à 35 points</li><li>Fréquence des journées avec PU loupés : jusqu\'à 20 points</li><li>Récurrence d\'un même motif : jusqu\'à 25 points</li><li>Dégradation récente : jusqu\'à 20 points</li><li>Amélioration en cours : 15 points en moins</li></ul><div class="mu">Une journée sans données n\'est jamais comptée comme zéro. Les journées sont conservées 6 mois.</div></section>';
  return h;
}

/* ---------- événements ---------- */
function onClick(e){
  var t=e.target;
  if(t.closest('a.hl')) return;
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
  if(t.closest('#repBtn')){view=view==='report'?'work':'report';render();return;}
  if(t.closest('#xlsBtn')){downloadXlsx();return;}
  if(t.closest('#sdef')){SET={};render();return;}
  if(t.closest('#ssave')){
    var o={}; root.querySelectorAll('[data-seuil]').forEach(function(i){var v=parseFloat(i.value); if(v>0) o[i.getAttribute('data-seuil')]=v;});
    SET=o; api('dbf_cfg_save',{cle:'seuils',valeur:o}).then(function(){toast('Seuils enregistrés');},function(x){toast(x.message);}); render(); return;
  }
  var mo=t.closest('[data-motif]'); if(mo){selMotif=mo.getAttribute('data-motif');render();return;}
  var ro=t.closest('[data-route]'); if(ro){selRoute=ro.getAttribute('data-route');tab='routes';render(); var d=$('#rdet'); if(d&&(!t.closest('tr.pick')||host.clientWidth<980)) d.scrollIntoView({block:'nearest'});return;}
  var ra=t.closest('[data-ract]'); if(ra){var k=ra.getAttribute('data-rkey'), ac=ra.getAttribute('data-ract'); if(ac==='show'){repTab=k;render();} else if(ac==='copy') copyReport(ra,k); else pdfReport(ra,k); return;}
  var tw=t.closest('[data-tw]'); if(tw){twTol=+tw.getAttribute('data-tw');render();return;}
  var rm=t.closest('[data-rm]'); if(rm){var id=+rm.getAttribute('data-rm'); files=files.filter(function(x){return x.id!==id;}); run(); return;}
  var tg=t.closest('[data-toggle]'); if(tg){var k2=tg.getAttribute('data-toggle'); showExc[k2]=!showExc[k2]; render(); return;}
  var nb=t.closest('[data-note]'); if(nb){e.stopPropagation(); openNotes(nb.getAttribute('data-note')); return;}
  var go=t.closest('[data-go]'); if(go){var el=$('#sec-'+go.getAttribute('data-go')); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); return;}
  var row=t.closest('[data-id]'); if(row) openModal(row.getAttribute('data-id'));
}
function addFiles(list){
  var arr=Array.prototype.slice.call(list), bad=[];
  if(mode==='day') leaveDay();
  tab='anom'; busy(true);
  Promise.all(arr.map(function(f){return readFile(f).then(function(x){files.push(x);}).catch(function(err){bad.push(f.name+' : '+err.message);});}))
   .then(function(){ errs=bad; loading=false; showFiles=true; run(); });
}
function closeAll(){ if(layer) ['#overlay','#overlayNote','#overlayRules','#overlaySave'].forEach(function(s){$(s).classList.remove('on');}); cur=null; }
function build(){
  host=document.createElement('div'); host.className='dbfhost';
  var r=host.attachShadow({mode:'open'}); r.innerHTML='<style>'+CSS+'</style><div id="tools" class="dbt"></div><div class="stk"><div id="bar"></div></div><div id="main"></div>'; root=r;
  lhost=document.createElement('div'); lhost.id='dbfLayer'; lhost.style.setProperty('--mc','255,138,31'); document.body.appendChild(lhost);
  var l=lhost.attachShadow({mode:'open'}); layer=l;
  l.innerHTML='<style>'+CSS+'</style>'+
   '<div class="md" id="overlay"><div class="mb" role="dialog" aria-modal="true"><button class="mx" id="m-close" type="button" aria-label="Fermer">×</button><h2 id="m-title">Anomalie</h2><div class="mgrid"><div><div id="m-dl" class="kvs"></div><div id="m-extra" style="margin-bottom:12px"></div><div><label class="lbl" for="m-comment">Commentaire</label><textarea id="m-comment" placeholder="Ex : client prévenu par SMS, adresse correcte…"></textarea></div></div><aside class="nside" id="m-notes" hidden></aside></div><div class="actions" id="m-actions"></div></div></div>'+
   '<div class="md" id="overlayNote"><div class="mb" role="dialog" aria-modal="true"><button class="mx" id="n-close" type="button" aria-label="Fermer">×</button><h2 id="n-title">Route Notes</h2><div id="n-body"></div></div></div>'+
   '<div class="md" id="overlayRules"><div class="mb" role="dialog" aria-modal="true"><button class="mx" id="r-close" type="button" aria-label="Fermer">×</button><h2>Clients toujours excusés</h2><div id="r-body"></div></div></div>'+
   '<div class="md" id="overlaySave"><div class="mb" role="dialog" aria-modal="true" style="width:min(520px,100%)"><button class="mx" id="s-close" type="button" aria-label="Fermer">×</button><h2>Enregistrer la journée</h2><div id="s-body"></div></div></div>'+
   '<div id="loading" role="status" aria-live="polite"><div class="ld"><div class="spin" aria-hidden="true"></div>Patienter…</div></div>';
  var theme=function(){var dk=document.documentElement.getAttribute('data-theme')!=='light'; host.classList.toggle('dk',dk); lhost.classList.toggle('dk',dk);};
  theme(); new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  r.addEventListener('click',onClick);
  r.addEventListener('change',function(e){
    var t=e.target;
    if(t.id==='file'){ if(t.files.length) addFiles(t.files); t.value=''; return; }
    if(t.id==='daySel'){ if(t.value) openDay(t.value); else { leaveDay(); render(); } return; }
    if(t.id==='anSel'){ anDate=t.value; render(); return; }
    var fid=t.getAttribute('data-fid');
    if(fid){ var f=files.filter(function(x){return x.id===+fid;})[0]; if(f){f.kind=t.value; run();} }
  });
  r.addEventListener('keydown',function(e){var row=e.target.closest&&e.target.closest('tr[data-route],[data-id]'); if(row&&(e.key==='Enter'||e.key===' ')){e.preventDefault(); if(row.hasAttribute('data-id')) openModal(row.getAttribute('data-id')); else row.click();}});
  var over=function(e,on){var d=e.target.closest&&e.target.closest('#drop'); if(d) d.classList.toggle('over',on);};
  r.addEventListener('dragenter',function(e){over(e,true);}); r.addEventListener('dragleave',function(e){over(e,false);});
  r.addEventListener('dragover',function(e){e.preventDefault(); over(e,true);});
  r.addEventListener('drop',function(e){e.preventDefault(); over(e,false); if(tab==='anom'&&e.dataTransfer&&e.dataTransfer.files.length) addFiles(e.dataTransfer.files);});
  l.addEventListener('input',function(e){ if(e.target.id==='s-date') saveWarn(); });
  l.addEventListener('change',function(e){ if(e.target.id==='s-date') saveWarn(); });
  l.addEventListener('click',function(e){
    var t=e.target, id=t.id;
    if(t.closest('a.hl')) return;
    if(id==='overlaySave'||id==='s-close'||id==='s-no'){$('#overlaySave').classList.remove('on');return;}
    if(id==='s-go'){doSave();return;}
    if(id==='overlayNote'||id==='n-close'){$('#overlayNote').classList.remove('on');return;}
    if(id==='overlayRules'||id==='r-close'){$('#overlayRules').classList.remove('on');render();return;}
    var u=t.closest('[data-unrule]'); if(u){delete rules[u.getAttribute('data-unrule')]; saveRules(); openRules(); render(); return;}
    if(id==='overlay'||id==='m-close'){closeModal(true);return;}
    if(!cur) return;
    var a=cur;
    if(id==='m-exc'){commit(a,'excused');closeModal(false);}
    else if(id==='m-chk'){commit(a,'check');closeModal(false);}
    else if(id==='m-conf'){commit(a,'confirmed');closeModal(false);}
    else if(id==='m-reset'){commit(a,hasRule(a)?'todo':null);closeModal(false);}
    else if(id==='m-always'){nmsOf(a).forEach(function(n){rules[a.type+'|'+CD.clean(n)]={type:a.type,name:n};}); commit(a,null); saveRules(); closeModal(false);}
    else if(id==='m-unrule'){ruleKeys(a).forEach(function(k){delete rules[k];}); commit(a,null); saveRules(); closeModal(false);}
  });
  document.addEventListener('keydown',function(e){ if(e.key!=='Escape'||!layer.querySelector('.md.on')) return; e.stopPropagation(); if($('#overlay').classList.contains('on')) closeModal(true); closeAll(); },true);
}
function loadIndex(){
  if(idxBusy) return; idxBusy=true; render();
  api('dbf_index').then(function(x){ IDX=x.rows||[]; SET=(x.cfg&&x.cfg.seuils)||{}; rules=(x.cfg&&x.cfg.regles)||{}; idxBusy=false; render(); },function(e){ idxBusy=false; render(); toast(e.message||'Chargement impossible'); });
}
function mount(box){
  if(!host) build();
  if(box.firstChild!==host){ box.innerHTML=''; box.appendChild(host); }
  closeAll();
  if(IDX===null) loadIndex(); else { render(); api('dbf_index').then(function(x){ IDX=x.rows||[]; rules=(x.cfg&&x.cfg.regles)||{}; SET=(x.cfg&&x.cfg.seuils)||{}; render(); }).catch(function(){}); }
}
function leave(){ if(layer){ if(mode==='day') flushDay(); closeAll(); } }
return {mount:mount, leave:leave, _:{addFiles:function(l){addFiles(l);}, entries:function(list){list.forEach(function(x){x.id=++uid;files.push(x);}); tab='anom'; run();}, collect:collect, stats:stats, merge:merge}};

})();
