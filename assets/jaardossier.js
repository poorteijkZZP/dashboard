/*
 * Jaardossier ZZP: paneel onder Jaarwerk met balansspecificaties, fiscale positie en privégebruik,
 * plus de fiscale parameters per jaar in Beheer. Rekenregels staan in jdcalc.js.
 */
(function () {
  var C = window.JDCALC;
  var timers = {};
  var JDUI = {};
  // Per klant: adres van de SharePoint-map met de jaardossiers; de jaarmap is dat adres plus het jaar
  function spUrl(basis, jaar) {
    if (!basis) return '';
    try {
      var u = new URL(basis.trim());
      var id = u.searchParams.get('id');
      if (id) { u.searchParams.set('id', id.replace(/\/+$/, '') + '/' + jaar); u.search = u.search.replace(/\+/g, '%20'); return u.toString(); }
      u.pathname = u.pathname.replace(/\/+$/, '') + '/' + encodeURIComponent(String(jaar));
      return u.toString();
    } catch (e) { return ''; }
  }
  function deelLink(basis) { return /\/:[a-z]:\//i.test(basis || ''); }
  function laadSp(app) {
    if (app.state.jdSpK || app.__jdSpLaden) return;
    if (STORE.live && !app.state.me) return;
    app.__jdSpLaden = true;
    STORE.loadSpUrls().then(function (o) { app.__jdSpLaden = false; app.setState({ jdSpK: o || {} }); }).catch(function () { app.__jdSpLaden = false; app.setState({ jdSpK: {} }); });
  }
  function basisVan(app, id) { return (app.state.jdSpK || {})[id] || ''; }
  function zetBasis(app, id, v) {
    app.setState(function (st) { var k = Object.assign({}, st.jdSpK || {}); k[id] = v; return { jdSpK: k }; });
    clearTimeout(timers['spk' + id]);
    timers['spk' + id] = setTimeout(function () { delete timers['spk' + id]; STORE.saveVervoer(id, { sp_url: (v || '').trim() || null }).catch(function (e) { app.setState({ saveErr: 'SharePoint-adres opslaan mislukt: ' + e.message + '. Is schema.sql al opnieuw uitgevoerd?' }); }); }, 700);
  }
  function laadStatus(app) {
    if (app.state.jdStatus || app.__jdStLaden) return;
    if (STORE.live && !app.state.me) return;
    app.__jdStLaden = true;
    laadParams(app);
    STORE.loadJdStatus(JAAR - 1).then(function (o) { app.__jdStLaden = false; app.setState({ jdStatus: o || {} }); }).catch(function () { app.__jdStLaden = false; app.setState({ jdStatus: {} }); });
  }
  var FP_INVOER = ['resultaat', 'relatie', 'repr', 'lunch', 'boetes', 'overig', 'uren', 'starter', 'overigOa'];
  // Markering bij de knop Fiscale positie: dossier begonnen maar niet compleet, of nog geen PDF
  JDUI.fpMarker = function (app, c) {
    var st = (app.state.jdStatus || {})[c.id];
    if (!st || !st.fp) return { cls: 'jdopen', tit: 'Fiscale positie openen' };
    var begonnen = FP_INVOER.some(function (k) { var v = st.fp[k]; return v !== undefined && String(v).trim() !== '' && String(v).trim() !== '0'; }) || (st.inv || []).length > 0;
    if (!begonnen) return { cls: 'jdopen', tit: 'Fiscale positie openen' };
    var tar = st.vast ? { t: st.vast.T } : C.tarieven(app.state.jdP || C.STANDAARD, JAAR - 1);
    var compleet = tar ? C.fiscalePositie(st.fp, st.inv || [], st.des || [], tar.t).compleet : false;
    if (!compleet) return { cls: 'jdopen let', tit: 'Let op: fiscale positie is nog niet compleet ingevuld' };
    if (!(st.pdf && st.pdf.op)) return { cls: 'jdopen let', tit: 'Let op: er is nog geen PDF van de fiscale positie gemaakt' };
    return { cls: 'jdopen ok', tit: 'Fiscale positie compleet, PDF gemaakt' };
  };
  function werkStatusBij(app, jd) {
    if (jd.jaar !== JAAR - 1) return;
    app.setState(function (st) { var o = Object.assign({}, st.jdStatus || {}); o[jd.id] = { klant_id: jd.id, fp: jd.nu.fp, inv: jd.nu.inv, des: jd.nu.des, pdf: jd.nu.pdf, vast: jd.nu.vast }; return { jdStatus: o }; });
  }
  JDUI.spHeeft = function (app, c) { return !!spUrl(basisVan(app, c.id), JAAR); };
  JDUI.spOpen = function (app, c, jaar) { var u = spUrl(basisVan(app, c.id), jaar); if (u) window.open(u, '_blank', 'noopener'); };

  function eur(v, dec) {
    if (v === null || v === undefined || v === '' || isNaN(v)) return '';
    var n = dec ? Math.round(v * 100) / 100 : Math.round(v);
    if (n === 0) n = 0;
    return '€ ' + n.toLocaleString('nl-NL', { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 });
  }
  function aanv(t) { return Object.assign({ btwAuto: 0.027, btwAutoLaag: 0.015, btwTarief: 0.21 }, t); }
  // Boekjaren in het jaardossier: vanaf 2026 (eerste jaar met gegevens in het dashboard) tot en met volgend jaar
  var JD_EERSTE_JAAR = 2026;
  // Het geopende jaar en het jaarwerkjaar staan er altijd bij, anders is het keuzeveld leeg
  function jdJaarLijst(open) { var l = []; for (var y = Math.min(JD_EERSTE_JAAR, JAAR - 1, open || JAAR); y <= JAAR + 1; y++) if (y >= JD_EERSTE_JAAR || y === JAAR - 1 || y === open) l.push(y); return l; }
  function buitenJaar(iso, jaar) { return !!iso && String(iso).slice(0, 4) !== String(jaar); }
  // Bedragen in invoervelden met duizendtallen tonen, behalve in het veld waar je op dat moment typt
  function geldTxt(raw) {
    if (raw === undefined || raw === null || String(raw).trim() === '') return '';
    if (/[^0-9.,\-\s]/.test(String(raw))) return String(raw);
    var n = C.num(raw); if (isNaN(n)) return String(raw);
    return Math.round(n).toLocaleString('nl-NL', { maximumFractionDigits: 0 });
  }
  function toon(app, key, raw) { return app.__fk === key ? (raw === undefined || raw === null ? '' : raw) : geldTxt(raw); }
  function volgFocus(app) {
    window.__jdApp = app;
    if (window.__jdFocus) return;
    window.__jdFocus = true;
    document.addEventListener('focusin', function (e) { var k = e.target && e.target.getAttribute ? e.target.getAttribute('data-k') : null; var a = window.__jdApp; if (k && /^[0-9.\-]+$/.test(e.target.value) && e.target.value.indexOf('.') >= 0) { var el = e.target, alles = el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === el.value.length; el.value = el.value.replace(/\./g, ''); if (alles) el.select(); } if (a && a.__fk !== k) { a.__fk = k; if (k) a.forceUpdate(); } });
    document.addEventListener('focusout', function (e) { var k = e.target && e.target.getAttribute ? e.target.getAttribute('data-k') : null; var a = window.__jdApp; if (a && k && a.__fk === k) { a.__fk = null; a.forceUpdate(); } });
  }
  function pct(f) { return (Math.round(f * 10000) / 100).toLocaleString('nl-NL') + '%'; }
  function datumNl(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function tijd(d) { return d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); }
  function wie(app) { return STORE.live ? (app.state.me ? app.state.me.naam : '?') : app.state.role; }
  function kopie(o) { return JSON.parse(JSON.stringify(o)); }

  function zetJd(app, fn) {
    app.setState(function (st) { if (!st.jd) return {}; var jd = Object.assign({}, st.jd); fn(jd); return { jd: jd }; });
  }
  // Opslaan met korte vertraging, per onderdeel, zodat typen niet bij elke toets een opslag geeft
  function bewaar(app, deel) {
    clearTimeout(timers[deel]);
    zetJd(app, function (jd) { jd.bewaard = 'Opslaan…'; });
    timers[deel] = setTimeout(function () { schrijf(app, deel); }, 700);
  }
  var LOGNAAM = { fp: 'fiscale positie', inv: 'fiscale positie', des: 'fiscale positie', motor: 'privégebruik', vervoer: 'privégebruik' };
  function logEenmaal(app, jd, deel) {
    var k = jd.id + ':' + jd.jaar + ':' + LOGNAAM[deel];
    app.__jdGelogd = app.__jdGelogd || {};
    if (app.__jdGelogd[k]) return;
    app.__jdGelogd[k] = true;
    STORE.jdLog(jd.id, 'Jaardossier ' + jd.jaar + ': ' + LOGNAAM[deel] + ' gewijzigd');
  }
  function schrijf(app, deel, forceer) {
    var jd = app.state.jd; if (!jd) return Promise.resolve();
    delete timers[deel];
    if (jd.nu && jd.nu.vast) return Promise.resolve();   // vastgezet dossier: nooit overschrijven
    if (deel === 'vervoer') {
      return STORE.saveVervoer(jd.id, { autos: jd.vervoer.autos, fietsen: jd.vervoer.fietsen })
        .then(function () { zetJd(app, function (j) { j.bewaard = 'Opgeslagen ' + tijd(new Date()); }); logEenmaal(app, jd, deel); })
        .catch(function (e) { zetJd(app, function (j) { j.bewaard = ''; }); app.setState({ saveErr: 'Opslaan mislukt: ' + e.message }); });
    }
    var ik = wie(app);
    return (forceer ? Promise.resolve(null) : STORE.jdVersie(jd.id, jd.jaar)).then(function (v) {
      // Heeft een collega het dossier gewijzigd nadat het hier is geopend? Dan niet stil overschrijven.
      if (v && v.gewijzigd_op && v.gewijzigd_op !== jd.versie && v.gewijzigd_door && v.gewijzigd_door !== ik) {
        zetJd(app, function (j) { j.bewaard = ''; j.conflict = { wie: v.gewijzigd_door, op: v.gewijzigd_op }; });
        return;
      }
      var x = {}; x[deel] = app.state.jd.nu[deel];
      return STORE.saveJd(jd.id, jd.jaar, x).then(function (r) {
        zetJd(app, function (j) { j.bewaard = 'Opgeslagen ' + tijd(new Date()); if (r && r.gewijzigd_op) j.versie = r.gewijzigd_op; });
        if (app.state.jd) werkStatusBij(app, app.state.jd);
        logEenmaal(app, jd, deel);
      });
    }).catch(function (e) { zetJd(app, function (j) { j.bewaard = ''; }); app.setState({ saveErr: 'Jaardossier opslaan mislukt: ' + e.message + '. Is schema.sql al opnieuw uitgevoerd?' }); });
  }
  JDUI.tochOpslaan = function (app) {
    var jd = app.state.jd; if (!jd) return;
    zetJd(app, function (j) { j.conflict = null; });
    Promise.all(['fp', 'inv', 'des', 'motor'].map(function (d) { return schrijf(app, d, true); }));
  };
  function flush(app) { return Promise.all(Object.keys(timers).map(function (d) { clearTimeout(timers[d]); return schrijf(app, d); })); }

  // ---------------------------------------------------------------- Vastzetten en heropenen
  // Bij het afvinken van de fiscale positie bewaren we de parameters en de vervoermiddelen van dat moment bij het dossier.
  // De database weigert daarna wijzigingen in de invoer tot het dossier is heropend.
  var UITLEG_SQL = '. Is de database-update (schema.sql) al uitgevoerd?';
  function verversOpen(app, id, jaar) {
    var jd = app.state.jd;
    app.setState({ jdStatus: null, sigD: null });
    if (jd && jd.id === id && jd.jaar === jaar) JDUI.open(app, { id: id, naam: jd.naam }, jaar, jd.tab, jd.alleenPg);
  }
  JDUI.zetVast = function (app, id, jaar) {
    return flush(app).then(function () { return Promise.all([STORE.loadParams(), STORE.loadJd(id, jaar)]); }).then(function (r) {
      if (r[1].nu.vast) return;
      var tar = C.tarieven(r[0], jaar);
      if (!tar) throw new Error('er zijn geen fiscale parameters voor ' + jaar);
      var v = r[1].vervoer || {}, vast = { op: new Date().toISOString(), wie: wie(app), T: tar.t, parJaar: tar.jaar, vervoer: { autos: v.autos || [], fietsen: v.fietsen || [] } };
      return STORE.saveJd(id, jaar, { vast: vast }).then(function () { STORE.jdLog(id, 'Jaardossier ' + jaar + ': vastgezet'); verversOpen(app, id, jaar); });
    }).catch(function (e) { app.setState({ saveErr: 'Jaardossier ' + jaar + ' vastzetten mislukt: ' + e.message + UITLEG_SQL }); });
  };
  JDUI.heropen = function (app, id, jaar) {
    return STORE.loadJd(id, jaar).then(function (r) {
      if (!r.nu.vast) return;
      return STORE.saveJd(id, jaar, { vast: null }).then(function () { STORE.jdLog(id, 'Jaardossier ' + jaar + ': heropend'); verversOpen(app, id, jaar); });
    }).catch(function (e) { app.setState({ saveErr: 'Jaardossier ' + jaar + ' heropenen mislukt: ' + e.message + UITLEG_SQL }); });
  };

  // ---------------------------------------------------------------- Fiscale signalen (Jaarwerk)
  var SIG = [['btw', 'Btw bij km-registratie of verklaring'], ['ev', 'Einde 60 maanden elektrische auto'], ['evfout', 'Elektrische auto: percentage of drempel past niet bij eerste toelating'], ['evdet', 'Datum eerste toelating ontbreekt'], ['evpct', 'Elektrische auto zonder verlaagd percentage'], ['forfait', 'Btw-forfait naar het lage percentage'], ['yt', 'Youngtimers']];
  function laadSignalen(app) {
    if (app.state.sigD || app.__sigLaden) return;
    if (STORE.live && !app.state.me) return;
    app.__sigLaden = true; laadParams(app);
    Promise.all([STORE.loadPgAlle(JAAR - 1), STORE.loadPgAlle(JAAR)]).then(function (r) { app.__sigLaden = false; var o = {}; o[JAAR - 1] = r[0]; o[JAAR] = r[1]; app.setState({ sigD: o }); })
      .catch(function (e) { app.__sigLaden = false; var o = {}; o[JAAR - 1] = o[JAAR] = { vervoer: {}, jd: {} }; app.setState({ sigD: o, saveErr: 'Fiscale signalen laden mislukt: ' + e.message }); });
  }
  // Cijfers van een klant in een jaar: vastgezet dossier gaat voor de actuele gegevens
  function bronVan(d, id, tar) {
    var j = d.jd[id] || {}, v = j.vast ? j.vast.vervoer : (d.vervoer[id] || {});
    return { jd: j, fp: j.fp || {}, autos: v.autos || [], fietsen: v.fietsen || [], T: j.vast ? j.vast.T : tar && tar.t };
  }
  JDUI.signalen = function (app, s, klanten) {
    laadSignalen(app);
    var out = { jaren: [], groepen: [], open: 0, perKlant: {}, klaar: !!s.sigD }, kies = s.sigJaar || (JAAR - 1);
    [JAAR - 1, JAAR].forEach(function (jaar) {
      var d = (s.sigD || {})[jaar], tar = C.tarieven(s.jdP || C.STANDAARD, jaar), n = 0, lijst = [];
      if (d) klanten.forEach(function (c) {
        var b = bronVan(d, c.id, tar); if (!b.T) return;
        var ok = (d.vervoer[c.id] || {}).signalen || {};
        C.signalen({ autos: b.autos }, jaar, C.metJaar(b.T, jaar), b.fp, ((((s.sigD || {})[jaar - 1] || {}).jd || {})[c.id] || {}).fp).forEach(function (g) {
          var af = ok[g.k]; if (af && !s.sigAlles) return;
          if (!af) { n++; if (jaar === JAAR - 1) out.perKlant[c.id] = (out.perKlant[c.id] || 0) + 1; }
          lijst.push({ soort: g.soort, klant: c.naam, auto: g.auto, t: g.t, af: !!af, cls: af ? 'sigrij af' : 'sigrij', afTxt: af ? 'Afgehandeld door ' + af.wie : '', knop: af ? 'Weer openzetten' : 'Afgehandeld',
            magAf: g.soort !== 'btw', open: function () { JDUI.open(app, c, jaar, 'pg'); },
            zet: function () {
              var w = af ? null : { wie: wie(app), op: new Date().toISOString() };
              STORE.saveSignaal(c.id, g.k, w).then(function () {
                app.setState(function (st) { if (!st.sigD) return {}; var o = Object.assign({}, st.sigD); Object.keys(o).forEach(function (y) { var vv = Object.assign({}, o[y].vervoer), k = Object.assign({}, vv[c.id] || {}), sg = Object.assign({}, k.signalen || {}); if (w) sg[g.k] = w; else delete sg[g.k]; k.signalen = sg; vv[c.id] = k; o[y] = Object.assign({}, o[y], { vervoer: vv }); }); return { sigD: o }; });
              }).catch(function (e) { app.setState({ saveErr: 'Signaal opslaan mislukt: ' + e.message + UITLEG_SQL }); });
            } });
        });
      });
      out.open += n;
      out.jaren.push({ l: String(jaar), n: String(n), cls: jaar === kies ? 'jwseg on' : 'jwseg', pick: function () { app.setState({ sigJaar: jaar }); } });
      if (jaar === kies) out.groepen = SIG.map(function (g) { var r = lijst.filter(function (x) { return x.soort === g[0]; }); return { l: g[1], n: String(r.length), rijen: r }; }).filter(function (g) { return g.rijen.length; });
    });
    return out;
  };

  function laadParams(app) {
    if (app.state.jdP || app.__jdPLaden) return;
    app.__jdPLaden = true;
    STORE.loadParams().then(function (p) { app.__jdPLaden = false; app.setState({ jdP: p }); })
      .catch(function (e) { app.__jdPLaden = false; app.setState({ jdP: kopie(C.STANDAARD), saveErr: 'Fiscale parameters laden mislukt: ' + e.message }); });
  }

  JDUI.open = function (app, c, jaar, tab, alleenPg) {
    jaar = jaar || (JAAR - 1);
    flush(app).then(function () {
      app.setState({ jd: { id: c.id, naam: c.naam, jaar: jaar, tab: alleenPg ? 'pg' : (tab || 'fp'), alleenPg: !!alleenPg, laden: true, bewaard: '' } });
      laadParams(app);
      STORE.loadJd(c.id, jaar).then(function (r) {
        r.nu.specs = r.nu.specs || {}; r.nu.fp = r.nu.fp || {}; r.nu.inv = r.nu.inv || []; r.nu.des = r.nu.des || []; r.nu.motor = r.nu.motor || {};
        if (r.nu.vast) r.vervoer = kopie(r.nu.vast.vervoer || {});
        r.vervoer.autos = r.vervoer.autos || []; r.vervoer.fietsen = r.vervoer.fietsen || [];
        ['relatie', 'repr', 'lunch', 'boetes', 'overig', 'overigOa'].forEach(function (k) { if (r.nu.fp[k] === undefined || r.nu.fp[k] === null || r.nu.fp[k] === '') r.nu.fp[k] = '0'; });
        if (!r.nu.fp.methode) r.nu.fp.methode = '80%-methode';
        if (!r.nu.fp.aow) r.nu.fp.aow = 'Nee';
        if (!r.nu.fp.mkbToepassen) r.nu.fp.mkbToepassen = 'Ja';
        zetJd(app, function (jd) { if (jd.id !== c.id || jd.jaar !== jaar) return; jd.nu = r.nu; jd.vorig = r.vorig; jd.vervoer = r.vervoer; jd.laden = false; jd.versie = r.nu.gewijzigd_op || null; jd.conflict = null; });
      }).catch(function (e) { zetJd(app, function (jd) { jd.laden = false; jd.fout = 'Laden mislukt: ' + e.message + '. Is schema.sql al opnieuw uitgevoerd?'; }); });
    });
  };
  JDUI.sluit = function (app) { flush(app).then(function () { app.setState({ jd: null, sigD: null }); }); };

  // ---------------------------------------------------------------- weergave
  JDUI.vals = function (app, s) {
    volgFocus(app);
    laadSp(app);
    if (s.page === 'jaarwerk') laadStatus(app);
    var out = { jdOpen: !!s.jd };
    var selC = s.sel ? (s.clients || []).filter(function (x) { return x.id === s.sel; })[0] : null;
    if (selC) {
      var kj = s.kjdJaar || (JAAR - 1), basis = basisVan(app, selC.id);
      Object.assign(out, { kjdJaar: String(kj), kjdJaren: jdJaarLijst(Number(kj)).map(function (y) { return { v: String(y), l: 'Boekjaar ' + y }; }),
        kjdKies: function (ev) { app.setState({ kjdJaar: parseInt(ev.target.value, 10) }); },
        kjdPg: function () { JDUI.open(app, selC, kj, 'pg', true); },
        kjdSp: function () { JDUI.spOpen(app, selC, kj); }, kjdSpGeen: !spUrl(basis, kj),
        kjdSpUrl: basis, kjdSpOn: function (ev) { zetBasis(app, selC.id, ev.target.value); },
        kjdSpVb: spUrl(basis, kj) ? 'Jaarmap ' + kj + ': ' + decodeURIComponent(spUrl(basis, kj)) : '',
        kjdSpDeel: deelLink(basis), kjdHeeftVb: !!spUrl(basis, kj) && !deelLink(basis) });
    }
    out.bFiscCls = s.bsub === 'fisc' ? 'sub on' : 'sub';
    out.bFisc = function () { app.setState({ bsub: 'fisc', mutMode: 'menu', editId: null, err: '', mutMsg: '' }); };
    out.showFisc = s.bsub === 'fisc' && s.page === 'beheer';
    if (out.showFisc) { laadParams(app); Object.assign(out, beheerVals(app, s)); }
    if (!s.jd) return out;
    var jd = s.jd, client = (s.clients || []).filter(function (x) { return x.id === jd.id; })[0] || {};
    out.jdNaam = jd.naam; out.jdJaar = String(jd.jaar);
    out.jdJaren = jdJaarLijst(Number(jd.jaar)).map(function (y) { return { v: String(y), l: 'Boekjaar ' + y }; });
    out.jdKiesJaar = function (ev) { JDUI.open(app, client.id ? client : { id: jd.id, naam: jd.naam }, parseInt(ev.target.value, 10), jd.tab, jd.alleenPg); };
    out.jdSluit = function () { JDUI.sluit(app); };
    out.jdStop = function (ev) { ev.stopPropagation(); };
    out.jdSpOpen = function () { JDUI.spOpen(app, client.id ? client : { id: jd.id, naam: jd.naam }, jd.jaar); };
    out.jdSpGeen = !spUrl(basisVan(app, jd.id), jd.jaar);
    out.jdTabs = (jd.alleenPg ? [['pg', 'Privégebruik']] : [['fp', 'Fiscale positie'], ['pg', 'Privégebruik']]).map(function (t) {
      return { l: t[1], cls: jd.tab === t[0] ? 'jdtab on' : 'jdtab', pick: function () { zetJd(app, function (j) { j.tab = t[0]; }); } };
    });
    out.jdLaden = !!jd.laden; out.jdFout = jd.fout || ''; out.jdHeeftFout = !!jd.fout;
    out.jdBewaard = jd.bewaard || '';
    out.jdConflict = !!jd.conflict;
    out.jdConflictTxt = jd.conflict ? jd.conflict.wie + ' heeft dit dossier om ' + tijd(new Date(jd.conflict.op)) + ' gewijzigd terwijl jij het open had. Je laatste wijziging is daarom nog niet opgeslagen.' : '';
    out.jdHerlaad = function () { JDUI.open(app, client.id ? client : { id: jd.id, naam: jd.naam }, jd.jaar, jd.tab, jd.alleenPg); };
    out.jdToch = function () { JDUI.tochOpslaan(app); };
    out.jdKlaar = !jd.laden && !jd.fout && !!jd.nu;
    out.jdTabFp = out.jdKlaar && jd.tab === 'fp' && !jd.alleenPg;
    out.jdTabPg = out.jdKlaar && jd.tab === 'pg';
    if (!out.jdKlaar) return out;

    var P = s.jdP || C.STANDAARD, vast = jd.nu.vast, tar = vast ? { t: vast.T, jaar: vast.parJaar || jd.jaar, eigen: true } : C.tarieven(P, jd.jaar), T = tar ? tar.t : null;
    out.jdVast = !!vast; out.jdNietVast = !vast;
    out.jdVastTxt = vast ? 'Vastgezet op ' + datumNl(vast.op) + ' door ' + vast.wie + '. Wijzigingen in auto’s, fietsen of fiscale parameters veranderen dit dossier niet meer.' : '';
    out.jdZetVast = function () { JDUI.zetVast(app, jd.id, jd.jaar); };
    out.jdHeropen = function () {
      // Heropenen zet ook het vinkje bij Fiscale positie terug, anders lijkt het dossier nog klaar
      if (client.id && jd.jaar === JAAR - 1 && client.fp25) app.upd(client.id, function (n) { n.fp25 = 0; }, 'Fiscale positie ' + jd.jaar + ' teruggezet naar open');
      else JDUI.heropen(app, jd.id, jd.jaar);
    };
    out.jdKopieer = jd.vorig && jd.vorig.motor && Object.keys(jd.vorig.motor).length && !Object.keys(jd.nu.motor || {}).some(function (k) { return jd.nu.motor[k] !== '' && jd.nu.motor[k] !== undefined; });
    out.jdMotorKopie = function () { zetJd(app, function (j) { var m = Object.assign({}, j.vorig.motor); j.nu = Object.assign({}, j.nu, { motor: m }); j.motorOpen = true; }); bewaar(app, 'motor'); };
    out.jdTarOk = !!tar; out.jdTarMist = !tar;
    out.jdTarTxt = !tar ? 'Er zijn geen fiscale parameters voor ' + jd.jaar + ' of eerder. Vul ze in bij Beheer > Fiscale parameters.'
      : tar.eigen ? 'Gerekend met de fiscale parameters ' + jd.jaar + (tar.t.voorlopig ? ' (voorlopig: nog niet alle bedragen voor dit jaar zijn vastgesteld).' : '.') : 'Let op: voor ' + jd.jaar + ' zijn nog geen parameters ingevuld. Gerekend met die van ' + tar.jaar + '. Controleer dit in Beheer.';
    out.jdTarWaarsch = !!tar && !tar.eigen;
    out.jdTarCls = !tar ? 'jdmelding fout' : (tar.eigen && !tar.t.voorlopig) ? 'jdinfo' : 'jdmelding';

    if (T) Object.assign(out, fpVals(app, jd, T, P));
    Object.assign(out, pgVals(app, jd, T, client));
    return out;
  };

  // ---- Fiscale positie
  var FP_VELDEN = ['resultaat', 'relatie', 'repr', 'lunch', 'methode', 'boetes', 'overig', 'uren', 'aow', 'starter', 'overigOa', 'mkbToepassen'];
  function fpVals(app, jd, T, P) {
    var fp = jd.nu.fp, out = {};
    out.jdF = {}; out.jdOn = {};
    var GELD_FP = ['resultaat', 'relatie', 'repr', 'lunch', 'boetes', 'overig', 'overigOa'];
    FP_VELDEN.forEach(function (k) {
      out.jdF[k] = GELD_FP.indexOf(k) >= 0 ? toon(app, 'fp-' + k, fp[k]) : (fp[k] === undefined ? '' : fp[k]);
      out.jdOn[k] = function (ev) { var v = ev.target.value; zetJd(app, function (j) { var n = Object.assign({}, j.nu.fp); n[k] = v; j.nu = Object.assign({}, j.nu, { fp: n }); }); bewaar(app, 'fp'); };
    });
    var R = C.fiscalePositie(fp, jd.nu.inv, jd.nu.des, T);
    var V = null;
    if (jd.vorig) { var tv = jd.vorig.vast ? { t: jd.vorig.vast.T } : C.tarieven(P, jd.jaar - 1); if (tv) V = C.fiscalePositie(jd.vorig.fp || {}, jd.vorig.inv || [], jd.vorig.des || [], tv.t); }
    out.jdHeeftVorig = !!V; out.jdCalcCls = V ? 'jdcalc vorig' : 'jdcalc'; out.jdVorigJaar = String(jd.jaar - 1);
    var r = function (l, k, cls, neg) { return { l: l, v: eur(neg ? -R[k] : R[k]), vv: V ? eur(neg ? -V[k] : V[k]) : '', cls: cls || 'jdr' }; };
    out.jdCalc = [
      r('Resultaat uit onderneming (AFAS)', 'resultaat'), r('Niet-aftrekbaar deel gemengde kosten', 'gemengd'), r('Niet-aftrekbare boetes', 'boetes'), r('Overige fiscale correcties', 'overig'),
      r('Bedrijfsresultaat na correcties', 'resultaatNa', 'jdr sub'),
      r('KIA', 'kia', 'jdr', true), r('MIA', 'mia', 'jdr', true), r('EIA', 'eia', 'jdr', true), r('Desinvesteringsbijtelling', 'desinv'),
      r('Winst vóór ondernemersaftrek', 'voorOa', 'jdr sub'),
      r('Zelfstandigenaftrek', 'za', 'jdr', true), r('Startersaftrek', 'sa', 'jdr', true), r('Overige ondernemersaftrek', 'overigOa', 'jdr', true),
      r('Winst na ondernemersaftrek', 'naOa', 'jdr sub'), r('MKB-winstvrijstelling (' + pct(T.mkb) + ')', 'mkb', 'jdr', true),
      r('Belastbare winst uit onderneming', 'belastbaar', 'jdr tot')
    ];
    out.jdGemTxt = fp.methode === 'Drempelmethode' ? 'Drempel ' + eur(T.drempel) + ': niet aftrekbaar ' + eur(R.gemengd) : 'Niet aftrekbaar ' + pct(T.nagk) + ' van ' + eur(C.num(fp.relatie) + C.num(fp.repr) + C.num(fp.lunch)) + ' = ' + eur(R.gemengd);
    out.jdCompleet = R.compleet ? 'Invoer compleet' : 'Nog niet compleet: ' + [
      C.num(fp.resultaat) === 0 && !fp.resultaat ? 'resultaat' : '', !fp.uren ? 'urencriterium' : '', !fp.starter ? 'startersaftrek' : '',
      R.investeringen.fout ? 'investeringen' : '', R.desinvesteringen.fout ? 'desinvesteringen' : ''].filter(Boolean).join(', ');
    out.jdCompleetCls = R.compleet ? 'jdok ja' : 'jdok nee';
    out.jdKiaTxt = 'KIA-grondslag ' + eur(R.kiaGrondslag) + (R.kiaGrondslag > 0 && R.kia === 0 ? (R.kiaGrondslag <= T.kiaGeen ? ' (t/m ' + eur(T.kiaGeen) + ': geen KIA)' : ' (boven ' + eur(T.kiaMax) + ': geen KIA)') : '');
    out.jdZaTxt = fp.uren === 'Ja' && fp.starter !== 'Ja' && R.voorOa < (fp.aow === 'Ja' ? T.za * T.aow : T.za) ? 'Zelfstandigenaftrek beperkt tot de winst; het restant is niet-gerealiseerde zelfstandigenaftrek.' : '';
    out.jdHeeftZaTxt = !!out.jdZaTxt;

    // Investeringen
    var I = R.investeringen;
    out.jdInv = jd.nu.inv.map(function (x, i) {
      var ri = I.rijen[i] || {};
      return { f: Object.assign({}, x, { bedrag: toon(app, 'inv' + i, x.bedrag) }), k: 'inv' + i, on: rijOn(app, 'inv', i, ['oms', 'datum', 'bedrag', 'mia', 'eia']), del: function () { verwijder(app, 'inv', i); },
        kia: ri.kia ? eur(ri.kia) : '–', mia: ri.mia ? eur(ri.mia) : '', eia: ri.eia ? eur(ri.eia) : '',
        st: ri.st !== 'OK' ? ri.st : buitenJaar(x.datum, jd.jaar) ? 'Datum buiten ' + jd.jaar : '', stCls: ri.st === 'OK' && !buitenJaar(x.datum, jd.jaar) ? 'jdst0' : 'jdwarn' };
    });
    out.jdInvLeeg = !jd.nu.inv.length;
    out.jdInvAdd = function () { voegToe(app, 'inv', { oms: '', datum: '', bedrag: '', mia: '', eia: 'Nee' }); };
    var D = R.desinvesteringen;
    out.jdDes = jd.nu.des.map(function (x, i) {
      var ri = D.rijen[i] || {};
      return { f: Object.assign({}, x, { bedrag: toon(app, 'desb' + i, x.bedrag), eerder: toon(app, 'dese' + i, x.eerder) }), kb: 'desb' + i, ke: 'dese' + i, on: rijOn(app, 'des', i, ['oms', 'datum', 'bedrag', 'aanschaf', 'pct', 'eerder', 'binnen5']), del: function () { verwijder(app, 'des', i); },
        bij: eur(ri.bij || 0), st: ri.st !== 'OK' ? ri.st : buitenJaar(x.datum, jd.jaar) ? 'Datum buiten ' + jd.jaar : '' };
    });
    out.jdDesLeeg = !jd.nu.des.length;
    out.jdDesAdd = function () { voegToe(app, 'des', { oms: '', datum: '', bedrag: '', aanschaf: '', pct: '', eerder: '', binnen5: 'Ja' }); };
    out.jdDesTxt = 'Bijtelling alleen als de verkopen binnen 5 jaar samen meer zijn dan ' + eur(T.desDrempel) + '.';

    out.jdPdf = function () { pdfFp(app, R, V, T); };
    out.jdXlsFp = function () { xlsFp(app, R, V, T); };
    var pdf = jd.nu.pdf;
    out.jdPdfInfo = pdf && pdf.op ? 'Laatste PDF: ' + datumNl(pdf.op) + ' door ' + pdf.wie + '.' : 'Nog geen PDF gemaakt.';
    return out;
  }

  function rijOn(app, deel, i, velden, isVervoer) {
    var on = {};
    velden.forEach(function (k) {
      on[k] = function (ev) {
        var v = ev.target.value;
        zetJd(app, function (j) {
          if (isVervoer) { var lst = j.vervoer[deel].slice(); lst[i] = Object.assign({}, lst[i]); lst[i][k] = v; var nv = Object.assign({}, j.vervoer); nv[deel] = lst; j.vervoer = nv; }
          else { var l2 = j.nu[deel].slice(); l2[i] = Object.assign({}, l2[i]); l2[i][k] = v; var nn = Object.assign({}, j.nu); nn[deel] = l2; j.nu = nn; }
        });
        bewaar(app, isVervoer ? 'vervoer' : deel);
      };
    });
    return on;
  }
  function voegToe(app, deel, rij, isVervoer) {
    zetJd(app, function (j) {
      if (isVervoer) { var nv = Object.assign({}, j.vervoer); nv[deel] = j.vervoer[deel].concat([rij]); j.vervoer = nv; }
      else { var nn = Object.assign({}, j.nu); nn[deel] = j.nu[deel].concat([rij]); j.nu = nn; }
    });
    bewaar(app, isVervoer ? 'vervoer' : deel);
  }
  function verwijder(app, deel, i, isVervoer) {
    zetJd(app, function (j) {
      if (isVervoer) { var nv = Object.assign({}, j.vervoer); nv[deel] = j.vervoer[deel].filter(function (_, k) { return k !== i; }); j.vervoer = nv; }
      else { var nn = Object.assign({}, j.nu); nn[deel] = j.nu[deel].filter(function (_, k) { return k !== i; }); j.nu = nn; }
    });
    bewaar(app, isVervoer ? 'vervoer' : deel);
  }

  // ---- Privégebruik
  function pgVals(app, jd, T, client) {
    var out = {}, AK = (jd.nu.fp && jd.nu.fp.autokosten) || {}, BK = C.btwKeuzes(jd.vervoer, jd.jaar, jd.nu.fp, jd.vorig && jd.vorig.fp), R = C.privegebruik(jd.vervoer, jd.nu.motor, jd.jaar, T || { fiets: 0 }, AK, BK);
    out.jdPgIb = eur(R.ib); out.jdPgBtw = eur(R.btw);
    out.jdPgCat = [
      { l: 'Auto', n: R.autoActief + (R.autoActief === 1 ? ' auto' : " auto's") + ' in gebruik', ib: eur(R.autoIb), btw: eur(R.autoBtw), heeftBtw: true },
      { l: 'Motor', n: R.motor.km ? R.motor.km.toLocaleString('nl-NL') + ' km' : 'niet ingevuld', ib: eur(R.motor.ib), btw: eur(R.motor.btw), heeftBtw: true },
      { l: 'Fiets', n: R.fietsen.filter(function (f) { return f.actief; }).length + ' in gebruik', ib: eur(R.fietsIb), btw: '', heeftBtw: false }
    ];
    out.jdTarPgTxt = T ? 'Btw-forfait ' + pct(aanv(T).btwAuto) + ' / ' + pct(aanv(T).btwAutoLaag) + ' · fiets ' + pct(T.fiets) + ' · motor-btw ' + pct(aanv(T).btwTarief) + ' (aan te passen in Beheer > Fiscale parameters)' : '';
    out.jdAutos = jd.vervoer.autos.map(function (x, i) {
      var r = R.autos[i];
      var key = C.sleutelAuto(x, i), waarsch = [];
      if (r.geenPct) waarsch.push('Bijtellingspercentage ontbreekt: de bijtelling staat nu op € 0.');
      if (r.elektrisch && r.actief && x.kmReg !== 'Ja' && !r.split) waarsch.push('Elektrische auto: het verlaagde percentage geldt maar tot een maximum cataloguswaarde. Vul hieronder de drempel en het verlaagde percentage in; het deel daarboven valt onder het gewone bijtellingspercentage.');
      if (r.beperkt) waarsch.push('Bijtelling beperkt tot de autokosten: berekend ' + eur(r.ibVoorMax) + ', toegepast ' + eur(r.ib) + '.');
      if (r.dagenNa) waarsch.push('Einde van de 60 maanden: over ' + r.dagenNa + ' dagen gerekend met ' + C.evNaTekst(x, T) + '.' + (r.evGeschat ? ' Gebaseerd op de ingebruikname: vul de datum eerste toelating in als die eerder is.' : ''));
      if (r.evAfwijking) waarsch.push('Controleer het verlaagde percentage. ' + C.evTekst(x, r.evAfwijking));
      if (r.evOnbekend) waarsch.push('Vul de datum eerste toelating in: daarmee bepaalt het dashboard wanneer de 60 maanden met het verlaagde percentage aflopen.');
      if (r.btwOpen && r.btwKeuze === 'bedrag') waarsch.push('Vul de btw-correctie voor ' + jd.jaar + ' in' + (BK[key].bVorig ? ' (' + (jd.jaar - 1) + ': ' + eur(C.num(BK[key].bVorig)) + ')' : '') + '. De keuze loopt door, het bedrag verschilt per jaar.');
      else if (r.btwOpen) waarsch.push('Btw nog beoordelen: kies hierboven of er privégebruik is. Woon-werkverkeer telt voor de btw als privé. Tot die tijd staat de btw-correctie op € 0.');
      var bk = BK[key] || {}, zetBk = function (veld, v) { zetJd(app, function (j) { var f = Object.assign({}, j.nu.fp), b = Object.assign({}, f.btwKeuze || {}), e = Object.assign({}, b[key] || {}); e[veld] = v; b[key] = e; f.btwKeuze = b; j.nu = Object.assign({}, j.nu, { fp: f }); }); bewaar(app, 'fp'); };
      return { btwK: bk.k || '', btwKOn: function (ev) {
          var k = ev.target.value;
          zetJd(app, function (j) {
            var l = j.vervoer.autos.slice(), m = Object.assign({}, l[i].btwK || {}); if (k) m[jd.jaar] = k; else delete m[jd.jaar];
            l[i] = Object.assign({}, l[i], { btwK: m }); j.vervoer = Object.assign({}, j.vervoer, { autos: l });
          });
          bewaar(app, 'vervoer');
          if ((((jd.nu.fp || {}).btwKeuze || {})[key] || {}).k) zetBk('k', '');
        }, btwB: toon(app, 'abtw' + i, bk.b), btwBOn: function (ev) { zetBk('b', ev.target.value); }, kb: 'abtw' + i, btwBToon: x.kmReg === 'Ja' && bk.k === 'bedrag',
        btwOpties: [['', 'Kies'], ['geen', 'Nee, geen privégebruik'], ['bedrag', 'Ja, werkelijke correctie invullen']].concat(x.bewijs === 'KM' && bk.k !== 'forfait' ? [] : [['forfait', 'Ja, btw-forfait toepassen']]).map(function (o) { return { v: o[0], l: o[1] }; }), detToon: x.brandstof === 'Elektrisch' || C.num(x.bijtel) >= 35,
        f: Object.assign({}, x, { cat: toon(app, 'acat' + i, x.cat), evDrempel: toon(app, 'aev' + i, x.evDrempel) }), kc: 'acat' + i, ke: 'aev' + i, kk: 'akost' + i, nr: 'Auto ' + (i + 1), on: rijOn(app, 'autos', i, ['kenteken', 'model', 'cat', 'brandstof', 'btwAftrek', 'van', 'tot', 'vrij', 'bijtel', 'kmReg', 'bewijs', 'evDrempel', 'evPct', 'det'], true), isEv: x.brandstof === 'Elektrisch',
        del: function () { verwijder(app, 'autos', i, true); }, kmJa: x.kmReg === 'Ja',
        kosten: toon(app, 'akost' + i, AK[key]), kostenToon: r.actief && x.kmReg !== 'Ja',
        kostenOn: function (ev) { var v = ev.target.value; zetJd(app, function (j) { var f = Object.assign({}, j.nu.fp), a = Object.assign({}, f.autokosten || {}); if (String(v).trim() === '') delete a[key]; else a[key] = v; f.autokosten = a; j.nu = Object.assign({}, j.nu, { fp: f }); }); bewaar(app, 'fp'); },
        waarsch: waarsch.map(function (w) { return { t: w }; }), heeftWaarsch: waarsch.length > 0,
        res: !r.actief ? 'Niet in gebruik in ' + jd.jaar : x.kmReg === 'Ja' ? r.dagen + ' dagen in gebruik · geen bijtelling · btw ' + (r.btwOpen ? 'nog beoordelen' : eur(r.btw)) + (bk.van ? ' · keuze voor de btw overgenomen uit ' + bk.van : '') :
          r.dagen + ' dagen · btw-forfait ' + (r.forfait === null ? '?' : pct(r.forfait)) + ' · btw ' + eur(r.btw) + ' · bijtelling IB ' + eur(r.ib) + (r.split ? ' (' + (x.evPct || '') + '% tot ' + eur(C.num(x.evDrempel)) + ', ' + (x.bijtel || '') + '% daarboven)' : ''),
        resCls: r.actief ? 'jdres' : 'jdres uit' };
    });
    out.jdAutoAdd = function () { voegToe(app, 'autos', { kenteken: '', model: '', cat: '', brandstof: 'Brandstof', btwAftrek: 'Ja', van: '', tot: '', vrij: '0', bijtel: '', kmReg: 'Nee', bewijs: '' }, true); };
    out.jdAutoLeeg = !jd.vervoer.autos.length;
    out.jdFietsen = jd.vervoer.fietsen.map(function (x, i) {
      var r = R.fietsen[i];
      return { f: Object.assign({}, x, { prijs: toon(app, 'fprijs' + i, x.prijs) }), kp: 'fprijs' + i, nr: 'Fiets ' + (i + 1), on: rijOn(app, 'fietsen', i, ['aanschaf', 'van', 'tot', 'model', 'prijs'], true), del: function () { verwijder(app, 'fietsen', i, true); },
        res: r.actief ? r.dagen + ' dagen · ' + (T ? pct(T.fiets) : '?') + ' · bijtelling IB ' + eur(r.ib) : 'Niet in gebruik in ' + jd.jaar, resCls: r.actief ? 'jdres' : 'jdres uit' };
    });
    out.jdFietsAdd = function () { voegToe(app, 'fietsen', { aanschaf: '', van: '', tot: '', model: '', prijs: '' }, true); };
    out.jdFietsLeeg = !jd.vervoer.fietsen.length;
    var m = jd.nu.motor;
    out.jdM = {}; ['zak', 'ww', 'priv', 'tarief', 'aanschaf', 'termijn', 'afschr', 'brandstof', 'mrb', 'onderhoud', 'verz'].forEach(function (k) { var v = m[k] === undefined ? (k === 'termijn' ? '5' : '') : m[k]; out.jdM[k] = ['tarief', 'termijn'].indexOf(k) >= 0 ? v : toon(app, 'm-' + k, v); });
    out.jdMOn = {};
    Object.keys(out.jdM).forEach(function (k) { out.jdMOn[k] = function (ev) { var v = ev.target.value; zetJd(app, function (j) { var n = Object.assign({}, j.nu.motor); n[k] = v; j.nu = Object.assign({}, j.nu, { motor: n }); }); bewaar(app, 'motor'); }; });
    var heeftMotor = Object.keys(m).some(function (k) { return m[k] !== '' && m[k] !== undefined; });
    out.jdMotorToon = heeftMotor || !!client.motor || !!jd.motorOpen;
    out.jdMotorVerberg = !out.jdMotorToon;
    out.jdMotorStart = function () { zetJd(app, function (j) { j.motorOpen = true; }); };
    out.jdMRes = 'Totaal ' + R.motor.km.toLocaleString('nl-NL') + ' km · kosten ' + eur(R.motor.kosten) + ' · ' + eur(R.motor.perKm, true) + ' per km · privégebruik IB ' + eur(R.motor.ib) + ' · btw ' + eur(R.motor.btw);
    out.jdPgGeenTar = !T;
    out.jdPdfPg = function () { pdfPg(app, R, T); };
    out.jdXlsPg = function () { xlsPg(app, R, T); };
    return out;
  }

  // ---------------------------------------------------------------- Export: PDF en Excel
  function laadScript(src) {
    return new Promise(function (ok, nok) {
      if (window.PDFLib) return ok();
      var el = document.createElement('script'); el.src = src; el.onload = function () { ok(); }; el.onerror = function () { nok(new Error('PDF-onderdeel laden mislukt')); };
      document.head.appendChild(el);
    });
  }
  function bestand(jd, soort, ext) { return (soort + ' ' + jd.jaar + ' ' + jd.naam).replace(/[\\/:*?"<>|]/g, '') + '.' + ext; }
  function download(bytes, naam, type) {
    var url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], { type: type })), a = document.createElement('a');
    a.href = url; a.download = naam; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  // Gemeenschappelijke PDF-opmaak: logo, titel, klant, regels, tabellen, voettekst, schone metadata
  function pdfBasis(app, titel, sub, bouw) {
    var jd = app.state.jd, ik = wie(app), nu = new Date();
    zetJd(app, function (j) { j.bewaard = 'PDF maken…'; });
    return Promise.all([laadScript('assets/vendor/pdf-lib.min.js?v=1'), fetch('assets/logo.png').then(function (r) { return r.arrayBuffer(); }).catch(function () { return null; })]).then(function (res) {
      var L = window.PDFLib;
      return L.PDFDocument.create().then(function (doc) {
        return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold), res[1] ? doc.embedPng(res[1]).catch(function () { return null; }) : null]).then(function (f) {
          var font = f[0], vet = f[1], logo = f[2];
          var oranje = L.rgb(1, 0.5, 0), grijs = L.rgb(0.37, 0.37, 0.37), zwart = L.rgb(0.1, 0.1, 0.1), lijn = L.rgb(0.89, 0.886, 0.875);
          var X = 50, B = 545, h = { page: doc.addPage([595.28, 841.89]), y: 790, X: X, B: B, grijs: grijs };
          h.tekst = function (t, x, yy, o) { o = o || {}; h.page.drawText(String(t), { x: x, y: yy, size: o.s || 10, font: o.b ? vet : font, color: o.c || zwart }); };
          h.rechts = function (t, xr, yy, o) { o = o || {}; var w = (o.b ? vet : font).widthOfTextAtSize(String(t), o.s || 10); h.tekst(t, xr - w, yy, o); };
          h.ruimte = function (n) { if (h.y - n < 70) { h.page = doc.addPage([595.28, 841.89]); h.y = 790; } };
          h.kop = function (t, kolommen) {
            h.y -= 10; h.ruimte(60); h.tekst(t, X, h.y, { s: 12, b: true });
            (kolommen || []).forEach(function (k) { h.rechts(k[0], k[1], h.y, { s: 9, b: true, c: grijs }); });
            h.y -= 6; h.page.drawLine({ start: { x: X, y: h.y }, end: { x: B, y: h.y }, thickness: 1, color: lijn }); h.y -= 15;
          };
          // stijl: 0 gewoon, 1 subtotaal, 2 eindtotaal; waarden = [[tekst, x-rechts, grijs?]]
          h.regel = function (label, waarden, stijl) {
            h.ruimte(22);
            if (stijl) h.y -= 4;
            if (stijl === 1) h.page.drawLine({ start: { x: X, y: h.y + 12 }, end: { x: B, y: h.y + 12 }, thickness: 0.6, color: lijn });
            if (stijl === 2) h.page.drawRectangle({ x: X - 6, y: h.y - 6, width: B - X + 12, height: 20, color: L.rgb(1, 0.95, 0.9) });
            h.tekst(label, X, h.y, { b: !!stijl });
            waarden.forEach(function (w) { h.rechts(w[0], w[1], h.y, { b: !!stijl, c: w[2] ? grijs : zwart }); });
            h.y -= stijl ? 19 : 15;
          };
          h.info = function (label, t) { h.ruimte(16); h.tekst(label, X, h.y, { c: grijs }); h.tekst(t, 210, h.y); h.y -= 15; };
          h.tabel = function (titel, kop, xs, rijen) {
            if (!rijen.length) return;
            h.kop(titel);
            kop.forEach(function (k, i) { (xs[i] < 0 ? h.rechts : h.tekst)(k, Math.abs(xs[i]), h.y, { s: 8.5, b: true, c: grijs }); }); h.y -= 14;
            rijen.forEach(function (r) { h.ruimte(14); r.forEach(function (k, i) { (xs[i] < 0 ? h.rechts : h.tekst)(String(k).slice(0, 40), Math.abs(xs[i]), h.y, { s: 9 }); }); h.y -= 14; });
          };
          if (logo) { var sc = 150 / logo.width; h.page.drawImage(logo, { x: X, y: h.y - logo.height * sc + 20, width: logo.width * sc, height: logo.height * sc }); }
          h.y -= 50;
          h.tekst(titel + ' ' + jd.jaar, X, h.y, { s: 20, b: true }); h.y -= 22;
          h.tekst(jd.naam, X, h.y, { s: 13, b: true, c: oranje }); h.y -= 16;
          h.tekst('Gemaakt op ' + nu.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }) + ' door ' + ik + (sub ? ' · ' + sub : ''), X, h.y, { s: 9, c: grijs }); h.y -= 16;
          bouw(h);
          doc.getPages().forEach(function (pg, i, all) {
            pg.drawText('PoortEijk ZZP · ' + titel + ' ' + jd.jaar + ' · ' + jd.naam, { x: X, y: 36, size: 8, font: font, color: grijs });
            var t = 'Pagina ' + (i + 1) + ' van ' + all.length; pg.drawText(t, { x: B - font.widthOfTextAtSize(t, 8), y: 36, size: 8, font: font, color: grijs });
          });
          doc.setTitle(titel + ' ' + jd.jaar + ' ' + jd.naam); doc.setAuthor('PoortEijk ZZP'); doc.setCreator('PoortEijk ZZP'); doc.setProducer('PoortEijk ZZP');
          doc.setSubject(''); doc.setKeywords([]); doc.setCreationDate(nu); doc.setModificationDate(nu);
          return doc.save();
        });
      });
    }).then(function (bytes) {
      download(bytes, bestand(jd, titel, 'pdf'), 'application/pdf');
      zetJd(app, function (j) { j.bewaard = 'PDF gemaakt'; });
      STORE.jdLog(jd.id, 'Jaardossier ' + jd.jaar + ': PDF ' + titel.toLowerCase() + ' gemaakt');
      return { wie: ik, op: nu.toISOString() };
    }).catch(function (e) { zetJd(app, function (j) { j.bewaard = ''; }); app.setState({ saveErr: 'PDF maken mislukt: ' + e.message }); });
  }

  function fpRegels(R, V, T) {
    return [['Resultaat uit onderneming', 'resultaat'], ['Niet-aftrekbaar deel gemengde kosten', 'gemengd'], ['Niet-aftrekbare boetes', 'boetes'], ['Overige fiscale correcties', 'overig'],
      ['Bedrijfsresultaat na correcties', 'resultaatNa', 0, 1], ['Kleinschaligheidsinvesteringsaftrek (KIA)', 'kia', 1], ['Milieu-investeringsaftrek (MIA)', 'mia', 1], ['Energie-investeringsaftrek (EIA)', 'eia', 1],
      ['Desinvesteringsbijtelling', 'desinv'], ['Winst vóór ondernemersaftrek', 'voorOa', 0, 1], ['Zelfstandigenaftrek', 'za', 1], ['Startersaftrek', 'sa', 1], ['Overige ondernemersaftrek', 'overigOa', 1],
      ['Winst na ondernemersaftrek', 'naOa', 0, 1], ['MKB-winstvrijstelling ' + pct(T.mkb), 'mkb', 1], ['Belastbare winst uit onderneming', 'belastbaar', 0, 2]]
      .map(function (g) { var t = g[2] ? -1 : 1; return { l: g[0], v: t * R[g[1]], vv: V ? t * V[g[1]] : null, stijl: g[3] || 0 }; });
  }

  function pdfFp(app, R, V, T) {
    var jd = app.state.jd, fp = jd.nu.fp;
    pdfBasis(app, 'Fiscale positie', R.compleet ? 'invoer compleet' : 'invoer nog niet compleet', function (h) {
      h.kop('Berekening', V ? [[String(jd.jaar), 455], [String(jd.jaar - 1), h.B]] : [[String(jd.jaar), h.B]]);
      fpRegels(R, V, T).forEach(function (g) { h.regel(g.l, V ? [[eur(g.v), 455], [eur(g.vv), h.B, 1]] : [[eur(g.v), h.B]], g.stijl); });
      h.kop('Uitgangspunten');
      h.info('Gemengde kosten', (fp.methode || '') + ' over ' + eur(C.num(fp.relatie) + C.num(fp.repr) + C.num(fp.lunch)));
      h.info('', 'relatiegeschenken ' + eur(C.num(fp.relatie)) + ', representatie ' + eur(C.num(fp.repr)) + ', lunch en diners ' + eur(C.num(fp.lunch)));
      h.info('Urencriterium', fp.uren || 'niet ingevuld'); h.info('AOW-leeftijd op 1 januari', fp.aow || 'niet ingevuld'); h.info('Startersaftrek', fp.starter || 'niet ingevuld');
      h.info('MKB-winstvrijstelling toepassen', fp.mkbToepassen || 'Ja'); h.info('KIA-grondslag', eur(R.kiaGrondslag));
      h.info('Parameters ' + jd.jaar, 'zelfstandigenaftrek ' + eur(T.za) + ', startersaftrek ' + eur(T.sa) + ', MKB ' + pct(T.mkb));
      h.tabel('Investeringen', ['Omschrijving', 'Datum', 'Bedrag', 'MIA', 'EIA', 'KIA-grondslag'], [h.X, 250, -360, 375, 410, -h.B],
        jd.nu.inv.map(function (x, i) { var ri = R.investeringen.rijen[i] || {}; return [x.oms || '', x.datum ? datumNl(x.datum) : '', eur(C.num(x.bedrag)), x.mia || '', x.eia === 'Ja' ? 'Ja' : '', eur(ri.kia || 0)]; }));
      h.tabel('Desinvesteringen', ['Omschrijving', 'Verkocht', 'Verkoopwaarde', 'Eerder %', 'Binnen 5 jr', 'Bijtelling'], [h.X, 230, -350, -400, 415, -h.B],
        jd.nu.des.map(function (x, i) { var ri = R.desinvesteringen.rijen[i] || {}; return [x.oms || '', x.datum ? datumNl(x.datum) : '', eur(C.num(x.bedrag)), (x.pct || '') + '%', x.binnen5 || '', eur(ri.bij || 0)]; }));
    }).then(function (info) {
      if (!info) return;
      zetJd(app, function (j) { j.nu = Object.assign({}, j.nu, { pdf: info }); });
      STORE.saveJd(jd.id, jd.jaar, { pdf: info }).then(function () { if (app.state.jd) werkStatusBij(app, app.state.jd); }).catch(function () {});
    });
  }

  function pgOmschr(jd, R, T) {
    var A = aanv(T || {});
    var autos = jd.vervoer.autos.map(function (x, i) { var r = R.autos[i]; return { x: x, r: r }; }).filter(function (o) { return o.r.actief; });
    var fietsen = jd.vervoer.fietsen.map(function (x, i) { return { x: x, r: R.fietsen[i] }; }).filter(function (o) { return o.r.actief; });
    return { A: A, autos: autos, fietsen: fietsen };
  }

  function pdfPg(app, R, T) {
    var jd = app.state.jd, m = jd.nu.motor || {}, O = pgOmschr(jd, R, T);
    pdfBasis(app, 'Privégebruik', '', function (h) {
      h.kop('Per categorie', [['Privégebruik IB', 455], ['Btw-correctie', h.B]]);
      h.regel('Auto', [[eur(R.autoIb), 455], [eur(R.autoBtw), h.B]]);
      h.regel('Motor', [[eur(R.motor.ib), 455], [eur(R.motor.btw), h.B]]);
      h.regel('Fiets', [[eur(R.fietsIb), 455], ['', h.B]]);
      h.regel('Totaal', [[eur(R.ib), 455], [eur(R.btw), h.B]], 2);
      h.tabel("Auto's in gebruik in " + jd.jaar, ['Kenteken', 'Merk en model', 'Catalogus', 'Dagen', 'Btw-forfait', 'Btw', 'Bijtelling', 'IB'],
        [h.X, 115, -265, -300, -350, -405, -455, -h.B],
        O.autos.map(function (o) { var km = o.x.kmReg === 'Ja'; return [o.x.kenteken || '', o.x.model || '', eur(C.num(o.x.cat)), o.r.dagen, km && o.r.btwKeuze !== 'forfait' ? 'werkelijk' : (o.r.forfait === null ? '?' : pct(o.r.forfait)), o.r.btwOpen ? 'open' : eur(o.r.btw), km ? (o.x.bewijs === 'Verklaring' ? 'verkl.' : 'km-reg.') : (o.r.split ? (o.x.evPct || '') + '/' + (o.x.bijtel || '') + '%' : (o.x.bijtel || '') + '%'), eur(o.r.ib)]; }));
      if (R.motor.km || R.motor.kosten) {
        h.kop('Motor ' + jd.jaar);
        h.info('Kilometers', 'zakelijk ' + C.num(m.zak).toLocaleString('nl-NL') + ', woon-werk ' + C.num(m.ww).toLocaleString('nl-NL') + ', privé ' + C.num(m.priv).toLocaleString('nl-NL') + ' (totaal ' + R.motor.km.toLocaleString('nl-NL') + ')');
        h.info('Kosten', eur(R.motor.kosten) + ', ' + eur(R.motor.perKm, true) + ' per km');
        h.info('Privégebruik', 'IB ' + eur(R.motor.ib) + ', btw ' + eur(R.motor.btw));
      }
      h.tabel('Fietsen in gebruik in ' + jd.jaar, ['Merk en model', 'Ingebruikname', 'Consumentenprijs', 'Dagen', 'Bijtelling IB'], [h.X, 230, -380, -430, -h.B],
        O.fietsen.map(function (o) { return [o.x.model || '', o.x.van ? datumNl(o.x.van) : '', eur(C.num(o.x.prijs)), o.r.dagen, eur(o.r.ib)]; }));
      h.kop('Uitgangspunten');
      h.info('Btw-forfait auto', pct(O.A.btwAuto) + ', na ' + O.A.btwAutoJaren + ' jaar of zonder btw-aftrek ' + pct(O.A.btwAutoLaag));
      h.info('Bijtelling fiets', T ? pct(T.fiets) : '?');
    });
  }

  function xlsFp(app, R, V, T) {
    var jd = app.state.jd, fp = jd.nu.fp, rond = function (v) { return v === null || v === undefined ? '' : Math.round(v); };
    var kop = ['Fiscale positie ' + jd.jaar + ' · ' + jd.naam, String(jd.jaar)].concat(V ? [String(jd.jaar - 1)] : []);
    var rijen = [kop].concat(fpRegels(R, V, T).map(function (g) { return [g.l, rond(g.v)].concat(V ? [rond(g.vv)] : []); }));
    rijen.push([], ['Uitgangspunten'], ['Methode gemengde kosten', fp.methode || ''], ['Relatiegeschenken', C.num(fp.relatie)], ['Representatiekosten', C.num(fp.repr)], ['Lunch en diners', C.num(fp.lunch)],
      ['Urencriterium', fp.uren || ''], ['AOW-leeftijd op 1 januari', fp.aow || ''], ['Startersaftrek', fp.starter || ''], ['MKB-winstvrijstelling toepassen', fp.mkbToepassen || 'Ja'], ['KIA-grondslag', R.kiaGrondslag],
      ['Invoer', R.compleet ? 'compleet' : 'nog niet compleet'], ['Gemaakt', new Date().toLocaleDateString('nl-NL') + ' door ' + wie(app)]);
    var inv = [['Omschrijving', 'Aanschafdatum', 'Bedrag', 'MIA-code', 'EIA', 'KIA-grondslag', 'MIA', 'EIA-aftrek', 'Controle']].concat(jd.nu.inv.map(function (x, i) {
      var ri = R.investeringen.rijen[i] || {}; return [x.oms || '', x.datum || '', C.num(x.bedrag), x.mia || '', x.eia || '', ri.kia || 0, Math.round(ri.mia || 0), Math.round(ri.eia || 0), ri.st || ''];
    }));
    var des = [['Omschrijving', 'Verkoopdatum', 'Verkoopwaarde', 'Aanschafdatum', 'Eerder %', 'Eerder genoten aftrek', 'Binnen 5 jaar', 'Bijtelling']].concat(jd.nu.des.map(function (x, i) {
      var ri = R.desinvesteringen.rijen[i] || {}; return [x.oms || '', x.datum || '', C.num(x.bedrag), x.aanschaf || '', C.num(x.pct), C.num(x.eerder), x.binnen5 || '', Math.round(ri.bij || 0)];
    }));
    download(maakXlsx([{ name: 'Fiscale positie', rows: rijen }, { name: 'Investeringen', rows: inv }, { name: 'Desinvesteringen', rows: des }]), bestand(jd, 'Fiscale positie', 'xlsx'));
    STORE.jdLog(jd.id, 'Jaardossier ' + jd.jaar + ': Excel fiscale positie gemaakt');
  }

  function xlsPg(app, R, T) {
    var jd = app.state.jd, m = jd.nu.motor || {}, A = aanv(T || {});
    var over = [['Privégebruik ' + jd.jaar + ' · ' + jd.naam, 'Privégebruik IB', 'Btw-correctie'], ['Auto', R.autoIb, R.autoBtw], ['Motor', R.motor.ib, R.motor.btw], ['Fiets', R.fietsIb, ''], ['Totaal', R.ib, R.btw], [],
      ['Btw-forfait auto', A.btwAuto], ['Btw-forfait laag', A.btwAutoLaag], ['Bijtelling fiets', T ? T.fiets : ''], ['Gemaakt', new Date().toLocaleDateString('nl-NL') + ' door ' + wie(app)]];
    var autos = [['Kenteken', 'Merk en model', 'Cataloguswaarde', 'Brandstof', 'Btw-aftrek', 'Ingebruikname', 'Einddatum', 'Vrijgestelde omzet %', 'Bijtelling %', 'Drempel verlaagd %', 'Verlaagd %', 'Km-registratie', 'Actief in ' + jd.jaar, 'Dagen', 'Btw-forfait', 'Btw-correctie', 'Bijtelling IB']]
      .concat(jd.vervoer.autos.map(function (x, i) { var r = R.autos[i]; return [x.kenteken || '', x.model || '', C.num(x.cat), x.brandstof || '', x.btwAftrek || '', x.van || '', x.tot || '', C.num(x.vrij), C.num(x.bijtel), x.evDrempel ? C.num(x.evDrempel) : '', x.evPct ? C.num(x.evPct) : '', x.kmReg || '', r.actief ? 'Ja' : 'Nee', r.dagen, r.forfait === null ? '' : r.forfait, r.btwOpen ? 'nog beoordelen' : r.btw, r.ib]; }));
    var motor = [['Motor ' + jd.jaar, 'Waarde'], ['Zakelijke km', C.num(m.zak)], ['Woon-werk km', C.num(m.ww)], ['Privé km', C.num(m.priv)], ['Aanschaf in dit jaar', C.num(m.aanschaf)], ['Afschrijvingstermijn', C.num(m.termijn) || 5],
      ['Afschrijvingskosten', C.num(m.afschr)], ['Brandstof', C.num(m.brandstof)], ['Motorrijtuigenbelasting', C.num(m.mrb)], ['Reparatie, onderhoud, banden', C.num(m.onderhoud)], ['Verzekering', C.num(m.verz)],
      ['Totale kosten', R.motor.kosten], ['Privégebruik IB', R.motor.ib], ['Btw-correctie', R.motor.btw]];
    var fietsen = [['Merk en model', 'Consumentenprijs', 'Aanschaf', 'Ingebruikname', 'Einddatum', 'Actief in ' + jd.jaar, 'Dagen', 'Bijtelling IB']]
      .concat(jd.vervoer.fietsen.map(function (x, i) { var r = R.fietsen[i]; return [x.model || '', C.num(x.prijs), x.aanschaf || '', x.van || '', x.tot || '', r.actief ? 'Ja' : 'Nee', r.dagen, r.ib]; }));
    download(maakXlsx([{ name: 'Overzicht', rows: over }, { name: "Auto's", rows: autos }, { name: 'Motor', rows: motor }, { name: 'Fietsen', rows: fietsen }]), bestand(jd, 'Privégebruik', 'xlsx'));
    STORE.jdLog(jd.id, 'Jaardossier ' + jd.jaar + ': Excel privégebruik gemaakt');
  }

  // ---------------------------------------------------------------- Beheer: overzicht privégebruik alle klanten
  function xlsPgAlle(app, jaar) {
    var P = app.state.jdP || C.STANDAARD, tar = C.tarieven(P, jaar);
    if (!tar) { app.setState({ pgMsg: 'Geen fiscale parameters voor ' + jaar + '.' }); return; }
    var T = tar.t, A = aanv(T), dNl = function (iso) { return iso ? String(iso).split('-').reverse().join('-') : ''; };
    app.setState({ pgBezig: true, pgMsg: '' });
    Promise.all([STORE.loadPgAlle(jaar), STORE.loadPgAlle(jaar - 1)]).then(function (beide) {
      var d = beide[0], dv = beide[1];
      var klanten = (app.state.clients || []).slice().sort(function (a, b) { return String(a.naam).localeCompare(String(b.naam), 'nl'); });
      var det = [['Klant', 'Administrateur', 'Soort', 'Kenteken / omschrijving', 'Brandstof', 'Cataloguswaarde / prijs', 'Btw-aftrek bij aanschaf', 'Ingebruikname', 'Einddatum',
        'Vrijgestelde omzet', 'Bijtelling', 'Km-registratie of verklaring', 'Bewijs', 'Dagen in ' + jaar, 'Btw-forfait', 'Bijtelling IB', 'Btw privégebruik']];
      var tot = [['Klant', 'Administrateur', 'Status', "Auto's", 'Fietsen', 'Motor', 'Bijtelling IB', 'Btw privégebruik', 'Totaal']];
      var som = { ib: 0, btw: 0 }, n = 0;
      klanten.forEach(function (c) {
        var v = bronVan(d, c.id, tar), j = v.jd, fp = v.fp, m = j.motor || {};
        var R = C.privegebruik({ autos: v.autos, fietsen: v.fietsen }, m, jaar, v.T, fp.autokosten || {}, C.btwKeuzes({ autos: v.autos }, jaar, fp, (dv.jd[c.id] || {}).fp));
        var na = 0, nf = 0, metMotor = R.motor.km > 0;
        (v.autos || []).forEach(function (x, i) {
          var r = R.autos[i]; if (!r.actief) return; na++;
          var pctTxt = r.split ? C.num(x.evPct) + '% tot ' + C.num(x.evDrempel).toLocaleString('nl-NL') + ', daarboven ' + C.num(x.bijtel) + '%' : (x.bijtel === '' || x.bijtel === undefined ? '' : C.num(x.bijtel) + '%');
          det.push([c.naam, c.admin || '', 'Auto', x.kenteken || '', x.brandstof || '', C.num(x.cat), x.btwAftrek || '', dNl(x.van), dNl(x.tot), C.num(x.vrij) / 100, pctTxt,
            x.kmReg === 'Ja' ? 'Ja' : 'Nee', x.kmReg === 'Ja' ? (x.bewijs === 'Verklaring' ? 'Verklaring' : 'Km-registratie') : '', r.dagen, (x.kmReg === 'Ja' && r.btwKeuze !== 'forfait') || r.forfait === null ? '' : r.forfait, r.ib, r.btwOpen ? 'nog beoordelen' : r.btw]);
        });
        (v.fietsen || []).forEach(function (x, i) {
          var r = R.fietsen[i]; if (!r.actief) return; nf++;
          det.push([c.naam, c.admin || '', 'Fiets', x.model || '', '', C.num(x.prijs), '', dNl(x.van), dNl(x.tot), '', (v.T.fiets * 100).toLocaleString('nl-NL') + '%', '', '', r.dagen, '', r.ib, 0]);
        });
        if (metMotor) det.push([c.naam, c.admin || '', 'Motor', 'Motor (werkelijke kosten)', '', '', '', '', '', '', '', '', '', '', '', R.motor.ib, R.motor.btw]);
        if (!na && !nf && !metMotor) return;
        n++; som.ib += R.ib; som.btw += R.btw;
        tot.push([c.naam, c.admin || '', c.status || '', na, nf, metMotor ? 'Ja' : '', R.ib, R.btw, R.ib + R.btw]);
      });
      tot.push(['Totaal ' + n + ' klanten', '', '', '', '', '', som.ib, som.btw, som.ib + som.btw]);
      var info = [['Overzicht privégebruik ' + jaar, ''], ['Fiscale parameters', tar.jaar + (tar.eigen ? '' : ' (laatste bekende jaar)') + (T.voorlopig ? ', voorlopig' : '')],
        ['Btw-forfait auto', A.btwAuto], ['Btw-forfait na ' + A.btwAutoJaren + ' jaar of zonder btw-aftrek', A.btwAutoLaag], ['Bijtelling fiets', T.fiets],
        ['Gemaakt', new Date().toLocaleDateString('nl-NL') + ' door ' + wie(app)], [],
        ['Alleen voertuigen die in ' + jaar + ' in gebruik zijn. Is bij een auto de bijtelling beperkt tot de autokosten in het jaardossier, dan staat hier het beperkte bedrag. Vastgezette dossiers staan er met de cijfers van het moment van vastzetten in.']];
      download(maakXlsx([
        { name: 'Totaal per klant', rows: tot, fmt: { 6: 'geld', 7: 'geld', 8: 'geld' }, vet: function (r) { return String(r[0]).indexOf('Totaal ') === 0; } },
        { name: 'Per voertuig', rows: det, fmt: { 5: 'geld', 9: 'pct', 14: 'pct', 15: 'geld', 16: 'geld' } },
        { name: 'Uitgangspunten', rows: info, fmt: { 1: 'pct' } }
      ]), 'Overzicht privégebruik ' + jaar + ' alle klanten.xlsx');
      app.setState({ pgBezig: false, pgMsg: n + ' klanten met privégebruik in ' + jaar + '.' });
    }).catch(function (e) { app.setState({ pgBezig: false, pgMsg: 'Overzicht maken mislukt: ' + e.message }); });
  }

  // ---------------------------------------------------------------- Beheer: fiscale parameters
  function beheerVals(app, s) {
    var P = s.jdP || {}, conc = s.jdPConcept || {};
    var jaren = Object.keys(P).map(Number).sort();
    var out = { fiscLaden: !s.jdP, fiscKlaar: !!s.jdP };
    var weerg = function (p, v) { if (v === undefined || v === null || v === '') return ''; return p.s === 'pct' ? String(Math.round(v * 100000) / 1000).replace('.', ',') : String(v); };
    var stdVoor = function (y) { return C.metJaar(P[y] || {}, y); };
    out.fiscJaren = jaren.map(function (y) { return { l: String(y) + ((P[y] || {}).voorlopig ? ' voorlopig' : ''), cls: conc[y] ? 'fth r bewerkt' : 'fth r' }; });
    out.fiscVoorlopig = jaren.some(function (y) { return (P[y] || {}).voorlopig; });
    var pgJ = s.pgJaar || (JAAR - 1), pgLijst = [];
    pgLijst = jdJaarLijst(Number(pgJ));
    out.pgJaren = pgLijst.map(function (y) { return { v: String(y), l: 'Boekjaar ' + y }; }); out.pgJaar = String(pgJ);
    out.onPgJaar = function (ev) { app.setState({ pgJaar: parseInt(ev.target.value, 10), pgMsg: '' }); };
    out.pgExport = function () { xlsPgAlle(app, pgJ); };
    out.pgBezig = !!s.pgBezig; out.pgKnop = s.pgBezig ? 'Bezig…' : 'Exporteer naar Excel'; out.heeftPgMsg = !!s.pgMsg; out.pgMsg = s.pgMsg || '';
    out.fiscGrid = 'grid-template-columns: minmax(240px, 1fr) 24px repeat(' + jaren.length + ', 130px)';
    var groep = '';
    out.fiscRijen = C.PARAMS.map(function (p) {
      var kop = p.g !== groep ? p.g : ''; groep = p.g;
      return { kop: kop, heeftKop: !!kop, l: p.l, eenh: p.s === 'pct' ? '%' : p.s === 'jr' ? 'jr' : '€',
        cellen: jaren.map(function (y) {
          var bron = conc[y] || stdVoor(y);
          return { v: conc[y] && conc[y].__raw && conc[y].__raw[p.k] !== undefined ? conc[y].__raw[p.k] : weerg(p, bron[p.k]),
            on: function (ev) { var raw = ev.target.value; app.setState(function (st) {
              var cc = Object.assign({}, st.jdPConcept || {}), cur = Object.assign({}, cc[y] || kopie(C.metJaar(st.jdP[y] || {}, y)));
              cur.__raw = Object.assign({}, cur.__raw || {}); cur.__raw[p.k] = raw;
              var n = C.num(raw); cur[p.k] = p.s === 'pct' ? Math.round(n * 1000) / 100000 : n; cc[y] = cur; return { jdPConcept: cc }; }); } };
        }) };
    });
    out.fiscBewerkt = Object.keys(conc).length > 0; out.fiscNietBewerkt = !out.fiscBewerkt;
    out.fiscOpslaan = function () {
      var cc = app.state.jdPConcept || {};
      Promise.all(Object.keys(cc).map(function (y) { var w = Object.assign({}, cc[y]); delete w.__raw; return STORE.saveParams(parseInt(y, 10), w).then(function () { return [y, w]; }); }))
        .then(function (res) { app.setState(function (st) { var p = Object.assign({}, st.jdP); res.forEach(function (r) { p[r[0]] = r[1]; }); return { jdP: p, jdPConcept: null, fiscMsg: 'Opgeslagen.' }; }); })
        .catch(function (e) { app.setState({ saveErr: 'Parameters opslaan mislukt: ' + e.message + '. Is schema.sql al opnieuw uitgevoerd?' }); });
    };
    out.fiscAnnuleer = function () { app.setState({ jdPConcept: null, jdP: null, fiscMsg: '' }); };
    var laatste = jaren[jaren.length - 1];
    out.fiscNieuwLabel = laatste ? 'Jaar ' + (laatste + 1) + ' toevoegen (kopie van ' + laatste + ')' : 'Jaar toevoegen';
    out.fiscNieuw = function () {
      var y = laatste ? laatste + 1 : JAAR;
      app.setState(function (st) { var cc = Object.assign({}, st.jdPConcept || {}); cc[y] = Object.assign(kopie(st.jdP[laatste] || C.STANDAARD[2026]), C.jaarStd(y)); delete cc[y].__raw;
        var p = Object.assign({}, st.jdP); p[y] = kopie(cc[y]); return { jdPConcept: cc, jdP: p, fiscMsg: 'Jaar ' + y + ' toegevoegd als kopie van ' + laatste + '. Pas de bedragen aan en sla op.' }; });
    };
    out.fiscMsg = s.fiscMsg || ''; out.heeftFiscMsg = !!s.fiscMsg;
    return out;
  }

  window.JDUI = JDUI;
})();
