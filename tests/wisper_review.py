"""Wisperpfister: the real dictation gesture, the silk and its fallbacks, the phone layout, exact texts and language links."""
import argparse
import os
import re
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from contextlib import suppress
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import Error, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', choices=['chromium', 'firefox', 'webkit'], default='chromium')
parser.add_argument('--output', type=Path, default=Path('output/playwright/wisper'))
parser.add_argument('--only', help='run single flows by name, separated by commas')
args = parser.parse_args()
BASE = args.base_url.rstrip('/') + '/'
args.output.mkdir(parents=True, exist_ok=True)
PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

APPS = {'de': 'wisperpfister/', 'en': 'en/wisperpfister/'}
POLICIES = {'de': 'wisperpfister/datenschutz/', 'en': 'en/wisperpfister/privacy/'}
SPOKEN = ['ähm', 'der', 'Termin', 'ist', 'am', 'Dienstag,', 'äh,', 'nein,', 'am', 'Mittwoch']
# Counts frames (all of them, and those of silk.js) and layout shifts from the first script on
PROBE = """(() => {
  window.frames_ = 0; window.silk_ = 0; window.shift_ = 0; window.moved_ = [];
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = fn => { window.frames_++; if (/silk\\.js/.test(new Error().stack)) window.silk_++; return native(fn); };
  try { new PerformanceObserver(list => list.getEntries().forEach(e => {
    if (e.hadRecentInput) return;
    window.shift_ += e.value;
    for (const {node} of e.sources ?? []) if (node?.parentElement?.closest('.wisper-demo')) window.moved_.push(node.className || node.nodeName);
  })).observe({type: 'layout-shift', buffered: true}); } catch {}
})()"""
PHASE = "document.querySelector('[data-wisper-demo]').dataset.phase"
PAINTED = "![300, undefined].includes(document.querySelector('.platform-icon canvas')?.width)"  # no longer an empty canvas
failures, passed, errors = [], 0, []


def check(ok, message):
    global passed
    if ok:
        passed += 1
    else:
        failures.append(message)
        print('FAIL', message)


def visit(browser, path='wisperpfister/', size=(1440, 900), motion='no-preference', touch=False, **options):
    if touch:
        options.update(has_touch=True)
        if args.browser != 'firefox':
            options.update(is_mobile=True)
    context = browser.new_context(viewport=dict(width=size[0], height=size[1]), reduced_motion=motion, locale='de-CH', **options)
    context.set_default_timeout(4000 * PATIENCE)
    context.set_default_navigation_timeout(20000)  # a busy machine is no defect
    context.add_init_script(PROBE)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(f'{path}: {error}'))
    page.goto(BASE + path, wait_until='load')
    page.wait_for_timeout(350)
    return page


def until(page, condition, within=20000):
    try:
        page.wait_for_function(condition, timeout=within * PATIENCE, polling=30)
        return True
    except Error:
        return False


def phase(page, name, within=2500):
    return until(page, f'{PHASE} === {name!r}', within)


def woven(page):
    """gl or flat, once it is decided: the shaders compile beside the page, on a software renderer for seconds."""
    until(page, "document.querySelector('.sound-silk').dataset.silk")
    return page.locator('.sound-silk').first.get_attribute('data-silk')


def said(page):
    """Words that are on the page right now."""
    return page.locator('[data-word]').evaluate_all("els => els.filter(el => el.dataset.on !== undefined || !el.closest('[data-phase=listen]')).length")


