"""Schermtest van de demoversie (verzonnen klanten). Draaien: python tests/scherm_test.py [map voor schermafdrukken]"""
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOTO = sys.argv[1] if len(sys.argv) > 1 else None
fouten, js = [], []


class Stil(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


srv = Server(('127.0.0.1', 0), functools.partial(Stil, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html?demo' % srv.server_address[1]


def check(ok, tekst):
    print(('ok    ' if ok else 'FOUT  ') + tekst)
    if not ok: fouten.append(tekst)


def pagina(b, jaar, breed=1440, hoog=900):
    ctx = b.new_context(viewport={'width': breed, 'height': hoog})
    p = ctx.new_page()
    p.on('pageerror', lambda e: js.append(str(e)))
    p.route('**/config.js*', lambda r: r.fulfill(content_type='application/javascript', body="window.APP_CONFIG={supabaseUrl:'',supabaseKey:'',jaar:%d};" % jaar))
    for u in ('https://cdn.jsdelivr.net/**', 'https://fonts.googleapis.com/**', 'https://fonts.gstatic.com/**'): p.route(u, lambda r: r.fulfill(body=''))
    p.goto(URL); p.wait_for_selector('.rail')
    return p


def nav(p, naam): p.locator('.rail >> text=' + naam).first.click(); p.wait_for_timeout(350)
def foto(p, naam):
    if FOTO: p.screenshot(path=os.path.join(FOTO, naam + '.png'))
def alle(p): p.locator('.jwseg:has-text("Alle klanten")').click(); p.wait_for_timeout(200)
def rij(p, naam): return p.locator('.jwrow', has_text=naam).first


with sync_playwright() as pw:
    b = pw.chromium.launch()
    for jaar in (2026, 2027):
        p = pagina(b, jaar)
        # Teamtabel: elke collega begint vooraan in een nieuwe rij
        nav(p, 'Vandaag')
        x = p.evaluate("[...document.querySelectorAll('.teamrow')].map(r => Math.round(r.children[0].getBoundingClientRect().left))")
        kop = p.evaluate("Math.round(document.querySelector('.teamgrid .hcell').getBoundingClientRect().left)")
        check(len(x) >= 2 and all(v == kop for v in x), '%d: teamtabel staat recht' % jaar)
        # Ringen en getallen staan per kolom recht onder elkaar, ook bij een collega zonder klanten
        p.evaluate("(() => { const a = window.__jdApp; a.setState({ clients: a.state.clients.map(c => c.admin === 'Marco' ? Object.assign({}, c, { admin: 'Jeroen' }) : c) }); })()"); p.wait_for_timeout(300)
        scheef = p.evaluate("""(() => { const r = [...document.querySelectorAll('.teamrow')].map(x => [...x.querySelectorAll('.tring .ring, .tring .trget')].map(e => { const b = e.getBoundingClientRect(); return e.classList.contains('ring') ? b.left : b.right; }));
          return Math.max(...r[0].map((_, i) => Math.max(...r.map(x => x[i])) - Math.min(...r.map(x => x[i])))); })()""")
        breed = p.evaluate("[...document.querySelectorAll('.teamgrid .cell.tring')].filter(c => c.scrollWidth > c.clientWidth + 1).length")
        check(scheef < 1, '%d: ringen staan per kolom recht (verschil %.1f px)' % (jaar, scheef)); check(breed == 0, '%d: teamtabel past in de kolommen: %d' % (jaar, breed))
        if FOTO: p.locator('.teamgrid').screenshot(path=os.path.join(FOTO, 'team_%d.png' % jaar))
        nav(p, 'Overzicht')
        m = p.evaluate("""(() => { const g = document.querySelector('.grid.ovz').getBoundingClientRect(), t = document.querySelector('.tablebox').getBoundingClientRect();
          return { over: t.width - g.width, klein: [...document.querySelectorAll('.tablebox button:not(:disabled), .snelrij button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.width < 24 || r.height < 24) }).length } })()""")
        check(abs(m['over']) < 20, '%d: overzichtstabel vult de breedte (rest %d px)' % (jaar, m['over']))
        check(m['klein'] == 0, '%d: geen knoppen kleiner dan 24 px in het overzicht (%d)' % (jaar, m['klein']))
        foto(p, 'overzicht_%d' % jaar)
        nav(p, 'Jaarwerk')
        check(p.locator('.jwkaart').count() == 4, '%d: vier kaarten in Jaarwerk' % jaar)
        alle(p)
        naam = p.locator('.jwrow .name').first.inner_text()
        rij(p, naam).locator('button:has-text("Privégebruik")').click(); p.wait_for_selector('.jdcat')
        check(p.locator('select.jdjaar').input_value() == str(jaar - 1), '%d: jaarveld toont %d' % (jaar, jaar - 1))
        p.keyboard.press('Escape')

    # ---- Jaardossier: invoeren, btw beoordelen, vastzetten, heropenen (jaar 2027, dossier 2026)
    p = pagina(b, 2027); nav(p, 'Jaarwerk'); alle(p)
    open_ = p.locator('.jwrow').filter(has=p.locator('.tt.o:has-text("Fiscale positie")')).first
    naam = open_.locator('.name').inner_text()
    p.evaluate("""n => { const a = window.__jdApp, id = a.state.clients.find(c => c.naam === n).id;
      localStorage.setItem('pz-jdv', JSON.stringify({ [id]: { klant_id: id, fietsen: [], autos: [
        { kenteken: 'EV-21-AA', brandstof: 'Elektrisch', btwAftrek: 'Ja', van: '2021-04-10', tot: '', vrij: '0', kmReg: 'Nee', cat: '50000', bijtel: '22', evDrempel: '40000', evPct: '12' },
        { kenteken: 'V-001-AA', brandstof: 'Brandstof', btwAftrek: 'Ja', van: '2024-01-01', tot: '', vrij: '0', kmReg: 'Ja', bewijs: 'Verklaring', cat: '40000', bijtel: '22' }] } })); a.setState({ sigD: null }) }""", naam)
    p.wait_for_timeout(400)
    foto(p, 'jaarwerk')
    p.locator('.sigbtn').click(); p.wait_for_timeout(300)
    check(p.locator('.sigrij').count() == 2, 'twee signalen in 2026 (60 maanden, forfait): %d' % p.locator('.sigrij').count())
    check('Beoordeel het privégebruik' not in p.locator('body').inner_text(), 'geen signaal om de btw te beoordelen')
    foto(p, 'signalen')
    p.locator('.sigrij', has_text='60 maanden').locator('button:has-text("Afgehandeld")').click(); p.wait_for_timeout(300)
    check(p.locator('.sigrij').count() == 1, 'afgehandeld signaal verdwijnt uit de lijst')
    p.locator('.sigrij').first.locator('button:has-text("Openen")').click(); p.wait_for_selector('.jdkaart')
    tot = lambda: p.locator('.jdcat .tot').all_inner_texts()
    check(tot()[1:] == ['€ 8.879', '€ 750'], 'totaal vóór beoordeling: ' + str(tot()))
    k = p.locator('.jdkaart', has=p.locator('.jdkk:has-text("Auto 2")'))
    check('eoordelen' not in k.inner_text(), 'geen btw-waarschuwing bij de auto')
    k.locator('label:has-text("Privégebruik voor de btw") select').select_option('bedrag')
    k.locator('label:has-text("Btw-correctie") input').fill('325'); p.wait_for_timeout(1000)
    check(tot()[2] == '€ 1.075', 'werkelijke btw-correctie telt mee: ' + str(tot()))
    p.locator('select.jdjaar').select_option('2027'); p.wait_for_timeout(900)
    k7 = p.locator('.jdkaart', has=p.locator('.jdkk:has-text("Auto 2")'))
    check(k7.locator('label:has-text("Privégebruik voor de btw") select').input_value() == 'bedrag', 'btw-keuze staat ook in het volgende jaar')
    check('(2026: € 325)' in k7.inner_text(), 'volgend jaar vraagt om een nieuw bedrag')
    k7.locator('label:has-text("Privégebruik voor de btw") select').select_option('geen'); p.wait_for_timeout(900)
    p.locator('select.jdjaar').select_option('2026'); p.wait_for_timeout(900)
    check(tot()[2] == '€ 1.075', 'andere keuze in 2027 verandert 2026 niet: ' + str(tot()))
    foto(p, 'privegebruik'); p.keyboard.press('Escape'); p.wait_for_timeout(400)
    p.locator('.jwseg:has-text("Alle klanten")').click(); p.wait_for_timeout(200)
    rij(p, naam).locator('.tt:has-text("Fiscale positie")').click(); p.wait_for_timeout(600)
    # Na het vastzetten verandert een nieuwe cataloguswaarde of een nieuw tarief het dossier 2026 niet meer
    p.evaluate("""() => { const v = JSON.parse(localStorage.getItem('pz-jdv')); Object.values(v)[0].autos[0].cat = '90000'; localStorage.setItem('pz-jdv', JSON.stringify(v));
      const a = window.__jdApp, P = JSON.parse(JSON.stringify(a.state.jdP)); P[2026].btwAutoLaag = 0.5; a.setState({ jdP: P, sigD: null }) }""")
    rij(p, naam).locator('button:has-text("Privégebruik")').click(); p.wait_for_selector('.jdvast')
    check(tot()[1:] == ['€ 8.879', '€ 1.075'], 'vastgezet dossier houdt zijn cijfers: ' + str(tot()))
    check(p.locator('.jdkaart input').first.is_disabled(), 'invoer is dicht in een vastgezet dossier')
    check(p.locator('button:has-text("PDF privégebruik")').is_enabled(), 'PDF blijft beschikbaar')
    foto(p, 'vastgezet')
    p.locator('.jdvast button').click(); p.wait_for_selector('.jdvast', state='detached'); p.wait_for_timeout(300)
    check(p.locator('.jdkaart input').first.is_enabled(), 'na heropenen weer te wijzigen')
    check(tot()[1] != '€ 8.879', 'na heropenen gelden de actuele gegevens: ' + str(tot()))
    p.keyboard.press('Escape'); p.wait_for_timeout(300)
    check(rij(p, naam).locator('.tt.o:has-text("Fiscale positie")').count() == 1, 'heropenen zet het vinkje terug')
    # Volledige download naar Excel
    nav(p, 'Beheer'); p.locator('button:has-text("Jaar en instellingen")').click(); p.wait_for_timeout(300)
    foto(p, 'download')
    with p.expect_download() as dl: p.locator('button:has-text("Download alles naar Excel")').click()
    import zipfile, xml.etree.ElementTree as ET
    pad = dl.value.path(); z = zipfile.ZipFile(pad)
    if FOTO: dl.value.save_as(os.path.join(FOTO, 'download.xlsx'))
    N = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    rijen = [ET.fromstring(z.read('xl/worksheets/sheet%d.xml' % i)).findall('.//' + N + 'row') for i in (1, 2, 3, 4)]
    aantal = p.evaluate('window.__jdApp.state.clients.length')
    check(len(rijen[0]) == aantal + 1, 'volledige download bevat alle klanten: %d' % (len(rijen[0]) - 1))
    check(len(rijen[1]) == 3, "auto's staan op een eigen blad")
    # Donker en Beheer openen zonder fouten
    nav(p, 'Beheer'); p.locator('button:has-text("Fiscale parameters")').click(); p.wait_for_timeout(300)
    check(p.locator('text=Youngtimer: minimale leeftijd').count() == 1, 'nieuwe parameters staan in Beheer')
    b.close()

check(not js, 'geen JavaScript-fouten ' + str(js[:3]))
print('\n%s' % ('ALLES GOED' if not fouten else '%d FOUT(EN)' % len(fouten)))
sys.exit(1 if fouten else 0)
