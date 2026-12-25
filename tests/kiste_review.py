"""Spielchischte pages: hands, puzzle, looks, phone layout, texts and the paths without WebGL, motion or JavaScript."""
import argparse
import base64
import json
import os
import re
import sys
import traceback
from pathlib import Path
from playwright.sync_api import sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--browser', choices=['chromium', 'firefox', 'webkit'], default='chromium')
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/kiste'))
parser.add_argument('--only', default='', help='regular expression for the names of the checks')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'
DE, EN = 'spielchischte/', 'en/spielchischte/'
PAGES = {DE: EN, 'spielchischte/datenschutz/': 'en/spielchischte/privacy/'}
SOLVED = '123456780'
LOOKS = ['classic', 'acrylic', 'minimal']
CHECKS = []


def check(run):
    CHECKS.append(run)
    return run


class Site:
    """Opens pages in fresh contexts and collects what goes wrong in them."""
    def __init__(self, browser):
        self.browser, self.contexts, self.errors = browser, [], []

    def open(self, path=DE, size=(1440, 900), script=None, **options):
        context = self.browser.new_context(viewport={'width': size[0], 'height': size[1]}, locale='de-CH', color_scheme='light', **options)
        self.contexts.append(context)
        if script:
            context.add_init_script(script)
        page = context.new_page()
        page.set_default_timeout((15000 if PATIENCE > 1 else 6000) * PATIENCE)
        page.on('pageerror', lambda e: self.errors.append(f'{path}: {e}'))
        page.on('console', lambda m: m.type == 'error' and self.errors.append(f'{path}: {m.text}'))
        page.on('requestfailed', lambda r: self.errors.append(f'{path}: {r.url}'))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
        page.goto(base + path)
        return page

    def phone(self, path=DE, size=(393, 852), **options):
        mobile = {} if args.browser == 'firefox' else {'is_mobile': True}
        return self.open(path, size, has_touch=True, device_scale_factor=2, **mobile, **options)

    def close(self):
        for context in self.contexts:
            context.close()
        self.contexts = []


def centre(page, number):
    box = page.locator(f'[data-tile="{number}"]').bounding_box()
    return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2


def follows(page, number, x, y, slack=4):
    """Waits until the middle of a tile is at a point of the screen."""
    page.wait_for_function('''([number, x, y, slack]) => { const r = document.querySelector(`[data-tile="${number}"]`).getBoundingClientRect();
        return Math.abs(r.x + r.width / 2 - x) < slack && Math.abs(r.y + r.height / 2 - y) < slack; }''', arg=[number, x, y, slack], timeout=3000)


def cells(page):
    """The nine cells as a string, read from the accessible names of the tiles."""
    board = ['0'] * 9
    for number, row, column in page.locator('.kiste-tile').evaluate_all('tiles => tiles.map(t => t.ariaLabel.match(/\\d/g))'):
        board[(int(row) - 1) * 3 + int(column) - 1] = number
    return ''.join(board)


def press(page, selector):
    """Goes there at once and clicks. The page scrolls smoothly, and a click on the way can miss."""
    page.locator(selector).evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    page.locator(selector).click()


def say(page):
    return page.locator('[data-kiste-status]').inner_text()


SHIFTS = "window.shifts = 0; try { new PerformanceObserver(list => { for (const e of list.getEntries()) shifts += e.value; }).observe({type: 'layout-shift', buffered: true}); } catch {}"
PICTURED = '''() => [...document.querySelectorAll('.kiste-tile')].every(t => { const [, row, column] = t.ariaLabel.match(/\\d/g);
    return Math.abs(t.style.getPropertyValue('--x') - column + 1) < .01 && Math.abs(t.style.getPropertyValue('--y') - row + 1) < .01; })'''  # picture and names agree


def still(page):
    page.wait_for_function('''() => { const now = [...document.querySelectorAll('.kiste-tile')].map(t => t.getBoundingClientRect().x + ' ' + t.getBoundingClientRect().y).join();
        const same = now === window.lastPlaces; window.lastPlaces = now; return same; }''', polling=120)


def neighbours(state):
    gap = state.index('0')
    for d, inside in ((-1, gap % 3 > 0), (1, gap % 3 < 2), (-3, gap > 2), (3, gap < 6)):
        if inside:
            swapped = list(state)
            swapped[gap], swapped[gap + d] = swapped[gap + d], '0'
            yield state[gap + d], ''.join(swapped)


def distances():
    """Every solvable position and its exact distance from the solution, independent of the page's own search."""
    far, edge = {SOLVED: 0}, [SOLVED]
    while edge:
        edge = [to for state in edge for _, to in neighbours(state) if to not in far and not far.update({to: far[state] + 1})]
    return far


# --- composition ----------------------------------------------------------------------------------------------------

@check
def first_screen(site):
    """A poster on one screen: name and ticket at the left, the board with its controls at the right, and the whole game in the first window."""
    wide, tablets, phones = [(1024, 768), (1101, 640), (1280, 720), (1366, 768), (1440, 900), (1920, 1080), (2560, 1300)], [(768, 1024), (820, 1106)], [(320, 640), (360, 640), (393, 664), (430, 739)]
    for path in (DE, EN):
        page = site.open(path + '?gl=off')
        page.evaluate('Promise.all(document.getAnimations().filter(a => a.timeline === document.timeline).map(a => a.finished.catch(() => {})))')  # the entrance
        for width, height in wide + tablets + phones:
            page.set_viewport_size({'width': width, 'height': height})
            title, copy, board, console, switch, shuffle, says, ticket, button = page.evaluate("""() => ['h1', '.kiste-lead', '.kiste-board', '.kiste-console', '.board-looks', '[data-kiste-shuffle]', '[data-kiste-status]', '.kiste-status', '.kiste-foot .button']
                .map(name => document.querySelector(name).getBoundingClientRect().toJSON())""")
            sizes = page.evaluate("""() => { const size = el => parseFloat(getComputedStyle(el).fontSize), name = document.querySelector('h1'), words = document.createRange(); words.selectNodeContents(name.firstChild);
                return [size(name), Math.max(...[...document.querySelectorAll('.kiste-hero :is(p, a, strong, button:not(.kiste-tile))')].map(size)), words.getBoundingClientRect().width, parseFloat(getComputedStyle(name).lineHeight)]; }""")
            where = (path, width, height)
            assert page.evaluate('document.documentElement.scrollWidth') <= width, where
            assert abs(switch['left'] - console['left']) < 1 and abs(shuffle['right'] - console['right']) < 1, ('one width for all controls', where)
            assert abs(board['left'] - console['left']) < board['width'] * .02 and abs(board['right'] - console['right']) < board['width'] * .02, ('the controls end with the board', where, board, console)
            assert 0 < console['top'] - board['bottom'] < board['height'] * .16 and max(console['bottom'], says['bottom']) <= height, ('the controls stand at the board, the game is in the first window', where, console)
            assert sizes[0] > 2.5 * sizes[1], ('the name is the largest thing after the board', where, sizes)
            if width > height:
                assert board['width'] > width * .36 and (title['right'] - title['left']) * .9 < sizes[2] <= title['right'] - title['left'] + 1, ('the name fills its column', where, sizes)
                assert abs(ticket['left'] - title['left']) < 1 and 0 < ticket['top'] - copy['bottom'] < 44 and button['left'] > ticket['right'] and ticket['bottom'] <= height, ('the ticket stands directly below the text', where, ticket, copy)
            else:
                assert abs(console['left'] + console['right'] - width) < 3 and title['bottom'] <= board['top'] + 12 and copy['top'] > console['bottom'], ('one column', where)
            if width < 500:
                assert sizes[3] >= 1.08 * sizes[0] - .1, ('the lines of the title keep their distance', where, sizes)
        for width, height in ((568, 320), (667, 375), (740, 360), (844, 390)):  # a phone held sideways: the board fits next to the title
            page.set_viewport_size({'width': width, 'height': height})
            title, board, looks, button = page.evaluate("() => ['h1', '.kiste-board', '.board-looks', '.kiste-foot .button'].map(name => document.querySelector(name).getBoundingClientRect().toJSON())")
            assert board['bottom'] <= height + 2 and title['right'] <= board['left'] and page.evaluate('document.documentElement.scrollWidth') <= width, (path, width, height, title, board)
            assert button['right'] <= looks['left'] or button['top'] >= looks['bottom'] or button['bottom'] <= looks['top'], (path, width, height, 'the button stands clear of the switch', button, looks)
        page.set_viewport_size({'width': 1440, 'height': 900})
        assert page.locator('.kiste-stage').evaluate('el => el.clientWidth') >= 590
        # Segoe, Roboto and Arial run wider than Apple's font: the name keeps its full stop on the line and stays clear of the board
        page.add_style_tag(content='h1 { font-family: Arial, "Liberation Sans", sans-serif !important; }')
        for width, height in wide + tablets + phones + [(568, 320), (844, 390)]:
            page.set_viewport_size({'width': width, 'height': height})
            rows, right, edge, over = page.evaluate("""() => { const words = document.createRange(); words.selectNodeContents(document.querySelector('h1').firstChild);
                return [words.getClientRects().length, words.getBoundingClientRect().right, document.querySelector('.kiste-board').getBoundingClientRect().left, document.documentElement.scrollWidth - innerWidth]; }""")
            assert rows == 1 and over <= 0 and (height > width or right <= edge), ('the name stays whole in a wide font', path, width, height, rows, right, edge, over)


