"""The sleep planner: typed values, naps, «Jetzt», two tabs, missing scripts, the dial under mouse, keys and fingers, its word to the sky."""
import argparse
import base64
import json
import math
import os
import sys
import time
from pathlib import Path
from playwright.sync_api import Error, sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', choices=['chromium', 'webkit'], default='chromium')
parser.add_argument('--output', type=Path, default=Path('output/playwright/sleep'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
URL = args.base_url.rstrip('/') + '/sleepcalculator/'
KEY = 'misterpfister-sleep-v2'
PHONE = dict(viewport=dict(width=393, height=852), has_touch=True, is_mobile=True)
MOTION = dict(reduced_motion='no-preference')
READY = "document.querySelector('.sleep-clock-wrap[data-ready]')"
SETTLED = READY + " && !document.getAnimations().some(a => a.timeline === document.timeline && a.playState === 'running')"
PLAN = """() => ({time: anchorTime.value, hours: sleepHours.value, minutes: sleepMinutes.value, result: sleepResultTime.textContent,
  wrong: [...document.querySelectorAll('[aria-invalid=true]')].map(el => el.id)})"""
STORED = f"JSON.parse(localStorage.getItem('{KEY}'))"
# The card, the visible part of its picture, and every line of text that stands on it: box inside the card, colour, words.
NIGHT = """() => { const card = document.querySelector('.sleep-visual'), shore = card.querySelector('.shore'), box = card.getBoundingClientRect(), picture = shore.getBoundingClientRect(), below = parseFloat(getComputedStyle(shore, '::after').bottom) || 0;
  const words = [...card.querySelectorAll('.panel-heading *, .dial-hint, .clock-legend *, .sleep-timeline *')].filter(el => el.checkVisibility({visibilityProperty: true, opacityProperty: true})).flatMap(el => [...el.childNodes].filter(node => node.nodeType === 3 && node.data.trim()).flatMap(node => {
    const range = document.createRange(); range.selectNodeContents(node); return [...range.getClientRects()].filter(r => r.width > 1).map(r => [[r.x - box.x, r.y - box.y + r.height * .2, r.width, r.height * .6], getComputedStyle(el).color, node.data.trim()]); }));
  return [[box.x, box.y, box.right, box.bottom], [picture.x, picture.y, picture.right, picture.bottom - below], words]; }"""
# The weakest contrast behind each of them, without the few brightest points: a star may stand between two letters.
CONTRAST = """async ([picture, words]) => { const image = new Image(); image.src = `data:image/png;base64,${picture}`; await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}), ink = canvas.getContext('2d', {willReadFrequently: true}); ink.drawImage(image, 0, 0);
  const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * x + .7152 * y + .0722 * z; };
  return words.map(([[x, y, w, h], color, text]) => { const own = light(color.match(/[\\d.]+/g).map(Number)), px = ink.getImageData(x, y, Math.ceil(w), Math.ceil(h)).data, found = [];
    for (let i = 0; i < px.length; i += 4) { const other = light([px[i], px[i + 1], px[i + 2]]); found.push((Math.max(own, other) + .05) / (Math.min(own, other) + .05)); }
    return [found.sort((a, b) => a - b)[Math.floor(found.length * .03)], text]; }); }"""
cases = []


def case(test):
    cases.append(test)
    return test


def chromium_only(test):
    test.chromium_only = True
    return test


class Site:
    """One browser; every page gets its own empty profile unless a context is passed on. Calm unless the case is about motion."""
    def __init__(self, browser):
        self.browser, self.contexts = browser, []

    def context(self, **options):
        self.contexts.append(self.browser.new_context(**{'viewport': dict(width=1440, height=1000), 'locale': 'de-CH', 'timezone_id': 'Europe/Zurich', 'reduced_motion': 'reduce', **options}))
        return self.contexts[-1]

    def open(self, context=None, init='', clock='', ready=SETTLED, **options):
        page = (context or self.context(**options)).new_page()
        page.set_default_timeout(3000 * PATIENCE)
        if init: page.add_init_script(init)
        if clock: page.clock.install(time=clock)
        page.goto(URL)
        if ready: page.wait_for_function(ready)
        return page

    def close(self):
        while self.contexts: self.contexts.pop().close()


def enter(page, field, value):
    """Types over a field the way a paste does (maxlength counts) and leaves it."""
    page.locator(field).focus()
    page.evaluate("([field, value]) => { document.querySelector(field).select(); document.execCommand('insertText', false, value); }", [field, value])
    page.keyboard.press('Tab')


class Ring:
    """Points on the dial by degrees: 15 per hour, 00:00 at the top."""
    def __init__(self, page):
        self.page = page; frames(page) # even without motion a bead needs a frame or two to arrive
        page.evaluate('() => Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))')
        if page.viewport_size['width'] < 700: page.evaluate("document.querySelector('.sleep-visual').scrollIntoView({block: 'center', behavior: 'instant'})")
        box = page.locator('.sleep-clock-wrap').bounding_box()
        self.x, self.y, self.half = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2, box['width'] / 2

    def at(self, degrees, radius=127 / 180):
        angle = math.radians(degrees)
        return self.x + math.sin(angle) * radius * self.half, self.y - math.cos(angle) * radius * self.half

    def grab(self, degrees):
        self.page.mouse.move(*self.at(degrees)); self.page.mouse.down()

    def pull(self, start, stop, step=1):
        for degrees in range(start, stop, step if stop > start else -step): self.page.mouse.move(*self.at(degrees))
        self.page.mouse.move(*self.at(stop)); frames(self.page)


def frames(page):
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')


def waits(page, condition, limit=3000):
    try: page.wait_for_function(condition, timeout=limit, polling=100)
    except Error: return False
    return True


class Finger:
    """Real touch input (Chromium): the browser decides itself between scrolling and dragging."""
    def __init__(self, page):
        self.cdp, self.page, self.point = page.context.new_cdp_session(page), page, None

    def send(self, kind, *points):
        self.cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [dict(x=x, y=y) for x, y in points]})

    def down(self, point):
        self.send('touchStart', point); self.point = point

    def move(self, point, steps=8):
        x, y = self.point
        for n in range(1, steps + 1):
            self.send('touchMove', (x + (point[0] - x) * n / steps, y + (point[1] - y) * n / steps)); self.page.wait_for_timeout(16)
        self.point = point

    def up(self):
        self.send('touchEnd'); self.page.wait_for_timeout(60)


