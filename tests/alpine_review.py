"""Local end-to-end checks for site search, the panorama and comparisons."""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/alpine'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
base = args.base_url.rstrip('/') + '/'

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(reduced_motion='reduce', color_scheme='light', locale='de-CH')
    page.set_default_timeout(5000 * PATIENCE)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda req: errors.append(req.url))
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    find = page.locator
    tennis = 'https://misterpfister.net/baseline-tennis/'
    table = tennis + '#tischtennis'
    for path in ['', 'en/', 'en/wisperpfister/privacy/', 'en/spielchischte/privacy/', '404.html']:
        page.goto(base + path)
        if path in ('', 'en/'):
            assert find('#baseline a').evaluate_all('links => links.map(a => a.href)') == [tennis, table]
            assert page.evaluate("HeroGL.stats.frames === 0 && HeroGL.state === 'waiting'")
        for width in [320, 360, 361, 375, 402, 540, 541, 620, 621, 680, 681, 801, 841, 901, 1280, 1920]:
            page.set_viewport_size({'width': width, 'height': 800})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (path, width)
            assert find('.brand').evaluate('el => el.scrollWidth <= el.clientWidth+1'), (path, width)
            assert find('.theme-toggle').evaluate('el => el.getBoundingClientRect().right <= innerWidth'), (path, width)
            if path in ('', 'en/'):
                assert find('#baseline a').evaluate_all('''links => links.every(a => {
                    const rect = a.getBoundingClientRect();
                    return rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth && a.scrollWidth <= a.clientWidth + 1;
                })'''), ('Baseline links', path, width)
                assert find('.hero-actions').evaluate('el=>el.scrollWidth <= el.clientWidth+1'), (path, width)
                assert find('.footer-row a').evaluate_all('''links => {
                    const boxes = links.map(a => a.getBoundingClientRect());
                    return boxes.every((a, i) => boxes.slice(i+1).every(b =>
                        a.right <= b.left || b.right <= a.left || a.top >= b.bottom || b.top >= a.bottom));
                }'''), ('footer overlap', path, width)
        page.set_viewport_size({'width': 375, 'height': 740})
        find('.find-trigger').click()
        query = find('.finder input')
        assert query.evaluate('el=>el===document.activeElement')
        query.fill('<img onerror=alert(1)>')
        assert find('.finder p').is_visible() and not find('.finder img').count()
        for term, target in [('tennis', tennis), ('Tischtennis', table), ('ping pong', table), ('table tennis', table)]:
            query.fill(term)
            assert find('.finder a').first.get_attribute('href') == target, (path, term)
        query.fill('puzzle')
        assert find('.finder a').get_attribute('href') == base + ('en/' if path.startswith('en/') else '') + 'spielchischte/'
        query.press('ArrowDown')
        assert find('.finder a').evaluate('el=>el===document.activeElement')
        page.keyboard.press('Escape')
        assert not find('.finder').is_visible()
        assert find('.find-trigger').evaluate('el=>el===document.activeElement')
    page.keyboard.press('Control+k')
    find('.finder input').fill('punkte')
    page.keyboard.press('Enter')
    page.wait_for_url('**/sechserrechner/#points-title')
    find('.grade-name').first.fill('Mathematik')
    find('#loadExample').click()
    find('#closeToast').click()
    assert page.evaluate("JSON.parse(localStorage.getItem('misterpfister-grades-v2')).subjects[0].entries[0].name") == 'Mathematik'
    assert find('.compare-options strong').last.inner_text() == '5.40'
    # 5.25 of 6 is 85 % of the way: on the scale and, as a height, on the route up the mountain.
    page.wait_for_function("document.querySelector('#gradeScale').style.getPropertyValue('--avg') === '0.8500'")
    assert find('#climber').is_visible() and find('#climber').get_attribute('transform').endswith(' -43.60)')
    find('#nextWeight').fill('2')
    assert find('.compare-options strong').last.inner_text() == '5.50'
    find('.compare-options button').last.click()
    assert find('#scenarioResult').inner_text() == '5.50' and find('#average').inner_text() == '5.25'
    find('.settings-details summary').first.click()
    find('#gradeStep').select_option('1')
    assert find('.compare-options button:visible').count() == 4
    find('#gradeComparison').screenshot(path=args.output/'grades.png')
    find('#nextWeight').fill('0')
    find('#nextWeight').press('Tab')
    assert find('#gradeComparison').is_hidden()
    page.goto(base+'sleepcalculator/')
    assert find('[data-duration]:visible strong').all_inner_texts() == ['23:50','23:20','22:50','21:50']
    find('#sleepForm label').filter(has_text='Ins Bett um').first.click()
    find('#anchorTime').fill('23:30')
    assert find('[data-duration="480"] strong').inner_text() == '07:40'
    assert find('.shore').evaluate("el => Math.round(getComputedStyle(el).getPropertyValue('--rise') * 1440)") == 460
    find('.sleep-tuning').screenshot(path=args.output/'sleep.png')
    find('#sleepLatency').fill('181')
    assert find('[data-duration="480"] strong').inner_text() == '–'
    for path in ['spielchischte/', 'en/spielchischte/']:
        page.goto(base+path)
        for look in ['acrylic', 'minimal', 'classic']:
            find(f'.board-looks [data-look="{look}"]').click()
            assert find('body').get_attribute('data-look') == look
            assert find('[data-look][aria-checked=true]').evaluate_all('pressed => pressed.map(b => b.dataset.look)') == [look, look]
            if not path.startswith('en/'):
                find('.kiste-play').screenshot(path=args.output/f'{look}.png')
        find('[data-tile="8"]').click()
        assert find('.kiste-play[data-solved]').count() == 1
    assert not errors, errors
    print('PASS: local search, responsive headers, deferred WebGL, draft protection, calculator comparisons, puzzle styles')