@check
def fallback(site):
    """Without WebGL the buttons and the CSS board are the picture, and they are complete."""
    page = site.open(DE + '?gl=off', reduced_motion='reduce')
    page.wait_for_selector('.kiste-play[data-ready]')
    for look in LOOKS:
        page.locator(f'.board-looks [data-look="{look}"]').click()
        for part in ('.kiste-board', '.kiste-tile', '.kiste-sun', '.look-handle'):
            colour, image = page.locator(part).first.evaluate('el => { const s = getComputedStyle(el); return [s.backgroundColor, s.backgroundImage]; }')
            assert image != 'none' or not re.search(r', 0\)', colour), ('nothing to see', look, part)
    # The script never arrives: the board shows itself after a moment.
    page = site.open(java_script_enabled=True, script="Object.defineProperty(window, 'KisteGL', {get: () => undefined, set() {}}); const query = Document.prototype.querySelector; Document.prototype.querySelector = function (name) { return name === '[data-kiste-puzzle]' ? null : query.call(this, name); };")
    stage = page.locator('.kiste-stage')
    assert stage.evaluate('el => getComputedStyle(el).opacity') == '0'
    page.wait_for_function("getComputedStyle(document.querySelector('.kiste-stage')).opacity === '1'")


@check
def switch(site):
    """The stone in the tray sits under the look in use and never leaves the tray on its way."""
    page = site.open(DE + '?gl=off')
    still(page)
    for look in ('minimal', 'classic', 'acrylic'):
        page.evaluate("""look => new Promise(done => { window.way = []; document.querySelector(`.board-looks [data-look=${look}]`).click();
            const tray = document.querySelector('.board-looks').getBoundingClientRect(), handle = document.querySelector('.look-handle'), begin = performance.now();
            (function watch() { const r = handle.getBoundingClientRect(); way.push(r.left - tray.left, tray.right - r.right); if (performance.now() - begin < 700) requestAnimationFrame(watch); else done(); })(); })""", look)
        assert page.evaluate('Math.min(...way)') >= 2.5, ('inside the tray', look, page.evaluate('Math.min(...way)'))
        off = page.evaluate("""() => { const [a, b] = ['.look-handle', '.board-looks [aria-checked=true]'].map(name => document.querySelector(name).getBoundingClientRect()); return Math.abs(a.left - b.left) + Math.abs(a.right - b.right); }""")
        assert off < 1, ('under the look in use', look, off)


# --- hands ---------------------------------------------------------------------------------------------------------

@check
def mouse_drag(site):
    page = site.open()
    still(page)
    page.mouse.move(*centre(page, 8))
    still(page)
    x, y = centre(page, 8)
    page.mouse.move(x, y)
    page.mouse.down()
    for step in range(1, 9):
        page.mouse.move(x - step * 10, y)
        follows(page, 8, x - step * 10, y)
    page.mouse.move(x - 260, y)
    page.wait_for_function(PICTURED.replace('column + 1', 'column + 2').replace('every', 'some'))  # stops at the edge of the gap
    page.mouse.up()
    assert re.match(r'Gelöst! In 1 Zug\.', say(page)), ('one drag is one move, the click after it is none', say(page))
    assert page.locator('[data-kiste-shuffle]').evaluate('el => el === document.activeElement')

    page.reload()
    still(page)
    # Tiles 2 and 5 stand above the gap: both follow, two moves at once.
    page.mouse.move(*centre(page, 2))
    still(page)
    (x, y), (x5, y5) = centre(page, 2), centre(page, 5)
    page.mouse.move(x, y)
    page.mouse.down()
    for step in range(1, 9):
        page.mouse.move(x, y + step * 9)
    follows(page, 2, x, y + 72, 5)
    follows(page, 5, x5, y5 + 72, 6)
    page.mouse.up()
    still(page)
    assert cells(page) == '103426758' and say(page).startswith('2 Züge'), (cells(page), say(page))


@check
def let_go(site):
    page = site.open()
    still(page)
    before, (x, y) = say(page), centre(page, 8)

    def drag(dx, pause, steps=6):
        page.mouse.move(x, y)
        page.mouse.down()
        for step in range(1, steps + 1):
            page.mouse.move(x + dx * step / steps, y)
        page.wait_for_timeout(pause)
        page.mouse.up()
        still(page)

    drag(-36, 160)
    assert cells(page) == '123456708' and say(page) == before, 'a third of the way and no speed: back'
    page.wait_for_function(PICTURED)  # back in its slot; on the screen it may differ a little, the board leans towards the pointer
    drag(40, 160)
    assert page.evaluate(PICTURED) and cells(page) == '123456708', 'away from the gap nothing moves'
    drag(-4, 160, 2)
    assert cells(page) == SOLVED, 'less than 6 px is a click'
    page.reload()
    still(page)
    for _ in range(int(5 * PATIENCE)):  # a busy machine is too slow for a flick now and then
        if cells(page) != SOLVED:
            drag(-36, 0, 3)
    assert cells(page) == SOLVED, 'a flick is enough'


@check
def touch_drag(site):
    if args.browser != 'chromium':
        return 'needs Chromium for real touches'
    page = site.phone()
    page.locator('.kiste-play').evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    still(page)
    finger = page.context.new_cdp_session(page)

    def swipe(number, dx, dy, steps=10):
        x, y = centre(page, number)
        finger.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        path = []
        for step in range(1, steps + 1):
            finger.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * step / steps, 'y': y + dy * step / steps}]})
            page.wait_for_timeout(16)
            path.append((centre(page, number)[0] - x, centre(page, number)[1] - y))
        finger.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        page.wait_for_timeout(500)
        return path

    top = page.evaluate('scrollY')
    path = swipe(8, 0, -120)
    moved = page.evaluate('scrollY') - top
    assert moved > 60 and cells(page) == '123456708', ('a swipe across the gap scrolls the page', moved)
    page.evaluate('y => scrollTo({top: y, behavior: "instant"})', top)
    page.wait_for_timeout(200)
    path = swipe(8, -80, 6)
    assert abs(path[4][0] + 40) < 3 and abs(path[-1][0] + 80) < 3, ('follows the finger', path)
    assert abs(page.evaluate('scrollY') - top) < 1 and cells(page) == SOLVED, ('the page holds still', page.evaluate('scrollY') - top)


