// Rekenregels jaardossier. Draaien: node --test tests/reken.test.js
// Alle voertuigen zijn verzonnen; de uitkomsten zijn met de hand nagerekend.
const test = require('node:test');
const eq = require('node:assert/strict').equal;
const J = require('../assets/jdcalc.js');
const T = (jaar) => J.tarieven(J.STANDAARD, jaar).t;
const auto = (x) => Object.assign({ kenteken: 'AA-00-AA', brandstof: 'Brandstof', btwAftrek: 'Ja', van: '2024-01-01', tot: '', vrij: '0', kmReg: 'Nee', cat: '40000', bijtel: '22' }, x);
const reken = (x, jaar, kosten, keuze) => J.auto(auto(x), jaar, T(jaar), kosten, keuze);

test('bedragen lezen', () => {
  eq(J.num('1728,48'), 1728.48); eq(J.num('1728.48'), 1728.48); eq(J.num('1.728'), 1728); eq(J.num('1.728,48'), 1728.48); eq(J.num('€ 48.480'), 48480); eq(J.num(''), 0);
});
test('gewone auto: bijtelling en btw over een heel jaar', () => { const r = reken({}, 2026); eq(r.ib, 8800); eq(r.btw, 1080); });
test('auto die in de loop van het jaar start of stopt', () => {
  eq(reken({ van: '2026-12-01' }, 2026).ib, 747);            // 31/365 x 8.800
  eq(reken({ tot: '2026-06-30' }, 2026).dagen, 181);
  eq(reken({ tot: '2025-12-31' }, 2026).actief, false);
});
test('btw-forfait: jaar van ingebruikname plus vier jaar 2,7%, daarna 1,5%', () => {
  eq(reken({ van: '2022-07-02' }, 2026).forfait, 0.027);
  eq(reken({ van: '2022-07-02' }, 2027).forfait, 0.015);
  eq(reken({ btwAftrek: 'Nee' }, 2026).forfait, 0.015);
});
test('bijtelling is niet hoger dan de autokosten', () => { const r = reken({}, 2026, '5000'); eq(r.ib, 5000); eq(r.beperkt, true); });
test('elektrische auto: verlaagd percentage tot de drempel', () => {
  eq(reken({ brandstof: 'Elektrisch', cat: '45000', evDrempel: '30000', evPct: '18', van: '2026-01-01' }, 2027).ib, 8700);
});
const ev21 = { brandstof: 'Elektrisch', cat: '50000', evDrempel: '40000', evPct: '12', van: '2021-04-10' };
test('elektrische auto: na 60 maanden het percentage van het lopende jaar', () => {
  eq(reken(ev21, 2025).ib, 7000);
  const r = reken(ev21, 2026); eq(r.dagenNa, 245); eq(r.ib, 8879); // (120 x 7.000 + 245 x 9.800) / 365
  eq(reken(ev21, 2027).ib, 10400);                                  // 20% x 30.000 + 22% x 20.000
});
test('elektrische occasion zonder datum eerste toelating: niet raden, wel melden', () => {
  const x = Object.assign({}, ev21, { van: '2025-09-01' }), r = reken(x, 2026);
  eq(r.evOnbekend, true); eq(r.ib, 7000);
  eq(reken(Object.assign({}, x, { det: '2021-04-10' }), 2026).dagenNa, 245);
});
test('btw bij km-registratie of verklaring', () => {
  const x = { kmReg: 'Ja', bewijs: 'Verklaring' };
  let r = reken(x, 2026); eq(r.ib, 0); eq(r.btw, 0); eq(r.btwOpen, false);
  r = reken(x, 2026, null, { k: 'geen' }); eq(r.btw, 0); eq(r.btwOpen, false);
  eq(reken(x, 2026, null, { k: 'bedrag', b: '325,90' }).btw, 325);
  eq(reken(x, 2026, null, { k: 'forfait' }).btw, 1080);
});
test('fiets: 7% van de consumentenprijs', () => { eq(J.fiets({ van: '2026-07-24', tot: '', prijs: '1728,48' }, 2026, 0.07).ib, 53); eq(J.fiets({ van: '2026-07-24', tot: '', prijs: '1728,48' }, 2027, 0.07).ib, 120); });
test('ontbrekende jaarparameters in een oudere databaserij worden aangevuld', () => { const t = J.tarieven({ 2027: { za: 900 } }, 2027).t; eq(t.evPct, 0.2); eq(t.ytJaren, 17); eq(t.za, 900); });
const soorten = (x, jaar, fp) => J.signalen({ autos: [auto(x)] }, jaar, T(jaar), fp).map((s) => s.soort).join(',');
test('fiscale signalen', () => {
  eq(soorten({}, 2026), '');
  eq(soorten({ van: '2022-03-01' }, 2026), ''); eq(soorten({ van: '2022-03-01' }, 2027), 'forfait'); eq(soorten({ van: '2022-03-01' }, 2028), '');
  eq(soorten(ev21, 2026), 'forfait,ev'); eq(soorten(ev21, 2027), '');
  eq(soorten(Object.assign({}, ev21, { van: '2025-09-01' }), 2026), 'evdet');
  eq(soorten({ brandstof: 'Elektrisch' }, 2026), 'evpct');
  eq(soorten({ bijtel: '35' }, 2027), 'yt');
  eq(soorten({ kmReg: 'Ja' }, 2026), ''); eq(soorten({ kmReg: 'Ja', bewijs: 'Verklaring' }, 2027), ''); // bewust geen signaal zonder btw-keuze
  eq(soorten({ kmReg: 'Ja', btwK: { 2026: 'bedrag' } }, 2026), 'btw');
  eq(soorten({ tot: '2025-06-30', bijtel: '35' }, 2026), '');
});
test('youngtimer onder de leeftijdsgrens wordt gemeld', () => {
  const t = (det) => J.signalen({ autos: [auto({ bijtel: '35', det })] }, 2027, T(2027), {})[0].t;
  eq(/nog geen 17 jaar/.test(t('2011-02-01')), true); eq(/pas op 01-06-2027/.test(t('2010-06-01')), true); eq(/werk de waarde/.test(t('2005-06-01')), true);
});
test('fiscale positie: vaste uitkomst', () => {
  const r = J.fiscalePositie({ resultaat: '60000', relatie: '0', repr: '500', lunch: '500', methode: '80%-methode', boetes: '100', overig: '0', uren: 'Ja', aow: 'Nee', starter: 'Nee', overigOa: '0', mkbToepassen: 'Ja' }, [], [], T(2026));
  eq(r.resultaatNa, 60300); eq(r.za, 1200); eq(r.naOa, 59100); eq(Math.round(r.belastbaar), 51594); eq(r.compleet, true);
});
test('elektrisch: percentage en drempel moeten bij de eerste toelating passen', () => {
  const x = { brandstof: 'Elektrisch', cat: '68290', van: '2025-09-01', det: '2022-09-07', evPct: '16', evDrempel: '40000' };
  eq(soorten(x, 2026), 'evfout'); eq(soorten(x, 2027), 'ev,evfout'); eq(soorten(x, 2028), '');
  const goed = Object.assign({}, x, { evDrempel: '35000' });
  eq(soorten(goed, 2026), ''); eq(reken(goed, 2026).ib, 12923); eq(reken(goed, 2027).ib, 13301);
  eq(soorten({ brandstof: 'Elektrisch', van: '2028-02-01', det: '2028-02-01', evPct: '20', evDrempel: '30000' }, 2028), 'evfout');
});
test('vanaf 2028 geen verlaagd percentage meer, ook zonder eigen parameters voor dat jaar', () => {
  const r = J.tarieven(J.STANDAARD, 2028); eq(r.eigen, false); eq(r.t.evPct, 0.22); eq(r.t.ytJaren, 18); eq(r.t.za, 900);
  eq(reken({ brandstof: 'Elektrisch', cat: '68290', van: '2025-09-01', det: '2022-09-07', evPct: '16', evDrempel: '35000' }, 2028).ib, 15023);
  eq(J.tarieven(J.STANDAARD, 2031).t.ytJaren, 20);
});
test('btw-keuze loopt door naar volgende jaren, het bedrag niet', () => {
  const k = (x, jaar, fp, vorig) => { const reg = { autos: [auto(Object.assign({ kmReg: 'Ja', bewijs: 'KM' }, x))] }; return J.privegebruik(reg, {}, jaar, T(jaar), {}, J.btwKeuzes(reg, jaar, fp, vorig)).autos[0]; };
  eq(k({}, 2026).btwKeuze, '');
  const geen = { btwK: { 2026: 'geen' } };
  eq(k(geen, 2025).btwKeuze, ''); eq(k(geen, 2026).btwKeuze, 'geen'); eq(k(geen, 2027).btwKeuze, 'geen'); eq(k(geen, 2028).btwKeuze, 'geen');
  eq(k({ btwK: { 2026: 'geen', 2027: 'forfait' } }, 2028).btw, 1080);
  const bedrag = { btwK: { 2026: 'bedrag' } }, fp = { btwKeuze: { 'AA-00-AA': { b: '325' } } };
  eq(k(bedrag, 2026, fp).btw, 325); eq(k(bedrag, 2027, {}, fp).btw, 0); eq(k(bedrag, 2027, {}, fp).btwOpen, true);
  eq(k({}, 2027, {}, { btwKeuze: { 'AA-00-AA': { k: 'geen' } } }).btwKeuze, 'geen'); // eerdere opslagplaats
});
