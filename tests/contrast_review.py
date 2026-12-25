"""Check gradient-endpoint text contrasts that automated axe reports as incomplete.

Every text colour is compared with every opaque gradient stop behind it (and with solid
backgrounds where the gradient sits on one). Runs on the seven German pages in both themes; the English ones share their styles.
"""
import argparse
import base64
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
BASE = args.base_url.rstrip('/') + '/'

PAIRS = '''()=>{
  const style = el=>getComputedStyle(el);
  const rgb = value => value.match(/rgba?\\([^)]*\\)/g) || [];
  const page = style(document.body).backgroundColor;
  const name = el => el.id || (typeof el.className === 'string' && el.className.split(' ')[0]) || el.tagName;
  const texts = (root, selector) => [...root.querySelectorAll(selector)].filter(el => el.textContent.trim());
  let pairs=[];
  const add = (label, foreground, backgrounds) => { for (const background of backgrounds) pairs.push({label, foreground, background, page}); };
  // New components use opaque surfaces. Transparent children inherit the nearest
  // surface; gradients are checked against every stop rather than one average.
  const backdrops = (el, root) => {
    for (let node = el; node; node = node.parentElement) {
      const css = style(node), stops = rgb(css.backgroundImage);
      if (stops.length) return stops;
      if (!['transparent', 'rgba(0, 0, 0, 0)'].includes(css.backgroundColor)) return [css.backgroundColor];
      if (node === root) break;
    }
    return [page];
  };
  const componentText = (root, selector, label, ground = root) => {
    for (const el of texts(root, selector))
      if (el.checkVisibility({visibilityProperty: true})) add(label, style(el).color, backdrops(el, ground));
  };
  const clock=document.querySelector('.sleep-visual');
  // The answer stands on the sky under the glass, a tip on its own ground, all other words on the night (sleep_review.py measures those against the picture itself).
  if(clock) for(const el of clock.querySelectorAll('h2,span,output,b,small')) add(name(el), style(el).color,
    el.closest('.clock-readout') ? rgb(getComputedStyle(clock.querySelector('.dial-groove'), '::after').backgroundImage) : el.closest('.dial-tip') ? backdrops(el, clock) : [style(clock).backgroundColor]);
  const brand=document.querySelector('.brand-mark');
  pairs.push({label:'brand',foreground:style(brand).color,background:style(brand).backgroundColor,page});
  const heading=document.querySelector('#hero-title');
  if (heading) {
    const line=heading.querySelector('.line > span');
    add('lettering', heading.closest('.lettered') ? style(line).backgroundColor : style(heading).color, [page]);
  }
  const preview=document.querySelector('.sleep-preview .mini-clock');
  if(preview) pairs.push({label:'mini clock',foreground:style(preview).color,background:style(document.querySelector('.card-sleep .ticket')).backgroundColor,page});
  // Tool cards: solid background colour plus both gradient stops behind the heading, copy and CTA.
  for (const paper of document.querySelectorAll('.ticket, .ticket-stub'))
    for (const el of paper.matches('.ticket') ? paper.querySelectorAll('h3, p') : [paper])
      add(`${paper.closest('.card-grade') ? 'grade' : 'sleep'} card ${el === paper ? 'cta' : el.tagName.toLowerCase()}`, style(el).color, [style(paper).backgroundColor, ...rgb(style(paper).backgroundImage)]);
  // Result panel: its ground against the detail line and the chart caption. The print above them is measured in PRINT.
  const result = document.querySelector('.result-panel');
  if (result) for (const el of texts(result, '#averageDetail, #averageRounding, #averageExact, .chart-caption > span'))
    if (el.checkVisibility()) add(`result ${name(el)}`, style(el).color, backdrops(el, result));
  // Film text: every gradient stop must read as text on the page background.
  for (const el of document.querySelectorAll('.film-text')) {
    const stops = rgb(style(el).backgroundImage);
    for (const stop of stops.length ? stops : [style(el).color]) pairs.push({label: 'film-text stop', foreground: stop, background: page, page});
  }
  const demo = document.querySelector('[data-hero-demo]');
  if (demo) {
    // The chosen switch lies on the gliding plate, the number of the laboratory directly on the page.
    const plate = getComputedStyle(demo.querySelector('.scene-switches'), '::before').backgroundColor;
    for (const button of demo.querySelectorAll('[data-select]')) {
      const chosen = button.matches('[aria-pressed=true]');
      add(`hero switch ${chosen ? 'on' : 'off'}`, style(button).color, chosen ? [plate] : backdrops(button, demo));
    }
    for (const line of document.querySelectorAll('.lab-figure.on')) add('hero result', style(line).color, [page]);
  }
  if (demo) for (const [selector, label] of [
    ['.demo-control-label label', 'hero sample label'],
    ['.demo-ticks', 'hero sample scale'],
    ['[data-scene-link]', 'hero open link'],
    ['.demo-control-label output', 'hero sample value'],
    ['.demo-answer', 'hero sample answer'],
    ['.demo-answer output', 'hero sample result'],
    ['.demo-answer > span', 'hero sample detail'],
    ['.demo-data-intro p', 'hero data description'],
    ['.demo-data-intro a', 'hero data link'],
    ['.hero-look summary > span', 'hero look summary'],
    ['.hero-look-controls label', 'hero look label'],
    ['.hero-look-controls select', 'hero look select'],
    ['[data-look-reset]', 'hero look reset'],
  ]) componentText(demo, selector, label);
  // Wisperpfister: the panels on its page, each against the gradient stops behind it: its own or those of the ground they share.
  for (const [selector, label] of [['.wisper-demo', 'wisper demo'], ['.wisper-facts', 'wisper facts'], ['.platform-card', 'wisper platform'], ['.wisper-privacy', 'wisper privacy'], ['.wisper-soon', 'wisper availability']])
    for (const panel of document.querySelectorAll(selector))
      componentText(panel, 'h2, h3, p, li span, li b, .tag, .wisper-label, .wisper-step-num, kbd, del, .wisper-chips li, .button', label, document.querySelector('.tool-main'));
  // Spielchischte pages: every text on its nearest opaque surface.
  const kiste = document.querySelector('.kiste-page main');
  if (kiste) componentText(kiste, ':is(h1, h2, h3, p, li, span, strong, a, dt, dd, button):not([aria-hidden="true"], [aria-hidden="true"] *, .film-text, .board-looks [aria-checked=true])', 'kiste text');
  // The label of the look in use lies on the stone in the tray, not on the tray.
  const inUse = document.querySelector('.board-looks [aria-checked=true]');
  if (inUse) add('kiste look in use', style(inUse).color, backdrops(document.querySelector('.look-handle'), kiste));
  return pairs;
}'''