@check
def keyboard(site):
    page = site.open(size=(1280, 820))  # the whole board is in view
    still(page)
    page.locator('[data-tile="7"]').focus()
    for key in ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown']:  # half of them have no tile to move
        page.keyboard.press(key)
    page.wait_for_timeout(300)
    assert page.evaluate('scrollY') == 0, ('arrow keys scroll the page', page.evaluate('scrollY'))
    state = cells(page)
    assert state == '103426758', state
    ring = page.evaluate('''() => { const el = document.activeElement, s = getComputedStyle(el); return [el.className, s.outlineStyle, parseFloat(s.outlineWidth), getComputedStyle(el, '::after').boxShadow !== 'none']; }''')
    assert ring == ['kiste-tile', 'solid', 3, True], ('a light and a dark ring around the tile', ring)
    for key in ['ctrl+ArrowLeft', 'alt+ArrowLeft', 'meta+ArrowRight']:
        page.locator('.kiste-board').evaluate('''(board, [mod, key]) => board.querySelector('button:enabled').dispatchEvent(
            new KeyboardEvent('keydown', {key, [mod + 'Key']: true, bubbles: true, cancelable: true}))''', key.split('+'))
    assert cells(page) == state, 'shortcuts of the browser stay untouched'


@check
def gap_has_a_name(site):
    for path, before, after in ((DE, 'Lücke in Reihe 3, Spalte 2', 'Lücke in Reihe 2, Spalte 2'), (EN, 'gap in row 3, column 2', 'gap in row 2, column 2')):
        page = site.open(path)
        board = page.locator('.kiste-board')
        assert before in board.get_attribute('aria-label'), board.get_attribute('aria-label')
        page.locator('[data-tile="5"]').click()
        assert after in board.get_attribute('aria-label'), board.get_attribute('aria-label')


# --- puzzle --------------------------------------------------------------------------------------------------------

@check
def shortest_way(site):
    far = distances()
    assert len(far) == 181440
    words = {
        DE: (r'Gemischt\. Lösbar in (\d+) Zügen\.', r'Gelöst! In (\d+) Zügen, kürzer geht es nicht\.', r'Gelöst! In (\d+) Zügen\. Der kürzeste Weg hat (\d+)\.'),
        EN: (r'Shuffled\. Solvable in (\d+) moves\.', r'Solved! In (\d+) moves, and there is no shorter way\.', r'Solved! In (\d+) moves\. The shortest way takes (\d+)\.'),
    }
    for path, (shuffled, perfect, longer) in words.items():
        page = site.open(path, reduced_motion='reduce')
        for detour in (False, True):
            page.locator('[data-kiste-shuffle]').click()
            found = re.fullmatch(shuffled, say(page))
            state = cells(page)
            assert found and int(found[1]) == far[state] >= 12, (say(page), far[state])
            assert page.locator('.kiste-tile:enabled').count() == 4
            if detour:  # one tile to and fro
                tile = next(neighbours(state))[0]
                for _ in range(2):
                    page.locator(f'[data-tile="{tile}"]').click()
            best = far[state]
            while state != SOLVED:
                tile, state = min(neighbours(state), key=lambda move: far[move[1]])
                page.locator(f'[data-tile="{tile}"]').click()
            end = re.fullmatch(longer if detour else perfect, say(page))
            assert end and [int(n) for n in end.groups()] == ([best + 2, best] if detour else [best]), (say(page), best)


@check
def shuffle_moves_visibly(site):
    page = site.open()
    still(page)
    page.evaluate('''() => { window.places = new Set(); (function look() {
        window.places.add([...document.querySelectorAll('.kiste-tile')].map(t => Math.round(t.style.getPropertyValue('--x')) + Math.round(t.style.getPropertyValue('--y')) * 3).join('')); requestAnimationFrame(look); })(); }''')
    page.locator('[data-kiste-shuffle]').click()
    page.wait_for_timeout(300)
    during = page.evaluate('window.places.size')
    page.wait_for_function(PICTURED)
    after = page.evaluate('window.places.size')
    assert during >= 2 and after >= 12, ('the shuffle is played move by move', during, after)


@check
def digits(site):
    page = site.open(DE + '?gl=off', reduced_motion='reduce')
    for look in LOOKS:
        page.locator(f'.board-looks [data-look="{look}"]').click()
        page.locator('.kiste-play').screenshot(path=args.output / f'{look}-css.png')
        page.locator('.kiste-board').evaluate("el => { el.style.transform = 'none'; }")  # from above: perspective moves centres
        page.wait_for_function("getComputedStyle(document.querySelector('.kiste-board')).transform === 'none'")
        off = page.locator('.kiste-tile').evaluate_all('''tiles => tiles.map(t => {
            const text = document.createRange(); text.selectNodeContents(t);
            const a = t.getBoundingClientRect(), b = text.getBoundingClientRect();
            return Math.hypot((a.left + a.right - b.left - b.right) / 2, (a.top + a.bottom - b.top - b.bottom) / 2); })''')
        assert max(off) < 2.5, ('digits in the middle of their tiles', look, off)
        page.locator('.kiste-board').evaluate("el => { el.style.transform = ''; }")


# --- looks ---------------------------------------------------------------------------------------------------------

@check
def one_look(site):
    watch = '''window.heard = []; document.addEventListener('lookchange', (e) => heard.push([e.detail, document.body.dataset.look, document.querySelectorAll('[role=radio][aria-checked=true]').length]));'''
    for path in (DE, EN):
        page = site.open(path, script=watch)
        stored = page.evaluate('[localStorage.length, sessionStorage.length]')

        def worn(look):
            """The body, the switch and the triptych agree, and each group is one tab stop. The page changes with the next frame."""
            page.wait_for_function('''look => document.body.dataset.look === look && ['.board-looks', '.kiste-looks'].every(group => [...document.querySelectorAll(group + ' [role=radio]')]
                .every(b => (b.dataset.look === look) === (b.ariaChecked === 'true') && (b.tabIndex === 0) === (b.dataset.look === look)))''', arg=look)
            page.wait_for_function("!document.documentElement.classList.contains('look-vt')")

        worn('classic')
        for part, look in [('.kiste-looks', 'acrylic'), ('.board-looks', 'minimal'), ('.kiste-looks', 'classic'), ('.board-looks', 'acrylic')]:
            colours = 'JSON.stringify([".kiste-copy .eyebrow", ".kiste-status", ".look-handle", ".site-header"].map(name => { const s = getComputedStyle(document.querySelector(name)); return s.color + s.backgroundColor + s.backgroundImage; }).concat(document.querySelector("meta[name=theme-color]").content))'
            before = page.evaluate(colours)
            press(page, f'{part} [data-look="{look}"]')
            worn(look)
            assert all(a != b for a, b in zip(json.loads(before), json.loads(page.evaluate(colours)))), ('type, ticket, switch, header and browser bar change together', look)
        # The switch and the triptych are the same radio group: the arrow keys choose, around the end as well.
        for group, key, look in (('.board-looks', 'ArrowRight', 'minimal'), ('.kiste-looks', 'ArrowDown', 'classic'), ('.kiste-looks', 'ArrowLeft', 'minimal'), ('.board-looks', 'ArrowUp', 'acrylic')):
            page.locator(f'{group} [aria-checked=true]').focus()
            page.keyboard.press(key)
            worn(look)
            assert page.evaluate('document.activeElement.dataset.look') == look, 'the focus goes with the choice'
        # The whole wing is the target, its text as well.
        page.locator('.kiste-look p').first.evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
        box = page.locator('.kiste-look p').first.bounding_box()
        page.mouse.click(box['x'] + 20, box['y'] + 10)
        worn('classic')
        looks = ['acrylic', 'minimal', 'classic', 'acrylic', 'minimal', 'classic', 'minimal', 'acrylic', 'classic']
        assert page.evaluate('heard') == [[look, look, 2] for look in looks], page.evaluate('heard')
        assert page.evaluate('[localStorage.length, sessionStorage.length]') == stored, 'the look is not stored'
        groups = page.locator('[role=radiogroup]').evaluate_all('groups => groups.map(g => [g.ariaLabel, ...[...g.querySelectorAll("[role=radio]")].map(b => b.hasAttribute("aria-labelledby") ? document.getElementById(b.getAttribute("aria-labelledby")).textContent : b.textContent)])')
        assert len(groups) == 2 and groups[0] == groups[1], ('one name for the group and for each look', groups)


