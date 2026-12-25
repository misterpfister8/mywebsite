"""The home page below the panorama: calculator tickets, laboratory, format example, apps and the greeting."""
import argparse
import base64
import json
import math
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', choices=['chromium', 'webkit'], default='chromium')
parser.add_argument('--output', type=Path, default=Path('output/playwright/lab'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
BASE = args.base_url.rstrip('/') + '/'
passed, failures, skipped = 0, [], []

# After these the page has heard of its new size and has kept its place (transitions.js); a slow machine takes its time for that
TWO_FRAMES = '() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
FRAMES = '''(() => { const native = window.requestAnimationFrame; window.__frames = 0;
  window.requestAnimationFrame = callback => { window.__frames++; return native.call(window, callback); }; })();'''
RECT = '''selector => { const el = document.querySelector(selector); if (!el || !el.checkVisibility()) return null;
  const r = el.getBoundingClientRect(); return {left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height}; }'''
# Every word and control of the laboratory that is not free: outside the window, under the header, cut by its box or under another element.
COVERED = '''() => { const lab = document.querySelector('.lab'), header = document.querySelector('.site-header').getBoundingClientRect(), top = Math.max(0, header.bottom);
  return [...lab.querySelectorAll('.lab-copy > *, .lab-bar :is(label, output, button, input, a, i, p), .scene-note, .hero-look > summary')].filter(el => el.checkVisibility({visibilityProperty: true})).flatMap(el => {
    const words = document.createRange(); words.selectNodeContents(el);
    const r = el.matches('input') ? el.getBoundingClientRect() : words.getBoundingClientRect(), name = el.textContent.trim().slice(0, 26) || el.id;
    if (!r.width) return [];
    if (r.top < top - 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1) return [`${name} outside ${Math.round(r.left)},${Math.round(r.top)}..${Math.round(r.right)},${Math.round(r.bottom)}`];
    const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom - 2, r.top + r.height / 2));
    return hit && (el.contains(hit) || hit.contains(el)) ? [] : [`${name} under ${hit?.className || hit?.tagName}`];
  }); }'''
# The drums of the chosen number: what they show, whether one stands between two glyphs, and where they are.
FIGURE = '''() => { const lines = [...document.querySelectorAll('.lab-figure.on')], stage = document.querySelector('.glass-stage').getBoundingClientRect();
  return {text: lines.map(line => [...line.children].map(cell => cell.firstElementChild.textContent).join('')).join(' '),
    rest: lines.every(line => [...line.children].every(cell => cell.lastElementChild.textContent === '' && /^translateY\\(0(\\.0+)?%\\)$/.test(cell.firstElementChild.style.transform))),
    left: Math.min(...lines.map(line => line.getBoundingClientRect().left)) - stage.left, right: stage.right - Math.max(...lines.map(line => line.getBoundingClientRect().right)),
    size: parseFloat(getComputedStyle(lines[0]).fontSize)}; }'''
SMALLEST = '''selector => Math.min(...[...document.querySelectorAll(selector + ' *')]
  .filter(el => el.checkVisibility() && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
  .map(el => parseFloat(getComputedStyle(el).fontSize)))'''
# Pixels of scrolling over which title, text and link of a stage are all in view: clear of the header, uncovered and not dimmed
READING = '''async () => { const {style} = document.documentElement; style.scrollBehavior = 'auto';
  const parts = {'.story-stage': ['h2', 'p:not(.eyebrow)', '.button'], '.app-teaser': ['h3', 'p', '.text-cta'], '.app-slab': ['h3', 'p', '.text-cta'], '.baseline': ['h3', 'p', '.baseline-actions a']}, out = {}, step = 16;
  const words = el => { if (el.matches('a, .text-cta')) return el.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
  const top = s => document.querySelector(s).getBoundingClientRect().top + scrollY, end = top('.about-section');
  for (let y = top('.project-story') - innerHeight; y < end; y += step) { scrollTo(0, y); await new Promise(requestAnimationFrame);
    for (const [stage, all] of Object.entries(parts)) { const host = document.querySelector(stage), veil = getComputedStyle(host, '::after');
      const clear = !(veil.backgroundColor === 'rgb(4, 6, 13)' && +veil.opacity > .06) && all.every(part => { const r = words(host.querySelector(part));
        return r.top >= 100 && r.bottom <= innerHeight && [[r.left + 4, r.top + 3], [r.left + r.width / 2, r.bottom - 3]].every(point => { const hit = document.elementFromPoint(...point); return hit && host.contains(hit); }); });
      out[stage] = (out[stage] || 0) + clear * step; } }
  return out; }'''
# Contrast of the header's words with the worst pixel behind them, from a picture of the header without its words
LETTERING = '''async ([picture, inks]) => { const image = new Image(); image.src = `data:image/png;base64,${picture}`; await image.decode();
  const pen = Object.assign(document.createElement('canvas'), {width: image.naturalWidth, height: image.naturalHeight}).getContext('2d', {willReadFrequently: true}); pen.drawImage(image, 0, 0);
  const light = c => { const [r, g, b] = [...c].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  return Math.min(...inks.flatMap(({x, y, w, h, ink}) => { const px = pen.getImageData(x, y, w, h).data, own = light(ink), out = []; for (let i = 0; i < px.length; i += 4) { const l = light(px.subarray(i, i + 3)); out.push((Math.max(l, own) + .05) / (Math.min(l, own) + .05)); } return Math.min(...out); })); }'''
INKS = '''() => [...document.querySelectorAll('.brand-word, .brand-word span, .main-nav a')].filter(el => el.checkVisibility()).map(el => { const r = el.getBoundingClientRect();
  return {x: r.x, y: r.y + r.height * .2, w: r.width, h: r.height * .6, ink: getComputedStyle(el).color.match(/[\\d.]+/g).slice(0, 3).map(Number)}; })'''
LOOK = '''el => JSON.stringify([el.parentElement, el, ...el.querySelectorAll('*')].map(node => { const s = getComputedStyle(node);
  return [s.opacity, s.transform, s.translate, s.scale, s.backgroundColor, s.backgroundImage, s.color, s.boxShadow, s.filter]; }))'''


def check(condition, label):
    global passed
    if condition: passed += 1
    else: failures.append(label)


def visit(browser, path='', width=1440, height=900, touch=False, motion=False, init=None, **options):
    context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch, is_mobile=touch, locale='de-CH',
                                  color_scheme='dark', reduced_motion='no-preference' if motion else 'reduce', **options)
    page = context.new_page(); page.set_default_timeout(9000 * PATIENCE); page.set_default_navigation_timeout(30000)
    page.on('pageerror', lambda error: failures.append(f'JavaScript error on /{path}: {error}') if 'Transition was' not in str(error) else None)
    if init: page.add_init_script(init)
    page.goto(BASE + path, wait_until='load')
    return page


def lab_on_screen(page):
    """The laboratory right below the header, as the visitor sees it after scrolling there."""
    page.evaluate("() => scrollTo({top: document.querySelector('.lab').getBoundingClientRect().top + scrollY - document.querySelector('.site-header').offsetHeight, behavior: 'instant'})")
    page.wait_for_timeout(80)


def show(page, selector, offset=120):
    page.evaluate('''([selector, offset]) => scrollTo({top: document.querySelector(selector).getBoundingClientRect().top + scrollY - offset, behavior: 'instant'})''', [selector, offset])
    page.wait_for_timeout(120)


def layout(browser):
    page = visit(browser)
    page.wait_for_selector('.hero-demo:not([hidden])')
    lab, header = page.evaluate(RECT, '.lab'), page.evaluate(RECT, '.site-header')
    check(lab['height'] <= 900 - header['height'], f'The whole laboratory fits below the header at 1440x900 ({lab["height"]:.0f} px)')
    gaps = page.evaluate('''() => { const box = s => document.querySelector(s).getBoundingClientRect();
      return [box('.story-stage').top - box('.lab').bottom, box('.app-teaser').top - box('.story-form').bottom, box('.about-section .eyebrow').top - box('.baseline').bottom].map(Math.round); }''')
    check(max(gaps[:2]) <= 104 and gaps[2] <= 176, f'No dead zone between the sections: {gaps}')  # the greeting has the evening sky above it
    strip = page.evaluate("document.querySelector('.lab').getBoundingClientRect().top - document.querySelector('.tools-section').getBoundingClientRect().bottom")
    check(abs(strip) < 1, f'Tickets and laboratory lie on one ground, without a strip of the grain below it: {strip:.0f} px')
    radii = page.evaluate('''() => Object.fromEntries(['.hero-actions .button', '.story-copy .button', '.baseline-actions a', '.conversion-run', '.lab-bar', '.story-demo::before', '.story-stage', '.app-teaser', '.app-slab', '.baseline']
      .map(s => [s, getComputedStyle(document.querySelector(s.split('::')[0]), s.includes('::') ? '::before' : null).borderTopLeftRadius]))''')
    check(list(radii.values()) == ['10px'] * 4 + ['16px'] + ['6px'] + ['0px'] * 4, f'Buttons 10, instruments 16, printed matter 6 px, and stages from edge to edge have no corners: {radii}')
    page.goto(BASE + 'sechserrechner/')
    check(page.locator('.button').first.evaluate('el => getComputedStyle(el).borderTopLeftRadius') == '10px', 'The calculators use the same button corners')
    page.context.close()

    page = visit(browser, width=768, height=1024, touch=True)
    page.wait_for_selector('.hero-demo:not([hidden])')
    demo, stage, lab = (page.evaluate(RECT, s) for s in ('.hero-demo', '.hero-visual', '.lab'))
    check(stage['left'] >= demo['right'] - 1 and lab['height'] <= 640, f'Tablets see slider and object side by side ({lab["height"]:.0f} px)')
    sizes = {s: page.evaluate(RECT, s)['height'] for s in ('#demoGrade', '.hero-look > summary')}
    check(min(sizes.values()) >= 44, f'Tablet controls are at least 44 px high: {sizes}')
    page.context.close()

    # From the smallest laptop to the widest desk the whole instrument stands on one screen, every word of it free
    for path, sizes in (('', ((1101, 640), (1280, 720), (1440, 900), (1920, 1080), (2560, 1300), (3440, 1440))), ('en/', ((1101, 640), (1440, 900)))):
        page = visit(browser, path); page.wait_for_selector('.hero-demo:not([hidden])')
        for width, height in sizes:
            page.set_viewport_size({'width': width, 'height': height}); page.evaluate(TWO_FRAMES); page.wait_for_timeout(120); lab_on_screen(page)
            for name in ('grade', 'sleep', 'code'):
                page.locator(f'[data-select={name}]').click(); page.wait_for_timeout(60)
                covered, lab, figure = page.evaluate(COVERED), page.evaluate(RECT, '.lab'), page.evaluate(FIGURE)
                check(not covered and lab['bottom'] <= height + 1, f'/{path} {width}x{height}: every word of the {name} laboratory stands free: {covered} {lab["bottom"]:.0f}')
                check(figure['left'] >= 0 and figure['right'] >= 0 and figure['size'] >= (90 if name == 'code' else 130), f'/{path} {width}x{height}: the {name} result is the largest thing on the page and not cut: {figure}')
        page.context.close()

    page = visit(browser, width=734, height=340, touch=True)
    for path in ('', 'sechserrechner/'):
        page.goto(BASE + path)
        header = page.evaluate("(() => { const el = document.querySelector('.site-header'); return [el.getBoundingClientRect().height, getComputedStyle(el).position]; })()")
        check(header[0] <= 56 and header[1] == 'relative', f'A phone held sideways keeps its height for the content: /{path} {header}')
        if not path: check(page.evaluate(RECT, '.hero-actions')['bottom'] <= 340, 'A phone held sideways shows both calls to action')
    page.context.close()


def phones(browser):
    for path, width, height in (('', 320, 568), ('en/', 320, 568), ('', 360, 740), ('', 393, 852), ('en/', 393, 852), ('', 430, 932)):
        page = visit(browser, path, width, height, touch=True); page.wait_for_selector('.hero-demo:not([hidden])')
        for name in ('grade', 'sleep', 'code'):
            page.locator(f'[data-select={name}]').click(); page.wait_for_timeout(60)
            stage, bar, figure = page.evaluate(RECT, '.glass-stage'), page.evaluate(RECT, '.lab-bar'), page.evaluate(FIGURE)
            check(stage['width'] >= width - 1 and bar['top'] >= stage['bottom'] - 1 and figure['left'] >= 0 and figure['right'] >= 0, f'/{path} {width}x{height}: the {name} object has the full width, its number is not cut and the bar stands below: {figure}')
        page.locator('[data-select=grade]').click(); page.evaluate("document.querySelector('.hero-demo').scrollIntoView({block: 'end', behavior: 'instant'})"); page.wait_for_timeout(60)
        check(page.evaluate(RECT, '.glass-stage')['bottom'] > height * .3, f'/{path} {width}x{height}: the hand on the slider sees the object')
        page.context.close()
    for path, width in (('', 393), ('', 386), ('en/', 320), ('en/', 393)):
        page = visit(browser, path, width, 852, touch=True)
        link, brand, nav = (page.evaluate(RECT, s) for s in ('.main-nav .lang-link', '.brand', '.main-nav'))
        check(link and link['height'] >= 44 and nav['left'] >= brand['right'] and page.evaluate('document.documentElement.scrollWidth <= innerWidth'),
              f'The other language stays one tap away: /{path} at {width} px')
        if width == 393:
            size = page.evaluate(SMALLEST, '#format-demo')
            check(size >= 12, f'The format example is readable on a phone: /{path} smallest text {size} px')
        page.context.close()


def words(browser):
    for path, soon, note in (('', 'Demnächst', 'bei dir'), ('en/', 'Coming soon', 'stays with you')):
        page = visit(browser, path)
        labels = page.locator(':is(.app-teaser, .app-slab) .tool-number').all_inner_texts()
        check(len(labels) == 2 and all(soon.lower() in label.lower() for label in labels), f'Unreleased apps say so: {labels}')
        check(note in page.locator('.hero-note').inner_text(), f'Both languages promise that the data stays with the visitor: /{path}')
        check(page.locator('.about-section [aria-hidden=true]:not(svg)').count() == 0, f'No imitated signature under the greeting: /{path}')
        lines = page.locator('.ticket-stub').evaluate_all('els => els.map(el => el.scrollHeight <= el.clientHeight + 1 && getComputedStyle(el).whiteSpace)')
        check(len(lines) == 2 and all(lines), f'Ticket stubs hold their line: /{path} {lines}')
        page.context.close()


def tickets(browser):
    page = visit(browser)
    early = page.evaluate('''async () => {
      const cards = [...document.querySelectorAll('.tool-card')], loaded = performance.getEntriesByType('navigation')[0].loadEventStart;
      document.querySelector('.tool-grid').scrollIntoView({block: 'center', behavior: 'instant'});
      const used = () => new Set(cards.flatMap(card => [card, ...card.querySelectorAll('*')]).flatMap(el => ['', '::before', '::after']
        .flatMap(pseudo => [...getComputedStyle(el, pseudo).backgroundImage.matchAll(/url\\("?([^")]+)/g)].map(m => m[1]))).filter(url => !url.startsWith('data:')));
      for (let i = 0; i < 30 && !used().size; i++) await new Promise(resolve => setTimeout(resolve, 60));
      await new Promise(resolve => setTimeout(resolve, 200));
      const names = [...used()].map(url => url.split('/').pop().replace(/\\.\\w+(\\?.*)?$/, ''));
      const files = performance.getEntriesByType('resource').filter(e => names.some(name => e.name.includes('/' + name + '.')));
      return {names, early: files.filter(e => e.startTime < loaded).map(e => e.name.split('/').pop())}; }''')
    check(early['names'] and not early['early'], f'Ticket pictures leave the line to the landscape until the page has loaded: {early}')
    page.locator('.tool-grid').first.screenshot(path=str(args.output / 'tickets.png'))
    page.context.close()

    context = browser.new_context(java_script_enabled=False, viewport={'width': 1440, 'height': 900})
    page = context.new_page(); page.goto(BASE); page.locator('.tool-grid').first.scroll_into_view_if_needed(); page.wait_for_timeout(300)
    page.locator('.tool-grid').first.screenshot(path=str(args.output / 'tickets-no-js.png'))
    check(page.locator('.ticket-stub').count() == 2 and page.locator('.ticket-stub').first.is_visible(), 'Tickets are complete without JavaScript')
    context.close()

    # The tear: the site's own listeners run first, then the navigation is held back.
    torn = '''([meta, x]) => { const card = document.querySelector('.card-sleep'), r = card.getBoundingClientRect(), stub = card.querySelector('.ticket-stub');
      card.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, detail: 1, metaKey: meta, clientX: r.left + r.width * x, clientY: r.top + 40}));
      return !!stub && stub.getAnimations().some(a => a.animationName && a.playState === 'running') && getComputedStyle(card).getPropertyValue('--side').trim(); }'''
    for motion in (True, False):
        page = visit(browser, motion=motion)
        page.evaluate("addEventListener('click', event => event.preventDefault())")
        show(page, '.tool-grid'); page.wait_for_timeout(500)
        if motion:
            check(page.evaluate(torn, [True, .8]) is False, 'A ticket opened in a new tab stays whole')
            left = page.evaluate(torn, [False, .1]); page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide'))")
            whole = page.evaluate("document.querySelector('.card-sleep .ticket-stub')?.getAnimations().length === 0")
            right = page.evaluate(torn, [False, .9])
            check((left, whole, right) == ('-1', True, '1'), f'The stub tears on the side of the finger and is whole again on return: {left}, {whole}, {right}')
        else: check(not page.evaluate(torn, [False, .9]), 'Reduced motion opens the calculator without tearing the ticket')
        page.context.close()


def touch(browser):
    page = visit(browser, width=393, height=852, touch=True)
    # A link dragged off by the mouse would swallow the release and keep the next control pressed.
    page.evaluate("for (const type of ['click', 'dragstart']) addEventListener(type, event => event.preventDefault(), true)")
    dead = []
    # A finger is a touch pointer and :active. Tickets listen for the pointer, because Safari keeps :active while a finger scrolls.
    finger = lambda control, kind: control.evaluate("(el, kind) => el.dispatchEvent(new PointerEvent(kind, {bubbles: true, pointerType: 'touch', isPrimary: true}))", kind)
    for selector in ('.main-nav a', '.find-trigger', '.section-heading .text-cta', '.tool-card', '.scene-switches button:nth-child(2)', '.lab-bar [data-scene-link]', '.hero-look > summary', '.demo-tabs button',
                     '.conversion-run', '.app-teaser', '.app-slab', '.baseline-actions a', '.site-footer a'):
        control = page.locator(selector).first
        control.evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})"); page.wait_for_timeout(140)
        before, box = control.evaluate(LOOK), control.bounding_box()
        page.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); page.mouse.down(); finger(control, 'pointerdown'); page.wait_for_timeout(130)
        if control.evaluate(LOOK) == before: dead.append(selector)
        page.mouse.move(2, 400); page.mouse.up(); finger(control, 'pointercancel'); page.wait_for_timeout(40)
    check(not dead, f'Every control answers the finger before the next page does: {dead}')
    page.context.close()