# Texts over a painting, a photograph, threads or masked paper: the darkest and the lightest pixel behind each line of them, from a picture of the box without its texts.
PAINTED = '''async ([picture, root, selector, label, spot]) => {
  const box = document.querySelector(root).getBoundingClientRect(), image = new Image();
  image.src = `data:image/png;base64,${picture}`; await image.decode();
  const k = image.naturalWidth / box.width / spot, canvas = Object.assign(document.createElement('canvas'), {width: image.naturalWidth / spot, height: image.naturalHeight / spot}), ink = canvas.getContext('2d', {willReadFrequently: true});
  ink.imageSmoothingQuality = 'high'; ink.drawImage(image, 0, 0, canvas.width, canvas.height);
  return [...document.querySelectorAll(selector.split(', ').map(part => `${root} ${part}`).join())].filter(el => el.checkVisibility({visibilityProperty: true})).flatMap(el => [...el.childNodes].filter(node => node.nodeType === Node.TEXT_NODE && node.data.trim()).map(node => [el, node])).flatMap(([el, node]) => {
    const css = getComputedStyle(el), foreground = el instanceof SVGElement ? css.fill : css.color;
    const range = document.createRange(); range.selectNodeContents(node);
    // Only the height of the characters counts: line boxes reach into ticks, rules and frames.
    return [...range.getClientRects()].filter(r => r.width > 1).flatMap(r => {
      const px = ink.getImageData((r.x - box.x) * k, (r.y - box.y + r.height * .2) * k, Math.max(1, r.width * k), Math.max(1, r.height * .6 * k)).data;
      const light = i => .2126 * px[i] ** 2.2 + .7152 * px[i + 1] ** 2.2 + .0722 * px[i + 2] ** 2.2;
      let low = 0, high = 0; for (let i = 0; i < px.length; i += 4) { if (light(i) < light(low)) low = i; if (light(i) > light(high)) high = i; }
      return [low, high].map(i => ({label: label || `print ${el.id || el.textContent}`, text: node.data.trim().slice(0, 24), foreground, background: `rgb(${px[i]}, ${px[i + 1]}, ${px[i + 2]})`, page: 'rgb(0, 0, 0)'}));
    });
  }); }'''