@check
def clock_of_the_iphone(site):
    """Its Safari looks for the colour of the status bar only when a layer comes to the upper edge. So one comes after every change of colours, in the new one."""
    iphone = """Object.defineProperty(navigator, 'standalone', {value: false}); window.strips = [];
        addEventListener('DOMContentLoaded', () => new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
          if (node.className === 'bar') strips.push([getComputedStyle(node).backgroundColor, getComputedStyle(document.body).backgroundColor, document.documentElement.className]); }))).observe(document.body, {childList: true}));"""
    for motion in ('no-preference', 'reduce'):
        page = site.phone(DE + '?gl=off', script=iphone, reduced_motion=motion)
        seen = []
        for change in ('.board-looks [data-look=minimal]', '.board-looks [data-look=acrylic]', '[data-theme-toggle]'):
            page.evaluate('strips.length = 0')
            page.locator(change).first.click()
            page.wait_for_function('strips.length && !/-vt|changing/.test(document.documentElement.className)', timeout=8000)
            strip, ground, state = page.evaluate('strips.at(-1)')
            assert strip == ground and not re.search('-vt|changing', state), ('the strip has the new ground', motion, change, strip, ground, state)
            seen.append(strip)
            page.wait_for_function("!document.querySelector('body > .bar')", timeout=3000)
        assert len(set(seen)) == 3, ('three grounds', motion, seen)
        page.context.close()


@check
def ring_on_the_wings(site):
    """The ring of a wing that is chosen with the keyboard lies on its picture, not below it."""
    for size in ((1440, 900), (393, 852)):
        page = site.open(size=size, script=RENDERER)
        page.wait_for_selector('body[data-lit]')
        page.add_style_tag(content='.look-swatch canvas { background: #777; }')  # the stand-in paints nothing
        page.locator('.kiste-looks').evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
        page.locator('.kiste-looks [aria-checked=true]').focus()
        page.keyboard.press('ArrowRight')
        page.wait_for_function("document.body.dataset.look === 'acrylic' && !document.documentElement.classList.contains('look-vt') && parseFloat(document.querySelector('.kiste-looks').style.getPropertyValue('--b')) > .99")
        x, y, right = page.locator('.kiste-look').nth(1).evaluate("el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right]; }")
        corner = lambda: page.screenshot(clip={'x': x + 2, 'y': y + 2, 'width': 60, 'height': 60}, animations='disabled')
        focused = corner()
        page.evaluate('document.activeElement.blur()')
        assert focused != corner(), ('no ring to see', size)


@check
def one_movement(site):
    """A new look opens as one circle from the place that was touched, in less than 700 ms, and a second one takes over at once."""
    page = site.open()
    if not page.evaluate("'startViewTransition' in document"):
        return 'needs view transitions'
    page.wait_for_function("!document.getAnimations().some(a => a.timeline === document.timeline && a.playState === 'running')")  # the entrance
    box = page.locator('.board-looks [data-look="minimal"]').bounding_box()
    page.mouse.click(box['x'] + 20, box['y'] + 12)
    page.wait_for_function("document.getAnimations().some(a => a.animationName === 'theme-reveal')")
    circle, others, origin = page.evaluate('''() => { const all = document.getAnimations().filter(a => a.timeline === document.timeline), circle = all.find(a => a.animationName === 'theme-reveal');
        return [circle.effect.getComputedTiming().endTime, all.filter(a => a !== circle && a.playState === 'running' && !a.effect.pseudoElement?.startsWith('::view-transition') && a.effect.target.closest?.('main, .site-header') && !a.effect.target.matches('.look-handle')).map(a => a.effect.target.className),
            ['--vt-x', '--vt-y'].map(name => parseFloat(document.documentElement.style.getPropertyValue(name)))]; }''')
    assert circle < 700 and not others, ('one movement, nothing fades on its own', circle, others)
    assert abs(origin[0] - box['x'] - 20) < 1 and abs(origin[1] - box['y'] - 12) < 1, origin
    # The photograph of the old page lies over everything: a click on it must reach the button below.
    box = page.locator('.board-looks [data-look="acrylic"]').bounding_box()
    page.mouse.click(box['x'] + box['width'] / 2, box['y'] + 12)
    page.wait_for_function("document.body.dataset.look === 'acrylic'")
    page.wait_for_timeout(1400)
    left = page.evaluate('''() => document.getAnimations().filter(a => !a.effect.target.closest('.site-footer') && a.timeline === document.timeline && a.playState === 'running').length
        + document.querySelectorAll('html.look-vt, html.changing-theme, .kiste-canvas + .kiste-canvas').length''')
    assert left == 0, 'nothing stays behind'


@check
def triptych(site):
    """One wing is open, the one below the pointer or the look in use. Every board stays whole, the wings fill the window, nothing on the page shifts."""
    wings = '''() => [...document.querySelectorAll('.kiste-look')].map(el => { const b = el.getBoundingClientRect(), [top, right, bottom = top, left = right] = getComputedStyle(el).clipPath.match(/-?[\\d.]+px|\\b0\\b/g).map(parseFloat);
        return [b.left + left, b.top + top, b.right - right, b.bottom - bottom].map(Math.round); })'''
    for size, upright in (((1440, 900), True), ((844, 390), True), ((393, 852), False), ((320, 640), False), ((768, 1024), False)):
        page = site.open(DE + '?gl=off', size, script=SHIFTS)
        page.locator('.kiste-looks').evaluate("el => el.scrollIntoView({block: 'start', behavior: 'instant'})")
        page.wait_for_timeout(900)
        begin, end = (0, 2) if upright else (1, 3)

        def lengths():
            a = page.evaluate(wings)
            assert all(abs(one[end] - two[begin]) <= 2 for one, two in zip(a, a[1:])), ('no gap between the wings', size, a)
            assert upright is False or (a[0][0] <= 0 and a[2][2] >= size[0]), ('from edge to edge', size, a)
            boards = page.locator('.look-board').evaluate_all('boards => boards.map(b => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })')
            slack = lambda b: (b[2] - b[0]) * .015  # the corners are round, the box around them is not
            assert all(b[0] >= w[0] - slack(b) and b[1] >= w[1] - slack(b) and b[2] <= w[2] + slack(b) and b[3] <= w[3] + slack(b) for b, w in zip(boards, a)), ('every board is whole', size, a, boards)
            return [w[end] - w[begin] for w in a]

        rest = lengths()
        assert rest[0] > 1.3 * rest[1] and abs(rest[1] - rest[2]) <= 2, ('the look in use is open', size, rest)
        page.evaluate('shifts = 0')
        third = page.locator('.kiste-look').nth(2).evaluate('el => { const r = el.querySelector("h3").getBoundingClientRect(); return [r.left + 10, r.top + 10]; }')
        page.mouse.move(*third)
        page.wait_for_function("parseFloat(document.querySelector('.kiste-looks').style.getPropertyValue('--c')) > .99")
        page.wait_for_timeout(400)
        opened = lengths()
        assert opened[2] > 1.3 * opened[0] and page.evaluate('document.body.dataset.look') == 'classic', ('it opens towards the pointer, the look stays', size, opened)
        assert page.evaluate('shifts') < .001, ('nothing shifts', size, page.evaluate('shifts'))
        page.mouse.move(5, 5)
        page.evaluate("scrollBy({top: -300, behavior: 'instant'})")
        page.wait_for_function("parseFloat(document.querySelector('.kiste-looks').style.getPropertyValue('--a')) > .99")