def objects(browser):
    page = visit(browser, motion=True, init=FRAMES)
    page.evaluate("document.querySelector('#apps').scrollIntoView({behavior: 'instant'})"); page.wait_for_timeout(1500)
    page.evaluate("addEventListener('click', event => event.preventDefault())")
    top = "document.querySelector('.app-teaser kbd i:last-child').getBoundingClientRect().top"  # the face of the cap: seen from the front, the socket reaches higher
    box = page.evaluate(RECT, '.app-teaser .app-art')
    page.mouse.move(box['left'] + box['width'] * .5, box['top'] + box['height'] * .5); page.wait_for_timeout(900)
    up = page.evaluate(top); page.mouse.down(); page.wait_for_timeout(260); down = page.evaluate(top)
    page.locator('.app-teaser .app-art').screenshot(path=str(args.output / 'key-down.png'))
    page.mouse.up(); page.wait_for_timeout(1100); back = page.evaluate(top)
    check(down - up >= 6 and abs(back - up) < 1.5, f'The key travels under the finger and springs back: {up:.1f}, {down:.1f}, {back:.1f}')
    quick = page.evaluate('''async () => { const link = document.querySelector('.app-teaser'), top = () => ''' + top + ''', up = top();
      const fire = type => link.dispatchEvent(new PointerEvent(type, {bubbles: true, button: 0, pointerType: 'touch', isPrimary: true}));
      fire('pointerdown'); await new Promise(resolve => setTimeout(resolve, 20)); fire('pointerup'); await new Promise(resolve => setTimeout(resolve, 90)); return top() - up; }''')
    check(quick >= 4, f'A quick tap still presses the key: {quick:.1f} px')
    page.context.close()

    ball = "[...document.querySelectorAll('.baseline-art > *')].map(el => getComputedStyle(el).transform + getComputedStyle(el).translate + (el.getAttribute('style') || '')).join('|')"
    for motion in (True, False):
        page = visit(browser, width=393, height=852, touch=True, motion=motion, init=FRAMES)
        show(page, '.baseline', 90)
        for _ in range(24):
            count = page.evaluate('__frames'); page.wait_for_timeout(300)
            if page.evaluate('__frames') == count: break
        art, before = page.evaluate(RECT, '.baseline-art'), page.evaluate(ball)
        frames = page.evaluate('__frames'); page.touchscreen.tap(art['left'] + art['width'] * .3, art['top'] + art['height'] * .4); page.wait_for_timeout(400)
        moved = page.evaluate(ball) != before
        if motion:
            check(moved and page.evaluate('__frames') > frames, 'A tap on the court plays the ball')
            for _ in range(20):
                count = page.evaluate('__frames'); page.wait_for_timeout(300)
                if page.evaluate('__frames') == count: break
            else: check(False, 'The rally comes to rest')
        else: check(not moved and page.evaluate('__frames') == frames, 'Reduced motion leaves the ball where it is')
        page.context.close()


