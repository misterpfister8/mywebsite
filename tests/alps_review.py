"""Live landscapes: start, idle, sun, views, viewer, focus session, footer, lost context and every way out.

?gl=alps forces the engine on a software renderer, so the suite also runs without a GPU.
"""
import argparse
import base64
from concurrent.futures import ProcessPoolExecutor, as_completed
import math
import os
from pathlib import Path
import re
import traceback

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/alps'))
parser.add_argument('--part', help='run only the part with this name')
args = parser.parse_args()
base = args.base_url.rstrip('/') + '/'
args.output.mkdir(parents=True, exist_ok=True)
PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card
expect.set_options(timeout=5000 * PATIENCE)

COUNT = """
window.frames_ = 0;
const raf = window.requestAnimationFrame;
window.requestAnimationFrame = done => raf(now => { window.frames_++; done(now); });
document.addEventListener('skylight', event => { window.sky = event.detail; });
"""
LIVE = "document.documentElement.classList.contains('live-alps') && !document.querySelector('.scenery.still')"
# Mean colour and spread of what the visitor sees; a resting WebGL canvas cannot be read directly.
PICTURE = """async source => {
  // The pages forbid every fetch (content policy), so the picture is unpacked by hand.
  const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(source.split(',')[1]), sign => sign.charCodeAt(0))], {type: 'image/png'}));
  const copy = document.createElement('canvas');
  copy.width = 48; copy.height = 32;
  const pen = copy.getContext('2d', {willReadFrequently: true});
  pen.drawImage(picture, 0, 0, 48, 32);
  const data = pen.getImageData(0, 0, 48, 32).data, sum = [0, 0, 0];
  let low = 255, high = 0;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] / (data.length / 4);
    low = Math.min(low, data[i + 1]); high = Math.max(high, data[i + 1]);
  }
  return {mean: sum, spread: high - low};
}"""


def look(page, selector):
    shot = base64.b64encode(page.locator(selector).screenshot()).decode()
    return page.evaluate(PICTURE, f'data:image/png;base64,{shot}')


def settle(page, ms=500, tries=60):
    """Wait until no frame is requested any more."""
    for _ in range(tries):
        before = page.evaluate('frames_')
        page.wait_for_timeout(ms)
        if page.evaluate('frames_') == before:
            return
    raise AssertionError('The picture never comes to rest')


class Visit:
    """One browser per part; the parts run side by side."""
    def __init__(self, browser):
        self.browser, self.errors = browser, []

    def open(self, query='?gl=alps', path='', script='', **context):
        options = dict(viewport=dict(width=760, height=560), locale='de-CH', color_scheme='light', reduced_motion='no-preference')
        options.update(context)
        ctx = self.browser.new_context(**options)
        ctx.add_init_script(COUNT + script)
        page = ctx.new_page()
        page.asked = []
        page.on('request', lambda request: page.asked.append(request.url))
        page.on('pageerror', lambda error: self.errors.append(str(error)))
        page.goto(base + path + query)
        return page


def five_landscapes(visit):
    # Every landscape compiles, and day, dusk and night are three different pictures.
    page = visit.open()
    looks = page.evaluate("""async () => {
      const engine = Alps.compositor(), out = {};
      engine.canvas.width = 144; engine.canvas.height = 65;
      const copy = document.createElement('canvas');
      copy.width = 144; copy.height = 65;
      const pen = copy.getContext('2d', {willReadFrequently: true});
      for (const view of ['flight', 'lake', 'rail', 'pass', 'valley']) {
        engine.use(await engine.prepare(view, 1));
        out[view] = [0, .5, 1].map(t => {
          engine.draw({t, fog: 0});
          pen.drawImage(engine.canvas, 0, 0);
          const data = pen.getImageData(0, 0, 144, 65).data;
          let sum = 0, low = 765, high = 0;
          for (let i = 0; i < data.length; i += 4) { const v = data[i] + data[i + 1] + data[i + 2]; sum += v / (data.length / 4); low = Math.min(low, v); high = Math.max(high, v); }
          return [Math.round(sum), high - low];
        });
      }
      engine.dispose();
      return out;
    }""")
    for view, ((day, d1), (dusk, d2), (night, d3)) in looks.items():
        assert min(d1, d2, d3) > 250, f'{view}: flat picture {looks[view]}'
        assert day > dusk + 25 and dusk > night - 40 and day > night + 90, f'{view}: no course of the day {looks[view]}'


def hero(visit):
    page = visit.open()
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    # Start: one canvas, the still print goes, then complete rest.
    assert page.locator('.alps').count() == 1 and page.locator('.landscape > .alps').count() == 1
    assert page.locator('.landscape .scenery').count() == 1
    page.wait_for_timeout(5200)
    settle(page)
    assert look(page, '.landscape')['spread'] > 60

    # The sun is a handle: a short pull springs back, a full one makes it night.
    def sun():
        box = page.locator('.day-switch').bounding_box()
        return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    page.evaluate('scrollTo(0, 0)')
    x, y = sun()
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y + 14, steps=4); page.wait_for_timeout(200)
    assert page.evaluate('sky') > .02, 'The sun does not follow'
    page.mouse.up(); page.wait_for_function('sky < .01')
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    settle(page)
    x, y = sun()
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y + 150, steps=12); page.mouse.up()
    expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
    page.wait_for_function('sky > .99', timeout=15000 * PATIENCE)
    settle(page)
    page.screenshot(path=args.output / 'night.png')
    # Click and keyboard do the same.
    page.locator('.day-switch').focus(); page.keyboard.press('Enter')
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    page.wait_for_function('sky < .01', timeout=15000 * PATIENCE)

    # The next landscape comes out of the clouds, and it stays for the visit.
    before = look(page, '.landscape')['mean']
    page.locator('.view-switch [data-step="1"]').click()
    expect(page.locator('.landscape .scenery')).to_have_attribute('data-view', 'lake', timeout=15000 * PATIENCE)
    expect(page.locator('.landscape .scenery')).to_have_count(1)
    settle(page)
    after = look(page, '.landscape')['mean']
    assert max(abs(a - b) for a, b in zip(before, after)) > 8, (before, after)
    page.reload(); page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    expect(page.locator('.landscape .scenery')).to_have_attribute('data-view', 'lake')
    expect(page.locator('.view-title')).to_contain_text('Bergsee')


