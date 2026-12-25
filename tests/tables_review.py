"""The five game tables, the key rack and the teaser on the home page: stills, start, throws, gestures, looks, rest, lost context and every way out.

The engine never runs on a software renderer. Without a GPU only the checks of the still pictures run.
"""
import argparse
import base64
import os
import re
import sys
import time
import traceback
from pathlib import Path

from playwright.sync_api import sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--browser', choices=['chromium', 'firefox', 'webkit'], default='chromium')
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/tables'))
parser.add_argument('--only', default='', help='regular expression for the names of the checks')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'
DE, EN, HOME, HOME_EN = 'spielchischte/', 'en/spielchischte/', '', 'en/'
NAMES = ['muehle', 'schach', 'wuerfel', 'billard', 'solitaer']
CHECKS = []
# The two pictures of the home page: the print of the posters on upright windows up to 900 px and the one of the stages
SHAPES, STAGE = dict.fromkeys(('schluessel', 'kiste'), (1080, 1200)), (2000, 1144)
PRINTS = NAMES + [f'{n}-hoch' for n in [*NAMES, *SHAPES]] + ['wuerfel-breit']
# Where the longest line of a text really ends
TEXT_EDGE = '(s) => { const range = document.createRange(); range.selectNodeContents(document.querySelector(s)); return Math.max(...[...range.getClientRects()].map((r) => r.right)); }'

# Counts frames, waits for n frames of the display itself, keeps the engine's context at hand and lets a check hide the tab.
SPY = """
window.frames_ = 0;
const raf = window.requestAnimationFrame;
window.requestAnimationFrame = (run) => raf((now) => { window.frames_++; run(now); });
window.ticks_ = (n) => new Promise((done) => { const step = () => (n-- > 0 ? raf(step) : done()); step(); });
const get = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
  const context = get.call(this, kind, ...more);
  if (kind === 'webgl2' && more[0]?.alpha === false) window.engine_ = context; // the tables, not the puzzle above them: which of the two starts first depends on where the page stands
  return context;
};
let hidden = false;
Object.defineProperty(document, 'hidden', {get: () => hidden});
window.hide_ = (value) => { hidden = value; document.dispatchEvent(new Event('visibilitychange')); };
"""
# A picture on 40 by 25 pixels: the still, the live canvas or a fresh print of the engine, halved step by step so that nothing flickers
SMALL = """(source) => {
  for (let width = 640; width >= 40; width /= 2) {
    const next = document.createElement('canvas');
    next.width = width; next.height = width / 1.6;
    next.getContext('2d', {willReadFrequently: true}).drawImage(source, 0, 0, next.width, next.height);
    source = next;
  }
  return [...source.getContext('2d').getImageData(0, 0, 40, 25).data].filter((v, i) => i % 4 < 3);
}"""
# The largest step of any colour from the left edge of a screenshot to its right one, over all rows
STEP = """async (png) => {
  const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))])), {width, height} = image;
  const pen = new OffscreenCanvas(width, height).getContext('2d');
  pen.drawImage(image, 0, 0);
  const {data} = pen.getImageData(0, 0, width, height);
  return Math.max(...Array.from({length: height * 4}, (_, i) => Math.abs(data[(i >> 2) * width * 4 + i % 4] - data[((i >> 2) * width + width - 1) * 4 + i % 4])));
}"""
# A graphics card that needs 25 ms for whatever it is asked. The engine draws off the page, the hero of the home page does not count.
SLOW = SPY + """
window.fences_ = [];
const {fenceSync, clientWaitSync} = WebGL2RenderingContext.prototype, since = new WeakMap();
Object.assign(WebGL2RenderingContext.prototype, {
  fenceSync(...a) { const sync = fenceSync.apply(this, a); since.set(sync, performance.now()); if (!this.canvas.isConnected && Tables.stats.state === 'live') fences_.push(performance.now()); return sync; }, // not those that open the studio
  clientWaitSync(sync, ...a) { return performance.now() - since.get(sync) < 25 ? this.TIMEOUT_EXPIRED : clientWaitSync.call(this, sync, ...a); },
});
"""
ROW = '.kiste-games{display:grid;grid:auto/auto-flow 82vw;overflow-x:auto;scroll-snap-type:x mandatory}.kiste-game{scroll-snap-align:start}'


def check(run):
    CHECKS.append(run)
    return run


class Site:
    """Opens pages in fresh contexts and collects what goes wrong in them."""
    def __init__(self, browser):
        self.browser, self.contexts, self.errors = browser, [], []

    def open(self, path=DE, size=(1280, 900), script=SPY, **options):
        context = self.browser.new_context(viewport={'width': size[0], 'height': size[1]}, locale='de-CH', **options)
        self.contexts.append(context)
        if script:
            context.add_init_script(script)
        page = context.new_page()
        page.set_default_timeout(15000 * PATIENCE)
        page.asked = []
        page.on('request', lambda r: page.asked.append(r.url))
        # On a busy machine the browser skips the transition between two pages; that belongs to transitions.js
        page.on('pageerror', lambda e: 'Transition was skipped' in str(e) or self.errors.append(f'{path}: {e}'))
        page.on('console', lambda m: m.type == 'error' and self.errors.append(f'{path}: {m.text}'))
        page.on('requestfailed', lambda r: self.errors.append(f'{path}: {r.url}'))
        page.goto(base + path)
        return page

    def phone(self, path=DE, **options):
        mobile = {} if args.browser == 'firefox' else {'is_mobile': True}
        return self.open(path, (393, 852), has_touch=True, device_scale_factor=3, **mobile, **options)

    def close(self):
        for context in self.contexts:
            context.close()
        self.contexts = []


def engines(page):
    return sum('/tables.js' in url for url in page.asked)


def show(page, name, block='center'):
    page.locator(f'[data-table={name}]').evaluate("(el, block) => el.scrollIntoView({block, inline: 'start', behavior: 'instant'})", block)


def live(page, *names):
    page.wait_for_function('(names) => names.every((n) => globalThis.Tables?.stats.tables[n]?.live)', arg=list(names))


def state(page, name):
    return page.evaluate('(n) => Tables.stats.tables[n]', name)


def played(page, name, acts=1):
    page.wait_for_function('([n, acts]) => { const t = globalThis.Tables?.stats.tables[n]; return t && t.acts >= acts && !t.moving; }', arg=[name, acts])


def settle(page, count='Tables.stats.frames', quiet=200, tries=50):
    """Wait until the tables rest, or with 'frames_' the whole page, while the display goes on: on a busy machine it may stand still for longer than that."""
    for _ in range(tries):
        before = page.evaluate(count)
        page.wait_for_timeout(quiet)
        page.evaluate('ticks_(6)')
        if page.evaluate(count) == before:
            return
    raise AssertionError(f'never comes to rest: {count}')


def picture(page, name, kind='canvas'):
    return page.locator(f'[data-table={name}] {kind}').evaluate(SMALL)