def example(browser):
    """The customs form: two stubs and an output on one sheet of paper that holds every line of it, in both formats and at any width."""
    parts = '''() => { const form = document.querySelector('.story-form'), box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const seen = selector => [...form.querySelectorAll(selector)].filter(el => el.checkVisibility({visibilityProperty: true}) && el.innerText?.trim());
      const paper = [['.story-demo', '::before'], ['.story-demo', '::after'], ['.conversion-progress', '::before']].map(([piece, half]) => getComputedStyle(form.querySelector(piece), half))
        .filter(s => s.content !== 'none').map(s => [parseFloat(s.width), parseFloat(s.height)]);
      const lines = [...form.querySelectorAll('.code-line')], stamp = box(form.querySelector('.demo-tag'));
      const words = lines.map(line => { const range = document.createRange(); range.selectNodeContents(line); return box(range); });
      return {stage: form.querySelector('[data-conversion-demo]').dataset.conversionStage, stubs: ['.conversion-source p', '.conversion-field'].map(s => seen(s).map(el => el.innerText.replace(/\\s+/g, ' ').trim())),
        demo: box(form.querySelector('.story-demo')), paper, out: seen('*').filter(el => { const r = el.getBoundingClientRect(), b = form.getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1; }).map(el => el.className),
        output: form.querySelector('[data-conversion-example]').textContent, broken: lines.filter(line => line.offsetHeight > 20).map(line => line.textContent),
        stamped: words.filter(w => w[2] > stamp[0] + 6 && w[3] > stamp[1] + 6 && w[1] < stamp[3] - 6).length}; }'''
    for path, name, login in (('', 'Beispiel 1', 'Anmeldung'), ('en/', 'Example 1', 'Login')):
        page = visit(browser, path)
        for width in (320, 393, 768, 901, 1024, 1249, 1250, 1440, 1920):
            page.set_viewport_size({'width': width, 'height': 900})
            for kind in ('json', 'csv'):
                page.locator(f'[data-format={kind}]').click(); form = page.evaluate(parts); where = f'/{path} at {width} px, {kind}'
                left, top, right, bottom = form['demo']; wide, high = zip(*form['paper'])
                key = 'url' if kind == 'csv' else 'uri'
                check(form['stage'] == 'output' and [line.lower() for line in form['stubs'][1]] == [f'name {name.lower()}', f'{key} example.com', 'username demo.01'] and form['stubs'][0][2].lower() == f'{login.lower()} demo.01',
                      f'Both stubs keep their three fields in view at rest: {where} {form["stubs"]}')
                # head, stubs and foot on small windows, two halves on wide ones
                sheet = len(high) == 3 and abs(sum(high) - (bottom - top)) < 3 and min(wide) > right - left - 1 if width < 901 else len(high) == 2 and abs(sum(wide) - (right - left)) < 3 and min(high) > bottom - top - 2
                check(sheet and not form['out'], f'The paper reaches below every line: {where} {form["paper"]} of {right - left:.0f} x {bottom - top:.0f}, outside {form["out"]}')
                check(not form['stamped'], f'The stamp leaves the output legible: {where}')
                if kind == 'json': check([item['login']['uris'][0]['uri'] for item in json.loads(form['output'])['items']] == ['https://example.com/1', 'https://example.com/2'] and not form['broken'], f'One property per line, none broken: {where} {form["broken"]}')
        page.set_viewport_size({'width': 1440, 'height': 900}); page.wait_for_timeout(100)
        size = page.evaluate(RECT, '.project-story')['height'] - page.evaluate(RECT, '.site-header')['height']  # the stage reaches up behind the header
        check(size <= 1160, f'Stage and form fit one and a third screens: /{path} {size:.0f} px')
        page.locator('.story-form').screenshot(path=str(args.output / f'format-example{"-en" if path else ""}.png'))
        page.context.close()

    # A phone holds the whole way at once: the button right below the steps, export and target beside each other, and from a link to the form the keys on the rail stay above it.
    parts = """() => { const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
      return {steps: box('.conversion-progress li'), run: box('.conversion-run'), source: box('.conversion-source'), fields: box('.conversion-fields'), form: box('.story-form'), header: box('.site-header')}; }"""
    for path, width, height in (('', 320, 568), ('', 393, 852), ('en/', 393, 660), ('', 430, 932), ('en/', 768, 1024), ('', 900, 1200)):
        page = visit(browser, path, width, height, touch=True, motion=True); where = f'/{path} at {width}x{height}'
        page.wait_for_selector('.hero-demo:not([hidden])'); page.evaluate("document.documentElement.style.scrollBehavior = 'auto'; location.hash = 'format-demo'"); page.wait_for_timeout(400)
        at = page.evaluate(parts); left, top, right, bottom = at['form']
        check(0 <= at['run'][1] - at['steps'][3] <= 14 and at['run'][3] - at['run'][1] >= 44, f'The button stands right below the three steps: {where} {at}')
        check(at['source'][2] <= at['fields'][0] + 1 and at['source'][1] == at['fields'][1], f'Export and target lie side by side: {where} {at}')
        check(bottom - top <= (690 if width < 360 else 620), f'The form fits one screen: {where} {bottom - top} px')
        if page.evaluate("CSS.supports('animation-timeline: view()')"):
            free = page.evaluate("y => !!document.elementFromPoint(innerWidth / 2, y)?.closest('.game-art')", (at['header'][3] + top) // 2)
            check(free and top - at['header'][3] >= .25 * height and at['fields'][3] <= max(height, 640), f'Keys, button and both stubs are in view together: {where} {at}')
        page.context.close()

    # The three values really travel: each starts on its line of the export, and the paper keeps its height while the example plays.
    for width, height in ((1440, 900), (393, 852)):
        page = visit(browser, width=width, height=height, touch=width < 901, motion=True)
        wide = page.evaluate('[innerWidth, document.documentElement.scrollWidth, document.body.scrollWidth]')
        check(max(wide) == width, f'The stamp waits larger than it lies, but never makes the page wider: {wide} at {width} px')
        show(page, '.story-form', 90); page.wait_for_timeout(300)
        film = page.evaluate('''async () => { const demo = document.querySelector('[data-conversion-demo]'), form = document.querySelector('.story-form'), heights = new Set(), starts = [];
          const middle = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
          document.querySelector('[data-conversion-run]').click();
          while (demo.dataset.conversionPlaying === 'true') { heights.add(Math.round(form.offsetHeight));
            if (demo.dataset.conversionStage === 'mapping' && !starts.length) { const values = [...form.querySelectorAll('.conversion-field-value')];
              for (const value of values) for (const a of value.getAnimations()) { a.pause(); a.currentTime = 0; }
              starts.push(...values.map((value, i) => { const [x, y] = middle(value), [a, b] = middle(form.querySelectorAll('.conversion-source b')[i]); return Math.round(Math.hypot(x - a, y - b)); }));
              for (const value of values) for (const a of value.getAnimations()) a.play(); }
            await new Promise(requestAnimationFrame); }
          heights.add(Math.round(form.offsetHeight)); return {heights: [...heights], starts}; }''')
        check(len(film['starts']) == 3 and max(film['starts']) <= 2, f'Every value leaves from its line in the export at {width} px: {film["starts"]}')
        check(len(film['heights']) == 1, f'The form keeps its height while it plays at {width} px: {film["heights"]}')
        page.context.close()


def stages(browser):
    """Wisperpfister, Spielchischte and Baseline, on wide and on upright windows: each stays until the next one has rolled over it, nothing shows between them, and what gets the focus or is the target of a link lies on top."""
    clear = '''s => { const el = document.querySelector(s), r = el.querySelector('.text-cta').getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (innerWidth > 900 || innerHeight >= innerWidth) return !!hit && el.contains(hit) && r.top >= 0 && r.bottom <= innerHeight;
      const {top, bottom} = el.getBoundingClientRect(); return Math.min(bottom, innerHeight) - Math.max(top, 0) > Math.min(innerHeight * .7, el.offsetHeight - 1); }'''
    ring = "() => { const {borderTopStyle, borderTopWidth, borderTopColor, visibility, opacity, zIndex, left, top} = getComputedStyle(document.activeElement, '::after'); return [borderTopStyle, borderTopWidth, borderTopColor, visibility, opacity, zIndex, left, top].join(' ') === 'solid 3px rgb(255, 215, 149) visible 1 2 7px 7px'; }"
    cover = '''([next, share, more]) => { document.activeElement.blur(); scrollTo({top: 0, behavior: 'instant'}); const el = document.querySelector(next), all = document.querySelector('.site-header').offsetHeight;
      scrollTo({top: el.getBoundingClientRect().top + scrollY - Math.min(innerWidth > 1100 && innerHeight > 500 ? 0 : all, innerHeight - el.offsetHeight) - (1 - share) * el.offsetHeight + more, behavior: 'instant'}); }'''
    for width, height in ((1440, 900), (1920, 1080), (1280, 640), (1101, 640), (1024, 768), (960, 540), (720, 450), (844, 390), (320, 568), (393, 660), (393, 852), (768, 1024), (900, 1200)):
        page = visit(browser, width=width, height=height, touch=width < 901, motion=True); where, upright = f'at {width}x{height}', height >= width
        rolling = page.evaluate("getComputedStyle(document.querySelector('.app-teaser')).position === 'sticky'")
        check(rolling == ((width > 900 or upright) and page.evaluate("CSS.supports('animation-timeline: view()')")), f'Stages roll over each other on wide and on upright windows only {where}')
        gaps = page.evaluate('''async () => { const section = document.querySelector('.app-teaser-section'), out = [], end = section.offsetTop + section.offsetHeight;
          for (let y = section.offsetTop - innerHeight + 40; y < end; y += 74) { scrollTo({top: y, behavior: 'instant'}); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
            const {top, bottom} = section.getBoundingClientRect(); for (let at = Math.max(0, top + 2); at < Math.min(innerHeight, bottom) - 2; at += 21) if (!document.elementFromPoint(innerWidth / 2, at)?.closest('.app-teaser, .app-slab, .baseline, .site-header, .section-heading, .project-story')) out.push([Math.round(y - section.offsetTop), Math.round(at)]); }
          return out; }''')
        check(width < 901 and not upright or not gaps, f'No gap between the stages {where}: {gaps[:4]}')
        for stage, following in (('.app-teaser', '.app-slab'), ('.app-slab', '.baseline')):
            if rolling:
                page.evaluate(cover, [following, .5, 0]); page.wait_for_timeout(120); half = page.evaluate(RECT, stage)
                page.evaluate(cover, [following, 1, 4]); page.wait_for_timeout(120); gone = page.evaluate(RECT, stage)
                due = min(0 if width > 1100 else page.evaluate("document.querySelector('.site-header').offsetHeight"), height - page.evaluate("s => document.querySelector(s).offsetHeight", stage))
                check(-.025 * height < half['top'] - due < 2 and gone['bottom'] <= 0, f'{stage} rests, sinks a little while it is covered and then lets go {where}: top {half["top"]:.0f} of {due}, bottom {gone["bottom"]:.0f}')
            for share, more in ((.5, 0), (1, 0), (1, 260)):
                page.evaluate(cover, [following, share, more]); page.wait_for_timeout(120)
                page.locator(stage).evaluate('el => el.focus({focusVisible: true})'); page.wait_for_timeout(700)
                check(page.evaluate(clear, stage), f'The focus leads to {stage} lying open {where}, {share:.0%} covered and {more} px further')
            if rolling:
                page.evaluate(cover.replace('document.activeElement.blur(); ', ''), [following, 1, 4]); page.wait_for_timeout(120)
                check(page.evaluate("([on, next]) => document.activeElement.matches(on) && !!document.elementFromPoint(innerWidth / 2, innerHeight * .6)?.closest(next)", [stage, following]), f'With the focus on it {stage} is covered by the next one like without {where}')
        page.evaluate(cover, ['.baseline', 1, 0]); page.locator('.baseline a').first.focus(); page.wait_for_timeout(500)
        for stage in ('.app-slab', '.app-teaser'):
            page.keyboard.press('Alt+Shift+Tab' if args.browser == 'webkit' else 'Shift+Tab'); page.wait_for_timeout(700)  # Safari keeps links for Option and Tab
            check(page.evaluate(f"document.activeElement.matches('{stage}')") and page.evaluate(clear, stage) and page.evaluate(ring), f'Shift and Tab lead back to {stage} in full view, its ring inside the window {where}')
        for target, stage in (('#baseline', '.baseline'), ('#apps', '.app-teaser' if rolling else '#apps')):
            page.evaluate("hash => { location.hash = ''; scrollTo({top: 0, behavior: 'instant'}); document.documentElement.style.scrollBehavior = 'auto'; location.hash = hash; }", target); page.wait_for_timeout(350)
            head, box = page.evaluate("Math.max(0, document.querySelector('.site-header').getBoundingClientRect().bottom)"), page.evaluate(RECT, stage)
            check(min(0 if width > 1100 else head, height - box['height']) - 2 <= box['top'] <= head + 30 and page.evaluate("s => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(s)", stage), f'A link to {target} shows its stage from the top {where}: {box["top"]:.0f}, header ends at {head:.0f}')
        page.context.close()


def stack(browser):
    """One stack of prints: the sheet in front lifts off a stage that already stands still in its place, and every stage holds long enough to be read."""
    for width, height in ((1280, 720), (1440, 900), (1920, 1080)):
        page = visit(browser, width=width, height=height, motion=True, init='delete window.WebGL2RenderingContext'); where = f'at {width}x{height}'
        if not page.evaluate("CSS.supports('animation-timeline: view()')"): skipped.append('stack: no scroll timelines'); page.context.close(); return
        for edge, words in (('.project-story', '.story-copy .button'), ('.app-slab', '.app-teaser .text-cta'), ('.about-section', '.about-copy .text-cta')):
            lifted = page.evaluate('''async ([edge, words]) => { const el = document.querySelector(edge), out = []; document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 0);
              const top = edge === '.app-slab' ? document.querySelector('.project-story').getBoundingClientRect().bottom + scrollY : el.getBoundingClientRect().top + scrollY;
              for (const share of [.3, .5, .7, .9]) { scrollTo(0, top - innerHeight * (1 - share)); await new Promise(done => setTimeout(done, 90)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); out.push(Math.round(document.querySelector(words).getBoundingClientRect().top)); }
              return out; }''', [edge, words])
            check(max(lifted) - min(lifted) <= 2 and 0 < lifted[0] < height, f'{words} stands still while the sheet in front lifts off {where}: {lifted}')
        read = page.evaluate(READING); page.context.close()
        check(min(read.values()) >= .55 * height and max(read.values()) <= 1.35 * min(read.values()), f'Every stage can be read over at least 0.55 windows of scrolling, all about equally long {where}: { {stage: round(px / height, 2) for stage, px in read.items()} }')

    # The Tab key never leads below a sheet: whatever has the focus is on top, from the last word before the stages to the first one after them.
    page = visit(browser, motion=True); page.locator('.story-details summary').focus(); page.wait_for_timeout(1000); hidden = []  # the way down there is long
    for _ in range(5):
        page.keyboard.press('Alt+Tab' if args.browser == 'webkit' else 'Tab'); page.wait_for_timeout(200)
        try: page.wait_for_function('''() => { const el = document.activeElement, r = (el.querySelector('.text-cta') || el).getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit && el.contains(hit); }''', timeout=4000)
        except Exception: hidden.append(page.evaluate("document.activeElement.className || document.activeElement.textContent.trim()"))
    check(not hidden and page.evaluate("document.activeElement.matches('.about-copy .text-cta')"), f'The Tab key finds every stage and the words after them uncovered: {hidden}')
    page.context.close()

    # In the hold of the first stage the scroll is the finger on the key, in both directions.
    at = '''([part]) => { const next = document.querySelector('.app-slab'), hold = parseFloat(getComputedStyle(document.querySelector('.app-teaser')).getPropertyValue('--hold')) / 100 || 0;
      document.documentElement.style.scrollBehavior = 'auto'; scrollBy(0, next.getBoundingClientRect().top - innerHeight * (1 + hold * (1 - part))); }'''
    face = "[document.querySelector('.app-teaser').classList.contains('held'), document.querySelector('.app-teaser kbd i:last-child').getBoundingClientRect().top]"
    for motion in (True, False):
        page = visit(browser, motion=motion); seen = []
        for part in (0, .5, .95, .5, 0):
            page.evaluate(at, [part]); page.wait_for_timeout(900); seen.append(page.evaluate(face))
        held, (up, down, *_) = [pressed for pressed, _ in seen], [round(y, 1) for _, y in seen]
        check(held == [False, True, False, True, False] and down - up > 4 if motion else not any(held), f'The scroll presses the key and lets it go again, without motion it never does ({motion}): {seen}')
        page.context.close()


def crown(browser):
    """From 1101 px the header has no ground of its own over the stages and over the last sky. Its words stay legible all the way down."""
    ground = "getComputedStyle(document.querySelector('.site-header')).backgroundColor"
    for theme in ('light', 'dark'):
        page = visit(browser, motion=True, init=f"localStorage.setItem('misterpfister-theme', '{theme}'); delete window.WebGL2RenderingContext")
        y, end = page.evaluate("[document.querySelector('.project-story').getBoundingClientRect().top + scrollY - 60, document.documentElement.scrollHeight - innerHeight]"); low, was, opaque = [], '', []
        while y < end + 110:
            page.evaluate("y => new Promise(done => { scrollTo({top: y, behavior: 'instant'}); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50))); })", y)  # the header hears of it a frame later
            if (now := page.evaluate('document.documentElement.className')) != was: page.wait_for_timeout(420); was = now
            if page.evaluate("document.querySelector('.project-story').getBoundingClientRect().top < 0") and page.evaluate(ground) != 'rgba(0, 0, 0, 0)': opaque.append(round(y))
            inks = page.evaluate(INKS); bare = page.add_style_tag(content='.site-header :is(a, span, svg) { color: transparent !important; transition: none !important; } .brand-mark { visibility: hidden !important; }')
            strip = base64.b64encode(page.screenshot(clip={'x': 0, 'y': 0, 'width': 1440, 'height': 76})).decode(); bare.evaluate("el => { el.textContent = '.site-header * { transition: none !important; }'; }"); page.wait_for_timeout(20); bare.evaluate('el => el.remove()')
            low.append((round(page.evaluate(LETTERING, [strip, inks]), 2), round(y))); y += 110
        check(min(low)[0] >= 4.5, f'The words of the header stay legible over stages and sky, {theme}: {sorted(low)[:4]}')
        check(not opaque, f'The header has no ground of its own from the first stage to the end of the page, {theme}: {opaque}')
        for path in ('sechserrechner/', 'wisperpfister/') if theme == 'light' else ():
            page.goto(BASE + path); page.evaluate("scrollTo({top: 1e6, behavior: 'instant'})"); page.wait_for_timeout(600)
            check(page.evaluate(ground) == 'rgba(0, 0, 0, 0)', f'The header gives up its ground at the end of /{path}: {page.evaluate(ground)}')
        page.set_viewport_size({'width': 1024, 'height': 768}); page.goto(BASE); page.evaluate("document.querySelector('#baseline').scrollIntoView({behavior: 'instant'})"); page.wait_for_timeout(600)
        check(page.evaluate(ground) != 'rgba(0, 0, 0, 0)', f'Up to 1100 px the header keeps its ground over the stages, {theme}')
        page.context.close()


def rally(browser):
    """Baseline: once most of the court is there, a ball drops in from above the window, across the edge of the stage before. One rally per visit."""
    place = '''() => { const r = document.querySelector('.baseline-ball:not(.baseline-shade)').getBoundingClientRect(), court = document.querySelector('.baseline').getBoundingClientRect(), art = document.querySelector('.baseline-art').getBoundingClientRect();
      return {bottom: Math.round(r.bottom), above: Math.round(court.top - r.top), home: Math.round(Math.hypot(r.x + r.width / 2 - art.x - art.width * .425, r.y + r.height / 2 - art.y - art.height * .36 - art.width * .125))}; }'''
    part = '''share => { const el = document.querySelector('.baseline'); document.documentElement.style.scrollBehavior = 'auto'; scrollBy(0, el.getBoundingClientRect().top - innerHeight + el.offsetHeight * share); }'''
    page = visit(browser, motion=True, init=FRAMES)
    page.evaluate(part, .4); page.wait_for_timeout(700); waiting = page.evaluate(place)
    check(waiting['bottom'] < 0, f'The racket waits for its ball while the court rolls in: {waiting}')
    page.evaluate(part, .66)
    film = page.evaluate('''async place => { const read = eval(place), start = performance.now(), out = []; let last = '';
      while (performance.now() - start < 5000) { const now = read(), key = JSON.stringify(now); if (key !== last) out.push([Math.round(performance.now() - start), now]); last = key; await new Promise(requestAnimationFrame); }
      return out; }''', place)
    crossing = [now for _, now in film if now['bottom'] > 0 and now['above'] > 0]
    check(crossing and film[-1][1]['home'] <= 2 and film[-1][0] < 4700, f'The ball flies in over the edge of the stage before and is at rest within 5 seconds: {len(crossing)} pictures above the edge, {film[-1:]}')
    page.evaluate("scrollTo(0, 0)"); page.wait_for_timeout(400); page.evaluate(part, .9); page.wait_for_timeout(900)
    for _ in range(8):  # what else has just come into view may still be drawing
        count = page.evaluate('__frames'); page.wait_for_timeout(400); drawn = page.evaluate('__frames') - count
        if drawn < 3: break
    check(page.evaluate(place)['home'] <= 2 and drawn < 3, f'The second time the ball already lies there: {page.evaluate(place)}, {drawn} frames')
    page.context.close()
    page = visit(browser); page.evaluate(part, .4); page.wait_for_timeout(300); still = page.evaluate(place)
    page.evaluate(part, .9); page.wait_for_timeout(900)
    check(still['home'] <= 2 and page.evaluate(place)['home'] <= 2, f'Reduced motion never takes the ball from the racket: {still}')
    page.context.close()


def posters(browser):
    """Upright windows up to 900 px: four posters, each one window high below the header, picture from edge to edge, title in its dark ground, words and link at its foot. Each holds long enough to be read."""
    links = {'.story-stage': '.button', '.app-teaser': '.text-cta', '.app-slab': '.text-cta', '.baseline': '.baseline-actions a'}
    look = '''links => Object.entries(links).map(([s, link]) => { const el = document.querySelector(s), box = q => { const r = (q ? el.querySelector(q) : el).getBoundingClientRect(); return {left: r.left, top: r.top, right: r.right, bottom: r.bottom}; };
      const title = el.querySelector('h2, h3'), words = document.createRange(); words.selectNodeContents(title);
      const right = title.children.length ? title.getBoundingClientRect().left + Math.max(...[...title.children].map(line => line.offsetLeft + line.offsetWidth)) - title.offsetLeft : words.getBoundingClientRect().right; // where the moving word ends up
      return {name: s, box: box(), art: box('.game-art, .app-art, .baseline-art'), label: box('.eyebrow, .tool-number'), title: {...box('h2, h3'), right, size: parseFloat(getComputedStyle(title).fontSize)}, link: box(link)}; })'''
    free = "([s, link]) => { const el = document.querySelector(s).querySelector(link), r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [Math.round(r.top), !!hit && (el.contains(hit) || hit.contains(el))]; }"
    for path, width, height in (('', 320, 568), ('en/', 393, 660), ('', 430, 932), ('', 600, 960), ('en/', 768, 1024), ('', 900, 1200)):
        page = visit(browser, path, width, height, touch=True, motion=True, init=FRAMES); where = f'/{path} at {width}x{height}'
        high = max(500, height - page.evaluate("document.querySelector('.site-header').offsetHeight"))
        for poster in page.evaluate(look, links):
            box, art, label, title, link, name = (poster[k] for k in ('box', 'art', 'label', 'title', 'link', 'name'))
            check(abs(box['left']) < 1 and abs(box['right'] - width) < 1 and abs(box['bottom'] - box['top'] - high) < 2, f'{name} is a poster of one window from edge to edge: {where} {box}, due {high}')
            drawn = name == '.baseline'  # on a court that has no edge
            check((drawn or art['left'] < 1 and art['right'] > width - 1) and art['top'] - box['top'] < (100 if drawn else 1) and art['bottom'] > label['top'] - 24 and art['bottom'] - art['top'] > .42 * high, f'{name}: the picture fills its part and reaches the words: {where} {art}, words from {label["top"]:.0f}')
            check(title['size'] >= min(48, .15 * width) and title['right'] <= width - 8, f'{name}: a title of poster size, not cut: {where} {title}')
            check(12 <= box['bottom'] - link['bottom'] <= 44, f'{name}: the link lies at the thumb: {where} {box["bottom"] - link["bottom"]:.0f} px above the foot')
        label, button = page.evaluate(RECT, '.story-copy .eyebrow'), page.evaluate(RECT, '.game-move')
        check(not button or button['bottom'] < label['top'], f'The button of the rack leaves the words alone: {where}')
        check(page.evaluate('document.documentElement.scrollWidth') <= width, f'The posters never make the page wider: {where}')
        if not page.evaluate("CSS.supports('animation-timeline: view()')"): page.context.close(); continue
        rests = page.evaluate("names => { scrollTo({top: 0, behavior: 'instant'}); const head = document.querySelector('.site-header').offsetHeight; return names.map(s => { const el = document.querySelector(s); return el.getBoundingClientRect().top + scrollY - Math.min(head, innerHeight - el.offsetHeight); }); }", list(links))
        for (name, link), rest in list(zip(links.items(), rests))[:3]:
            seen = []
            for share in (.005, .25, .5):
                page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", rest + share * height); page.wait_for_timeout(90); seen.append(page.evaluate(free, [name, link]))
            check(all(uncovered for _, uncovered in seen) and max(y for y, _ in seen) - min(y for y, _ in seen) <= 1, f'{name} holds for half a window, its link still and free: {where} {seen}')
        # The form lies over the first poster: what gets the focus there comes to the front.
        page.evaluate("() => scrollTo({top: document.querySelector('.story-form').getBoundingClientRect().top + scrollY - innerHeight * .2, behavior: 'instant'})"); page.wait_for_timeout(90)
        covered = not page.evaluate(free, ['.story-stage', '.button'])[1]
        page.locator('.story-stage .button').evaluate('el => el.focus({focusVisible: true})'); page.wait_for_timeout(500)
        check(covered and page.evaluate(free, ['.story-stage', '.button'])[1], f'The focus brings the link of the first poster out from under the form: {where}')
        page.evaluate('document.activeElement.blur()')
        # On the way through the hold the scroll presses the key of Wisperpfister and speaks into the silk. Before and after it is free.
        page.evaluate("() => { const silk = document.querySelector('.app-teaser .sound-silk').silk, say = silk.say; window.said_ = 0; silk.say = loud => { said_++; say(loud); }; }")
        held = lambda: page.evaluate("document.querySelector('.app-teaser').classList.contains('held')")
        page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", rests[1] - 30); page.wait_for_timeout(500); before = held()
        for step in range(1, 9): page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", rests[1] + step * .04 * height); page.wait_for_timeout(110)
        during, said = held(), page.evaluate('said_')
        for _ in range(24):  # a thumb that rests in the hold keeps the key down, but nothing goes on moving
            count = page.evaluate('__frames'); page.wait_for_timeout(300)
            if page.evaluate('__frames') == count: break
        else: check(False, f'The silk comes to rest while the key is held: {where}')
        during = during and held()
        page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", rests[1] + .54 * height); page.wait_for_timeout(160)
        check(not before and during and not held() and 2 <= said <= 9, f'The hold of Wisperpfister answers the scroll: {where} before {before}, during {during}, after {held()}, {said} words')
        page.context.close()
    # Asked for calm, and lying on its side, the posters simply follow each other, complete.
    for path, width, height, motion in (('', 393, 852, False), ('en/', 768, 1024, False), ('', 844, 390, True), ('en/', 667, 375, True), ('', 844, 390, False)):
        page = visit(browser, path, width, height, touch=True, motion=motion); where = f'/{path} at {width}x{height}, {"moving" if motion else "calm"}'
        found = page.evaluate(look, links); tops = [p['box']['top'] for p in found]
        check(tops == sorted(tops) and abs(found[2]['box']['top'] - found[1]['box']['bottom']) < 1 and abs(found[3]['box']['top'] - found[2]['box']['bottom']) < 1, f'One poster after the other without a gap: {where} {tops}')
        for poster in found:
            name, box, title, link = poster['name'], poster['box'], poster['title'], poster['link']
            page.evaluate("s => scrollTo({top: document.querySelector(s).getBoundingClientRect().bottom + scrollY - innerHeight, behavior: 'instant'})", name); page.wait_for_timeout(60)
            check(page.evaluate(free, [name, links[name]])[1] and title['right'] <= width - 8 and box['top'] < title['top'] and link['bottom'] <= box['bottom'], f'{name} is complete: {where} {poster}')
            if width > height: check(box['bottom'] - box['top'] <= height + 30, f'{name} fits a window lying on its side: {where} {box["bottom"] - box["top"]:.0f} px')
        check(page.evaluate("getComputedStyle(document.querySelector('.app-teaser')).position") != 'sticky' and page.evaluate('document.documentElement.scrollWidth') <= width, f'Nothing is pinned, nothing wider than the window: {where}')
        page.context.close()


def laboratory(browser):
    page = visit(browser)
    page.wait_for_selector('.hero-demo:not([hidden])'); show(page, '.hero-visual')
    live = page.locator('.hero-demo output').evaluate_all("els => els.map(el => el.getAttribute('aria-live'))")
    check(live == ['off'] * 4, f'Slider values are announced once, by the slider itself: {live}')
    slider = page.locator('#demoGrade'); page.locator('[data-select=grade]').click(); plain = slider.screenshot()
    slider.focus(); page.keyboard.press('ArrowLeft'); page.keyboard.press('ArrowRight')
    style = slider.evaluate("el => getComputedStyle(el).outlineStyle")
    check(style == 'none' and slider.screenshot() != plain, f'Keyboard focus shows on the thumb and leaves the numbers alone ({style})')
    box = page.evaluate(RECT, '.hero-visual'); x, y = box['left'] + box['width'] / 2, box['top'] + box['height'] / 2
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + 90, y - 60, steps=5); page.mouse.move(x + 190, y - 200, steps=5); page.mouse.up()
    chosen = page.evaluate('getSelection().toString()')
    check(not chosen.strip(), f'Turning the object selects no text: {chosen[:60]!r}')
    page.context.close()

    page = visit(browser, width=393, height=852, touch=True, motion=True, **{'device_scale_factor': 2})
    page.goto(BASE + '?gl=force')
    state = "[document.querySelector('[data-workbench]').dataset.selection, document.querySelector('.hero-visual').dataset.glassForm]"
    show(page, '.hero-visual', 700)
    try: page.wait_for_function("['idle', 'live'].includes(HeroGL.state)", timeout=20000, polling=100)
    except Exception: skipped.append(f'lost context: no live glass ({page.evaluate("HeroGL.state")})')
    else:
        page.locator('[data-select=sleep]').tap(); page.wait_for_timeout(700); before = page.evaluate(state)
        page.evaluate("(() => { const canvas = document.querySelector('.glass-canvas'); (canvas.getContext('webgl2') || canvas.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext(); })()")
        page.wait_for_function("HeroGL.state === 'fallback'"); after = page.evaluate(state)
        check(before[0] != 'grade' and after == before, f'Without WebGL the drawn object is still the chosen one: {before} -> {after}')
    page.context.close()

    page = visit(browser, motion=True, **{'device_scale_factor': 2}); show(page, '.hero-visual')
    page.wait_for_function("['idle', 'still', 'fallback'].includes(HeroGL.state)", timeout=20000, polling=100); page.wait_for_timeout(400)
    size = page.evaluate("[HeroGL.stats.renderer, HeroGL.stats.backing?.[0] / document.querySelector('.glass-canvas').getBoundingClientRect().width]")
    if not size[0] or any(name in size[0] for name in ('SwiftShader', 'llvmpipe', 'Software')): skipped.append(f'resting resolution: software renderer {size}')
    else: check(size[1] >= 1.9, f'The resting object is as sharp as a Retina screen: {size}')
    page.context.close()