def idle(page, within=5000, count='frames_'):
    """True once a stretch of 400 ms passes without a single requested frame."""
    for _ in range(int(within * PATIENCE) // 400):
        before = page.evaluate(count)
        page.wait_for_timeout(400)
        if page.evaluate(count) == before:
            return True
    return False


def settled(page, sentence):
    return (page.locator('.wisper-final').inner_text() == sentence and page.locator('[data-wisper-status]').inner_text().endswith(sentence)
            and said(page) == 10 and page.locator('.wisper-final').evaluate('el => getComputedStyle(el).opacity') == '1')


def drawn(page):
    """The silk leaves a picture: the same strip looks different without its canvas (WebGL cannot be read back)."""
    canvas, box = page.locator('.sound-silk canvas'), page.locator('.sound-silk').first.bounding_box()
    clip = dict(x=box['x'] + box['width'] * .45, y=box['y'], width=box['width'] * .3, height=box['height'])
    shots = []
    for visibility in ('visible', 'hidden'):
        canvas.evaluate('(el, value) => { el.style.visibility = value; }', visibility)
        page.wait_for_timeout(150)  # WebKit's pictures lag one paint behind
        shots.append(page.screenshot(clip=clip))
    canvas.evaluate("el => { el.style.visibility = ''; }")
    return shots[0] != shots[1]


def centre(page):
    page.locator('.wisper-key').scroll_into_view_if_needed()
    box = page.locator('.wisper-key').bounding_box()
    return box['x'] + box['width'] / 2, box['y'] + box['height'] * .45


def texts(browser):
    """apps:7, apps:8, apps:9: exact wording, mirrored, and an English example that says where it comes from."""
    wanted = {
        'de': ['Apples Erkennung zeigt den Text sofort beim Sprechen. Parakeet ist genauer und lässt sich zusätzlich laden.',
               'Echtes Beispiel aus den Tests der App, bereinigt nach festen Regeln, ohne KI. Bei dir kann die Erkennung etwas anderes hören.',
               'Deine Diktate bleiben auf dem Gerät.', 'Beispiel, ohne Mikrofon', 'Der Termin ist am Mittwoch.'],
        'en': ['Apple’s shows the text while you speak. Parakeet is more accurate and available as an optional download.',
               'Swiss Standard German (ss instead of ß), German (Germany) and English (US).',
               'A real example from the app’s tests, cleaned up by fixed rules, no AI. The original is German',
               'Your dictations stay on the device.', 'Example, no microphone', 'The meeting is on Wednesday.'],
    }
    for lang, path in APPS.items():
        page = visit(browser, path, motion='reduce')
        body = re.sub(r'\s+', ' ', page.locator('main').evaluate('el => el.textContent'))
        for line in wanted[lang]:
            check(line in body, f'{lang}: the page says «{line[:60]}»')
        if lang == 'en':
            words = page.locator('[data-word]').all_text_contents()
            check(words == ['um', 'the', 'meeting', 'is', 'on', 'Tuesday,', 'uh,', 'no,', 'on', 'Wednesday'], f'en: the example is spoken in English: {words}')
            page.locator('[data-wisper-play]').click()
            page.wait_for_function("document.querySelector('[data-wisper-demo]').dataset.phase === 'done'")
            check(page.locator('[data-wisper-status]').inner_text() == 'In the field: The meeting is on Wednesday.', 'en: the result is announced in English')
        page.context.close()


def phone(browser):
    """apps:1, apps:12, a11y:11: first screen, strikes, language links and targets on phones."""
    for lang, path in APPS.items():
        page = visit(browser, path, (393, 852), 'reduce', touch=True)
        lead, status = page.locator('.tool-lead'), page.locator('.tool-intro a[href^="#"]')
        check(lead.is_visible(), f'{lang}: the phone shows what the app does')
        check(status.count() == 1 and status.is_visible() and status.bounding_box()['height'] >= 43.5, f'{lang}: one line says for which devices and that it is not out yet')
        check(status.count() == 1 and page.locator(status.get_attribute('href')).count() == 1, f'{lang}: the status leads to the availability')
        boxes = page.evaluate("['.wisper-field', '.wisper-said'].map(q => document.querySelector(q).getBoundingClientRect().bottom)")
        check(max(boxes) < 852, f'{lang}: example and result are on the first phone screen: {boxes}')
        key = page.locator('.wisper-key').bounding_box()
        check(key['y'] + key['height'] <= 664, f"{lang}: the whole key is on the first screen of an iPhone with both Safari bars: {key['y'] + key['height']:.0f}")
        heights = []
        for width in (320, 393, 768):
            page.set_viewport_size(dict(width=width, height=852)); page.wait_for_timeout(120)
            for device in ('mac', 'iphone'):
                page.locator(f'input[value={device}]').evaluate('el => el.click()')
                heights.append(page.locator('.wisper-demo').bounding_box()['height'])
        check(heights[::2] == heights[1::2], f'{lang}: choosing the device moves nothing: {heights}')
        page.set_viewport_size(dict(width=393, height=852)); page.wait_for_timeout(120)
        small = page.locator('.wisper-privacy a, .kiste-specs dd a').evaluate_all("els => els.map(el => Math.round(el.getBoundingClientRect().height)).filter(h => h < 44)")
        check(not small, f'{lang}: stand-alone privacy links are 44 px high: {small}')
        check(page.evaluate('document.documentElement.scrollWidth') <= 393, f'{lang}: nothing overflows at 393 px')
        page.set_viewport_size(dict(width=320, height=640)); page.wait_for_timeout(150)
        split = page.locator('.wisper-raw del').evaluate_all('els => els.filter(el => el.getClientRects().length !== 1).map(el => el.textContent)')
        check(not split, f'{lang}: at 320 px every struck word stays in one piece: {split}')
        page.context.close()
    for lang, path in [*APPS.items(), *POLICIES.items()]:
        page = visit(browser, path, (320, 640), 'reduce', touch=True)
        narrow = page.locator('.main-nav a').evaluate_all("els => els.filter(el => el.offsetWidth).map(el => Math.round(el.getBoundingClientRect().width)).filter(w => w < 44)")
        check(not narrow and page.evaluate('document.documentElement.scrollWidth') <= 320, f'{path}: navigation targets are 44 px wide at 320 px and nothing overflows: {narrow}')
        other = 'en' if lang == 'de' else 'de'
        link = page.locator(f'.footer-row a[hreflang={other}]')
        found = link.count() == 1 and link.is_visible()
        check(found, f'{path}: the footer offers the other language at 320 px')
        if found:
            twin = page.locator(f'link[rel=alternate][hreflang={other}]').get_attribute('href')
            check(urlsplit(link.evaluate('el => el.href')).path == urlsplit(twin).path, f'{path}: the language link leads to the exact twin')
            check(page.locator('.footer-row a').evaluate_all("""els => { const b = els.map(el => el.getBoundingClientRect());
                return b.every((r, i) => r.height >= 43.5 && b.every((o, j) => i === j || r.right <= o.left + 1 || o.right <= r.left + 1 || r.bottom <= o.top + 1 || o.bottom <= r.top + 1)); }"""),
                f'{path}: the footer links are tappable and do not overlap')
        page.context.close()


def hold_command(browser):
    """apps:2: the real right command key. Words while it is held, no end before it is released."""
    page = visit(browser)
    page.keyboard.down('MetaRight')
    check(phase(page, 'listen', 700), 'Holding right ⌘ starts the example')
    page.wait_for_timeout(700)
    some = said(page)
    check(0 < some < 10 and page.locator('.wisper-key.is-down').count() == 1, f'Words arrive while ⌘ is held, the drawn key is down: {some}')
    page.wait_for_timeout(2900)
    check(page.evaluate(PHASE) == 'listen' and said(page) == 10, 'The example waits for the release')
    check(idle(page, 4000), 'Held after the last word: the silk stands still, no frames')
    page.keyboard.up('MetaRight')
    check(phase(page, 'clean', 300) and phase(page, 'done'), 'Letting go cleans the sentence')
    check(settled(page, 'Der Termin ist am Mittwoch.'), 'The clean sentence is in the field')
    # A shortcut is a shortcut
    page.keyboard.down('MetaRight'); page.keyboard.press('Shift'); page.wait_for_timeout(300)
    check(page.evaluate(PHASE) == 'done' and page.locator('.wisper-key.is-down').count() == 0, 'Right ⌘ with another key does not start the example')
    page.keyboard.up('MetaRight')
    page.keyboard.down('MetaRight'); phase(page, 'listen', 700); page.keyboard.press('Shift')
    check(phase(page, 'done', 200), 'Another key during the hold ends the example')
    page.keyboard.up('MetaRight')
    page.keyboard.down('MetaLeft'); page.wait_for_timeout(250)
    check(page.evaluate(PHASE) == 'done', 'The left ⌘ does nothing')
    page.keyboard.up('MetaLeft')
    page.locator('.footer-row').scroll_into_view_if_needed(); page.wait_for_timeout(200)
    page.keyboard.down('MetaRight'); page.wait_for_timeout(300)
    check(page.evaluate(PHASE) == 'done', 'Out of view right ⌘ belongs to the browser')
    page.keyboard.up('MetaRight')
    page.context.close()


def hold_key(browser):
    """apps:2, motion:10: the drawn key under mouse and keyboard, early release, cancel, repeated use."""
    page = visit(browser)
    key = page.locator('.wisper-key')
    box = key.bounding_box()
    check(min(box['width'], box['height']) >= 72, f'The key is a large target: {box}')
    check(key.evaluate("el => getComputedStyle(el).touchAction === 'none' && (getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect) === 'none'"), 'Holding the key neither scrolls nor selects')
    x, y = centre(page)
    page.mouse.move(x, y); page.mouse.down()
    check(page.evaluate(PHASE) == 'listen' and page.locator('.wisper-key.is-down').count() == 1, 'Pressing the drawn key starts at once')
    page.wait_for_timeout(500)
    before = said(page)
    page.mouse.move(x + 500, y + 300); page.wait_for_timeout(100)
    key.evaluate("el => el.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, isPrimary: false, pointerId: 9}))")
    check(page.evaluate(PHASE) == 'listen', 'Neither slipping off the key nor a second finger ends the hold')
    page.mouse.up()
    check(before < 6 and phase(page, 'done', 2200), f'An early release says the rest quickly: {before} words before')
    check(settled(page, 'Der Termin ist am Mittwoch.'), 'After an early release the result matches what was said')
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(300); page.mouse.up(); phase(page, 'clean', 1500)
    page.mouse.down()
    check(page.evaluate(PHASE) == 'listen' and said(page) < 4, 'Pressing again during the clean-up starts over')  # all ten were said; a busy machine answers after the first new one
    page.mouse.up(); phase(page, 'done')
    for name in ('Space', 'Enter'):
        key.focus(); page.keyboard.down(name)
        check(phase(page, 'listen', 200), f'{name} holds the focused key')
        page.wait_for_timeout(250); page.keyboard.up(name)
        check(phase(page, 'done', 2200), f'Releasing {name} finishes')
    for name, event in [('Losing the window', "dispatchEvent(new Event('blur'))"),
                        ('A cancelled pointer', "document.querySelector('.wisper-key').dispatchEvent(new PointerEvent('pointercancel', {bubbles: true}))"),
                        ('Leaving the page', "dispatchEvent(new PageTransitionEvent('pagehide'))"),
                        ('Scrolling away', "scrollTo({top: document.body.scrollHeight, behavior: 'instant'})")]:
        page.evaluate("scrollTo({top: 0, behavior: 'instant'})"); page.wait_for_timeout(120)
        page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(250); page.evaluate(event)
        check(phase(page, 'done', 400) and page.locator('.wisper-key.is-down').count() == 0, f'{name} during the hold ends on the result')
        page.mouse.up(); page.wait_for_timeout(80)
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})"); page.wait_for_timeout(120)
    check(settled(page, 'Der Termin ist am Mittwoch.'), 'Cancelled holds leave the finished example')
    key.evaluate('el => el.click()')
    check(page.evaluate(PHASE) == 'listen', 'Assistive technology that only clicks gets the whole sequence')
    check(phase(page, 'done', 6000) and idle(page), 'Afterwards nothing keeps running')
    page.context.close()


