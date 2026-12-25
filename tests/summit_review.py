"""Local panorama, navigation and focus timer regression checks."""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/summit'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for lang, theme in [('', 'light'), ('en/', 'dark')]:
        page = browser.new_page(reduced_motion='reduce', color_scheme=theme)
        page.set_default_timeout(5000 * PATIENCE)
        errors, requests = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda req: requests.append(req.url))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
        page.clock.install()
        page.goto(base + lang)
        assert not any('lake-' in url or 'train.svg' in url for url in requests)
        find = page.locator
        scene = find('.landscape .scenery')
        expect(scene).to_have_attribute('data-view', 'flight')
        page.route('**/lake-*', lambda r: r.abort())
        find('[data-step="1"]').click()
        expect(find('.view-title')).to_contain_text('Load error' if lang else 'Ladefehler')
        expect(scene).to_have_attribute('data-view', 'flight')
        page.unroute('**/lake-*')
        find('[data-step="1"]').click()
        expect(scene).to_have_attribute('data-view', 'lake')
        page.keyboard.press('ArrowRight')
        expect(scene).to_have_attribute('data-view', 'rail')
        page.keyboard.press('ArrowRight')
        expect(scene).to_have_attribute('data-view', 'pass')
        page.keyboard.press('ArrowRight')
        expect(scene).to_have_attribute('data-view', 'flight')
        find('#focusOpen').click()
        find('[data-next-view]').click()
        expect(find('.focus-image .scenery')).to_have_attribute('data-view', 'lake')
        for width, height in [(320, 568), (390, 844), (844, 390), (1024, 768), (1440, 900)]:
            page.set_viewport_size({'width': width, 'height': height})
            assert find('#focus').evaluate('el => el.scrollWidth <= el.clientWidth')
            assert find('#focus button:visible').evaluate_all('els => els.every(e => e.offsetHeight >= 44)')
        page.screenshot(path=args.output / f'focus-{theme}.png')
        custom = find('[data-custom]')
        minutes = find('#focusMinutes')
        custom.click()
        for invalid in ['', '0', '181', '2.5', '1e2']:
            minutes.fill(invalid)
            find('[data-start]').click()
            expect(minutes).to_have_attribute('aria-invalid', 'true')
            expect(minutes).to_be_focused()
        minutes.fill('180')
        expect(find('.time-left')).to_have_text('180:00')
        expect(find('[data-adjust="5"]')).to_be_disabled()
        find('[data-adjust="-5"]').click()
        expect(minutes).to_have_value('175')
        minutes.fill('37')
        minutes.press('Enter')
        expect(custom).to_have_attribute('aria-pressed', 'true')
        expect(find('.time-left')).to_have_text('37:00')
        find('[data-start]').click()
        page.clock.fast_forward(10000)
        find('[data-extend]').click()
        expect(find('.time-left')).to_have_text('41:50')
        find('[data-start]').click()
        custom.click()
        minutes.fill('1')
        page.keyboard.press('Escape')
        expect(custom).to_be_focused()
        expect(find('.time-left')).to_have_text('41:50')
        page.goto(base + lang + '#focus')
        expect(find('.time-left')).to_have_text('41:50')
        find('[data-reset]').click()
        expect(find('.time-left')).to_have_text('42:00')
        custom.click()
        minutes.fill('1')
        find('[data-start]').click()
        page.clock.fast_forward(61000)
        expect(find('.time-left')).to_have_text('00:00')
        find('[data-minutes="50"]').click()
        expect(find('.time-left')).to_have_text('50:00')
        find('[data-minutes="5"]').click()
        start = find('[data-start]')
        start.click()
        page.clock.fast_forward(61000)
        expect(find('.time-left')).to_have_text('03:59')
        start.click()
        page.clock.fast_forward(60000)
        expect(find('.time-left')).to_have_text('03:59')
        start.click()
        page.keyboard.press('Escape')
        expect(find('#focus')).not_to_be_visible()
        expect(find('#focusOpen')).to_be_focused()
        page.goto(base + 'sleepcalculator/')
        page.clock.fast_forward(30000)
        page.goto(base + lang + '#focus')
        expect(find('#focus')).to_be_visible()
        expect(find('.time-left')).to_have_text('03:29')
        page.clock.fast_forward(210000)
        expect(find('.time-left')).to_have_text('00:00')
        expect(find('.focus-state')).to_have_text('Done!' if lang else 'Geschafft!')
        find('[data-reset]').click()
        expect(find('.time-left')).to_have_text('05:00')
        find('[data-close]').click()
        page.keyboard.press('Control+k')
        find('dialog[open] input').fill('pomodoro')
        page.keyboard.press('Enter')
        expect(find('#focus')).to_be_visible()
        assert not errors, errors
        assert all(url.startswith(base) for url in requests), requests
        page.close()
    # Chromium touch input also exercises transitions without reduced motion.
    page = browser.new_page(is_mobile=True, has_touch=True, viewport={'width': 390, 'height': 844})
    page.set_default_timeout(5000 * PATIENCE)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    page.add_init_script("Object.defineProperty(window, 'sessionStorage', {get(){throw Error('Unavailable')}})")
    page.add_init_script("""window.flightDraws = 0;
        const draw = WebGLRenderingContext.prototype.drawElements;
        WebGLRenderingContext.prototype.drawElements = function(...args) {
          if (this.canvas.classList.contains('envelope')) flightDraws++;
          return draw.apply(this, args);
        };""")
    page.goto(base)
    client = page.context.new_cdp_session(page)
    def swipe(x,y):
        for kind, offset in [('touchStart',0),('touchMove',-42),('touchMove',-90),('touchEnd',None)]:
            client.send('Input.dispatchTouchEvent', {
                'type': kind,
                'touchPoints': [{'x':x+offset,'y':y}] if offset is not None else [],
            })

    # A direct drag turns the balloon. Swiping the landscape below changes the view.
    page.wait_for_timeout(4700)
    balloon = page.locator('.vehicle .envelope')
    if balloon.count():
        box = balloon.bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']*.37
        # A locator screenshot waits for motion to stop. Capture the same
        # viewport rectangle instead so the second frame is mid-flight.
        before = page.screenshot(clip=box)
        swipe(x,y)
        after_release = page.evaluate('flightDraws')
        page.wait_for_timeout(160)
        assert page.evaluate('flightDraws') > after_release
        assert page.screenshot(clip=box) != before
        expect(page.locator('.view-title')).to_contain_text('Alpenflug')
        # Software rendering stretches the spin on a busy machine, so wait for the rest instead of a fixed time.
        page.wait_for_function("""() => {
          if (window.lastDraws !== flightDraws) { window.lastDraws = flightDraws; window.quietSince = performance.now(); }
          return performance.now() - window.quietSince > 400;
        }""", timeout=15000)
    bar = page.locator('.scenic-bar').bounding_box()
    # The sky stays registered with the landscape during a pull. Cancelling
    # the gesture returns both layers without advancing to the next scene.
    for kind, x in [('touchStart', 280), ('touchMove', 238), ('touchMove', 205)]:
        client.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': bar['y']-42}]})
    page.wait_for_function("!!document.querySelector('.landscape').style.translate")
    offsets = page.locator('.landscape,.sky-layer').evaluate_all('els => els.map(e => e.style.translate)')
    assert len(offsets) == 2 and offsets[0] == offsets[1] and offsets[0].startswith('-'), offsets
    client.send('Input.dispatchTouchEvent', {'type': 'touchCancel', 'touchPoints': []})
    page.wait_for_function("!document.querySelector('.landscape').style.translate")
    expect(page.locator('.view-title')).to_contain_text('Alpenflug')
    swipe(280,bar['y']-42)
    page.wait_for_selector('[data-view=lake]')
    page.locator('#focusOpen').tap()
    page.locator('[data-start]').tap()
    expect(page.locator('.time-left')).not_to_have_text('25:00')
    for _ in range(6):
        page.locator('[data-next-view]').tap()
    expect(page.locator('.focus-image .scenery').last).to_have_attribute('data-view', 'pass')
    expect(page.locator('.scenery')).to_have_count(2)
    page.locator('[data-close]').tap()
    expect(page.locator('.scenery')).to_have_count(1)
    assert not errors, errors
    browser.close()
print('PASS: swipe, blocked storage, panorama, image failure recovery, focus controls, timer persistence, expiry and search in DE/EN')