def apart(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


def mean(pixels):
    return [sum(pixels[c::3]) / (len(pixels) / 3) for c in range(3)]


def flick(page, name):
    """A throw with the mouse, from script so that the pointer leans nothing."""
    page.locator(f'[data-table={name}]').evaluate("""(el) => {
      const box = el.getBoundingClientRect(), at = (type, dx) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, isPrimary: true, pointerId: 7, clientX: box.left + 200 + dx, clientY: box.top + 100}));
      at('pointerdown', 0); at('pointermove', -40); at('pointermove', -80); at('pointerup', -90);
    }""")


def press(page, name):
    button = page.locator(f'[data-table={name}] .game-move')
    button.wait_for()
    button.focus()
    page.keyboard.press('Enter')


# --- Without the engine

@check
def five_different_pictures(site):
    """Every still is there without JavaScript, light, decorative and unmistakable; both languages show the same."""
    prints = {}
    for path, names in ((DE, NAMES), (EN, NAMES)):
        page = site.open(path, script=None, java_script_enabled=False)
        found = [el.get_attribute('data-table') for el in page.locator('[data-table]').all()]
        assert found == [*names, 'kiste'], f'{path}: {found}' # the page ends on the tray of the home page
        for name in names:
            image = page.locator(f'[data-table={name}] img')
            image.scroll_into_view_if_needed()
            assert [image.get_attribute(k) for k in ('alt', 'width', 'height', 'loading')] == ['', '1200', '750', 'lazy'], (path, name)
            wide = 1914 if name == 'wuerfel' else 1200  # the dice lie on a stage over the whole window
            assert image.evaluate('(el) => el.decode().then(() => el.naturalWidth)') == wide, (path, name)
            box = image.bounding_box()
            assert box['width'] > 250 and box['height'] > 140, (path, name, box)
            prints[path, name] = image.evaluate(SMALL)
        assert not any(b.is_visible() for b in page.locator('.game-move').all()), 'a button without a function is visible'
        page.context.close()
    for i, a in enumerate(NAMES):
        assert prints[DE, a] == prints[EN, a], a
        for b in NAMES[:i]:
            assert apart(prints[DE, a], prints[DE, b]) > 12, f'{a} and {b} look alike'
    # On a phone every table fills the width: upright photographs through the same lens
    page = site.phone(DE, script=None, java_script_enabled=False)
    for name in NAMES:
        image = page.locator(f'[data-table={name}] img')
        image.scroll_into_view_if_needed()
        assert image.evaluate('(el) => el.decode().then(() => [el.naturalWidth, el.naturalHeight])') == [900, 974], name
        assert 'tisch-%s-hoch.' % name in image.evaluate('(el) => el.currentSrc'), name
    page = site.open(HOME, script=None, java_script_enabled=False)
    for name in PRINTS:
        for kind in ('avif', 'webp')[name == 'wuerfel':]:  # the small print of the dice is only the fallback of the wide one
            size = len(page.request.get(f'{base}assets/tisch-{name}.{kind}').body())
            assert 8000 < size < (84000 if name == 'wuerfel-breit' else 48000), (name, kind, size)
    assert page.locator('.app-art .tile, .app-art .app-icon').count() == 0


@check
def rack_and_tray_have_two_prints(site):
    """On the home page both pictures have the shape of a poster on upright windows up to 900 px, and that of a stage on all others."""
    for path in (HOME, HOME_EN):
        page = site.open(path, script=None, java_script_enabled=False)
        assert [el.get_attribute('data-table') for el in page.locator('[data-table]').all()] == list(SHAPES), path
        for name, shape in SHAPES.items():
            image = page.locator(f'[data-table={name}] img')
            assert [image.get_attribute(k) for k in ('alt', 'width', 'height', 'loading')] == ['', *map(str, shape), 'lazy'], (path, name)
            for width, height, due in ((1280, 900, STAGE), (901, 900, STAGE), (900, 900, shape), (393, 852, shape), (844, 390, STAGE)):
                page.set_viewport_size({'width': width, 'height': height})
                image.scroll_into_view_if_needed()
                size = image.evaluate('async (el) => { await el.decode(); return [el.naturalWidth, el.naturalHeight, ...[...el.parentElement.querySelectorAll("source[media]")].flatMap((s) => [s.width, s.height])]; }')
                assert size == [*due, *STAGE, *STAGE], (path, name, width, height, size)
        assert not any(b.is_visible() for b in page.locator('.game-move').all()), 'a button without a function is visible'
        page.context.close()
    page = site.open(DE)
    for name, shape in [(f'{name}-hoch', shape) for name, shape in SHAPES.items()] + [(f'{name}-breit', STAGE) for name in SHAPES]:
        for kind in ('avif', 'webp'):
            size = len(page.request.get(f'{base}assets/tisch-{name}.{kind}').body())
            assert 8000 < size < (84000 if shape == STAGE else 48000), (name, kind, size)
    show(page, 'schach')
    page.wait_for_function('globalThis.Tables')
    for name in SHAPES:
        shot, still = page.evaluate(f"""async (name) => {{
          const small = {SMALL}, image = new Image();
          image.src = `../assets/tisch-${{name}}-breit.webp`;
          await image.decode();
          return [small(await Tables.still(name, {{w: image.naturalWidth, h: image.naturalHeight}})), small(image)];
        }}""", name)
        assert apart(shot, still) < 4, f'the stage {name} looks different: make its print again with Tables.still'


@check
def nothing_loads_early(site):
    page = site.open(HOME, size=(1280, 700))
    page.wait_for_timeout(500)
    assert engines(page) == 0, 'the engine loads although the picture is far away'
    show(page, 'kiste')
    page.wait_for_function('globalThis.Tables')
    assert engines(page) == 1
    # Asked for calm or on a data plan nothing starts by itself, but the buttons are there.
    for options, script in ((dict(reduced_motion='reduce'), SPY), ({}, SPY + "Object.defineProperty(navigator, 'connection', {value: {saveData: true}});")):
        page = site.open(DE, script=script, **options)
        show(page, 'wuerfel')
        page.wait_for_timeout(500)
        assert engines(page) == 0 and page.locator('.game-art canvas').count() == 0
        for button in page.locator('.game-move').all():
            assert button.is_visible()
    # The engine never arrives: no button stays without a function.
    page = site.open(DE, reduced_motion='reduce')
    page.route('**/tables.js*', lambda r: r.abort())
    press(page, 'wuerfel')
    page.locator('.game-move').first.wait_for(state='hidden')
    assert not any(b.is_visible() for b in page.locator('.game-move').all())
    site.errors.clear()


@check
def switched_off(site):
    for path in (DE, HOME):
        page = site.open(path + '?gl=off')
        page.locator('[data-table]').first.scroll_into_view_if_needed()
        page.wait_for_function("globalThis.Tables?.stats.state === 'off'")
        page.wait_for_timeout(200)
        assert page.locator('[data-table] canvas').count() == 0 and page.locator('[data-table] img').first.is_visible()
        assert not any(b.is_visible() for b in page.locator('.game-move').all())
    # No WebGL 2 at all
    for path, name in ((DE, 'muehle'), (HOME, 'schluessel')):
        page = site.open(path, script=SPY + 'delete window.WebGL2RenderingContext;')
        show(page, name)
        page.wait_for_timeout(300)
        assert engines(page) == 0 and page.locator(f'[data-table={name}] img').is_visible()
        assert not any(b.is_visible() for b in page.locator('.game-move').all())


@check
def the_rack_is_a_stage(site):
    """Upright windows up to 900 px: a poster, the picture from edge to edge above the words, which stand in its dark ground. On a phone lying on its side the words hang below the rail beside the keys.
    From 901 px the picture fills the window, the words lie in its calm left part, and the form comes over its lower edge.
    Where the page edge moves in, the picture moves aside and leaves the words their room."""
    edges = """() => ['.story-stage', '[data-table=schluessel]', '.story-copy .eyebrow', '.story-copy .button', '.story-form', '.story-copy'].map((s) => {
      const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.right, b.top, b.bottom]; })"""
    for path in (HOME, HOME_EN):
        page = site.open(path, script=None, reduced_motion='reduce')
        for width, height in ((320, 640), (393, 852), (700, 900), (900, 900), (844, 390), (667, 375), (901, 700), (1024, 768), (1101, 640), (1280, 640), (1280, 900), (1440, 900), (1680, 1050), (1920, 1080), (3440, 1440)):
            page.set_viewport_size({'width': width, 'height': height})
            stage, picture, label, button, form, copy = page.evaluate(edges)
            where, wide, tall, aside, roof = (path, width, height), width > 900, picture[3] - picture[2], picture[0], 76 * (width > 1100) # the wall goes on behind the header
            assert abs(stage[0]) < 1 and abs(stage[1] - width) < 1 and picture[1] > width - 1 and abs(picture[1] - aside - width) < 1, (where, 'edge to edge', stage, picture)
            if wide:
                assert abs(tall - min(.574 * width, max(560, height - 76))) < 1.5 and abs(stage[2] + roof - picture[2]) < 1 and stage[3] == picture[3] and 0 <= aside < .15 * width, (where, 'shape', stage, picture)
                # The first key begins at 40 % of the picture with its tag and at 46 % with its bit.
                assert page.evaluate(TEXT_EDGE, '.story-copy h2') < aside + .405 * width and page.evaluate(TEXT_EDGE, '.story-copy p:last-of-type') < aside + .455 * width, (where, 'words beside the keys')
                assert label[2] > picture[2] + .15 * tall and button[3] < form[2] - 8, (where, 'words', label, button, form, copy)
                assert 43 < picture[3] - form[2] < 93, (where, 'form on the stage', picture, form)
            elif width > height:
                assert not aside and abs(width / tall - 1.748) < .01 and picture[2] < stage[2], (where, 'shape', stage, picture)
                assert page.evaluate(TEXT_EDGE, '.story-copy p:last-of-type') < .55 * width and label[2] > picture[2] + .12 * width, (where, 'words below the rail, beside the keys', picture, label)
                assert button[3] < stage[3] <= form[2] - 16, (where, 'words, form', stage, button, form)
            else:
                assert not aside and picture[2] == stage[2] and .55 * width < tall <= 1.57 * width, (where, 'shape', stage, picture)
                assert label[2] - 24 < picture[3] < button[3] < stage[3] < form[2] <= stage[3] + 60, (where, 'picture, words, form', picture, label, button, form)
                assert abs(stage[3] - stage[2] - max(500, height - page.evaluate("document.querySelector('.site-header').offsetHeight"))) < 1.5, (where, 'one window high', stage)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), where
            if aside:  # the wall goes on beside the picture, nobody sees where one ends
                page.evaluate("async () => { scrollBy({top: document.querySelector('.story-stage').getBoundingClientRect().top - 76, behavior: 'instant'}); await document.querySelector('[data-table=schluessel] img').decode(); }")
                top = page.evaluate(edges)[0][2]
                strip = page.screenshot(clip={'x': round(aside) - 4, 'y': top, 'width': 8, 'height': min(height, form[2] - stage[2]) - top})
                seam = page.evaluate(STEP, base64.b64encode(strip).decode())
                assert seam < 6, (where, 'seam', seam)