def tap(browser):
    """apps:2: phones start with the iPhone, tap to start, tap «Fertig» to stop; nothing below the example moves."""
    page = visit(browser, size=(393, 852), touch=True)
    check(page.locator('input[value=iphone]').is_checked(), 'A touch device starts with the iPhone')
    check(page.locator('.wisper-field-bar i').first.is_hidden(), 'The iPhone field has no window buttons')
    x, y = centre(page)
    heights = {page.locator('.wisper-demo').bounding_box()['height']}
    page.touchscreen.tap(x, y)
    check(phase(page, 'listen', 300), 'Tapping the microphone starts')
    check(page.locator('.wisper-key').get_attribute('aria-label') == 'Fertig', 'The key now says «Fertig»')
    page.wait_for_timeout(900); heights.add(page.locator('.wisper-demo').bounding_box()['height'])
    check(page.evaluate(PHASE) == 'listen', 'It listens until «Fertig» is tapped')
    page.touchscreen.tap(x, y)
    phase(page, 'clean', 1500); heights.add(page.locator('.wisper-demo').bounding_box()['height'])
    check(phase(page, 'done', 2200), 'Tapping «Fertig» finishes')
    heights.add(page.locator('.wisper-demo').bounding_box()['height'])
    check(settled(page, 'Der Termin ist am Mittwoch.') and page.locator('.wisper-key').get_attribute('aria-label') != 'Fertig', 'The phone ends on the result and is ready again')
    check(len(heights) == 1, f'The panel keeps its height in every phase: {heights}')
    check(page.locator('.wisper-key').evaluate("el => getComputedStyle(el).touchAction") == 'manipulation', 'A thumb on the tap key may still scroll')
    if args.browser == 'chromium':
        page.evaluate("scrollTo({top: 200, behavior: 'instant'})"); page.wait_for_timeout(150)
        box, before = page.locator('.wisper-key').bounding_box(), page.evaluate('scrollY')
        finger, at = page.context.new_cdp_session(page), dict(x=box['x'] + 60, y=box['y'] + 60)
        finger.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[at]))
        for step in range(1, 9):
            finger.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[dict(at, y=at['y'] - 25 * step)])); page.wait_for_timeout(16)
        finger.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); page.wait_for_timeout(200)
        check(page.evaluate('scrollY') > before + 80 and page.evaluate(PHASE) == 'done' and page.locator('.wisper-key.is-down').count() == 0, 'A swipe that starts on the key scrolls the page and starts nothing')
    page.context.close()
    page = visit(browser, 'en/wisperpfister/', (852, 340), touch=True)
    page.evaluate("scrollTo({top: document.querySelector('.sound-silk').getBoundingClientRect().top + scrollY - 64, behavior: 'instant'})"); page.wait_for_timeout(200)
    boxes = page.evaluate("['.wisper-key', '.wisper-said', '.wisper-field'].map(q => { const b = document.querySelector(q).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; })")
    check(all(top >= 40 and bottom <= 340 for top, bottom in boxes), f'On a phone in landscape key, words and field are visible together: {boxes}')
    page.locator('.wisper-key').tap()
    check(phase(page, 'listen', 300) and page.locator('.wisper-key').get_attribute('aria-label') == 'Fertig (Done)', 'The English page explains the German label of the key')
    page.context.close()
    page = visit(browser, size=(1440, 900))
    check(page.locator('input[value=mac]').is_checked(), 'With a mouse it starts with the Mac')
    page.locator('.wisper-switch label').last.click()
    x, y = centre(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + 400, y); page.mouse.up()
    check(page.evaluate(PHASE) == 'done' and page.locator('.wisper-key.is-down').count() == 0, 'Dragging off the iPhone key neither starts it nor leaves it down')
    page.context.close()