def result(browser):
    """The large number is the real result, turns like a counter and has one bar that sets it."""
    page = visit(browser); page.wait_for_selector('.hero-demo:not([hidden])')
    slider, wrong = page.locator('#demoGrade'), []
    for step in range(21):
        value = 1 + step * .25; slider.evaluate("(el, value) => { el.value = value; el.dispatchEvent(new Event('input', {bubbles: true})); }", value)
        mean, shown = int((21 + value) / 5 * 100 + .5) / 100, page.evaluate(FIGURE)
        said = page.locator('output[data-demo-average]').inner_text()
        if (shown['text'], said, shown['rest']) != (f'{mean:.2f}', f'{mean:.2f}', True): wrong.append((value, mean, shown['text'], said, shown['rest']))
    check(not wrong, f'Number and caption show the mean of the five grades at every step of the slider: {wrong}')
    # What the eye reads from top to bottom is what the Tab key and a screen reader meet in the same order
    for width in (393, 1440):
        page.set_viewport_size({'width': width, 'height': 900}); page.wait_for_timeout(120)
        order = page.evaluate('''() => [...document.querySelectorAll('.lab-copy, .hero-visual, .lab .scene-switches, .lab .demo-range, .lab [data-scene-link], .scene-note, .hero-look')].filter(el => el.checkVisibility())
          .map(el => { const r = el.getBoundingClientRect(); return [el.className || el.id || 'link', Math.round(r.top + scrollY), Math.round(r.left)]; })''')
        rows = [top for _, top, _ in order]
        check(len(order) == 7 and (rows == sorted(rows) if width == 393 else order[0][2] < order[1][2] and max(rows[:2]) < min(rows[2:]) and [left for *_, left in order[2:5]] == sorted(left for *_, left in order[2:5])),
              f'The document has the order of the picture at {width} px: {order}')
    page.context.close()

    # In motion the drums run from the old to the new result: every frame carries on where the last one stopped
    page = visit(browser, path='?gl=off', motion=True); page.wait_for_selector('.hero-demo:not([hidden])'); lab_on_screen(page); page.wait_for_timeout(400)
    run = page.evaluate('''async () => { const cells = [...document.querySelectorAll('.lab-figure[data-figure=grade] > span')], out = [], slider = document.querySelector('#demoGrade');
      const read = () => { const last = cells.at(-1).firstElementChild; return cells.filter((_, i) => i !== 1).reduce((sum, cell) => sum * 10 + +cell.firstElementChild.textContent, 0) - parseFloat(last.style.transform.slice(11)) / 100; };
      slider.value = 1; slider.dispatchEvent(new Event('input', {bubbles: true}));
      for (let i = 0; i < 90; i++) { await new Promise(resolve => requestAnimationFrame(resolve)); out.push(read()); }
      return out; }''')
    steps = [a - b for a, b in zip(run, run[1:])]
    check(run[0] > 480 and abs(run[-1] - 440) < .01 and max(steps) < 45 and min(steps) > -1.5, f'The number runs to its new value without a jump: {[round(v) for v in run[:24]]}, largest step {max(steps):.0f}, back {min(steps):.1f}')
    page.context.close()

    # Back from a tool its instrument is on the bench from the start: the plate of the switch does not glide there first
    page = visit(browser, 'sleepcalculator/', motion=True, init="addEventListener('transitionrun', event => (window.__runs ||= []).push(event.propertyName + event.pseudoElement))")
    page.evaluate("location.href = '../'"); page.wait_for_selector('.hero-demo:not([hidden])'); page.wait_for_timeout(300)
    chosen, runs = page.evaluate("[document.querySelector('[data-workbench]').dataset.selection, (window.__runs || []).filter(run => run === 'translate::before').length]")
    check(chosen == 'sleep' and not runs, f'Coming back from the sleep calculator finds its instrument chosen, without a gliding switch: {chosen}, {runs} glides')
    page.context.close()


