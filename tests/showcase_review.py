"""Exercise the homepage demos as visitors, without changing calculator drafts."""
import argparse
import json
import os
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card


parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', choices=['chromium', 'webkit'], default='chromium')
parser.add_argument('--output', type=Path, default=Path('output/playwright/showcase'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
BASE = args.base_url.rstrip('/') + '/'
SETTLED = "['idle', 'still', 'fallback'].includes(document.querySelector('.hero-visual')?.dataset.glassState)"
# The number on the page behind the glass, read from its drums
FIGURE = "[...document.querySelectorAll('.lab-figure.on')].map(line => [...line.children].map(drum => drum.firstElementChild.textContent).join('')).join(' ')"
report = {'browser': args.browser, 'checks': [], 'layouts': [], 'errors': [], 'network_errors': [], 'external_requests': []}
active_page = None


def check(condition, label):
    assert condition, label
    report['checks'].append(label)


def watch(page):
    global active_page
    active_page = page
    page.set_default_timeout(7000 * PATIENCE)
    page.on('pageerror', lambda error: report['errors'].append(str(error)))
    page.on('console', lambda message: report['errors'].append(message.text) if message.type == 'error' else None)
    page.on('response', lambda response: report['network_errors'].append(f'{response.status} {response.url}') if response.status >= 400 else None)
    page.on('request', lambda request: report['external_requests'].append(request.url) if not request.url.startswith((BASE, 'data:', 'blob:', 'about:')) else None)


def open_home(page, query=''):
    page.goto(BASE + query, wait_until='networkidle')
    page.locator('.hero-visual').evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
    page.wait_for_function(SETTLED, timeout=15000, polling=100)


def settle(page):
    page.wait_for_function(SETTLED, timeout=7000, polling=100)


def set_range(locator, value):
    """Use native arrow keys and the range's real step on either browser."""
    low, step = locator.evaluate("el => [Number(el.min), Number(el.step || 1)]")
    target_step = round((value - low) / step)
    assert target_step >= 0 and abs(low + target_step * step - value) < 1e-8, f'Value {value} is a native range step'
    delta = round((value - float(locator.input_value())) / step)
    assert abs(delta) <= 200, f'Value {value} is reachable without excessive input'
    for _ in range(abs(delta)):
        locator.press('ArrowRight' if delta > 0 else 'ArrowLeft')
    check(float(locator.input_value()) == value, f'Keyboard sets {locator.get_attribute("data-demo-grade") or locator.get_attribute("data-demo-sleep") or "range"} to {value}')


def select_preview(page, name):
    page.locator(f'[data-select="{name}"]').click()
    check(page.locator('[data-workbench]').get_attribute('data-selection') == name, f'Dock selects {name}')
    check(page.locator('.hero-visual').get_attribute('data-glass-form') == name, f'Specimen follows {name}')
    check(page.locator(f'[data-demo-panel="{name}"]').is_visible(), f'{name} sample is visible')


def saved_tools(page):
    return page.evaluate("Object.fromEntries(Object.keys(localStorage).filter(k => /^misterpfister-(grades|sleep)/.test(k)).map(k => [k, localStorage.getItem(k)]))")


def demo_flows(page, query='?gl=still'):
    open_home(page, query)
    select_preview(page, 'grade')
    check(page.locator('[data-demo-grade]').input_value() == '6', 'Next grade starts at 6')
    check(page.locator('output[data-demo-average]').inner_text() == '5.40', 'Four grades totalling 21 plus grade 6 produce 5.40')
    check(page.evaluate(FIGURE) == '5.40', 'The number behind the glass shows the projected average')
    # A real still-frame change confirms the slider reaches the illustration, not only its text.
    canvas_before = page.locator('.glass-canvas').screenshot() if page.locator('.hero-visual').get_attribute('data-glass-tier') != 'fallback' else None
    frames_before = page.evaluate('HeroGL.stats.frames')
    set_range(page.locator('[data-demo-grade]'), 1)
    check(page.locator('output[data-demo-average]').inner_text() == '4.40', 'Grade 1 changes the projected average to 4.40')
    check(page.locator('[data-demo-grade-value]').inner_text() == '1.00', 'Sample identifies the selected next grade')
    check(page.evaluate(FIGURE) == '4.40', 'The number behind the glass reports the changed average')
    settle(page)
    if canvas_before is not None:
        check(page.evaluate('HeroGL.stats.frames') > frames_before, 'Sample grade redraws the specimen')
        check(page.locator('.glass-canvas').screenshot() != canvas_before, 'The grade specimen visibly changes with the sample')
    select_preview(page, 'sleep')
    check(page.locator('output[data-demo-bed]').inner_text() == '22:50', 'Eight hours of sleep and ten minutes latency end at 07:00')
    set_range(page.locator('[data-demo-sleep]'), 360)
    check(page.locator('output[data-demo-bed]').inner_text() == '00:50', 'Six hours of sleep move bedtime past midnight to 00:50')
    check('6 h' in page.locator('[data-demo-duration]').inner_text(), 'Duration label follows the selected six hours')
    check(page.evaluate(FIGURE) == '00:50', 'The number behind the glass follows the calculated bedtime')
    select_preview(page, 'grade')
    check(page.locator('output[data-demo-average]').inner_text() == '4.40', 'Returning to grades keeps the visitor sample')
    page.locator('[data-select="grade"]').press('ArrowRight')
    check(page.locator('[data-demo-panel="sleep"]').is_visible(), 'Arrow key selects the sleep sample')
    page.locator('[data-select="sleep"]').press('End')
    check(page.locator('[data-demo-panel="code"]').is_visible(), 'End key selects the data sample')
    page.locator('[data-select="code"]').press('Home')
    check(page.locator('[data-demo-panel="grade"]').is_visible(), 'Home key returns to grades')


def appearance(page):
    details = page.locator('[data-look-panel]')
    if page.locator('.hero-visual').get_attribute('data-glass-tier') == 'fallback':
        check(details.is_hidden(), 'Unsupported appearance controls stay hidden in the SVG fallback')
        return
    check(not details.evaluate('el => el.open'), 'Appearance controls start as an optional disclosure')
    summary = details.locator('summary')
    summary.press('Enter')
    check(details.evaluate('el => el.open'), 'Keyboard opens appearance controls')
    defaults = [page.locator(selector).input_value() for selector in ('select[data-look-material]', 'select[data-look-palette]', 'input[data-look-light]')]
    before = page.locator('.glass-canvas').screenshot() if page.locator('.hero-visual').get_attribute('data-glass-tier') != 'fallback' else None
    page.locator('select[data-look-material]').select_option('satin')
    page.locator('select[data-look-palette]').select_option('mint')
    set_range(page.locator('input[data-look-light]'), 100)
    settle(page)
    visual = page.locator('.hero-visual')
    check(visual.get_attribute('data-look-material') == 'satin' and visual.get_attribute('data-look-palette') == 'mint' and float(visual.get_attribute('data-look-light')) == 1, 'Material, palette and light reach the selected specimen')
    if before is not None:
        check(page.locator('.glass-canvas').screenshot() != before, 'Appearance controls visibly alter the specimen')
    page.locator('[data-look-reset]').press('Enter')
    check([page.locator(selector).input_value() for selector in ('select[data-look-material]', 'select[data-look-palette]', 'input[data-look-light]')] == defaults, 'Reset restores the original appearance settings')
    check(visual.get_attribute('data-look-material') == 'default' and visual.get_attribute('data-look-palette') == 'original' and float(visual.get_attribute('data-look-light')) == 0, 'Reset restores the actual specimen appearance')
    summary.press('Enter')


def preserve_drafts(page):
    # Populate real calculator drafts through their UI rather than inventing their storage schema.
    page.goto(BASE + 'sechserrechner/', wait_until='networkidle')
    page.locator('.grade-grade').first.fill('4.5')
    page.locator('.grade-grade').nth(1).fill('6')
    page.locator('.grade-weight').nth(1).fill('2')
    check(page.locator('#average').inner_text() == '5.50', 'A real grade draft is created')
    page.goto(BASE + 'sleepcalculator/', wait_until='networkidle')
    page.locator('#anchorTime').fill('06:45')
    check(page.locator('#sleepResultTime').inner_text() == '22:35', 'A real sleep draft is created')
    saved = saved_tools(page)
    demo_flows(page)
    appearance(page)
    check(saved_tools(page) == saved, 'Homepage samples and appearance controls preserve calculator drafts exactly')
    page.reload(wait_until='networkidle')
    check(page.locator('[data-demo-grade]').input_value() == '6' and page.locator('[data-demo-sleep]').input_value() == '480', 'Homepage samples reset on a fresh load')
    page.goto(BASE + 'sechserrechner/', wait_until='networkidle')
    check(page.locator('#average').inner_text() == '5.50', 'Saved grades survive homepage interaction')
    check(page.locator('[data-result-example]').is_hidden(), 'Sample CTA disappears once the result has valid own grades')
    page.goto(BASE + 'sleepcalculator/', wait_until='networkidle')
    check(page.locator('#sleepResultTime').inner_text() == '22:35', 'Saved sleep plan survives homepage interaction')


def example_entry(browser):
    context = browser.new_context(locale='de-CH', timezone_id='Europe/Zurich', reduced_motion='reduce')
    page = context.new_page()
    watch(page)
    page.goto(BASE + 'sechserrechner/', wait_until='networkidle')
    button = page.locator('[data-result-example]')
    check(button.is_visible() and page.locator('#average').get_attribute('data-state') == 'empty', 'The empty result offers its own sample entry')
    button.press('Enter')
    check(page.locator('#average').inner_text() == '5.25' and page.locator('.grade-row').count() == 4, 'Sample entry loads the complete existing example')
    check(button.is_hidden(), 'Sample entry leaves room for the loaded result')
    page.reload(wait_until='networkidle')
    check(page.locator('#average').inner_text() == '5.25', 'Sample entry uses the existing draft persistence')
    context.close()


def conversion(browser, reduced):
    context = browser.new_context(viewport={'width': 1366, 'height': 900}, reduced_motion='reduce' if reduced else 'no-preference', locale='de-CH', timezone_id='Europe/Zurich')
    page = context.new_page()
    watch(page)
    open_home(page, '?gl=off')
    demo = page.locator('[data-conversion-demo]')
    run = page.locator('[data-conversion-run]')
    check(demo.get_attribute('data-conversion-stage') == 'output', 'Conversion sample starts with its completed result')
    page.locator('[data-format="csv"]').click()
    csv = page.locator('[data-conversion-example]').inner_text().splitlines()
    check(csv[0] == 'name,url,username' and len(csv) == 3 and all('https://example.com/' in row for row in csv[1:]), 'CSV sample contains a header and two fictional accounts')
    page.locator('[data-format="csv"]').press('End')
    check(page.locator('[data-format="json"]').get_attribute('aria-pressed') == 'true', 'Keyboard selects JSON output')
    parsed = json.loads(page.locator('[data-conversion-example]').inner_text())
    check(len(parsed['items']) == 2 and all(item['name'].startswith('Beispiel') and item['login']['username'].startswith('demo.') and item['login']['uris'][0]['uri'].startswith('https://example.com/') for item in parsed['items']), 'JSON sample is parseable and preserves both fictional accounts')
    run.press('Enter')
    check(demo.get_attribute('data-conversion-stage') == 'export', 'Play starts at the sample export')
    page.wait_for_function("document.querySelector('[data-conversion-demo]').dataset.conversionStage === 'mapping'", polling=50)
    check(page.locator('[data-conversion-step="mapping"]').get_attribute('aria-current') == 'step', 'The mapping step is announced during playback')
    moving = page.evaluate("document.querySelector('[data-conversion-demo]').getAnimations({subtree: true}).filter(run => run.effect.getComputedTiming().activeDuration > 20).length")
    check((moving == 0) == reduced, f'Fields and output move, with reduced motion the steps are hard cuts: {moving}')
    # Changing the output format in flight starts a coherent run with that format.
    page.locator('[data-format="csv"]').click()
    check(demo.get_attribute('data-conversion-stage') == 'export', 'Changing format restarts the sample cleanly')
    finished = "document.querySelector('[data-conversion-demo]').dataset.conversionStage === 'output' && document.querySelector('[data-conversion-demo]').dataset.conversionPlaying === 'false'"
    page.wait_for_function(finished, polling=50)
    check(page.locator('[data-conversion-example]').inner_text().splitlines() == csv, 'The completed run uses the format selected during playback')
    run.click()
    run.click()
    page.wait_for_function(finished, polling=50)
    check(page.locator('[data-conversion-step="output"]').get_attribute('aria-current') == 'step', 'Repeated play finishes at the output step')
    page.screenshot(path=str(args.output / f'conversion-{"reduced" if reduced else "motion"}.png'), full_page=True, animations='disabled')
    context.close()


def layouts(browser):
    for width in (320, 390, 768, 1366):
        for theme in ('dark', 'light'):
            context = browser.new_context(viewport={'width': width, 'height': 900 if width >= 768 else 844}, color_scheme=theme, reduced_motion='reduce', locale='de-CH', timezone_id='Europe/Zurich', has_touch=width < 768, is_mobile=width < 768)
            page = context.new_page()
            watch(page)
            open_home(page)
            for name in ('grade', 'sleep', 'code'):
                button = page.locator(f'[data-select="{name}"]')
                check(button.is_visible(), f'{width}px {theme}: {name} selection is visible')
                select_preview(page, name)
                check(page.evaluate('Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth + 1'), f'{width}px {theme}: {name} preview has no page overflow')
                bounds, bar = button.bounding_box(), page.locator('.lab-bar').bounding_box()
                check(bounds['x'] >= -1 and bounds['x'] + bounds['width'] <= width + 1, f'{width}px {theme}: dock button stays inside the viewport')
                check(bounds['y'] >= bar['y'] and bounds['y'] + bounds['height'] <= bar['y'] + bar['height'] and bounds['x'] >= bar['x'] and bounds['x'] + bounds['width'] <= bar['x'] + bar['width'], f'{width}px {theme}: the bar does not trim its controls')
                if width < 768:
                    band = page.locator('.hero-visual').bounding_box()
                    check(bar['y'] >= band['y'] + band['height'] - 1, f'{width}px {theme}: the bar covers nothing of the object')
            select_preview(page, 'grade')
            details = page.locator('[data-look-panel]')
            if details.is_visible():
                details.locator('summary').click()
                check(page.evaluate('Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth + 1'), f'{width}px {theme}: expanded appearance controls have no overflow')
            controls = page.locator('[data-demo-grade], [data-demo-sleep], select[data-look-material], select[data-look-palette], input[data-look-light], [data-look-reset], [data-conversion-run]')
            check(controls.evaluate_all("els => els.every(el => !el.closest('a') && !el.closest('[aria-hidden=true]'))"), f'{width}px {theme}: interactive controls have no link or decorative ancestor')
            check(controls.evaluate_all("els => els.every(el => el.tagName === 'BUTTON' ? !!el.textContent.trim() || !!el.getAttribute('aria-label') : el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'))"), f'{width}px {theme}: sample and appearance inputs have accessible labels')
            page.evaluate('scrollTo(0, 0)')
            page.screenshot(path=str(args.output / f'home-{width}-{theme}.png'), full_page=True, animations='disabled')
            report['layouts'].append({'width': width, 'theme': theme, 'tier': page.locator('.hero-visual').get_attribute('data-glass-tier')})
            context.close()


def duration_layouts(browser):
    # Intermediate durations are longer than whole hours ("8 h 15 min"): the bar neither cuts them nor moves its slider,
    # and the time behind the glass always is the calculated one.
    for width in (320, 681, 768, 1024, 1366, 1920):
        context = browser.new_context(viewport={'width': width, 'height': 1000}, color_scheme='dark', reduced_motion='reduce', locale='de-CH')
        page = context.new_page()
        watch(page)
        open_home(page, '?gl=off')
        page.locator('[data-select="sleep"]').click()
        tracks = set()
        for minutes in range(360, 541, 15):
            set_range(page.locator('[data-demo-sleep]'), minutes)
            sizes = page.locator('.lab-bar, .lab-bar .demo-control-label:visible, .scene-note:visible').evaluate_all('els => els.map(el => ({name: el.className, width: el.clientWidth, scroll: el.scrollWidth, height: el.clientHeight, scrollHeight: el.scrollHeight}))')
            check(len(sizes) == 3 and all(s['scroll'] <= s['width'] + 1 and s['scrollHeight'] <= s['height'] + 1 for s in sizes), f'{width}px {minutes}min: the duration fits its place in the bar: {sizes}')
            bed = f'{(1370 + 480 - minutes) // 60 % 24:02}:{(1370 + 480 - minutes) % 60:02}'
            check(page.evaluate(FIGURE) == bed == page.locator('output[data-demo-bed]').inner_text(), f'{width}px {minutes}min: number and caption show {bed}')
            track = page.locator('[data-demo-sleep]').evaluate('el => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width]; }'); tracks.add(tuple(track))
            if width == 1366 and minutes == 495:
                page.locator('.lab-bar').screenshot(path=str(args.output / 'sleep-duration-8h15.png'))
        check(len(tracks) == 1, f'{width}px: the slider stays where the hand is while its value changes: {tracks}')
        context.close()


def mobile_selection(browser):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, reduced_motion='no-preference', locale='de-CH', timezone_id='Europe/Zurich')
    page = context.new_page()
    watch(page)
    open_home(page, '?gl=force')
    # Explicit touch selection remains intentional when the band moves through the viewport.
    page.evaluate('scrollTo(0, 80)')
    page.locator('[data-select="code"]').tap()
    settle(page)
    page.evaluate('scrollTo(0, 0)')
    page.wait_for_timeout(350)
    check(page.locator('.hero-visual').get_attribute('data-glass-form') == 'code' and page.locator('[data-select="code"]').get_attribute('aria-pressed') == 'true', 'Phone selection survives subsequent scroll movement')
    if args.browser == 'chromium' and page.locator('.hero-visual').get_attribute('data-glass-tier') != 'fallback':
        select_preview(page, 'grade')
        bounds = page.locator('.glass-stage').bounding_box()
        start_x, y = bounds['x'] + bounds['width'] * .75, bounds['y'] + bounds['height'] * .45
        end_x = bounds['x'] + bounds['width'] * .2
        check(start_x - end_x > 45, 'The phone specimen provides enough room for a swipe')
        cdp = context.new_cdp_session(page)
        began = time.time()  # the swipe takes 80 ms on every machine, however long the page needs to answer
        for i, (kind, share) in enumerate((('touchStart', 0), ('touchMove', .25), ('touchMove', .5), ('touchMove', .75), ('touchMove', 1), ('touchEnd', None))):
            cdp.send('Input.dispatchTouchEvent', {'type': kind, 'timestamp': began + i * .016, 'touchPoints': [] if share is None else [{'x': start_x + (end_x - start_x) * share, 'y': y}]})
        page.wait_for_function("document.querySelector('.hero-visual').dataset.glassForm === 'sleep'", polling=100)
        check(page.locator('[data-select="sleep"]').get_attribute('aria-pressed') == 'true' and page.locator('[data-demo-panel="sleep"]').is_visible(), 'A real horizontal touch swipe selects the next specimen and sample')
        settle(page)
        finger = lambda kind, *points: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y} for x, y in points]})
        # Slowly across: the object turns under the finger, the page and the choice stay
        page.locator('.hero-visual').evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})"); page.wait_for_timeout(300); settle(page)
        bounds, scroll, before = page.locator('.glass-stage').bounding_box(), page.evaluate('scrollY'), page.locator('.glass-canvas').screenshot()
        x, y = bounds['x'] + bounds['width'] * .3, bounds['y'] + bounds['height'] * .47
        finger('touchStart', (x, y))
        for i in range(1, 13): finger('touchMove', (x + i * 10, y + (i % 2))); page.wait_for_timeout(45)
        turned = page.locator('.glass-canvas').screenshot(); finger('touchEnd'); settle(page)
        check(turned != before and page.evaluate('scrollY') == scroll and page.locator('.hero-visual').get_attribute('data-glass-form') == 'sleep', 'A slow horizontal drag turns the object and leaves page and choice alone')
        # Upwards: the page scrolls, also when the finger starts on the object
        finger('touchStart', (x + 60, y))
        for i in range(1, 11): finger('touchMove', (x + 60 + (i % 2), y - i * 14)); page.wait_for_timeout(16)
        finger('touchEnd'); page.wait_for_timeout(300)
        check(page.evaluate('scrollY') > scroll + 60 and page.locator('.hero-visual').get_attribute('data-glass-form') == 'sleep', f'A vertical drag on the object scrolls the page: {scroll} -> {page.evaluate("scrollY")}')
    page.screenshot(path=str(args.output / 'home-390-touch-selection.png'), full_page=True, animations='disabled')
    # The look panel: a tap beside it puts it away; scrolling, and touching the figure to see the new look, leave it open
    panel = page.locator('[data-look-panel]')
    if panel.is_visible():
        is_open = lambda: panel.evaluate('el => el.open')
        panel.locator('summary').tap(); check(is_open(), 'A tap opens the look panel')
        page.evaluate("scrollBy({top: 30, behavior: 'instant'})"); page.wait_for_timeout(100); check(is_open(), 'Scrolling leaves the look panel open')
        page.locator('.glass-stage').evaluate("el => { for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, {bubbles: true})); }"); check(is_open(), 'Touching the figure leaves the look panel open')
        page.locator('#demo-title, .lab-copy h2').first.tap(); check(not is_open(), 'A tap beside the look panel closes it')
    context.close()