# What people type

@case
def hours_take_decimals_and_whole_durations(site):
    p = site.open()
    for typed in ['7.5', '7,5', '7:30', '7h30', '7 h 30 min', '7.5 h', '7 Std. 30', '7,5 Stunden']:
        enter(p, '#sleepHours', '8'); enter(p, '#sleepMinutes', '0'); enter(p, '#sleepHours', typed)
        assert p.evaluate(PLAN) == {'time': '07:00', 'hours': '7', 'minutes': '30', 'result': '23:20', 'wrong': []}, (typed, p.evaluate(PLAN))


@case
def the_click_that_leaves_a_field_counts(site):
    # Leaving the field recalculates between press and release; Safari drops the click when the text under it is replaced.
    p = site.open()
    for field, value, target, expected in [('#sleepMinutes', '15', '[data-duration="450"] strong', ['7', '30', '23:20']), ('#anchorTime', '6.45', '[data-duration="540"] strong', ['9', '0', '21:35'])]:
        p.locator(field).fill(value); p.locator(target).click()
        assert p.evaluate('[sleepHours.value, sleepMinutes.value, sleepResultTime.textContent]') == expected, (field, p.evaluate(PLAN))
    p = site.open(**PHONE); p.locator('#sleepLatency').scroll_into_view_if_needed(); p.locator('#sleepLatency').fill('25')
    p.wait_for_function('!sleepCompact.hidden'); p.locator('#sleepCompact a').tap()
    assert waits(p, "document.querySelector('.sleep-visual').getBoundingClientRect().top > -5"), 'The docked result leads back to the ring'


@case
def empty_minutes_are_zero(site):
    p = site.open(); enter(p, '#sleepMinutes', ''); p.locator('#sleepMinutes').fill(''); p.keyboard.press('Tab')
    assert p.evaluate(PLAN) == {'time': '07:00', 'hours': '8', 'minutes': '0', 'result': '22:50', 'wrong': []}, p.evaluate(PLAN)


@case
def minutes_carry_over(site):
    p = site.open(); enter(p, '#sleepMinutes', '90')
    assert p.evaluate(PLAN) == {'time': '07:00', 'hours': '9', 'minutes': '30', 'result': '21:20', 'wrong': []}, p.evaluate(PLAN)


@case
def times_are_understood_as_pasted(site):
    p = site.open()
    for typed, time_ in [('7:00 pm', '19:00'), ('12:15 am', '00:15'), ('7 PM', '19:00'), ('19 Uhr', '19:00'), ('19.30 Uhr', '19:30'), ('19h30', '19:30'), ('7:', '07:00'), ('19 Uhr.', '19:00'), ('24:00', '00:00'), ('24 Uhr', '00:00'), ('07:30:00', '07:30'), (' 07:05', '07:05'), ('2350', '23:50')]:
        enter(p, '#anchorTime', typed)
        assert p.locator('#anchorTime').input_value() == time_ and p.evaluate(PLAN)['wrong'] == [], (typed, p.evaluate(PLAN))


@case
def only_the_wrong_field_is_marked_with_its_message_below(site):
    p = site.open(**PHONE)
    height = p.locator('.sleep-tuning').bounding_box()['height']
    for field, typed, good in [('sleepHours', '17', '8'), ('sleepHours', 'acht', '8'), ('sleepMinutes', '1x', '0'), ('sleepLatency', '200', '10'), ('anchorTime', '25:00', '07:00')]:
        enter(p, '#' + field, typed)
        seen = p.evaluate("""id => { const field = document.getElementById(id), box = field.getBoundingClientRect();
          const notes = [...document.querySelectorAll('.form-message')].filter(el => el.textContent);
          return {wrong: [...document.querySelectorAll('[aria-invalid=true]')].map(el => el.id), notes: notes.length, linked: (field.getAttribute('aria-describedby') || '').split(' ').includes(notes[0]?.id),
            gap: notes[0] ? notes[0].getBoundingClientRect().top - box.bottom : NaN, result: sleepResultTime.textContent}; }""", field)
        assert seen['wrong'] == [field] and seen['notes'] == 1 and seen['linked'] and 0 <= seen['gap'] < 24 and seen['result'] == '—:—', (field, typed, seen)
        assert abs(p.locator('.sleep-tuning').bounding_box()['height'] - height) < 1, f'A message must not move the form: {field}'
        enter(p, '#' + field, good)
    assert p.evaluate(PLAN)['result'] == '22:50' and p.evaluate(PLAN)['wrong'] == [], p.evaluate(PLAN)
    enter(p, '#sleepHours', '17')
    assert p.locator('#sleepSaveStatus').inner_text() == 'Lokal gespeichert. Letzte gültige Zeiten beibehalten.', p.locator('#sleepSaveStatus').inner_text()