# Ink of the print inside the glass, sorted into the drums on the page: pixels per drum, and pixels that belong to none
PRINT = '''() => { const {frames} = HeroGL.stats; HeroGL.render(); if (HeroGL.stats.frames === frames) return null;
  const gl = document.querySelector('.glass-canvas').getContext('webgl2'), stage = document.querySelector('.glass-stage').getBoundingClientRect(), w = 2048, h = 1024, px = new Uint8Array(w * h * 4);
  gl.activeTexture(gl.TEXTURE1); gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const drums = [...document.querySelectorAll('.lab-figure.on > *')].map(el => el.getBoundingClientRect()), ink = drums.map(() => 0); let lost = 0;
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3] > 128) {
    const x = stage.left + stage.width / 2 + ((i % w + .5) / w - .5) * 1.6 * stage.height, y = stage.bottom - ((i / w | 0) + .5) / h * stage.height;
    const at = drums.findIndex(r => x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6);
    if (at < 0) lost++; else ink[at]++;
  }
  return {ink, lost}; }'''


def refraction(browser):
    """The glass bends exactly what stands on the page: every drum in its place, nothing left of another number."""
    page = visit(browser, '?gl=still'); page.wait_for_selector('.hero-demo:not([hidden])'); lab_on_screen(page)
    page.wait_for_function("['still', 'fallback'].includes(HeroGL.state)", timeout=30000, polling=100)
    if page.evaluate('HeroGL.state') == 'fallback': skipped.append('refraction: no WebGL'); page.context.close(); return
    for name in ('grade', 'code', 'sleep', 'grade'):
        page.evaluate("name => document.querySelector(`[data-select=${name}]`).click()", name)
        found = page.wait_for_function(PRINT, timeout=9000, polling=100).json_value()
        check(min(found['ink']) > 200 and not found['lost'], f'The print in the glass is the number on the page for {name}: {found}')
    page.context.close()