def phone_rooms(browser):
    """On a narrow window the header and the browser's bars take the colour of the dark stage right below them; everywhere else they keep the paper."""
    stages = ['.project-story', '.app-teaser', '.app-slab', '.app-teaser-section .baseline', '.app-teaser-section .baseline-copy']
    state = """() => { const head = document.querySelector('.site-header'), pane = getComputedStyle(head.querySelector('.nav-shell'), '::before');
      const pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true}), rgb = colour => { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      return {room: head.matches('.in-room') && rgb(getComputedStyle(head).getPropertyValue('--room-wall')), pane: pane.content === 'none' ? 0 : +pane.opacity, bar: rgb(document.querySelector('meta[name=theme-color]').content),
        ink: [...head.querySelectorAll('.brand, .main-nav a, .lang-link, .find-trigger, .theme-toggle')].filter(el => el.offsetWidth).map(el => rgb(getComputedStyle(el).color))}; }"""
    def light(colour):
        parts = [c / 255 / 12.92 if c / 255 <= .04045 else ((c / 255 + .055) / 1.055) ** 2.4 for c in colour]
        return .2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2]
    contrast = lambda a, b: (max(light(a), light(b)) + .05) / (min(light(a), light(b)) + .05)
    def visit(**options):
        context = browser.new_context(**{'viewport': {'width': 390, 'height': 844}, 'has_touch': True, 'reduced_motion': 'reduce', 'color_scheme': 'light', 'locale': 'de-CH', **options}); page = context.new_page(); watch(page)
        page.goto(BASE + '?gl=off', wait_until='networkidle')
        return page
    tops = "stages => { scrollTo({top: 0, behavior: 'instant'}); return stages.map(s => document.querySelector(s).getBoundingClientRect().top); }"
    def go(page, y): page.evaluate("y => scrollTo({top: y, behavior: 'instant'})", y); page.wait_for_timeout(250 * PATIENCE); return page.evaluate(state)
    for theme in ('light', 'dark'):
        page = visit(color_scheme=theme); paper = page.evaluate(state)['bar']; seen = []
        for stage, top in zip(stages, page.evaluate(tops, stages)):
            now = go(page, top); wall = page.locator(stage).first.evaluate("el => getComputedStyle(el).getPropertyValue('--room-wall')"); wall = [int(wall.strip()[i:i + 2], 16) for i in (1, 3, 5)] if wall.strip().startswith('#') else [int(float(n)) for n in wall.strip()[4:-1].split(',')[:3]]
            check(now['room'] == wall and now['bar'] == wall and now['pane'] == 1, f'{theme}: header and browser take the wall of {stage}: {now} {wall}')
            check(min(contrast(ink, wall) for ink in now['ink']) >= 4.5, f'{theme}: the header stays readable in {stage}')
            seen.append(tuple(wall))
        check(len(set(seen)) == 5, f'{theme}: every room has a wall of its own: {seen}')
        for place in ('0', "document.querySelector('.tool-card').getBoundingClientRect().top + scrollY - 200", 'document.documentElement.scrollHeight'):
            now = go(page, page.evaluate(place))
            check(not now['room'] and now['pane'] == 0 and now['bar'] == paper, f'{theme}: paper outside of the rooms at {place}: {now}')
        page.context.close()
    # Back from another page the header stands in its room with the first picture, not a moment later.
    page = visit(); top = page.evaluate(tops, stages)[1]; wall = go(page, top + 60)['room']
    page.context.add_init_script("addEventListener('pagereveal', () => requestAnimationFrame(() => { const head = document.querySelector('.site-header'); window.first = [head.matches('.in-room'), head.style.getPropertyValue('--room-wall')]; }))")
    page.locator('.app-teaser').click(); page.wait_for_url('**/wisperpfister/'); page.go_back(); page.wait_for_url(lambda url: 'wisperpfister' not in url)
    page.wait_for_timeout(500 * PATIENCE); first = page.evaluate('window.first')
    check((first is None or first[0]) and page.evaluate(state)['room'] == wall, f'The way back leads into the same room at once: {first}')
    page.context.close()
    # The edge of the wall passes through the header the way the page moves: there is no grey in between.
    page = visit(reduced_motion='no-preference'); top = page.evaluate(tops, stages)[0]
    page.evaluate("() => { window.ways = []; const pane = document.querySelector('.site-header .nav-shell'), start = pane.animate; pane.animate = function (steps, how) { ways.push([how.pseudoElement, how.duration, ...steps.map(step => step.clipPath)]); return start.call(this, steps, how); }; }")
    for y in (top - 300, top + 20, top - 300): go(page, y); page.wait_for_timeout(500 * PATIENCE)
    ways = page.evaluate('ways')
    check(len(ways) == 2 and ways[0][2:] == ['inset(100% 0 0)', 'inset(0)'] and ways[1][2:] == ['inset(0)', 'inset(100% 0 0)'] and all(way[0] == '::before' and way[1] <= 300 for way in ways), f'The wall rises through the header and sinks back: {ways}')
    page.context.close()
    # Wide windows show the stage through the header instead; a header that scrolls away and forced colours have no rooms.
    for name, options, marks in (('desktop', {'viewport': {'width': 1366, 'height': 900}, 'has_touch': False}, True), ('phone on its side', {'viewport': {'width': 780, 'height': 360}}, False), ('forced colours', {'forced_colors': 'active'}, None)):
        page = visit(**options); now = go(page, page.evaluate(tops, stages)[1] + 40)
        check((name == 'desktop' or now['pane'] == 0) and (name == 'forced colours' or not now['room']), f'{name}: no coloured pane: {now}')
        if marks is not None: check(page.evaluate("document.documentElement.classList.contains('staged')") == marks, f'{name}: staged is {marks}')
        page.context.close()