# Naps, «Jetzt», words

@case
def a_reason_stays_until_it_is_mended(site):
    p = site.open(clock='2026-12-23T22:39:30Z'); reason = lambda: p.evaluate(PLAN)['wrong'] == ['sleepHours'] and p.locator('#durationError').inner_text() == 'Bitte 10 Minuten bis 16 Stunden.'
    enter(p, '#sleepHours', '0'); assert reason(), p.evaluate(PLAN)
    p.locator('#sleepLatency').fill('25'); assert reason(), 'Typing in another field keeps the reason'
    p.locator('#sleepHours').fill(''); assert not reason(), 'Nothing is wrong while it is being typed'
    p.locator('#sleepHours').press_sequentially('0'); p.keyboard.press('Tab'); assert reason(), 'The same text typed again, so no change event: leaving still decides'
    p.locator('#sleepNow').click(); now = p.evaluate(PLAN)['time']; p.clock.run_for(61000)
    assert reason() and p.evaluate(PLAN)['time'] > now, f'The next minute of «Jetzt» keeps it too: {now} {p.evaluate(PLAN)}'
    p.locator('#anchorTime').fill('2'); p.evaluate("anchorTime.dispatchEvent(new FocusEvent('blur'))")
    assert p.evaluate(PLAN)['time'] == '2', 'Another window in front is no leaving: the field keeps its focus and its half-typed text'
    enter(p, '#sleepHours', '8'); enter(p, '#anchorTime', ''); p.locator('#anchorTime').fill('8'); p.locator('#anchorTime').fill(''); p.keyboard.press('Tab'); plan = p.evaluate(PLAN)
    assert plan['wrong'] == ['anchorTime'] and plan['result'] == '—:—', f'A field left as empty as it was entered shows no old result: {plan}'


@case
def naps_from_ten_minutes(site):
    p = site.open(); enter(p, '#anchorTime', '15:00'); enter(p, '#sleepHours', '0'); enter(p, '#sleepMinutes', '20')
    assert p.evaluate(PLAN) == {'time': '15:00', 'hours': '0', 'minutes': '20', 'result': '14:30', 'wrong': []}, p.evaluate(PLAN)
    assert p.locator('[data-duration]:visible').count() == 4, 'Naps are no choice for getting up'
    p.locator('.segmented label').nth(1).click()
    assert p.locator('[data-duration]:visible span').all_inner_texts() == ['20 min', '1 h 30', '7 h', '7 h 30', '8 h', '9 h'], 'Going to bed offers two naps'
    p.locator('[data-duration="90"]').click()
    assert p.locator('#sleepResultTime').inner_text() == '16:10' and p.locator('#durationLabel').inner_text() == '1 h 30'
    p.locator('#dialEnd').focus(); p.keyboard.press('Home')
    assert p.locator('#sleepResultTime').inner_text() == '14:50' and p.locator('#durationSlider').get_attribute('min') == p.locator('#dialEnd').get_attribute('aria-valuemin') == '10'
    p.reload(); p.wait_for_function(READY)
    assert p.locator('#sleepResultTime').inner_text() == '14:50' and p.locator('#sleepSaveStatus').get_attribute('data-error') == 'false', 'A nap is saved and read back'


@case
def now_keeps_up_with_the_clock_and_is_not_saved(site):
    p = site.open(clock='2026-12-23T23:40:10+01:00')
    p.locator('#sleepNow').click()
    first = p.evaluate(PLAN)
    p.clock.fast_forward(3600_000); p.wait_for_timeout(50)
    later = p.evaluate(PLAN)
    assert (first['time'], first['result'], later['time'], later['result']) == ('23:40', '07:50', '00:40', '08:50'), (first, later)
    state = p.evaluate(STORED)['state']
    assert (state['mode'], state['time']) == ('wake', '07:00'), f'The chosen time stays saved, not the moment: {state}'
    enter(p, '#anchorTime', '23:00'); p.clock.fast_forward(3600_000); p.wait_for_timeout(50)
    assert p.locator('#anchorTime').input_value() == '23:00' and p.locator('#sleepNow').get_attribute('aria-pressed') == 'false', 'A typed time ends "Jetzt"'
    assert p.evaluate(STORED)['state']['time'] == '23:00'


@case
def the_own_plan_comes_back_after_now(site):
    own = {'mode': 'wake', 'time': '06:30', 'hours': 8, 'minutes': 0, 'latency': 10}
    for way in ('nap', 'press', 'bed', 'wake'):
        saved = json.dumps(json.dumps({'version': 1, 'state': own, 'presets': []}))
        p = site.open(init=f"localStorage.setItem('misterpfister-sleep-v2', {saved})", clock='2026-12-23T23:40:10+01:00'); p.locator('#sleepNow').click()
        if way == 'nap': p.locator('[data-duration="20"]').click()
        elif way == 'press': p.locator('#sleepNow').click()
        else: p.locator(f'input[name="sleepMode"][value="{way}"]').check(force=True)
        state = p.evaluate(STORED)['state']
        assert state == own, f'«Jetzt», then {way}: {state}'


