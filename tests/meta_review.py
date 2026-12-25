"""Search, 404, page transitions, metadata, preview images and the content policy."""
import argparse
import base64
import math
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', choices=['chromium', 'webkit', 'firefox'], default='chromium')
parser.add_argument('--output', type=Path, default=Path('output/playwright/meta'))
parser.add_argument('--only', default='', help='run only the sections whose name contains this')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card
base = args.base_url.rstrip('/') + '/'
failures, checks = [], 0


def check(ok, what):
    global checks
    checks += 1
    if not ok:
        failures.append(what)
    return ok


def until(page, state, seconds=6):
    """Says whether the state came. Playwright's wait_for_function would end the whole section instead."""
    for _ in range(int(seconds * PATIENCE * 20)):
        if page.evaluate(state):
            return True
        page.wait_for_timeout(50)
    return False


class Server(ThreadingHTTPServer):
    daemon_threads, request_queue_size = True, 128

    def handle_error(self, *_):
        pass  # a browser that leaves a page drops its connections


def serve(answer):
    """Starts a server of our own on a free port. It calls answer(request) for everything."""
    server = Server(('127.0.0.1', 0), type('Handler', (BaseHTTPRequestHandler,), {'do_GET': answer, 'do_POST': answer, 'log_message': lambda *_: None}))
    Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_port}/'


# Rows of the open palette: path below the site root, name, note and the marked letters.
ROWS = '''root => [...document.querySelectorAll('.finder a')].map(a => ({path: a.href.replace(root, ''), name: a.querySelector('.finder-name')?.textContent,
  marks: [...a.querySelectorAll('mark')].map(m => m.textContent).join('|')}))'''
# Contrast of every text in the palette against its line, chosen and not, painted through a canvas because the colours are mixes.
CONTRAST = '''() => {
  const pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  const paint = (...layers) => { pen.clearRect(0, 0, 1, 1); for (const c of layers) { pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); } return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = rgb => rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const sheet = getComputedStyle(document.querySelector('.finder-ticket')).backgroundColor, out = [];
  for (const row of document.querySelectorAll('.finder a')) for (const on of [false, true]) {
    if (on) { row.focus(); row.getAnimations({subtree: true}).forEach(a => a.finish()); }
    const back = on ? [sheet, getComputedStyle(row.closest('.finder-sheet'), '::before').backgroundColor] : [sheet];
    for (const part of row.querySelectorAll('.finder-name,.finder-note,mark')) out.push([ratio(paint(...back, getComputedStyle(part).color), paint(...back)), row.textContent + (on ? ' chosen' : '')]);
    const tile = row.querySelector('.finder-tile'), ground = [...back, getComputedStyle(tile).backgroundColor];
    out.push([ratio(paint(...ground, getComputedStyle(tile).color), paint(...ground)) * 1.5, row.textContent + ' icon' + (on ? ' chosen' : '')]);
  }
  for (const part of document.querySelectorAll('.finder-group,.finder-stub span,.finder-close')) out.push([ratio(paint(sheet, getComputedStyle(part).color), paint(sheet)), part.textContent]);
  return out.sort((a, b) => a[0] - b[0]).slice(0, 3);
}'''


def search(browser):
    noten, schlaf = 'sechserrechner/', 'sleepcalculator/'
    wisper, kiste, game = 'wisperpfister/', 'spielchischte/', 'https://misterpfister.net/baseline-tennis/'
    page = browser.new_page(locale='de-CH', reduced_motion='reduce', viewport={'width': 1280, 'height': 800})
    page.set_default_timeout(4000 * PATIENCE)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))
    find, press = page.locator, page.keyboard.press
    rows = lambda: page.evaluate(ROWS, base)
    # First hits per term: the best one leads, more than one name the order.
    german = {'sch': [schlaf, noten, kiste], 'app': [wisper, kiste], 'apps': [wisper, kiste], 'grades': [noten], 'noten': [noten, noten + '#points-title'],
              'sleep': [schlaf], 'wecker': [schlaf], 'billard': [kiste], 'minigolf': [kiste], 'schach': [kiste], 'kontakt': [wisper, kiste], 'mail': [wisper, kiste],
              'noten schweiz': [noten], 'tennis': [game, game + '#tischtennis'], 'ueber': ['#hintergrund'], 'UEBER MICH': ['#hintergrund'], 'english': ['en/'], 'language': ['en/']}
    english = {'grades': [noten, noten + '#points-title'], 'sleep': [schlaf], 'notenrechner': [noten], 'schlafrechner': [schlaf], 'alarm': [schlaf], 'pool': ['en/' + kiste],
               'app': ['en/' + wisper, 'en/' + kiste], 'contact': ['en/' + wisper, 'en/' + kiste], 'about': ['en/#about'], 'deutsch': [''], 'sprache wechseln': ['']}
    for path, terms in (('', german), ('en/', english)):
        page.goto(base + path)
        press('/')
        check(find('.finder[open]').count() == 1, f'/ opens the search on /{path}')
        if not find('.finder[open]').count():
            press('Control+k')
        page.wait_for_load_state('networkidle')
        requests.clear()
        for term, wanted in terms.items():
            find('.finder input').fill(term)
            found = [row['path'] for row in rows()]
            check(found[:len(wanted)] == wanted, f'/{path} "{term}" finds {wanted} first, got {found[:4]}')
        check(not requests, f'Typing sends nothing: {requests[:3]}')
        for tip in range(2): # the suggested words have to work themselves
            find('.finder input').fill('xyzzy')
            check(find('.finder p').is_visible() and 'xyzzy' in find('.finder p').inner_text() and not rows(), f'/{path} has an empty state that names the query')
            find('.finder-tips button').nth(tip).click()
            check(rows()[0]['path'] == (noten, schlaf)[tip], f'/{path} suggestion {tip + 1} finds its calculator first')
        press('Escape')
        check(find('.finder').is_hidden(), 'Escape closes the search with a query in the field')

    page.goto(base)
    find('.find-trigger').click()
    query = find('.finder input')
    names = page.evaluate("[...document.querySelectorAll('.finder [role=group]')].map(g => document.getElementById(g.getAttribute('aria-labelledby')).textContent)")
    check(names == ['Werkzeuge', 'Apps', 'Seiten'], f'Three named groups: {names}')
    check(find('.finder nav').get_attribute('aria-label') == 'Treffer', 'The result list is called Treffer')
    check(page.evaluate("[...document.querySelectorAll('.finder a')].every(a => a.offsetHeight >= 44 && a.querySelector('svg'))"), 'Every line is at least 44 px high and has an icon')
    external = page.evaluate("[...document.querySelectorAll('.finder a')].filter(a => a.lastElementChild.innerHTML.includes('18 6')).map(a => [a.host, a.target, a.rel])")
    check(external == [['github.com', '_blank', 'noopener noreferrer']], f'Only the link to another site has the outward arrow: {external}')
    status = find('.finder [role=status]')
    check(status.count() == 1 and status.inner_text().strip() == '', 'The status region is there before anything is typed, and silent')
    query.fill('noten')
    check(status.inner_text().strip() == '', 'The number of results waits until typing pauses')
    page.wait_for_timeout(420)
    check(status.inner_text().startswith('2 Treffer'), f'The number of results is announced: {status.inner_text()!r}')
    query.fill('ueb')
    check(rows()[0]['marks'] == 'Üb', f"The matching letters are marked: {rows()[0]}")
    query.fill('billard')
    check(rows()[0]['marks'] == 'Billard', f"A match outside the name is shown as the reason: {rows()[0]}")
    query.fill('<img src=x onerror=alert(1)>')
    check(not find('.finder img').count() and not rows(), 'Typed markup stays text')

    query.fill('sch')
    press('ArrowDown')
    focused = "document.activeElement.querySelector?.('.finder-name')?.textContent || document.activeElement.tagName"
    check(page.evaluate(focused) == 'Notenrechner', 'Arrow down moves on from the first, already chosen line')
    press('ArrowUp'); press('ArrowUp')
    check(page.evaluate(focused) == 'INPUT', 'Arrow up from the first line returns to the field')
    press('ArrowDown'); press('l')
    check(query.input_value() == 'schl' and page.evaluate(focused) == 'INPUT', f'Typing on goes back into the field: {query.input_value()!r}')
    press('ArrowDown'); press('Backspace')
    check(query.input_value() == 'sch', 'Backspace works from a line as well')
    press('ArrowDown'); press('Control+b'); press('Space')
    check(query.input_value() == 'sch', 'Shortcuts and the space bar are not typed into the field')
    query.fill('')
    press('End')
    check(page.evaluate(focused) == 'English', 'End goes to the last line')
    press('Home')
    check(page.evaluate(focused) == 'Notenrechner', 'Home goes to the first line')
    find('.finder a').nth(2).hover()
    check(page.evaluate("document.querySelector('.finder .on')?.textContent.startsWith('Schlafrechner')"), 'The pointer moves the same marker')
    query.fill('')
    for _ in range(12):
        press('ArrowDown')
    page.wait_for_timeout(150)
    check(page.evaluate("document.querySelector('.finder .on') === document.activeElement"), 'A resting pointer does not steal the marker when the list scrolls beneath it')
    query.fill('sch'); query.press('Enter')
    page.wait_for_url('**/sleepcalculator/')
    check(True, 'Enter opens the best result')
    page.goto(base + noten)
    find('.grade-name').first.click()
    press('/')
    check(find('.finder[open]').count() == 0 and find('.grade-name').first.input_value() == '/', 'A slash typed into a field stays there')
    press('Control+k')
    check(find('.finder[open]').count() == 1, 'Ctrl K opens the search from a field')
    here = find('.finder [aria-current=page]')
    check(here.count() == 1, 'The current page is marked')
    if here.count():
        here.click()
        check(page.url == base + noten and find('.grade-name').first.input_value() == '/', 'Choosing the current page does not reload it')
    page.goto(base + 'en/spielchischte/privacy/')
    press('/'); find('.finder input').fill('deutsch')
    check([row['path'] for row in rows()][:1] == ['spielchischte/datenschutz/'], 'The language entry leads to the same page in the other language')
    page.close()

    for theme in ('light', 'dark'):
        page = browser.new_page(color_scheme=theme, locale='de-CH', reduced_motion='reduce')
        page.goto(base)
        page.keyboard.press('Control+k')
        page.locator('.finder input').fill('e')
        lowest = page.evaluate(CONTRAST)
        check(lowest[0][0] >= 4.5, f'Contrast in the {theme} palette: {lowest}')
        page.close()

    # A keyboard on the screen leaves less of the visual viewport: the palette has to fit in, not under it.
    phone = browser.new_page(viewport={'width': 393, 'height': 760}, has_touch=True, locale='de-CH')
    phone.add_init_script('''(() => { const view = Object.assign(new EventTarget(), {height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1});
      Object.defineProperty(window, 'visualViewport', {value: view}); })()''')
    phone.goto(base)
    phone.locator('.find-trigger').tap()
    moving = phone.evaluate("document.querySelector('.finder').getAnimations({subtree: true}).length")
    check(moving > 0, 'Opening is animated')
    phone.evaluate("Object.assign(visualViewport, {height: 410, offsetTop: 24}); visualViewport.dispatchEvent(new Event('resize'))")
    phone.wait_for_timeout(600)
    box = phone.locator('.finder').bounding_box()
    check(box['y'] >= 24 and box['y'] + box['height'] <= 434 and box['height'] > 300, f'The palette fits above the keyboard: {box}')
    phone.locator('.finder a').last.scroll_into_view_if_needed()
    last = phone.locator('.finder a').last.bounding_box()
    check(last['y'] + last['height'] <= 434, f'The last line can be reached above the keyboard: {last}')
    check(phone.evaluate("document.querySelector('.finder').getAnimations({subtree: true}).filter(a => a.playState === 'running').length") == 0, 'The motion ends')
    phone.screenshot(path=args.output / f'search-{args.browser}.png')
    phone.locator('.finder-close').tap()
    phone.wait_for_timeout(300)
    check(phone.locator('.finder').is_hidden(), 'The close button closes')
    check(phone.evaluate("Object.keys(localStorage).length + Object.keys(sessionStorage).length") == 0, 'Nothing is stored')
    phone.close()
    # An iPhone measures the field when that gets the focus, and pushes the page behind along while its keyboard comes up.
    phone = browser.new_page(viewport={'width': 393, 'height': 760}, has_touch=True, locale='de-CH')
    phone.add_init_script('''Object.defineProperty(navigator, 'standalone', {value: false});
      document.addEventListener('focusin', e => { if (e.target.matches('.finder input')) { const r = e.target.getBoundingClientRect(); window.met = [r.x, r.y, r.width]; } });''')
    phone.goto(base); phone.evaluate("scrollTo({top: 900, behavior: 'instant'})"); phone.wait_for_timeout(200)
    phone.locator('.find-trigger').evaluate('el => el.click()')
    met, moving = phone.evaluate("[window.met, document.querySelector('.finder').getAnimations().length]"); phone.wait_for_timeout(500)
    rest = phone.evaluate("(r => [r.x, r.y, r.width])(document.querySelector('.finder input').getBoundingClientRect())")
    check(max(abs(a - b) for a, b in zip(met, rest)) < 1.5 and moving > 0, f'The field has its final place when it gets the focus, and the ticket still flies in: {met} {rest} {moving}')
    phone.evaluate("scrollTo({top: 300, behavior: 'instant'})"); phone.wait_for_timeout(200)
    check(phone.evaluate('scrollY') == 900, f'The page behind the search stays where it is: {phone.evaluate("scrollY")}')
    phone.locator('.finder-close').tap(); phone.wait_for_timeout(300); phone.evaluate("scrollTo({top: 300, behavior: 'instant'})"); phone.wait_for_timeout(100)
    check(phone.evaluate('scrollY') == 300, 'Afterwards it scrolls again')
    phone.close()
    check(not errors, f'No script errors: {errors}')