def handle(browser):
    """The bead on the glass is a second handle of the slider; the object itself turns and never opens anything."""
    page = visit(browser, '?gl=force', width=1100, height=720, motion=True); page.wait_for_selector('.hero-demo:not([hidden])')
    page.evaluate("document.querySelector('.hero-visual').scrollIntoView({block: 'center', behavior: 'instant'})")
    try: page.wait_for_function("HeroGL.state === 'idle' && document.querySelector('.hero-visual').matches('[data-glass-tier=live]')", timeout=30000, polling=100)
    except Exception:
        skipped.append(f'bead: no live glass ({page.evaluate("HeroGL.state")})'); page.context.close(); return
    page.wait_for_timeout(1500)
    figure, stage, home = page.evaluate(FIGURE)['size'], page.evaluate(RECT, '.glass-stage'), page.url
    middle = stage['left'] + stage['width'] / 2, stage['top'] + stage['height'] * .47
    on = lambda name: page.evaluate("name => document.querySelector('.hero-visual').classList.contains(name)", name)
    place = lambda degrees, radius: (middle[0] + math.sin(math.radians(degrees)) * radius * figure, middle[1] - math.cos(math.radians(degrees)) * radius * figure)
    bead = None
    for radius in (.62, .68, .56, .74):
        for degrees in range(60, 180, 6):
            page.mouse.move(*place(degrees, radius))
            if on('is-over-bead'): bead = degrees + 6, radius; break
        if bead: break
    check(bead, 'The bead at the end of the glass thread is a handle')
    if bead:
        value = lambda: page.evaluate("+document.querySelector('#demoGrade').value")
        page.mouse.move(*place(*bead)); page.mouse.down(); page.mouse.move(*place(bead[0] + .5, bead[1])); held = value()
        page.mouse.move(*place(bead[0] - 54 * .4, bead[1]), steps=6); page.wait_for_timeout(100); pulled = value()
        page.mouse.up(); page.wait_for_timeout(1500); shown = page.evaluate(FIGURE)['text']
        check(held == 6 and 3 <= pulled <= 5 and shown == f'{int((21 + pulled) / 5 * 100 + .5) / 100:.2f}' and page.url == home, f'Pulling the bead sets slider and number without a jump: 6 -> {held} -> {pulled}, {shown}')
    page.context.close()