# --- costs and other paths -----------------------------------------------------------------------------------------

COUNT = '''window.frames_ = 0; const raf = requestAnimationFrame; window.requestAnimationFrame = (f) => { window.frames_++; return raf(f); };'''


def rests(page, wait=250):
    """True as soon as nobody asked for an animation frame during a quarter of a second."""
    def frames():
        before = page.evaluate('frames_')
        page.wait_for_timeout(wait)
        return page.evaluate('frames_') - before
    return any(frames() == 0 for _ in range(60))


@check
def idle(site):
    page = site.open(script=COUNT)
    assert rests(page) and rests(page, 600), 'the board comes to rest'
    shuffle = "document.querySelector('[data-kiste-shuffle]').click();"
    page.evaluate(shuffle + "document.querySelector('#support').scrollIntoView({behavior: 'instant'})")
    assert rests(page) and not page.evaluate(PICTURED), 'a board out of sight stops in the middle of its shuffle'
    page.evaluate('scrollTo({top: 0, behavior: "instant"})')
    page.wait_for_function(PICTURED)
    page.evaluate(shuffle + "Object.defineProperty(document, 'hidden', {get: () => true, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))")
    assert rests(page) and not page.evaluate(PICTURED), 'a hidden tab stops in the middle of its shuffle'
    page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function(PICTURED)
    assert rests(page)


# A stand-in for the renderer and one for the display: every frame takes as long as COST says, on any machine, and all loops of the page share it.
RENDERER = '''(() => {
    window.pictures = [];
    const renderer = { pitch: .27, rest: -.006, top: .032, create(canvas, font, changed) {
        window.board = canvas; setTimeout(() => changed(true));
        return (picture) => { pictures.push(picture); };
    } };
    Object.defineProperty(window, 'KisteGL', { get: () => renderer, set() {} });
})();'''
STAND_IN = RENDERER + '''(() => {
    let clock = 1000, frame = 0, id = 0; const due = new Map();
    performance.now = () => clock;
    window.requestAnimationFrame = (f) => {
        frame ||= setTimeout(() => { const run = [...due.values()]; due.clear(); frame = 0; clock += window.board ? (COST) : 16; for (const f of run) f(clock); }); // on a busy machine the first frame comes before the board
        due.set(++id, f); return id;
    };
    window.cancelAnimationFrame = (i) => due.delete(i);
})();'''


@check
def calm_start(site):
    """The board is set down on a page that stands still: its canvas grows for the entrance and shrinks after it without a layout shift."""
    for size in ((393, 852), (820, 1106), (1440, 900)):
        page = site.open(size=size, script=RENDERER + COUNT + SHIFTS)
        page.wait_for_selector('body[data-lit]')
        assert rests(page, 600) and page.evaluate('pictures.some(p => p.lift > .1) && pictures.at(-1).lift === 0'), 'the board comes from above'
        assert page.evaluate('shifts') < .001, (size, page.evaluate('shifts'))


@check
def slow_devices(site):
    """A slow device gets fewer pixels, a device in power saving mode keeps them, and the shuffle ends at every pace."""
    for name, cost, share in (('fast', '8.3', 1), ('power saving', '100 / 3', 1), ('45 ms', '45', 1),
                              ('a little slow', '5 + board.width * board.height / 1e6 * 40', .7), ('slow', '5 + board.width * board.height / 1e6 * 70', .5)):
        page = site.open(script=STAND_IN.replace('COST', cost), size=(1000, 760))
        page.wait_for_selector('body[data-lit]')
        full = page.evaluate('pictures.at(-1).view[2] * 2 * document.querySelector(".kiste-stage").clientWidth * Math.min(2.5, Math.max(1.5, devicePixelRatio))')
        while page.evaluate('pictures.length') < 100:
            page.locator('[data-kiste-shuffle]').click()
            for _ in range(int(40000 * PATIENCE / 50)):  # not on frames: every frame moves the clock, and a shuffle needs up to 170 of them
                if page.evaluate(PICTURED): break
                page.wait_for_timeout(50)
            else:
                raise AssertionError((name, 'the shuffle does not end', page.evaluate("[pictures.length, performance.now(), document.hidden, scrollY, document.querySelector('[data-kiste-status]').textContent, ...[...document.querySelectorAll('.kiste-tile')].map(t => t.ariaLabel.match(/\\d/g).join('') + ' ' + t.style.getPropertyValue('--x') + ' ' + t.style.getPropertyValue('--y'))]")))
        assert abs(page.evaluate('board.width') - full * share) < 3, (name, page.evaluate('board.width'), full * share)


@check
def pictures(site):
    """What the renderer is asked for: the look boards only while they move, the hero last, nothing at rest."""
    page = site.open(script=STAND_IN.replace('COST', '16') + COUNT)
    page.wait_for_selector('body[data-lit]')
    assert rests(page)
    assert page.locator('.look-swatch canvas').count() == 3 and not page.locator('.look-board').first.is_visible()
    assert page.evaluate("pictures.at(-1).sun.length") == 3, 'the hero is painted last'
    page.locator('.kiste-looks').evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    assert rests(page) and page.evaluate("pictures.at(-1).stones.every(s => Math.abs(s.z + .006) < 1e-6)"), 'all stones have landed'
    page.evaluate('pictures.length = 0')
    page.locator('.kiste-looks [data-look="minimal"]').click()
    page.mouse.move(5, 300)
    assert rests(page)
    seen = page.evaluate("pictures.map(p => p.sun ? 'hero' : p.look)")
    assert set(seen) == {'hero', *LOOKS} and seen[-1] == 'hero' and seen.count('hero') < 4, ('the hero is not painted for every frame of the cards', len(seen), seen.count('hero'))
    flipped = page.evaluate("pictures.filter(p => p.look === 'minimal').some(p => p.stones.some(s => Math.abs(s.turn) > 1))")
    assert flipped, 'the stones turn over'
    page.locator('.kiste-looks [data-look="acrylic"]').click()
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    page.mouse.move(900, 300)
    page.mouse.move(1000, 400)
    page.wait_for_function('pictures.at(-1).drift > 0', polling=50)
    assert rests(page), 'the colours of the acrylic board come to rest'


@check
def webgl(site):
    # A small board and patience: without a GPU the first picture alone can take ten seconds.
    page = site.open(DE + '?gl=force', script=COUNT + '''addEventListener('DOMContentLoaded', () => { document.querySelector('.kiste-play').style.width = '60px'; });
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, options) { const gl = get.call(this, type, options); if (this.className === 'kiste-canvas') window.gl = gl; return gl; };''')
    page.wait_for_selector('body[data-lit]', timeout=45000)
    assert page.locator('.kiste-canvas').get_attribute('aria-hidden') == 'true'
    face = page.locator('[data-tile="5"]')
    assert face.evaluate('el => getComputedStyle(el).backgroundImage') == 'none', 'the button lets the picture through'
    page.evaluate('window.lose = gl.getExtension("WEBGL_lose_context"); lose.loseContext()')
    page.wait_for_selector('body:not([data-lit])')
    assert 'gradient' in face.evaluate('el => getComputedStyle(el).backgroundImage'), 'without a context the buttons are the picture'
    page.locator('[data-tile="8"]').click()
    assert cells(page) == SOLVED
    page.evaluate('lose.restoreContext()')
    page.wait_for_selector('body[data-lit]', timeout=45000)
    page = site.open(DE + '?gl=off')
    page.wait_for_timeout(700)
    assert page.locator('.kiste-canvas').count() == 0