def stable(browser):
    """Choosing the iPhone by script must not move the page, even when the script comes late."""
    context = browser.new_context(viewport=dict(width=393, height=852), has_touch=True, locale='de-CH', **({} if args.browser == 'firefox' else {'is_mobile': True}))
    context.add_init_script(PROBE)
    context.route(re.compile(r'/(silk|wisper|motion)\.js'), lambda route: (page.wait_for_timeout(150), route.continue_()))
    page = context.new_page()
    page.goto(BASE + 'wisperpfister/', wait_until='load'); page.wait_for_timeout(700)
    shift = page.evaluate('shift_')
    check(shift <= .02, f'Late scripts do not shift the phone page: {shift:.4f}')
    if args.browser == 'chromium':
        moved = page.evaluate('moved_')
        check(not moved, f'Nothing in the example moves when the script chooses the iPhone: {moved}')
    context.close()


# Every frame of a first visit: how much of the flat and of the solid key is seen, whether the flat one is that of the Mac, and how far name and words are.
FIRST = """(() => {
  window.first_ = [];
  const pen = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d', {willReadFrequently: true});
  const seen = el => { const css = el && getComputedStyle(el); return css && css.display !== 'none' && css.visibility === 'visible' ? +css.opacity : 0; };
  const look = () => {
    const cap = document.querySelector('.wisper-key .keycap'), solid = cap?.querySelector('canvas');
    if (cap) {
      let ink = 0;
      if (solid?.width) { pen.clearRect(0, 0, 1, 1); pen.drawImage(solid, 0, 0, 1, 1); ink = pen.getImageData(0, 0, 1, 1).data[3] > 30 ? seen(solid) : 0; }
      first_.push({flat: Math.max(0, ...[...cap.querySelectorAll('i')].map(seen)), solid: ink, mac: seen(cap.querySelector('[data-only=mac]')), name: seen(document.querySelector('h1')), words: seen(document.querySelector('.wisper-raw'))});
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
})()"""


def first(browser):
    """The first second: name and key stand there at once, the solid key takes the place of the flat one when it has been painted, then come the words."""
    for touch in (False, True):
        kind = 'phone' if touch else 'desktop'
        context = browser.new_context(viewport=dict(width=393, height=852) if touch else dict(width=1440, height=900), has_touch=touch, is_mobile=touch and args.browser != 'firefox', locale='de-CH')
        context.add_init_script(FIRST)
        context.add_init_script("let own_; Object.defineProperty(window, 'SilkGL', {get: () => own_, set: tools => { const {link} = tools; own_ = {...tools, link: (...all) => setTimeout(link, 700, ...all)}; }})")  # and a slow graphics card
        context.route('**/assets/wisper.js*', lambda route: (time.sleep(.4), route.continue_()))  # a slow line
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(f'first: {error}'))
        page.goto(BASE + APPS['de'] + '?gl=force', wait_until='load')
        solid = woven(page) == 'gl' and until(page, "document.querySelector('.wisper-key .is-solid')")
        page.wait_for_timeout(700)
        frames = page.evaluate('first_')
        gone = [i for i, f in enumerate(frames) if 1 - (1 - f['flat']) * (1 - f['solid']) < .9]
        check(not gone, f'{kind}: there is a whole key in every frame of a first visit: {len(gone)} of {len(frames)} without, from {gone[:1]}: {frames[max(0, gone[0] - 2):gone[0] + 3] if gone else ''}')
        check(all(f['name'] > .9 for f in frames) and frames[0]['words'] < .95 and frames[-1]['words'] > .99, f'{kind}: the name stands there first, then come the words: {frames[0]}, {frames[-1]}')
        if page.locator('.sound-silk').get_attribute('data-silk') == 'gl':
            check(solid and frames[-1]['solid'] > .99 and frames[-1]['flat'] == 0, f'{kind}: the solid key has taken the place of the flat one: {frames[-1]}')
        if touch and args.browser != 'firefox':
            check(not any(f['mac'] for f in frames), f"{kind}: the key is that of the iPhone from the first frame on: {sum(f['mac'] > 0 for f in frames)} frames with the other")
        context.close()
    page = browser.new_page(viewport=dict(width=1440, height=900))
    page.route('**/assets/wisper.js*', lambda route: route.abort())
    page.goto(BASE + APPS['de'] + '?gl=force', wait_until='load')
    if woven(page) == 'gl':
        page.wait_for_timeout(2600)
        check(drawn(page), 'The threads do not wait for a key that never comes')
    page.close()


# Holds the flight of the clean sentence at 60 moments, all in one go: where each word lifts off and lands, and whether one flies through its neighbour.
FLIGHT = """() => {
  const from = [...document.querySelectorAll('.wisper-raw span[data-word]')], typed = [...document.querySelectorAll('.wisper-final span')], runs = typed.map(word => word.getAnimations()[0]);
  if (runs.some(run => !run)) return null;
  const now = runs.map(run => run.currentTime), {delay, duration} = runs[0].effect.getTiming(), shown = runs.map(run => run.effect.getKeyframes().find(key => +key.opacity >= .3).offset), out = {lift: [], land: [], crossed: []};
  const at = offset => { runs.forEach(run => { run.currentTime = delay + duration * offset; }); return typed.map((word, i) => { const a = word.getBoundingClientRect(), b = from[i].getBoundingClientRect(); return {left: a.left, right: a.right, bottom: a.bottom, x: Math.round(a.left - b.left), y: Math.round(a.bottom - b.bottom)}; }); };
  shown.forEach((offset, i) => { const {x, y} = at(offset)[i]; out.lift.push([x, y]); });
  for (let k = 0; k <= 60; k++) { const box = at(k / 60); for (let i = 0; i < 4; i++) if (k / 60 >= shown[i + 1] && Math.abs(box[i].bottom - box[i + 1].bottom) < 12 && box[i + 1].left < box[i].right - 4) out.crossed.push([k, i]); }
  out.land = at(.9999).map(({x, y}) => [x, y]);
  runs.forEach((run, i) => { run.currentTime = now[i]; });
  return out;
}"""
# What the silk shows in every frame until the sentence stands there. Its canvas can only be read in the frame that draws it.
INK = """() => new Promise(done => {
  const demo = document.querySelector('[data-wisper-demo]'), silk = demo.querySelector('.sound-silk canvas'), ink = [], pen = Object.assign(document.createElement('canvas'), {width: 32, height: 8}).getContext('2d', {willReadFrequently: true});
  const note = () => {
    pen.clearRect(0, 0, 32, 8); pen.drawImage(silk, 0, 0, 32, 8); ink.push(pen.getImageData(0, 0, 32, 8).data.reduce((sum, v, i) => sum + (i % 4 === 3 ? v : 0), 0));
    if (demo.dataset.phase === 'done') done(ink); else requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
})"""