def takeover(visit):
    """The live picture takes over from the print where it lies, and neither the landscape nor the balloon is gone for a frame."""
    page = visit.open('?gl=off')
    assert page.evaluate("(l => Math.abs(l.getBoundingClientRect().width - l.offsetWidth) < 1)(document.querySelector('.landscape'))"), 'the print is scaled, the live picture is not'
    for width, height in ((1440, 900), (393, 852)):  # of a layer that goes with the scroll Safari paints its own box only: the sky has to be that box, as wide as the print and up to the header
        page.set_viewport_size(dict(width=width, height=height))
        top, apart, box = page.evaluate("""() => { const [sky, print] = ['.zenith', '.landscape'].map(name => document.querySelector(name).getBoundingClientRect());
          return [sky.top, Math.abs(sky.left - print.left) + Math.abs(sky.right - print.right) + Math.abs(sky.bottom - print.bottom), getComputedStyle(document.querySelector('.zenith')).backgroundImage]; }""")
        assert top <= 0 and apart < 1 and 'gradient' in box, ('the sky does not lie behind the print up to the header', width, top, apart, box)
    page.context.close()
    page = visit.open(script="""window.gaps_ = 0; window.late_ = [];
      new PerformanceObserver(list => list.getEntries().forEach(e => { if (e.element?.matches('.still')) late_.push(Math.round(e.startTime)); })).observe({type: 'largest-contentful-paint', buffered: true});
      const step = () => { // the printed balloon may only go when the mesh stands there opaque
        const balloon = document.querySelector('.landscape .vehicle'), mesh = balloon?.querySelector('.envelope:not([hidden])'), print = balloon && getComputedStyle(balloon, '::after');
        if (balloon && !(print.backgroundImage.includes('balloon-') && print.opacity === '1') && !(mesh && getComputedStyle(mesh).opacity === '1')) gaps_++;
        requestAnimationFrame(step); }; requestAnimationFrame(step);""")
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    page.wait_for_timeout(1500)
    assert page.evaluate('[gaps_, late_]') == [0, []], page.evaluate('[gaps_, late_]')
    page.context.close()


def flight(visit):
    # The first scroll is a flight: the picture stays, the copy leaves, the camera moves in and the sun sinks.
    page = visit.open(viewport=dict(width=1100, height=700))
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    page.wait_for_timeout(5200)
    settle(page)

    def at(share):
        page.evaluate("""share => { const hero = document.querySelector('.hero'), deck = document.querySelector('.deck');
          scrollTo({top: share * (hero.offsetHeight - deck.offsetHeight), behavior: 'instant'}); }""", share)
        page.wait_for_timeout(300)
        settle(page)
        return page.evaluate("""() => { const box = s => document.querySelector(s).getBoundingClientRect(), header = box('.site-header').bottom;
          return {deck: box('.deck').top - header, copy: box('.hero-actions').bottom - header, size: box('.landscape .vehicle').width, sky, scroll: scrollY}; }""")
    rest, half, end = at(0), at(.5), at(1)
    assert end['scroll'] > 380, end
    assert max(abs(spot['deck']) for spot in (rest, half, end)) < 2, ('The picture does not stay', rest, half, end)
    assert half['copy'] < rest['copy'] - 180 and end['copy'] < 0, ('The copy does not leave', rest, half, end)
    assert rest['size'] * 1.12 < half['size'] * 1.06 < end['size'], ('The camera does not move in', rest, half, end)
    assert rest['sky'] < .01 and .02 < half['sky'] < end['sky'] < .4, ('The sun does not sink', rest, half, end)
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    # The lines that are left always keep the mist behind them.
    for share in (.2, .4):
        spot = at(share)
        lines = page.locator('.hero-actions').bounding_box()
        strip = page.screenshot(clip=dict(x=lines['x'] - 14, y=max(80, lines['y'] - 30), width=10, height=60))
        assert min(page.evaluate(PICTURE, f'data:image/png;base64,{base64.b64encode(strip).decode()}')['mean']) > 215, (share, spot)
    # The viewer opens from the middle of the flight and gives the picture back where it was.
    before = at(.5)
    page.locator('#expandView').click()
    page.wait_for_function('document.querySelector(".screen .alps").offsetWidth === innerWidth')
    page.wait_for_function('sky < .01', timeout=20000 * PATIENCE)
    page.keyboard.press('Escape')
    expect(page.locator('#cinema')).to_be_hidden(timeout=15000 * PATIENCE)
    settle(page)
    after = page.evaluate("({size: document.querySelector('.landscape .vehicle').getBoundingClientRect().width, sky, scroll: scrollY})")
    assert abs(after['size'] - before['size']) < 2 and abs(after['sky'] - before['sky']) < .02 and after['scroll'] == before['scroll'], (before, after)
    # Back at the top everything is as it was.
    back = at(0)
    assert abs(back['size'] - rest['size']) < 1 and back['sky'] < .01, (rest, back)
    page.context.close()

    # The first screen ends exactly at the lower edge of the window, on a laptop, an upright tablet and a phone.
    for width, height in ((1440, 789), (820, 1106), (393, 659)):
        page = visit.open('?gl=still', viewport=dict(width=width, height=height))
        edge = page.evaluate("document.querySelector('.deck').getBoundingClientRect().bottom - innerHeight")
        assert abs(edge) < 3, (width, height, edge)
        page.context.close()
    # Without a live picture there is nothing to fly through.
    for query, options in (('?gl=off', {}), ('', {}), ('?gl=alps', {'reduced_motion': 'reduce'})):
        page = visit.open(query, **options)
        page.wait_for_timeout(1500)
        assert page.evaluate("document.querySelector('.hero').offsetHeight - document.querySelector('.deck').offsetHeight") == 0, (query, options)
        page.context.close()