def header(browser):
    """finder.js puts its button into the header after the first paint: its place is free before, so the links never jump."""
    for route in ('', 'sleepcalculator/', 'en/spielchischte/', '404.html'):
        for width in (320, 768, 1440):
            places = []
            for blocked in (True, False):
                page = browser.new_page(viewport={'width': width, 'height': 800}, reduced_motion='reduce')
                if blocked:
                    page.route('**/finder.js*', lambda r: r.abort())
                page.goto(base + route)
                page.wait_for_timeout(120)
                places.append(page.evaluate("[document.querySelector('.main-nav').getBoundingClientRect().left, document.querySelectorAll('.find-trigger').length]"))
                page.close()
            check(places[0][0] == places[1][0] and [p[1] for p in places] == [0, 1], f'/{route} at {width}px: the links stand still when the search arrives: {places}')


def lost(browser):
    # The test server knows no custom error page, so unknown addresses are answered here the way GitHub Pages does it.
    def visit(path, wait, **options):
        page = browser.new_context(**{'locale': 'de-CH', 'viewport': {'width': 1280, 'height': 800}, **options}).new_page()
        page.set_default_timeout(4000 * PATIENCE)
        page.errors = []
        page.on('pageerror', lambda e: page.errors.append(str(e)))
        page.route(lambda url: '/nope' in url, lambda route: route.fulfill(status=404, content_type='text/html; charset=utf-8', body=page.request.get(base + '404.html').text()))
        page.add_init_script('''window.seen_ = new Set(); setInterval(() => { const c = document.querySelector('.board canvas'); if (c?.width) seen_.add(c.toDataURL()); }, 50);
          window.shift_ = 0; window.moved_ = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => { shift_ += e.value; moved_.push(e.value.toFixed(4) + ' at ' + Math.round(e.startTime) + ': ' + e.sources.map(({node, previousRect: a, currentRect: b}) => `${node?.localName || node?.nodeName}.${node?.className ?? ''} ${a.x | 0},${a.y | 0} ${a.width | 0}x${a.height | 0} > ${b.x | 0},${b.y | 0} ${b.width | 0}x${b.height | 0}`).join('; ')); })).observe({type: 'layout-shift', buffered: true}); } catch {}''')
        page.goto(base + path)
        page.wait_for_timeout(wait)
        return page

    heads = {'de': 'Hier hält kein Zug.', 'en': 'No train stops here.'}
    for path, locale, lang in (('nope/', 'de-CH', 'de'), ('nope/', 'en-GB', 'en'), ('nope/', 'fr-CH', 'de'), ('en/nope/', 'de-CH', 'en')):
        page = visit(path, 300, locale=locale, reduced_motion='reduce')
        head = page.locator('h1')
        check(page.evaluate('document.documentElement.lang').startswith(lang) and head.count() == 1 and head.inner_text() == heads[lang],
              f'/{path} in {locale} speaks {lang}: {head.all_inner_texts()}')
        shown = ' '.join(page.locator('body').inner_text().split())
        words = ('Hier hält', 'Startseite', 'Kleine Tools', 'hält hier nicht'), ('No train', 'home page', 'Small tools', 'does not stop here')
        check(all(w in shown for w in words[lang == 'en']) and not any(w in shown for w in words[lang == 'de']), f'/{path} in {locale} mixes no languages')
        targets = page.evaluate("[...document.querySelectorAll('.board a, .lost a, .brand')].map(a => a.href)")
        check(len(targets) == 8 and all(('/en/' in t) == (lang == 'en') or 'rechner' in t or 'sleepcalc' in t or 'baseline' in t for t in targets), f'/{path} in {locale} links into its language: {targets}')
        for target in targets:
            if target.startswith(base):
                check(page.request.get(target).ok, f'404 link works: {target}')
        page.keyboard.press('Control+k')
        check(page.locator('.finder a').last.get_attribute('href') == base + ('' if lang == 'en' else 'en/'), f'/{path} in {locale}: the search has the same language')
        check(('Page not found' in page.title()) == (lang == 'en'), f'/{path} in {locale}: title {page.title()!r}')
        page.context.close()

    asked = {'nope/%3Cimg%20src=x%20onerror=alert(1)%3E/': '/nope/<img src=x onerror=alert(1)>/', 'nope/%E0%A4%A': '/nope/%E0%A4%A',
             'nope/%E2%80%AEtxt%00/': '/nope/txt/', 'nope/gr%C3%BCezi%20du/': '/nope/grüezi du/'}
    for path, text in asked.items():
        page = visit(path, 200, reduced_motion='reduce')
        check(page.locator('.asked').text_content() == text and not page.locator('.board img').count() and not page.errors, f'The board shows {text!r}: {page.locator(".asked").text_content()!r} {page.errors}')
        page.context.close()
    phone = visit('nope/' + 'weit-weg-' * 30, 300, viewport={'width': 320, 'height': 640}, has_touch=True, device_scale_factor=2)
    check(len(phone.locator('.asked').text_content()) == 80, 'A long address is cut in the middle')
    check(phone.evaluate('document.documentElement.scrollWidth') == 320, 'The board fits a small phone')
    small = phone.evaluate("[...document.querySelectorAll('.board a, .lost a, .nav-shell a, .nav-shell button')].filter(e => e.offsetWidth && (e.offsetHeight < 44 || e.offsetWidth < 24)).map(e => e.className)")
    check(not small, f'Touch targets on the 404 page: {small}')
    phone.context.close()

    page = visit('nope/schlafrechner-alt/', 3000)
    canvas = page.locator('.board canvas')
    ink = "document.querySelector('.board canvas').toDataURL()"
    late, turned = page.evaluate(ink), page.evaluate('seen_.size')
    check(turned > 6, f'The flaps turn: {turned} different pictures')
    connection = page.evaluate("[...document.querySelectorAll('.board .next')].map(a => a.pathname)")
    check(connection == ['/sleepcalculator/'], f'A half remembered address names the connection: {connection}')
    canvas.screenshot(path=args.output / f'board-{args.browser}.png')
    still = visit('nope/schlafrechner-alt/', 200, reduced_motion='reduce')
    check(still.evaluate(ink) == late, 'The turning ends in the picture that reduced motion shows at once')
    check(page.evaluate(ink) == late and page.evaluate('seen_.size') == turned, 'The board turns only once')
    check(page.evaluate('shift_') <= .02, f'Layout shift on the 404 page: {page.evaluate("moved_")}')
    check(not page.errors, f'No script errors on the 404 page: {page.errors}')
    page.context.close()
    still.context.close()

    for name, options in {'Without scripts': {'java_script_enabled': False}, 'With forced colours': {'forced_colors': 'active'}}.items():
        page = visit('nope/schlaf/', 200, **options)
        text = page.locator('.board').inner_text()
        check('hält hier nicht' in text and page.locator('.board a').first.is_visible() and not page.locator('.board canvas').is_visible(), f'{name} the board stands as text')
        check(not options.get('forced_colors') or 'Dein Anschluss' in text and '/nope/schlaf/' in text and not page.errors, f'{name} the address and the connection are there: {text!r}')
        page.context.close()