def details(browser):
    """Type and paper of the home page: names in one piece, a result that can be read, a form that dissolves below the header."""
    lines = "selector => [...document.querySelectorAll(selector)].map(el => { const words = document.createRange(); words.selectNodeContents(el); return new Set([...words.getClientRects()].filter(r => r.width).map(r => Math.round(r.bottom / 4))).size; })"
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce', locale='de-CH', color_scheme='light'); page = context.new_page(); watch(page)
    for path in ('', 'en/'):
        page.goto(BASE + path + '?gl=off', wait_until='networkidle')
        for width in (320, 360, 393, 901, 960, 1024, 1100, 1101, 1440, 2560):
            page.set_viewport_size({'width': width, 'height': 800}); page.wait_for_timeout(120)
            check(page.evaluate(lines, '.app-slab h3') == [1], f'/{path} at {width}px: the name of the app stays in one piece')
            label = page.evaluate("() => { const words = document.createRange(), box = document.querySelector('.preview-stats'); words.selectNode(box.firstChild); return [words.getClientRects().length, box.scrollWidth - box.clientWidth, document.documentElement.scrollWidth - innerWidth]; }")
            check(label[1:] == [0, 0] and (label[0] == 1 or width < 340), f'/{path} at {width}px: the label of the ticket stands in one line: {label}')
        for width, size in ((901, 12), (1024, 13.62), (1440, 15), (1920, 17)):
            page.set_viewport_size({'width': width, 'height': 900})
            for kind, wanted in (('csv', size), ('json', 12), ('csv', size)):
                page.locator(f'[data-format={kind}]').click(); page.wait_for_timeout(120)
                found = page.evaluate("() => { const code = document.querySelector('.code-example'), css = getComputedStyle(code), form = document.querySelector('.conversion-output'); return [parseFloat(css.fontSize), Math.max(...[...code.children].map(line => line.offsetHeight / parseFloat(css.lineHeight))), code.scrollWidth <= form.clientWidth, document.querySelector('.story-form').offsetHeight]; }")
                check(abs(found[0] - wanted) < .1 and found[1] < 1.1 and found[2], f'/{path} at {width}px: {kind} at {wanted}px, no line broken: {found}')
                if kind == 'csv': high = found[3]
                else: check(abs(found[3] - high) <= 3, f'/{path} at {width}px: the form keeps its height: {high} {found[3]}')
        page.add_style_tag(content=':is(.app-teaser,.app-slab) h3{font-family:Arial,"Liberation Sans",sans-serif!important}')  # wider than the fonts of all systems
        for width in (320, 360, 393, 430, 901, 1024, 1101, 1280, 1440, 2560):
            page.set_viewport_size({'width': width, 'height': 800}); page.wait_for_timeout(120)
            check(page.evaluate(lines, ':is(.app-teaser, .app-slab) h3') == [1, 1] and page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'/{path} at {width}px: the names of the apps stay in one piece in Arial, too')
    context.close()
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='no-preference', locale='de-CH'); page = context.new_page(); watch(page)
    page.goto(BASE + '?gl=off', wait_until='networkidle')
    if page.evaluate("CSS.supports('animation-timeline', 'view()')"):
        check(page.evaluate("getComputedStyle(document.querySelector('.story-form')).animationName") == 'sink-under', 'The paper form dissolves before it reaches the words of the header')
    context.close()