@case
def now_survives_midnight_and_the_clock_change(site):
    for start, first, then in [('2026-12-23T22:59:30Z', ('23:59', 'Am Folgetag'), ('00:00', 'Am selben Tag')), ('2027-03-28T00:59:30Z', ('01:59', 'Am selben Tag'), ('03:00', 'Am selben Tag')), ('2026-10-25T00:59:30Z', ('02:59', 'Am selben Tag'), ('02:00', 'Am selben Tag'))]:
        p = site.open(clock=start); p.locator('#sleepNow').click()
        look = lambda: tuple(p.evaluate('[anchorTime.value, sleepDayLabel.textContent]'))
        before = look(); p.clock.fast_forward(31_000); p.wait_for_timeout(50)
        assert (before, look()) == (first, then), (start, before, look())


@case
def no_alarm_is_promised(site):
    p = site.open()
    assert 'Wecker' not in p.locator('.opening').inner_text(), 'The page has no alarm'


@case
def an_empty_preset_list_says_so(site):
    p = site.open()
    for _ in range(2): p.locator('.preset-delete').first.click()
    p.reload(); p.wait_for_function(READY)
    assert 'Merken' in p.locator('#presetHint').inner_text(), p.locator('#presetHint').inner_text()


@case
def ten_presets_are_the_limit_and_undo_asks_first(site):
    p = site.open(); names = lambda: p.locator('.preset-name').all_inner_texts(); hint = lambda: p.locator('#presetHint').inner_text()
    def keep(name):
        if p.locator('#presetForm').is_hidden(): p.locator('#showPresetForm').click()
        p.locator('#presetName').fill(name); p.keyboard.press('Enter')
    standard = hint()
    keep('  '); assert 'Namen' in hint(), hint()
    p.keyboard.press('Escape'); assert hint() == standard, f'A message goes with the form it belongs to: {hint()}'
    for index in range(3, 11): keep(f'Nr {index}')
    keep('Nummer elf'); assert len(names()) == 10 and 'zehn' in hint(), (names(), hint())
    p.locator('[data-duration="540"]').click(); keep('NR 3')
    assert len(names()) == 10 and names()[2] == 'NR 3' and p.evaluate(STORED)['presets'][2]['hours'] == 9, 'The same name replaces a preset, also in a full list'
    p.locator('#undoPreset').click(); assert names()[2] == 'Nr 3' and p.evaluate(STORED)['presets'][2]['hours'] == 8, names()
    full = names(); p.locator('.preset-delete').nth(4).click(); keep('Neu')
    p.locator('#undoPreset').click(); assert names()[-1] == 'Neu' and p.locator('#undoConfirm').is_visible(), 'Undoing past a newer preset asks first'
    p.locator('#undoYes').click(); assert names() == full and [preset['name'] for preset in p.evaluate(STORED)['presets']] == full, names()


# Data and failures

@case
def another_tab_is_not_overwritten(site):
    c = site.context(); a, b = site.open(c), site.open(c)
    b.locator('#showPresetForm').click(); b.locator('#presetName').fill('Montag'); b.locator('#presetForm button').click()
    enter(b, '#anchorTime', '06:00')
    a.wait_for_function("anchorTime.value === '06:00'")
    assert a.locator('.preset-name').all_inner_texts()[-1] == 'Montag', 'The preset of the other tab shows up'
    a.locator('[data-duration="540"]').click()
    data = b.evaluate(STORED)
    assert [preset['name'] for preset in data['presets']] == ['Früh raus', 'Später Start', 'Montag'] and data['state']['time'] == '06:00' and data['state']['hours'] == 9, data


@case
def opting_out_counts_for_every_tab(site):
    c = site.context(); a, b = site.open(c), site.open(c)
    b.locator('#saveSleep').uncheck()
    a.wait_for_function('!saveSleep.checked')
    a.locator('[data-duration="420"]').click()
    assert b.evaluate(f"[localStorage.getItem('misterpfister-sleep-saving'), localStorage.getItem('{KEY}')]") == ['false', None], 'Nothing is saved again behind the back of the opt-out'


@case
def a_missing_script_is_said_not_hidden(site):
    for script in ['sleep.js', 'tool-math.js', 'tool-storage.js']:
        c = site.context(); c.route(f'**/assets/{script}*', lambda route: route.abort())
        p = site.open(c, ready='')
        assert waits(p, "[...document.querySelectorAll('[role=alert]')].some(el => el.checkVisibility()) && !sleepResultTime.checkVisibility()"), script
    p = site.open()
    assert p.locator('[role=alert]:visible').count() == 0 and p.locator('#sleepResultTime').is_visible(), 'No false alarm'
    p = site.open(ready='', java_script_enabled=False)
    assert p.locator('noscript .noscript').is_visible() and p.locator('#sleepResultTime').is_hidden(), 'Without JavaScript no sample plan pretends to be one'


# The dial

@case
def grabbing_a_bead_off_centre_does_not_move_it(site):
    p = site.open(); box = p.locator('#dialAnchor').bounding_box()
    x, y = box['x'] + box['width'] / 2 + 1, box['y'] + box['height'] / 2 + 18
    p.mouse.move(x, y); p.mouse.down(); p.mouse.move(x + 1, y); frames(p)
    assert p.locator('#anchorTime').input_value() == '07:00', p.locator('#anchorTime').input_value()
    p.mouse.up()


@case
def the_arc_carries_the_whole_night(site):
    p = site.open(); ring = Ring(p)
    ring.grab(45); ring.pull(45, 95); during = p.evaluate(PLAN); p.mouse.up(); frames(p)
    assert during == {'time': '10:20', 'hours': '8', 'minutes': '0', 'result': '02:10', 'wrong': []}, during
    assert p.evaluate(PLAN) == during and p.evaluate(STORED)['state']['time'] == '10:20', 'Letting go keeps and saves it'
    p.mouse.click(*ring.at(140))
    assert p.evaluate(PLAN)['time'] == '09:20', 'A click on the arc still moves the nearest bead'