def sentence(browser):
    """Letting go: a pen strikes what falls away, the rest leaves the spoken line word by word and lands in the field. The threads stay."""
    for size, touch in (((1440, 900), False), ((393, 852), True)):
        page = visit(browser, APPS['de'] + '?gl=force', size, touch=touch)
        kind, live = f'{size[0]} px', woven(page) == 'gl'
        if live:
            idle(page, 9000, 'silk_')
        key = page.locator('.wisper-key')
        if touch: key.tap()
        else: page.mouse.move(*centre(page)); page.mouse.down()
        check(until(page, "[...document.querySelectorAll('[data-word]')].every(el => el.dataset.on !== undefined)", 5000), f'{kind}: the whole sentence has been spoken')
        page.wait_for_timeout(500)
        if touch: key.tap()
        else: page.mouse.up()
        check(phase(page, 'clean', 900), f'{kind}: letting go cleans up')
        way = page.evaluate(FLIGHT)
        check(way and all(abs(y) < 30 and abs(x) < 30 for x, y in way['lift']) and all(abs(y) > 30 for _, y in way['land']), f'{kind}: every word lifts off where it was spoken and lands in the field: {way}')
        check(way and not way['crossed'], f"{kind}: no word flies through its neighbour: {way and way['crossed'][:3]}")
        if live:
            ink = page.evaluate(INK)
            thin = [n for n in range(len(ink) - 3) if max(ink[n:n + 4]) < .2 * max(ink)]
            check(not thin, f'{kind}: the threads never leave the picture: {len(thin)} of {len(ink)} moments without, from {thin[:1]}')
        check(phase(page, 'done', 3000), f'{kind}: the sentence stands in the field')
        page.wait_for_timeout(900)
        moving = page.evaluate("[...document.querySelectorAll('.wisper-raw *, .wisper-final span')].flatMap(el => el.getAnimations()).filter(run => run.playState === 'running').length")
        check(settled(page, 'Der Termin ist am Mittwoch.') and not moving, f'{kind}: every word lies still in the field: {moving} still move')
        check(page.locator('.wisper-raw del').evaluate_all("els => els.length === 5 && els.every(el => /^inset\\(0(px|%)?\\)$/.test(getComputedStyle(el, '::after').clipPath))"), f'{kind}: what falls away is struck through')
        page.context.close()


def thumb(browser):
    """A phone: whoever keeps the thumb on the key speaks as long as it stays. Nothing is selected, and a finger on the threads scrolls the page."""
    if args.browser != 'chromium':
        return
    page = visit(browser, size=(393, 852), touch=True)
    finger, (x, y) = page.context.new_cdp_session(page), centre(page)
    send = lambda kind, *points: finger.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[dict(x=px, y=py) for px, py in points]))
    send('touchStart', (x, y))
    check(phase(page, 'listen', 700), 'A thumb that stays on the key speaks')
    page.wait_for_timeout(1500)
    check(1 < said(page) < 10 and page.evaluate(PHASE) == 'listen', f'The words come while it stays: {said(page)}')
    send('touchEnd')
    check(phase(page, 'clean', 900) and phase(page, 'done', 2500), 'Lifting it says the rest quickly and cleans up')
    page.wait_for_timeout(700)
    check(settled(page, 'Der Termin ist am Mittwoch.'), 'The end of a hold is no tap: nothing starts again')
    check(page.evaluate('getSelection().toString()') == '', 'A long touch selects nothing')
    box, before = page.locator('.sound-silk').first.bounding_box(), page.evaluate('scrollY')
    at = box['x'] + 60, box['y'] + box['height'] / 2
    send('touchStart', at)
    for step in range(1, 9):
        send('touchMove', (at[0], at[1] - 25 * step)); page.wait_for_timeout(16)
    send('touchEnd'); page.wait_for_timeout(200)
    check(page.evaluate('scrollY') > before + 80 and page.evaluate(PHASE) == 'done', 'A finger on the threads scrolls the page')
    page.context.close()


def width(browser):
    """The stage is as wide as the window, at once: not a single frame after a change of size is wider."""
    for motion in ('no-preference', 'reduce'):
        page = visit(browser, motion=motion)
        page.evaluate("""() => { window.wide_ = []; const note = () => { const over = document.documentElement.scrollWidth - innerWidth; if (over > 0) wide_.push([innerWidth, over]); requestAnimationFrame(note); }; addEventListener('resize', note); note(); }""")
        for size in (768, 1024, 1440, 681, 680, 393, 320, 3440, 1920, 900):
            page.set_viewport_size(dict(width=size, height=900)); page.wait_for_timeout(180)
            stage = page.locator('.wisper-stage').bounding_box() if page.locator('.wisper-stage').count() else dict(x=1, width=0)
            check(stage['x'] == 0 and abs(stage['width'] - page.evaluate('document.documentElement.clientWidth')) < 1, f'{motion}: the stage reaches from edge to edge at {size}: {stage}')
        check(not page.evaluate('wide_'), f"{motion}: no frame is wider than the window: {page.evaluate('wide_.slice(0, 4)')}")
        page.context.close()