# --- With the engine

@check
def every_table_plays_once(site):
    tall, low = site.open(DE, size=(1280, 1800), device_scale_factor=2), site.open(DE, size=(1280, 760))
    show(tall, 'wuerfel')

    # Meanwhile in the low window: developed before anybody looks, the dice wait outside of the picture and are the first to come.
    live(low, *NAMES)
    low.wait_for_function('Tables.stats.tables.wuerfel.away')
    assert [state(low, n)['acts'] for n in NAMES] == [0] * 5
    show(low, 'wuerfel')
    low.wait_for_function('Object.values(Tables.stats.tables).some((t) => t.acts)')
    assert state(low, 'wuerfel')['acts'] == 1
    played(low, 'wuerfel')

    # All five in view: a table that is not developed yet waits until the others are done.
    for name in NAMES:
        played(tall, name)
    settle(tall, 'frames_')
    frames = tall.evaluate('frames_')
    tall.wait_for_timeout(700)
    assert tall.evaluate('frames_') == frames, 'frames at rest'
    for name in NAMES:
        t = state(tall, name)
        assert t['acts'] == 1 and not t['away'], (name, t)
        w, h, x, y = tall.locator(f'[data-table={name}] canvas').evaluate('(c) => [c.width, c.height, c.clientWidth, c.clientHeight]')
        k = min(2, ((2.4e6 if x > 1000 else 1.15e6) / (x * y)) ** .5)  # a stage over the whole window has a cap of pixels
        assert abs(w - x * k) <= 2 and abs(h - y * k) <= 2, (name, w, h, x, y)
        assert max(picture(tall, name)) - min(picture(tall, name)) > 90, f'{name} is empty'
    tall.screenshot(path=args.output / f'tables-{args.browser}.png', scale='css')
    # Away and back: nothing starts again.
    tall.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    tall.wait_for_timeout(300)
    show(tall, 'wuerfel')
    tall.wait_for_timeout(900)
    settle(tall, 'frames_')
    assert [state(tall, n)['acts'] for n in NAMES] == [1] * 5