# The two navigation events made by hand: this way every pair of pages can be checked without travelling.
CROSS = r'''([type, url]) => {
  const vt = {types: new Set(), ready: Promise.resolve(), finished: new Promise(done => { window.landed_ = done; }), skipTransition() { this.skipped = true; }}, from = {url};
  if (type === 'pagereveal') Object.defineProperty(window, 'navigation', {configurable: true, value: {activation: {from}}});
  dispatchEvent(Object.assign(new Event(type), {viewTransition: vt, activation: {entry: from}}));
  const {'header-ground': pane, ...names} = Object.fromEntries([...document.querySelectorAll('[style*=view-transition-name]')].filter(e => e.style.viewTransitionName).map(e => [e.style.viewTransitionName, e.classList[0]]));
  // The pane of the header goes along as a solid copy, unless a landscape shines through it.
  const [header, copy] = document.querySelectorAll('.site-header'), box = e => { const {x, y, width, height} = e.getBoundingClientRect(); return [x, y, width, height].map(Math.round).join(); };
  const open = innerWidth > 1100 && document.documentElement.matches('.aloft, .pale, .dusk, .evening, .staged'), solid = !!copy && pane === 'site-header' && box(copy) === box(header) && !/rgba|\/|transparent/.test(getComputedStyle(copy).backgroundColor);
  return {types: [...vt.types].join(), names, state: document.documentElement.className, skipped: !!vt.skipped, header: vt.skipped || open ? !copy : solid};
}'''
# A card into view. The first stage of the apps lies below the sheet before it until the link to its chapter leads there.
BRING = "e => { const first = e.matches('.app-teaser'); (first ? e.closest('section') : e).scrollIntoView({block: first ? 'start' : 'center', behavior: 'instant'}); }"
RETURN = "dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))"
# The class of a card whose words lie on its picture.
ONTO = '''tool => {
  const card = document.querySelector(`[data-transition-card=${tool}]`), [p, q] = ['.app-art, .ticket-art', 'h3'].map(s => card.querySelector(s).getBoundingClientRect());
  return Math.min(p.right, q.right) > Math.max(p.left, q.left) && Math.min(p.bottom, q.bottom) > Math.max(p.top, q.top) ? card.classList[0] : null;
}'''
# Waits until no WebGL scene has drawn for a while.
REST = '''async () => {
  let drawn = 0, before = -1;
  for (const {prototype} of [WebGLRenderingContext, WebGL2RenderingContext]) for (const name of ['drawArrays', 'drawElements']) {
    const draw = prototype[name]; prototype[name] = function (...args) { drawn++; return draw.apply(this, args); };
  }
  for (let i = 0; i < 40 && before !== drawn; i++) { before = drawn; await new Promise(done => setTimeout(done, 200)); }
}'''
TEASER = {'teaser-0': 'tool-number', 'teaser-1': None, 'teaser-2': None, 'teaser-3': 'text-cta'}
# Every canvas that is hidden for the photograph with what stands in for it: size and mean colour of the copy.
COPIES = '''() => [...document.querySelectorAll('canvas')].filter(c => c.style.display === 'none').map(c => {
  const copy = c.nextElementSibling, pen = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d');
  pen.drawImage(copy, 0, 0, 1, 1);
  return {name: c.className, visible: copy.matches('canvas') && copy.offsetWidth > 0, ink: [...pen.getImageData(0, 0, 1, 1).data]};
})'''


# Holds a real flight at its start, that of the number board or with FLIGHT.replace the one of the key. hold_(ms, side) shows one of its two snapshots alone on black.
FLIGHT = '''addEventListener('pagereveal', e => {
  const root = document.documentElement, sheet = new CSSStyleSheet(), only = (...names) => names.map(n => `::view-transition-${n}{opacity:0!important}`).join('');
  e.viewTransition?.ready.then(async () => {
    await null; await null; // the page sets its own movement up right after this callback, that of the key as soon as the page has been read
    if (!globalThis.KeyTrip && parseFloat(getComputedStyle(root, '::view-transition-group(wisper-cap)').width)) await new Promise(done => document.addEventListener('keytrip', done, {once: true}));
    const running = () => document.getAnimations().filter(a => a.effect.pseudoElement?.startsWith('::view-transition')), all = running(), board = all.filter(a => a.effect.pseudoElement.endsWith('(kiste-tool)'));
    all.forEach(a => { a.pause(); a.play = () => {}; }); // the page lets go of them as soon as it draws quickly
    window.flight_ = {sides: ['old', 'new'].filter(side => board.some(a => a.effect.pseudoElement === `::view-transition-${side}(kiste-tool)`)), foreign: all.filter(a => a instanceof CSSAnimation && /\\((kiste-tool|teaser-.)\\)$/.test(a.effect.pseudoElement)).map(a => a.animationName), icon: document.querySelector('[data-transition-target=kiste]')?.style.viewTransitionName ?? null, ready: document.querySelector('.kiste-play')?.hasAttribute('data-ready')};
    window.hold_ = async (time, side) => {
      all.forEach(a => { a.currentTime = time; });
      sheet.replaceSync('::view-transition{background:#000}' + only('group(*)', `${side === 'old' ? 'new' : 'old'}(kiste-tool)`) + `::view-transition-group(kiste-tool),::view-transition-${side}(kiste-tool){opacity:1!important}`);
      document.adoptedStyleSheets = [sheet];
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return getComputedStyle(root, `::view-transition-${side}(kiste-tool)`).transform;
    };
    window.land_ = () => { document.adoptedStyleSheets = []; new Set([...all, ...running()]).forEach(a => a.finish()); };
    window.frame_ = async last => {
      const next = requestAnimationFrame;
      if (last) window.requestAnimationFrame = () => 0; // the scenes stop, or falling dice would tell this picture and the next one apart
      for (let i = 0; i < 4; i++) { // threads that dissolve join later, and the shade below the header's words arrives with them
        [...running(), ...document.getAnimations().filter(a => a.effect.target?.matches?.('.nav-shell'))].forEach(a => { a.pause(); a.currentTime = last ? a.effect.getComputedTiming().endTime : 0; });
        await new Promise(done => next(done));
      }
    };
  }, () => {});
});'''
# How much of the bright tiles in the two upper rows of the photographed and the painted board lies on top of each other,
# 1 is all of it. In the lower row the 8 is on its way in the tray.
OVERLAP = '''async sources => {
  let wide;
  const [a, b] = await Promise.all(sources.map(async src => {
    const i = Object.assign(new Image(), {src: 'data:image/png;base64,' + src}); await i.decode(); wide = i.width;
    const pen = Object.assign(document.createElement('canvas'), {width: i.width, height: i.height}).getContext('2d'); pen.drawImage(i, 0, 0);
    return pen.getImageData(0, 0, i.width, i.height).data.filter((_, k) => k % 4 === 1).map(green => green > 120);
  }));
  // Only where the second one has its board. Its nearest row is left out: there the photograph shows the sides of the tiles.
  const first = b.indexOf(1), end = first + (b.lastIndexOf(1) - first) * .58, columns = Array.from({length: wide}, (_, x) => { for (let k = x; k < b.length; k += wide) if (b[k]) return true; });
  let both = 0, any = 0; for (let k = first - first % wide; k < end; k++) if (columns[k % wide]) { both += a[k] & b[k]; any += a[k] | b[k]; }
  return {share: both / any, any};
}'''


# In how many fields of 20 by 20 pixels two pictures of a window differ clearly. Of the header only the empty middle counts, its lettering is exchanged at once.
APART = '''async sources => {
  const [a, b] = await Promise.all(sources.map(async src => {
    const i = Object.assign(new Image(), {src: 'data:image/png;base64,' + src}); await i.decode();
    const pen = Object.assign(document.createElement('canvas'), {width: i.width, height: i.height}).getContext('2d'); pen.drawImage(i, 0, 0); return pen.getImageData(0, 0, i.width, i.height);
  }));
  const wide = Math.floor(a.width / 20), sums = new Float64Array(wide * Math.floor(a.height / 20) * 3);
  for (let y = 0; y < a.height; y++) for (let x = 0; x < wide * 20; x++) if (y >= 80 || x >= 440 && x < 920) for (let i = 0; i < 3; i++) sums[(Math.floor(y / 20) * wide + Math.floor(x / 20)) * 3 + i] += a.data[(y * a.width + x) * 4 + i] - b.data[(y * a.width + x) * 4 + i];
  let fields = 0; for (let i = 0; i < sums.length; i += 3) fields += Math.max(...sums.subarray(i, i + 3).map(Math.abs)) > 40 * 400; return fields;
}'''
# How light a picture is: tells which of two lacks something
LIGHT = '''async src => { const i = Object.assign(new Image(), {src: 'data:image/png;base64,' + src}); await i.decode();
  const pen = Object.assign(document.createElement('canvas'), {width: i.width, height: i.height}).getContext('2d'); pen.drawImage(i, 0, 0);
  const data = pen.getImageData(0, 0, i.width, i.height).data; let sum = 0; for (let k = 0; k < data.length; k++) if (k % 4 < 3) sum += data[k]; return Math.round(sum / data.length * 40) / 30; }'''