def silk(browser):
    """One canvas, still at rest, stops off-screen, survives a lost context, has a fallback."""
    page = visit(browser, 'wisperpfister/?gl=force')
    kind = woven(page)
    check(kind in ('gl', 'flat') and page.locator('.sound-silk canvas').count() == 1 and drawn(page), f'The silk is one drawn canvas: {kind}')
    check(idle(page, 6000), 'At rest the page requests no frames')
    page.locator('[data-wisper-play]').click(); page.wait_for_timeout(700)
    before = page.evaluate('silk_'); page.wait_for_timeout(300)
    check(page.evaluate('silk_') > before, 'Speaking moves the silk')
    page.locator('#support').evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    check(idle(page, 800, 'silk_'), 'Off-screen the silk stops')
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    check(idle(page, 12000, 'silk_'), 'Back in view it settles again')  # a software renderer needs its time
    if kind == 'gl':
        page.evaluate("""() => { const c = document.querySelector('.sound-silk canvas'); window.lost_ = c.getContext('webgl2').getExtension('WEBGL_lose_context'); lost_.loseContext(); }""")
        check(until(page, "document.querySelector('.sound-silk').dataset.silk === 'flat'") and drawn(page), 'A lost context falls back to the plain drawing')
        page.locator('[data-wisper-play]').click()
        check(phase(page, 'listen', 300) and phase(page, 'done', 7000), 'The example works without the context')
        page.evaluate('lost_.restoreContext()')
        check(until(page, "document.querySelector('.sound-silk').dataset.silk === 'gl'") and page.locator('.sound-silk canvas').count() == 1, 'A restored context brings the threads back')
        context = browser.new_context(viewport=dict(width=1440, height=900))
        context.add_init_script("""(() => { const {prototype} = WebGL2RenderingContext, link = prototype.linkProgram; window.early_ = [];
            prototype.linkProgram = function (program) { link.call(this, program); if (window.ready_) return;
                const loss = this.getExtension('WEBGL_lose_context'); early_.push(loss); loss.loseContext(); }; })()""")
        early = context.new_page(); early.goto(BASE + 'wisperpfister/?gl=force')
        state = "[document.querySelector('.sound-silk').dataset.silk, document.querySelectorAll('.keycap canvas, .platform-icon > canvas').length].join()"
        check(until(early, f"{state} === 'flat,0'"), f'Lost while the shaders compile: plain silk, CSS keys: {early.evaluate(state)}')
        early.evaluate('window.ready_ = true; early_.forEach(loss => loss.restoreContext())')
        check(until(early, f"{state} === 'gl,4'", 8000), f'Both come back when the contexts do: {early.evaluate(state)}')
        context.close()
    else:
        print('note: no WebGL here, context loss not checked')
    page.context.close()
    page = visit(browser, 'wisperpfister/?gl=off')
    check(page.locator('.sound-silk').get_attribute('data-silk') == 'flat' and drawn(page), '?gl=off draws the plain silk')
    check(page.locator('.wisper-key .keycap canvas').count() == 0 and page.locator('.wisper-key .keycap i').first.is_visible(), 'Without WebGL the CSS keycap stays')
    page.context.close()


def calm(browser):
    """Reduced motion: one still, the result at once. No script: complete text, no dead key."""
    page = visit(browser, motion='reduce')
    check(drawn(page), 'Reduced motion shows the silk as a still')
    x, y = centre(page)
    before = page.evaluate('frames_')
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(200); page.mouse.up(); page.wait_for_timeout(200)
    check(page.evaluate(PHASE) == 'done' and settled(page, 'Der Termin ist am Mittwoch.') and page.evaluate('frames_') == before, 'Reduced motion goes straight to the result')
    page.context.close()
    context = browser.new_context(java_script_enabled=False, viewport=dict(width=390, height=844))
    page = context.new_page(); page.goto(BASE + 'wisperpfister/')
    check(page.locator('[data-wisper-key]').is_hidden() and page.locator('.wisper-raw').is_visible() and page.locator('.wisper-final').is_visible(), 'Without JavaScript the example is text only')
    for width in (1440, 768, 320):
        page.set_viewport_size(dict(width=width, height=900)); page.wait_for_timeout(700)  # until the words have come
        lead, *parts = [page.locator(part).first.bounding_box() for part in ('.tool-lead', '.wisper-switch', '.wisper-steps li', '.wisper-raw', '.wisper-field')]
        check(all(part['y'] >= lead['y'] + lead['height'] for part in parts), f"Without JavaScript nothing lies on the headline at {width}: {lead['y'] + lead['height']:.0f}, {[round(part['y']) for part in parts]}")
        if width > 680:
            check(0 <= parts[1]['y'] - parts[0]['y'] - parts[0]['height'] < 60, f'Without JavaScript the stage has no hole where the silk would be: {width}')
    context.close()
    page = visit(browser, motion='reduce'); page.emulate_media(media='print')
    marks = page.evaluate("[...document.querySelectorAll('.wisper-raw del, .specimen del')].map(el => [getComputedStyle(el).textDecorationLine, getComputedStyle(el, '::after').display])")
    check(len(marks) > 2 and all(mark == ['line-through', 'none'] for mark in marks), f'On paper the struck words are struck by the font: {marks[:3]}')
    page.context.close()
    if args.browser == 'chromium':
        context = browser.new_context(viewport=dict(width=1440, height=900), forced_colors='active', locale='de-CH')
        page = context.new_page(); page.goto(BASE + 'wisperpfister/'); page.wait_for_timeout(2500)
        check(page.locator('.sound-silk canvas').is_visible() and page.locator('.sound-silk').get_attribute('data-silk') == 'flat' and drawn(page), 'Forced colours show the silk as a line drawing')
        page.locator('[data-wisper-play]').click(); phase(page, 'listen', 500)
        inks = page.locator('[data-step=listen]').evaluate("el => [el, ...el.querySelectorAll('.wisper-step-num, kbd')].map(part => getComputedStyle(part).color)")
        check(len(set(inks)) == 1, f'Forced colours: number and key of the highlighted step are readable: {inks}')
        context.close()


def cards(browser):
    """The ground around the platform keys and the cloth at the end: a press sends one wave through, then they stand still again."""
    strip = """name => { const c = document.querySelector(name + ' > canvas');
        return [...c.getContext('2d').getImageData(0, c.height >> 1, c.width * .25, 1).data].join(); }"""
    for motion in ('no-preference', 'reduce'):
        page = visit(browser, 'wisperpfister/?gl=force', (393, 852), motion, touch=True)
        if woven(page) != 'gl':
            print('note: no WebGL here, the platform pictures keep their drawn rings')
            page.context.close()
            return
        check(until(page, PAINTED) and page.locator('.platform-icon > canvas').count() == 3 and until(page, "getComputedStyle(document.querySelector('.rings')).visibility === 'hidden'"), 'Two keys on their ground and the cloth at the end are drawn')
        for name in ('.platform-card .platform-icon', '.wisper-veil'):
            picture = page.locator(name).first
            picture.evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})"); page.wait_for_timeout(1300)
            check(idle(page, 12000), f'After its one press the picture stands still: {name}')
            still, box = page.evaluate(strip, name), picture.bounding_box()
            check(len(set(still.split(','))) > 8, f'The picture has something to show: {name}')
            page.touchscreen.tap(box['x'] + box['width'] / 2, box['y'] + box['height'] * .45)
            page.wait_for_timeout(350)
            moved = page.evaluate(strip, name) != still
            check(moved == (motion == 'no-preference'), f'A press sends a wave through it, with reduced motion none: {name}, {motion}, {moved}')
            check(idle(page, 12000) and page.evaluate(strip, name) == still, f'The wave ends and leaves it as it was: {name}, {motion}')
        page.context.close()