def app_rooms(browser):
    """On both app pages the header belongs to what lies below it as well, on every width, in every look and theme; the paper around it stays paper."""
    state = """el => { const head = document.querySelector('.site-header'), pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
      const rgb = colour => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
      const wall = head.matches('.in-room') && rgb(getComputedStyle(head).getPropertyValue('--room-wall')), here = head.querySelector('.main-nav a[aria-current=page]'), pill = [here, '::before'].map((p, i) => rgb(getComputedStyle(here, i ? p : null).backgroundColor)).find(c => c[3]);
      return {wall, own: el && rgb(getComputedStyle(el).getPropertyValue('--room-wall')), staged: document.documentElement.matches('.staged'), bar: rgb(document.querySelector('meta[name=theme-color]').content), pill,
        ink: [...head.querySelectorAll('.brand-word, .brand-word span, .main-nav a, .back-link, .lang-link, .find-trigger, .theme-toggle')].filter(e => e.offsetWidth).map(e => rgb(getComputedStyle(e).color)), here: rgb(getComputedStyle(here).color)}; }"""
    def light(colour):
        parts = [c / 255 / 12.92 if c / 255 <= .04045 else ((c / 255 + .055) / 1.055) ** 2.4 for c in colour[:3]]
        return .2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2]
    contrast = lambda a, b: (max(light(a), light(b)) + .05) / (min(light(a), light(b)) + .05)
    cases = [('spielchischte/', look, theme, ['.game-board .game-art', '.game-roll', '.kiste-look:last-child', '.kiste-end']) for look, theme in (('classic', 'dark'), ('acrylic', 'light'), ('minimal', 'light'))]
    cases += [('wisperpfister/', '', theme, ['.wisper-demo', '.wisper-section', '#support', '.wisper-soon']) for theme in ('light', 'dark')]
    for path, look, theme, rooms in cases:
        for width, height in ((390, 844), (1366, 900)):
            context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 1100, reduced_motion='reduce', color_scheme=theme, locale='de-CH'); page = context.new_page(); watch(page)
            page.goto(BASE + path + '?gl=off', wait_until='networkidle'); name = f'{path} {look} {theme} {width}'
            if look: page.evaluate("look => document.querySelector(`.kiste-looks [data-look=${look}]`).click()", look); page.wait_for_timeout(200)
            def seen(good, el=None):  # an observer reports when the machine finds the time
                read = lambda: el.evaluate(state) if el else page.evaluate(state, None)
                for _ in range(12):
                    if good(read()): break
                    page.wait_for_timeout(250 * PATIENCE)
                page.wait_for_timeout(200 * PATIENCE); return read()
            paper = seen(lambda now: not now['wall'] and not now['staged']); check(not paper['wall'] and not paper['staged'], f'{name}: paper at the top: {paper}')
            for room in rooms:
                page.evaluate("room => { const el = document.querySelector(room); scrollBy({top: el.getBoundingClientRect().top - document.querySelector('.site-header').offsetHeight + Math.min(60, el.offsetHeight / 2), behavior: 'instant'}); }", room)
                now = seen(lambda now: now['wall'] and now['wall'] == now['own'] and now['staged'] == (width > 1100), page.locator(room).first)
                check(now['wall'] and now['wall'] == now['own'] and now['bar'][:3] == now['wall'][:3] and now['staged'] == (width > 1100), f'{name}: the header takes the wall of {room}: {now}')
                worst = min(contrast(ink, now['wall']) for ink in now['ink']); check(worst >= 4.5, f'{name}: the header stays readable over {room}: {worst:.2f}')
                over = [p * now['pill'][3] + w * (1 - now['pill'][3]) for p, w in zip(now['pill'], now['wall'][:3])]; check(contrast(now['here'], over) >= 4.5, f'{name}: so does the current page over {room}: {contrast(now["here"], over):.2f}')
            if look and theme == 'light':
                page.evaluate("scrollBy({top: document.querySelector('.game-roll').getBoundingClientRect().top - 20, behavior: 'instant'})"); page.wait_for_timeout(260 * PATIENCE); before = page.evaluate(state, None)['wall']
                page.evaluate("document.querySelector('.kiste-looks [data-look=classic]').click()"); page.wait_for_timeout(200); check(page.evaluate(state, None)['wall'] != before, f'{name}: a new look changes the header with it')
            page.evaluate("scrollTo({top: 0, behavior: 'instant'})"); now = seen(lambda now: not now['wall'] and not now['staged'])
            check(not now['wall'] and not now['staged'], f'{name}: paper again at the top: {now}')
            context.close()