# What a visitor sees of the laboratory from now on, frame by frame: state, number, and how much of photograph, canvas and drawing is there
WATCH = '''() => { const q = s => document.querySelector(s), of = el => { const s = el && getComputedStyle(el); return !s || s.visibility === 'hidden' ? 0 : +s.opacity; };
  const cells = [...document.querySelectorAll('.lab-figure[data-figure=grade] > span')]; window.__seen = [];
  (function look() { const [a, b, c] = [0, 2, 3].map(i => cells[i].firstElementChild.textContent), turned = -parseFloat(cells[3].firstElementChild.style.transform.slice(11)) / 100;
    __seen.push([q('.hero-visual').dataset.glassState, a * 100 + b * 10 + +c + turned, of(q('.glass-photo')), of(q('.glass-canvas')), of(q('.glass-fallback'))]); requestAnimationFrame(look); })(); }'''
# Mean difference of two pictures of one size, in steps of 255
APART = '''async pictures => { const [a, b] = await Promise.all(pictures.map(async picture => { const image = new Image(); image.src = `data:image/png;base64,${picture}`; await image.decode();
    const pen = Object.assign(document.createElement('canvas'), {width: image.naturalWidth, height: image.naturalHeight}).getContext('2d', {willReadFrequently: true}); pen.drawImage(image, 0, 0);
    return pen.getImageData(0, 0, image.naturalWidth, image.naturalHeight).data; }));
  let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length * 4 / 3; }'''


def picture(page, selector):
    """The part of an element that is in the window, as it stands on the page."""
    box = page.evaluate('''selector => { const r = document.querySelector(selector).getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top);
      return {x, y, width: Math.min(innerWidth, r.right) - x, height: Math.min(innerHeight, r.bottom) - y}; }''', selector)
    return base64.b64encode(page.screenshot(clip=box)).decode()