# What the closing cloth looks like: a coarse picture of it, to compare
CLOTH = """() => { const canvas = document.querySelector('.wisper-veil canvas'), pen = Object.assign(document.createElement('canvas'), {width: 48, height: 32}).getContext('2d', {willReadFrequently: true});
    pen.drawImage(canvas, 0, 0, 48, 32); return [...pen.getImageData(0, 0, 48, 32).data]; }"""


def ending(browser):
    """The announcement is the last stage before the landscape: as wide as the window, at poster size, and its cloth answers hand, press and finger."""
    changed = lambda one, two: sum(abs(a - b) > 12 for a, b in zip(one, two)) / len(one)
    for lang, path in APPS.items():
        page = visit(browser, path, motion='reduce')
        order = page.locator('main').evaluate("el => [...el.children].slice(-1).concat(el.nextElementSibling).map(part => part.classList[0]).concat([...el.querySelectorAll('.leaf h2')].map(head => head.id))")
        check(order == ['wisper-soon', 'site-footer', 'privacy-title', 'support-title'], f'{lang}: the facts come first, the announcement last, directly before the landscape: {order}')
        boxes = page.locator('.leaf').evaluate_all("els => els.flatMap(el => [el, ...el.querySelectorAll('*')]).filter(el => { const css = getComputedStyle(el); return css.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(css.borderLeftWidth); }).map(el => el.className || el.nodeName)")
        check(not boxes, f'{lang}: privacy and support are ruled rows, no boxes: {boxes}')
        for width, height, least in ((320, 640, 44), (393, 852, 54), (768, 1024, 100), (1024, 768, 90), (1440, 900, 130), (2560, 1300, 200)):
            page.set_viewport_size(dict(width=width, height=height)); page.wait_for_timeout(150)
            stage, foot, head, size, words, wide = page.evaluate("""() => { const box = q => document.querySelector(q).getBoundingClientRect().toJSON(), head = document.querySelector('#soon-title');
                return [box('.wisper-veil'), box('.site-footer'), box('#soon-title'), parseFloat(getComputedStyle(head).fontSize), box('.wisper-soon .wrap'), document.documentElement.scrollWidth]; }""")
            check(stage['x'] == 0 and stage['width'] == page.evaluate('document.documentElement.clientWidth') and wide <= width, f"{lang}: the cloth reaches from edge to edge at {width}: {stage['x']}, {stage['width']}, {wide}")
            check(size >= least and head['right'] <= width and stage['height'] > height * .7, f"{lang}: the headline has poster size at {width}: {size:.0f} px, stage {stage['height']:.0f} px")
            check(stage['bottom'] - foot['top'] > 90 and page.locator('.wisper-availability').bounding_box()['height'] > 90, f"{lang}: the cloth runs out over the landscape at {width}: {stage['bottom'] - foot['top']:.0f}")
        page.context.close()
    for size, touch in (((1440, 900), False), ((393, 852), True)):
        kind, page = f'{size[0]} px', visit(browser, 'wisperpfister/?gl=force', size, touch=touch)
        if woven(page) != 'gl':
            page.context.close()
            break
        until(page, PAINTED)
        page.evaluate("() => { const stage = document.querySelector('.wisper-soon').getBoundingClientRect(); scrollBy({top: stage.top - innerHeight * .8, behavior: 'instant'}); }")
        check(until(page, "document.querySelector('.wisper-veil').matches('.is-solid')") and idle(page, 12000), f'{kind}: the cloth lies there before it is reached, without a frame')
        flat = page.evaluate(CLOTH)
        page.evaluate("document.querySelector('.wisper-soon').scrollIntoView({block: 'start', behavior: 'instant'})"); page.wait_for_timeout(1500)
        check(idle(page, 12000), f'{kind}: at rest the cloth asks for no frame')
        rest, stage = page.evaluate(CLOTH), page.locator('.wisper-veil').bounding_box()
        check(changed(flat, rest) > .1, f'{kind}: the mark has been pushed up through the cloth: {changed(flat, rest):.2f}')
        at = lambda x, y: (stage['x'] + stage['width'] * x, stage['y'] + stage['height'] * y)
        mark, fold = (at(.7, .4), at(.86, .6)) if not touch else (at(.54, .2), at(.8, .3))
        if not touch:
            page.mouse.move(*fold, steps=6); page.wait_for_timeout(500)
            check(changed(rest, page.evaluate(CLOTH)) > .02, f'{kind}: a hand lifts the folds: {changed(rest, page.evaluate(CLOTH)):.3f}')
            check(idle(page, 12000), f'{kind}: a resting hand costs nothing')
            page.mouse.move(*mark, steps=6); page.wait_for_timeout(300); page.mouse.down(); page.wait_for_timeout(200)
            check(changed(rest, page.evaluate(CLOTH)) > .08, f'{kind}: a press lifts the mark: {changed(rest, page.evaluate(CLOTH)):.3f}')
            page.mouse.up(); page.mouse.move(stage['width'] / 2, 30)
        elif args.browser == 'chromium':
            finger, before = page.context.new_cdp_session(page), page.evaluate('scrollY')
            send = lambda name, *points: finger.send('Input.dispatchTouchEvent', dict(type=name, touchPoints=[dict(x=x, y=y) for x, y in points]))
            send('touchStart', fold)
            for step in range(1, 9):
                send('touchMove', (fold[0] - 24 * step, fold[1])); page.wait_for_timeout(16)
            page.wait_for_timeout(150); pulled = page.evaluate(CLOTH); send('touchEnd')
            check(changed(rest, pulled) > .05 and page.evaluate('scrollY') == before, f'{kind}: a finger pulls the folds aside: {changed(rest, pulled):.3f}')
        page.wait_for_timeout(1200)
        check(idle(page, 12000) and page.evaluate(CLOTH) == rest, f'{kind}: let go, it lies exactly as before')
        if touch and args.browser == 'chromium':
            send('touchStart', fold)
            for step in range(1, 9):
                send('touchMove', (fold[0], fold[1] - 24 * step)); page.wait_for_timeout(16)
            send('touchEnd'); page.wait_for_timeout(300)
            check(page.evaluate('scrollY') > before + 80, f'{kind}: a finger that moves up scrolls the page')
        seen = page.evaluate("() => { const {theme} = document.documentElement.dataset; let after; const look = " + CLOTH + "; document.addEventListener('themechange', () => { after = look(); }, {once: true}); document.querySelector('.theme-toggle').click(); return new Promise(done => setTimeout(() => done(after), 1500)); }")
        check(changed(rest, seen) > .3, f'{kind}: the cloth has its new colours at the very moment the theme changes')
        page.evaluate("scrollTo({top: 0, behavior: 'instant'})"); page.wait_for_timeout(900)
        check(idle(page, 12000), f'{kind}: out of sight nothing moves')
        page.context.close()
    # Without WebGL or script a print of the same cloth lies there
    for width, options in ((1440, {}), (393, {}), (768, dict(java_script_enabled=False))):
        context = browser.new_context(viewport=dict(width=width, height=900), locale='de-CH', **options)
        page, prints = context.new_page(), []
        page.on('response', lambda response: prints.append(response.status) if '/seide-' in response.url else None)
        page.goto(BASE + 'wisperpfister/?gl=off'); page.wait_for_timeout(400)
        page.locator('#soon-title').scroll_into_view_if_needed(); page.wait_for_timeout(600)
        check(prints == [200] and 'seide-' in page.locator('.wisper-veil').evaluate('el => getComputedStyle(el).backgroundImage') and page.locator('.wisper-veil canvas').count() == 0, f'Without WebGL or script the cloth is printed at {width}: {prints}')
        context.close()