with sync_playwright() as playwright:
    browser = getattr(playwright, args.browser).launch(headless=True)
    report['version'] = browser.version
    page = None
    try:
        context = browser.new_context(viewport={'width': 1366, 'height': 900}, color_scheme='dark', reduced_motion='reduce', locale='de-CH', timezone_id='Europe/Zurich')
        page = context.new_page()
        watch(page)
        preserve_drafts(page)
        context.close()
        example_entry(browser)
        layouts(browser)
        duration_layouts(browser)
        mobile_selection(browser)
        phone_rooms(browser)
        app_rooms(browser)
        details(browser)
        conversion(browser, reduced=True)
        conversion(browser, reduced=False)
        context = browser.new_context(viewport={'width': 1366, 'height': 900}, reduced_motion='reduce', locale='de-CH', timezone_id='Europe/Zurich')
        page = context.new_page()
        watch(page)
        demo_flows(page, '?gl=off')
        check(page.locator('.hero-visual').get_attribute('data-glass-tier') == 'fallback', 'Samples remain usable without WebGL')
        appearance(page)
        context.close()
        check(not report['errors'], f'No JavaScript or console errors: {report["errors"]}')
        check(not report['network_errors'], f'All local assets load: {report["network_errors"]}')
        check(not report['external_requests'], f'Showcase interaction makes no external requests: {report["external_requests"]}')
        report['status'] = 'pass'
    except Exception as error:
        report['status'] = f'fail: {error}'
        if active_page and not active_page.is_closed():
            active_page.screenshot(path=str(args.output / 'failure.png'), full_page=True)
        raise
    finally:
        (args.output / 'showcase-report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False))
        browser.close()
    print(f'PASS: {len(report["checks"])} showcase assertions, {len(report["layouts"])} width/theme combinations ({args.browser}).')
