"""Check the local print shop, rendered downloads, keyboard paths and failure recovery."""
import argparse
import struct
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/atelier'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'


def export(page, key, sky, label):
    with page.expect_download() as pending:
        page.locator('[data-print-save]').click()
    download = pending.value
    assert download.suggested_filename == f'alpen-{key}-{sky}.png'
    path = args.output / f'{label}-{download.suggested_filename}'
    download.save_as(path)
    with path.open('rb') as f:
        assert f.read(8) == b'\x89PNG\r\n\x1a\n'
        f.seek(16)
        assert struct.unpack('>II', f.read(8)) == (1800, 2400)
    # Compare the exported artwork and its preview at 48 × 64. Allow for resampling.
    file = page.context.browser.new_page()
    file.goto(path.resolve().as_uri())
    pixels = """el => {
      const c = document.createElement('canvas');
      c.width = 48; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(el, 0, 0, 48, 64);
      return [...ctx.getImageData(0, 0, 48, 64).data];
    }"""
    actual = file.locator('img').evaluate(pixels)
    expected = page.locator('#atelier canvas').evaluate(pixels)
    assert sum(abs(a-b) for a, b in zip(actual, expected)) / len(actual) < 6
    assert len(set(actual)) > 180
    file.close()
    return tuple(actual)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for lang, width in [('', 1280), ('en/', 320)]:
        page = browser.new_page(viewport={'width': width, 'height': 820}, reduced_motion='reduce',
                                color_scheme='light', locale='en' if lang else 'de-CH')
        page.set_default_timeout(7000)
        errors = []
        requests = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r.url))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
        page.goto(base + lang)
        find = page.locator
        view, sky = find('#printView'), find('#printSky')
        title = find('#printTitle')
        save = find('[data-print-save]')
        canvas = find('#atelier canvas')
        expect(find('.hero')).to_have_class('hero lettered')
        assert not any('lake-day' in url for url in requests)
        find('[data-step="1"]').click()
        expect(find('.landscape .scenery')).to_have_attribute('data-view', 'lake')
        find('.postmark').press('Enter')
        expect(view).to_have_value('lake')
        expect(save).to_be_enabled()
        page.route('**/pass-day.webp', lambda r: r.abort())
        view.select_option('pass')
        expect(find('[data-print-status]')).to_contain_text('Could not' if lang else 'Ladefehler')
        expect(save).to_be_disabled()
        page.unroute('**/pass-day.webp')
        find('[data-print-next]').click()
        expect(view).to_have_value('flight')
        expect(save).to_be_enabled()
        canvas.scroll_into_view_if_needed()
        box = canvas.bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
        for offset, scene in [(-12, 'flight'), (-75, 'lake'), (75, 'flight')]:
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x+offset, y, steps=5)
            page.mouse.up()
            expect(view).to_have_value(scene)
            expect(save).to_be_enabled()
        page.evaluate('''() => {
            const next = document.querySelector('[data-print-next]');
            for (let i = 0; i < 8; i++) next.click();
        }''')
        expect(save).to_be_enabled()
        title.fill('Grüezi <script> & Zürich')
        expect(canvas).to_have_attribute('aria-label', 'Grüezi <script> & Zürich · ' +
            ('Alpine flight · Day' if lang else 'Alpenflug · Tag'))
        assert not find('#atelier script').count()
        find('.theme-toggle').click()
        expect(sky).to_have_value('night')
        sky.select_option('day')
        title.fill('')
        images = set()
        if lang:
            title.fill('Grüezi aus der Ostschweiz')
        for key in ['flight', 'lake', 'rail', 'pass']:
            view.select_option(key)
            for mode in ['day', 'night']:
                sky.select_option(mode)
                expect(save).to_be_enabled()
                if not lang or key == 'pass':
                    images.add(export(page, key, mode, 'en' if lang else 'de'))
        assert len(images) == (2 if lang else 8)
        assert not errors and all(url.startswith(base) for url in requests), (errors, requests)
        assert not page.evaluate("JSON.stringify(localStorage).includes('Grüezi')")
        page.close()
    browser.close()
print('PASS: 10 PNG files, preview parity, theme, keyboard, mobile, bilingual labels and image recovery')
