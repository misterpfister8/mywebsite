"""Check motion, idle behaviour, panning and keyboard control against the local site, and that the start scene comes alive as one picture."""
import argparse
import base64
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/cinema'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'

PHONE = dict(viewport=dict(width=393, height=852), has_touch=True, is_mobile=True)
TABLET = dict(viewport=dict(width=768, height=1024), has_touch=True)
DESK = dict(viewport=dict(width=1440, height=900))
LIVE = "document.documentElement.classList.contains('live-alps') && !document.querySelector('.scenery.still')"
# Mean difference of two screenshots per colour channel. The pages forbid every fetch, so the pictures are unpacked by hand.
APART = """async pictures => {
  const [one, other] = await Promise.all(pictures.map(async source => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(source), sign => sign.charCodeAt(0))], {type: 'image/png'}));
    const pen = Object.assign(document.createElement('canvas'), {width: 60, height: 80}).getContext('2d', {willReadFrequently: true});
    pen.drawImage(picture, 0, 0, 60, 80);
    return pen.getImageData(0, 0, 60, 80).data;
  }));
  return one.reduce((sum, value, i) => sum + Math.abs(value - other[i]), 0) / (60 * 80 * 3);
}"""
COLOUR = """async source => {
  const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(source), sign => sign.charCodeAt(0))], {type: 'image/png'}));
  const pen = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d');
  pen.imageSmoothingQuality = 'high'; pen.drawImage(picture, 0, 0, 1, 1);
  return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}"""