CLOTH = "getComputedStyle(document.querySelector('.app-teaser .sound-silk'), '::before').backgroundImage"


def seams(browser, errors):
    """The first frame of a transition is the page that is left, the last one the page that is reached. What lies elsewhere or behind something shows as a jump."""
    lab, pages = browser.new_page(), {}
    todo = {'wisperpfister/': '.app-teaser', 'spielchischte/': '.app-slab', 'sechserrechner/': '.hero-actions a'}  # the start scene needs longest to come to rest

    def shot(page):
        return page.screenshot(animations='allow')

    def apart(*pictures):
        return lab.evaluate(APART, [base64.b64encode(picture).decode() for picture in pictures])

    def at_rest(page):
        pictures = [shot(page)]
        for _ in range(20):
            page.wait_for_timeout(250)
            pictures.append(shot(page))
            if len(pictures) > 3 and not apart(pictures[-1], pictures[-4]):  # silk settles too slowly for two neighbours to show it
                break
        return pictures[-1]

    def held(page, *moments):
        """Frames of the running transition: False is its first one, True its last one."""
        pictures = []
        if until(page, 'window.flight_'):
            for last in moments:
                page.wait_for_timeout((3200 if page.evaluate('!!globalThis.KeyTrip') else 600) if last else 0)  # the key lands with a wave in its threads
                if last:
                    until(page, STILL)  # the dice of the tray are in the air on arrival
                page.evaluate('last => frame_(last)', last)
                pictures.append(shot(page))
            page.evaluate('land_()')
            until(page, "document.documentElement.classList.contains('vt-arrived')")
        return pictures

    for address in todo:
        pages[address] = browser.new_page(locale='de-CH', viewport={'width': 1280, 'height': 800})
        pages[address].set_default_timeout(8000 * PATIENCE)
        pages[address].on('pageerror', lambda e: errors.append(str(e)))
        pages[address].add_init_script(FLIGHT)
    for attempt in range(3):  # without a graphics card Chromium sometimes draws nothing during a whole transition
        pairs = {}  # of pictures that should be the same
        for address in todo:
            pages[address].goto(base + ('?gl=alps' if address == 'sechserrechner/' else ''))  # the live landscape reaches behind the header
        lab.wait_for_timeout(700)
        for address, link in todo.items():
            if address != 'sechserrechner/':
                pages[address].locator(link).evaluate(BRING)
        lab.wait_for_timeout(1500)
        for address, link in todo.items():
            page = pages[address]
            if address == 'wisperpfister/' and until(page, f"{CLOTH}.includes('url')"):  # a busy machine shows the photograph of the cloth late
                page.evaluate(f"() => {{ const print = new Image(); print.src = {CLOTH}.match(/url\\(\"(.+?)\"/)[1]; return print.decode(); }}")
                page.wait_for_timeout(300)
            pairs[address] = [at_rest(page)]
            page.locator(link).first.evaluate('e => e.click()')
            page.wait_for_url(base + address, wait_until='commit')
            pairs[address] += held(page, False)
        lab.wait_for_timeout(1200)
        for address in todo:
            page = pages[address]
            pairs[address].append(at_rest(page))
            page.go_back(wait_until='commit')
            pairs[address] += [*held(page, False, True), shot(page)]
        for address, pictures in pairs.items():
            if min(map(len, pictures)) < 30000 and attempt < 2:
                continue
            del todo[address]
            if not check(len(pictures) == 6, f'{address}: no transition'):
                continue
            for i, what in enumerate((f'first frame on the way to {address} differs from the home page', f'first frame on the way back from {address} differs from that page', f'last frame on the way back from {address} differs from the home page')):
                pair = pictures[2 * i:2 * i + 2]
                for picture, name in zip(pair, 'ab'):
                    (args.output / f'seam-{address.strip("/")}-{i}{name}.png').write_bytes(picture)
                fields = apart(*pair)
                check(fields < 60, f'The {what} in {fields} fields' + (f', their light: {[lab.evaluate(LIGHT, base64.b64encode(p).decode()) for p in pair]}' if fields >= 60 else ''))
    # Before the engine starts, and wherever it cannot run, the cloth is a photograph on black. Of that only the light may be seen on the way.
    page = pages['wisperpfister/']; page.goto(base + '?gl=off')
    page.locator('.app-teaser').evaluate(BRING); until(page, f"{CLOTH}.includes('url')"); page.wait_for_timeout(1500)
    before = at_rest(page)
    page.locator('.app-teaser').first.evaluate('e => e.click()'); page.wait_for_url(base + 'wisperpfister/', wait_until='commit')
    after = held(page, False)
    check(after and apart(before, after[0]) < 60, f'The photograph of the cloth keeps its ground on the way to wisperpfister/: {after and apart(before, after[0])} fields')
    for page in (lab, *pages.values()):
        page.context.close()


def slow_line(browser, errors):
    """Style sheets that arrive last and pages that arrive in two parts: neither may cost the transition or cut its picture."""
    delay = {'styles': 0, 'rest': 0}

    def answer(request):
        with urlopen(base.rstrip('/') + request.path) as source:
            body, kind = source.read(), source.headers['Content-Type']
        part = len(body)
        if '.css' in request.path:
            time.sleep(delay['styles'])
        elif 'html' in kind:
            part = (body.index(b'<main') + body.index(b'</main>')) // 2
        request.send_response(200)
        request.send_header('Content-Type', kind)
        request.send_header('Content-Length', str(len(body)))
        request.end_headers()
        request.wfile.write(body[:part])
        if part < len(body):
            time.sleep(delay['rest'])
            request.wfile.write(body[part:])
    server, line = serve(answer)
    page = browser.new_page(locale='de-CH', viewport={'width': 1280, 'height': 800})
    page.set_default_timeout(8000 * PATIENCE)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("""addEventListener('pagereveal', e => {
      window.came_ = {kept: !!e.viewTransition, whole: !!document.querySelector('.site-footer'), names: [...document.querySelectorAll('*')].map(e => getComputedStyle(e).viewTransitionName).filter(n => /-tool$/.test(n))};
    });""")

    def travel(start, there):
        page.goto(line + start)
        page.evaluate("there => [...document.links].find(a => a.pathname === there).click()", '/' + there)
        page.wait_for_url(line + there, wait_until='commit')
        return page.evaluate('window.came_') if until(page, 'window.came_') else {}

    delay.update(styles=.3)
    for start, there in (('sechserrechner/', ''), ('', 'en/'), ('en/wisperpfister/', 'en/'), ('spielchischte/', 'spielchischte/datenschutz/')):
        came = travel(start, there)
        check(came.get('kept'), f'/{start} to /{there} with late style sheets: the transition is lost')
    delay.update(styles=0, rest=.3)
    for start, there, tool in (('', 'sechserrechner/', 'grade'), ('', 'sleepcalculator/', 'sleep'), ('', 'wisperpfister/', 'wisper'), ('en/', 'en/wisperpfister/', 'wisper'), ('', 'spielchischte/', 'kiste'), ('en/', 'en/spielchischte/', 'kiste')):
        came = travel(start, there)
        # Safari and Firefox do not know the link that holds the first picture back.
        check(came.get('kept') and (came['whole'] and came['names'] == [f'{tool}-tool'] or args.browser != 'chromium'), f'/{there} in two parts is photographed too early: {came}')
    page.context.close()
    page = browser.new_page()
    delay.update(rest=3)
    page.goto(line, wait_until='commit')
    check(until(page, "performance.getEntriesByType('paint').length && document.readyState === 'loading'", 2.8), 'A first visit does not wait for the end of the page')
    page.context.close()
    server.shutdown()


# The dice of the tray have been thrown and lie still.
STILL = '(() => { const s = globalThis.Tables?.stats, t = s?.tables.kiste; return !!t && (s.state === "off" || t.acts > 0 && !t.moving); })()'
CAMERA = '''new Promise(done => { const end = performance.now() + 20000; let at, calm = 0; (function look(time) { const now = JSON.stringify(globalThis.Tables?.stats.tables.kiste?.corners?.()); calm = now === at ? calm + 1 : 0; at = now; calm > 9 || time > end ? done(calm > 9) : requestAnimationFrame(look); })(0); })'''  # stands still, however long a frame takes