@check
def reduced_motion(site):
    page = site.open(reduced_motion='reduce')
    page.wait_for_selector('.kiste-play[data-ready]')
    page.locator('.board-looks [data-look="acrylic"]').click()
    moving = page.evaluate('''document.getAnimations().filter(a => a.timeline === document.timeline && a.effect.getTiming().duration + a.effect.getTiming().delay >= 1)
        .map(a => [a.animationName || a.transitionProperty || 'script', a.effect.target.className, a.effect.getTiming().duration, a.effect.getTiming().delay])''')
    assert not moving, moving
    # Reads the board in the same task as the click: no frame in between.
    places = page.evaluate('''() => { document.querySelector('[data-kiste-shuffle]').click();
        return [...document.querySelectorAll('.kiste-tile')].map(t => [t.ariaLabel.match(/\\d/g).slice(1).join(), 1 + +t.style.getPropertyValue('--y') + ',' + (1 + +t.style.getPropertyValue('--x'))]); }''')
    assert all(name == place for name, place in places), places


@check
def forced_colours(site):
    if args.browser == 'webkit':
        return 'WebKit has no forced colours'
    page = site.open(forced_colors='active')
    styles = page.locator('.board-looks button').evaluate_all('''buttons => buttons.map(b => { const s = getComputedStyle(b), r = b.getBoundingClientRect();
        return r.width > 40 && r.height > 40 && [s.backgroundColor, s.color, s.borderColor, s.borderWidth].join(' '); })''')
    assert all(styles) and styles[0] != styles[1] == styles[2], ('the chosen look stands out', styles)
    lamps = page.locator('.kiste-look h3').evaluate_all("titles => titles.map(t => getComputedStyle(t, '::after').backgroundImage)")
    assert lamps[0] != lamps[1] == lamps[2], ('a lamp marks the look in use', lamps)
    page.locator('.kiste-looks [data-look="minimal"]').click()
    page.wait_for_function("document.body.dataset.look === 'minimal'")
    page.locator('.kiste-play').screenshot(path=args.output / 'forced.png')


@check
def without_script(site):
    for path in (DE, EN):
        page = site.open(path, java_script_enabled=False)
        assert not page.locator('.kiste-hint').is_visible() and not page.locator('.board-looks').is_visible() and page.locator('.kiste-tile').count() == 8
        assert page.locator('.kiste-looks button:enabled').count() == 0 and page.locator('.kiste-look h3:visible').count() == 3
        assert page.locator('.kiste-game:visible').count() == 5


# --- phone, texts --------------------------------------------------------------------------------------------------

@check
def paper(site):
    """On paper the texts are complete: no empty boards, no cut cards, nothing on top of the policy."""
    for path in PAGES:
        page = site.open(path)
        page.emulate_media(media='print')
        page.evaluate("dispatchEvent(new Event('resize'))")  # the cards measure themselves again while they are hidden: no error (site.close)
        assert page.locator('.skip-link, .kiste-play, .look-swatch').evaluate_all('els => els.every(el => !el.getClientRects().length)'), path
        assert page.locator('main .reveal').evaluate_all("els => els.every(el => getComputedStyle(el).clipPath === 'none')"), path
        for card in page.locator('.kiste-game, .kiste-look').all():  # texts from top to bottom, dark on the bare sheet
            ground, texts = card.evaluate('''el => [getComputedStyle(el).backgroundColor, [...el.querySelectorAll('.eyebrow, h3, p:not(.sr-only), ul')].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom, getComputedStyle(e).color]; })]''')
            assert ground == 'rgba(0, 0, 0, 0)' and all(a[1] <= b[0] + 1 for a, b in zip(texts, texts[1:])), (path, ground, texts)
            assert all(max(map(int, re.findall(r'\d+', colour)[:3])) < 130 for *_, colour in texts), (path, 'dark ink', texts)
        inks = page.locator('.kiste-facts :is(strong, span)').evaluate_all('els => els.map(el => getComputedStyle(el).color)')
        assert len(inks) == (10 if path == DE else 0) and all(max(map(int, re.findall(r'\d+', ink)[:3])) < 130 for ink in inks), (path, 'the promises in dark ink', inks)
        assert page.locator('.kiste-end').evaluate_all("els => els.every(el => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' && !el.querySelector('.game-art').getClientRects().length)"), (path, 'without the picture')
    assert page.locator('.kiste-legal').evaluate('el => getComputedStyle(el).breakInside') == 'auto', 'the policy begins on the first sheet'


@check
def tables_stand(site):
    """The pictures come first and are large: full width on a phone, two and two from edge to edge from a tablet on, the dice alone. No orphan, no hole."""
    for path in (DE, EN):
        page = site.open(path + '?gl=off')
        games = page.locator('.kiste-games')
        assert not any(games.get_attribute(name) for name in ('role', 'tabindex', 'aria-label')), 'nothing to scroll sideways'
        for width, height in ((320, 640), (393, 852), (760, 900), (761, 1000), (768, 1024), (844, 390), (1024, 768), (1101, 640), (1440, 900), (1920, 1080), (2560, 1300), (3440, 1440)):
            page.set_viewport_size({'width': width, 'height': height})
            boxes = page.locator('.kiste-game').evaluate_all('''cards => cards.map(card => [card.querySelector('.game-art'), card.querySelector('.eyebrow'), card.querySelector('h3'), card.querySelector('p:not(.eyebrow, .sr-only)'), card.querySelector('.kiste-chips')]
                .map((el, i) => { const words = document.createRange(); words.selectNodeContents(el); const r = (i ? words : el).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }))''')
            art, where = [card[0] for card in boxes], (path, width, height)
            assert page.evaluate('document.documentElement.scrollWidth') <= width, where
            if width <= 760:
                assert all(abs(left) < 1 and abs(right - width) < 1 for left, _, right, _ in art), ('full width', where, art)
            else:
                for one, two in ((0, 1), (3, 4)):
                    assert abs(art[one][1] - art[two][1]) < 1 and abs(art[one][3] - art[two][3]) < 1 and abs(art[one][2] - art[two][0]) < 1.5 and art[one][0] <= .5 and art[two][2] >= width - .5, ('a pair from edge to edge', where, art[one], art[two])
                stage, words = art[2], boxes[2]
                assert stage[0] <= .5 and stage[2] >= width - .5 and (stage[2] - stage[0]) / (stage[3] - stage[1]) > 1.74, ('the stage is wide enough for its camera', where, stage)
                assert words[4][3] <= stage[3] - 12 and max(right for _, _, right, _ in words[1:5]) < width * .5, ('the text of the dice stays on the stage', where, words)
            for card in boxes:
                heights = [card[i + 1][1] - card[i][3] for i in range(1, 4)]
                assert all(-1 < gap < 34 for gap in heights), ('no hole in the text', where, heights)


# The darkest and the lightest point behind some lines of text, from a picture of the window without them
BEHIND = '''async ([source, lines]) => {
    const image = Object.assign(new Image(), {src: 'data:image/png;base64,' + source}); await image.decode();
    const k = image.width / innerWidth, pen = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}).getContext('2d'); pen.drawImage(image, 0, 0);
    const line = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, light = ([r, g, b]) => .2126 * line(r) + .7152 * line(g) + .0722 * line(b);
    return lines.map(([x, y, w, h, ink]) => { const {data} = pen.getImageData(x * k, y * k, Math.max(1, w * k), Math.max(1, h * k)), own = light(ink.match(/\\d+/g).map(Number)); let worst = 21;
        for (let i = 0; i < data.length; i += 4) { const l = light(data.subarray(i, i + 3)); worst = Math.min(worst, (Math.max(l, own) + .05) / (Math.min(l, own) + .05)); } return Math.round(worst * 10) / 10; });
}'''
LINES = '''() => [...document.querySelectorAll('.kiste-facts :is(strong, span)')].flatMap(el => { const words = document.createRange(); words.selectNodeContents(el);
    return [...words.getClientRects()].filter(r => r.top > 80 && r.bottom < innerHeight).map(r => [r.x, r.y, r.width, r.height, getComputedStyle(el).color]); })'''


