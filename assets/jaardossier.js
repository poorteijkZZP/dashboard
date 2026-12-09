/*
 * Jaardossier ZZP: paneel onder Jaarwerk met balansspecificaties, fiscale positie en privégebruik,
 * plus de fiscale parameters per jaar in Beheer. Rekenregels staan in jdcalc.js.
 */
(function () {
  var C = window.JDCALC;
  var SPECS = [['va', 'Vaste activa'], ['vr', 'Voorraad'], ['lm', 'Liquide middelen'], ['oa', 'Overlopende activa'], ['deb', 'Debiteuren'],
    ['ls', 'Langlopende schulden'], ['op', 'Overlopende passiva'], ['cr', 'Crediteuren'], ['lo', 'Lonen'], ['btw', 'Btw'],
    ['fp', 'Fiscale positie'], ['pg', 'Privégebruik']];
  var STATUS = [['wacht', 'Wacht op klant'], ['gereed', 'Gereed'], ['nvt', 'N.v.t.']];
  var timers = {};

  function eur(v, dec) {
    if (v === null || v === undefined || v === '' || isNaN(v)) return '';
    var n = dec ? Math.round(v * 100) / 100 : Math.round(v);
    if (n === 0) n = 0;
    return '€ ' + n.toLocaleString('nl-NL', { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 });
  }
  function aanv(t) { return Object.assign({ btwAuto: 0.027, btwAutoLaag: 0.015, btwTarief: 0.21 }, t); }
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
  function schrijf(app, deel) {
    var jd = app.state.jd; if (!jd) return Promise.resolve();
    delete timers[deel];
    var p = deel === 'vervoer' ? STORE.saveVervoer(jd.id, { autos: jd.vervoer.autos, fietsen: jd.vervoer.fietsen })
      : (function () { var x = {}; x[deel] = jd.nu[deel]; return STORE.saveJd(jd.id, jd.jaar, x); })();
    return p.then(function () { zetJd(app, function (j) { j.bewaard = 'Opgeslagen ' + tijd(new Date()); }); })
      .catch(function (e) { zetJd(app, function (j) { j.bewaard = ''; }); app.setState({ saveErr: 'Jaardossier opslaan mislukt: ' + e.message + '. Is schema.sql al opnieuw uitgevoerd?' }); });
  }
  function flush(app) { return Promise.all(Object.keys(timers).map(function (d) { clearTimeout(timers[d]); return schrijf(app, d); })); }

  function laadParams(app) {
    if (app.state.jdP || app.__jdPLaden) return;
    app.__jdPLaden = true;
    STORE.loadParams().then(function (p) { app.__jdPLaden = false; app.setState({ jdP: p }); })
      .catch(function (e) { app.__jdPLaden = false; app.setState({ jdP: kopie(C.STANDAARD), saveErr: 'Fiscale parameters laden mislukt: ' + e.message }); });
  }

  var JDUI = {};
  JDUI.open = function (app, c, jaar, tab) {
    jaar = jaar || (JAAR - 1);
    flush(app).then(function () {
      app.setState({ jd: { id: c.id, naam: c.naam, jaar: jaar, tab: tab || (app.state.jd && app.state.jd.tab) || 'spec', laden: true, bewaard: '' } });
      laadParams(app);
      STORE.loadJd(c.id, jaar).then(function (r) {
        r.nu.specs = r.nu.specs || {}; r.nu.fp = r.nu.fp || {}; r.nu.inv = r.nu.inv || []; r.nu.des = r.nu.des || []; r.nu.motor = r.nu.motor || {};
        r.vervoer.autos = r.vervoer.autos || []; r.vervoer.fietsen = r.vervoer.fietsen || [];
        if (!r.nu.fp.methode) r.nu.fp.methode = '80%-methode';
        if (!r.nu.fp.aow) r.nu.fp.aow = 'Nee';
        if (!r.nu.fp.mkbToepassen) r.nu.fp.mkbToepassen = 'Ja';
        zetJd(app, function (jd) { if (jd.id !== c.id || jd.jaar !== jaar) return; jd.nu = r.nu; jd.vorig = r.vorig; jd.vervoer = r.vervoer; jd.laden = false; });
      }).catch(function (e) { zetJd(app, function (jd) { jd.laden = false; jd.fout = 'Laden mislukt: ' + e.message + '. Is schema.sql al opnieuw uitgevoerd?'; }); });
    });
  };
  JDUI.sluit = function (app) { flush(app).then(function () { app.setState({ jd: null }); }); };

  // ---------------------------------------------------------------- weergave
  JDUI.vals = function (app, s) {
    var out = { jdOpen: !!s.jd, jdBeheer: false };
    out.bFiscCls = s.bsub === 'fisc' ? 'sub on' : 'sub';
    out.bFisc = function () { app.setState({ bsub: 'fisc', mutMode: 'menu', editId: null, err: '', mutMsg: '' }); };
    out.showFisc = s.bsub === 'fisc' && s.page === 'beheer';
    if (out.showFisc) { laadParams(app); Object.assign(out, beheerVals(app, s)); }
    if (!s.jd) return out;
    var jd = s.jd, client = (s.clients || []).filter(function (x) { return x.id === jd.id; })[0] || {};
    out.jdNaam = jd.naam; out.jdJaar = String(jd.jaar);
    out.jdJaren = [JAAR - 3, JAAR - 2, JAAR - 1, JAAR].map(function (y) { return { v: String(y), l: 'Boekjaar ' + y }; });
    out.jdKiesJaar = function (ev) { JDUI.open(app, client.id ? client : { id: jd.id, naam: jd.naam }, parseInt(ev.target.value, 10)); };
    out.jdSluit = function () { JDUI.sluit(app); };
    out.jdStop = function (ev) { ev.stopPropagation(); };
    out.jdTabs = [['spec', 'Balansspecificaties'], ['fp', 'Fiscale positie'], ['pg', 'Privégebruik']].map(function (t) {
      return { l: t[1], cls: jd.tab === t[0] ? 'jdtab on' : 'jdtab', pick: function () { zetJd(app, function (j) { j.tab = t[0]; }); } };
    });
    out.jdLaden = !!jd.laden; out.jdFout = jd.fout || ''; out.jdHeeftFout = !!jd.fout;
    out.jdBewaard = jd.bewaard || '';
    out.jdKlaar = !jd.laden && !jd.fout && !!jd.nu;
    out.jdTabSpec = out.jdKlaar && jd.tab === 'spec';
    out.jdTabFp = out.jdKlaar && jd.tab === 'fp';
    out.jdTabPg = out.jdKlaar && jd.tab === 'pg';
    if (!out.jdKlaar) return out;

    var P = s.jdP || C.STANDAARD, tar = C.tarieven(P, jd.jaar), T = tar ? tar.t : null;
    out.jdKopieer = jd.vorig && jd.vorig.motor && Object.keys(jd.vorig.motor).length && !Object.keys(jd.nu.motor || {}).some(function (k) { return jd.nu.motor[k] !== '' && jd.nu.motor[k] !== undefined; });
    out.jdMotorKopie = function () { zetJd(app, function (j) { var m = Object.assign({}, j.vorig.motor); j.nu = Object.assign({}, j.nu, { motor: m }); j.motorOpen = true; }); bewaar(app, 'motor'); };
    out.jdTarOk = !!tar; out.jdTarMist = !tar;
    out.jdTarTxt = !tar ? 'Er zijn geen fiscale parameters voor ' + jd.jaar + ' of eerder. Vul ze in bij Beheer > Fiscale parameters.'
      : tar.eigen ? 'Gerekend met de fiscale parameters ' + jd.jaar + '.' : 'Let op: voor ' + jd.jaar + ' zijn nog geen parameters ingevuld. Gerekend met die van ' + tar.jaar + '. Controleer dit in Beheer.';
    out.jdTarWaarsch = !!tar && !tar.eigen;
    out.jdTarCls = !tar ? 'jdmelding fout' : tar.eigen ? 'jdinfo' : 'jdmelding';

    Object.assign(out, specVals(app, jd, client));
    if (T) Object.assign(out, fpVals(app, jd, T, P));
    Object.assign(out, pgVals(app, jd, T, client));
    return out;
  };

  // ---- Balansspecificaties
  function specVals(app, jd, client) {
    var sp = jd.nu.specs, klaar = 0;
    var rows = SPECS.map(function (x) {
      var cur = sp[x[0]] || {}, st = cur.st || 'open';
      if (st === 'gereed' || st === 'nvt') klaar++;
      return {
        l: x[1], st: st, rijCls: 'jdspec s-' + st,
        wie: cur.wie ? (cur.wie + ' · ' + datumNl(cur.op)) : '',
        heeftGa: x[0] === 'fp' || x[0] === 'pg', ga: function () { zetJd(app, function (j) { j.tab = x[0]; }); },
        nt: cur.nt || '',
        onNt: function (ev) { var v = ev.target.value; zetJd(app, function (j) { var n = Object.assign({}, j.nu.specs); n[x[0]] = Object.assign({}, n[x[0]] || {}, { nt: v }); j.nu = Object.assign({}, j.nu, { specs: n }); }); bewaar(app, 'specs'); },
        opts: STATUS.map(function (o) {
          return { l: o[1], cls: st === o[0] ? 'jdst on ' + o[0] : 'jdst ' + o[0], pick: function () {
            var nieuw = st === o[0] ? 'open' : o[0];
            zetJd(app, function (j) { var n = Object.assign({}, j.nu.specs); n[x[0]] = Object.assign({}, n[x[0]] || {}, { st: nieuw, wie: wie(app), op: new Date().toISOString() }); j.nu = Object.assign({}, j.nu, { specs: n }); });
            bewaar(app, 'specs');
            STORE.jdLog(jd.id, 'Jaardossier ' + jd.jaar + ': ' + x[1] + ' ' + (nieuw === 'open' ? 'terug naar open' : '→ ' + o[1]));
          } };
        })
      };
    });
    var geenVervoer = client && !client.pers && !client.best && !client.motor && !client.fiets;
    return { jdSpecs: rows, jdSpecTel: klaar + ' van ' + SPECS.length + ' afgerond', jdSpecPct: 'width: ' + Math.round(klaar / SPECS.length * 100) + '%',
      jdSpecHint: geenVervoer ? 'Volgens de klantkaart heeft deze klant geen auto, motor of fiets in de onderneming.' : '', jdHeeftSpecHint: !!geenVervoer };
  }

  // ---- Fiscale positie
  var FP_VELDEN = ['resultaat', 'relatie', 'repr', 'lunch', 'methode', 'boetes', 'overig', 'uren', 'aow', 'starter', 'overigOa', 'mkbToepassen'];
  function fpVals(app, jd, T, P) {
    var fp = jd.nu.fp, out = {};
    out.jdF = {}; out.jdOn = {};
    FP_VELDEN.forEach(function (k) {
      out.jdF[k] = fp[k] === undefined ? '' : fp[k];
      out.jdOn[k] = function (ev) { var v = ev.target.value; zetJd(app, function (j) { var n = Object.assign({}, j.nu.fp); n[k] = v; j.nu = Object.assign({}, j.nu, { fp: n }); }); bewaar(app, 'fp'); };
    });
    var R = C.fiscalePositie(fp, jd.nu.inv, jd.nu.des, T);
    var V = null;
    if (jd.vorig) { var tv = C.tarieven(P, jd.jaar - 1); if (tv) V = C.fiscalePositie(jd.vorig.fp || {}, jd.vorig.inv || [], jd.vorig.des || [], tv.t); }
    out.jdHeeftVorig = !!V; out.jdCalcCls = V ? 'jdcalc vorig' : 'jdcalc'; out.jdVorigJaar = String(jd.jaar - 1);
    var r = function (l, k, cls, neg) { return { l: l, v: eur(neg ? -R[k] : R[k]), vv: V ? eur(neg ? -V[k] : V[k]) : '', cls: cls || 'jdr' }; };
    out.jdCalc = [
      r('Resultaat uit onderneming (AFAS)', null), r('Niet-aftrekbaar deel gemengde kosten', 'gemengd'), r('Bedrijfsresultaat na correcties', 'resultaatNa', 'jdr sub'),
      r('KIA', 'kia', 'jdr', true), r('MIA', 'mia', 'jdr', true), r('EIA', 'eia', 'jdr', true), r('Desinvesteringsbijtelling', 'desinv'),
      r('Winst vóór ondernemersaftrek', 'voorOa', 'jdr sub'),
      r('Zelfstandigenaftrek', 'za', 'jdr', true), r('Startersaftrek', 'sa', 'jdr', true), r('Overige ondernemersaftrek', 'overigOa', 'jdr', true),
      r('Winst na ondernemersaftrek', 'naOa', 'jdr sub'), r('MKB-winstvrijstelling (' + pct(T.mkb) + ')', 'mkb', 'jdr', true),
      r('Belastbare winst uit onderneming', 'belastbaar', 'jdr tot')
    ];
    out.jdCalc[0].v = eur(C.num(fp.resultaat)); out.jdCalc[0].vv = V ? eur(C.num((jd.vorig.fp || {}).resultaat)) : '';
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
      return { f: x, on: rijOn(app, 'inv', i, ['oms', 'datum', 'bedrag', 'mia', 'eia']), del: function () { verwijder(app, 'inv', i); },
        kia: ri.kia ? eur(ri.kia) : '–', mia: ri.mia ? eur(ri.mia) : '', eia: ri.eia ? eur(ri.eia) : '', st: ri.st === 'OK' ? '' : ri.st, stCls: ri.st === 'OK' ? 'jdst0' : 'jdwarn' };
    });
    out.jdInvLeeg = !jd.nu.inv.length;
    out.jdInvAdd = function () { voegToe(app, 'inv', { oms: '', datum: '', bedrag: '', mia: '', eia: 'Nee' }); };
    var D = R.desinvesteringen;
    out.jdDes = jd.nu.des.map(function (x, i) {
      var ri = D.rijen[i] || {};
      return { f: x, on: rijOn(app, 'des', i, ['oms', 'datum', 'bedrag', 'aanschaf', 'pct', 'eerder', 'binnen5']), del: function () { verwijder(app, 'des', i); },
        bij: eur(ri.bij || 0), st: ri.st === 'OK' ? '' : ri.st };
    });
    out.jdDesLeeg = !jd.nu.des.length;
    out.jdDesAdd = function () { voegToe(app, 'des', { oms: '', datum: '', bedrag: '', aanschaf: '', pct: '', eerder: '', binnen5: 'Ja' }); };
    out.jdDesTxt = 'Bijtelling alleen als de verkopen binnen 5 jaar samen meer zijn dan ' + eur(T.desDrempel) + '.';

    out.jdPdf = function () { maakPdf(app, R, V, T); };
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
    var out = {}, R = C.privegebruik(jd.vervoer, jd.nu.motor, jd.jaar, T || { fiets: 0 });
    out.jdPgIb = eur(R.ib); out.jdPgBtw = eur(R.btw);
    out.jdPgCat = [
      { l: 'Auto', n: R.autoActief + (R.autoActief === 1 ? ' auto' : " auto's") + ' in gebruik', ib: eur(R.autoIb), btw: eur(R.autoBtw), heeftBtw: true },
      { l: 'Motor', n: R.motor.km ? R.motor.km.toLocaleString('nl-NL') + ' km' : 'niet ingevuld', ib: eur(R.motor.ib), btw: eur(R.motor.btw), heeftBtw: true },
      { l: 'Fiets', n: R.fietsen.filter(function (f) { return f.actief; }).length + ' in gebruik', ib: eur(R.fietsIb), btw: '', heeftBtw: false }
    ];
    out.jdTarPgTxt = T ? 'Btw-forfait ' + pct(aanv(T).btwAuto) + ' / ' + pct(aanv(T).btwAutoLaag) + ' · fiets ' + pct(T.fiets) + ' · motor-btw ' + pct(aanv(T).btwTarief) + ' (aan te passen in Beheer > Fiscale parameters)' : '';
    out.jdAutos = jd.vervoer.autos.map(function (x, i) {
      var r = R.autos[i];
      return { f: x, nr: 'Auto ' + (i + 1), on: rijOn(app, 'autos', i, ['kenteken', 'model', 'cat', 'brandstof', 'btwAftrek', 'van', 'tot', 'vrij', 'bijtel', 'kmReg', 'bewijs'], true),
        del: function () { verwijder(app, 'autos', i, true); }, kmJa: x.kmReg === 'Ja',
        res: !r.actief ? 'Niet in gebruik in ' + jd.jaar : x.kmReg === 'Ja' ? r.dagen + ' dagen in gebruik · km-registratie of verklaring: geen bijtelling of btw-forfait' :
          r.dagen + ' dagen · btw-forfait ' + (r.forfait === null ? '?' : pct(r.forfait)) + ' · btw ' + eur(r.btw) + ' · bijtelling IB ' + eur(r.ib),
        resCls: r.actief ? 'jdres' : 'jdres uit' };
    });
    out.jdAutoAdd = function () { voegToe(app, 'autos', { kenteken: '', model: '', cat: '', brandstof: 'Brandstof', btwAftrek: 'Ja', van: '', tot: '', vrij: '0', bijtel: '', kmReg: 'Nee', bewijs: '' }, true); };
    out.jdAutoLeeg = !jd.vervoer.autos.length;
    out.jdFietsen = jd.vervoer.fietsen.map(function (x, i) {
      var r = R.fietsen[i];
      return { f: x, nr: 'Fiets ' + (i + 1), on: rijOn(app, 'fietsen', i, ['aanschaf', 'van', 'tot', 'model', 'prijs'], true), del: function () { verwijder(app, 'fietsen', i, true); },
        res: r.actief ? r.dagen + ' dagen · ' + (T ? pct(T.fiets) : '?') + ' · bijtelling IB ' + eur(r.ib) : 'Niet in gebruik in ' + jd.jaar, resCls: r.actief ? 'jdres' : 'jdres uit' };
    });
    out.jdFietsAdd = function () { voegToe(app, 'fietsen', { aanschaf: '', van: '', tot: '', model: '', prijs: '' }, true); };
    out.jdFietsLeeg = !jd.vervoer.fietsen.length;
    var m = jd.nu.motor;
    out.jdM = {}; ['zak', 'ww', 'priv', 'tarief', 'aanschaf', 'termijn', 'afschr', 'brandstof', 'mrb', 'onderhoud', 'verz'].forEach(function (k) { out.jdM[k] = m[k] === undefined ? (k === 'termijn' ? '5' : '') : m[k]; });
    out.jdMOn = {};
    Object.keys(out.jdM).forEach(function (k) { out.jdMOn[k] = function (ev) { var v = ev.target.value; zetJd(app, function (j) { var n = Object.assign({}, j.nu.motor); n[k] = v; j.nu = Object.assign({}, j.nu, { motor: n }); }); bewaar(app, 'motor'); }; });
    var heeftMotor = Object.keys(m).some(function (k) { return m[k] !== '' && m[k] !== undefined; });
    out.jdMotorToon = heeftMotor || !!client.motor || !!jd.motorOpen;
    out.jdMotorVerberg = !out.jdMotorToon;
    out.jdMotorStart = function () { zetJd(app, function (j) { j.motorOpen = true; }); };
    out.jdMRes = 'Totaal ' + R.motor.km.toLocaleString('nl-NL') + ' km · kosten ' + eur(R.motor.kosten) + ' · ' + eur(R.motor.perKm, true) + ' per km · privégebruik IB ' + eur(R.motor.ib) + ' · btw ' + eur(R.motor.btw);
    out.jdPgGeenTar = !T;
    return out;
  }

  // ---------------------------------------------------------------- PDF fiscale positie
  function laadScript(src) {
    return new Promise(function (ok, nok) {
      if (window.PDFLib) return ok();
      var el = document.createElement('script'); el.src = src; el.onload = function () { ok(); }; el.onerror = function () { nok(new Error('PDF-onderdeel laden mislukt')); };
      document.head.appendChild(el);
    });
  }
  function maakPdf(app, R, V, T) {
    var jd = app.state.jd, fp = jd.nu.fp, ik = wie(app), nu = new Date();
    zetJd(app, function (j) { j.bewaard = 'PDF maken…'; });
    Promise.all([laadScript('assets/vendor/pdf-lib.min.js?v=1'), fetch('assets/logo.png').then(function (r) { return r.arrayBuffer(); }).catch(function () { return null; })]).then(function (res) {
      var L = window.PDFLib;
      return L.PDFDocument.create().then(function (doc) {
        return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold), res[1] ? doc.embedPng(res[1]).catch(function () { return null; }) : null]).then(function (f) {
          var font = f[0], vet = f[1], logo = f[2];
          var oranje = L.rgb(1, 0.5, 0), grijs = L.rgb(0.37, 0.37, 0.37), zwart = L.rgb(0.1, 0.1, 0.1), lijn = L.rgb(0.89, 0.886, 0.875);
          var page = doc.addPage([595.28, 841.89]), y = 790, X = 50, B = 545;
          function tekst(t, x, yy, o) { o = o || {}; page.drawText(String(t), { x: x, y: yy, size: o.s || 10, font: o.b ? vet : font, color: o.c || zwart }); }
          function rechts(t, xr, yy, o) { o = o || {}; var w = (o.b ? vet : font).widthOfTextAtSize(String(t), o.s || 10); tekst(t, xr - w, yy, o); }
          function nieuwePagina() { page = doc.addPage([595.28, 841.89]); y = 790; }
          function ruimte(h) { if (y - h < 70) nieuwePagina(); }
          if (logo) { var sc = 150 / logo.width; page.drawImage(logo, { x: X, y: y - logo.height * sc + 20, width: logo.width * sc, height: logo.height * sc }); }
          y -= 50;
          tekst('Fiscale positie ' + jd.jaar, X, y, { s: 20, b: true }); y -= 22;
          tekst(jd.naam, X, y, { s: 13, b: true, c: oranje }); y -= 16;
          tekst('Gemaakt op ' + nu.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }) + ' door ' + ik + ' · ' + (R.compleet ? 'invoer compleet' : 'invoer nog niet compleet'), X, y, { s: 9, c: grijs }); y -= 26;
          // Berekening
          tekst('Berekening', X, y, { s: 12, b: true }); if (V) rechts(String(jd.jaar - 1), B, y, { s: 9, c: grijs }); rechts(String(jd.jaar), V ? 455 : B, y, { s: 9, b: true, c: grijs }); y -= 6;
          page.drawLine({ start: { x: X, y: y }, end: { x: B, y: y }, thickness: 1, color: lijn }); y -= 15;
          var regels = [['Resultaat uit onderneming', C.num(fp.resultaat), V ? C.num((jd.vorig.fp || {}).resultaat) : null], ['Niet-aftrekbaar deel gemengde kosten', R.gemengd, V && V.gemengd],
            ['Niet-aftrekbare boetes', C.num(fp.boetes), V && C.num((jd.vorig.fp || {}).boetes)], ['Overige fiscale correcties', C.num(fp.overig), V && C.num((jd.vorig.fp || {}).overig)],
            ['Bedrijfsresultaat na correcties', R.resultaatNa, V && V.resultaatNa, 1],
            ['Kleinschaligheidsinvesteringsaftrek (KIA)', -R.kia, V && -V.kia], ['Milieu-investeringsaftrek (MIA)', -R.mia, V && -V.mia], ['Energie-investeringsaftrek (EIA)', -R.eia, V && -V.eia],
            ['Desinvesteringsbijtelling', R.desinv, V && V.desinv], ['Winst vóór ondernemersaftrek', R.voorOa, V && V.voorOa, 1],
            ['Zelfstandigenaftrek', -R.za, V && -V.za], ['Startersaftrek', -R.sa, V && -V.sa], ['Overige ondernemersaftrek', -R.overigOa, V && -V.overigOa],
            ['Winst na ondernemersaftrek', R.naOa, V && V.naOa, 1], ['MKB-winstvrijstelling ' + pct(T.mkb), -R.mkb, V && -V.mkb], ['Belastbare winst uit onderneming', R.belastbaar, V && V.belastbaar, 2]];
          regels.forEach(function (g) {
            if (g[3]) y -= 4;
            if (g[3] === 1) page.drawLine({ start: { x: X, y: y + 12 }, end: { x: B, y: y + 12 }, thickness: 0.6, color: lijn });
            if (g[3] === 2) page.drawRectangle({ x: X - 6, y: y - 6, width: B - X + 12, height: 20, color: L.rgb(1, 0.95, 0.9) });
            tekst(g[0], X, y, { b: !!g[3] }); rechts(eur(g[1]), V ? 455 : B, y, { b: !!g[3] });
            if (V) rechts(eur(g[2]), B, y, { c: grijs, b: !!g[3] });
            y -= g[3] ? 19 : 15;
          });
          y -= 10;
          // Uitgangspunten
          ruimte(120);
          tekst('Uitgangspunten', X, y, { s: 12, b: true }); y -= 6; page.drawLine({ start: { x: X, y: y }, end: { x: B, y: y }, thickness: 1, color: lijn }); y -= 15;
          [['Gemengde kosten', (fp.methode || '') + ' over ' + eur(C.num(fp.relatie) + C.num(fp.repr) + C.num(fp.lunch))], ['', 'relatiegeschenken ' + eur(C.num(fp.relatie)) + ', representatie ' + eur(C.num(fp.repr)) + ', lunch en diners ' + eur(C.num(fp.lunch))],
            ['Urencriterium', fp.uren || 'niet ingevuld'], ['AOW-leeftijd op 1 januari', fp.aow || 'niet ingevuld'], ['Startersaftrek', fp.starter || 'niet ingevuld'],
            ['MKB-winstvrijstelling toepassen', fp.mkbToepassen || 'Ja'], ['KIA-grondslag', eur(R.kiaGrondslag)],
            ['Parameters ' + jd.jaar, 'zelfstandigenaftrek ' + eur(T.za) + ', startersaftrek ' + eur(T.sa) + ', MKB ' + pct(T.mkb)]].forEach(function (g) {
            tekst(g[0], X, y, { c: grijs }); tekst(g[1], 210, y); y -= 15;
          });
          // Investeringen
          function tabel(titel, kop, xs, rijen) {
            if (!rijen.length) return;
            y -= 10; ruimte(40 + rijen.length * 14);
            tekst(titel, X, y, { s: 12, b: true }); y -= 6; page.drawLine({ start: { x: X, y: y }, end: { x: B, y: y }, thickness: 1, color: lijn }); y -= 14;
            kop.forEach(function (k, i) { (xs[i] < 0 ? rechts : tekst)(k, Math.abs(xs[i]), y, { s: 8.5, b: true, c: grijs }); }); y -= 14;
            rijen.forEach(function (r) { ruimte(14); r.forEach(function (k, i) { (xs[i] < 0 ? rechts : tekst)(String(k).slice(0, 42), Math.abs(xs[i]), y, { s: 9 }); }); y -= 14; });
          }
          tabel('Investeringen', ['Omschrijving', 'Datum', 'Bedrag', 'MIA', 'EIA', 'KIA-grondslag'], [X, 250, -360, 375, 410, -B],
            jd.nu.inv.map(function (x, i) { var ri = R.investeringen.rijen[i] || {}; return [x.oms || '', x.datum ? datumNl(x.datum) : '', eur(C.num(x.bedrag)), x.mia || '', x.eia === 'Ja' ? 'Ja' : '', eur(ri.kia || 0)]; }));
          tabel('Desinvesteringen', ['Omschrijving', 'Verkocht', 'Verkoopwaarde', 'Eerder %', 'Binnen 5 jr', 'Bijtelling'], [X, 230, -350, -400, 415, -B],
            jd.nu.des.map(function (x, i) { var ri = R.desinvesteringen.rijen[i] || {}; return [x.oms || '', x.datum ? datumNl(x.datum) : '', eur(C.num(x.bedrag)), (x.pct || '') + '%', x.binnen5 || '', eur(ri.bij || 0)]; }));
          doc.getPages().forEach(function (pg, i, all) {
            pg.drawText('PoortEijk ZZP · Fiscale positie ' + jd.jaar + ' · ' + jd.naam, { x: X, y: 36, size: 8, font: font, color: grijs });
            var t = 'Pagina ' + (i + 1) + ' van ' + all.length; pg.drawText(t, { x: B - font.widthOfTextAtSize(t, 8), y: 36, size: 8, font: font, color: grijs });
          });
          doc.setTitle('Fiscale positie ' + jd.jaar + ' ' + jd.naam); doc.setAuthor('PoortEijk ZZP'); doc.setCreator('PoortEijk ZZP'); doc.setProducer('PoortEijk ZZP');
          doc.setSubject(''); doc.setKeywords([]); doc.setCreationDate(nu); doc.setModificationDate(nu);
          return doc.save();
        });
      });
    }).then(function (bytes) {
      var naam = ('Fiscale positie ' + jd.jaar + ' ' + jd.naam).replace(/[\\/:*?"<>|]/g, '') + '.pdf';
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a');
      a.href = url; a.download = naam; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      var info = { wie: ik, op: nu.toISOString() };
      zetJd(app, function (j) { j.nu = Object.assign({}, j.nu, { pdf: info }); j.bewaard = 'PDF gemaakt'; });
      STORE.saveJd(jd.id, jd.jaar, { pdf: info }).catch(function () {});
      STORE.jdLog(jd.id, 'Jaardossier ' + jd.jaar + ': PDF fiscale positie gemaakt');
    }).catch(function (e) { zetJd(app, function (j) { j.bewaard = ''; }); app.setState({ saveErr: 'PDF maken mislukt: ' + e.message }); });
  }

  // ---------------------------------------------------------------- Beheer: fiscale parameters
  function beheerVals(app, s) {
    var P = s.jdP || {}, conc = s.jdPConcept || {};
    var jaren = Object.keys(P).map(Number).sort();
    var out = { fiscLaden: !s.jdP, fiscKlaar: !!s.jdP };
    var weerg = function (p, v) { if (v === undefined || v === null || v === '') return ''; return p.s === 'pct' ? String(Math.round(v * 100000) / 1000).replace('.', ',') : String(v); };
    var stdVoor = function (y) { return Object.assign({ btwAuto: 0.027, btwAutoLaag: 0.015, btwAutoJaren: 4, btwTarief: 0.21, fiets: 0.07 }, P[y] || {}); };
    out.fiscJaren = jaren.map(function (y) { return { l: String(y), cls: conc[y] ? 'fth r bewerkt' : 'fth r' }; });
    out.fiscGrid = 'grid-template-columns: minmax(240px, 1fr) 24px repeat(' + jaren.length + ', 130px)';
    var groep = '';
    out.fiscRijen = C.PARAMS.map(function (p) {
      var kop = p.g !== groep ? p.g : ''; groep = p.g;
      return { kop: kop, heeftKop: !!kop, l: p.l, eenh: p.s === 'pct' ? '%' : p.s === 'jr' ? 'jr' : '€',
        cellen: jaren.map(function (y) {
          var bron = conc[y] || stdVoor(y);
          return { v: conc[y] && conc[y].__raw && conc[y].__raw[p.k] !== undefined ? conc[y].__raw[p.k] : weerg(p, bron[p.k]),
            on: function (ev) { var raw = ev.target.value; app.setState(function (st) {
              var cc = Object.assign({}, st.jdPConcept || {}), cur = Object.assign({}, cc[y] || kopie(st.jdP[y] || {}));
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
      app.setState(function (st) { var cc = Object.assign({}, st.jdPConcept || {}); cc[y] = kopie(st.jdP[laatste] || C.STANDAARD[2026]); delete cc[y].__raw;
        var p = Object.assign({}, st.jdP); p[y] = kopie(cc[y]); return { jdPConcept: cc, jdP: p, fiscMsg: 'Jaar ' + y + ' toegevoegd als kopie van ' + laatste + '. Pas de bedragen aan en sla op.' }; });
    };
    out.fiscMsg = s.fiscMsg || ''; out.heeftFiscMsg = !!s.fiscMsg;
    return out;
  }

  window.JDUI = JDUI;
})();