def board(browser, errors, **device):
    """Spielchischte: the number board leaves the tray of the home page, becomes the one on its own page and returns."""
    phone = 'has_touch' in device
    page = browser.new_page(locale='de-CH', **device)
    page.set_default_timeout(8000 * PATIENCE)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(FLIGHT)
    page.goto(base)
    mark, slab = page.locator('[data-table] [data-transition-card=kiste]'), page.locator('.app-slab')
    if not mark.count():
        page.context.close()
        return
    slab.evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})")
    until(page, STILL)
    # The camera of the tray follows the thumb or the pointer: the board is no longer where it lies at rest.
    if phone:
        slab.evaluate("e => scrollBy({top: e.getBoundingClientRect().top - 540, behavior: 'instant'})")
    else:
        slab.locator('.app-art').hover(position={'x': 600, 'y': 180})
    page.wait_for_timeout(1200)
    until(page, '!globalThis.Tables?.stats.tables.kiste?.moving') # its camera swings while the dice roll
    page.evaluate(CROSS, ['pageswap', base + 'spielchischte/'])
    ink = mark.evaluate('''e => { const c = e.querySelector('canvas'); if (!c) return null; const pen = Object.assign(document.createElement('canvas'), {width: 8, height: 8}).getContext('2d'); pen.drawImage(c, 0, 0, 8, 8); const at = (x, y) => [...pen.getImageData(x, y, 1, 1).data]; return {corner: at(0, 0)[3], middle: at(3, 3)}; }''')
    check(ink and ink['corner'] < 40 and ink['middle'][3] > 200 and max(ink['middle'][:3]) > 60, f'The board is cut out of the picture of the tray: {ink}')
    page.evaluate(RETURN)
    check(not mark.locator('canvas').count() and not mark.evaluate('e => e.style.transform'), 'The cut-out is gone when the page returns')
    check(mark.evaluate("e => !e.parentElement.querySelector('canvas') || Tables.stats.tables.kiste.corners().length === 4"), 'The live tray says where its board lies')

    def travel(go, address):
        go()
        page.wait_for_url(address, wait_until='commit')
        return page.evaluate('window.flight_') if until(page, 'window.flight_') else None
    there, way = travel(lambda: slab.evaluate('e => e.click()'), base + 'spielchischte/'), {}
    for side in ('old', 'new') if there else ():
        for moment in (0, 100, 200, 680):
            way[side, moment] = page.evaluate('a => hold_(...a)', [moment, side]), page.screenshot(animations='allow')
    if there:
        pages = page.evaluate("['old', 'new'].map(kind => { const css = getComputedStyle(document.documentElement, `::view-transition-${kind}(root)`); return [css.opacity, css.clipPath.split('(')[0]]; })")
        check(pages == [['1', 'none'], ['1', 'circle']], f'Both pages stay opaque, the new one opens as a circle around the board: {pages}')
        page.evaluate('land_()')
        check(until(page, "document.documentElement.classList.contains('vt-arrived')"), 'The board has landed')
    back = travel(page.go_back, base)
    check(there == {'sides': ['old', 'new'], 'foreign': [], 'icon': 'none', 'ready': True}, f'The board flies onto its stage, alone and without falling there again: {there}')
    check(back == {'sides': ['old'], 'foreign': [], 'icon': None, 'ready': None}, f'The board flies back into the tray: {back}')
    if there and back:
        plain = page.evaluate("m => new DOMMatrix(m).toFloat64Array().every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < .001)", way['new', 680][0])
        check(plain, f'The board ends where its page paints it: {way["new", 680][0]}')
        until(page, STILL)
        # The camera swings back after the throw, on a slow machine for longer than this waits, or than the browser keeps the flight.
        rests = page.evaluate(CAMERA) and page.evaluate("document.getAnimations().some(a => a.effect.pseudoElement?.endsWith('(kiste-tool)'))")
        page.evaluate("hold_(680, 'old')")
        landed = page.screenshot(animations='allow')
        page.evaluate('land_()')
        check(until(page, "document.documentElement.classList.contains('vt-arrived') && !document.querySelector('[style*=\"kiste-tool\"], [data-transition-card=kiste] canvas')"), 'The board leaves nothing behind in the tray')
        if args.browser == 'chromium':  # a held picture of WebKit lacks the live snapshots
            pairs = {f'After {moment} ms': [way[side, moment][1] for side in ('old', 'new')] for moment in (0, 100, 200)} | ({'Back in the tray': (page.screenshot(), landed)} if rests else {})
            blank = browser.new_page()
            for when, (photo, painted) in pairs.items():
                same = blank.evaluate(OVERLAP, [base64.b64encode(p).decode() for p in (photo, painted)])
                check(same['any'] > 1000 and same['share'] > .78, f'{when} the photographed and the painted board lie apart: {same}')
                for side, picture in (('photo', photo), ('painted', painted)):
                    (args.output / f'board-{"phone" if phone else "desktop"}-{when.lower().replace(" ", "-")}-{side}.png').write_bytes(picture)
            blank.context.close()
    ticket = page.locator('.tool-card').first
    ticket.hover()
    page.mouse.down()
    page.evaluate(CROSS, ['pageswap', base + 'sechserrechner/'])
    check(ticket.evaluate("e => e.matches(':active') && getComputedStyle(e).filter") == 'none', 'A pressed ticket is photographed in its own colours')
    page.context.close()


# Size and middle of what is drawn on black, and in how many fields of 20 by 20 pixels below the header something is drawn at all.
DRAWN = '''async src => {
  const i = Object.assign(new Image(), {src: 'data:image/png;base64,' + src}); await i.decode();
  const width = innerWidth, height = Math.round(i.height * width / i.width), pen = Object.assign(document.createElement('canvas'), {width, height}).getContext('2d'); pen.drawImage(i, 0, 0, width, height);
  const {data} = pen.getImageData(0, 0, width, height), at = [0, 0, 0]; let fields = 0;
  for (let k = 0; k < data.length; k += 4) if (Math.max(data[k], data[k + 1], data[k + 2]) > 60) { at[0]++; at[1] += k / 4 % width; at[2] += Math.floor(k / 4 / width); }
  for (let y = 80; y < height - 19; y += 20) for (let x = 0; x < width - 19; x += 20) { let low = 255, high = 0; for (let v = 0; v < 20; v++) for (let u = 0; u < 20; u++) { const red = data[((y + v) * width + x + u) * 4]; low = Math.min(low, red); high = Math.max(high, red); } fields += high - low > 40; }
  return {size: at[0], x: at[1] / at[0], y: at[2] / at[0], fields};
}'''


def key(browser, errors, **device):
    """Wisperpfister: the key of the home page flies onto its own page, turns into the one there on the way, and flies back. Its threads are there all the time."""
    lab, page = browser.new_page(viewport=device['viewport']), browser.new_page(locale='de-CH', color_scheme='dark', **device)
    page.set_default_timeout(8000 * PATIENCE)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(FLIGHT.replace('kiste-tool', 'wisper-key'))
    page.goto(base)
    page.locator('.app-teaser').evaluate(BRING)
    page.wait_for_timeout(1500)
    read = lambda: lab.evaluate(DRAWN, base64.b64encode(page.screenshot(animations='allow')).decode())
    for go, address in ((lambda: page.locator('.app-teaser').evaluate('e => e.click()'), 'wisperpfister/'), (page.go_back, '')):
        way = 'there' if address else 'back'
        go()
        page.wait_for_url(base + address, wait_until='commit')
        flight = page.evaluate('window.flight_') if until(page, 'window.flight_') else {}
        check(flight.get('sides') == ['old', 'new'] and not flight['foreign'], f'The key flies {way}, by its own movement: {flight}')
        if not flight:
            continue
        for moment in (0, 200, 380, 560, 760):
            seen = page.evaluate("([time]) => ['old', 'new'].map(side => { document.getAnimations().forEach(a => { if (a.effect.pseudoElement?.includes('wisper-key')) a.currentTime = time; }); return +getComputedStyle(document.documentElement, `::view-transition-${side}(wisper-key)`).opacity; })", [moment])
            check(max(seen) > .95, f'{way}, {moment} ms: one whole key is there: {seen}')
            if args.browser != 'chromium':  # a held picture of WebKit lacks the live snapshots
                continue
            old, new = [page.evaluate('a => hold_(...a)', [moment, side]) and read() for side in ('old', 'new')]
            check(min(old['size'], new['size']) > 1000 and math.hypot(old['x'] - new['x'], old['y'] - new['y']) < .5 * min(old['size'], new['size']) ** .5, f'{way}, {moment} ms: both keys lie in one place: {old}, {new}')
            page.evaluate('document.adoptedStyleSheets = []')
            whole = read()['fields']
            check(whole > (60 if 'has_touch' in device else 200), f'{way}, {moment} ms: the threads never leave the picture: {whole} fields')
        page.evaluate('land_()')
        check(until(page, "document.documentElement.classList.contains('vt-arrived') && !document.querySelector('[style*=\"wisper-key\"], [style*=\"wisper-cap\"]')"), f'{way}: the flight leaves nothing behind')
        page.wait_for_timeout(900)
        moved = page.evaluate("new Promise(done => { let sum = 0; try { new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) sum += e.value; done(sum); }).observe({type: 'layout-shift', buffered: true}); } catch {} setTimeout(() => done(sum), 300); })")
        check(moved < .02, f'{way}: the silk comes back into its frame without moving the layout: {moved}')
        if page.locator('.sound-silk[data-silk=gl]').count():
            check(until(page, "!document.querySelector('.sound-silk canvas').style.cssText"), f'{way}: the silk hangs in its own place again')
            # A page out of the browser's cache is the same page: it follows every flight, not only the first
            again = page.evaluate("""async () => {
              const canvas = document.querySelector('.sound-silk canvas'), {spot, ...trip} = KeyTrip, wait = ms => new Promise(done => setTimeout(done, ms));
              globalThis.KeyTrip = {...trip, end: performance.now() + 300, spot: () => spot(Infinity), drawn() {}}; document.dispatchEvent(new Event('keytrip'));
              await wait(120); const away = !!canvas.style.cssText; await wait(700); return [away, canvas.style.cssText];
            }""")
            check(again == [True, ''], f'{way}: the silk follows a second flight on the same page: {again}')
    page.context.close()
    lab.context.close()