@check
def stills_match_the_engine(site):
    """The first live frame takes the place of the still without a jump."""
    page = site.open(DE + '?gl=still')
    show(page, 'muehle')
    page.wait_for_function('globalThis.Tables')
    for name in PRINTS:
        shot, still = page.evaluate(f"""async (name) => {{
          const small = {SMALL}, image = new Image();
          image.src = `../assets/tisch-${{name}}.webp`;
          await image.decode();
          return [small(await Tables.still(name.split('-')[0], {{w: image.naturalWidth, h: image.naturalHeight}})), small(image)];
        }}""", name)
        assert apart(shot, still) < 1.5, (name, apart(shot, still))
    # The same on the page: photograph and scene show the same camera in every window
    for size in ((768, 1024), (1101, 640), (1440, 900), (2560, 1300), (393, 852)):
        view = site.open(DE + '?gl=still', size)
        for name in ('wuerfel', 'schach'):
            show(view, name)
            live(view, name)
            settle(view)
            photo, scene = view.locator(f'[data-table={name}]').evaluate(f"""async (el) => {{
              const small = {SMALL}, image = el.querySelector('img'), scene = el.querySelector('canvas'), cut = document.createElement('canvas');
              await image.decode();
              cut.width = scene.width; cut.height = scene.height; // object-fit: cover
              const k = Math.max(cut.width / image.naturalWidth, cut.height / image.naturalHeight), w = image.naturalWidth * k, h = image.naturalHeight * k;
              cut.getContext('2d').drawImage(image, (cut.width - w) / 2, (cut.height - h) / 2, w, h);
              return [small(cut), small(scene)];
            }}""")
            assert apart(photo, scene) < 3, ('a jump when the scene takes over', size, name, apart(photo, scene))
        view.context.close()
    # All pictures share one film. A larger one before leaves nothing at the edge of a smaller one.
    stain = page.evaluate("""async () => {
      // Multiples of 64: every reduction of the film falls on the same pixels
      const print = async (name, w, h, dress) => {
        await Tables.still(name, {w, h, dress, samples: 1});
        return (await Tables.still('wuerfel', {w: 384, h: 256, samples: 8})).getContext('2d').getImageData(0, 0, 384, 256).data;
      }, before = await print('wuerfel', 1280, 768), after = await print('billard', 1536, 960, 'acrylic');
      return before.reduce((most, v, i) => Math.max(most, Math.abs(v - after[i])), 0);
    }""")
    assert stain <= 1, f'a stain of {stain} from another table'


@check
def photograph_and_live_scene_agree(site):
    """Where the live picture takes over from the photograph on the home page, nothing jumps: both show the same cut in every window."""
    page = site.open(HOME + '?gl=still')
    for width, height in ((1440, 900), (1920, 1080), (1024, 768), (900, 1000), (700, 900), (393, 852), (393, 660), (844, 390)):
        page.set_viewport_size({'width': width, 'height': height})
        page.evaluate('ticks_(3)')  # the page first brings back what was in view: transitions.js
        for name in SHAPES:
            show(page, name)
            live(page, name)
            settle(page)
            shot, still = page.locator(f'[data-table={name}]').evaluate(f"""async (el) => {{
              const small = {SMALL}, image = el.querySelector('img'), canvas = el.querySelector('canvas'), [box, cut] = [0, 0].map(() => document.createElement('canvas'));
              await image.decode();
              // The live picture of the wide tray reaches beyond its box, above and below: only the box counts
              const {{width}} = canvas, height = Math.round(width * el.clientHeight / el.clientWidth);
              Object.assign(box, {{width, height}}).getContext('2d').drawImage(canvas, 0, (height - canvas.height) / 2);
              const k = Math.max(width / image.naturalWidth, height / image.naturalHeight), w = image.naturalWidth * k, h = image.naturalHeight * k;
              const [x, y] = getComputedStyle(image).objectPosition.split(' ').map((share) => parseFloat(share) / 100);
              Object.assign(cut, {{width, height}}).getContext('2d').drawImage(image, (width - w) * x, (height - h) * y, w, h);
              return [small(box), small(cut)];
            }}""")
            assert apart(shot, still) < 2.2, (name, width, height, apart(shot, still))


@check
def the_lamp_is_on_when_the_tray_comes(site):
    """Between the violet stage and the wooden one the light never goes out: the wood behind the tray is lit up to the upper edge of the sheet, by the
    print as well. The live lamp comes from the left, ahead of the tray, and stands still where the photograph was taken."""
    glow = """async (png) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))])), {width, height} = image, pen = new OffscreenCanvas(width, height).getContext('2d');
      pen.drawImage(image, 0, 0);
      const {data} = pen.getImageData(0, 0, width, height), light = (x, y) => { const i = (y * width + x) * 4; return .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]; };
      const mean = (x0, x1, y0, y1) => { let sum = 0, n = 0; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 4) { sum += light(x, y); n++; } return sum / n; };
      const columns = Array.from({length: 24}, (_, i) => mean(i * width / 24 | 0, (i + 1) * width / 24 | 0, 0, height)), all = columns.reduce((a, b) => a + b);
      return {mean: mean(0, width, 0, height), rows: Math.min(...Array.from({length: height >> 3}, (_, i) => mean(0, width, i * 8, i * 8 + 8))), middle: columns.reduce((sum, v, i) => sum + v * (i + .5) / 24, 0) / all};
    }"""
    for path, size in ((HOME, (1440, 900)), (HOME, (1366, 1024)), (HOME + '?gl=off', (1440, 900))):
        page = site.open(path, size=size)
        slab = page.locator('.app-slab')
        slab.scroll_into_view_if_needed()
        if 'gl' not in path:
            live(page, 'kiste')
            played(page, 'kiste')
        page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
        home, seen = page.evaluate("document.querySelector('.app-slab').getBoundingClientRect().top"), []
        for top in (size[1] - 200, size[1] - 420, 330):
            page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", home - top)
            page.wait_for_timeout(300)
            settle(page) if 'gl' not in path else page.wait_for_timeout(300)
            assert abs(slab.bounding_box()['y'] - top) < 1, (path, size, top)
            seen.append(page.evaluate(glow, base64.b64encode(page.screenshot(clip={'x': 0, 'y': top + 1, 'width': size[0], 'height': min(280, size[1] - top) - 1 if top > 330 else 200})).decode()))
        assert all(s['rows'] > 14 for s in seen) and 28 < seen[2]['mean'] < 60, ('dark wood', path, size, seen)
        if 'gl' not in path:
            assert seen[0]['middle'] < seen[2]['middle'] - .03, ('the light comes from the left', size, seen)
            # Seen from afar, left and reached in one jump: the lamp hangs in its place at once
            page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", home - size[1] + 40)
            settle(page)
            page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
            page.wait_for_timeout(300)
            page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", home)
            page.wait_for_timeout(120)
            strip = {'x': 0, 'y': 130, 'width': size[0], 'height': 100}
            early = page.evaluate(glow, base64.b64encode(page.screenshot(clip=strip)).decode())['mean']
            settle(page)
            late = page.evaluate(glow, base64.b64encode(page.screenshot(clip=strip)).decode())['mean']
            assert late > 30 and abs(late - early) < 2, ('the lamp after a jump', size, early, late)
        page.context.close()