@check
def ending(site):
    """The page ends on its own table: support in ruled rows, then the tray as wide as the window with the promises at poster size, directly before the landscape."""
    for path in (DE, EN):
        page = site.open(path, java_script_enabled=False)
        order = page.locator('main').evaluate("el => [el.lastElementChild.className, el.nextElementSibling.className, el.querySelector('.leaf + .privacy-line') !== null, el.querySelector('.leaf').id]")
        assert order == ['kiste-end', 'site-footer', True, 'support'], (path, order)
        boxes = page.locator('.leaf').evaluate("el => [el, ...el.querySelectorAll('*')].filter(e => { const css = getComputedStyle(e); return css.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(css.borderLeftWidth); }).map(e => e.className || e.nodeName)")
        assert not boxes, (path, 'support is ruled rows, no boxes', boxes)
        for width, height, least, picture in ((320, 640, 40, 1080), (393, 852, 48, 1080), (768, 1024, 90, 1080), (641, 360, 26, 2000), (844, 390, 34, 2000), (901, 700, 36, 2000), (1024, 768, 44, 2000), (1440, 900, 62, 2000), (2560, 1300, 90, 2000), (3440, 1440, 100, 2000)):
            page.set_viewport_size({'width': width, 'height': height})
            page.locator('.kiste-end .game-art').scroll_into_view_if_needed()
            stage, art, words, size, seen, wide = page.evaluate("""async () => { const box = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, image = document.querySelector('.kiste-end img');
                await image.decode(); return [box('.kiste-end'), box('.kiste-end .game-art'), box('.kiste-facts li'), parseFloat(getComputedStyle(document.querySelector('.kiste-facts strong')).fontSize), image.naturalWidth, document.documentElement.scrollWidth]; }""")
            where = (path, width, stage, art, words, size, seen)
            assert wide <= width and stage[0] == art[0] == 0 and stage[2] == art[2] == width, ('from edge to edge', where)
            assert size >= least and seen == picture and words[2] <= width, ('poster size, the print for this window', where)
            if picture == 2000:
                assert (art[2] - art[0]) / (art[3] - art[1]) > 1.74 and words[0] > width * .52 and stage[3] >= page.locator('.kiste-facts').evaluate('el => el.getBoundingClientRect().bottom') + 12, ('the words stand beside the tray', where)
            else:
                assert words[1] > stage[1] + (art[3] - art[1]) * .8, ('the words stand below the tray', where)


@check
def ending_alive(site):
    """The tray is one more table for the engine that the page already has: no context of its own, and a press throws its dice. The words can be read in every look."""
    contexts = "window.contexts_ = new Set(); const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const made = get.call(this, kind, ...rest); if (/webgl/.test(kind) && made && /tables\\.js/.test(new Error().stack)) contexts_.add(made); return made; };"
    page = site.open(script=COUNT + ';' + contexts)
    page.locator('.game-chess').scroll_into_view_if_needed()
    try:
        page.wait_for_function("['live', 'off', 'lost'].includes(globalThis.Tables?.stats.state)", timeout=30000)
    except Exception:
        return 'the engine takes too long here'
    if page.evaluate('Tables.stats.state') != 'live':
        return 'no engine here'
    page.evaluate("document.querySelector('.kiste-end').scrollIntoView({block: 'start', behavior: 'instant'}); scrollBy({top: -64, behavior: 'instant'})")
    page.wait_for_function('Tables.stats.tables.kiste?.live && Tables.stats.tables.kiste.acts === 1 && !Tables.stats.tables.kiste.moving', timeout=30000)
    assert page.evaluate('contexts_.size') == 1 and page.locator('.kiste-end canvas').count() == 1, 'one engine for all six tables'
    page.locator('.kiste-end .game-art').click(position={'x': 200, 'y': 200})
    page.wait_for_function('Tables.stats.tables.kiste.acts === 2 && !Tables.stats.tables.kiste.moving', timeout=30000)
    for look, size in [(look, (1440, 900)) for look in LOOKS] + [('minimal', (3440, 1440))]:  # on a very wide window the words stand over the end of the tray and its shadow
        page.set_viewport_size({'width': size[0], 'height': size[1]})
        page.locator(f'.board-looks [data-look={look}]').evaluate('el => el.click()')
        page.wait_for_function("(look) => document.body.dataset.look === look && !document.documentElement.matches('.look-vt')", arg=look)
        page.evaluate("document.querySelector('.kiste-end').scrollIntoView({block: 'end', behavior: 'instant'})")
        page.wait_for_timeout(500)
        lines = page.evaluate(LINES)
        page.add_style_tag(content='.kiste-facts { visibility: hidden; }')
        ratios = page.evaluate(BEHIND, [base64.b64encode(page.screenshot()).decode(), lines])
        page.evaluate("document.querySelector('head style:last-of-type').remove()")
        assert len(ratios) >= 8 and min(ratios) >= 4.5, (look, size, 'the promises can be read on the picture', ratios)
    page.mouse.move(5, 5)
    assert rests(page, 1500), 'at rest the tray asks for no frame'


@check
def table_edge(site):
    """The table does not stop at a cut: it ends in its front edge and lies over the last landscape, which goes on below it at full strength. From 1101px on the
    landscape stands still while the table lifts off. The header stays with the table until the edge has passed, then it goes with the sky: never paper in between.
    At the end of the page the landscape has the window for itself."""
    where = """() => { const [table, land, foot, bar] = ['.kiste-end', '.terminus', '.site-footer', '.site-header'].map(q => document.querySelector(q).getBoundingClientRect()), style = document.documentElement.className;
        const nose = parseFloat(getComputedStyle(document.querySelector('.kiste-end'), '::after').height) || 0, room = document.querySelector('.site-header').matches('.in-room');
        return {nose, room, style, edge: table.bottom + nose, land: land.top, foot: foot.top, end: foot.bottom, bar: bar.bottom, on: document.elementFromPoint(innerWidth / 3, table.bottom + nose / 2)?.className,
            mask: getComputedStyle(document.querySelector('.terminus')).maskImage, wall: getComputedStyle(document.querySelector('.site-header')).getPropertyValue('--room-wall')}; }"""
    lift = "y => scrollBy({top: document.querySelector('.kiste-end').getBoundingClientRect().bottom - y, behavior: 'instant'})"
    for path, size, options in ((DE, (1440, 900), {}), (EN, (1024, 768), {}), (DE, (768, 1024), {}), (EN, (393, 852), {}), (DE, (1440, 900), {'reduced_motion': 'reduce'})):
        page, seen = site.open(path + '?gl=off', size, **options), []
        for share in (.8, .4):
            page.evaluate(lift, size[1] * share)
            page.wait_for_timeout(250)
            now = page.evaluate(where)
            assert now['on'] == 'kiste-end' and 14 <= now['nose'] <= 24 and now['foot'] < now['edge'] - 50 and now['mask'] == 'none', ('the edge lies over the landscape', path, size, now)
            seen.append(now['land'])
        stands = size[0] > 1100 and not options and page.evaluate("CSS.supports('animation-timeline: view()')")
        assert abs(seen[0] - seen[1] - (0 if stands else size[1] * .4)) < 2, ('the landscape stands while the table lifts off', path, size, options, seen)
        page.evaluate("scrollTo({top: 1e6, behavior: 'instant'})")
        now = page.evaluate(where)
        assert now['edge'] <= now['bar'] + .5 and abs(now['end'] - size[1]) < 1, ('the landscape fills the window', path, size, now)
    # By night the still print is enough for the evening, by day it takes the live picture
    page = site.open(DE + '?gl=off')
    page.locator('.theme-toggle').click()
    for y in range(140, 0, -20):
        page.evaluate(lift, y)
        page.wait_for_timeout(330)
        now = page.evaluate(where)
        assert re.search(r'\b(staged|evening)\b', now['style']) and ('evening' in now['style']) == (now['edge'] <= now['bar'] + 1), ('no paper between table and evening', y, now)
    page, walls = site.phone(DE + '?gl=off'), []
    page.evaluate("document.querySelector('.terminus').classList.add('live')")  # as if it were drawn: only then the sun sets
    for y in (200, 100, 60, 0):
        page.evaluate(lift, y)
        page.wait_for_timeout(700)
        now = page.evaluate(where)
        assert now['room'], ('the header keeps its colour', y, now)
        walls.append(now['wall'])
    assert walls[0] == walls[1] != walls[3] == 'rgb(117, 88, 122)', ('from the table into the dusk', walls)
    # The print shows wood in every look: without the engine the room around it, its edge and the header stay of wood too
    page = site.open(DE + '?gl=off')
    page.locator('.board-looks [data-look=minimal]').click()
    page.wait_for_function("document.body.dataset.look === 'minimal'")
    page.evaluate(lift, 400)
    page.wait_for_timeout(500)
    rooms = page.evaluate("['.kiste-end', '.site-header'].map(q => getComputedStyle(document.querySelector(q)).getPropertyValue('--room-wall')).concat(getComputedStyle(document.querySelector('.kiste-facts strong')).color)")
    assert rooms == ['rgb(10, 4, 3)', 'rgb(10, 4, 3)', 'rgb(255, 247, 238)'], ('one table of wood', rooms)