# How much the brightness varies below the header: the standard deviation, 0 to 128. A window full of one grey has almost none.
SPREAD = '''async src => {
  const i = Object.assign(new Image(), {src: 'data:image/png;base64,' + src}); await i.decode();
  const pen = Object.assign(document.createElement('canvas'), {width: 160, height: 100}).getContext('2d'), top = 64 * i.width / innerWidth; pen.drawImage(i, 0, top, i.width, i.height - top, 0, 0, 160, 100);
  const all = [...pen.getImageData(0, 0, 160, 100).data], light = Array.from({length: 16000}, (_, k) => .21 * all[4 * k] + .72 * all[4 * k + 1] + .07 * all[4 * k + 2]), mean = light.reduce((a, b) => a + b) / 16000;
  return Math.sqrt(light.reduce((sum, v) => sum + (v - mean) ** 2, 0) / 16000);
}'''


def circle(browser, errors, **device):
    """The page of Wisperpfister opens as a circle around the flying key and closes on the way back. Both pages stay opaque: at no moment is the window one dissolved grey."""
    lab, page = browser.new_page(viewport=device['viewport']), browser.new_page(locale='de-CH', **device)
    page.set_default_timeout(8000 * PATIENCE)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(FLIGHT.replace('kiste-tool', 'wisper-key'))
    name, moves = f"{device['color_scheme']}, {device['viewport']['width']} px", "document.getAnimations().filter(a => a.effect.pseudoElement?.startsWith('::view-transition'))"
    page.goto(base)
    page.locator('.app-teaser').evaluate(BRING)
    page.wait_for_timeout(1500)
    for go, address in ((lambda: page.locator('.app-teaser').evaluate('e => e.click()'), 'wisperpfister/'), (page.go_back, '')):
        way = 'there' if address else 'back'
        go()
        page.wait_for_url(base + address, wait_until='commit')
        if not until(page, 'window.flight_'):
            check(False, f'{name}, {way}: no flight')
            continue
        # Both pages are whole at every moment, and one circle divides them
        states, spread = [], []
        for moment in range(0, 721, 60):
            states.append(page.evaluate("time => { " + moves + ".forEach(a => { a.currentTime = time; }); return ['old', 'new'].map(side => { const {opacity, clipPath} = getComputedStyle(document.documentElement, `::view-transition-${side}(root)`); return [+opacity, parseFloat(clipPath.match(/^circle\\(([\\d.]+)/)?.[1] ?? -1)]; }); }", moment))
            if args.browser == 'chromium':  # a held picture of WebKit lacks the live snapshots
                spread.append(round(lab.evaluate(SPREAD, base64.b64encode(page.screenshot(animations='allow')).decode()), 1))
        sizes = [state[0 if not address else 1][1] for state in states]
        check(all(old[0] == new[0] == 1 for old, new in states), f'{name}, {way}: neither page is ever half there: {states}')
        check(sizes == sorted(sizes, reverse=not address) and min(sizes) < 1 and max(sizes) > math.hypot(*device['viewport'].values()) / 2, f'{name}, {way}: one circle {"opens" if address else "closes"}: {sizes}')
        check(device['color_scheme'] == 'dark' or not spread or min(spread) > 24, f'{name}, {way}: the window is never one flat grey: {spread}')
        page.evaluate('land_()')
        check(until(page, "document.documentElement.classList.contains('vt-arrived') && !" + moves + '.length'), f"{name}, {way}: no move outlives its flight: {page.evaluate(moves + '.length')}")
    page.context.close()
    # A flight that is broken off leaves the page as it is
    page = browser.new_page(locale='de-CH', **device)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("addEventListener('pagereveal', e => { const vt = e.viewTransition; vt?.ready.then(() => setTimeout(() => { window.broken_ = true; vt.skipTransition(); }, 60), () => {}); })")
    page.goto(base)
    page.locator('.app-teaser').evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})")
    page.wait_for_timeout(1200)
    page.locator('.app-teaser').evaluate('e => e.click()')
    page.wait_for_url(base + 'wisperpfister/')
    if until(page, 'window.broken_'):
        page.wait_for_timeout(1200)
        left = page.evaluate("[" + moves + ".filter(a => a.playState === 'running').length, document.querySelectorAll('[style*=view-transition-name], body > i').length, document.querySelector('.sound-silk canvas')?.style.cssText || '', document.documentElement.classList.contains('vt-arrived')]")
        check(left == [0, 0, '', True], f'{name}: a flight that is broken off leaves nothing behind: {left}')
    page.context.close()
    lab.context.close()


def transitions(browser):
    kiste, wisper = ('spielchischte/', 'spielchischte/datenschutz/'), ('wisperpfister/', 'wisperpfister/datenschutz/')
    kiste_en, wisper_en = ('en/spielchischte/', 'en/spielchischte/privacy/'), ('en/wisperpfister/', 'en/wisperpfister/privacy/')
    noten, schlaf = 'sechserrechner/', 'sleepcalculator/'
    ahead = [kiste, wisper, kiste_en, wisper_en, ('', noten), ('', kiste[0]), ('en/', wisper_en[0]), ('', wisper[1]), ('en/', kiste_en[1]), (noten, schlaf)]
    twins = [('', 'en/'), (kiste[0], kiste_en[0]), (wisper[0], wisper_en[0]), (kiste[1], kiste_en[1]), (wisper[1], wisper_en[1])]
    neither = [('', ''), (noten, 'nope/'), (kiste[1], wisper[1]), ('en/', 'https://example.com/')]
    wanted = {pair: 'forward' for pair in ahead} | {pair[::-1]: 'back' for pair in ahead}
    wanted |= {way: 'twin' for pair in twins for way in (pair, pair[::-1])} | {pair: '' for pair in neither}
    page = browser.new_page(locale='de-CH', viewport={'width': 1280, 'height': 800})
    page.set_default_timeout(8000 * PATIENCE)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    opposite = {'forward': 'back', 'back': 'forward'}
    for here in sorted({pair[0] for pair in wanted}):
        page.goto(base + here, wait_until='domcontentloaded')
        for (start, there), kind in wanted.items():
            if start != here:
                continue
            url = there if '://' in there else base + there
            left = page.evaluate(CROSS, ['pageswap', url])
            check(left['types'] == kind and 'vt-out' in left['state'] and left['header'], f'Leaving /{here} for /{there} is {kind or "neutral"}: {left}')
            back = page.evaluate(CROSS, ['pagereveal', url])
            check(back['types'] == opposite.get(kind, kind) and ('vt-twin' in back['state']) == (kind == 'twin') and 'vt-out' not in back['state'] and back['header'], f'Arriving on /{here} from /{there}: {back}')
            page.evaluate("landed_(); document.documentElement.classList.remove('vt-twin')")

    # What travels: the whole start scene, the picture of a ticket, never something out of sight. Nothing stays named.
    page.goto(base)
    out = page.evaluate(CROSS, ['pageswap', base + noten])['names']
    check(out == {'grade-tool': 'hero', 'hero-copy': 'hero-copy', 'hero-ridge': 'tools-section'}, f'The start scene turns into the instrument: {out}')
    page.evaluate(RETURN)
    for tool, target, picture in (('grade', noten, 'ticket-art'), ('sleep', schlaf, 'ticket-art'), ('wisper', wisper[0], 'app-art')):
        page.locator(f'[data-transition-card={tool}]').first.evaluate(BRING)
        whole = page.evaluate(ONTO, tool)
        # The key and its silk travel on their own, words that lie on the picture leave before them. A mark says how the key lies.
        parts = {'wisper-silk': 'sound-silk', 'wisper-key': None} | (TEASER if whole else {}) if tool == 'wisper' else {}
        out = page.evaluate(CROSS, ['pageswap', base + target])['names']
        check(out == {f'{tool}-tool': whole or picture} | parts | ({'wisper-cap': None} if parts else {}), f'The picture of the {tool} card travels, together with the words that lie on it: {out}')
        back = page.evaluate(CROSS, ['pagereveal', base + target])['names']
        check(back == {f'{tool}-tool': whole or picture} | parts, f'The {tool} instrument returns into its picture: {back}')
        page.evaluate('landed_()')
    page.wait_for_function("!document.querySelector('[style*=view-transition-name]')?.style.viewTransitionName")
    words = page.locator('[data-transition-card=wisper] h3')
    words.evaluate("e => { const [p, q] = [e.closest('a').querySelector('.app-art'), e].map(x => x.getBoundingClientRect()); e.style.translate = `${p.x - q.x + 20}px ${p.y - q.y + 20}px`; }")
    out = page.evaluate(CROSS, ['pageswap', base + wisper[0]])['names']
    check(out == {'wisper-tool': 'app-teaser', 'wisper-silk': 'sound-silk', 'wisper-key': None, 'wisper-cap': None} | TEASER, f'Words on the picture would vanish without it: {out}')
    page.evaluate(RETURN)
    words.evaluate("e => { e.style.translate = ''; document.body.append(Object.assign(document.createElement('i'), {id: 'lid', style: 'position:fixed;inset:0;z-index:99'})); }")
    out = page.evaluate(CROSS, ['pageswap', base + wisper[0]])['names']
    check(out == {}, f'A picture that lies under another one stays where it is: {out}')
    page.evaluate(RETURN)
    page.evaluate("document.querySelector('#lid').remove()")
    page.wait_for_function("!document.querySelector('[style*=view-transition-name]')?.style.viewTransitionName")
    check('vt-arrived' in page.evaluate('document.documentElement.className'), 'The arrival is marked as finished')

    # Chromium photographs a WebGL canvas as a white box. A copy stands in until the page comes back, even for a scene at rest.
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    try:
        page.wait_for_selector('html.live-alps', timeout=8000)
        lively = True
    except Exception:
        lively = False
    if lively:
        page.evaluate(REST)
        page.evaluate(CROSS, ['pageswap', base + noten])
        until(page, "!!document.querySelector('canvas[style*=\"display: none\"]')", 2)
        copies = page.evaluate(COPIES)
        check('alps' in [c['name'] for c in copies] and all(c['visible'] and c['ink'][3] > 20 and min(c['ink'][:3]) < 235 for c in copies), f'Copies stand in for the live pictures: {copies}')
        page.screenshot(path=args.output / f'frozen-{args.browser}.png')
        count = page.locator('canvas').count()
        page.evaluate(RETURN)
        check(not page.evaluate(COPIES) and page.locator('canvas').count() == count - len(copies) and 'vt-out' not in page.evaluate('document.documentElement.className'), 'The live pictures come back with the page')
    page.context.close()

    # The old place is there at once. Links within the page still glide.
    page = browser.new_page(locale='de-CH', viewport={'width': 1280, 'height': 800})
    page.set_default_timeout(8000 * PATIENCE)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script('window.at_ = []; const note = () => { at_.push(Math.round(scrollY)); if (at_.length < 300) requestAnimationFrame(note); }; requestAnimationFrame(note);')
    page.goto(base)
    page.locator('.app-slab').evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})")
    page.wait_for_timeout(300)
    place = page.evaluate('Math.round(scrollY)')
    page.locator('.app-slab').evaluate('e => e.click()')
    page.wait_for_url(base + kiste[0])
    page.wait_for_load_state()
    page.go_back()
    page.wait_for_timeout(900)
    way = [y for y in page.evaluate('[...new Set(at_)]') if y > 2 and abs(y - place) > 40]
    check(page.evaluate('scrollY') > place - 40 and not way, f'Back at {place} without rolling there: {way[:6]}')
    check(page.evaluate('getComputedStyle(document.documentElement).scrollBehavior') == 'smooth', 'Links within the page glide after loading')

    slow_line(browser, errors)
    if args.browser == 'chromium':  # a held picture of WebKit lacks the live snapshots
        seams(browser, errors)
    for flight in (board, key):
        flight(browser, errors, viewport={'width': 1280, 'height': 800})
        if args.browser != 'firefox':
            flight(browser, errors, viewport={'width': 393, 'height': 852}, device_scale_factor=2, is_mobile=True, has_touch=True)
    if args.browser != 'firefox':
        for scheme, device in (('light', {'viewport': {'width': 1440, 'height': 900}}), ('dark', {'viewport': {'width': 1440, 'height': 900}}), ('light', {'viewport': {'width': 393, 'height': 852}, 'is_mobile': True, 'has_touch': True})):
            circle(browser, errors, color_scheme=scheme, **device)

    # Four links in a hurry: the browser drops transitions, and nothing of that surfaces as an error.
    def click(selector):
        try:
            page.evaluate('s => document.querySelector(s)?.click()', selector)
        except Exception:
            pass  # the page was replaced at this very moment
    for pause in (0, 40, 120):
        page.goto(base)
        for selector in ('[data-next-view]', '.lang-link', '.hero-actions .primary', '.brand', '.lang-link'):
            click(selector)
            page.wait_for_timeout(pause)
        page.wait_for_timeout(500)
    check(not errors, f'No uncaught errors while changing pages: {errors[:3]}')
    page.context.close()

    page = browser.new_page(reduced_motion='reduce')
    page.goto(base)
    out = page.evaluate(CROSS, ['pageswap', base + noten])
    check(out['skipped'] and not out['types'] and not out['names'] and 'vt-out' not in out['state'], f'Reduced motion changes pages without a transition: {out}')
    page.context.close()


