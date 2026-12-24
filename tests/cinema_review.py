"""Check motion, idle behaviour, panning and keyboard control against the local site."""
import argparse
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/cinema'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for mobile, route in [(False, ''), (True, 'en/')]:
        width, height = (320, 640) if mobile else (1240, 800)
        page = browser.new_page(viewport=dict(width=width, height=height), has_touch=mobile,
                                is_mobile=mobile, color_scheme='dark',
                                reduced_motion='reduce' if mobile else 'no-preference')
        page.set_default_timeout(6000)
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
        assert not errors, errors
        page.close()
    browser.close()
print('PASS: desktop and mobile playback, idle, pause, panning, day/night, keyboard and focus return')
