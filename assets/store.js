/*
 * Opslaglaag van het klantdashboard.
 * - Demo-modus (geen Supabase ingesteld in config.js, of ?demo in het adres): verzonnen klanten in de eigen browser.
 * - Live-modus: inloggen met wachtwoord + code uit een authenticator-app, rollen en live bijwerken via Supabase.
 */
(function () {
  var CFG = window.APP_CONFIG || {};
  var DEMO_URL = /[?&]demo\b/.test(location.search);
  var LIVE = !DEMO_URL && !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);

  // modelveld -> kolom in tabel "klanten"
  var KL = {
    naam: 'naam', status: 'status', admin: 'administrateur', freq: 'verwerking', bank: 'bank', software: 'boekhoudpakket',
    up: 'altijd_up2date', rechtsvorm: 'rechtsvorm', pakket: 'pakket', facturen: 'facturen', regime: 'btw_regime',
    btwMaand: 'btw_per_maand', pers: 'personenauto', best: 'bestelauto', km: 'km_registratie', uzgb: 'verklaring_uzgb',
    kmuzgb: 'km_uzgb_splitsen', motor: 'motor', fiets: 'fiets', pand: 'pand', bijz: 'bijzonderheden', email: 'email',
    voornaam: 'voornaam', achternaam: 'achternaam', btwnr: 'btw_nummer', btwid: 'btw_id', review: 'google_review',
    vanY: 'vanaf_jaar', vanQ: 'vanaf_kwartaal', stopY: 'gestopt_jaar', einde: 'einde',
    dCtrl: 'dienst_controle', dJw: 'dienst_jaarwerk', dIb: 'dienst_ib'
  };
  // Diensten per klant: staan aan tenzij uitdrukkelijk uitgezet
  var DIENST = ['dCtrl', 'dJw', 'dIb'];
  var BOOL = ['up', 'btwMaand', 'pers', 'best', 'km', 'uzgb', 'kmuzgb', 'motor', 'fiets', 'review'];
  // modelveld -> kolom in tabel "voortgang"
  var VG = { cq1: 'controle_q1', cq2: 'controle_q2', cq3: 'controle_q3', c25: 'controle_vj', jw25: 'jaarwerk_vj', fp25: 'fiscpos_vj', ib25: 'ib_vj', notities: 'notities' };

  function toDb(f, v) {
    if (f === 'vanQ') return v === null || v === undefined || v === '' || isNaN(v) ? null : parseInt(v, 10) + 1;
    if (f === 'vanY' || f === 'stopY' || f === 'facturen') return v === '' || v === null || v === undefined || isNaN(parseInt(v, 10)) ? null : parseInt(v, 10);
    if (BOOL.indexOf(f) >= 0) return !!v;
    if (DIENST.indexOf(f) >= 0) return v !== false;
    if (f === 'einde') return v || null;
    if (typeof v === 'string') return v.trim() === '' ? null : v;
    return v === undefined ? null : v;
  }

  function toClient(k, v) {
    var c = { id: k.id };
    Object.keys(KL).forEach(function (f) { var x = k[KL[f]]; c[f] = x === null || x === undefined ? '' : x; });
    BOOL.forEach(function (f) { c[f] = !!k[KL[f]]; });
    DIENST.forEach(function (f) { c[f] = k[KL[f]] !== false; });
    c.vanY = k.vanaf_jaar || null;
    c.vanQ = k.vanaf_kwartaal ? k.vanaf_kwartaal - 1 : null;
    c.stopY = k.gestopt_jaar || null;
    c.einde = k.einde || null;
    c.facturen = k.facturen === null || k.facturen === undefined ? '' : k.facturen;
    c.freq = c.freq === 'kwartaal' ? 'kwartaal' : 'maand';
    c.regime = c.regime || 'Normaal';
    c.status = c.status || 'Actief';
    c.heeftRij = !!v;
    v = v || {};
    c.months = []; c.mna = [];
    for (var i = 1; i <= 12; i++) { var m = v['m' + i]; c.months.push(!!m); c.mna.push(m === null || m === undefined); }
    c.btw = []; c.bna = [];
    for (var q = 1; q <= 4; q++) { var b = v['btw' + q]; c.btw.push(!!b); c.bna.push(b === null || b === undefined); }
    Object.keys(VG).forEach(function (f) { var x = v[VG[f]]; c[f] = x === undefined ? null : x; });
    c.notities = v.notities || '';
    c.wacht = v.wacht || {};
    var bm = v.btw_maand || {};
    c.btwm = []; for (var j = 1; j <= 12; j++) c.btwm.push(!!bm[j]);
    c.j25na = false;
    c.log = [];
    return c;
  }

  function diff(o, n) {
    var kl = {}, vg = {};
    Object.keys(KL).forEach(function (f) {
      if (JSON.stringify(o[f]) !== JSON.stringify(n[f])) kl[KL[f]] = toDb(f, n[f]);
    });
    for (var i = 0; i < 12; i++) if (o.months[i] !== n.months[i] || (o.mna && n.mna && o.mna[i] !== n.mna[i])) vg['m' + (i + 1)] = n.mna && n.mna[i] ? null : !!n.months[i];
    for (var q = 0; q < 4; q++) if (o.btw[q] !== n.btw[q] || (o.bna && n.bna && o.bna[q] !== n.bna[q])) vg['btw' + (q + 1)] = n.bna && n.bna[q] ? null : !!n.btw[q];
    Object.keys(VG).forEach(function (f) {
      if (o[f] !== n[f]) vg[VG[f]] = f === 'notities' ? (n[f] || null) : (n[f] === null ? null : !!n[f]);
    });
    if (JSON.stringify(o.wacht || {}) !== JSON.stringify(n.wacht || {})) vg.wacht = n.wacht || {};
    if (JSON.stringify(o.btwm || []) !== JSON.stringify(n.btwm || [])) { var bmo = {}; (n.btwm || []).forEach(function (x, i) { if (x) bmo[i + 1] = true; }); vg.btw_maand = bmo; }
    return { kl: kl, vg: vg };
  }

  // Bij een opgezegde klant: t/m welk jaar doen wij nog jaarwerk ('jw') of IB ('ib')?
  // Nieuwe vastlegging: einde.jwTm / einde.ibTm. Oude vastlegging: vinkje jw26/ib26 bij het opzegjaar.
  function tmJaar(c, k) {
    var e = c.einde || {};
    if (e[k + 'Tm'] !== undefined && e[k + 'Tm'] !== null) return e[k + 'Tm'];
    var y = e.jaar || parseInt(String(e.datum || '').slice(-4), 10) || (c.stopY || new Date().getFullYear());
    return e[k === 'jw' ? 'jw26' : 'ib26'] ? y : y - 1;
  }
  // Gaat de klant mee naar het nieuwe jaar? Actief en opgezegd met nog jaarwerk of IB over het vorige jaar.
  function gaatMee(c, jaar) {
    if (c.status === 'Gestopt') return false;
    if (c.status !== 'Opgezegd') return true;
    return jaar - 1 <= Math.max(tmJaar(c, 'jw'), tmJaar(c, 'ib'));
  }
  // Lege voortgangsregel voor een nieuw jaar
  function nieuwJaarRij(c, jaar) {
    var row = { klant_id: c.id, jaar: jaar, wacht: {}, btw_maand: {}, notities: c.notities || null };
    var stopt = c.status === 'Opgezegd';
    for (var i = 1; i <= 12; i++) row['m' + i] = stopt ? null : (c.freq === 'kwartaal' ? ((i - 1) % 3 === 0 ? false : null) : false);
    for (var q = 1; q <= 4; q++) row['btw' + q] = stopt || c.regime !== 'Normaal' ? null : false;
    row.controle_q1 = stopt ? null : false;
    row.controle_q2 = stopt ? null : false;
    row.controle_q3 = stopt ? null : false;
    var jwMee = !stopt || jaar - 1 <= tmJaar(c, 'jw'), ibMee = !stopt || jaar - 1 <= tmJaar(c, 'ib');
    row.controle_vj = jwMee && c.dCtrl !== false ? false : null;
    row.jaarwerk_vj = jwMee && c.dJw !== false ? false : null;
    row.fiscpos_vj = row.jaarwerk_vj;
    row.ib_vj = ibMee && c.dIb !== false ? false : null;
    return row;
  }

  var S = { live: LIVE, me: null, conn: 'offline', toClient: toClient, nieuwJaarRij: nieuwJaarRij, tmJaar: tmJaar, gaatMee: gaatMee };
  window.STORE = S;

  // ---- Jaardossier (demo: in deze browser, live: Supabase)
  function demoGet(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } }
  function demoSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function wieNu() { return S.me ? S.me.naam : null; }
  function leegDossier(id, jaar) { return { klant_id: id, jaar: jaar, specs: {}, fp: {}, inv: [], des: [], motor: {}, pdf: null }; }
  // Dossier van dit jaar en vorig jaar (voor de vergelijking) plus de vervoermiddelen van de klant
  S.loadJd = function (id, jaar) {
    if (!LIVE) {
      var d = demoGet('pz-jd', {}), v = demoGet('pz-jdv', {});
      return Promise.resolve({ nu: d[id + ':' + jaar] || leegDossier(id, jaar), vorig: d[id + ':' + (jaar - 1)] || null, vervoer: v[id] || { klant_id: id, autos: [], fietsen: [] } });
    }
    return Promise.all([
      sb.from('jaardossier').select('*').eq('klant_id', id).in('jaar', [jaar, jaar - 1]).then(must),
      sb.from('klant_vervoer').select('*').eq('klant_id', id).maybeSingle().then(must)
    ]).then(function (r) {
      var nu = r[0].filter(function (x) { return x.jaar === jaar; })[0], vorig = r[0].filter(function (x) { return x.jaar === jaar - 1; })[0];
      return { nu: nu || leegDossier(id, jaar), vorig: vorig || null, vervoer: r[1] || { klant_id: id, autos: [], fietsen: [] } };
    });
  };
  // Alleen de gewijzigde onderdelen opslaan, zodat twee collega's elkaars werk niet overschrijven
  S.saveJd = function (id, jaar, patch) {
    if (!LIVE) { var d = demoGet('pz-jd', {}), k = id + ':' + jaar; d[k] = Object.assign(d[k] || leegDossier(id, jaar), patch); demoSet('pz-jd', d); return Promise.resolve(); }
    return sb.from('jaardossier').upsert(Object.assign({ klant_id: id, jaar: jaar, gewijzigd_door: wieNu() }, patch), { onConflict: 'klant_id,jaar' }).select('gewijzigd_op').maybeSingle().then(must);
  };
  // Laatste wijziging van een dossier (om te zien of een collega er tussendoor in heeft gewerkt)
  S.jdVersie = function (id, jaar) {
    if (!LIVE) return Promise.resolve(null);
    return sb.from('jaardossier').select('gewijzigd_op, gewijzigd_door').eq('klant_id', id).eq('jaar', jaar).maybeSingle().then(must);
  };
  S.saveVervoer = function (id, patch) {
    if (!LIVE) { var v = demoGet('pz-jdv', {}); v[id] = Object.assign(v[id] || { klant_id: id, autos: [], fietsen: [] }, patch); demoSet('pz-jdv', v); return Promise.resolve(); }
    return sb.from('klant_vervoer').upsert(Object.assign({ klant_id: id, gewijzigd_door: wieNu() }, patch), { onConflict: 'klant_id' }).then(must);
  };
  S.loadParams = function () {
    if (!LIVE) return Promise.resolve(demoGet('pz-jdp', null) || JSON.parse(JSON.stringify(window.JDCALC ? JDCALC.STANDAARD : {})));
    return sb.from('fiscale_parameters').select('jaar, waarden').then(function (r) {
      var out = {}; (must(r) || []).forEach(function (x) { out[x.jaar] = x.waarden; }); return out;
    });
  };
  S.saveParams = function (jaar, waarden) {
    if (!LIVE) { var p = demoGet('pz-jdp', null) || JSON.parse(JSON.stringify(JDCALC.STANDAARD)); p[jaar] = waarden; demoSet('pz-jdp', p); return Promise.resolve(); }
    return sb.from('fiscale_parameters').upsert({ jaar: jaar, waarden: waarden, gewijzigd_door: wieNu() }, { onConflict: 'jaar' }).then(must);
  };
  // SharePoint-adres per klant (map met de jaardossiers)
  S.loadSpUrls = function () {
    if (!LIVE) { var v = demoGet('pz-jdv', {}), o = {}; Object.keys(v).forEach(function (k) { if (v[k].sp_url) o[k] = v[k].sp_url; }); return Promise.resolve(o); }
    return sb.from('klant_vervoer').select('klant_id, sp_url').range(0, 9999).then(function (r) { var o = {}; (must(r) || []).forEach(function (x) { if (x.sp_url) o[x.klant_id] = x.sp_url; }); return o; });
  };
  // Korte stand van alle jaardossiers van een jaar (voor de markering in Jaarwerk)
  S.loadJdStatus = function (jaar) {
    if (!LIVE) { var d = demoGet('pz-jd', {}), o = {}; Object.keys(d).forEach(function (k) { var x = d[k]; if (x.jaar === jaar) o[x.klant_id] = x; }); return Promise.resolve(o); }
    return sb.from('jaardossier').select('*').eq('jaar', jaar).range(0, 9999).then(function (r) { var o = {}; (must(r) || []).forEach(function (x) { o[x.klant_id] = x; }); return o; });
  };
  // Vervoermiddelen van alle klanten plus motor en autokosten uit de jaardossiers van een jaar (voor het overzicht privégebruik)
  S.loadPgAlle = function (jaar) {
    if (!LIVE) {
      var v = demoGet('pz-jdv', {}), d = demoGet('pz-jd', {}), jd = {};
      Object.keys(d).forEach(function (k) { if (d[k].jaar === jaar) jd[d[k].klant_id] = d[k]; });
      return Promise.resolve({ vervoer: v, jd: jd });
    }
    return Promise.all([
      sb.from('klant_vervoer').select('*').range(0, 9999).then(must),
      sb.from('jaardossier').select('*').eq('jaar', jaar).range(0, 9999).then(must)
    ]).then(function (r) {
      var v = {}, jd = {};
      (r[0] || []).forEach(function (x) { v[x.klant_id] = x; });
      (r[1] || []).forEach(function (x) { jd[x.klant_id] = x; });
      return { vervoer: v, jd: jd };
    });
  };
  // Fiscaal signaal als afgehandeld markeren (of weer openzetten); eerst opnieuw lezen zodat collega's elkaar niet overschrijven
  S.saveSignaal = function (id, key, waarde) {
    var zet = function (o) { o = Object.assign({}, o || {}); if (waarde) o[key] = waarde; else delete o[key]; return o; };
    if (!LIVE) return S.saveVervoer(id, { signalen: zet((demoGet('pz-jdv', {})[id] || {}).signalen) });
    return sb.from('klant_vervoer').select('*').eq('klant_id', id).maybeSingle().then(must).then(function (r) { return S.saveVervoer(id, { signalen: zet((r || {}).signalen) }); });
  };
  S.jdLog = function (id, text) { if (LIVE) return log(id, text); return Promise.resolve(); };

  if (!LIVE) return;

  // ---- 30 dagen onthouden: sessie in localStorage (onthouden) of sessionStorage (tot browser sluit)
  var REM = 'pz-onthoud', TOT = 'pz-onthoud-tot';
  function ls(fn) { try { return fn(); } catch (e) { return null; } }
  function onthouden() { return ls(function () { return localStorage.getItem(REM) === '1'; }); }
  function wisSessies() {
    ls(function () { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('sb-') === 0) localStorage.removeItem(k); }); });
    ls(function () { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('sb-') === 0) sessionStorage.removeItem(k); }); });
  }
  if (onthouden()) {
    var tot = parseInt(ls(function () { return localStorage.getItem(TOT); }) || '0', 10);
    if (!tot || Date.now() > tot) { wisSessies(); ls(function () { localStorage.removeItem(REM); localStorage.removeItem(TOT); }); }
  }
  var opslag = {
    getItem: function (k) { return ls(function () { return (onthouden() ? localStorage : sessionStorage).getItem(k); }); },
    setItem: function (k, v) { ls(function () { (onthouden() ? localStorage : sessionStorage).setItem(k, v); }); },
    removeItem: function (k) { ls(function () { localStorage.removeItem(k); }); ls(function () { sessionStorage.removeItem(k); }); }
  };
  S.setOnthouden = function (aan) {
    ls(function () {
      if (aan) { localStorage.setItem(REM, '1'); localStorage.setItem(TOT, String(Date.now() + 30 * 24 * 3600 * 1000)); }
      else { localStorage.removeItem(REM); localStorage.removeItem(TOT); }
    });
  };
  S.onthouden = function () { return !!onthouden(); };

  var hash = location.hash || '';
  var wantNewPw = /type=(invite|recovery)/.test(hash);
  var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: opslag } });
  S.client = sb;

  function err(e) { return (e && (e.message || e.error_description)) || String(e); }
  function must(r) { if (r.error) throw new Error(err(r.error)); return r.data; }

  var cbAuth = function () {};
  // Na wachtwoord: tweestapsverificatie afdwingen, daarna profiel laden
  function naInloggen(session) {
    return sb.auth.mfa.getAuthenticatorAssuranceLevel().then(function (r) {
      var lv = r.data || {};
      if (lv.currentLevel === 'aal2') return laadProfiel(session);
      return sb.auth.mfa.listFactors().then(function (f) {
        var totp = (f.data && f.data.totp || []).filter(function (x) { return x.status === 'verified'; });
        if (totp.length) cbAuth({ type: 'mfa', factorId: totp[0].id });
        else cbAuth({ type: 'enroll' });
      });
    }).catch(function (e) { cbAuth({ type: 'error', msg: err(e) }); });
  }
  function laadProfiel(session) {
    return sb.from('profielen').select('naam, rol').eq('id', session.user.id).maybeSingle().then(function (r) {
      if (r.error || !r.data) { cbAuth({ type: 'noProfile', email: session.user.email }); return; }
      S.me = { id: session.user.id, naam: r.data.naam, rol: r.data.rol, email: session.user.email, thema: (session.user.user_metadata || {}).thema || null, startPagina: (session.user.user_metadata || {}).start || null };
      cbAuth({ type: 'signedIn', me: S.me });
    });
  }

  // Weergavekeuze per gebruiker online bewaren (in het eigen account, geen tabel nodig)
  S.saveStart = function (v) { return sb.auth.updateUser({ data: { start: v } }).then(function (r) { if (r && r.error) throw r.error; }); };
  S.saveThema = function (v) { return sb.auth.updateUser({ data: { thema: v } }).then(function (r) { if (r && r.error) throw r.error; }); };

  S.init = function (cb) {
    cbAuth = cb;
    var started = false;
    sb.auth.onAuthStateChange(function (event, session) {
      if (event === 'PASSWORD_RECOVERY') { wantNewPw = true; cb({ type: 'newPassword' }); return; }
      if (event === 'SIGNED_OUT') { S.me = null; cb({ type: 'signedOut' }); return; }
      if (event === 'INITIAL_SESSION') {
        started = true;
        if (!session) { cb({ type: 'signedOut' }); return; }
        if (wantNewPw) { cb({ type: 'newPassword' }); return; }
        setTimeout(function () { naInloggen(session); }, 0);
        return;
      }
      if (event === 'SIGNED_IN' && started && !S.me && !wantNewPw) setTimeout(function () { naInloggen(session); }, 0);
    });
  };

  S.signIn = function (email, pw, onth) {
    S.setOnthouden(onth);
    return sb.auth.signInWithPassword({ email: email, password: pw }).then(function (r) { if (r.error) throw new Error('Inloggen mislukt. Controleer je e-mailadres en wachtwoord.'); });
  };
  S.signOut = function () { return sb.auth.signOut().then(function () { S.setOnthouden(false); wisSessies(); }); };
  S.resetPw = function (email) {
    return sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }).then(function (r) { if (r.error) throw new Error(err(r.error)); });
  };
  S.setPw = function (pw) {
    return sb.auth.updateUser({ password: pw }).then(function (r) {
      if (r.error) throw new Error(err(r.error));
      wantNewPw = false;
      history.replaceState(null, '', location.pathname);
      return sb.auth.getSession();
    }).then(function (r) { return naInloggen(r.data && r.data.session); });
  };

  // Authenticator-app koppelen
  S.enroll = function () {
    return sb.auth.mfa.listFactors().then(function (f) {
      var oud = (f.data && f.data.all || []).filter(function (x) { return x.factor_type === 'totp' && x.status !== 'verified'; });
      return Promise.all(oud.map(function (x) { return sb.auth.mfa.unenroll({ factorId: x.id }); }));
    }).then(function () {
      return sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Telefoon ' + new Date().toISOString().slice(0, 16) });
    }).then(function (r) {
      var d = must(r);
      return { factorId: d.id, qr: d.totp.qr_code, secret: d.totp.secret };
    });
  };
  S.verify = function (factorId, code) {
    return sb.auth.mfa.challengeAndVerify({ factorId: factorId, code: code }).then(function (r) {
      if (r.error) throw new Error('De code klopt niet of is verlopen. Probeer de nieuwste code uit de app.');
      return sb.auth.getSession();
    }).then(function (r) { return laadProfiel(r.data.session); });
  };

  // Instellingen (huidig jaar, peilmaand)
  S.loadSettings = function () {
    return sb.from('instellingen').select('sleutel, waarde').then(function (r) {
      var out = {};
      (r.data || []).forEach(function (x) { out[x.sleutel] = x.waarde; });
      return out;
    });
  };
  S.setSetting = function (k, v) {
    return sb.from('instellingen').upsert({ sleutel: k, waarde: v }, { onConflict: 'sleutel' }).then(must);
  };
  S.loadYears = function () {
    return sb.from('voortgang').select('jaar').range(0, 19999).then(function (r) {
      var ys = {};
      (must(r) || []).forEach(function (x) { ys[x.jaar] = 1; });
      return Object.keys(ys).map(Number).sort();
    });
  };

  S.loadAll = function (jaar) {
    return Promise.all([
      sb.from('klanten').select('*').order('naam').range(0, 4999),
      sb.from('voortgang').select('*').eq('jaar', jaar).range(0, 4999)
    ]).then(function (rs) {
      var kl = must(rs[0]), vg = must(rs[1]);
      var byId = {};
      vg.forEach(function (v) { byId[v.klant_id] = v; });
      return kl.map(function (k) { return toClient(k, byId[k.id]); });
    });
  };

  S.subscribe = function (onChange, onConn) {
    var t = null;
    function bump() { clearTimeout(t); t = setTimeout(onChange, 250); }
    // Live-verbinding altijd met het actuele toegangsbewijs (na de code uit de app), anders laat de database geen meldingen door
    function zetToken(s) { if (s && s.access_token && sb.realtime && sb.realtime.setAuth) sb.realtime.setAuth(s.access_token); }
    sb.auth.onAuthStateChange(function (ev, s) { if (ev === 'TOKEN_REFRESHED' || ev === 'MFA_CHALLENGE_VERIFIED' || ev === 'SIGNED_IN') zetToken(s); });
    sb.auth.getSession().then(function (r) { zetToken(r.data && r.data.session); start(); }).catch(start);
    function start() {
    sb.channel('klantdashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'klanten' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'voortgang' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'instellingen' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vraagposten' }, bump)
      .subscribe(function (status) { S.conn = status === 'SUBSCRIBED' ? 'live' : (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ? 'offline' : 'connecting'); onConn(S.conn); });
    }
  };

  function log(id, text) {
    return sb.from('historie').insert({ klant_id: id, wie: S.me ? S.me.naam : '?', wat: text }).then(function (r) { if (r.error) console.warn(r.error); });
  }

  S.persist = function (o, n, text, jaar) {
    var d = diff(o, n), jobs = [];
    if (Object.keys(d.kl).length) {
      // Beheer wijzigt direct; een collega alleen de vrijgegeven kenmerken, via een beveiligde databasefunctie
      if (S.me && S.me.rol === 'beheer') jobs.push(sb.from('klanten').update(d.kl).eq('id', n.id).then(must));
      else jobs.push(sb.rpc('klant_kenmerken_wijzigen', { p_id: n.id, p_velden: d.kl }).then(must));
    }
    if (Object.keys(d.vg).length) {
      var row = Object.assign({ klant_id: n.id, jaar: jaar }, d.vg);
      jobs.push(sb.from('voortgang').upsert(row, { onConflict: 'klant_id,jaar' }).then(must));
    }
    return Promise.all(jobs).then(function () { return log(n.id, text); });
  };

  S.create = function (c, text, jaar) {
    var row = {};
    Object.keys(KL).forEach(function (f) { row[KL[f]] = toDb(f, c[f]); });
    return sb.from('klanten').insert(row).select('id').single().then(function (r) {
      var id = must(r).id, vg = { klant_id: id, jaar: jaar, wacht: {}, btw_maand: {} };
      for (var i = 0; i < 12; i++) vg['m' + (i + 1)] = c.mna && c.mna[i] ? null : !!c.months[i];
      for (var q = 0; q < 4; q++) vg['btw' + (q + 1)] = c.bna && c.bna[q] ? null : !!c.btw[q];
      vg.controle_q1 = false; vg.controle_q2 = false; vg.controle_q3 = false;
      // Klant al van voor dit jaar: jaarwerk over vorig jaar staat open voor de diensten die we doen
      var oud = c.vanY && parseInt(c.vanY, 10) < jaar;
      vg.controle_vj = oud && c.dCtrl !== false ? false : null;
      vg.jaarwerk_vj = oud && c.dJw !== false ? false : null;
      vg.fiscpos_vj = vg.jaarwerk_vj;
      vg.ib_vj = oud && c.dIb !== false ? false : null;
      return sb.from('voortgang').insert(vg).then(must).then(function () { return log(id, text); }).then(function () { return id; });
    });
  };

  // Nieuw jaar: voortgangsregels aanmaken voor alle lopende klanten (bestaande regels blijven staan)
  S.startYear = function (clients, jaar) {
    var rows = clients.filter(function (c) { return gaatMee(c, jaar); }).map(function (c) { return nieuwJaarRij(c, jaar); });
    var parts = [];
    for (var i = 0; i < rows.length; i += 200) parts.push(rows.slice(i, i + 200));
    return parts.reduce(function (p, part) {
      return p.then(function () { return sb.from('voortgang').upsert(part, { onConflict: 'klant_id,jaar', ignoreDuplicates: true }).then(must); });
    }, Promise.resolve()).then(function () {
      // Opgezegde klanten zonder werk meer in het nieuwe jaar gaan naar Gestopt
      var weg = clients.filter(function (c) { return c.status === 'Opgezegd' && !gaatMee(c, jaar); });
      return weg.reduce(function (p, c) {
        return p.then(function () { return sb.from('klanten').update({ status: 'Gestopt', gestopt_jaar: jaar - 1 }).eq('id', c.id).then(must); })
          .then(function () { return log(c.id, 'Bij jaarovergang ' + jaar + ' naar Gestopt: geen jaarwerk of IB meer door ons'); });
      }, Promise.resolve());
    }).then(function () { return S.setSetting('huidig_jaar', jaar); }).then(function () { return rows.length; });
  };

  S.loadAfvinkLog = function () {
    return sb.from('historie').select('wat, wanneer').or('wat.ilike.%afgevinkt%,wat.ilike.% gedaan,wat.ilike.%teruggezet naar open%').order('wanneer', { ascending: false }).range(0, 49999).then(must);
  };
  S.loadVp = function () {
    return sb.from('vraagposten').select('*').order('wanneer', { ascending: false }).range(0, 19999).then(must);
  };
  S.addVp = function (klantId, aantal) {
    return sb.from('vraagposten').insert({ klant_id: klantId, jaar: new Date().getFullYear(), aantal: aantal, wie: S.me ? S.me.naam : '?' }).then(must)
      .then(function () { return log(klantId, 'Vraagposten geregistreerd: ' + aantal); });
  };
  S.updVp = function (row, aantal) {
    return sb.from('vraagposten').update({ aantal: aantal, gewijzigd_door: S.me ? S.me.naam : '?', gewijzigd_op: new Date().toISOString() }).eq('id', row.id).then(must)
      .then(function () { return log(row.klant_id, 'Vraagposten gecorrigeerd: ' + row.aantal + ' → ' + aantal); });
  };
  S.delVp = function (row) {
    return sb.from('vraagposten').delete().eq('id', row.id).then(must).then(function () { return log(row.klant_id, 'Vraagposten verwijderd: ' + row.aantal); });
  };

  S.loadOwnNotes = function () {
    return sb.from('eigen_notities').select('klant_id, tekst').then(function (r) {
      var out = {};
      (r.data || []).forEach(function (x) { if (x.tekst) out[x.klant_id] = x.tekst; });
      return out;
    });
  };
  S.saveOwnNote = function (id, tekst) {
    return sb.from('eigen_notities').upsert({ gebruiker: S.me.id, klant_id: id, tekst: tekst || null, gewijzigd_op: new Date().toISOString() }, { onConflict: 'gebruiker,klant_id' }).then(must);
  };

  S.loadLog = function (id) {
    return sb.from('historie').select('wie, wat, wanneer').eq('klant_id', id).order('wanneer', { ascending: false }).limit(100).then(function (r) {
      return must(r).map(function (l) {
        var d = new Date(l.wanneer);
        return { wie: l.wie, wat: l.wat, wanneer: d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }) };
      });
    });
  };
})();