@case
def the_dial_clicks_every_five_minutes_and_dwells(site):
    p = site.open(); ring = Ring(p); angles, times = [], []
    bead = "parseFloat(dialAnchor.style.getPropertyValue('--a'))"
    # Along the rim the way is longest; whole pixels, because Safari rounds pointer positions to them.
    rim = [tuple(map(round, ring.at(105 + step / 2, 1))) for step in range(11)]
    turned = [math.degrees(math.atan2(x - ring.x, ring.y - y)) for x, y in rim]
    ring.grab(105)
    for x, y in rim:
        p.mouse.move(x, y); frames(p)
        angles.append(p.evaluate(bead)); times.append(int(p.locator('#anchorTime').input_value()[3:]))
    p.mouse.up(); frames(p)
    assert sorted(set(times)) == [0, 5, 10, 15, 20], times
    assert all(abs(time - (at - turned[0]) * 4) < 4 for at, time in zip(turned, times)), f'The time stays within a mark of the pointer: {times}'
    steps = [b - a for a, b in zip(angles, angles[1:])]
    assert 0 < min(steps) < max(steps) / 2, f'The bead dwells on a mark and slips over between two, never standing still: {[round(s, 2) for s in steps]}'
    assert p.evaluate(bead) == 105 + times[-1] / 4, 'It comes to rest on the mark'
    ring.grab(110); p.keyboard.down('Shift')
    for step in range(1, 4): p.mouse.move(*ring.at(110 + step / 4, 1))
    p.keyboard.up('Shift'); frames(p); p.mouse.up()
    assert 20 < int(p.locator('#anchorTime').input_value()[3:]) < 25, f'Shift sets single minutes: {p.locator("#anchorTime").input_value()}'


@case
def escape_puts_the_night_back(site):
    p = site.open(); ring = Ring(p); before = p.evaluate(PLAN), p.evaluate(STORED)
    ring.grab(342.5); ring.pull(342, 300); assert p.evaluate(PLAN)['hours'] == '10'
    p.keyboard.press('Escape'); p.mouse.up(); frames(p)
    assert (p.evaluate(PLAN), p.evaluate(STORED)) == before, p.evaluate(PLAN)


@case
def the_length_stops_at_its_bounds(site):
    p = site.open(); ring = Ring(p)
    ring.grab(342.5); ring.pull(342, 480, 4); short = p.evaluate(PLAN)
    ring.pull(480, 200, 4); long = p.evaluate(PLAN); p.mouse.up(); frames(p)
    assert (short['hours'], short['minutes']) == ('0', '10') and (long['hours'], long['minutes']) == ('16', '0'), (short, long)


@case
def the_sky_hears_about_every_change(site):
    p = site.open(init="window.__sky = []; addEventListener('daylight', e => __sky.push({...e.detail, on: e.target.className.includes('sleep-visual')}), true);")
    sky = lambda: p.evaluate('__sky.splice(0)')
    assert sky() == [{'wake': 420, 'bed': 1370, 'active': None, 'on': True}], 'Once after the start'
    p.locator('#dialAnchor').focus(); p.keyboard.press('ArrowRight')
    assert sky() == [{'wake': 425, 'bed': 1375, 'active': 'wake', 'on': True}, {'wake': 425, 'bed': 1375, 'active': None, 'on': True}]
    p.locator('[data-duration="540"]').click()
    assert sky() == [{'wake': 425, 'bed': 1315, 'active': None, 'on': True}]
    ring = Ring(p); ring.grab(1315 / 4); ring.pull(329, 320); p.mouse.up(); frames(p); told = sky()
    assert {word['active'] for word in told[:-1]} == {'bed'} and told[-1] == {'wake': 425, 'bed': 1280, 'active': None, 'on': True}, told
    enter(p, '#sleepHours', '17')
    assert sky() == [], 'Nothing to say without a plan'
    light = p.evaluate("[...['--rise', '--sunlight'].map(name => parseFloat(document.querySelector('.sleep-visual').style.getPropertyValue(name)))]")
    assert abs(light[0] - 425 / 1440) < 1e-6 and abs(light[1] - max(0, -math.cos(425 / 720 * math.pi))) < 1e-6, light


@case
def the_summary_speaks_once_after_a_drag(site):
    p = site.open(); ring = Ring(p)
    p.evaluate("() => { window.__said = []; new MutationObserver(() => __said.push(sleepSummary.textContent)).observe(sleepSummary, {childList: true, characterData: true, subtree: true}); }")
    ring.grab(105); ring.pull(105, 60); p.mouse.up(); p.wait_for_timeout(700)
    assert p.evaluate('__said') == ['Ins Bett um 19:50 (Am Vorabend) · 8 h Schlaf, 10 min Einschlafen.'], p.evaluate('__said')


