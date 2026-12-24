/*
 * Rekenregels jaardossier PoortEijk ZZP.
 * Overgenomen uit de Excels "Fiscale positie" en "Privégebruik" (december 2026), met drie wettelijke correcties
 * op de zelfstandigen- en startersaftrek (zie zelfstandigenaftrek hieronder). Met opties.excel = true rekent de
 * module exact als de Excel; dat gebruiken de tests.
 * Percentages in de invoer zijn hele procenten (22 = 22%). Tarieven per jaar staan als breuk (0.28 = 28%).
 */
(function (root) {
  // Parameters die per jaar in Beheer staan. v = sleutel, l = label, s = soort (pct, eur)
  var PARAMS = [
    { k: 'nagk', l: 'Niet-aftrekbaar deel gemengde kosten (80%-methode)', s: 'pct', g: 'Gemengde kosten' },
    { k: 'drempel', l: 'Drempel gemengde kosten', s: 'eur', g: 'Gemengde kosten' },
    { k: 'kiaMin', l: 'KIA minimum per bedrijfsmiddel', s: 'eur', g: 'KIA' },
    { k: 'kiaGeen', l: 'KIA geen aftrek t/m', s: 'eur', g: 'KIA' },
    { k: 'kia1', l: 'KIA schijf 1 t/m', s: 'eur', g: 'KIA' },
    { k: 'kiaPct', l: 'KIA percentage schijf 1', s: 'pct', g: 'KIA' },
    { k: 'kiaVast', l: 'KIA vast bedrag schijf 2', s: 'eur', g: 'KIA' },
    { k: 'kia2', l: 'KIA schijf 2 t/m', s: 'eur', g: 'KIA' },
    { k: 'kiaAfb', l: 'KIA afbouwpercentage', s: 'pct', g: 'KIA' },
    { k: 'kiaMax', l: 'KIA maximum investeringsbedrag', s: 'eur', g: 'KIA' },
    { k: 'desDrempel', l: 'Drempel desinvesteringsbijtelling', s: 'eur', g: 'Desinvestering' },
    { k: 'mia1', l: 'MIA categorie I (F/G)', s: 'pct', g: 'MIA en EIA' },
    { k: 'mia2', l: 'MIA categorie II (A/D)', s: 'pct', g: 'MIA en EIA' },
    { k: 'mia3', l: 'MIA categorie III (B/E)', s: 'pct', g: 'MIA en EIA' },
    { k: 'miaMin', l: 'MIA minimum per bedrijfsmiddel', s: 'eur', g: 'MIA en EIA' },
    { k: 'miaMax', l: 'MIA maximum investeringsbedrag', s: 'eur', g: 'MIA en EIA' },
    { k: 'eiaPct', l: 'EIA percentage', s: 'pct', g: 'MIA en EIA' },
    { k: 'eiaMin', l: 'EIA minimum per bedrijfsmiddel', s: 'eur', g: 'MIA en EIA' },
    { k: 'eiaMax', l: 'EIA maximum investeringsbedrag', s: 'eur', g: 'MIA en EIA' },
    { k: 'za', l: 'Zelfstandigenaftrek', s: 'eur', g: 'Ondernemersaftrek' },
    { k: 'sa', l: 'Startersaftrek', s: 'eur', g: 'Ondernemersaftrek' },
    { k: 'aow', l: 'Factor ondernemersaftrek bij AOW-leeftijd', s: 'pct', g: 'Ondernemersaftrek' },
    { k: 'mkb', l: 'MKB-winstvrijstelling', s: 'pct', g: 'Ondernemersaftrek' },
    { k: 'btwAuto', l: 'Btw-forfait auto', s: 'pct', g: 'Privégebruik' },
    { k: 'btwAutoLaag', l: 'Btw-forfait auto na overgangsperiode of zonder btw-aftrek', s: 'pct', g: 'Privégebruik' },
    { k: 'btwAutoJaren', l: 'Laag btw-forfait vanaf jaar na ingebruikname +', s: 'jr', g: 'Privégebruik' },
    { k: 'fiets', l: 'Bijtelling fiets', s: 'pct', g: 'Privégebruik' },
    { k: 'btwTarief', l: 'Btw-tarief motor (standaard)', s: 'pct', g: 'Privégebruik' },
    { k: 'evPct', l: 'Elektrische auto: verlaagde bijtelling van dit jaar', s: 'pct', g: 'Privégebruik' },
    { k: 'evMax', l: 'Elektrische auto: verlaagde bijtelling tot cataloguswaarde', s: 'eur', g: 'Privégebruik' },
    { k: 'ytJaren', l: 'Youngtimer: minimale leeftijd', s: 'jr', g: 'Privégebruik' }
  ];

  // Startwaarden. 2026: uit de Excel Fiscale positie (tabblad Tarieven), gecontroleerd tegen Belastingdienst.
  // 2025: Belastingdienst Fiscale informatie 2025 en Bijstellingsregeling directe belastingen 2025 (Stcrt. 2024, 38492).
  var STANDAARD = {
    2025: { nagk: 0.2, drempel: 5700, kiaMin: 450, kiaGeen: 2900, kia1: 70602, kiaPct: 0.28, kiaVast: 19769, kia2: 130744, kiaAfb: 0.0756, kiaMax: 392230,
      desDrempel: 2800, mia1: 0.45, mia2: 0.36, mia3: 0.27, miaMin: 2500, miaMax: 151000000, eiaPct: 0.4, eiaMin: 2500, eiaMax: 151000000,
      za: 2470, sa: 2123, aow: 0.5, mkb: 0.127, fiets: 0.07, btwAuto: 0.027, btwAutoLaag: 0.015, btwAutoJaren: 4, btwTarief: 0.21, evPct: 0.17, evMax: 30000, ytJaren: 15 },
    2026: { nagk: 0.2, drempel: 5700, kiaMin: 450, kiaGeen: 2900, kia1: 71683, kiaPct: 0.28, kiaVast: 20072, kia2: 132746, kiaAfb: 0.0756, kiaMax: 398236,
      desDrempel: 2900, mia1: 0.45, mia2: 0.36, mia3: 0.27, miaMin: 2500, miaMax: 153000000, eiaPct: 0.4, eiaMin: 2500, eiaMax: 153000000,
      za: 1200, sa: 2123, aow: 0.5, mkb: 0.127, fiets: 0.07, btwAuto: 0.027, btwAutoLaag: 0.015, btwAutoJaren: 4, btwTarief: 0.21, evPct: 0.18, evMax: 30000, ytJaren: 16 },
    // 2027 voorlopig: zelfstandigenaftrek, startersaftrek, MKB en EIA volgens Belastingplan 2027; overige bedragen nog gelijk aan 2026 tot de Belastingdienst ze publiceert
    2027: { nagk: 0.2, drempel: 5700, kiaMin: 450, kiaGeen: 2900, kia1: 71683, kiaPct: 0.28, kiaVast: 20072, kia2: 132746, kiaAfb: 0.0756, kiaMax: 398236,
      desDrempel: 2900, mia1: 0.45, mia2: 0.36, mia3: 0.27, miaMin: 2500, miaMax: 153000000, eiaPct: 0.455, eiaMin: 2500, eiaMax: 153000000,
      za: 900, sa: 10, aow: 0.5, mkb: 0.127, fiets: 0.07, btwAuto: 0.027, btwAutoLaag: 0.015, btwAutoJaren: 4, btwTarief: 0.21, evPct: 0.2, evMax: 30000, ytJaren: 17, voorlopig: true }
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isNaN(v) ? 0 : v;
    var t = String(v).replace(/[\s€]/g, '');
    // Eén punt zonder komma en niet precies drie cijfers erachter (1728.48, 0.5) is een decimaalpunt; anders is de punt een duizendtalscheiding (1.728 of 1.728,48)
    var n = /^-?\d+\.(\d{1,2}|\d{4,})$/.test(t) ? parseFloat(t) : parseFloat(t.replace(/\./g, '').replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }
  function leeg(v) { return v === null || v === undefined || String(v).trim() === ''; }
  function rdown(x) { return x < 0 ? Math.ceil(x) : Math.floor(x); }      // ROUNDDOWN(x,0)
  function rup(x) { return x < 0 ? Math.floor(x) : Math.ceil(x); }        // ROUNDUP(x,0)
  function rnd(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }      // ROUND(x,0), half weg van nul
  function dag(iso) { if (leeg(iso)) return null; var p = String(iso).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5; }

  // Tarieven voor een jaar: eigen jaar, anders het laatste eerdere jaar (zoals de Excel), anders niets
  var PRIVE_STD = { btwAuto: 0.027, btwAutoLaag: 0.015, btwAutoJaren: 4, btwTarief: 0.21, fiets: 0.07 };
  // Parameters die per jaar verschillen en in oudere databaserijen nog ontbreken.
  // Elektrisch: art. 13bis Wet LB / 3.20 Wet IB. Youngtimer: 16 jaar in 2026; 17 in 2027 en 18 in 2028 volgens het Belastingplan 2027 (aangenomen 15 december 2026).
  var JAAR_STD = { 2025: { evPct: 0.17, evMax: 30000, ytJaren: 15 }, 2026: { evPct: 0.18, evMax: 30000, ytJaren: 16 }, 2027: { evPct: 0.2, evMax: 30000, ytJaren: 17 }, 2028: { evPct: 0.22, evMax: 30000, ytJaren: 18 },
    2029: { evPct: 0.22, evMax: 30000, ytJaren: 19 }, 2030: { evPct: 0.22, evMax: 30000, ytJaren: 20 } };
  function jaarStd(jaar) { return JAAR_STD[jaar] || JAAR_STD[jaar < 2025 ? 2025 : 2030]; }
  function metJaar(t, jaar) { var o = aanvullen(t), j = jaarStd(jaar); Object.keys(j).forEach(function (k) { if (leeg(o[k])) o[k] = j[k]; }); return o; }
  function aanvullen(t) { var o = Object.assign({}, t); Object.keys(PRIVE_STD).forEach(function (k) { if (o[k] === undefined || o[k] === null || o[k] === '') o[k] = PRIVE_STD[k]; }); return o; }
  function tarieven(lijst, jaar) {
    if (lijst[jaar]) return { t: metJaar(lijst[jaar], jaar), jaar: jaar, eigen: true };
    var eerder = Object.keys(lijst).map(Number).filter(function (y) { return y < jaar; }).sort(function (a, b) { return b - a; })[0];
    // Terugvallen op een eerder jaar: de wettelijke waarden die per jaar verschillen (elektrisch, youngtimer) volgen wel het gevraagde jaar
    return eerder ? { t: Object.assign(metJaar(lijst[eerder], jaar), jaarStd(jaar)), jaar: eerder, eigen: false } : null;
  }

  // ---- Investeringen (tabblad Investeringen, deel A)
  function investeringen(rijen, T) {
    rijen = rijen || [];
    var r = rijen.map(function (x) {
      var gevuld = !leeg(x.oms) || !leeg(x.datum) || !leeg(x.bedrag) || !leeg(x.mia) || x.eia === 'Ja';
      var c = num(x.bedrag), cu = rup(c);
      var o = { gevuld: gevuld, kia: 0, mia: 0, eia: 0, st: '' };
      if (!gevuld) return o;
      o.kia = !leeg(x.oms) && !leeg(x.datum) && c > 0 && cu >= T.kiaMin ? cu : 0;
      o.st = leeg(x.oms) || leeg(x.datum) || leeg(x.bedrag) ? 'INVULLEN'
        : (!leeg(x.mia) && x.eia === 'Ja') ? 'MIA/EIA-conflict'
        : (!leeg(x.mia) && cu < T.miaMin) ? 'MIA onder minimum'
        : (x.eia === 'Ja' && cu < T.eiaMin) ? 'EIA onder minimum' : 'OK';
      return o;
    });
    var noemMia = 0, noemEia = 0;
    rijen.forEach(function (x, i) {
      if (!leeg(x.mia) && x.eia !== 'Ja' && !leeg(x.oms) && !leeg(x.datum) && r[i].kia >= T.miaMin) noemMia += r[i].kia;
      if (x.eia === 'Ja' && r[i].st === 'OK') noemEia += r[i].kia;
    });
    rijen.forEach(function (x, i) {
      if (!r[i].gevuld) return;
      var cu = rup(num(x.bedrag));
      if (!(leeg(x.oms) || leeg(x.datum) || leeg(x.mia) || x.eia === 'Ja' || cu < T.miaMin)) {
        var code = String(x.mia).toUpperCase(), p = (code === 'F' || code === 'G') ? T.mia1 : (code === 'A' || code === 'D') ? T.mia2 : T.mia3;
        r[i].mia = cu * p * Math.min(1, T.miaMax / noemMia);
      }
      if (!(leeg(x.oms) || leeg(x.datum) || x.eia !== 'Ja' || !leeg(x.mia) || cu < T.eiaMin)) r[i].eia = cu * T.eiaPct * Math.min(1, T.eiaMax / noemEia);
    });
    var grond = r.reduce(function (s, x) { return s + x.kia; }, 0);
    var kia = grond <= T.kiaGeen ? 0 : grond <= T.kia1 ? rnd(grond * T.kiaPct) : grond <= T.kia2 ? T.kiaVast : grond <= T.kiaMax ? rnd(T.kiaVast - (grond - T.kia2) * T.kiaAfb) : 0;
    return { rijen: r, grondslag: grond, kia: kia, mia: r.reduce(function (s, x) { return s + x.mia; }, 0), eia: r.reduce(function (s, x) { return s + x.eia; }, 0),
      fout: r.some(function (x) { return x.gevuld && x.st !== 'OK'; }) };
  }

  // ---- Desinvesteringen (tabblad Investeringen, deel B)
  function desinvesteringen(rijen, T) {
    rijen = rijen || [];
    var velden = ['oms', 'datum', 'bedrag', 'aanschaf', 'pct', 'eerder', 'binnen5'];
    var somJa = rijen.reduce(function (s, x) { return s + (x.binnen5 === 'Ja' ? num(x.bedrag) : 0); }, 0);
    var r = rijen.map(function (x) {
      var n = velden.filter(function (v) { return !leeg(x[v]); }).length;
      if (!n) return { gevuld: false, bij: 0, st: '' };
      var bij = x.binnen5 === 'Ja' && somJa > T.desDrempel ? Math.min(num(x.bedrag) * num(x.pct) / 100, num(x.eerder)) : 0;
      return { gevuld: true, bij: bij, st: n < 7 ? 'INVULLEN' : 'OK' };
    });
    return { rijen: r, totaal: r.reduce(function (s, x) { return s + x.bij; }, 0), fout: r.some(function (x) { return x.gevuld && x.st !== 'OK'; }) };
  }

  // ---- Fiscale positie (tabblad Fiscale positie)
  // fp: resultaat, relatie, repr, lunch, methode ('80%-methode' | 'Drempelmethode'), boetes, overig, uren, aow, starter, overigOa, mkbToepassen
  function fiscalePositie(fp, inv, des, T, opties) {
    fp = fp || {}; opties = opties || {};
    var gem = fp.methode === 'Drempelmethode' ? Math.min(num(fp.relatie) + num(fp.repr) + num(fp.lunch), T.drempel)
      : fp.methode === '80%-methode' ? (num(fp.relatie) + num(fp.repr) + num(fp.lunch)) * T.nagk : 0;
    var I = investeringen(inv, T), D = desinvesteringen(des, T);
    var o = {};
    o.resultaat = num(fp.resultaat); o.boetes = num(fp.boetes); o.overig = num(fp.overig);
    o.gemengd = gem;
    o.resultaatNa = num(fp.resultaat) + gem + num(fp.boetes) + num(fp.overig);
    o.kia = I.kia; o.mia = I.mia; o.eia = I.eia; o.desinv = D.totaal; o.kiaGrondslag = I.grondslag;
    o.nettoInv = I.kia + I.mia + I.eia - D.totaal;
    o.voorOa = o.resultaatNa - o.nettoInv;
    var uren = fp.uren === 'Ja', aow = fp.aow === 'Ja', starter = uren && fp.starter === 'Ja';
    if (opties.excel) {
      o.za = !uren ? 0 : (aow ? T.za : Math.min(T.za, Math.max(0, o.voorOa))) * (aow ? T.aow : 1);
      o.sa = starter ? T.sa * (aow ? T.aow : 1) : 0;
    } else {
      // Wet IB 2001 art. 3.76 en 3.76 lid 5: bij AOW-leeftijd de helft (afgerond naar boven, Belastingdienst noemt € 1.062),
      // en de zelfstandigenaftrek is niet hoger dan de winst vóór ondernemersaftrek, tenzij de startersaftrek wordt toegepast.
      var zaBedrag = aow ? rup(T.za * T.aow) : T.za;
      o.za = !uren ? 0 : starter ? zaBedrag : Math.min(zaBedrag, Math.max(0, o.voorOa));
      o.sa = starter ? (aow ? rup(T.sa * T.aow) : T.sa) : 0;
    }
    o.overigOa = num(fp.overigOa);
    o.oa = o.za + o.sa + o.overigOa;
    o.naOa = o.voorOa - o.oa;
    o.mkbPct = T.mkb;
    o.mkb = fp.mkbToepassen === 'Nee' ? 0 : o.naOa * T.mkb;
    o.belastbaar = o.naOa - o.mkb;
    o.investeringen = I; o.desinvesteringen = D;
    o.compleet = !leeg(fp.resultaat) && !leeg(fp.methode) && !leeg(fp.uren) && !leeg(fp.aow) && !leeg(fp.starter) && !leeg(fp.mkbToepassen) && !I.fout && !D.fout;
    return o;
  }

  // ---- Privégebruik (Excel Privégebruik): auto's, motor, fietsen
  function periode(jaar) { var a = Date.UTC(jaar, 0, 1) / 864e5, b = Date.UTC(jaar, 11, 31) / 864e5; return { a: a, b: b, n: b - a + 1 }; }

  // Verlaagd percentage van een elektrische auto: 60 maanden vanaf de eerste dag van de maand na de eerste toelating.
  // Zonder datum eerste toelating rekenen we met de ingebruikname, maar alleen als percentage en drempel bij dat jaar horen.
  var EV_JAREN = { '4/50000': [2019], '8/45000': [2020], '12/40000': [2021], '16/35000': [2022], '16/30000': [2023, 2024], '17/30000': [2025], '18/30000': [2026], '20/30000': [2027] };
  function heeftSplit(x) { return !leeg(x.evDrempel) && !leeg(x.evPct) && num(x.evDrempel) > 0; }
  function evEinde(x) {
    if (x.brandstof !== 'Elektrisch' || !heeftSplit(x)) return { dag: null, onbekend: false };
    var bron = x.det;
    if (leeg(bron)) {
      var jr = EV_JAREN[num(x.evPct) + '/' + num(x.evDrempel)];
      if (leeg(x.van) || !jr || jr.indexOf(Number(String(x.van).slice(0, 4))) < 0) return { dag: null, onbekend: true };
      bron = x.van;
    }
    var p = String(bron).split('-');
    return { dag: Date.UTC(+p[0] + 5, +p[1], 1) / 864e5, onbekend: false, geschat: leeg(x.det) };
  }
  // Percentage en drempel die horen bij het jaar van eerste toelating
  var EV_NORM = { 2019: [4, 50000], 2020: [8, 45000], 2021: [12, 40000], 2022: [16, 35000], 2023: [16, 30000], 2024: [16, 30000], 2025: [17, 30000], 2026: [18, 30000], 2027: [20, 30000] };
  function evAfwijking(x) {
    if (x.brandstof !== 'Elektrisch' || !heeftSplit(x) || leeg(x.det)) return null;
    var j = Number(String(x.det).slice(0, 4)), n = EV_NORM[j];
    if (j < 2019 || (n && num(x.evPct) === n[0] && num(x.evDrempel) === n[1])) return null;
    return { jaar: j, pct: n ? n[0] : null, drempel: n ? n[1] : null };
  }
  function dagIso(d) { return new Date(d * 864e5).toISOString().slice(0, 10); }

  // Btw bij km-registratie of verklaring: { k: 'geen' | 'bedrag' | 'forfait', b: bedrag }. Leeg = nog niet beoordeeld.
  // De keuze staat per auto en jaar (x.btwK = { 2026: 'geen' }) en loopt door naar volgende jaren tot er een nieuwe keuze is.
  // Het bedrag geldt altijd voor één jaar en staat in het jaardossier. fp.btwKeuze[..].k is de eerdere opslagplaats van de keuze.
  function btwKeuzes(reg, jaar, fp, fpVorig) {
    var uit = {}, eigen = (fp || {}).btwKeuze || {}, vorig = (fpVorig || {}).btwKeuze || {};
    ((reg || {}).autos || []).forEach(function (x, i) {
      var key = sleutelAuto(x, i), m = x.btwK || {}, e = eigen[key] || {}, v = vorig[key] || {}, k = '', van = null;
      var eerder = Object.keys(m).map(Number).filter(function (y) { return y < jaar && m[y]; }).sort(function (a, b) { return b - a; })[0];
      if (m[jaar]) k = m[jaar]; else if (e.k) k = e.k;
      else if (eerder !== jaar - 1 && v.k) { k = v.k; van = jaar - 1; }
      else if (eerder) { k = m[eerder]; van = eerder; }
      uit[key] = { k: k, b: e.b, van: van, bVorig: v.b };
    });
    return uit;
  }
  // kosten: autokosten ten laste van de winst in dit jaar (optioneel); de bijtelling IB is niet hoger dan die kosten
  function auto(x, jaar, T, kosten, keuze) {
    T = aanvullen(T || {});
    var P = periode(jaar), van = dag(x.van), tot = dag(x.tot);
    var forfait = (leeg(x.btwAftrek) || van === null) ? null : x.btwAftrek === 'Nee' ? T.btwAutoLaag : (jaar > Number(String(x.van).slice(0, 4)) + T.btwAutoJaren ? T.btwAutoLaag : T.btwAuto);
    var actief = van !== null && van <= P.b && (tot === null || tot >= P.a);
    var dagen = actief ? Math.min(tot === null ? P.b : tot, P.b) - Math.max(van, P.a) + 1 : 0;
    var cat = num(x.cat), bijtel = x.kmReg === 'Nee';
    // Elektrische auto met verlaagd percentage tot een drempel: deel tot de drempel tegen het verlaagde %, de rest tegen het gewone %
    var split = heeftSplit(x);
    var grondslag = split ? Math.min(cat, num(x.evDrempel)) * num(x.evPct) / 100 + Math.max(0, cat - num(x.evDrempel)) * num(x.bijtel) / 100 : cat * num(x.bijtel) / 100;
    var ev = evEinde(x), dagenNa = 0, grondslagNa = 0;
    if (actief && ev.dag !== null && !leeg(T.evPct)) {
      dagenNa = Math.max(0, Math.min(tot === null ? P.b : tot, P.b) - Math.max(van, P.a, ev.dag) + 1);
      grondslagNa = Math.min(cat, num(T.evMax)) * num(T.evPct) + Math.max(0, cat - num(T.evMax)) * num(x.bijtel) / 100;
    }
    var ib = !actief || !bijtel ? 0 : dagenNa ? rdown(((dagen - dagenNa) * grondslag + dagenNa * grondslagNa) / P.n) : rdown(dagen / P.n * grondslag);
    var kz = (keuze && keuze.k) || '', km = x.kmReg === 'Ja', btwVol = actief && forfait !== null ? rdown(dagen / P.n * cat * forfait * (1 - num(x.vrij) / 100)) : 0;
    var btw = bijtel ? btwVol : km && actief ? (kz === 'bedrag' ? Math.max(0, rdown(num(keuze.b))) : kz === 'forfait' ? btwVol : 0) : 0;
    var heeftKosten = kosten !== undefined && kosten !== null && String(kosten).trim() !== '';
    var o = { forfait: forfait, actief: actief, dagen: dagen, ibVoorMax: ib, beperkt: heeftKosten && ib > num(kosten), ib: heeftKosten ? Math.min(ib, Math.max(0, rdown(num(kosten)))) : ib,
      geenPct: actief && bijtel && leeg(x.bijtel), elektrisch: x.brandstof === 'Elektrisch', split: split,
      btw: btw, btwKeuze: kz, btwOpen: actief && km && (!kz || (kz === 'bedrag' && leeg(keuze.b))), dagenNa: dagenNa, evAfwijking: actief && bijtel && (ev.dag === null || ev.dag > P.a) ? evAfwijking(x) : null, evOnbekend: actief && ev.onbekend, evDag: ev.dag, evGeschat: !!ev.geschat };
    return o;
  }

  function motor(m, T) {
    m = m || {};
    var t = leeg(m.tarief) ? aanvullen(T || {}).btwTarief : num(m.tarief) / 100, termijn = leeg(m.termijn) ? 5 : num(m.termijn);
    var km = num(m.zak) + num(m.ww) + num(m.priv);
    var btwAanschaf = rdown(num(m.aanschaf) * t), btwBrandstof = rdown(num(m.brandstof) * t), btwOnderhoud = rdown(num(m.onderhoud) * t);
    var kosten = rdown(num(m.afschr) + num(m.brandstof) + num(m.mrb) + num(m.onderhoud) + num(m.verz));
    return { km: km, kosten: kosten, btwKosten: rdown(btwAanschaf + btwBrandstof + btwOnderhoud), perKm: km ? kosten / km : 0,
      ib: km ? rdown(num(m.priv) * (kosten / km)) : 0,
      btw: km && termijn ? rdown(((num(m.priv) + num(m.ww)) / km) * (btwAanschaf / termijn + btwBrandstof + btwOnderhoud)) : 0 };
  }

  function fiets(x, jaar, pct) {
    var P = periode(jaar), van = dag(x.van), tot = dag(x.tot);
    var actief = van !== null && van <= P.b && (tot === null || tot >= P.a);
    var dagen = actief ? Math.max(0, Math.min(tot === null ? P.b : tot, P.b) - Math.max(van, P.a) + 1) : 0;
    return { actief: actief, dagen: dagen, ib: actief ? rdown(num(x.prijs) / P.n * dagen * (pct || 0)) : 0 };
  }

  function sleutelAuto(x, i) { return (x.kenteken && String(x.kenteken).trim()) ? String(x.kenteken).trim().toUpperCase() : '#' + i; }
  function privegebruik(reg, motorInv, jaar, T, autokosten, btwKeuze) {
    reg = reg || {};
    autokosten = autokosten || {}; btwKeuze = btwKeuze || {};
    var A = (reg.autos || []).map(function (x, i) { var k = sleutelAuto(x, i); return auto(x, jaar, T, autokosten[k], btwKeuze[k]); });
    var F = (reg.fietsen || []).map(function (x) { return fiets(x, jaar, T ? T.fiets : 0); });
    var M = motor(motorInv, T);
    var o = { autos: A, fietsen: F, motor: M };
    o.autoIb = A.reduce(function (s, x) { return s + x.ib; }, 0);
    o.autoBtw = A.reduce(function (s, x) { return s + x.btw; }, 0);
    o.autoActief = A.filter(function (x) { return x.actief; }).length;
    o.fietsIb = F.reduce(function (s, x) { return s + x.ib; }, 0);
    o.ib = o.autoIb + M.ib + o.fietsIb;
    o.btw = o.autoBtw + M.btw;
    return o;
  }

  function evTekst(x, a) {
    var ing = num(x.evPct) + '% tot € ' + num(x.evDrempel).toLocaleString('nl-NL');
    return a.pct ? 'Bij eerste toelating in ' + a.jaar + ' hoort ' + a.pct + '% tot € ' + a.drempel.toLocaleString('nl-NL') + '; ingevuld is ' + ing + '.' : 'Bij eerste toelating in ' + a.jaar + ' geldt geen verlaagd percentage; ingevuld is ' + ing + '.';
  }
  // Tekst voor het tarief na de 60 maanden
  function evNaTekst(x, T) { return num(T.evPct) * 100 >= num(x.bijtel) ? num(x.bijtel) + '% over de hele cataloguswaarde' : (Math.round(T.evPct * 1000) / 10).toLocaleString('nl-NL') + '% tot € ' + num(T.evMax).toLocaleString('nl-NL') + ' en ' + num(x.bijtel) + '% daarboven'; }

  // Fiscale signalen bij de auto's van een klant in een jaar
  function signalen(reg, jaar, T, fp, fpVorig) {
    var uit = [], P = periode(jaar), BK = btwKeuzes(reg, jaar, fp, fpVorig);
    var nl = function (d) { return dagIso(d).split('-').reverse().join('-'); };
    ((reg || {}).autos || []).forEach(function (x, i) {
      var key = sleutelAuto(x, i), r = auto(x, jaar, T, null, BK[key]), naam = x.kenteken || 'Auto ' + (i + 1);
      if (!r.actief) return;
      var zet = function (soort, t) { uit.push({ k: jaar + ':' + soort + ':' + key, soort: soort, auto: naam, t: t }); };
      if (r.btwOpen) zet('btw', r.btwKeuze === 'bedrag' ? 'Vul de btw-correctie voor ' + jaar + ' in.' : 'Beoordeel het privégebruik voor de btw. ' + (x.bewijs === 'Verklaring' ? 'De verklaring' : 'De km-registratie') + ' geldt voor de bijtelling, niet automatisch voor de btw.');
      if (x.kmReg === 'Ja') return;
      if (x.btwAftrek === 'Ja' && Number(String(x.van).slice(0, 4)) + num(T.btwAutoJaren) + 1 === jaar) zet('forfait', 'Btw-forfait is in ' + jaar + ' voor het eerst ' + (T.btwAutoLaag * 100).toLocaleString('nl-NL') + '% in plaats van ' + (T.btwAuto * 100).toLocaleString('nl-NL') + '%.');
      if (r.evDag !== null && r.evDag > P.a && r.evDag <= P.b) zet('ev', 'De 60 maanden met ' + num(x.evPct) + '% lopen af. Vanaf ' + nl(r.evDag) + ' rekent het dashboard met ' + evNaTekst(x, T) + '.' + (r.evGeschat ? ' Gebaseerd op de ingebruikname: controleer de datum eerste toelating.' : ''));
      if (r.evOnbekend) zet('evdet', 'Vul de datum eerste toelating in. ' + num(x.evPct) + '% tot € ' + num(x.evDrempel).toLocaleString('nl-NL') + ' past niet bij ingebruikname in ' + String(x.van).slice(0, 4) + ', dus het einde van de 60 maanden is onbekend.');
      if (r.evAfwijking) zet('evfout', evTekst(x, r.evAfwijking));
      if (x.brandstof === 'Elektrisch' && !r.split) zet('evpct', 'Elektrische auto zonder verlaagd bijtellingspercentage. Controleer of dat klopt.');
      if (num(x.bijtel) >= 35) {
        var t = 'Youngtimer: werk de waarde in het economisch verkeer bij voor ' + jaar + '.';
        if (leeg(x.det)) t += ' Vul ook de datum eerste toelating in om de leeftijdsgrens van ' + num(T.ytJaren) + ' jaar te toetsen.';
        else {
          var p = String(x.det).split('-'), grens = Date.UTC(+p[0] + num(T.ytJaren), +p[1] - 1, +p[2]) / 864e5;
          if (grens > P.b) t = 'Deze auto is in ' + jaar + ' nog geen ' + num(T.ytJaren) + ' jaar. Toets of de youngtimerregeling nog geldt, ook met het overgangsrecht.';
          else if (grens > P.a) t += ' De auto wordt pas op ' + nl(grens) + ' ' + num(T.ytJaren) + ' jaar: toets de periode daarvoor, ook met het overgangsrecht.';
        }
        zet('yt', t);
      }
    });
    return uit;
  }

  var JDCALC = { btwKeuzes: btwKeuzes, signalen: signalen, evTekst: evTekst, evNaTekst: evNaTekst, jaarStd: jaarStd, metJaar: metJaar, PARAMS: PARAMS, STANDAARD: STANDAARD, tarieven: tarieven, investeringen: investeringen, desinvesteringen: desinvesteringen,
    fiscalePositie: fiscalePositie, auto: auto, sleutelAuto: sleutelAuto, motor: motor, fiets: fiets, privegebruik: privegebruik, num: num };
  if (typeof module !== 'undefined' && module.exports) module.exports = JDCALC; else root.JDCALC = JDCALC;
})(this);