def rooms(visit):
    page = visit.open()
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    # The viewer borrows the same canvas and gives it back.
    page.locator('#expandView').click()
    expect(page.locator('.screen > .alps')).to_have_count(1)
    assert page.locator('.landscape > .alps').count() == 0
    page.wait_for_function('document.querySelector(".screen .alps").offsetWidth === innerWidth')
    page.locator('[data-play]').click()
    settle(page)
    shift = page.locator('.screen .scenery').last.bounding_box()['x']
    page.mouse.move(60, 330); page.mouse.down(); page.mouse.move(150, 330, steps=6); page.mouse.up()
    assert page.locator('.screen .scenery').last.bounding_box()['x'] > shift + 10
    page.keyboard.press('Escape')
    expect(page.locator('#cinema')).to_be_hidden(timeout=15000 * PATIENCE)
    expect(page.locator('.landscape > .alps')).to_have_count(1)
    expect(page.locator('#expandView')).to_be_focused()

    # A focus session moves the sun; at half time it is half way to the ridge.
    page.evaluate("sessionStorage.setItem('mp.focus.v1', JSON.stringify({minutes: 10, left: 300000, until: 0}))")
    page.reload(); page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    page.locator('#focusOpen').click()
    page.wait_for_function('Math.abs(sky - .25) < .02', timeout=20000 * PATIENCE)
    page.locator('#focus [data-close]').click()
    expect(page.locator('#focus')).to_be_hidden(timeout=15000 * PATIENCE)
    page.wait_for_function('sky < .01', timeout=15000 * PATIENCE)


def footer_and_loss(visit):
    page = visit.open()
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    # Out of sight nothing is drawn, and the page ends in its own live landscape.
    page.evaluate("document.querySelector('#apps')?.scrollIntoView({behavior: 'instant'})")
    page.wait_for_timeout(600)
    settle(page)
    page.evaluate('scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"})')
    expect(page.locator('.terminus.live > .alps')).to_have_count(1, timeout=30000 * PATIENCE)
    page.wait_for_timeout(4200)
    settle(page)
    assert look(page, '.terminus')['spread'] > 60

    # A lost context hands over to the still print and returns.
    page.evaluate('scrollTo({top: 0, behavior: "instant"})')
    page.evaluate("window.gpu = document.querySelector('.landscape .alps').getContext('webgl').getExtension('WEBGL_lose_context'); gpu.loseContext()")
    page.wait_for_function("!document.documentElement.classList.contains('live-alps')")
    assert page.evaluate("getComputedStyle(document.querySelector('.landscape .scenery')).backgroundImage").count('flight-day') > 0
    page.evaluate('gpu.restoreContext()')
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)

    # An iPhone drops the context in the background: a running session and an open viewer stay open.
    for opener, box, picture in (('#focusOpen', '#focus', '.focus-image'), ('#expandView', '#cinema', '.screen')):
        page.locator(opener).click()
        expect(page.locator(f'{picture} > .alps')).to_have_count(1)
        if box == '#focus':
            page.keyboard.press('Space')
        else:  # the worst moment: the hint beside the sun stands there
            page.locator('.sun-tip').wait_for(state='attached', timeout=20000 * PATIENCE)
        page.evaluate("p => { window.gpu = document.querySelector(p + ' .alps').getContext('webgl').getExtension('WEBGL_lose_context'); gpu.loseContext(); }", picture)
        page.wait_for_function("!document.documentElement.classList.contains('live-alps')")
        assert page.locator(box).evaluate('box => box.open')
        assert 'flight-day-open' in page.locator(f'{picture} .scenery').evaluate('el => getComputedStyle(el).backgroundImage')
        page.evaluate('gpu.restoreContext()')
        page.wait_for_function("document.documentElement.classList.contains('live-alps')", timeout=30000 * PATIENCE)
        expect(page.locator(f'{picture} > .alps')).to_have_count(1)
        if box == '#focus':
            assert ':' in page.locator('#focusOpen span').inner_text()
        page.keyboard.press('Escape')
        expect(page.locator(box)).to_be_hidden(timeout=15000 * PATIENCE)
        expect(page.locator('.landscape > .alps')).to_have_count(1)

    # Lost in the middle of a change: the caption returns to the landscape on show and the arrows still work.
    page.locator('.hero [data-step="1"]').click()
    page.evaluate("window.gpu = document.querySelector('.landscape .alps').getContext('webgl').getExtension('WEBGL_lose_context'); gpu.loseContext()")
    page.wait_for_function("!document.documentElement.classList.contains('live-alps')")
    assert 'Alpenflug' in page.locator('.view-title').inner_text()
    page.locator('.hero [data-step="1"]').click()
    expect(page.locator('.landscape .scenery[data-view=lake]')).to_have_count(1, timeout=15000 * PATIENCE)
    page.context.close()