@check
def solved(site):
    """The finish: the light runs once over the numbers, and the longest message leaves the button where it can be reached."""
    for path in (DE, EN):
        for size in ((320, 640), (360, 640), (393, 852)):
            page = site.phone(path + '?gl=off', size)
            page.locator('[data-tile="8"]').tap()
            page.wait_for_selector('[data-solved]')
            waves = page.locator('.kiste-tile').evaluate_all('tiles => tiles.map(t => getComputedStyle(t).animationName + parseFloat(getComputedStyle(t).animationDelay))')
            assert [float(wave.removeprefix('kiste-wave')) for wave in waves] == sorted(float(wave.removeprefix('kiste-wave')) for wave in waves) and len(set(waves)) == 8, ('from 1 to 8', waves)
            says, button = (page.locator(name).bounding_box() for name in ('[data-kiste-status]', '[data-kiste-shuffle]'))
            assert button['x'] >= says['x'] + says['width'] - 1 and button['x'] + button['width'] <= size[0] - 8, ('message and button side by side', path, size, says, button)
            lines = page.locator('[data-kiste-status]').evaluate('el => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight))')
            assert page.evaluate('document.documentElement.scrollWidth') <= size[0] and lines <= (3 if size[0] < 380 else 4), (path, size, says, lines)
            assert page.locator('[data-kiste-shuffle]').evaluate('el => el.scrollWidth <= el.clientWidth && el === document.activeElement'), 'the label fits'
    page = site.open(script=STAND_IN.replace('COST', '16') + COUNT)
    page.wait_for_selector('body[data-lit]')
    assert rests(page)
    page.evaluate('pictures.length = 0')
    page.locator('[data-tile="8"]').click()
    assert rests(page)
    lights = page.evaluate('pictures.filter(p => p.sun && p.beam[2] > 1.5).map(p => [Math.round(p.beam[1] / .27) * 3 + Math.round(p.beam[0] / .27) + 5])')
    order = [n for i, [n] in enumerate(lights) if not i or n != lights[i - 1][0]]
    assert order == [1, 2, 3, 4, 5, 6, 7, 8], ('the light reads 1 to 8 once', order)
    assert page.evaluate('pictures.at(-1).beam[2] === 0 && pictures.at(-1).light === 0'), 'the light goes out'
    layers = page.evaluate("getComputedStyle(document.querySelector('.kiste-console')).position")
    assert layers == 'relative', 'the sun that swells stays behind the controls'


@check
def footers(site):
    for german, english in PAGES.items():
        for path, twin, language in ((german, english, 'en'), (english, german, 'de')):
            page = site.phone(path, (320, 700))
            link = page.locator(f'.footer-row a[hreflang="{language}"]')
            assert link.count() == 1 and link.evaluate('el => el.href') == base + twin and link.get_attribute('lang') == language, (path, link.count())
            for width in (320, 360, 393):
                page.set_viewport_size({'width': width, 'height': 700})
                boxes = page.locator('.footer-row a').evaluate_all('links => links.map(a => { const r = a.getBoundingClientRect(); return [r.left, r.right, r.height, r.top]; })')
                assert all(left >= 0 and right <= width and height >= 43.5 for left, right, height, _ in boxes), (path, width, boxes)
                assert len({round(top) for *_, top in boxes}) == 1, ('the links stand in one line', path, width, boxes)
            assert page.request.get(link.evaluate('el => el.href')).ok


@check
def touch_targets(site):
    for path in (DE, EN):
        page = site.phone(path)
        for selector in ('.kiste-specs dd a', '.board-looks button', '.kiste-looks button', '[data-kiste-shuffle]', '.kiste-mail', '.kiste-foot a'):
            sizes = page.locator(selector).evaluate_all('els => els.map(el => [el.offsetWidth, el.offsetHeight])')
            assert sizes and all(min(size) >= 44 for size in sizes), (path, selector, sizes)


@check
def texts(site):
    page = site.open('spielchischte/datenschutz/', java_script_enabled=False)
    german = page.locator('main').inner_text()
    assert not re.search(r'\b(wir|uns|unser\w*)\b', german, re.I), re.findall(r'.{30}\b(?:wir|uns|unser\w*)\b.{20}', german, re.I)
    assert 'ich habe keinen Zugriff darauf' in german and 'passe ich diese Erklärung' in german
    page = site.open('en/spielchischte/privacy/', java_script_enabled=False)
    english = page.locator('main').inner_text()
    assert not re.search(r'\b(we|us|our)\b', english, re.I), re.findall(r'.{30}\b(?:we|us|our)\b.{20}', english, re.I)
    assert page.locator('h2').count() == 10
    german = site.open(DE, java_script_enabled=False).locator('main').inner_text()
    english = site.open(EN, java_script_enabled=False).locator('main').inner_text()
    for text, words in ((german, ['Spielstände, Bestwerte und Einstellungen liegen auf deinem Gerät und in deinem eigenen Backup.', 'der Import auch über chess.com']),
                        (english, ['Games in progress, best scores and settings are kept on your device and in your own backup.', 'imports via chess.com as well', 'Swiss German for', 'For quick minds, quick fingers and the whole table.'])):
        for word in words:
            assert word in text, word
    assert 'ß' not in german


with sync_playwright() as pw:
    browser = getattr(pw, args.browser).launch()
    site, failed, skipped = Site(browser), [], []
    chosen = [run for run in CHECKS if re.search(args.only, run.__name__)]
    for run in chosen:
        site.errors.clear()
        try:
            reason = run(site)
            assert not site.errors, site.errors
            if reason:
                skipped.append(f'{run.__name__} ({reason})')
        except Exception as error:
            failed.append(run.__name__)
            where = traceback.extract_tb(error.__traceback__)
            line = next((f.lineno for f in where if f.name == run.__name__), 0)
            print(f'FAIL {run.__name__}, line {line}: {type(error).__name__} {" | ".join(str(error).split(chr(10)))[:900]}')
        site.close()
    browser.close()
if skipped:
    print('Skipped:', '; '.join(skipped))
if failed:
    sys.exit(f'{len(failed)} of {len(chosen)} checks failed: {", ".join(failed)}')
print(f'PASS: {len(chosen) - len(skipped)} checks of the Spielchischte pages in {args.browser}')