def slow(browser):
    """A phone that saves power draws fewer frames: the wave must keep its speed. The test turns the clock itself."""
    context = browser.new_context(viewport=dict(width=1440, height=900))
    context.add_init_script("""(() => { let clock = 0, due = []; performance.now = () => clock; window.requestAnimationFrame = fn => due.push(fn);
        window.turn = ms => { clock += ms; const now = due; due = []; now.forEach(fn => fn(clock)); }; })()""")
    page = context.new_page(); page.goto(BASE + 'wisperpfister/?gl=force')
    if woven(page) == 'gl':
        until(page, PAINTED)
        ways = page.evaluate("""() => { const picture = document.querySelector('.platform-icon'), {cap} = picture.querySelector('.keycap');
            return [16, 33, 50].map(ms => { picture.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
                const from = cap.waves[0].at; for (let i = 0; i < 6; i++) turn(ms); return (cap.waves[0].at - from) / (6 * ms) * 1000; }); }""")
        check(all(abs(way - 5.2) < .1 for way in ways), f'The wave runs at 5.2 a second with 60, 30 and 20 frames: {ways}')
    context.close()


def pulses(browser):
    """One contact is one pulse, although a press also enters and focuses the link."""
    for touch in (False, True):
        page = visit(browser, '', (393, 852) if touch else (1440, 900), touch=touch)
        page.evaluate("""() => { const silk = document.querySelector('.app-teaser .sound-silk').silk, say = silk.say; window.said_ = 0;
            silk.say = loud => { window.said_++; say(loud); }; document.querySelector('.app-teaser').addEventListener('click', event => event.preventDefault()); }""")
        page.evaluate("document.querySelector('#apps').scrollIntoView({behavior: 'instant'})"); page.wait_for_timeout(900)  # the stage lies below the one before until its chapter is reached
        box = page.locator('.app-teaser .app-art').bounding_box(); x, y = box['x'] + box['width'] * .3, box['y'] + box['height'] * .6
        if not touch:
            page.mouse.move(x, y); page.wait_for_timeout(500)
        before = page.evaluate('said_')
        if touch:
            page.touchscreen.tap(x, y)
        else:
            page.mouse.down(); page.wait_for_timeout(60); page.mouse.up()
        page.wait_for_timeout(500)
        count = page.evaluate('said_') - before
        check(count == 1, f"A {'tap' if touch else 'press'} on the teaser sends one pulse: {count}")
        page.context.close()


def teaser(browser):
    """motion:10: the home picture answers pointer and press, stays a link and comes to rest."""
    page = visit(browser, '?gl=force')  # without WebGL its photograph stays there: lab_review.py
    page.mouse.move(5, 5)
    art = page.locator('.app-teaser .app-art')
    page.evaluate("document.querySelector('#apps').scrollIntoView({behavior: 'instant'})")
    page.locator('.app-teaser .sound-silk canvas').wait_for()
    check(page.locator('.app-teaser .sound-silk canvas').count() == 1 and idle(page, 8000), 'The home teaser shows the silk and comes to rest')
    box = art.bounding_box()
    strip = dict(x=box['x'] + 4, y=box['y'] + box['height'] * .35, width=box['width'] * .3, height=box['height'] * .3)  # left of the keycap
    shots = []
    for height in (.5, .3):  # both on the picture, so its hover effect is the same
        page.mouse.move(box['x'] + box['width'] * .2, box['y'] + box['height'] * height); page.wait_for_timeout(300)
        check(idle(page, 6000), 'With the pointer resting on the picture it comes to rest')
        shots.append(page.screenshot(clip=strip))
    check(shots[0] != shots[1], 'The silk gives way to the pointer on the home page')
    page.mouse.down(); page.wait_for_timeout(80); page.mouse.up()
    page.wait_for_url('**/wisperpfister/', timeout=4000)
    check(page.locator('h1').inner_text() == 'Sprechen. Fertig.', 'A press on the teaser still opens the page')
    page.context.close()


def run(test):
    """One flow in its own browser: they run side by side."""
    global passed
    passed = 0; failures.clear(); errors.clear()
    with sync_playwright() as p:
        browser = getattr(p, args.browser).launch(args=['--enable-unsafe-swiftshader'] if args.browser == 'chromium' else [])
        try:
            test(browser)
        except Exception as error:  # noqa: BLE001 - one broken flow must not hide the others
            check(False, f'{test.__name__}: {str(error).splitlines()[0]}')
            with suppress(Error):
                browser.contexts[-1].pages[-1].screenshot(path=args.output / f'{test.__name__}.png')
        browser.close()
    for error in dict.fromkeys(errors):
        check(False, f'Page error: {error}')
    return passed, len(failures)


TESTS = [silk, ending, cards, sentence, hold_key, tap, phone, hold_command, teaser, first, width, calm, pulses, slow, thumb, texts, stable]  # the longest first
if __name__ == '__main__':
    chosen = [test for test in TESTS if not args.only or test.__name__ in args.only.split(',')]
    with ProcessPoolExecutor(3) as pool:
        results = list(pool.map(run, chosen))
    good, bad = (sum(column) for column in zip(*results))
    print(f'Wisper review ({args.browser}): {good} checks passed, {bad} failed')
    sys.exit(bool(bad))