def still_prints(visit):
    # Ways out: switched off, reduced motion, saved data. No engine, no painter, a complete print.
    for name, query, options in (('off', '?gl=off', {}), ('reduced', '', {'reduced_motion': 'reduce'}), ('software', '', {})):
        page = visit.open(query, **options)
        page.wait_for_timeout(1800)
        assert page.locator('.alps').count() == 0, name
        assert not [url for url in page.asked if 'alps-paint' in url], name
        page.evaluate('scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"})')
        expect(page.locator('.terminus.near')).to_have_count(1)
        page.context.close()
    # The header knows how dark the print behind it is, also after a change of the colours.
    page = visit.open('?gl=off', viewport=dict(width=1440, height=800))
    page.evaluate('scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"})')
    page.wait_for_function("document.documentElement.matches('.pale:not(.evening)')")
    page.locator('.theme-toggle').click()
    page.wait_for_function("document.documentElement.matches('.evening:not(.pale)')")
    page.context.close()
    # On upright screens the print shows the same part of the landscape as the live picture that takes over from it: its vehicle stands in the same place.
    for size in ((402, 714), (820, 1180)):
        for path in ('', 'sechserrechner/', 'sleepcalculator/', 'spielchischte/', 'wisperpfister/'):
            spots = []
            for query in ('?gl=off', '?gl=alps'):
                page = visit.open(query, path=path, viewport=dict(width=size[0], height=size[1]))
                page.evaluate('scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"})')
                expect(page.locator('.terminus.near' if query == '?gl=off' else '.terminus.live')).to_have_count(1, timeout=30000 * PATIENCE)
                if query != '?gl=off': page.wait_for_function('!document.querySelector(".terminus.near")', timeout=20000 * PATIENCE); settle(page)
                page.evaluate('scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"})'); page.wait_for_timeout(200)
                spots.append(page.evaluate('''() => { const land = document.querySelector('.terminus').getBoundingClientRect(), box = document.querySelector('.express').getBoundingClientRect(); return [box.x, box.y - land.y, box.width]; }'''))
                page.context.close()
            assert max(abs(a - b) for a, b in zip(*spots)) < 8, (size, path, spots)


def page_kinds(visit):
    # Each kind of page has its own landscape at the end.
    for path, view in (('sechserrechner/', 'pass'), ('sleepcalculator/', 'lake'), ('wisperpfister/', 'flight'), ('spielchischte/', 'rail')):
        page = visit.open(path=path, viewport=dict(width=420, height=640))
        page.evaluate('scrollTo({top: document.documentElement.scrollHeight, behavior: "instant"})')
        expect(page.locator(f'.terminus.live[data-view={view}] > .alps')).to_have_count(1, timeout=30000 * PATIENCE)
        # Past its end the page stays evening, back at its beginning paper; the little train has ridden to the end of its line.
        ground = "[getComputedStyle(document.documentElement).backgroundColor, new DOMMatrix(getComputedStyle(document.querySelector('.site-header'), '::before').transform).e]"
        colour, train = page.evaluate(ground)
        assert colour == 'rgb(8, 21, 35)' and abs(train) < 1, (colour, train)
        page.evaluate('scrollTo({top: 0, behavior: "instant"})')
        page.wait_for_function("getComputedStyle(document.documentElement).backgroundColor === 'rgba(0, 0, 0, 0)'")
        assert page.evaluate(ground)[1] <= -419
        assert not [url for url in page.asked if not url.startswith((base, 'data:', 'blob:'))], page.asked
        page.context.close()