@check
def the_camera_walks_with_the_scroll(site):
    """The tray of the home page holds still until the next stage covers it. Meanwhile every scroll leads the camera around it, and in the middle of the hold it stands where the photograph was taken."""
    page = site.open(HOME, size=(1440, 900))
    views = []
    for part in (1.1, 1.6, 1.1, .6):
        page.evaluate("part => scrollBy({top: document.querySelector('#baseline').getBoundingClientRect().top - innerHeight * part, behavior: 'instant'})", part)
        live(page, 'kiste')
        played(page, 'kiste')
        settle(page)
        views.append(page.evaluate('Tables.stats.tables.kiste.corners().flat()'))
    straight, before, again, after = views
    move = lambda view: max(abs(a - b) for a, b in zip(view, straight))
    assert move(again) < .002 and min(move(before), move(after)) > .02, ('walk', move(before), move(again), move(after), page.evaluate('Tables.stats.tables.kiste.cost'))
    assert (before[0] - straight[0]) * (after[0] - straight[0]) < 0, ('to one side and on to the other', before[0], straight[0], after[0])


@check
def buttons_play(site):
    first = {DE: ['Mühle schliessen', 'Schachmatt setzen', 'Würfel werfen', 'Anstossen', 'Kugel springen lassen'],
             EN: ['Close the mill', 'Give checkmate', 'Roll the dice', 'Break the rack', 'Jump a marble']}
    for path, labels in first.items():
        page = site.phone(path, reduced_motion='reduce')
        buttons = page.locator('.game-move')
        assert buttons.all_text_contents() == labels, buttons.all_text_contents()
        for button in buttons.all():
            box = button.bounding_box()
            assert box['height'] >= 44 and box['width'] >= 44, box
        press(page, 'wuerfel')
        note = page.locator('[data-table=wuerfel]').locator('xpath=..').locator('[role=status]')
        page.wait_for_function("() => document.querySelector('.kiste-game [role=status]').textContent")
        words = {DE: 'Gewürfelt: ', EN: 'You rolled '}[path]
        assert re.fullmatch(words + r'[1-6](, [1-6]){4}', note.text_content()), note.text_content()
        if path == EN:
            continue
        # Reduced motion: straight to the result, one press is one act
        live(page, 'wuerfel')
        assert engines(page) == 1 and state(page, 'wuerfel')['acts'] == 1
        for name, label, again in (('schach', labels[1], 'Neu aufstellen'), ('billard', labels[3], 'Neu aufbauen')):
            show(page, name)
            live(page, name)
            settle(page)
            still = picture(page, name)
            press(page, name)
            assert not state(page, name)['moving']
            settle(page)
            assert page.locator(f'[data-table={name}] .game-move').text_content() == again
            assert apart(picture(page, name), still) > 2.5, name
            press(page, name)
            settle(page)
            assert page.locator(f'[data-table={name}] .game-move').text_content() == label
            assert apart(picture(page, name), still) < 1.2, (name, apart(picture(page, name), still))


@check
def fair_dice(site):
    page = site.open(DE + '?gl=still')
    show(page, 'wuerfel')
    page.wait_for_function('globalThis.Tables')
    count = page.evaluate('Tables.odds(300)')
    assert sum(count) == 1500
    assert sum((c - 250) ** 2 / 250 for c in count) < 27, count


@check
def mouse_throws_and_clicks_lead_on(site):
    page = site.open(HOME + '?gl=still')
    show(page, 'kiste')
    live(page, 'kiste')
    settle(page)
    box = page.locator('[data-table=kiste]').bounding_box()
    x, y = box['x'] + box['width'] * .3, box['y'] + box['height'] * .6  # on the tray, away from the words
    before = picture(page, 'kiste')
    page.mouse.move(x, y)
    page.mouse.down()
    for i in range(1, 7):
        page.mouse.move(x + i * 18, y - i * 5)
    page.mouse.up()
    page.wait_for_function('Tables.stats.tables.kiste.acts === 1')
    assert page.url == base + '?gl=still', page.url
    page.mouse.move(5, 5)
    played(page, 'kiste')
    settle(page)
    assert apart(picture(page, 'kiste'), before) > 1
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 3, y + 2)
    page.mouse.up()
    page.wait_for_url(base + DE)


@check
def fingers_scroll_and_throw(site):
    """Real touch events exist only in Chromium's protocol."""
    page = site.phone(DE + '?gl=still')
    page.add_style_tag(content=ROW)
    touch = page.context.new_cdp_session(page)

    def swipe(name, x1, y1, x2, y2, hold=0):
        box = page.locator(f'[data-table={name}]').bounding_box()
        at = lambda x, y: [{'x': box['x'] + box['width'] * x, 'y': box['y'] + box['height'] * y}]
        touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': at(x1, y1)})
        page.wait_for_timeout(hold)
        for i in range(1, 9):
            touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': at(x1 + (x2 - x1) * i / 8, y1 + (y2 - y1) * i / 8)})
            page.wait_for_timeout(14)
        touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    side = lambda: page.evaluate("document.querySelector('.kiste-games').scrollLeft")
    show(page, 'wuerfel')
    live(page, 'wuerfel')
    settle(page)
    start = side()
    # The red die is the third body of the scene and lies somewhere near the middle: hold the finger where a die is.
    die = page.evaluate("""() => {
      const el = document.querySelector('[data-table=wuerfel] canvas'), small = document.createElement('canvas');
      small.width = 64; small.height = 40;
      const pen = small.getContext('2d', {willReadFrequently: true});
      pen.drawImage(el, 0, 0, 64, 40);
      const d = pen.getImageData(0, 0, 64, 40).data;
      let best = [0, .5, .5];
      for (let y = 6; y < 34; y++) for (let x = 6; x < 58; x++) {
        let sum = 0;
        for (const [a, b] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const i = ((y + b) * 64 + x + a) * 4; sum += d[i] - 2 * d[i + 1] + (d[i] > 150) * 90; }
        if (sum > best[0]) best = [sum, x / 64, y / 40];
      }
      return best.slice(1);
    }""")
    swipe('wuerfel', die[0], die[1], die[0] - .25, die[1] - .1, hold=260)
    page.wait_for_function('Tables.stats.tables.wuerfel.acts === 1')
    assert side() == start, 'a throw scrolls the row'
    played(page, 'wuerfel')
    swipe('wuerfel', .85, .5, .1, .5)
    page.wait_for_timeout(700)
    assert side() > start + 200, 'a quick swipe must scroll the row'
    assert state(page, 'wuerfel')['acts'] == 1
    show(page, 'wuerfel')
    page.wait_for_timeout(300)
    top = page.evaluate('scrollY')
    swipe('wuerfel', .4, .8, .4, -.6)
    page.wait_for_timeout(500)
    assert page.evaluate('scrollY') > top + 120, 'the picture blocks scrolling'
    page.context.close()

    # On the home page nothing else moves sideways: there a flick throws, a tap follows the link.
    page = site.phone(HOME + '?gl=still')
    touch = page.context.new_cdp_session(page)
    # A finger strokes across the keys or scrolls the page
    show(page, 'schluessel')
    live(page, 'schluessel')
    settle(page)
    top = page.evaluate('scrollY')
    swipe('schluessel', .1, .5, .9, .52)
    assert state(page, 'schluessel')['moving'] and page.evaluate('scrollY') == top, 'a finger leaves the keys alone'
    settle(page)
    swipe('schluessel', .4, .8, .4, -.4)
    page.wait_for_timeout(500)
    assert page.evaluate('scrollY') > top + 80, 'the keys block scrolling'
    settle(page)
    assert state(page, 'schluessel')['acts'] == 0
    show(page, 'kiste')
    live(page, 'kiste')
    swipe('kiste', .8, .6, .3, .5)
    page.wait_for_function('Tables.stats.tables.kiste.acts === 1')
    assert page.url == base + '?gl=still'
    played(page, 'kiste')

    # The first tap after that leads on, wherever it lands: the words are no part of the table that was stroked.
    def tap(selector):
        box = page.locator(selector).first.bounding_box()
        x, y = box['x'] + 60, box['y'] + min(60, box['height'] / 2)
        assert 80 < y < 840, (selector, 'is not on screen', y)
        page.touchscreen.tap(x, y)
        page.wait_for_url(base + DE)

    page.evaluate("scrollBy({top: 140, behavior: 'instant'})")
    tap('.app-slab .text-cta')
    for way in ('.app-slab .text-cta', '[data-table=kiste]'):
        page.goto(base + '?gl=still')
        show(page, 'kiste')
        live(page, 'kiste')
        top = page.evaluate('scrollY')
        swipe('kiste', .5, .8, .5, .35)
        page.wait_for_timeout(500)
        assert page.evaluate('scrollY') > top + 80 and page.url == base + '?gl=still', 'a finger on the tray scrolls'
        tap(way)