@chromium_only
@case
def fingers_drag_beads_and_the_arc_but_scroll_across_them(site):
    p = site.open(init="window.__buzz = []; navigator.vibrate = ms => __buzz.push(ms);", **PHONE); ring, finger = Ring(p), Finger(p)
    size = p.locator('#dialAnchor').bounding_box()
    assert min(size['width'], size['height']) > 47.9, size
    top = p.evaluate('scrollY')
    finger.down(ring.at(105)); finger.move(ring.at(90)); reading = p.evaluate('[sleepResultLabel.textContent, sleepResultTime.textContent]'); finger.up()
    assert reading == ['AUFSTEHEN', '06:00'] and p.evaluate('scrollY') == top, f'The readout shows what the finger covers: {reading}'
    assert len(p.evaluate('__buzz')) >= 5, 'Phones that can vibrate tick with the dial'
    # Hold, then drag: the night moves, the page does not.
    finger.down(ring.at(20)); p.wait_for_timeout(260); finger.move(ring.at(50)); reading = p.evaluate('[sleepResultTime.textContent, sleepDayLabel.textContent]'); finger.up()
    held = p.evaluate(PLAN)
    assert (held['time'], held['result'], held['hours']) == ('08:00', '23:50', '8') and reading == ['23:50', 'Aufstehen 08:00'] and p.evaluate('scrollY') == top, (held, reading)
    # A quick upward swipe over the arc and the centre scrolls and changes nothing.
    for start in [ring.at(20), (ring.x, ring.y + 20)]:
        scrolled = p.evaluate('scrollY'); finger.down(start); finger.move((start[0], start[1] - 160)); finger.up(); p.wait_for_timeout(250)
        assert p.evaluate('scrollY') > scrolled + 40 and p.evaluate(PLAN) == held, (start, p.evaluate('scrollY') - scrolled, p.evaluate(PLAN))
        ring = Ring(p)


@chromium_only
@case
def a_hand_over_the_ring_hides_no_number(site):
    tips = """() => [...document.querySelectorAll('.dial-tip')].filter(tip => tip.checkVisibility({opacityProperty: true})).map(tip => { const box = tip.getBoundingClientRect(); return {text: tip.textContent, bottom: box.bottom, inside: box.left >= 0 && box.right <= innerWidth}; })"""
    for width in [320, 393]:
        p = site.open(**{**PHONE, 'viewport': dict(width=width, height=760)}); ring, finger = Ring(p), Finger(p)
        finger.down(ring.at(342.5))
        for degrees, text in [(320, '21:20 · 9 h 30'), (290, '19:20 · 11 h 30')]:
            finger.move(ring.at(degrees)); seen = p.evaluate(tips)
            assert [tip['text'] for tip in seen] == [text] and seen[0]['inside'] and seen[0]['bottom'] < ring.at(degrees)[1] - 40, f'In the upper half the value stands above the finger: {width} {seen}'
    finger.move(ring.at(270)); finger.move(ring.at(250)); assert p.evaluate(tips) == [], 'In the lower half the readout is free'
    finger.move(ring.at(270)); finger.move(ring.at(320)); finger.up(); assert p.evaluate(tips) == [], 'Nothing stays behind'
    finger.down(ring.at(20)); p.wait_for_selector('.sleep-clock-wrap.is-dragging'); finger.move(ring.at(0)); frames(p); seen = [tip['text'] for tip in p.evaluate(tips)]; finger.up()
    assert seen == ['05:40', '20:00'], f'A carried night shows both ends: {seen}'


@chromium_only
@case
def a_pen_scrolls_and_holds_like_a_finger(site):
    p = site.open(); ring = Ring(p); cdp = p.context.new_cdp_session(p)
    pen = lambda kind, degrees, down=1: cdp.send('Input.dispatchMouseEvent', dict(type=kind, button='left' if down else 'none', buttons=down, clickCount=1, pointerType='pen', **dict(zip('xy', ring.at(degrees)))))
    pen('mousePressed', 45); pen('mouseMoved', 46); frames(p)
    assert p.locator('.sleep-clock-wrap.is-dragging').count() == 0, 'A small move is no pull yet'
    p.wait_for_timeout(260); [pen('mouseMoved', degrees) for degrees in range(47, 77)]; frames(p)
    assert p.locator('.sleep-clock-wrap.is-dragging[data-arc]').count() == 1 and p.locator('#anchorTime').input_value() == '09:00', p.locator('#anchorTime').input_value()
    pen('mouseReleased', 76)


@case
def the_night_passes_once_when_the_page_opens(site):
    watch = """new MutationObserver((list, me) => { const wrap = document.querySelector('[data-dawn]'); if (!wrap) return; me.disconnect(); window.__pass = []; window.__took = [performance.now()];
      const look = () => { __pass.push([new DOMMatrix(getComputedStyle(dialAnchor).transform), parseFloat(getComputedStyle(nightArc).strokeDasharray)].map(v => typeof v === 'number' ? v : (Math.atan2(v.e, -v.f) * 180 / Math.PI + 360) % 360)); if (wrap.hasAttribute('data-dawn')) requestAnimationFrame(look); else __took.push(performance.now()); }; requestAnimationFrame(look); }).observe(document, {subtree: true, attributes: true});"""
    p = site.open(init=watch, **MOTION); p.wait_for_function('window.__took?.length === 2'); seen = p.evaluate('__pass')
    ways = [(angle - 342.5 + 730) % 360 - 10 for angle, _ in seen]
    if args.browser == 'webkit': # in the very frame in which a transition of the compositor ends, WebKit may answer with a stale value
        stale = [i for i in range(1, len(ways) - 1) if ways[i] < ways[i - 1] - .1 and abs(ways[i + 1] - 122.5) < .5]
        ways, seen = ([v for i, v in enumerate(rows) if i not in stale[:1]] for rows in (ways, seen))
    assert all(p.evaluate("s => parseFloat(getComputedStyle(document.querySelector(s)).transitionDuration)", part) == .52 for part in ('.dial-light', '.night-arc', '.arc-rotation')), 'Afterwards the dial follows every change with its spring'
    took = p.evaluate("__took[1] - __took[0]"); assert 1100 < took < 2600, f'The night takes its time: {took:.0f} ms'
    assert ways[0] < 30 and abs(ways[-1] - 122.5) < .5 and all(b >= a - .1 for a, b in zip(ways, ways[1:])), f'The sun runs forwards from bedtime to its hour: {[round(way) for way in ways]}'
    assert all(abs(length / 4 - max(0, way - 2.5)) < 4 for way, (_, length) in zip(ways, seen)), f'The arc grows with it: {seen}'
    p = site.open(init=watch)
    assert p.evaluate('window.__pass') is None and p.evaluate(PLAN)['result'] == '22:50', 'Calm devices start with the finished picture'


