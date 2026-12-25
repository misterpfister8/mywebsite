"""Run the public routes and core workflows in one desktop and one touch profile."""
import argparse
import os
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', choices=['chrome', 'chromium', 'firefox', 'webkit'], default='chromium')
parser.add_argument('--output', type=Path, default=Path('output/playwright/compat'))
args = parser.parse_args()
base = args.base_url.rstrip('/') + '/'
args.output.mkdir(parents=True, exist_ok=True)
origin = 'https://misterpfister.net'


def check_routes(page, routes, mobile):
    titles = set()
    for url in routes + [origin + '/404.html']:
        path = urlsplit(url).path
        response = page.goto(base + path[1:])
        assert response.ok, (path, response.status)
        expect(page.locator('h1')).to_be_visible()
        title = page.title()
        assert title and title not in titles, (path, title)
        titles.add(title)
        robots = page.locator('meta[name=robots]')
        if path == '/404.html':
            expect(robots).to_have_attribute('content', 'noindex')
        else:
            expect(page.locator('link[rel=canonical]')).to_have_attribute('href', url)
            assert not robots.count() or 'noindex' not in robots.get_attribute('content').lower()
            assert page.locator('meta[name=description]').get_attribute('content').strip()
            assert all(h in routes for h in page.locator('link[hreflang]').evaluate_all('els=>els.map(e=>e.href)'))
        for width in ([320, 360, 390, 402, 430] if mobile else [768, 1024, 1440]):
            page.set_viewport_size(dict(width=width, height=844 if mobile else 900))
            issues = page.evaluate("""async () => {
              await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
              // Reduced motion turns every change into a transition of one frame, that of the type after a resize as well.
              await Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
              const controls = [...document.querySelectorAll('.nav-shell a,.nav-shell button,.hero-actions a')]
                 .filter(el=>el.offsetWidth);
              const issues = controls.filter(el=>{
                const r=el.getBoundingClientRect();
                return r.left < -1 || r.right > innerWidth+1 || el.scrollWidth>el.clientWidth+2;
              }).map(el=>el.className);
              if (document.documentElement.scrollWidth>innerWidth+1) issues.push('overflow');
              return issues;
            }""")
            assert not issues, (path, width, issues)


def check_late_styles(page, routes):
    """The scripts measure the page. So they wait for its stylesheets, also in Safari, which does not do that for deferred scripts."""
    def late(route):
        time.sleep(.3)
        route.continue_()
    page.route('**/assets/core.css*', late)
    page.add_init_script("addEventListener('DOMContentLoaded', () => { window.dressed = getComputedStyle(document.body).marginTop === '0px'; })")
    for url in routes + [origin + '/404.html']:
        page.goto(base + urlsplit(url).path[1:])
        assert page.evaluate('window.dressed'), (url, 'the scripts ran before the stylesheets')


def check_actions(page, mobile):
    def press(selector):
        target = page.locator(selector).first
        target.tap() if mobile else target.click()

    if mobile:
        page.set_viewport_size(dict(width=390, height=844))
    page.goto(base)
    find = page.locator
    press('.find-trigger')
    find('.finder input').fill('puzzle')
    expect(find('.finder a').first).to_have_attribute('href', base + 'spielchischte/')
    page.keyboard.press('Escape')
    expect(find('.finder')).to_be_hidden()
    press('[data-step="1"]')
    expect(find('.landscape .scenery').last).to_have_attribute('data-view', 'lake')
    press('#expandView')
    expect(find('#cinema')).to_be_visible()
    press('[data-exit]')
    press('#focusOpen')
    press('[data-minutes="5"]')
    expect(find('.time-left')).to_have_text('05:00')
    press('[data-close]')
    for form in ('sleep', 'code', 'grade'):
        press('[data-select="' + form + '"]')
        expect(find('.hero-visual')).to_have_attribute('data-glass-form', form)
    find('.app-slab').scroll_into_view_if_needed()
    expect(find('.app-art img')).to_have_js_property('naturalWidth', 1080 if mobile else 2000)
    page.goto(base + 'sechserrechner/')
    find('.grade-grade').first.fill('4.5')
    find('.grade-grade').nth(1).fill('6')
    find('.grade-weight').nth(1).fill('2')
    expect(find('#average')).to_have_text('5.50')
    page.reload()
    expect(find('#average')).to_have_text('5.50')
    page.goto(base + 'sleepcalculator/')
    find('#anchorTime').fill('06:45')
    expect(find('#sleepResultTime')).to_have_text('22:35')
    page.goto(base + 'spielchischte/')
    press('[data-tile="8"]')
    expect(find('[data-kiste-shuffle]')).to_be_focused()
    press('[data-kiste-shuffle]')
    assert find('[data-tile]:enabled').count() == 4
    page.goto(base + 'wisperpfister/')
    press('[data-wisper-play]')
    expect(find('[data-wisper-status]')).to_contain_text('Mittwoch')
    page.emulate_media(reduced_motion='no-preference')
    page.goto(base)
    page.wait_for_timeout(1500)
    page.screenshot(path=args.output / f'{args.browser}-{"touch" if mobile else "desktop"}.png')
    find('.hero-visual').evaluate("el=>el.scrollIntoView({behavior:'instant',block:'center'})")
    page.wait_for_function("['still','idle','fallback'].includes(HeroGL.state)", polling=100)
    print('Balloon:', 'WebGL' if find('.envelope').count() else 'SVG', 'Lab:', page.evaluate('HeroGL.tier'))


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome') if args.browser == 'chrome' else getattr(pw, args.browser).launch()
    print(args.browser, browser.version)
    for mobile in (False, True):
        # Firefox supports touch emulation but not Playwright's mobile viewport meta mode.
        options = {} if args.browser == 'firefox' else dict(is_mobile=mobile)
        page = browser.new_page(**options, has_touch=mobile, color_scheme='dark' if mobile else 'light',
                                reduced_motion='reduce', locale='de-CH', timezone_id='Europe/Zurich')
        page.set_default_timeout(9000 * PATIENCE)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('response', lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
        page.on('request', lambda r: errors.append(r.url) if not r.url.startswith((base, 'data:', 'blob:')) else None)
        sitemap = page.request.get(base + 'sitemap.xml')
        robots = page.request.get(base + 'robots.txt')
        assert robots.ok and 'Sitemap: ' + origin + '/sitemap.xml' in robots.text()
        assert sitemap.ok
        urls = [el.text for el in ET.fromstring(sitemap.body()).findall('.//{*}loc')]
        assert origin + '/' in urls and len(set(urls)) == len(urls) and all(u.startswith(origin + '/') for u in urls)
        check_routes(page, urls, mobile)
        check_actions(page, mobile)
        if not mobile:
            check_late_styles(page, urls)
        assert not errors, errors
        print('PASS:', len(urls) + 1, 'routes and workflows', 'touch' if mobile else 'desktop')
        page.close()
    browser.close()