@check
def three_looks(site):
    page = site.open(DE + '?gl=still', size=(1280, 1800))
    show(page, 'wuerfel')
    live(page, *NAMES)
    settle(page)
    looks = {'classic': {n: picture(page, n) for n in NAMES}}
    for look in ('acrylic', 'minimal', 'classic'):
        at_once = page.evaluate(f"""(look) => {{
          document.body.dataset.look = look; document.dispatchEvent(new CustomEvent('lookchange', {{detail: look}}));
          return ({SMALL})(document.querySelector('[data-table=wuerfel] canvas'));
        }}""", look)
        settle(page)
        now = {n: picture(page, n) for n in NAMES}
        assert apart(at_once, now['wuerfel']) < 14, ('the table changes in the same moment as the page', look, apart(at_once, now['wuerfel']))
        if look == 'classic':
            assert all(apart(now[n], looks['classic'][n]) < 1.2 for n in NAMES), 'the way back ends somewhere else'
        else:
            assert all(apart(now[n], old[n]) > 25 for old in looks.values() for n in NAMES), look
            looks[look] = now
            page.screenshot(path=args.output / f'{look}-{args.browser}.png')
    for name in NAMES:
        r, g, b = mean(looks['acrylic'][name])
        assert b > r + 20, f'acrylic {name} is not blue'
        assert min(mean(looks['minimal'][name])) > 120, f'minimal {name} is not paper'
    # A look that is there from the start
    page = site.open(DE + '?gl=still', script=SPY + "document.addEventListener('DOMContentLoaded', () => { document.body.dataset.look = 'minimal'; });")
    show(page, 'schach')
    live(page, 'schach')
    settle(page)
    assert min(mean(picture(page, 'schach'))) > 120


@check
def lost_context(site):
    page = site.open(DE + '?gl=still')
    show(page, 'schach')
    live(page, 'schach')
    settle(page)
    before = picture(page, 'schach')
    page.evaluate("() => { window.loss = engine_.getExtension('WEBGL_lose_context'); loss.loseContext(); }")
    page.wait_for_function("Tables.stats.state === 'lost'")
    assert picture(page, 'schach') == before, 'the picture disappears with the context'
    press(page, 'schach')
    page.wait_for_timeout(300)
    assert page.evaluate('Tables.stats.state') == 'lost' and state(page, 'schach')['acts'] == 0
    page.evaluate('loss.restoreContext()')
    page.wait_for_function("Tables.stats.state === 'live'")
    played(page, 'schach')
    settle(page)
    assert apart(picture(page, 'schach'), before) > 2.5, 'the wish from the dark is forgotten'
    assert page.evaluate('engine_.getError()') == 0


@check
def the_puzzle_goes_first(site):
    # The page still moves in while puzzle and tables are both wanted, as after the flight from the home page: the one in view starts first.
    page = site.open(DE + '?gl=still', script=SPY + """
      window.order_ = [];
      addEventListener('DOMContentLoaded', () => {
        new MutationObserver(() => { if (document.body.hasAttribute('data-lit')) order_.push('puzzle'); }).observe(document.body, {attributeFilter: ['data-lit']});
        document.addEventListener('tablesopen', () => order_.push('tables'));
        const until = performance.now() + 1500, move = () => { Motion.stir(); if (performance.now() < until) setTimeout(move, 50); }; move();
      });""")
    page.wait_for_function('order_.length === 2', timeout=30000 * PATIENCE)
    assert page.evaluate('order_') == ['puzzle', 'tables'], 'the tables below the window start before the puzzle in it'


@check
def turned_at_the_last_table(site):
    # The landscape below moves on for seconds after a turn. The table does not wait for that: its upright picture would lie stretched behind the words.
    page = site.open(DE + '?gl=still', (820, 1180))
    show(page, 'kiste'); live(page, 'kiste'); settle(page)
    page.evaluate('setInterval(Motion.stir, 50)')
    page.set_viewport_size({'width': 1180, 'height': 820}); page.evaluate('ticks_(4)'); page.wait_for_timeout(600)
    size = page.locator('[data-table=kiste] canvas').evaluate('(el) => [el.width / el.height, el.clientWidth / el.clientHeight, el.clientWidth]')
    assert size[2] == 1180 and abs(size[0] - size[1]) < .02, ('the picture of the upright window is stretched', size)