SITE = 'https://misterpfister.net/'
# Page: its picture, and the same page in the other language. A calculator has no English page.
PAGES = {
    '': ('startseite', 'en/'), 'en/': ('startseite-en', ''), 'sechserrechner/': ('notenrechner', None), 'sleepcalculator/': ('schlafrechner', None),
    'wisperpfister/': ('wisperpfister', 'en/wisperpfister/'), 'en/wisperpfister/': ('wisperpfister-en', 'wisperpfister/'),
    'wisperpfister/datenschutz/': ('wisperpfister', 'en/wisperpfister/privacy/'), 'en/wisperpfister/privacy/': ('wisperpfister-en', 'wisperpfister/datenschutz/'),
    'spielchischte/': ('spielchischte', 'en/spielchischte/'), 'en/spielchischte/': ('spielchischte-en', 'spielchischte/'),
    'spielchischte/datenschutz/': ('spielchischte', 'en/spielchischte/privacy/'), 'en/spielchischte/privacy/': ('spielchischte-en', 'spielchischte/datenschutz/'),
}
# What a search engine and a chat app read from the page, parsed without running it.
HEAD = '''source => {
  const doc = new DOMParser().parseFromString(source, 'text/html'), all = q => [...doc.head.querySelectorAll(q)], of = (q, a = 'content') => all(q).map(e => e.getAttribute(a));
  const pen = document.createElement('canvas').getContext('2d'), px = (text, size) => { pen.font = size + 'px Arial'; return pen.measureText(text).width; };
  const title = doc.title, text = of('meta[name=description]')[0] ?? '';
  return {lang: doc.documentElement.lang, title, text, width: px(title, 20), length: text.length, og: Object.fromEntries(all('meta[property]').map(e => [e.getAttribute('property'), e.content])),
    twice: all('meta[property]').map(e => e.getAttribute('property')).filter((name, i, list) => list.indexOf(name) !== i), robots: of('meta[name=robots]'), canonical: of('link[rel=canonical]', 'href'),
    alternates: Object.fromEntries(all('link[hreflang]').map(e => [e.hreflang, e.getAttribute('href')])), icons: all('link[rel=icon], link[rel=apple-touch-icon]').map(e => [e.getAttribute('href'), e.getAttribute('sizes')]),
    manifest: of('link[rel=manifest]', 'href'), data: all('script[type="application/ld+json"]').map(e => { try { return JSON.parse(e.text); } catch { return null; } }), body: doc.body.textContent};
}'''