@chromium_only
@case
def a_thumb_scrolling_over_the_slider_changes_nothing(site):
    p = site.open(**PHONE); finger = Finger(p)
    p.evaluate("durationSlider.scrollIntoView({block: 'center', behavior: 'instant'})"); box = p.locator('#durationSlider').bounding_box(); top = p.evaluate('scrollY')
    start = box['x'] + box['width'] * .85, box['y'] + 22
    finger.down(start); finger.move((start[0], start[1] - 180)); finger.up(); p.wait_for_timeout(250)
    assert p.evaluate('scrollY') > top + 40 and p.evaluate(PLAN)['hours'] == '8' and p.evaluate(STORED)['state']['hours'] == 8, p.evaluate(PLAN)


# Phone header, layout, rest

@case
def the_docked_result_leaves_the_header_alone(site):
    for width in [320, 345, 360, 375, 393, 430, 621, 680]:
        p = site.open(**{**PHONE, **MOTION, 'viewport': dict(width=width, height=760)})
        p.evaluate("document.querySelector('.sleep-tuning').scrollIntoView({block: 'start', behavior: 'instant'})")
        p.wait_for_function('!sleepCompact.hidden && ' + SETTLED)
        seen = p.evaluate("""() => { const box = el => el.getBoundingClientRect(), bar = box(sleepCompact), time = box(sleepCompact.querySelector('b, span')), link = sleepCompact.querySelector('a');
          const others = [...document.querySelectorAll('.brand-mark, .brand-word, .main-nav a, .nav-shell button')].filter(el => el.checkVisibility() && box(el).width > 1).map(box);
          return {free: others.every(o => o.right <= bar.left + .5 || o.left >= bar.right - .5), inHeader: bar.bottom <= box(document.querySelector('.site-header')).bottom + .5, height: bar.height,
            fits: time.left >= bar.left && time.right <= bar.right, link: document.elementFromPoint(time.left + time.width / 2, time.top + time.height / 2)?.closest('a') === link, text: sleepCompact.textContent}; }""")
        assert seen['free'] and seen['inHeader'] and seen['fits'] and seen['link'] and seen['height'] >= 44 and seen['text'] == 'Ins Bett 22:50 · Am Vorabend', (width, seen)
        site.close()


@case
def the_answer_stands_above_the_keyboard(site):
    p = site.open(**{**PHONE, 'viewport': dict(width=393, height=714)})
    p.evaluate("Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => 361})")
    p.evaluate("anchorTime.focus({preventScroll: true})"); p.wait_for_function('scrollY > 0'); p.wait_for_timeout(500)
    field, answer = p.evaluate("[anchorTime, liveTime].map(el => el.getBoundingClientRect()).map(box => [box.top, box.bottom])")
    assert field[0] > 0 and answer[1] <= 361 and p.evaluate("getComputedStyle(liveTime.parentElement).opacity") == '1', (field, answer)
    site.close()


@case
def no_value_moves_the_controls(site):
    p = site.open(); below = 'saveSleep.getBoundingClientRect().top + scrollY'
    for width in [320, 360, 393, 768, 1024]:
        p.set_viewport_size(dict(width=width, height=900)); frames(p); [enter(p, field, value) for field, value in [('#sleepHours', '8'), ('#sleepMinutes', '0'), ('#sleepLatency', '10')]]; still = p.evaluate(below)
        for hours, minutes, latency in [('15', '55', '55'), ('11', '35', '175'), ('0', '20', '0'), ('17', '0', '10'), ('8', 'x', '300')]:
            for field, value in [('#sleepHours', hours), ('#sleepMinutes', minutes), ('#sleepLatency', latency)]: p.locator(field).fill(value)
            assert abs(p.evaluate(below) - still) < 1, f'{width}px, {hours}:{minutes} + {latency}: the last control moves by {p.evaluate(below) - still}px'