def awakening(browser):
    """Whoever is at the laboratory before the engine sees the finished glass, and nothing goes back when it comes to life. Whoever comes later sees it open."""
    ready = "['idle', 'still', 'fallback'].includes(HeroGL.state)"
    photo = "(el => { const s = el && getComputedStyle(el); return {image: s?.backgroundImage || '', opacity: s?.opacity || '1'}; })(document.querySelector('.glass-photo'))"
    for width, height, name in ((1440, 900, 'glas-nacht'), (393, 852, 'glas-nacht-m')):
        page = visit(browser, '?gl=force', width, height, touch=width < 900, motion=True); where = f'{width}x{height}'
        page.evaluate("document.querySelector('.hero-visual').scrollIntoView({block: 'center', behavior: 'instant'})")
        page.wait_for_function(f"(({{image, opacity}}) => image !== 'none' && opacity === '1' || HeroGL.state !== 'compiling')({photo})", timeout=9000 * PATIENCE); page.evaluate(WATCH); page.wait_for_timeout(60)
        first, source = page.evaluate('__seen.at(-1)'), page.evaluate(photo)['image']
        if first[0] == 'compiling': check(first[2:] == [1, 0, 0] and f'{name}.' in source, f'A photograph of the glass waits for the engine at {where}: {first} {source[:120]}')
        else: skipped.append(f'photograph: the engine was faster at {where}: {first}')
        page.wait_for_function(ready, timeout=30000 * PATIENCE, polling=100)
        if page.evaluate("HeroGL.state === 'fallback'"): skipped.append(f'awakening: no WebGL at {where}'); page.context.close(); continue
        page.wait_for_timeout(1500 * PATIENCE); seen = page.evaluate('__seen')
        numbers = {round(n, 2) for _, n, *_ in seen}; swap = [(p, c) for _, _, p, c, _ in seen]
        check(numbers == {540}, f'The result stands still while the photograph comes to life at {where}: {sorted(numbers)[:12]}')
        check(swap[-1] == (0, 1) and all(abs(p + c - 1) < .12 for p, c in swap) and not any(d for *_, d in seen), f'Photograph and glass always add up to one picture at {where}: {[(round(p, 2), round(c, 2)) for p, c in swap if 0 < c < 1]}')
        page.context.close()

        page = visit(browser, '?gl=force', width, height, touch=width < 900, motion=True)
        page.wait_for_function(ready, timeout=30000 * PATIENCE, polling=100); page.evaluate(WATCH); page.wait_for_timeout(200)
        page.evaluate("document.querySelector('.hero-visual').scrollIntoView({block: 'center', behavior: 'instant'})")
        page.wait_for_function("__seen.at(-1)[1] === 540", timeout=20000 * PATIENCE, polling=100); page.wait_for_timeout(300)
        numbers = [n for _, n, *_ in page.evaluate('__seen')]
        check(numbers[0] == 525 and numbers[-1] == 540 and min(b - a for a, b in zip(numbers, numbers[1:])) > -1, f'The number counts from the four grades to the fifth and never jumps back at {where}: {numbers[0]:.0f} to {numbers[-1]:.0f}, back {min(b - a for a, b in zip(numbers, numbers[1:])):.1f}')
        page.context.close()

    # The photograph shows one form at one value; for everything else there is the drawing. It is taken again when the scene changes.
    page = visit(browser, '?gl=off'); page.evaluate("document.querySelector('.hero-visual').dataset.glassState = 'waiting'"); asked = []
    grade = lambda value: page.locator('#demoGrade').evaluate("(el, value) => { el.value = value; el.dispatchEvent(new Event('input', {bubbles: true})); }", value)
    for act in (lambda: None, lambda: grade(5), lambda: grade(6), lambda: page.locator('[data-select=sleep]').click()):
        act(); page.wait_for_timeout(500 * PATIENCE); asked.append(page.evaluate("['.glass-photo', '.glass-fallback'].map(s => document.querySelector(s)).map(el => el && +getComputedStyle(el).opacity)"))
    check(asked == [[1, 0], [0, 1], [1, 0], [0, 1]], f'Another value or form shows the drawing, the first one the photograph: {asked}')
    page.context.close()
    for width, height, theme in ((1440, 900, 'dark'), (1440, 900, 'light'), (393, 852, 'dark'), (393, 852, 'light')):
        page = visit(browser, '?gl=still', width, height, touch=width < 900); page.evaluate("theme => { document.documentElement.dataset.theme = theme; }", theme)
        page.evaluate("document.querySelector('.hero-visual').scrollIntoView({block: 'center', behavior: 'instant'})")
        page.wait_for_function(ready, timeout=30000 * PATIENCE, polling=100)
        if page.evaluate("HeroGL.state === 'fallback'"): skipped.append('photograph against glass: no WebGL'); page.context.close(); break
        page.add_style_tag(content='.turn-hint, .site-header { visibility: hidden !important }'); page.wait_for_timeout(700 * PATIENCE); live = picture(page, '.glass-stage')
        page.add_style_tag(content='.glass-photo { opacity: 1 !important; visibility: visible !important } .glass-canvas { opacity: 0 !important }'); page.wait_for_timeout(500); print_ = picture(page, '.glass-stage')
        page.add_style_tag(content='.glass-photo { translate: 6px 0 }'); page.wait_for_timeout(100); beside = picture(page, '.glass-stage')
        near, far = page.evaluate(APART, [live, print_]), page.evaluate(APART, [live, beside])
        check(near < far * .55, f'The photograph is the glass itself, in its place: {width} {theme}, {near:.2f} apart, moved by 6 px {far:.2f}')
        page.context.close()

    # The engine whose picture is closest starts first
    page = visit(browser, '?gl=off', motion=True); page.evaluate("document.querySelector('.hero-visual').scrollIntoView({block: 'center', behavior: 'instant'})")
    page.evaluate('''() => { window.__order = []; Motion.stir();
      for (const place of ['.baseline', '.app-slab', '.hero-visual']) Motion.engine(done => { __order.push(place); done(); }, document.querySelector(place))(); }''')
    page.wait_for_function('__order.length === 3', timeout=20000 * PATIENCE, polling=100); order = page.evaluate('__order')
    check(order == ['.hero-visual', '.app-slab', '.baseline'], f'Engines start in the order of their distance from the window: {order}')
    page.context.close()


def cloth(browser):
    """The silk of Wisperpfister hangs on its stage from the first look, whatever its engine does."""
    host = "document.querySelector('.app-teaser .sound-silk')"
    state = f"(() => {{ const el = {host}, print = getComputedStyle(el, '::before'); return [el.dataset.silk || '', el.childElementCount, +print.opacity, print.backgroundImage.match(/seide-\\w+/)?.[0]]; }})()"
    bare = '.app-teaser kbd, .site-header, .teaser-copy, .text-cta, .section-heading { visibility: hidden !important }'
    for width, height, name in ((1440, 900, 'seide-breit'), (393, 852, 'seide-hoch'), (844, 390, 'seide-breit')):
        pictures = {}; where = f'{width}x{height}'
        for query in ('?gl=off', '?gl=force'):
            page = visit(browser, query, width, height, touch=width < 900); page.add_style_tag(content=bare)
            page.evaluate("document.querySelector('.app-teaser').scrollIntoView({block: 'end', behavior: 'instant'})")
            if query == '?gl=force': page.wait_for_function(f"{host}.dataset.silk || document.querySelector('.hero-visual').dataset.glassTier === 'fallback'", timeout=20000 * PATIENCE, polling=100)
            else: page.wait_for_function(f"{host}.dataset.silk || getComputedStyle({host}, '::before').backgroundImage !== 'none'", timeout=9000 * PATIENCE, polling=100)
            page.wait_for_timeout(900 * PATIENCE); found = page.evaluate(state)
            if query == '?gl=off': check(found == ['', 0, 1, name], f'Without its engine the silk is a photograph at {where}: {found}')
            elif found[0]: check(found == ['gl', 1, 0, name], f'The threads have taken its place at {where}: {found}')
            else: skipped.append(f'silk: no WebGL at {where}'); page.context.close(); break
            pictures[query] = picture(page, '.app-teaser .app-art')
            if query == '?gl=off': page.add_style_tag(content='.sound-silk { display: none }'); page.wait_for_timeout(100); pictures['empty'] = picture(page, '.app-teaser .app-art')
            if len(pictures) == 3:
                near, empty = page.evaluate(APART, [pictures['?gl=off'], pictures['?gl=force']]), page.evaluate(APART, [pictures['empty'], pictures['?gl=force']])
                check(near < empty * .45, f'The photograph shows the threads where they hang at {where}: {near:.2f} apart, the empty stage {empty:.2f}')
            page.context.close()


def contrast_mode(browser):
    page = visit(browser, forced_colors='active')
    faces = '''selector => [...document.querySelectorAll(selector)].map(el => { const s = getComputedStyle(el);
      return [el.matches('[aria-pressed=true], [aria-checked=true], [aria-current=step]'), s.backgroundColor + s.color]; })'''
    def marked(group, selector):
        looks = page.evaluate(faces, selector); on = {look for chosen, look in looks if chosen}; off = {look for chosen, look in looks if not chosen}
        visible = [look for look in on if not look.startswith(('rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'))]
        check(looks and on and visible and not on & off, f'High contrast marks the chosen option: {group} {looks}')
    marked('focus minutes', '#focus button[aria-pressed]'); marked('output format', '.demo-tabs button'); marked('step', '.conversion-progress li')
    widths = page.evaluate("[...document.querySelectorAll('.timer-actions button')].map(el => getComputedStyle(el).borderTopWidth)")
    check(widths and '0px' not in widths, f'High contrast draws the start button: {widths}')
    left = page.evaluate("[...document.querySelectorAll('.conversion-source p, .conversion-field')].filter(el => getComputedStyle(el).borderTopStyle !== 'none').length")
    check(left == 6, f'High contrast shows source and target fields: {left}')
    page.evaluate("document.querySelector('.story-copy').scrollIntoView({block: 'center', behavior: 'instant'})"); page.wait_for_timeout(600)
    bar = page.evaluate("[document.documentElement.classList.contains('staged'), getComputedStyle(document.querySelector('.site-header')).backgroundColor, getComputedStyle(document.querySelector('.nav-shell'), '::before').display]")
    check(bar[0] and not bar[1].startswith('rgba') and bar[2] == 'none', f'High contrast keeps the ground of the header over the stages: {bar}')
    page.evaluate("scrollTo({top: 1e6, behavior: 'instant'})"); page.wait_for_timeout(300)
    greeting, footer = page.evaluate(RECT, '.about-grid'), page.evaluate(RECT, '.site-footer')
    check(greeting['bottom'] <= footer['top'] + 1, f'High contrast shows the greeting above the footer: {greeting["bottom"]:.0f}, {footer["top"]:.0f}')
    page.goto(BASE + 'sechserrechner/'); page.locator('#loadExample').click()
    marked('comparison grade', '#comparison button[aria-pressed], .comparison button[aria-pressed], [data-compare][aria-pressed]')
    slider = page.locator('.range').first; slider.focus(); page.keyboard.press('ArrowLeft')
    outline = slider.evaluate('el => { const s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth]; }')
    check(outline[0] == 'solid' and outline[1] != '0px', f'High contrast frames the focused slider: {outline}')
    page.goto(BASE + 'spielchischte/'); marked('puzzle look', '.board-looks button')
    page.context.close()


with sync_playwright() as playwright:
    browser = getattr(playwright, args.browser).launch()
    sections = [layout, phones, words, tickets, touch, objects, example, stages, stack, crown, rally, posters, laboratory, result, refraction, handle, awakening, cloth]
    if args.browser == 'chromium': sections.append(contrast_mode)
    for section in sections:
        try: section(browser)
        except Exception as error: failures.append(f'{section.__name__} stopped: {str(error).splitlines()[0]}')
        for context in browser.contexts: context.close()
    browser.close()

for note in skipped: print('SKIP', note)
for failure in failures: print('FAIL', failure)
print(f'{"FAIL" if failures else "PASS"}: {passed} checks passed, {len(failures)} failed ({args.browser})')
raise SystemExit(bool(failures))