PRINT_TEXTS = '#result-title, #resultSubject, #gradeCount, #average, .reading, .reading b span, .gauge-labels text'
# The four stages of the home page: SpasstoCSV, Wisperpfister, Spielchischte, Baseline
STAGES = {'.story-stage': ('spasstocsv stage', '.eyebrow, h2, h2 *, p, .button'), '.app-teaser': ('wisper teaser', '.tool-number, p, .text-cta'),
          '.app-slab': ('app teaser', '.tool-number, h3, p, .text-cta'), '.baseline': ('baseline teaser', '.tool-number, h3, p, a')}
FORM = {'.demo-title': 'title', '.demo-tag': 'tag', '.conversion-file': 'file', '.conversion-file small': 'file detail', '.conversion-source span': 'source key', '[data-conversion-key]': 'target key',
        '.conversion-source b, .conversion-field-value': 'field value', '[data-format]': 'format button', '[data-conversion-run]': 'play button', '[data-conversion-status]': 'status',
        '.code-line': 'output', '.fineprint': 'note', '.story-details summary': 'details'}
STEP = "value => document.querySelectorAll('[data-conversion-step]').forEach(step => { step.dataset.was ??= step.dataset.state; step.dataset.state = value || step.dataset.was; if (!value) delete step.dataset.was; })"


def painted(page, root, *texts, spot=1, hidden=''):
    """texts: (label, selector) each; spot: width of what counts as one pixel; hidden: whatever else lies in the way of the ground"""
    every = ', '.join(selector for _, selector in texts)
    hide = page.add_style_tag(content=f'{root} :is({every}) {{ color: transparent !important; fill: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; }} .site-header {{ visibility: hidden !important; }}{hidden}')
    picture = base64.b64encode(page.locator(root).first.screenshot()).decode()
    hide.evaluate("el => { el.textContent = '* { transition: none !important; }'; }") # or the texts would still be fading in
    pairs = [pair for label, selector in texts for pair in page.evaluate(PAINTED, [picture, root, selector, label, spot])]
    hide.evaluate('el => el.remove()')
    return pairs


def print_pairs(page):
    return painted(page, '.summit-print', ('', PRINT_TEXTS), hidden='.summit-print :is(.gauge-ticks, .scale-reference) { opacity: 0 !important; }')


def home_pairs(page):
    """The form, in every state of its steps and while it waits, and the stages over their photographs, threads and court"""
    pairs = []
    for root, (label, selector) in STAGES.items():
        page.locator(root).scroll_into_view_if_needed()
        page.wait_for_function("root => [...document.querySelectorAll(`${root} img`)].every(image => image.complete && image.naturalWidth)", arg=root)
        pairs += painted(page, root, (label, selector))
    pairs += painted(page, '.app-teaser', ('wisper name', 'h3'), spot=10) # threads thinner than its strokes run behind it
    pairs += painted(page, '.story-form', *[(f'conversion {label}', selector) for selector, label in FORM.items()])
    for state in ('waiting', 'current', 'done', None):
        page.evaluate(STEP, state)
        if state: pairs += painted(page, '.story-form', (f'conversion step {state} label', '[data-conversion-step]'), (f'conversion step {state} number', '[data-conversion-step] span'))
    stage = page.evaluate("() => { const demo = document.querySelector('[data-conversion-demo]'), was = demo.dataset.conversionStage; demo.dataset.conversionStage = 'export'; return was; }")
    pairs += painted(page, '.story-form', ('conversion pending', '[data-conversion-pending]'))
    page.evaluate("stage => { document.querySelector('[data-conversion-demo]').dataset.conversionStage = stage; }", stage)
    return pairs


def parse(color):
    mixed = 'srgb' in color  # color-mix() computes to color(srgb 0..1)
    values = [float(x) for x in color.replace('srgb', '').split('(')[1].split(')')[0].replace('/', ',').replace(' ', ',').split(',') if x.strip()]
    return [v * 255 for v in values[:3]] if mixed else values[:3], (values[3] if len(values) > 3 else 1.0)


def over(color, base):
    channels, alpha = parse(color)
    below, _ = parse(base)
    return [c * alpha + b * (1 - alpha) for c, b in zip(channels, below)]


def lum(channels):
    linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in (c / 255 for c in channels)]
    return sum(v * c for v, c in zip(linear, [.2126, .7152, .0722]))