@check
def the_header_goes_with_the_table(site):
    # Until the last table has its live picture it is of wood in every look. The header above it follows when that comes, also without the landscape below.
    page = site.open(DE + '?gl=still', (1440, 900), reduced_motion='reduce')
    page.evaluate("document.querySelector('.look-swatch[data-look=minimal]').click()")
    over = "() => scrollBy({top: document.querySelector('.kiste-end').getBoundingClientRect().bottom - innerHeight * .6, behavior: 'instant'})"
    page.evaluate(over); page.wait_for_timeout(400)
    wall = "getComputedStyle(document.querySelector('.site-header')).getPropertyValue('--room-wall').trim()"
    wood = page.evaluate(wall)
    press(page, 'muehle'); page.wait_for_function('globalThis.Tables')
    page.evaluate(over); page.locator('.kiste-end canvas').wait_for(); page.wait_for_timeout(500)
    now, shade = page.evaluate(f"[{wall}, getComputedStyle(document.querySelector('.kiste-end')).getPropertyValue('--shade').trim()]")
    assert wood != now and ''.join(now.split()) == f"rgb({','.join(shade.split())})", ('the header keeps the colour of the wood', wood, now, shade)


@check
def sleeps_when_nobody_looks(site):
    page = site.open(HOME + '?gl=still')
    show(page, 'kiste')
    live(page, 'kiste')
    settle(page)
    flick(page, 'kiste')
    page.wait_for_timeout(120)
    page.evaluate('hide_(true)')
    page.wait_for_timeout(120)
    frames = page.evaluate('Tables.stats.frames')
    page.wait_for_timeout(500)
    assert page.evaluate('Tables.stats.frames') == frames and state(page, 'kiste')['moving'], 'frames in a hidden tab'
    page.evaluate('hide_(false)')
    played(page, 'kiste')
    # Out of sight a throw waits.
    flick(page, 'kiste')
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_timeout(300)
    settle(page)
    assert state(page, 'kiste')['moving']
    show(page, 'kiste')
    played(page, 'kiste', 2)
    settle(page, 'frames_')


@check
def takes_what_the_graphics_card_can_give(site):
    """Swift things are exposed several times per frame. A slow graphics card exposes once and gets breaks for the page."""
    page = site.open(HOME + '?gl=still')
    show(page, 'kiste')
    live(page, 'kiste')
    for acts in (1, 2, 3):
        settle(page)
        flick(page, 'kiste')
        played(page, 'kiste', acts)
        shots, quality = page.evaluate('[Tables.stats.shots, Tables.stats.quality]')
        if shots > 1:
            break
    assert shots > 1 or quality < .85, (shots, quality, state(page, 'kiste'))
    page.context.close()

    page = site.open(DE + '?gl=still', size=(1280, 420), script=SLOW)
    show(page, 'wuerfel')
    live(page, 'wuerfel')
    fences = page.evaluate('fences_')
    assert len(fences) > 10 and min(b - a for a, b in zip(fences, fences[1:])) > 45, fences
    flick(page, 'wuerfel')
    page.wait_for_timeout(150)
    count = page.evaluate('fences_.length')
    page.wait_for_timeout(400)
    assert state(page, 'wuerfel')['moving'] and page.evaluate('fences_.length') == count, 'other tables develop in the middle of a throw'
    page.wait_for_function('(count) => fences_.length > count + 3', arg=count)
    assert not state(page, 'wuerfel')['moving'] and page.evaluate('Tables.stats.shots') == 1


@check
def keeps_its_size(site):
    page = site.phone(HOME, reduced_motion='no-preference')
    show(page, 'kiste')
    played(page, 'kiste')
    settle(page)
    size = lambda: page.locator('[data-table=kiste] canvas').evaluate('(c) => [c.width, c.height, c.clientWidth, c.clientHeight]')
    w, h, x, y = size()
    # As sharp as the display, or as large as a phone may develop: the square tray would need 1.4 million pixels.
    assert abs(w / x - h / y) < .02 and w * h < 1.2e6 and (abs(w - 3 * x) <= 3 or w * h > 1.1e6), size()
    page.set_viewport_size({'width': 700, 'height': 800})
    page.wait_for_timeout(200)
    settle(page)
    w, h, a, b = size()
    assert a > x + 100 and abs(w / a - h / b) < .02 and w * h < 1.2e6 and (w > a * 1.9 or w * h > 1.1e6), size()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    # The wide stage fills its sheet from edge to edge, also when only the sheet grows and the box of the tray does not
    page = site.open(HOME)
    show(page, 'kiste')
    live(page, 'kiste')
    for height in (1000, 1160, 760):
        page.set_viewport_size({'width': 1440, 'height': height})
        page.wait_for_function("""() => { const [sheet, picture] = ['.app-slab', '.app-slab canvas'].map((q) => document.querySelector(q).getBoundingClientRect());
            return Math.abs(sheet.top - picture.top) < 1 && Math.abs(sheet.bottom - picture.bottom) < 1 && picture.width === innerWidth; }""", timeout=4000)


# --- The key rack

def keys(site, path=HOME + '?gl=still', **options):
    """The rack on the home page, developed and at rest. Without gl=still it plays by itself like the others."""
    page = site.open(path, size=(1280, 900), **options)
    show(page, 'schluessel')
    live(page, 'schluessel')
    settle(page)
    return page


def stroke(page, y=.5, back=False, steps=14):
    """The mouse crosses all keys in about a fifth of a second, wherever they hang."""
    box = page.locator('[data-table=schluessel]').bounding_box()
    for i in range(steps + 1):
        k = 1 - i / steps if back else i / steps
        page.mouse.move(box['x'] + box['width'] * (.04 + .92 * k), box['y'] + box['height'] * y)
        page.wait_for_timeout(8)


@check
def keys_move_there_and_back(site):
    page = keys(site)
    there = picture(page, 'schluessel')
    press(page, 'schluessel')
    played(page, 'schluessel')
    settle(page)
    here = picture(page, 'schluessel')
    assert state(page, 'schluessel')['turned'] and apart(here, there) > 12, apart(here, there)
    page.screenshot(path=args.output / f'keys-{args.browser}.png')
    # The picture itself is a button as well
    page.locator('[data-table=schluessel]').click(position={'x': 40, 'y': 40})
    page.mouse.move(5, 5)
    played(page, 'schluessel', 2)
    settle(page)
    assert not state(page, 'schluessel')['turned'] and apart(picture(page, 'schluessel'), there) < 1.2, apart(picture(page, 'schluessel'), there)


@check
def a_second_press_turns_them_around(site):
    """In the middle of the flight and without a jump: no picture differs more from the one before than in an undisturbed flight."""
    page = keys(site)
    film = """async (again) => {
      const small = %s, el = document.querySelector('[data-table=schluessel]'), canvas = el.querySelector('canvas'), button = el.querySelector('button');
      let last, before, most = 0;
      button.click();
      for (const since = performance.now(); performance.now() - since < 1400;) {
        const now = await new Promise(requestAnimationFrame), next = small(canvas);
        if (last && now - before < 60) most = Math.max(most, next.reduce((sum, v, i) => sum + Math.abs(v - last[i]), 0) / next.length / Math.max(8, now - before));
        last = next; before = now;
        if (again && now - since > 480) { again = false; button.click(); }
      }
      return most;
    }""" % SMALL
    smooth = page.evaluate(film, False)
    settle(page)
    here = picture(page, 'schluessel')
    turned = page.evaluate(film, True)
    settle(page)
    assert state(page, 'schluessel')['acts'] == 3 and state(page, 'schluessel')['turned']
    assert turned < smooth * 1.6, (turned, smooth)
    assert apart(picture(page, 'schluessel'), here) < 1.2, apart(picture(page, 'schluessel'), here)