def first_seconds(browser):
    """Whoever opens the page sees one picture that comes alive: nothing in it is swapped for something else."""
    wrong = []
    def visit(theme, script='', without=None, **kind):
        page = browser.new_context(color_scheme=theme, locale='de-CH', **kind).new_page()
        page.set_default_timeout(30000 * PATIENCE)
        # Without the nudge that the sun gives once, 3.6 seconds after the takeover: it changes the light for a moment.
        page.add_init_script("{ const later = setTimeout; window.setTimeout = (act, ms, ...more) => later(act, ms === 3600 ? 1e6 : ms, ...more); }" + script)
        if without: page.route(f'**/{without}*', lambda route: route.abort())
        page.goto(base + '?gl=alps')
        return page
    def hold(page, files):
        """Keeps every request for these files until the function it returns lets them go; that tells how many there were."""
        held, free = [], []
        page.route(files, lambda route: route.continue_() if free else held.append(route))
        def release():
            free.append(True)
            for route in held: route.continue_()
            return len(held)
        return release
    shot = lambda page, **box: base64.b64encode(page.screenshot(clip=box)).decode()
    # The printed balloon is the mesh in the pose in which it takes over, by day and by night. Here its fade stands still: until that is over nothing may turn.
    for theme in ('light', 'dark'):
        page = visit(theme, script="""const move = Element.prototype.animate;
          Element.prototype.animate = function (...way) { const run = move.apply(this, way); if (this.matches('.envelope') && !window.held) { window.held = run; run.pause(); run.currentTime = 349; } return run; };""", **DESK)
        page.wait_for_function('window.held'); page.wait_for_function(LIVE)
        page.wait_for_timeout(3000)
        box, pictures = page.locator('.landscape .scenery:last-child .vehicle').bounding_box(), []
        for hidden in ('.landscape .envelope { opacity: 0 !important }', '.landscape .vehicle::after { opacity: 0 !important } .landscape .vehicle { background: none !important }'):
            style = page.add_style_tag(content=hidden); pictures.append(shot(page, **box)); style.evaluate('el => el.remove()')
        apart = page.evaluate(APART, pictures)
        if apart > 4: wrong.append(('The printed balloon is not the one that takes over from it', theme, round(apart, 1)))
        page.context.close()
    # Behind the header and the words lies the sky of the picture from the first paint on, before the script of the landscape has run.
    for theme, kind, spots in (('light', PHONE, [(196, 4), (387, 130), (387, 300)]), ('dark', PHONE, [(196, 4)]), ('light', TABLET, [(8, 60), (8, 92)]), ('light', DESK, [(1300, 6), (1080, 120), (60, 120)])):
        colours = []
        for without in ('panorama.js', None):
            page = visit(theme, without=without, **kind)
            if not without: page.wait_for_function(LIVE)
            page.wait_for_timeout(700 if without else 2900)
            colours.append([page.evaluate(COLOUR, shot(page, x=x - 4, y=y - 4, width=8, height=8)) for x, y in spots])
            if not without and kind is PHONE and theme == 'light':  # the second button belongs to that sky as much as the header and turns in the same step
                for part in (0, .7, 1):
                    style = page.add_style_tag(content=f'.site-header, .hero-copy {{ --open: {part} !important; --zenith: rgb(50, 46, 35) !important }} .hero-actions a {{ transition: none !important }}')
                    header, button = page.evaluate("""() => ['.site-header', '.hero-actions .secondary'].map(name => {
                      const colour = getComputedStyle(document.querySelector(name)).backgroundColor;
                      return (250 - parseFloat(colour.match(/[\\d.]+/)[0]) * (colour.startsWith('color(') ? 255 : 1)) / 200; })""")
                    style.evaluate('el => el.remove()')
                    if abs(button - .55 * header) > .02 or abs(header - min(1, max(0, 3 * (part - .55)))) > .02: wrong.append(('The second button does not turn with the header', part, round(header, 2), round(button, 2)))
            page.context.close()
        for spot, first, live in zip(spots, *colours):
            if max(abs(a - b) for a, b in zip(first, live)) > 6: wrong.append(('The sky changes its colour when the picture comes alive', theme, spot, first, live))
    # Back on a page that was scrolled into the picture, the camera moves off only when the print below it has gone: before that there would be two suns.
    page = visit('light', **DESK)
    page.evaluate("""() => {
      window.places = new Set(); scrollTo({top: 420, behavior: 'instant'});
      const step = () => { const at = document.querySelector('.landscape .still') && document.querySelector('.landscape .scenery:last-child').style.transform; if (at) places.add(at); requestAnimationFrame(step); }; step(); }""")
    page.wait_for_function(LIVE); page.wait_for_timeout(1500)
    places, now = page.evaluate("[[...places], document.querySelector('.landscape .scenery:last-child').style.transform]")
    if len(places) != 1 or now in places: wrong.append(('The camera waits for the print to go, then it follows the page', len(places), now))
    # The words dissolve below the header, but at rest none of them is pale.
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})"); page.wait_for_timeout(1500)
    box = page.locator('.hero .eyebrow').bounding_box()
    pictures = [shot(page, **box)]
    page.add_style_tag(content='.hero-copy { mask: none !important }'); pictures.append(shot(page, **box))
    pale = page.evaluate(APART, pictures)
    if pale > 1: wrong.append(('The line above the name is as dark as it was printed', round(pale, 2)))
    page.context.close()
    # What the visitor does in the middle of the takeover, here with the fade standing still: the camera stays over the print, and a view that opens has the whole picture at once.
    page = visit('light', script="""const move = Element.prototype.animate;
      Element.prototype.animate = function (...way) { const run = move.apply(this, way); if (this.matches('.alps') && !window.fade) { window.fade = run; run.pause(); run.currentTime = 200; } return run; };""", **DESK)
    page.wait_for_function('window.fade'); where = "document.querySelector('.landscape .scenery:last-child').style.transform"
    page.wait_for_timeout(300); still = page.evaluate(where)
    page.evaluate("scrollTo({top: 260, behavior: 'instant'})"); page.wait_for_timeout(900)
    if page.evaluate(where) != still: wrong.append(('Two suns: the camera moves off while the print still lies below', still, page.evaluate(where)))
    page.evaluate("scrollTo({top: 0, behavior: 'instant'})"); page.wait_for_timeout(300)
    page.locator('#expandView').click(); page.wait_for_function("document.querySelector('.screen .alps')")
    seen = page.evaluate("[getComputedStyle(document.querySelector('.alps')).opacity, document.querySelectorAll('.scenery.still').length]")
    if seen != ['1', 0]: wrong.append(('The panorama view opens on a picture that is still fading in', seen))
    page.context.close()
    # An arrow pressed while the live picture is being set up, and the next print is still on its way when that takes over.
    page = browser.new_context(color_scheme='light', locale='de-CH', **DESK).new_page()
    page.set_default_timeout(30000 * PATIENCE); release = hold(page, '**/lake-day*'); page.goto(base + '?gl=alps')
    page.wait_for_function("document.documentElement.classList.contains('has-panorama')"); page.locator('[data-step="1"]').click()
    page.wait_for_function(LIVE); late = release()
    page.wait_for_function("document.querySelector('.landscape .scenery:last-child').dataset.view === 'lake'"); page.wait_for_timeout(1200)
    if not late or page.locator('.landscape .alps').count() != 1: wrong.append(('The late print throws the live picture out of the page', late))
    page.context.close()
    # Whoever chose another landscape before never sees the first one, however late the scripts come.
    context = browser.new_context(color_scheme='light', locale='de-CH', **DESK)
    context.add_init_script("sessionStorage.setItem('mp.view.v1', 'lake')"); page = context.new_page()
    page.set_default_timeout(30000 * PATIENCE); release = hold(page, '**/panorama.js*'); page.goto(base + '?gl=off', wait_until='commit')
    page.wait_for_function("document.querySelector('link[href*=lake-day]')"); page.wait_for_timeout(900)
    due, late = page.evaluate("document.documentElement.classList.contains('print-due')"), release()
    page.wait_for_function("!document.documentElement.classList.contains('print-due')")
    now = page.evaluate("document.querySelector('.landscape .scenery:last-child').dataset.view")
    if not late or not due or now != 'lake': wrong.append(('The first landscape shows before the chosen one', late, due, now))
    context.close()
    # A first visit draws the name before it builds the picture. From the other language the same picture is expected: nobody waits for a quiet moment then.
    page = visit('light', script="""const context = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...way) { if (this.className === 'alps') window.asked ??= performance.now(); return context.apply(this, way); };""", **DESK)
    page.wait_for_function(LIVE)
    if page.evaluate('asked') < 1250: wrong.append(('The picture is built before the name has been drawn', page.evaluate('asked')))
    page.locator('.lang-link').evaluate("el => { el.search = '?gl=alps'; }"); page.locator('.lang-link').click()
    page.wait_for_url('**/en/*'); page.wait_for_function(LIVE)
    twin, asked = page.evaluate("[document.documentElement.classList.contains('vt-twin'), asked]")
    if not twin or asked > 1000 * PATIENCE: wrong.append(('The other language waits for its picture', twin, round(asked)))
    page.context.close()
    assert not wrong, wrong


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    first_seconds(browser)
    for mobile, route in [(False, ''), (True, 'en/')]:
        width, height = (320, 640) if mobile else (1240, 800)
        page = browser.new_page(viewport=dict(width=width, height=height), has_touch=mobile,
                                is_mobile=mobile, color_scheme='dark',
                                reduced_motion='reduce' if mobile else 'no-preference')
        page.set_default_timeout(6000 * PATIENCE)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('requestfailed', lambda r: errors.append(r.url))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
        page.add_init_script("""const clear = CanvasRenderingContext2D.prototype.clearRect;
          window.draws = 0;
          CanvasRenderingContext2D.prototype.clearRect = function(...args){
            if (this.canvas.closest('.scenery')) draws++;
            return clear.apply(this, args);
          };""")
        page.goto(base + route)
        find = page.locator
        page.wait_for_function('draws > 4' if not mobile else 'draws')  # the landscape waits until the name has been drawn
        for _ in range(20):  # it comes to rest within five seconds, later on a busy machine
            count = page.evaluate('draws')
            page.wait_for_timeout(600)
            if page.evaluate('draws') == count:
                break
        else:
            raise AssertionError('The landscape never comes to rest')
        assert find('.scenic-actions').bounding_box()['x'] > find('.view-title').evaluate('e=>e.getBoundingClientRect().right') + 3
        for theme in ('light', 'dark'):
            find('.day-switch').click()
            expect(find('html')).to_have_attribute('data-theme', theme)
            page.wait_for_function("!document.documentElement.classList.contains('theme-vt')")
        find('#expandView').click()
        expect(find('#cinema')).to_be_visible()
        if not mobile:
            page.wait_for_function('draws > ' + str(count + 4))
            find('[data-play]').click()
        count = page.evaluate('draws')
        page.wait_for_timeout(320)
        assert count == page.evaluate('draws'), 'Animation did not pause'
        scene = find('.screen .scenery').last
        x = scene.bounding_box()['x']
        # The balloon turns under the pointer, the landscape around it pans.
        page.mouse.move(width * .3, height * .3)
        page.mouse.down()
        page.mouse.move(width * .3 - 65, height * .3, steps=5)
        page.mouse.up()
        assert scene.bounding_box()['x'] < x - 45
        after_drag = scene.bounding_box()['x']
        page.keyboard.press('Shift+ArrowLeft')
        assert scene.bounding_box()['x'] > after_drag
        expect(scene).to_have_attribute('data-view', 'flight')
        find('[data-sky]').click()
        expect(find('html')).to_have_attribute('data-theme', 'light')
        page.wait_for_function("!document.documentElement.classList.contains('theme-vt')")
        page.keyboard.press('ArrowRight')
        expect(scene).to_have_attribute('data-view', 'lake')
        find('[data-play]').click()
        page.wait_for_function('draws > ' + str(count + 8))
        page.screenshot(path=args.output / f'lake-{width}.png')
        for i in range(5):
            find('[data-forward]').click()
        expect(scene).to_have_attribute('data-view', 'rail')
        expect(find('.screen .scenery')).to_have_count(1)
        page.keyboard.press('Escape')
        expect(find('#expandView')).to_be_focused()
        expect(find('.screen .scenery')).to_have_count(0)
        find('#focusOpen').click()
        expect(find('#focus')).to_be_visible()
        count = page.evaluate('draws')
        page.wait_for_timeout(380)
        assert count == page.evaluate('draws'), 'Hidden landscape keeps painting'
        page.keyboard.press('Escape')
        expect(find('#focus')).to_be_hidden()
        # The keyboard of an iPhone pushes the page away behind a dialog: afterwards it stands where it stood.
        for opener, box in (('#focusOpen', '#focus'), ('#expandView', '#cinema')):
            page.evaluate("scrollTo({top: 90, behavior: 'instant'})")
            find(opener).evaluate('el => el.click()'); expect(find(box)).to_be_visible()
            page.evaluate("scrollTo({top: 700, behavior: 'instant'})"); page.keyboard.press('Escape'); expect(find(box)).to_be_hidden()
            page.wait_for_function('Math.round(scrollY) === 90')  # the event "close" comes a moment after the dialog has gone
        assert not errors, errors
        page.close()
    browser.close()
print('PASS: one picture in the first seconds, desktop and mobile playback, idle, pause, panning, day/night, keyboard and focus return')