def metadata(browser):
    """Titles, descriptions, previews, structured data, icons and manifests as others fetch them."""
    context = browser.new_context()
    page = context.new_page()
    get = lambda path: context.request.get(base + path, max_redirects=0)
    page.goto(base + 'robots.txt')
    # Size of a picture as a browser decodes it: [0, 0] when it cannot.
    size = lambda path: page.evaluate("async src => { const i = new Image(); i.src = src; await i.decode().catch(() => {}); return [i.naturalWidth, i.naturalHeight]; }", base + path)
    pictures, seen, facts = {}, {}, {}
    for path, (picture, twin) in PAGES.items():
        head, name, en = page.evaluate(HEAD, get(path).text()), path or 'home', path.startswith('en/')
        og, facts[path] = head['og'], head
        check(head['og'].get('og:title') == head['title'] and og.get('og:description') == head['text'], f'{name}: preview and search result say something else')
        check(head['width'] <= 600, f'{name}: title is cut, {head["width"]:.0f} px')
        if 'datenschutz' not in path and 'privacy' not in path:
            check(110 <= head['length'] <= 166, f'{name}: description has {head["length"]} characters')
        check(head['canonical'] == [SITE + path] and og.get('og:url') == SITE + path, f'{name}: canonical {head["canonical"]}, og:url {og.get("og:url")}')
        german, english = (twin, path) if en else (path, twin)
        check(head['alternates'] == ({'de': SITE + german, 'en': SITE + english, 'x-default': SITE + german} if twin is not None else {}), f'{name}: hreflang {head["alternates"]}')
        check(og.get('og:locale') == ('en_GB' if en else 'de_CH') and og.get('og:locale:alternate') == (None if twin is None else 'de_CH' if en else 'en_GB'), f'{name}: og:locale {og.get("og:locale")}, other {og.get("og:locale:alternate")}')
        check(not head['twice'] and og.get('og:type') == 'website' and og.get('og:site_name') == 'misterpfister.net', f'{name}: og tags twice {head["twice"]} or without site name')
        check(og.get('og:image') == f'{SITE}assets/og-{picture}.jpg', f'{name}: preview {og.get("og:image")}')
        pictures[og.get('og:image')] = og.get('og:image:width'), og.get('og:image:height')
        alt = og.get('og:image:alt', '')
        check(len(alt) > 40 and seen.setdefault(alt, picture) == picture, f'{name}: og:image:alt «{alt}»')
        check(head['icons'] == [['/favicon.ico', '32x32'], ['../' * path.count('/') + 'assets/favicon.svg' if path else './assets/favicon.svg', None], [head['icons'][-1][0], None]], f'{name}: icons {head["icons"]}')
        check(not any('Elf Spiele' in part or 'ß' in part for part in (*og.values(), head['text'], head['title'])), f'{name}: outdated or foreign spelling')
        numbers = {part for part in head['text'].split() if part.isdigit()}
        check(all(number in head['body'] for number in numbers), f'{name}: numbers {numbers} do not stand on the page')
    for address, claimed in pictures.items():
        path = (address or '').removeprefix(SITE)
        answer = get(path)
        check(answer.ok and size(path) == [1200, 630] and claimed == ('1200', '630'), f'Preview {path}: {answer.status}, {size(path)}')
        check(answer.body()[:3] == b'\xff\xd8\xff' and 40_000 < len(answer.body()) <= 122_880, f'Preview {path}: {len(answer.body()) / 1024:.0f} kB')
    # The two pictures of one page differ, so nobody gets German words on an English page.
    check(len({get((a or '').removeprefix(SITE)).body() for a in pictures}) == 8, 'Eight different previews')
    for old in ('home', 'home-en', 'noten', 'schlaf', 'wisper', 'kiste'):
        check(get(f'assets/og-{old}.jpg').status == 404, f'og-{old}.jpg is still there')

    data = {path: facts[path]['data'] for path in facts}
    site, person = ((data[''][0] or {}).get('@graph') if data[''] else None) or [{}, {}]
    check((site.get('@type'), site.get('name'), site.get('url'), site.get('publisher')) == ('WebSite', 'misterpfister.net', SITE, {'@id': SITE + '#kilian'}), f'WebSite {site}')
    check((person.get('@type'), person.get('@id'), person.get('name'), person.get('sameAs')) == ('Person', SITE + '#kilian', 'Kilian Pfister', ['https://github.com/misterpfister8']), f'Person {person}')
    check([{k: v for k, v in (d or {}).items() if k != '@context'} for d in data['en/']] == [person], f'Person in English {data["en/"]}')
    for path, name, category in (('sechserrechner/', 'Notenrechner', 'EducationalApplication'), ('sleepcalculator/', 'Schlafrechner', 'UtilitiesApplication')):
        app = data[path][0] if data[path] and data[path][0] else {}
        check((app.get('@context'), app.get('@type'), app.get('name'), app.get('url'), app.get('applicationCategory'), app.get('author')) == ('https://schema.org', 'WebApplication', name, SITE + path, category, {'@id': SITE + '#kilian'}), f'{path}: {app}')
        # Nothing the page does not say: no price, no rating.
        check(app and not {'offers', 'aggregateRating', 'review'} & set(app), f'{path}: claims {sorted(app)}')
    check(not any(data[path] for path in data if path not in ('', 'en/', 'sechserrechner/', 'sleepcalculator/')), 'Data for apps that are not published')

    for path, name, short in (('sechserrechner/', 'Notenrechner', 'Noten'), ('sleepcalculator/', 'Schlafrechner', 'Schlaf')):
        check(facts[path]['manifest'] == ['./app.webmanifest'], f'{path}: manifest link {facts[path]["manifest"]}')
        answer = get(path + 'app.webmanifest')
        app = answer.json() if answer.ok else {}
        check((app.get('name'), app.get('short_name'), app.get('start_url'), app.get('scope'), app.get('display'), app.get('lang')) == (name, short, './', '/', 'minimal-ui', 'de-CH'), f'{path}: manifest {app}')
        check(app.get('background_color') == app.get('theme_color') == '#FAF6EB', f'{path}: manifest colours')
        icons = app.get('icons', [])
        check([(i['sizes'], i.get('purpose')) for i in icons] == [('192x192', None), ('512x512', None), ('512x512', 'maskable')] and all(size(i['src'][1:]) == [int(v) for v in i['sizes'].split('x')] for i in icons), f'{path}: manifest icons {icons}')
    check(not any(facts[path]['manifest'] for path in facts if path not in ('sechserrechner/', 'sleepcalculator/')), 'Manifest on another page')
    # Android cuts a circle of 80 % out of this one: red up to the edge, the mark inside.
    mark = page.evaluate("""async src => { const i = new Image(); i.src = src; try { await i.decode(); } catch { return null; }
      const c = Object.assign(document.createElement('canvas'), {width: 512, height: 512}).getContext('2d'); c.drawImage(i, 0, 0); const d = c.getImageData(0, 0, 512, 512).data; let far = 0, red = true;
      for (let k = 0; k < d.length; k += 4) { const x = k / 4 % 512, y = k / 2048 | 0; if (d[k + 1] > 150) far = Math.max(far, Math.hypot(x - 255.5, y - 255.5)); if (d[k + 3] < 255) red = false; } return [far, red]; }""", base + 'assets/icon-maskable-512.png')
    check(mark and 150 < mark[0] <= 204 and mark[1], f'Maskable icon {mark}')
    icon = get('favicon.ico')
    check(icon.ok and icon.body()[:4] == b'\0\0\1\0' and len(icon.body()) < 5000 and size('favicon.ico') == [32, 32], f'favicon.ico {icon.status}, {size("favicon.ico")}')
    # 404.html and the old names stay out of the search results.
    lost_page = page.evaluate(HEAD, get('404.html').text())
    check(lost_page['robots'] == ['noindex'] and lost_page['icons'][0] == ['/favicon.ico', '32x32'] and not lost_page['canonical'], f'404 head {lost_page["robots"]}, {lost_page["icons"]}')
    check(page.evaluate("s => [...new DOMParser().parseFromString(s, 'text/xml').querySelectorAll('loc')].map(e => e.textContent).sort()", get('sitemap.xml').text()) == sorted(SITE + path for path in PAGES), 'sitemap.xml lists other pages')
    context.close()


POLICY = ("default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
          "manifest-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'")
WATCH = "window.blocked = []; document.addEventListener('securitypolicyviolation', e => blocked.push(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`))"
# Every way a page has to reach another server, one after the other.
SEND = """async ([url, way]) => {
  const put = (tag, more) => document.body.append(Object.assign(document.createElement(tag), more));
  const ways = {
    fetch: () => fetch(url + way, {mode: 'no-cors'}), post: () => fetch(url + way, {mode: 'no-cors', method: 'POST', body: 'note'}), beacon: () => navigator.sendBeacon(url + way, 'note'),
    request: () => new Promise(done => { const x = new XMLHttpRequest(); x.open('GET', url + way); x.onloadend = done; x.send(); }),
    events: () => { new EventSource(url + way); }, socket: () => { new WebSocket(url.replace('http', 'ws') + way); },
    image: () => { new Image().src = url + way; }, background: () => { document.body.style.backgroundImage = `url("${url + way}")`; }, script: () => put('script', {src: url + way}),
    sheet: () => put('link', {rel: 'stylesheet', href: url + way}), prefetch: () => put('link', {rel: 'prefetch', href: url + way}), frame: () => put('iframe', {src: url + way}),
    video: () => put('video', {src: url + way}), object: () => put('object', {data: url + way}), font: () => new FontFace('x', `url("${url + way}")`).load(),
    worker: () => { new Worker(URL.createObjectURL(new Blob([`fetch('${url + way}', {mode: 'no-cors'})`]))); }, inline: () => put('script', {text: `new Image().src = '${url + way}'`}),
    handler: () => { document.body.insertAdjacentHTML('beforeend', `<img src="data:," onerror="new Image().src='${url + way}'">`); },
    form: () => { put('form', {action: url + way, method: 'post', target: 'elsewhere'}); document.forms[document.forms.length - 1].submit(); },
  };
  if (!way) return Object.keys(ways);
  try { await Promise.race([ways[way](), new Promise(done => setTimeout(done, 400))]); } catch { /* refused */ }
}"""


def policy(browser):
    """No page can send anything anywhere, and the policy blocks nothing that the pages need."""
    context = browser.new_context(locale='de-CH', viewport={'width': 1280, 'height': 800}, accept_downloads=True)
    context.add_init_script(WATCH)
    page = context.new_page()
    page.set_default_timeout(6000 * PATIENCE)
    errors, blocked = [], lambda: page.evaluate('blocked')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base)
    page.evaluate("theme => localStorage.setItem('misterpfister-theme', theme)", 'light')
    for path in [*PAGES, '404.html']:
        source = page.goto(base + path + '?gl=alps').text()  # the live landscape, even without a graphics card
        check(page.evaluate("[...document.head.querySelectorAll('meta[http-equiv=\"Content-Security-Policy\" i]')].map(e => e.content)") == [POLICY], f'{path or "home"}: other policy')
        # In the markup the tag costs a round trip before the first paint, and a script in an attribute would not run.
        check(not re.search(r'http-equiv="Content-Security-Policy|<[a-z][^>]*\son[a-z]+\s*=|javascript:', source, re.I), f'{path or "home"}: policy or script in the markup')
        bottom = page.evaluate('document.documentElement.scrollHeight')
        for y in range(0, bottom, 900):
            page.mouse.wheel(0, 900)
            page.wait_for_timeout(40)
        page.keyboard.press('ControlOrMeta+k')
        page.locator('.finder[open]').wait_for()
        page.keyboard.press('Escape')
        # The landscape at the end paints in a worker and brings its canvas along when it is done.
        check(until(page, "!!document.querySelector('.terminus.live canvas')"), f'{path or "home"}: no landscape')
        check(blocked() == [], f'{path or "home"}: the policy blocks {blocked()[:3]}')
    # The saved copy leaves the page as a download, the only way out.
    page.goto(base + 'sechserrechner/')
    page.get_by_role('button', name='Beispiel laden').first.click()
    page.wait_for_timeout(600)
    with page.expect_download() as download:
        page.evaluate("document.querySelector('#exportGrades').click()")
    check('"subjects"' in Path(download.value.path()).read_text(), 'Export under the policy')
    check(blocked() == [], f'Calculator in use: the policy blocks {blocked()[:3]}')
    check(errors == [], f'Script errors {errors[:3]}')

    arrived = []

    def note(request):
        arrived.append(request.path.strip('/'))
        request.send_response(204)
        request.end_headers()
    server, foreign = serve(note)
    page.goto(base + 'sleepcalculator/')
    for way in page.evaluate(SEND, [foreign, '']):
        page.evaluate(SEND, [foreign, way])
    page.wait_for_timeout(500)
    server.shutdown()
    check(not arrived, f'These reached another server: {", ".join(dict.fromkeys(arrived))}')
    check(len(blocked()) >= 15, f'Only {len(blocked())} attempts were reported: {blocked()}')
    context.close()


SECTIONS = [search, header, lost, transitions, metadata, policy]

with sync_playwright() as pw:
    options = {'args': ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']} if args.browser == 'chromium' and sys.platform == 'darwin' else {}
    browser = getattr(pw, args.browser).launch(**options)
    for section in SECTIONS:
        if args.only not in section.__name__:
            continue
        try:
            section(browser)
        except Exception as error:
            failures.append(f'{section.__name__} stopped: {str(error).splitlines()[0]}')
    browser.close()

for failure in failures:
    print('FAIL:', failure)
if failures:
    sys.exit(1)
print(f'PASS: {checks} checks in {args.browser}: ' + ', '.join(s.__name__ for s in SECTIONS if args.only in s.__name__))