@check
def pointer_and_scrolling_push_the_keys(site):
    """Both swing them without an act, and they come to a real rest where they were."""
    page = keys(site)
    rest = picture(page, 'schluessel')

    def calm(what):
        page.mouse.move(5, 5)
        settle(page)
        t, frames = state(page, 'schluessel'), page.evaluate('frames_')
        page.wait_for_timeout(400)
        assert page.evaluate('frames_') == frames, f'frames at rest after {what}'
        assert t['acts'] == 0 and not t['moving'] and apart(picture(page, 'schluessel'), rest) < 1.2, (what, t, apart(picture(page, 'schluessel'), rest))

    # Below the keys there is nothing to push: only the camera leans
    stroke(page, y=.95)
    assert not state(page, 'schluessel')['moving']
    for back in (False, True):
        stroke(page, back=back)
        assert state(page, 'schluessel')['moving'], 'the mouse passes through the keys'
        page.wait_for_timeout(120)
        assert apart(picture(page, 'schluessel'), rest) > 1.5, apart(picture(page, 'schluessel'), rest)
    calm('the strokes')
    top, moved = page.evaluate('scrollY'), []
    for i in range(1, 15):
        page.evaluate("(y) => scrollTo({top: y, behavior: 'instant'})", top - i * 9)
        page.wait_for_timeout(16)
        moved.append(state(page, 'schluessel')['moving'])
    assert any(moved), 'scrolling leaves the keys alone'
    calm('scrolling')


@check
def keys_move_once_by_themselves(site):
    page = site.open(HOME, size=(1280, 900))
    # A third of the picture is not enough
    page.locator('[data-table=schluessel]').evaluate("(el) => { const b = el.getBoundingClientRect(); scrollTo({top: scrollY + b.top - innerHeight + b.height / 3, behavior: 'instant'}); }")
    live(page, 'schluessel')
    page.wait_for_timeout(900)
    assert state(page, 'schluessel')['acts'] == 0
    waited = page.evaluate("""async () => {
      const since = performance.now();
      document.querySelector('.project-story').scrollIntoView({behavior: 'instant'}); // the picture itself already stands in its place below the sheet before it
      while (!Tables.stats.tables.schluessel.acts && performance.now() - since < 9000) await new Promise(requestAnimationFrame);
      return Tables.stats.tables.schluessel.acts && performance.now() - since;
    }""")
    assert waited > 640, f'after {waited:.0f} ms'
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_timeout(200)
    show(page, 'schluessel')
    page.wait_for_timeout(1000)
    played(page, 'schluessel')
    assert state(page, 'schluessel')['acts'] == 1 and state(page, 'schluessel')['turned']


@check
def keys_keep_calm(site):
    """Reduced motion: nothing starts by itself, nothing swings, the button leads straight to the result, and the example takes the keys along in hard cuts."""
    for path, label in ((HOME, 'Schlüssel umhängen'), (HOME_EN, 'Move the keys')):
        page = site.phone(path, reduced_motion='reduce')
        button = page.locator('[data-table=schluessel] .game-move')
        show(page, 'schluessel')
        page.wait_for_timeout(500)
        assert engines(page) == 0 and page.locator('[data-table=schluessel] canvas').count() == 0
        assert button.text_content() == label and button.bounding_box()['height'] >= 44
        press(page, 'schluessel')
        live(page, 'schluessel')
        assert state(page, 'schluessel')['turned'] and not state(page, 'schluessel')['moving']
        settle(page)
        before = picture(page, 'schluessel')
        stroke(page)
        page.evaluate("scrollBy({top: -60, behavior: 'instant'})")
        assert state(page, 'schluessel')['acts'] == 1 and picture(page, 'schluessel') == before
        page.locator('[data-conversion-run]').evaluate('(b) => b.click()')
        page.wait_for_function("(d => d.dataset.conversionStage === 'output' && d.dataset.conversionPlaying === 'false')(document.querySelector('[data-conversion-demo]'))")
        settle(page)
        now, off = state(page, 'schluessel'), apart(picture(page, 'schluessel'), before)  # dry friction: not to the last pixel
        assert now['acts'] == 3 and now['turned'] and not now['moving'] and off < .6, (now, off)


@check
def keys_follow_the_example(site):
    """The format example next to the rack takes the keys along: over with the fields, and back for the next export."""
    page = keys(site)
    page.evaluate("""() => {
      const demo = document.querySelector('[data-conversion-demo]'), seen = window.seen_ = [];
      new MutationObserver(() => setTimeout(() => { const t = Tables.stats.tables.schluessel; seen.push([demo.dataset.conversionStage, t.turned, t.acts]); })).observe(demo, {attributeFilter: ['data-conversion-stage']});
    }""")
    for run, expected in enumerate(([['export', False, 0], ['mapping', True, 1], ['output', True, 1]], [['export', False, 2], ['mapping', True, 3], ['output', True, 3]], [['export', True, 3], ['mapping', True, 3], ['output', True, 3]])):
        if run == 2: # out of sight they stay where they are
            page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
            page.wait_for_timeout(200)
        page.evaluate("() => { seen_.length = 0; document.querySelector('[data-conversion-run]').click(); }")
        page.wait_for_function('seen_.length === 3')
        assert page.evaluate('seen_') == expected, (run, page.evaluate('seen_'))


def main():
    options = {}
    if args.browser == 'chromium' and sys.platform == 'darwin':
        options['args'] = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
    failed = 0
    with sync_playwright() as pw:
        browser = getattr(pw, args.browser).launch(**options)
        page = browser.new_page()
        soft = page.evaluate("""() => { const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
          return !gl || /swiftshader|llvmpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''); }""")
        page.close()
        plain = (five_different_pictures, nothing_loads_early, switched_off)
        for run in CHECKS:
            if not re.search(args.only, run.__name__):
                continue
            if soft and run not in plain or run is fingers_scroll_and_throw and args.browser != 'chromium':
                print(f'SKIP {run.__name__}: ' + ('no GPU' if soft else 'no touch events in this browser'))
                continue
            site, since = Site(browser), time.time()
            try:
                run(site)
                assert not site.errors, site.errors
                print(f'PASS {run.__name__} {time.time() - since:.1f}s')
            except Exception:
                failed += 1
                print(f'FAIL {run.__name__} {time.time() - since:.1f}s')
                traceback.print_exc(limit=-2)
            site.close()
        browser.close()
    print('failed:', failed)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