results = []
seen = {}
with sync_playwright() as w:
    b = w.chromium.launch()
    p = b.new_page(viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce')
    for route in ['', 'sechserrechner/', 'sleepcalculator/', 'wisperpfister/', 'spielchischte/', 'spielchischte/datenschutz/', 'wisperpfister/datenschutz/']:
        p.goto(BASE + route)
        states = ['grade', 'sleep', 'code-csv', 'code-json'] if route == '' else ['empty', 'example'] if route == 'sechserrechner/' else ['classic', 'acrylic', 'minimal'] if route == 'spielchischte/' else ['default']
        for state in states:
            if route == '':
                p.locator(f'[data-select="{state.split("-")[0]}"]').click()
                if state.startswith('code-'):
                    p.locator(f'[data-format="{state.split("-")[1]}"]').click()
            if route == 'spielchischte/':
                p.locator(f'.board-looks [data-look="{state}"]').click()
            if state == 'example':
                p.locator('#loadExample').click(); p.locator('#closeToast').click()
            for theme in ['dark', 'light']:
                if p.locator('html').get_attribute('data-theme') != theme: p.locator('[data-theme-toggle]').click()
                p.wait_for_function(f"document.documentElement.dataset.theme === '{theme}'")
                look = p.locator('[data-look-panel]')
                if route == '' and look.is_visible() and not look.evaluate('el => el.open'):
                    look.locator('summary').click()  # a click elsewhere closes the panel
                p.evaluate("() => { scrollTo({top: 0, behavior: 'instant'}); return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }")
                p.wait_for_timeout(100)
                pairs = p.evaluate(PAIRS)
                if route == 'sechserrechner/':
                    for width in (320, 393, 768, 1440): # other corners of the painting lie behind the readings
                        p.set_viewport_size({'width': width, 'height': 1000}); p.wait_for_timeout(60); pairs += print_pairs(p)
                if route == '' and state.startswith('code-'):
                    for width in (393, 1024, 1440, 1920):
                        p.set_viewport_size({'width': width, 'height': 1000}); p.wait_for_timeout(80); pairs += home_pairs(p)
                labels = {pair['label'] for pair in pairs}
                expected = {'brand'} | ({'film-text stop'} if route not in ('', 'spielchischte/datenschutz/', 'wisperpfister/datenschutz/') else set()) | ({'mini clock', 'grade card h3', 'sleep card cta', 'hero switch on', 'hero switch off', 'hero result', 'hero open link'} if route == '' else set())
                expected |= {'result averageDetail', 'print result-title', 'print resultSubject', 'print average', 'print readingTarget', 'print keyTarget', 'print 1', 'print 3', 'print 5', 'print 6'} if route == 'sechserrechner/' else set()
                expected |= {'result averageRounding', 'result averageExact', 'print readingSim', 'print keySim', 'print gradeCount'} if state == 'example' else set()
                expected |= {'dial-tip', 'midnight', 'sleepResultTime'} if route == 'sleepcalculator/' else set()
                expected |= {'wisper demo', 'wisper facts', 'wisper platform', 'wisper privacy', 'wisper availability'} if route == 'wisperpfister/' else set()
                expected |= {'kiste text'} if route.startswith('spielchischte/') else set()
                expected |= {'kiste look in use'} if route == 'spielchischte/' else set()
                if route == '':
                    expected |= {'lettering'}
                    expected |= {'hero data description', 'hero data link'} if state.startswith('code-') else {'hero sample label', 'hero sample value', 'hero sample scale', 'hero sample answer', 'hero sample result', 'hero sample detail'}
                    if p.locator('[data-look-panel]').is_visible():
                        expected |= {'hero look summary', 'hero look label', 'hero look select', 'hero look reset'}
                    if state.startswith('code-'):
                        expected |= {'wisper name'} | {label for label, _ in STAGES.values()} | {f'conversion {label}' for label in FORM.values()} | {'conversion pending'} | {f'conversion step {step} {text}' for step in ['waiting', 'current', 'done'] for text in ['label', 'number']}
                missing = expected - labels
                assert not missing, (route, theme, 'pairs not found', missing)
                for pair in pairs:
                    background = over(pair['background'], pair['page'])
                    foreground = over(pair['foreground'], pair['background'] if parse(pair['background'])[1] == 1 else pair['page'])
                    a, bg = lum(foreground), lum(background)
                    ratio = (max(a, bg) + .05) / (min(a, bg) + .05)
                    assert ratio >= 4.5, (route, state, theme, pair, ratio)
                    results.append({'route': route, 'state': state, 'theme': theme, **pair, 'ratio': round(ratio, 2)})
    b.close()
(args.output / 'gradient-contrast.json').write_text(json.dumps(results, indent=2))
worst = min(results, key=lambda r: r['ratio'])
print(f'PASS: {len(results)} gradient/brand text pairs >= 4.5:1; minimum {worst["ratio"]}:1 ({worst["route"] or "home"} {worst["theme"]} {worst["label"]})')