def sleep_sky(visit):
    # The lake behind the sleep ring stands at the hour the ring shows: night at 22:50, daylight at 12:30.
    page = visit.open(path='sleepcalculator/', viewport=dict(width=1280, height=900))
    expect(page.locator('.shore.live > .alps')).to_have_count(1, timeout=30000 * PATIENCE)

    def plate(wake, bed):
        page.locator('#anchorTime').fill(wake)
        page.keyboard.press('Enter')
        expect(page.locator('#sleepResultTime')).to_have_text(bed)
        page.wait_for_timeout(900)
        settle(page)
        box = page.locator('.shore').bounding_box()
        strip = page.screenshot(clip=dict(x=box['x'], y=box['y'], width=60, height=box['height']))
        return sum(page.evaluate(PICTURE, f'data:image/png;base64,{base64.b64encode(strip).decode()}')['mean'])

    page.locator('.sleep-visual').scroll_into_view_if_needed()
    night, day = plate('07:00', '22:50'), plate('20:40', '12:30')
    assert day - night > 180, (night, day)
    assert abs(plate('07:00', '22:50') - night) < 12
    # A hand on the sun takes the sky along: noon while it is held there, night again for the bedtime once Esc gives it back.
    hold = page.locator('#dialAnchor').bounding_box()
    ring = page.locator('.sleep-clock-wrap').bounding_box()
    page.mouse.move(hold['x'] + hold['width'] / 2, hold['y'] + hold['height'] / 2)
    page.mouse.down()
    middle, reach = (ring['x'] + ring['width'] / 2, ring['y'] + ring['height'] / 2), ring['height'] * .36
    for turn in range(105, 181, 5):
        page.mouse.move(middle[0] + reach * math.sin(math.radians(turn)), middle[1] - reach * math.cos(math.radians(turn)))
    expect(page.locator('#anchorTime')).to_have_value(re.compile('^1[12]:'))
    page.wait_for_timeout(900)
    settle(page)
    box = page.locator('.shore').bounding_box()
    strip = page.screenshot(clip=dict(x=box['x'], y=box['y'], width=60, height=box['height']))
    noon = sum(page.evaluate(PICTURE, f'data:image/png;base64,{base64.b64encode(strip).decode()}')['mean'])
    page.keyboard.press('Escape')
    page.mouse.up()
    expect(page.locator('#anchorTime')).to_have_value('07:00')
    assert noon - night > 180, (night, noon)
    assert abs(plate('07:00', '22:50') - night) < 12
    # A wrong time leaves the last sky alone.
    page.locator('#anchorTime').fill('25:99')
    page.wait_for_timeout(300)
    settle(page)
    assert page.locator('.shore.live').count() == 1
    page.context.close()

    page = visit.open('?gl=off', path='sleepcalculator/')
    page.wait_for_timeout(1200)
    assert page.locator('.shore .alps').count() == 0
    assert 'twilight' in page.evaluate("getComputedStyle(document.querySelector('.shore')).backgroundImage")
    page.context.close()


IPHONE = "Object.defineProperty(navigator, 'standalone', {value: false});"  # only its Safari asks for the strips that colour the status bar
HAND = dict(viewport=dict(width=402, height=714), has_touch=True, is_mobile=True)
COLOUR = "selector => { const el = document.querySelector(selector); return el && getComputedStyle(el).backgroundColor.match(/[\\d.]+/g).slice(0, 3).map(n => getComputedStyle(el).backgroundColor.startsWith('color(') ? n * 255 : +n); }"


def near(one, other, by=3):
    return bool(one and other) and max(abs(a - b) for a, b in zip(one, other)) <= by