@case
def layout_holds_from_320_to_1920(site):
    p = site.open(); enter(p, '#anchorTime', '9') # the sun at 135°: turned squares reach farthest at the diagonals
    for width, mode in [(width, mode) for width in [320, 360, 393, 480, 680, 768, 901, 1024, 1440, 1920] for mode in (0, 1)]:
        p.set_viewport_size(dict(width=width, height=900)); p.locator('.segmented label').nth(mode).click(); frames(p)
        seen = p.evaluate("""() => ({over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          small: [...document.querySelectorAll('.sleep-layout :is(button, input:not([type=radio], [type=checkbox]), .segmented label)')].filter(el => el.checkVisibility() && !el.closest('.sr-only')).filter(el => el.getBoundingClientRect().height < 44).map(el => el.id || el.className || el.textContent),
          cut: [...document.querySelectorAll('.sleep-layout :is(.chip, .button, .range-scale span, .clock-legend span, .timeline-stops > div, .preset-chip)')].filter(el => el.checkVisibility() && el.offsetWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)})""")
        assert seen == {'over': 0, 'small': [], 'cut': []}, (width, mode, seen)
        stops = p.evaluate("[...document.querySelectorAll('.timeline-stops > div')].map(el => { const words = document.createRange(); words.selectNodeContents(el); const r = words.getBoundingClientRect(); return [r.left, r.right]; })")
        assert stops[0][1] + 10 <= stops[1][0] <= stops[0][1] + 60 and stops[1][1] + 10 <= stops[2][0], f'{width}px, {mode}: the times stand in their order, falling asleep right after going to bed: {stops}'


@case
def the_night_fills_the_card_and_its_words_stay_readable(site):
    still, moving = site.open(), site.open(**MOTION)
    for p in (still, moving): p.add_style_tag(content='.sleep-visual, .sleep-visual *, .sleep-visual ::before { transition: none !important; }')
    sizes = [(still, 320, 640), (still, 393, 852), (still, 768, 1024), (still, 1100, 800), (still, 1440, 900), (still, 1920, 1080), (still, 2560, 1440)]
    if waits(moving, "document.querySelector('.shore.live')", 4000): sizes += [(moving, 393, 852), (moving, 1920, 1080)]
    for p, width, height in sizes:
        p.set_viewport_size(dict(width=width, height=height)); frames(p)
        for mode in ('wake', 'bed'):
            p.evaluate("mode => document.querySelector(`input[value=${mode}]`).click()", mode); p.wait_for_timeout(1700 if p == moving else 60) # a whole sunrise
            card, picture, words = p.evaluate(NIGHT)
            assert all(abs(a - b) <= 1.5 for a, b in zip(card, picture)), f'{width}px: the picture leaves a part of the card empty: {card} {picture}'
            p.add_style_tag(content='.sleep-visual :is(.panel-heading, .dial-hint, .clock-legend, .sleep-timeline) *, .sleep-visual .dial-hint { color: transparent !important; }'); frames(p)
            picture = base64.b64encode(p.locator('.sleep-visual').screenshot()).decode(); p.evaluate('document.head.lastElementChild.remove()'); frames(p)
            low = min(p.evaluate(CONTRAST, [picture, words]), key=lambda found: found[0])
            assert low[0] >= 4.5, f'{width}px, {mode}: «{low[1]}» stands at {low[0]:.2f}:1 on the night'


@case
def the_ink_waits_for_the_morning_sky(site):
    p = site.open(**MOTION); ink = "getComputedStyle(document.querySelector('.sleep-visual h2')).color"
    if not waits(p, "document.querySelector('.shore.live')", 6000): return  # without WebGL the still night keeps its light words
    night = p.evaluate(ink)
    seen = p.evaluate("""async () => { const card = document.querySelector('.sleep-visual'), title = card.querySelector('h2'), start = performance.now(), found = [];
      document.querySelector('input[value=bed]').click();
      while (performance.now() - start < 1500) { await new Promise(requestAnimationFrame); found.push([performance.now() - start, getComputedStyle(title).color, card.dataset.sky]); }
      return found; }""")
    assert seen[-1][2] == 'day' and seen[-1][1] != night, 'By day the words are dark'
    turned = next(time for time, color, _ in seen if color != night)
    assert 850 < turned < 1300, f'The sky is still dark while the words change after {turned:.0f} ms'


@case
def no_preset_name_is_cut(site):
    p = site.open()
    for width in (320, 360, 393, 430, 768, 1024):
        p.set_viewport_size(dict(width=width, height=800)); p.wait_for_timeout(150)
        cut = p.evaluate("[...document.querySelectorAll('.preset-chip button > :not(.sr-only), .duration-presets .chip, .duration-presets .chip *')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent.trim())")
        assert not cut, f'{width}px: {cut}'


@case
def nothing_runs_at_rest(site):
    p = site.open(init="""{ const native = requestAnimationFrame; window.__last = 0;
      window.requestAnimationFrame = f => native.call(window, time => { __last = performance.now(); f(time); }); }""", **MOTION)
    ring = Ring(p); ring.grab(105); ring.pull(105, 80); p.mouse.up(); p.mouse.move(5, 5)
    # The lake behind the ring may still finish its own spring: rest means that no frame came for a while.
    assert waits(p, 'performance.now() - __last > 900 && ' + SETTLED, 8000), 'The dial rests without frames'


with sync_playwright() as playwright:
    browser = getattr(playwright, args.browser).launch()
    site, failed, started = Site(browser), [], time.time()
    tests = [test for test in cases if args.browser == 'chromium' or not hasattr(test, 'chromium_only')]
    for test in tests:
        try:
            test(site)
        except (AssertionError, Error) as error:
            failed.append(test.__name__); print(f'FAIL {test.__name__}: {str(error).splitlines()[0] if str(error) else error!r}')
        finally:
            site.close()
    for name, options in [('desktop', {}), ('phone', PHONE)]:
        page = site.open(**options); page.locator('.sleep-visual').screenshot(path=args.output / f'{name}.png'); site.close()
    browser.close()
print(f'{"FAIL" if failed else "PASS"}: {len(tests) - len(failed)} of {len(tests)} sleep planner cases in {args.browser}, {time.time() - started:.0f} s')
sys.exit(bool(failed))