def status_bar(visit):
    """iOS Safari colours the clock like the topmost layer fixed to the upper edge: it must always be the colour of what lies below it."""
    wrong = []
    def check(good, *words):
        if not good: wrong.append(words)
    page = visit.open(script=IPHONE, **HAND)
    page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
    colour = lambda selector: page.evaluate(COLOUR, selector)
    jump = lambda y: (page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", y), page.wait_for_timeout(700 * PATIENCE))
    paper = {'light': [250, 246, 235], 'dark': [16, 30, 49]}
    def toggle():
        theme = page.evaluate("document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'")
        page.locator('.site-header [data-theme-toggle]').evaluate('el => el.click()')  # a click of Playwright scrolls to the sticky header first
        page.wait_for_function(f"document.documentElement.dataset.theme === '{theme}' && !document.documentElement.classList.contains('theme-vt')", timeout=15000 * PATIENCE)
        page.wait_for_timeout(500)
        return theme
    # The header is part of the sky only while the picture stands behind it, whatever happens to the light meanwhile.
    jump(300); settle(page)
    sky = colour('.site-header')
    check(not near(sky, paper['light'], 12), 'The header takes the colour of the sky', sky)
    jump(3600)
    for _ in range(2):
        theme = toggle()
        check(near(colour('.site-header'), paper[theme]), 'Far below the sky the header is paper', theme, colour('.site-header'))
    jump(300); settle(page)
    check(near(colour('.site-header'), sky, 6), 'Back in the flight without another scroll', colour('.site-header'), sky)
    # Near the end the ground of the page is the evening: the strip stays there and nowhere else. The ground shines through the toolbar, so
    # it waits for the landscape.
    jump(page.evaluate("document.querySelector('.site-footer').offsetTop - innerHeight - 40"))
    check(not page.evaluate("document.documentElement.classList.contains('at-end')"), 'Paper behind the toolbar while there is paper above it')
    jump(99999)
    page.wait_for_function("document.documentElement.classList.contains('at-end')")
    for _ in range(2):
        theme = toggle()
        check(near(colour('body > .bar'), [117, 88, 122] if theme == 'light' else paper[theme]), 'Above the page end a strip has the colour of the header: dusk by day, the night in the dark theme', theme, colour('body > .bar'))
        if theme == 'light':  # half way there the sky is rose, and so is the header; at its beginning both are paper
            line = "deep => { const end = document.querySelector('.site-footer'), sky = end.querySelector('.terminus').clientHeight - parseFloat(getComputedStyle(end.querySelector('.terminus')).getPropertyValue('--ending')); return end.getBoundingClientRect().top + scrollY - document.querySelector('.site-header').offsetHeight + sky * deep; }"
            for deep, wall in ((.1, None), (.35, [189, 167, 180])):
                jump(page.evaluate(line, deep))
                found = page.evaluate("[document.querySelector('.site-header').matches('.in-room'), getComputedStyle(document.querySelector('.nav-shell'), '::before').backgroundImage + getComputedStyle(document.querySelector('.site-header')).getPropertyValue('--room-wall')]")
                check(found[0] == bool(wall) and (not wall or near(colour('body > .bar'), wall)), 'The header goes with the sky from paper over rose to plum', deep, found)
            jump(99999)
    check(page.evaluate("!document.querySelector('body > .bar') || getComputedStyle(document.querySelector('body > .bar')).maskImage.includes('rgba(0, 0, 0, 0)')"), 'Nobody sees the strip')
    page.locator('.find-trigger').evaluate('el => el.click()')
    page.wait_for_timeout(900 * PATIENCE)
    under = [.42 * a + .58 * b for a, b in zip([117, 88, 122] if theme == 'light' else paper[theme], [4, 16, 28])]
    check(near(colour('.finder > .bar'), under), 'The search dims the clock like the header', colour('.finder > .bar'), under)
    page.keyboard.press('Escape'); page.wait_for_timeout(400 * PATIENCE)
    check(page.locator('.finder > .bar').count() == 0, 'The strip of the search goes with it')
    # The toolbar takes the ground of whatever poster lies on top at the foot of the window, down and up again, and none beside the posters
    top, end = page.evaluate("['.project-story', '#hintergrund'].map(s => document.querySelector(s).getBoundingClientRect().top + scrollY - innerHeight)")
    down, seen = [top - 200 + (end + 400 - top) * i / 14 for i in range(15)], set()
    for y in down + down[::-1]:
        page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", y); page.wait_for_timeout(260)
        ground, strips = page.evaluate('''() => { const colour = e => getComputedStyle(e).backgroundColor, top = document.elementFromPoint(6, innerHeight - 3).closest('.project-story, .app-teaser, .app-slab, .baseline');
          return [top && colour(top), [...document.querySelectorAll('body > .bar.foot')].map(colour)]; }''')
        seen.add(ground)
        check(strips == ([ground] if ground else []), 'The toolbar has the ground of the poster on top', round(y), ground, strips)
    check(len(seen) == 5, 'Four posters and the paper beside them', seen)
    # Behind the clock the colour of the room below the header goes on, and the paper again once the header has turned back to it
    strips = lambda: page.evaluate('''() => [...document.querySelectorAll('body > .bar:not(.foot)')].map(e => [getComputedStyle(e).backgroundColor.match(/[\\d.]+/g).map(Number), e.offsetHeight])''')
    walls = page.evaluate("[...document.querySelectorAll('.project-story, .app-teaser, .app-slab, .app-teaser-section .baseline')].map(e => getComputedStyle(e).getPropertyValue('--room-wall').match(/[\\d.]+/g).map(Number))")
    jump(0); tops = page.evaluate("[...document.querySelectorAll('.project-story, .app-teaser, .app-slab, .app-teaser-section .baseline')].map(e => e.getBoundingClientRect().top)")
    for wall, y in zip(walls, tops):
        jump(y); now = strips()
        check(len(now) == 1 and near(now[0][0], wall) and now[0][1] >= 10, 'The room goes on behind the clock', wall, now)
    page.evaluate("scrollTo({top: document.querySelector('#hintergrund').offsetTop - 40, behavior: 'instant'})"); page.wait_for_timeout(300); now = strips()
    check(now and near(now[-1][0], paper['light']) and now[-1][1] >= 10, 'While the header turns back the strip shows the paper', now)
    page.wait_for_timeout(700 * PATIENCE); check(not [strip for strip in strips() if strip[1] >= 10], 'Then the header is enough', strips())
    jump(0)
    check(page.locator('body > .bar').count() == 0, 'No strip in the upper half')
    # The viewer: the strip has the colour of the sky and follows the sun at once.
    page.locator('#expandView').click()
    page.wait_for_function('document.querySelector(".screen .alps")?.offsetWidth === innerWidth && sky < .01', timeout=20000 * PATIENCE)
    page.wait_for_timeout(600)
    day = colour('#cinema > .bar:not(.foot)')
    check(near(day, [255, 222, 172], 8), 'The sky goes on behind the clock', day)
    page.locator('#cinema [data-sky]').click()
    page.wait_for_function('sky > .99', timeout=20000 * PATIENCE)
    check(near(colour('#cinema > .bar:not(.foot)'), [25, 29, 64], 8), 'And turns to night with it', colour('#cinema > .bar:not(.foot)'))
    page.context.close()
    # A focus session dims the sky. Through the link the dialog is there before the picture.
    for query, open_ in (('?gl=alps#focus', False), ('?gl=alps', True)):
        page = visit.open(query, script=IPHONE, **HAND)
        page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
        if open_: page.locator('#focusOpen').click()
        page.wait_for_timeout(400)
        page.wait_for_function('Math.abs(sky - .4) < .01', timeout=20000 * PATIENCE)
        check(near(colour('#focus > .bar:not(.foot)'), [61, 44, 90], 6), 'Focus session in the light theme', query, colour('#focus > .bar:not(.foot)'))
        check(near(colour('#focus > .bar.foot'), [6, 7, 23]), 'The foot of the picture goes on behind the toolbar', query, colour('#focus > .bar.foot'))
        page.context.close()
    page = visit.open(viewport=dict(width=1100, height=700))
    page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
    page.locator('#expandView').click(); page.wait_for_timeout(500)
    check(page.locator('.bar').count() == 0, 'Other browsers get no strip')
    assert not wrong, wrong


def in_the_hand(visit):
    """Turning the phone, the keyboard over the focus session, the hint of the viewer."""
    wrong = []
    page = visit.open(**HAND)
    page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
    page.wait_for_timeout(5200); settle(page)
    # After turning there and back the first screen is the same picture, without a scroll. Mist belongs to the wide one only.
    edge = lambda: page.evaluate(PICTURE, 'data:image/png;base64,' + base64.b64encode(page.screenshot(clip=dict(x=0, y=330, width=60, height=130))).decode())['mean']
    before = edge()
    page.set_viewport_size(dict(width=814, height=402)); page.wait_for_timeout(700); settle(page)
    words = page.locator('.hero-description').bounding_box()
    mist = page.evaluate(PICTURE, 'data:image/png;base64,' + base64.b64encode(page.screenshot(clip=dict(x=words['x'] - 14, y=words['y'], width=10, height=30))).decode())['mean']
    if min(mist) < 215: wrong.append(('On its side the lines stand in the mist', mist))
    page.set_viewport_size(HAND['viewport']); page.wait_for_timeout(700); settle(page)
    if not near(edge(), before, 4): wrong.append(('The same picture after turning', before, edge()))
    # The keyboard takes half of the screen: the field for the own duration stands above it, the lines come back afterwards.
    page.locator('#focusOpen').click(); page.wait_for_timeout(1500)
    page.locator('#focus [data-custom]').click()
    page.evaluate("""() => { Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => 361}); visualViewport.dispatchEvent(new Event('resize')); }""")
    page.wait_for_timeout(1300)
    foot = page.evaluate("document.querySelector('#durationEditor').getBoundingClientRect().bottom")
    if not 300 < foot <= 361 - 8: wrong.append(('The field stands above the keyboard', foot))
    page.evaluate("() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); }")
    page.locator('#focus [data-apply]').click(); page.wait_for_timeout(600)
    if page.evaluate("document.querySelector('.focus-center').style.translate || getComputedStyle(document.querySelector('.focus-center')).translate") not in ('none', '0px'): wrong.append(('The lines come back',))
    page.context.close()
    # On its side the phone shows the whole session at once, nothing over anything, and the field rises to the upper edge at most.
    for width, height in ((568, 320), (874, 292)):
        page = visit.open('?gl=still', viewport=dict(width=width, height=height), has_touch=True, is_mobile=True)
        page.locator('#focusOpen').click(); page.wait_for_timeout(700)
        state = page.evaluate('''() => { const d = document.querySelector('#focus');
          return {more: d.scrollHeight - d.clientHeight, covered: [...d.querySelectorAll('button')].filter(b => b.checkVisibility()).filter(b => { const r = b.getBoundingClientRect();
            return !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) || r.top < 0; }).length}; }''')
        if state != {'more': 0, 'covered': 0}: wrong.append(('The focus session fits on its side', width, height, state))
        page.locator('#focus [data-custom]').click()
        page.evaluate("() => { Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => 48}); visualViewport.dispatchEvent(new Event('resize')); }")
        page.wait_for_timeout(500)
        top = page.evaluate("document.querySelector('#durationEditor').getBoundingClientRect().top")
        if not 0 <= top < 6: wrong.append(('The field stays in view on its side', width, height, top))
        page.context.close()
    # The hint of the viewer has its own ground, leaves with the first act and does not outlive the closing viewer.
    for act in ('ArrowRight', 'Escape'):
        page = visit.open()
        page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
        page.locator('#expandView').click()
        page.locator('.sun-tip').wait_for(state='attached', timeout=20000 * PATIENCE); page.wait_for_timeout(600)
        ground = page.evaluate("getComputedStyle(document.querySelector('.sun-tip span')).backgroundColor")
        if not re.match(r'rgba\(8, 26, 40, 0?\.[7-9]', ground): wrong.append(('The hint is readable on any landscape', ground))
        page.keyboard.press(act)
        try: page.wait_for_function("(tip => !tip || getComputedStyle(tip).opacity <= .25)(document.querySelector('.sun-tip'))", timeout=(5000 if PATIENCE > 1 else 1000) * PATIENCE)
        except Exception: wrong.append(('The hint leaves with the first act', act))
        page.context.close()
    # The circle of the new palette opens out of the sun while it still sinks.
    page = visit.open(viewport=dict(width=760, height=560))
    page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
    page.evaluate("window.sunk = []; document.addEventListener('themeflip', () => sunk.push(Math.abs(sky - .5)))")
    for theme in ('dark', 'light', 'dark'):
        page.locator('.site-header [data-theme-toggle]').click()
        page.wait_for_function(f"document.documentElement.dataset.theme === '{theme}' && !document.documentElement.classList.contains('theme-vt') && Math.abs(sky - {int(theme == 'dark')}) < .01", timeout=20000 * PATIENCE)
    sunk = page.evaluate('sunk')
    if not (len(sunk) == 3 and max(sunk) < .35 and (max(sunk) > .004 or PATIENCE > 1)):  # with a frame every 80 ms the sun has arrived by then
        wrong.append(('The circle opens out of the moving sun', sunk))
    assert not wrong, wrong


MIST = """
const names = new WeakMap(), pen = WebGLRenderingContext.prototype, find = pen.getUniformLocation;
pen.getUniformLocation = function (program, name) { const at = find.call(this, program, name); if (at) names.set(at, name); return at; };
let veil, sun;
window.mist = [];
for (const kind of ['uniform2f', 'uniform3f']) {
  const put = pen[kind];
  pen[kind] = function (at, ...v) {
    const name = names.get(at);
    if (name === 'veil') veil = v[0]; else if (name === 'beacon') sun = v[0]; else if (name === 'haze') mist.push([performance.now(), veil, sun, ...v]);
    return put.call(this, at, ...v);
  };
}
"""


def hand_overs(visit):
    # The picture goes home in the same step in which its dialog closes. A step later one frame would show the page without a landscape.
    wrong = []
    for button, box in (('#expandView', '#cinema'), ('#focusOpen', '#focus')):
        page = visit.open(); page.wait_for_function(LIVE, timeout=60000 * PATIENCE)
        page.evaluate("box => new MutationObserver(() => { if (!document.querySelector(box).open) window.home ??= !!document.querySelector('.landscape .alps'); }).observe(document.querySelector(box), {attributeFilter: ['open']})", box)
        for once in (True, False):
            page.evaluate('window.home = undefined'); page.locator(button).click(); page.wait_for_function(f"document.querySelector('{box} .alps')", timeout=20000 * PATIENCE); page.wait_for_timeout(700)
            page.keyboard.press('Escape')
            if not once: page.wait_for_timeout(120); page.keyboard.press('Escape')  # in a hurry
            page.wait_for_function('window.home !== undefined', timeout=20000 * PATIENCE)
            if not page.evaluate('home'): wrong.append(('The landscape is missing when the dialog closes', box, once))
            page.wait_for_function(f"!document.querySelector('{box}').matches('.leaving') && !document.querySelector('{box}').open", timeout=20000 * PATIENCE); page.wait_for_timeout(500)
        page.context.close()
    # Whoever comes back to the middle of the flight sees the print first. The camera glides from there to its place, it does not leap.
    page = visit.open(viewport=dict(width=1100, height=700))
    page.wait_for_function(LIVE, timeout=60000 * PATIENCE); page.evaluate("scrollTo({top: 500, behavior: 'instant'})"); page.wait_for_timeout(1500); settle(page)
    size = "document.querySelector('.landscape .scenery:last-child .vehicle').getBoundingClientRect().height"
    there = page.evaluate(size)
    page.context.add_init_script(f"new MutationObserver((_, eye) => {{ if (document.documentElement.classList.contains('live-alps')) {{ eye.disconnect(); requestAnimationFrame(() => {{ window.first = {size}; }}); }} }}).observe(document, {{attributes: true, subtree: true, attributeFilter: ['class']}})")
    page.reload(); page.wait_for_function('window.first', timeout=60000 * PATIENCE); first = page.evaluate('first')
    page.wait_for_function(f'Math.abs({size} - {there}) < 3', timeout=20000 * PATIENCE)
    if not first < there * .8: wrong.append(('The camera leaps after the way back', first, there))
    assert not wrong, wrong


def between_landscapes(visit):
    # The next landscape is slow to arrive. Behind the closed mist its sun and its colours wait for it, they never turn back.
    page = visit.open(script=MIST)
    page.wait_for_function(LIVE, timeout=30000 * PATIENCE)
    page.wait_for_timeout(5200)
    settle(page)
    page.route('**/sail.svg*', lambda route: (page.wait_for_timeout(1500), route.continue_()))
    page.evaluate('mist.length = 0')
    page.evaluate("document.querySelector('.hero [data-step=\"1\"]').click()")
    page.wait_for_function("mist.some(([, veil]) => veil > 1)", timeout=20000 * PATIENCE)
    settle(page)
    frames = [frame for frame in page.evaluate('mist') if frame[1]]
    for name, values in (('sun', [f[2] for f in frames]), ('colour', [f[3] for f in frames])):
        way = [(v - values[0]) / (values[-1] - values[0]) for v in values]
        back = [(round(a, 2), round(b, 2)) for a, b in zip(way, way[1:]) if b < a - .02]
        assert not back, f'{name} of the next landscape turns back: {back}'
    waiting = [f for f in frames if f[1] == 1]
    assert len(waiting) > 1 and waiting[-1][0] - waiting[0][0] > 300, f'The mist did not have to wait: {len(waiting)} pictures'

    # Held up for half a second, the mist goes on from where it stood instead of jumping to the end.
    page.evaluate('mist.length = 0')
    page.evaluate("""() => { document.querySelector('.hero [data-step="1"]').click();
      setTimeout(() => { for (const end = performance.now() + 500; performance.now() < end;); window.held = performance.now(); }, 200); }""")
    page.wait_for_function('window.held')
    settle(page)
    frames, held = page.evaluate('[mist, held]')
    before, after = [f for f in frames if f[0] < held - 490], [f for f in frames if f[0] >= held - 20]
    if len(before) > 6 and before[-1][0] - before[-3][0] < 90:  # only where the picture runs smoothly otherwise
        assert after[2][1] - before[-1][1] < .3, f'The mist jumps from {before[-1][1]:.2f} to {after[2][1]:.2f}'  # the first picture still carries the old time


def run(part):
    with sync_playwright() as p:
        browser = p.chromium.launch()
        visit = Visit(browser)
        part(visit)
        assert not visit.errors, visit.errors
        browser.close()
    return part.__name__


if __name__ == '__main__':
    parts = [hero, takeover, flight, rooms, status_bar, in_the_hand, hand_overs, footer_and_loss, between_landscapes, five_landscapes, still_prints, page_kinds, sleep_sky]
    failed = []
    with ProcessPoolExecutor(3) as pool:
        runs = {pool.submit(run, part): part.__name__ for part in parts if args.part in (None, part.__name__)}
        for done in as_completed(runs):
            error = done.exception()
            print('FAIL:' if error else 'PASS:', runs[done], *([str(error)[:600] or repr(error)] if error else []), flush=True)
            if error:
                failed.append(runs[done])
                traceback.print_exception(error)
    if failed:
        raise SystemExit(f'Failed: {", ".join(failed)}')
