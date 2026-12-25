"""Grade calculator: stored data, quick entry, undo, planning, overview, points and phones.

Every case runs in its own browser context, so one failure never hides the next.
"""
import argparse
import json
import os
import re
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

PATIENCE = float(os.environ.get('PATIENCE', 3 if os.environ.get('CI') else 1))  # GitHub's machines are slow and draw without a graphics card

parser = argparse.ArgumentParser()
parser.add_argument('--browser', choices=['chromium', 'webkit'], default='chromium')
parser.add_argument('--base-url', default='http://127.0.0.1:8000/')
parser.add_argument('--output', type=Path, default=Path('output/playwright/grades'))
parser.add_argument('--only', default='', help='regular expression on the case names')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
PAGE = args.base_url.rstrip('/') + '/sechserrechner/'
KEY = 'misterpfister-grades-v2'
CASES = []


def case(name, **context):
    def add(fn):
        CASES.append((name, fn, context))
        return fn
    return add


def row(name='', grade='', weight='1'):
    return {'name': name, 'grade': grade, 'weight': weight}


def subject(name, grades, **extra):
    return {'name': name, 'entries': [g if isinstance(g, dict) else row(grade=g) for g in grades], 'rounding': '0.01', 'gradeStep': '0.01',
            'target': '4.00', 'nextWeight': '1', 'scenario': '5.00', 'basis': 'exact', **extra}


def model(*subjects, active=0):
    return {'type': 'misterpfister-grades', 'version': 1, 'active': active, 'subjects': list(subjects)}


# Reduced motion shortens every transition to .01 ms instead of dropping it: a style read in the first frame is still the old one.
SETTLED = """new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  .then(() => Promise.all(document.getAnimations().filter(motion => motion instanceof CSSTransition).map(motion => motion.finished.catch(() => 0)))).then(() => 0)"""


class Tool:
    """One page with the calculator and short names for what the cases read."""

    def __init__(self, context, saved=None):
        self.context, self.errors, self.dialogs, self.answer = context, [], [], True
        self.page = context.new_page()
        self.page.set_default_timeout(4000 * PATIENCE)
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', self._dialog)
        self.page.goto(PAGE)
        if saved:
            self.store(saved); self.page.reload()
        self.page.evaluate(SETTLED)

    def _dialog(self, dialog):
        self.dialogs.append(dialog.message)
        dialog.accept() if self.answer else dialog.dismiss()

    def __getattr__(self, name): return getattr(self.page, name)
    def store(self, data): self.page.evaluate('([k, v]) => localStorage.setItem(k, v)', [KEY, json.dumps(data)])
    def stored(self): return json.loads(self.page.evaluate('k => localStorage.getItem(k)', KEY) or 'null')
    def text(self, selector): return self.page.locator(selector).text_content().strip().replace('\xa0', ' ')
    def grade(self, n): return self.page.locator('.grade-grade').nth(n - 1)
    def weight(self, n): return self.page.locator('.grade-weight').nth(n - 1)
    def remove(self, n): return self.page.locator('.grade-row').nth(n - 1).locator('button')
    def grades(self): return self.page.locator('.grade-grade').evaluate_all('els => els.map(el => el.value)')
    def weights(self): return self.page.locator('.grade-weight').evaluate_all('els => els.map(el => el.value)')
    def average(self): return self.text('#average')
    def focus(self): return self.page.evaluate("document.activeElement.id || document.activeElement.getAttribute('aria-label')")
    def invalid(self): return self.page.evaluate("[...document.querySelectorAll('.calculator-layout [aria-invalid=true]')].map(el => el.id || el.getAttribute('aria-label'))")
    def visible(self, selector): return self.page.locator(selector).is_visible()
    def subject(self): return self.text('#subjectSelect option:checked')

    def paste(self, n, content):
        """A real paste event with text/plain, as a spreadsheet or a note sends it. True when the page handled it."""
        self.grade(n).focus()
        return self.page.evaluate("""text => { const data = new DataTransfer(); data.setData('text/plain', text);
          return !document.activeElement.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true})); }""", content)

    def put_file(self, data):
        self.page.locator('#importFile').set_input_files({'name': 'noten.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()})


def eq(actual, expected, what):
    assert actual == expected, f'{what}: {actual!r} instead of {expected!r}'


# 1. Stored data ---------------------------------------------------------------------------------

@case('A long planning number never costs the saved grades')
def long_numbers(open_tool):
    t = open_tool(model(subject('Allgemein', ['4.5', '5.25'])))
    for field in ('targetAverage', 'nextWeight', 'scenarioGrade'):
        eq(t.locator(f'#{field}').get_attribute('maxlength'), '20', f'{field} limits its length')
        # Saves from before the limit: 40 characters are already in the store.
        t.evaluate("id => { const el = document.getElementById(id); el.removeAttribute('maxlength'); el.value = '4.' + '3'.repeat(38); el.dispatchEvent(new Event('input', {bubbles: true})); }", field)
        t.reload()
        eq((t.average(), t.grades()), ('4.88', ['4.5', '5.25']), f'Grades after 40 characters in {field}')
        eq(t.text('#saveStatus'), 'Lokal gespeichert', 'Save status')


@case('Single damaged values in the store are repaired, the rest stays')
def repaired(open_tool):
    broken = model(subject('Deutsch', [row('Test', '5', '2'), {'name': 7, 'grade': '4', 'weight': None}], target=4.5, nextWeight=None, scenario='x' * 60, rounding='0.3'))
    t = open_tool(broken)
    eq((t.average(), t.grades(), t.weights(), t.subject()), ('4.67', ['5', '4'], ['2', '1'], 'Deutsch'), 'Repaired subject')
    eq([t.locator(s).input_value() for s in ('#targetAverage', '#nextWeight', '#scenarioGrade', '#rounding')], ['4.00', '1', '5.00', '0.01'], 'Defaults for the damaged values')
    # Another format is not touched at all.
    t.evaluate('k => localStorage.setItem(k, JSON.stringify({type: "misterpfister-grades", version: 2, subjects: []}))', KEY); t.reload()
    t.grade(1).fill('5')
    eq(t.stored()['version'], 2, 'An unknown format stays as it is')


@case('Everything that can be stored can be read again and imported')
def large_store(open_tool):
    big = model(*[subject(f'Fach {i}', [row('Prüfung ' * 14, '4.75', '1.25')] * 100) for i in range(30)])
    t = open_tool(big)
    eq((t.average(), t.locator('#subjectSelect option').count()), ('4.75', 30), 'A full store loads')
    t.put_file(big); t.wait_for_function("document.querySelector('#toastMessage').textContent === 'Sicherung importiert.'")


@case('A second tab never overwrites newer grades')
def second_tab(open_tool):
    a = open_tool(model(subject('Allgemein', ['4.5', '']))); b = open_tool(same=a)
    b.grade(2).fill('5.5')
    b.locator('#addSubject').click(); b.locator('#subjectName').fill('Deutsch'); b.locator('#subjectName').press('Enter'); b.grade(1).fill('6')
    a.wait_for_function("document.querySelectorAll('#subjectSelect option').length === 2 && document.querySelector('.grade-grade').value === '4.5'")
    eq((a.subject(), a.average(), a.grades()), ('Allgemein', '5.00', ['4.5', '5.5']), 'Tab A shows the newer grades of its own subject')
    a.locator('.grade-name').first.fill('Test')
    names = [(s['name'], [e['grade'] for e in s['entries']]) for s in a.stored()['subjects']]
    eq(names, [('Allgemein', ['4.5', '5.5']), ('Deutsch', ['6', ''])], 'Store after an edit in the older tab')
    b.wait_for_function("document.querySelector('.grade-grade').value === '6'")
    eq(b.subject(), 'Deutsch', 'Tab B keeps its open subject')


@case('Taking over data keeps the caret, a half-typed name and clears stale undo steps')
def takeover(open_tool):
    a = open_tool(model(subject('Allgemein', ['4.5', '5']))); b = open_tool(same=a)
    a.locator('#loadExample').click(); a.locator('#undoAction').click()
    a.remove(2).click()
    b.wait_for_function("document.querySelectorAll('.grade-row').length === 1")
    a.locator('.grade-name').first.fill('Vokabeln'); a.locator('.grade-name').first.press('ArrowLeft')
    b.grade(1).fill('5.75')
    a.wait_for_function("document.querySelector('.grade-grade').value === '5.75'")
    eq(a.evaluate("[document.activeElement.getAttribute('aria-label'), document.activeElement.value, document.activeElement.selectionStart]"), ['Prüfung 1 (optional)', 'Vokabeln', 7], 'Field, text and caret')
    eq((a.visible('#undoLast'), a.visible('#gradeToast')), (False, False), 'Undo steps of the older data are gone')


@case('Opting out in one tab holds in the other one')
def opt_out(open_tool):
    a = open_tool(model(subject('Allgemein', ['4.5', '5']))); b = open_tool(same=a)
    b.locator('#saveGrades').uncheck()
    a.wait_for_function("!document.querySelector('#saveGrades').checked")
    a.grade(1).fill('6')
    eq((a.stored(), a.evaluate("localStorage.getItem('misterpfister-grades-saving')")), (None, 'false'), 'Nothing is stored again')
    eq((a.text('#saveStatus'), a.average()), ('Nur für diese Sitzung', '5.50'), 'The session goes on')
    # B saves again: A holds edits nobody has stored, so A keeps them and asks before it replaces B's data.
    b.locator('#saveGrades').check(); b.grade(2).fill('3')
    a.wait_for_timeout(200)
    eq((a.grades(), a.locator('#saveGrades').is_checked()), (['6', '5'], False), 'Own unsaved edits stay')
    a.answer = False; a.locator('#saveGrades').click()
    eq((a.locator('#saveGrades').is_checked(), [e['grade'] for e in a.stored()['subjects'][0]['entries']], len(a.dialogs)), (False, ['4.5', '3'], 1), 'Declined: the stored grades stay')
    a.answer = True; a.locator('#saveGrades').click()
    eq((a.locator('#saveGrades').is_checked(), [e['grade'] for e in a.stored()['subjects'][0]['entries']]), (True, ['6', '5']), 'Confirmed: this window replaces them')


@case('A page that returns from a frozen state checks the store')
def frozen(open_tool):
    t = open_tool(model(subject('Allgemein', ['4.5'])))
    # A suspended phone tab gets no storage event; it only becomes visible again.
    t.store(model(subject('Allgemein', ['4.5']), subject('Biologie', ['3'])))
    t.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    eq(t.locator('#subjectSelect option').all_text_contents(), ['Allgemein', 'Biologie'], 'Subjects after coming back')


# 2. Entry ---------------------------------------------------------------------------------------

@case('45 becomes 4.5 on leaving, without an error on the way')
def quick_grade(open_tool):
    t = open_tool()
    t.grade(1).click(); t.keyboard.type('45')
    eq((t.average(), t.invalid(), t.grade(1).input_value()), ('4.50', [], '45'), 'While typing')
    t.keyboard.press('Enter')
    eq((t.grade(1).input_value(), t.focus()), ('4.5', 'Note 2'), 'Enter completes the grade')
    for typed, value, average in [('475', '4.75', '4.63'), ('60', '6', '5.25'), ('600', '6', '5.25'), ('4,5', '4,5', '4.50')]:
        t.grade(2).fill(typed); t.grade(2).press('Tab')
        eq((t.grade(2).input_value(), t.average(), t.invalid()), (value, average, []), f'{typed} on leaving')
    eq([e['grade'] for e in t.stored()['subjects'][0]['entries']], ['4.5', '4,5'], 'Stored grades')
    t.grade(2).fill('65')
    eq((t.average(), t.invalid()), ('–', ['Note 2']), '65 is no grade')


@case('A pasted list fills the rows and never overwrites a grade')
def paste(open_tool):
    t = open_tool(model(subject('Allgemein', ['', '', '3']))); t.locator('.grade-name').nth(1).fill('Diktat')
    assert t.paste(1, '4.5\r\n5,25\n375\n\n6'), 'The page handles the list'
    eq(t.grades(), ['4.5', '5,25', '3.75', '6', '3'], 'Lines go down, the existing 3 moves')
    eq((t.average(), t.text('#toastMessage'), t.focus(), t.locator('.grade-name').nth(1).input_value()), ('4.50', '4 Noten eingefügt.', 'Note 4', 'Diktat'), 'Result, notice, focus and the name already there')
    t.locator('#undoAction').click(); eq(t.grades(), ['', '', '3'], 'One undo takes back the whole list')
    assert t.paste(1, 'Prüfung\tNote\tGewicht\nTest A\t45\t2\nTest B\t5.555\t1\nTest C\t5'), 'A table is handled'
    eq((t.grades(), t.weights(), t.locator('.grade-name').first.input_value()), (['4.5', '5', '3'], ['2', '1', '1'], 'Test A'), 'Tabs separate name, grade and weight')
    eq(t.text('#toastMessage'), '2 Noten eingefügt. 1 Zeile ohne gültige Note ausgelassen.', 'A line that was left out is named')
    t.locator('#undoAction').click()
    assert t.paste(3, '4 4.5 5'), 'Spaces separate grades on a single line'
    eq(t.grades(), ['', '', '4', '4.5', '5'], 'Pasting starts in the current row')
    assert not t.paste(1, '5.25') and not t.paste(1, 'Hallo Welt'), 'A single value is left to the browser'
    t.paste(1, '\n'.join(['5'] * 120))
    eq((len(t.grades()), t.text('#toastMessage')), (100, '97 Noten eingefügt. 23 weitere haben keinen Platz: höchstens 100 pro Fach.'), 'The limit of 100 rows holds')


@case('A blank weight counts as 1')
def blank_weight(open_tool):
    t = open_tool(model(subject('Allgemein', [row(grade='5'), row(grade='6', weight='3')])))
    t.weight(1).fill('')
    eq((t.average(), t.invalid(), t.text('#gradeCount')), ('5.75', [], '2 Noten'), 'Average with a blank weight')
    eq(t.locator('.chart-bars i:not(.is-ghost)').count(), 2, 'Bars')
    t.weight(1).press('Tab'); eq((t.weight(1).input_value(), t.stored()['subjects'][0]['entries'][0]['weight']), ('1', '1'), 'Leaving the field writes the 1')
    t.weight(2).fill(''); t.reload(); eq(t.average(), '5.50', 'Also after a reload')


@case('Typing 0.5 as a weight keeps the last result and shows no error')
def half_weight(open_tool):
    t = open_tool(model(subject('Allgemein', [row(grade='5'), row(grade='6')])))
    t.weight(1).focus(); t.keyboard.press('ControlOrMeta+a')
    for key in '0.':
        t.keyboard.type(key)
        eq((t.average(), t.invalid(), t.text('#gradeError'), t.text('#targetResult')), ('5.50', [], '', 'Mit jeder nächsten Note ab 1.00 erreicht.'), f'After {key!r}')
    t.keyboard.type('5'); eq(t.average(), '5.67', 'Weight 0.5')
    t.weight(1).fill('0'); eq(t.invalid(), [], 'A zero can still become 0.5')
    t.weight(1).press('Tab'); eq((t.average(), t.invalid(), t.text('#gradeError')), ('–', ['Gewicht 1'], 'Gewicht 1: 0.01 bis 100, ohne %.'), 'A zero that is left is an error')
    t.weight(1).fill('1')
    t.locator('#nextWeight').focus(); t.keyboard.press('ControlOrMeta+a'); before = t.text('#scenarioResult')
    for key in '0.':
        t.keyboard.type(key); eq((t.text('#scenarioResult'), t.invalid()), (before, []), f'Next weight after {key!r}')
    t.keyboard.press('Tab'); eq(t.invalid(), ['nextWeight'], 'Next weight 0 is reported on leaving')


@case('An error names its row, stands below it and is linked to the field')
def errors(open_tool):
    t = open_tool(model(subject('Allgemein', ['5', '4', '6'])))
    for field, value, message in [('grade', '7', 'Note 2: zwischen 1 und 6.'), ('grade', '4.755', 'Note 2: höchstens zwei Dezimalstellen.'), ('weight', '50%', 'Gewicht 2: 0.01 bis 100, ohne %.')]:
        target = t.locator(f'.grade-{field}').nth(1); before = target.input_value()
        target.fill(value)
        eq((t.text('#gradeError'), target.get_attribute('aria-describedby')), (message, 'gradeError'), value)
        gap = t.evaluate("() => { const row = document.querySelectorAll('.grade-row')[1].querySelector('input').getBoundingClientRect(), next = document.querySelectorAll('.grade-row')[2].getBoundingClientRect(), box = document.querySelector('#gradeError').getBoundingClientRect(); return box.top >= row.bottom && box.bottom <= next.top + 1; }")
        assert gap, 'The reason stands between the faulty row and the next one'
        target.fill(before); eq((t.text('#gradeError'), target.get_attribute('aria-describedby'), t.locator('.grade-row').count()), ('', None, 3), 'Corrected')
    t.locator('#pointsEarned').fill('99'); eq(t.locator('#pointsEarned').get_attribute('aria-describedby'), 'pointsError', 'Points fields')
    t.locator('#targetAverage').fill('9'); eq(t.locator('#targetAverage').get_attribute('aria-describedby'), 'targetResult targetDetail', 'Target field')
    t.locator('#addSubject').click(); t.locator('#subjectName').press('Enter')
    eq((t.text('#subjectError'), t.locator('#subjectName').get_attribute('aria-invalid'), t.focus()), ('Bitte einen Namen eingeben.', 'true', 'subjectName'), 'A subject without a name')
    t.locator('#subjectName').fill('B'); eq((t.text('#subjectError'), t.locator('#subjectName').get_attribute('aria-invalid')), ('', 'false'), 'The message leaves with the first letter')


@case('Screen readers hear one sentence per change, not five per key')
def announcements(open_tool):
    t = open_tool()
    t.evaluate("""() => { window.__said = []; for (const el of document.querySelectorAll('.calculator-layout [role=status], .calculator-layout [aria-live=polite], .calculator-layout output:not([aria-live=off])'))
      new MutationObserver(() => __said.push(el.id || el.className)).observe(el, {childList: true, characterData: true, subtree: true}); }""")
    t.grade(1).click(); t.keyboard.type('4.75', delay=30); t.wait_for_timeout(700)
    eq(t.evaluate('__said'), ['gradeSummary'], 'Live regions written for one grade')
    eq(t.text('#gradeSummary'), 'Schnitt 4.75 aus 1 Note. Mit einer 5.00 neu 4.88. Du brauchst mindestens eine 3.25.', 'The sentence')
    t.keyboard.type('5'); t.wait_for_timeout(700); eq(t.text('#gradeSummary'), 'Note 1: höchstens zwei Dezimalstellen.', 'Errors are part of it')


@case('An empty calculator shows a plain dash and a level placeholder')
def empty_state(open_tool):
    t = open_tool()
    eq([t.text(s) for s in ('#average', '#scenarioResult')], ['–', '–'], 'Empty values')
    eq(t.locator('#average').evaluate('el => getComputedStyle(el).letterSpacing'), 'normal', 'No tracking on the dash')
    size = "el => getComputedStyle(el).fontSize"
    eq(t.grade(1).evaluate(size), '16px', 'The empty grade field has the size of its placeholder')
    t.grade(1).fill('5'); eq(t.grade(1).evaluate(size), '20px', 'A grade is set large')


# 3. Undo ----------------------------------------------------------------------------------------

@case('Every deletion can be taken back, one by one')
def undo_steps(open_tool):
    t = open_tool(model(subject('Allgemein', ['4.5', '5', '5.5', '6'])))
    t.remove(1).click(); t.wait_for_timeout(400); t.remove(1).click()
    eq(t.grades(), ['5.5', '6'], 'Two deletions')
    t.locator('#undoAction').click()
    eq((t.grades(), t.text('#toastMessage'), t.visible('#undoAction')), (['5', '5.5', '6'], 'Note wiederhergestellt. Noch 1 Schritt.', True), 'First undo')
    t.locator('#undoAction').click()
    eq((t.grades(), t.visible('#gradeToast'), t.visible('#undoLast')), (['4.5', '5', '5.5', '6'], False, False), 'Second undo')
    eq(t.dialogs, [], 'Undoing in order asks nothing')


@case('A double click on delete removes one grade')
def double_delete(open_tool):
    t = open_tool(model(subject('Allgemein', ['4.5', '5', '5.5', '6'])))
    t.remove(1).dblclick()
    eq(t.grades(), ['5', '5.5', '6'], 'Grades after a double click')


@case('A double tap on delete touches nothing that slides under the finger', viewport={'width': 393, 'height': 700}, has_touch=True, is_mobile=True)
def double_tap(open_tool):
    for grades in (['4.5'], ['4.5', '5'], ['4.5', '5', '5.5'], ['4.5', '5', '5.5', '6']):
        t = open_tool(model(subject('Allgemein', grades))); t.remove(1).scroll_into_view_if_needed(); box = t.remove(1).bounding_box()
        for _ in range(2): t.touchscreen.tap(box['x'] + 22, box['y'] + 22)
        eq((t.grades(), t.visible('#undoAction')), (grades[1:] or [''], True), f'One of {len(grades)} grades is gone, nothing else happened')
        t.close()


@case('Keyboard deletion leads straight to undo, and closing the notice keeps the way back')
def keyboard_undo(open_tool):
    t = open_tool(model(subject('Allgemein', ['4', '4.5', '5', '5.5'])))
    t.remove(3).focus(); t.keyboard.press('Enter')
    eq((t.focus(), t.grades()), ('undoAction', ['4', '4.5', '5.5']), 'Focus after a keyboard deletion')
    t.keyboard.press('Escape'); eq((t.focus(), t.visible('#gradeToast')), ('Note 3', False), 'Escape returns to the grades')
    # The notice is gone, the way back is not: it stays in the heading of the entries.
    assert t.visible('#undoLast'), 'Undo stays available in the heading'
    t.locator('#undoLast').focus(); t.keyboard.press('Enter')
    eq((t.grades(), t.focus(), t.visible('#undoLast')), (['4', '4.5', '5', '5.5'], 'Note 3', False), 'Undo restores the row and focuses it')


@case('A floating notice makes room after ten seconds, the way back stays')
def lasting_undo(open_tool, context):
    context.clock.install(); t = open_tool(model(subject('Allgemein', ['4', '5'])))
    t.remove(1).click(); t.mouse.move(0, 0); t.clock.run_for(9000)
    eq((t.visible('#undoAction'), t.visible('#undoLast')), (True, False), 'The notice offers undo, once')
    t.clock.run_for(2000); eq((t.visible('#gradeToast'), t.visible('#undoLast'), t.focus()), (False, True, 'undoLast'), 'It uncovers the page, and undo waits in the heading with the focus')
    t.keyboard.press('Control+z'); eq((t.grades(), t.visible('#undoLast')), (['4', '5'], False), 'Ctrl+Z outside a text field takes the step back')
    t.remove(1).focus(); t.keyboard.press('Enter'); t.clock.run_for(60000)
    eq((t.visible('#gradeToast'), t.focus()), (True, 'undoAction'), 'It never leaves while the keyboard is on it')
    t.locator('#closeToast').click(); eq((t.visible('#gradeToast'), t.visible('#undoLast')), (False, True), 'Closed: it waits in the heading')
    t.mouse.move(0, 0); t.put_file({'type': 'other'}); t.wait_for_function("!document.querySelector('#gradeToast').hidden")
    t.clock.run_for(11000); eq((t.visible('#gradeToast'), t.visible('#undoLast')), (False, True), 'A notice without undo leaves by itself')


@case('Undo asks before it discards newer entries, but not after a mere subject change')
def undo_guard(open_tool):
    t = open_tool(model(subject('Mathe', ['4', '5']), subject('Deutsch', ['6'])))
    t.remove(1).click(); t.locator('#subjectSelect').select_option(index=1)
    t.locator('#undoAction').click()
    eq((t.dialogs, t.subject(), t.grades()), ([], 'Mathe', ['4', '5']), 'Undo after switching the subject')
    t.remove(1).click(); t.locator('#closeToast').click(); t.grade(1).fill('3'); t.answer = False; t.locator('#undoLast').click()
    eq((len(t.dialogs), t.grades()), (1, ['3']), 'Declined: the newer grade stays')


# 4. Rounding, export, planning --------------------------------------------------------------------

@case('New subjects follow the rounding already chosen')
def rounding(open_tool):
    t = open_tool(model(subject('Mathe', ['4.75'], rounding='0.5', gradeStep='0.5', basis='display'), subject('Alt', ['4.75'])))
    t.locator('#addSubject').click(); t.locator('#subjectName').fill('Neu'); t.locator('#subjectName').press('Enter'); t.grade(1).fill('4.75')
    eq([t.locator(s).input_value() for s in ('#rounding', '#gradeStep', '#targetBasis')], ['0.5', '0.5', 'display'], 'A new subject inherits the rules')
    eq(t.locator('#overviewRows td:last-child').all_text_contents(), ['5.00', '4.75', '5.00'], 'Every subject keeps its own rounding')
    t.locator('#loadExample').click(); eq((t.subject(), t.locator('#rounding').input_value()), ('Beispiel', '0.5'), 'The example follows as well')


@case('An empty row never blocks the export')
def export_blank(open_tool):
    t = open_tool(model(subject('Allgemein', [row(grade='5', weight=''), row(weight='')])))
    t.locator('#openSubjectSettings').click()
    with t.expect_download() as download: t.locator('#exportGrades').click()
    data = json.loads(Path(download.value.path()).read_text())
    eq([(e['grade'], e['weight']) for e in data['subjects'][0]['entries']], [('5', '1'), ('', '1')], 'Exported rows')
    t.put_file(data); t.wait_for_function("document.querySelector('#toastMessage').textContent === 'Sicherung importiert.'")


@case('A blocked export leads to the faulty field')
def export_error(open_tool):
    t = open_tool(model(subject('Deutsch', ['5']), subject('Mathematik', ['4', '7'])))
    t.locator('#openSubjectSettings').click(); t.locator('#exportGrades').click()
    eq((t.subject(), t.focus(), t.text('#toastMessage')), ('Mathematik', 'Note 2', 'Export nicht möglich: ungültige Eingabe in «Mathematik».'), 'Subject, field and notice')


@case('The planner spreads an unreachable target over several exams')
def series(open_tool):
    t = open_tool(model(subject('Allgemein', ['3', '3.5'], target='4.5')))
    line = lambda: [re.sub(r'\s+', ' ', x) for x in t.locator('#seriesList li').all_text_contents()]
    eq((t.text('#targetResult'), line()), ('Selbst eine 6.00 reicht als nächste Note nicht.', ['2 Noten je 5.75', '3 Noten je 5.34', '4 Noten je 5.13']), 'Out of reach with one exam')
    t.locator('#targetAverage').fill('4'); eq((t.text('#targetResult'), line()), ('Du brauchst mindestens eine 5.50.', ['2 Noten je 4.75', '3 Noten je 4.50', '4 Noten je 4.38']), 'Within reach')
    t.locator('#targetAverage').fill('5.9'); eq((t.text('#seriesTitle'), line()), ('Auch mit fünf Mal 6.00 nicht erreichbar.', []), 'Beyond five exams')
    t.locator('#targetAverage').fill('2'); eq(t.visible('#targetSeries'), False, 'Not needed once the target is safe')


@case('The needed grade is labelled in the chart')
def need_label(open_tool):
    t = open_tool(model(subject('Allgemein', ['4', '3.5'], target='4')))
    line = t.locator('.chart-line.is-need'); label = lambda el: el.evaluate("el => getComputedStyle(el, '::after').content")
    eq((label(line), label(t.locator('.chart-line.is-avg'))), ('"nötig 4.50"', '"Ø 3.75"'), 'Labels')
    assert t.visible('#captionNeed') and 'nötige Note' in t.text('.chart-caption'), 'The caption explains the line'
    assert t.visible('#captionNext'), 'It names the bar'
    t.locator('.grade-grade').first.fill('7'); assert not t.visible('#captionNext') and not t.visible('.is-ghost'), 'No bar, no caption for it'


# 5. Instrument ------------------------------------------------------------------------------------

def level(t, grade):
    """Where a grade stands in the chart, in page pixels."""
    box = t.locator('.chart-bars').bounding_box(); return box['y'] + box['height'] * (6 - grade) / 5


# What scale and mountain show, both as 0 (grade 1) to 1 (grade 6): ring, bead and route for the average, then the two marks of the simulation.
MARKS = """() => { const $ = id => document.getElementById(id), climbed = id => (38 - +$(id).getAttribute('transform').match(/[ ,]([-\\d.]+)\\)/)[1]) / 96;
  return [parseFloat($('scaleFill').style.strokeDasharray) / 75, +$('gradeScale').style.getPropertyValue('--avg'), climbed('climber'), (38 - $('routeWalked').getAttribute('y')) / 96, +$('gradeScale').style.getPropertyValue('--sim'), climbed('simClimber')]; }"""


def near(values, expected, what, off=.002):
    assert all(abs(v - e) <= off for v, e in zip(values, expected)), f'{what}: {[round(v, 4) for v in values]} instead of {expected}'


@case('The dashed bar can be pulled, and every other view follows')
def drag(open_tool):
    t = open_tool(model(subject('Allgemein', ['4', '5'], target='4.5')))
    ghost = t.locator('.chart-bars .is-ghost'); box = ghost.bounding_box(); x = box['x'] + box['width'] / 2
    shown = lambda: [t.locator(s).input_value() for s in ('#scenarioGrade', '#scenarioSlider')] + [t.text(s) for s in ('.chart-tab', '#scenarioResult', '#keySim')]
    t.mouse.move(x, level(t, 5) + 8); t.mouse.down()
    eq(shown(), ['5.00', '5', '5.0', '4.67', '4.67'], 'Taken near its edge the bar stays where it is')
    t.mouse.move(x, level(t, 5.5) + 8); eq(shown(), ['5.50', '5.5', '5.5', '4.83', '4.83'], 'Pulled to 5.5')
    near(t.evaluate(MARKS), [.7, .7, .7, .7, .76667, .76667], 'Scale and mountain')
    eq((t.average(), t.text('#targetResult')), ('4.50', 'Du brauchst mindestens eine 4.50.'), 'A simulation changes neither the average nor the needed grade')
    eq(t.stored()['subjects'][0]['scenario'], '5.00', 'Nothing is stored on the way')
    t.mouse.up(); eq(t.stored()['subjects'][0]['scenario'], '5.50', 'Stored on release')
    t.mouse.click(x, level(t, 2)); eq(shown()[0], '2.00', 'A click in the column brings the edge there')
    t.mouse.move(x, level(t, 2)); t.mouse.down()
    for y, grade in [(level(t, 6) - 300, '6.00'), (level(t, 1) + 300, '1.00')]:
        t.mouse.move(x, y); eq(shown()[0], grade, 'The bar ends at 1 and 6')
        assert t.locator('.chart-tab').bounding_box()['y'] + t.locator('.chart-tab').bounding_box()['height'] <= level(t, 1) + 1, 'The handle never sinks below the base line'
    t.mouse.up()
    t.locator('#gradeStep').evaluate("el => { el.value = '0.5'; el.dispatchEvent(new Event('input', {bubbles: true})); }")
    t.mouse.click(x, level(t, 4.3)); eq(shown()[:3], ['4.50', '4.5', '4.5'], 'Wider grade steps are kept')
    t.locator('#scenarioSlider').press('ArrowRight'); eq(shown()[:3], ['5.00', '5', '5.0'], 'The slider moves the same bar')
    eq(t.evaluate("[...document.querySelectorAll('.entry-chart, .entry-chart *')].filter(el => el.tabIndex >= 0).length"), 0, 'The chart adds no second tab stop')


@case('Only the chosen comparison looks chosen, also under the pointer')
def comparison(open_tool):
    t = open_tool(model(subject('Allgemein', ['4', '5']))); fields = t.locator('.compare-options button')
    fields.nth(4).click(); t.locator('#scenarioSlider').evaluate("el => { el.value = 4; el.dispatchEvent(new Event('input')); }"); t.evaluate(SETTLED)
    fills = fields.evaluate_all('els => els.map(el => [el.matches("[aria-pressed=true]"), getComputedStyle(el).backgroundColor])')
    chosen = [fill for pressed, fill in fills if pressed]
    assert len(chosen) == 1 and [fill for _, fill in fills].count(chosen[0]) == 1, f'One filled field: {fills}'


@case('A finger pulls the bar by its handle and scrolls the page beside it', viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True)
def touch_drag(open_tool):
    t = open_tool(model(subject('Allgemein', ['4', '5'])))
    t.locator('.entry-chart').evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    grab = t.locator('.chart-grab').bounding_box(); assert min(grab['width'], grab['height']) >= 44, f'The handle has room for a finger: {grab}'
    eq([t.locator(s).evaluate('el => getComputedStyle(el).touchAction') for s in ('.chart-grab', '.is-ghost', '.entry-chart')], ['none', 'auto', 'auto'], 'Only the handle keeps the page from scrolling')
    if args.browser != 'chromium': return
    cdp = t.context.new_cdp_session(t.page); x = grab['x'] + grab['width'] / 2
    def swipe(y, to):
        for i in range(9): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove' if i else 'touchStart', 'touchPoints': [{'x': x, 'y': y + (to - y) * i / 8}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); t.wait_for_timeout(300)
    before = t.evaluate('scrollY'); swipe(level(t, 5), level(t, 3))
    eq((t.locator('#scenarioGrade').input_value(), t.evaluate('scrollY'), t.stored()['subjects'][0]['scenario']), ('3.00', before, '3.00'), 'The handle')
    x = t.locator('.chart-bars i').first.bounding_box()['x'] + 20; swipe(level(t, 3), level(t, 3) - 90)
    assert t.evaluate('scrollY') > before + 40 and t.locator('#scenarioGrade').input_value() == '3.00', 'Beside the handle the page scrolls and the grade stays'


# The opening self-check is over and the needle has stood still for a quarter of a second.
AT_REST = """() => { const at = document.querySelector('#gradeScale').style.getPropertyValue('--avg');
  if (document.querySelector('.is-checking') || at !== window.__at) { window.__at = at; window.__since = performance.now(); }
  return performance.now() - window.__since > 250 && performance.now() > 900; }"""


@case('The number changes at once, needle and marker spring after it together', reduced_motion='no-preference')
def spring(open_tool):
    t = open_tool(model(subject('Allgemein', ['4', '4']))); t.wait_for_function(AT_REST)
    first, film, last = t.evaluate("""async marks => { const read = eval(marks), film = [], scale = document.querySelector('#gradeScale'), field = document.querySelectorAll('.grade-grade')[1];
      new MutationObserver(() => film.push(read())).observe(scale, {attributes: true, attributeFilter: ['style']});
      field.value = '6'; field.dispatchEvent(new Event('input', {bubbles: true}));
      const first = [document.querySelector('#average').textContent, read()[1]];
      await new Promise(done => setTimeout(done, 1800)); return [first, film, read()]; }""", MARKS)
    eq(first, ['5.00', .6], 'Number and needle in the moment of the entry')
    assert len(film) > 15, f'{len(film)} steps are no movement'
    for step in film: near(step[:4], [step[1]] * 4, 'Ring, bead, marker and route agree in every frame'); near(step[4:], [step[4]] * 2, 'So do the two marks of the simulation')
    top = max(step[1] for step in film); assert .802 < top < .85, f'The needle swings a little past its goal and settles: {top}'
    near(last, [.8, .8, .8, .8, .8, .8], 'At rest')


@case('The instrument spends no frame at rest or out of sight', reduced_motion='no-preference')
def idle(open_tool, context):
    context.add_init_script("{ const next = requestAnimationFrame; window.__frames = 0; window.requestAnimationFrame = fn => { __frames++; return next(fn); }; }")
    t = open_tool(model(subject('Allgemein', ['4', '4'])))
    settled = lambda value: t.wait_for_function("value => document.querySelector('#gradeScale').style.getPropertyValue('--avg') === value", arg=value)
    settled('0.6000'); t.wait_for_timeout(700); before = t.evaluate('__frames'); t.wait_for_timeout(600)
    eq(t.evaluate('__frames') - before, 0, 'Frames requested by a page at rest')
    t.evaluate("window.scrollTo({top: document.body.scrollHeight, behavior: 'instant'})"); t.wait_for_timeout(300)
    t.evaluate("() => { const field = document.querySelector('.grade-grade'); field.value = '6'; field.dispatchEvent(new Event('input', {bubbles: true})); }"); t.wait_for_timeout(600)
    eq((t.average(), t.evaluate(MARKS)[1]), ('5.00', .6), 'Out of sight the number is right and the needle waits')
    t.evaluate("window.scrollTo({top: 0, behavior: 'instant'})"); settled('0.8000')


@case('A full 6 hoists the flag once, a lower average takes it down', reduced_motion='no-preference')
def flag(open_tool):
    t = open_tool(model(subject('Allgemein', ['5.5', '']))); up = "document.querySelector('#summitFlag path').getBBox().y < -74.5"; t.wait_for_timeout(1500)
    assert not t.evaluate(up), 'Below 6 the flag waits at the foot of its pole'
    t.grade(1).fill('6'); eq(t.average(), '6.00', 'Number'); t.wait_for_function(up); t.wait_for_timeout(3300)
    t.evaluate("() => { window.__poses = new Set(); const cloth = document.querySelector('#summitFlag path'); new MutationObserver(() => __poses.add(cloth.getAttribute('d'))).observe(cloth, {attributes: true}); }")
    t.locator('#scenarioSlider').press('ArrowRight'); t.grade(2).fill('6'); t.wait_for_timeout(900)
    assert t.evaluate('__poses.size') == 1 and t.evaluate(up), 'It hangs still and is not hoisted again'
    t.grade(2).fill('5.98'); eq(t.average(), '5.99', 'Just below 6'); t.wait_for_function(f'!({up})')
    t.locator('#rounding').evaluate("el => { el.value = '0.5'; el.dispatchEvent(new Event('input', {bubbles: true})); }"); t.wait_for_timeout(900)
    eq((t.average(), t.evaluate(up)), ('6.00', False), 'A 6 that is only rounded is not the summit')


@case('Without motion everything stands at its place at once')
def still(open_tool):
    t = open_tool(model(subject('Allgemein', ['6'], scenario='4')))
    near(t.evaluate(MARKS), [1, 1, 1, 1, .8, .8], 'Marks'); assert t.evaluate("document.querySelector('#summitFlag path').getBBox().y < -74.5"), 'Flag'
    t.grade(1).fill('3.5'); near(t.evaluate(MARKS), [.5, .5, .5, .5, .55, .55], 'Marks after a change')


SIZES = [(320, 640), (375, 667), (393, 852), (680, 900), (768, 1024), (901, 700), (1024, 900), (1151, 900), (1280, 560), (1366, 657), (1440, 1000), (1920, 1080), (3440, 1440)]


@case('The painted mountain and the instrument fit together at every width')
def registration(open_tool):
    t = open_tool(model(subject('Allgemein', ['4.5'])))
    for theme in ('dark', 'light'):
        if t.locator('html').get_attribute('data-theme') != theme: t.locator('[data-theme-toggle]').click(); t.wait_for_function(f"document.documentElement.dataset.theme === '{theme}'")
        # In the file, four pixels to the unit of the instrument, the summit lies at 1201.6, 728: rock below it, sky above it.
        sky, rock, size = t.evaluate("""async () => { const url = getComputedStyle(document.querySelector('.summit-print'), '::before').backgroundImage.match(/url\\("([^"]+)"/)[1], image = new Image(); image.src = url; await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), {width: image.naturalWidth, height: image.naturalHeight}), ink = canvas.getContext('2d'); ink.drawImage(image, 0, 0);
          const mean = (x, y) => { const px = ink.getImageData(x, y, 24, 24).data; let sum = 0; for (let i = 0; i < px.length; i += 4) sum += px[i] + px[i + 1] + px[i + 2]; return Math.round(sum / 24 / 24); };
          return [mean(1182, 680), mean(1192, 768), [image.naturalWidth, image.naturalHeight]]; }""")
        assert size == [2400, 1920] and sky - rock > 120, f'{theme}: summit of the painting {sky} {rock} {size}'
        for width, height in SIZES:
            t.set_viewport_size({'width': width, 'height': height}); t.evaluate(SETTLED)
            off = t.evaluate("""() => { const print = document.querySelector('.summit-print'), box = print.getBoundingClientRect(), css = getComputedStyle(print, '::before'), wide = parseFloat(css.backgroundSize), route = document.querySelector('#route');
              const top = route.getPointAtLength(route.getTotalLength()).matrixTransform(document.querySelector('.gauge').getScreenCTM()), [, down] = css.backgroundPosition.split(',')[0].match(/%\\s*(-?[\\d.]+)px/);
              return [top.x - (box.x + (box.width - wide) / 2 + 1201.6 / 2400 * wide), top.y - (box.y + +down + 728 / 2400 * wide), Math.min(0, wide - box.width)]; }""")
            assert max(map(abs, off)) < .8, f'{theme} {width}x{height}: route and summit are {off} px apart'


@case('Title, subject and readings keep clear of the ring at every width')
def clearance(open_tool):
    t = open_tool(model(subject('Naturwissenschaften', ['4.5', '5.25'], target='5.5')))
    for width, height in SIZES:
        t.set_viewport_size({'width': width, 'height': height}); t.evaluate(SETTLED)
        gaps = t.evaluate("""() => { const dial = document.querySelector('.gauge').getBoundingClientRect(), u = dial.width / 240;
          const ring = Array.from({length: 271}, (_, i) => (i + 135) * Math.PI / 180).map(a => [dial.x + dial.width / 2 + 94 * u * Math.cos(a), dial.y + dial.height / 2 + 94 * u * Math.sin(a)]);
          const lines = selector => { const texts = document.createTreeWalker(document.querySelector(selector), NodeFilter.SHOW_TEXT), range = document.createRange(), found = [];
            while (texts.nextNode()) { range.selectNodeContents(texts.currentNode); found.push(...range.getClientRects()); } return found.filter(r => r.width); };
          return Object.fromEntries(['#result-title', '#resultSubject', '#gradeCount', '#readingSim', '#readingTarget'].map(selector => [selector, Math.round(Math.min(...lines(selector).flatMap(({x, y, right, bottom, height}) =>
            ring.map(([px, py]) => Math.hypot(Math.max(x - px, 0, px - right), Math.max(y + height * .2 - py, 0, py - bottom + height * .2)) - 7.75 * u))) * 10) / 10])); }""")
        assert min(gap for gap in gaps.values() if gap is not None) >= 3, f'{width}x{height}: {gaps}'


@case('Marks leave the numerals, the count and each other free')
def marks(open_tool):
    t = open_tool(model(subject('Eins', ['1', '1'], target='1', scenario='1'), subject('Sechs', ['6', '6'], target='6', scenario='6'), subject('Dicht', ['4'] * 12, target='4.15', scenario='6')))
    for width, height in [(320, 640), (375, 667), (393, 852), (1024, 900), (1440, 1000)]:
        t.set_viewport_size({'width': width, 'height': height})
        for index, name in enumerate(('1.00', '6.00', '4.00')):
            t.locator('#subjectSelect').select_option(str(index)); t.evaluate(SETTLED)
            found = t.evaluate("""() => { const el = selector => document.querySelector(selector), dial = el('.gauge').getBoundingClientRect(), cx = dial.x + dial.width / 2, cy = dial.y + dial.height / 2;
              const print = r => ({x: r.x, right: r.right, y: r.y + r.height * .2, bottom: r.bottom - r.height * .2}), range = document.createRange(); range.selectNodeContents(el('#gradeCount'));
              const gap = (r, x, y) => Math.hypot(Math.max(r.x - x, 0, x - r.right), Math.max(r.y - y, 0, y - r.bottom));
              const mark = selector => { const i = el(selector), r = i.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return {x, y, w: i.offsetWidth, h: i.offsetHeight, far: Math.hypot(x - cx, y - cy)}; };
              const avg = mark('#scalePointer i'), sim = mark('#scenarioPointer i'), target = mark('#targetPointer i'), out = [(target.x - cx) / target.far, (target.y - cy) / target.far];
              const corners = [-1, 1].map(side => [target.x + out[0] * target.h / 2 - side * out[1] * target.w / 2, target.y + out[1] * target.h / 2 + side * out[0] * target.w / 2]);
              const texts = [...document.querySelectorAll('.gauge-labels text')].map(node => print(node.getBoundingClientRect())).concat(print(range.getBoundingClientRect()));
              return { free: Math.min(...texts.flatMap(r => [gap(r, avg.x, avg.y) - avg.w / 2 - 3.5, gap(r, sim.x, sim.y) - sim.w / 2 - 1.5, ...corners.map(([x, y]) => gap(r, x, y))])),
                cap: target.far + target.h / 2 - sim.far - sim.w / 2 - 1.5, above: Boolean(el('#targetPointer').compareDocumentPosition(el('#scenarioPointer')) & 4), summit: getComputedStyle(el('#routeTarget')).opacity }; }""")
            assert found['free'] >= 1.5 and found['cap'] >= 4.5 and found['above'], f'{width}px at {name}: {found}'
            eq(found['summit'], '0' if name == '6.00' else '1', 'The flag takes the place of the target on the summit')


@case('Switched on, the instrument checks itself once; the first input ends that', reduced_motion='no-preference')
def self_check(open_tool, context):
    context.add_init_script("{ const native = requestAnimationFrame; window.__frames = 0; window.requestAnimationFrame = draw => native.call(window, now => { __frames++; draw(now); }); }")
    watch = """() => { window.__film = []; const scale = document.querySelector('#gradeScale'); new MutationObserver(() => __film.push(+scale.style.getPropertyValue('--avg'))).observe(scale, {attributes: true, attributeFilter: ['style']}); }"""
    page = context.new_page(); page.goto(PAGE); page.evaluate(watch); page.wait_for_function(AT_REST)
    film, now, dash = page.evaluate("[__film, +document.querySelector('#gradeScale').style.getPropertyValue('--avg'), document.querySelector('#average').textContent.trim()]")
    assert max(film) > .95 and now == 0 and dash == '–', f'Up to the 6 and back to the start, without a number: {max(film)} {now} {dash}'
    before = page.evaluate('__frames'); page.wait_for_timeout(500); eq(page.evaluate('__frames') - before, 0, 'Frames after the check')
    page.goto(PAGE); page.evaluate(watch); page.wait_for_function('__film.length > 4'); page.locator('.grade-grade').first.fill('3'); high = page.evaluate('Math.max(...__film)')
    eq(page.locator('.is-checking').count(), 0, 'Check after an input'); page.wait_for_function(AT_REST)
    film = page.evaluate('__film'); assert film[-1] == .4 and (high > .4 or max(film) < .46), f'From there the needle goes straight to the grade: {film[-1]}'
    page.close()


@case('Forced colours turn the instrument into a line drawing', forced_colors='active')
def forced(open_tool):
    if args.browser != 'chromium': return
    t = open_tool(model(subject('Allgemein', ['4.5', '5.25'])))
    ink, labels, fill, marks = t.evaluate("""() => { const css = el => getComputedStyle(typeof el === 'string' ? document.querySelector(el) : el);
      return [css('#result-title').color, [...new Set([...document.querySelectorAll('.gauge-labels text')].map(el => css(el).fill))], css('.route-target').fill, ['#scalePointer i', '#targetPointer i', '#readingTarget i'].map(el => css(el).forcedColorAdjust)]; }""")
    eq((labels, fill, marks), ([ink], ink, ['none'] * 3), 'Numerals, target and marks in the text colour of the system')


# 6. Overview and points ---------------------------------------------------------------------------

@case('The overview lists plus and minus points')
def balance(open_tool):
    t = open_tool(model(*[subject(n, [g]) for n, g in [('A', '4.5'), ('B', '5'), ('C', '3.5'), ('D', '5.5'), ('E', '3')]], subject('F', [''])))
    eq(t.locator('.ov-diff').all_text_contents(), ['+0.50', '+1.00', '−0.50', '+1.50', '−1.00', '–'], 'Distance to 4.0')
    eq((t.text('#overviewAverage'), t.text('#overviewBalance')), ('4.30', 'Über 4.0: +3.00 · Unter 4.0: −1.50 · 2 Fächer unter 4'), 'Totals')
    assert 'Ob und wie Minuspunkte doppelt zählen, regelt deine Schule.' in t.text('#overviewPanel'), 'Neutral note'
    assert t.locator('.ov-bar').first.bounding_box()['width'] >= 150, 'Wide screens give the bar room'
    t = open_tool(model(subject('Mit Note', ['4.5']), subject('Ohne Note', ['']), subject('Fehler', ['9'])))
    for width in (1280, 768, 600):
        t.set_viewport_size({'width': width, 'height': 800})
        places = t.locator('.ov-bar').evaluate_all('bars => bars.map(bar => Math.round(bar.getBoundingClientRect().x))')
        assert len(places) == 3 and max(places) - min(places) <= 1, f'All bars start at one line at {width}px: {places}'


@case('A press that takes the focus from a field is never lost')
def first_press(open_tool):
    t = open_tool(model(subject('Allgemein', ['5']), subject('Mathematik', ['4'])))
    t.grade(1).fill('4,5'); t.locator('#overviewRows button').nth(1).click()
    eq((t.subject(), t.average()), ('Mathematik', '4.00'), 'The first click on another subject opens it')
    eq([row.get_attribute('aria-current') for row in t.locator('#overviewRows tr').all()], [None, 'true'], 'The mark moves with it')
    t.set_viewport_size({'width': 393, 'height': 660}); t.grade(1).fill('5')
    t.evaluate("document.querySelector('.settings-panel').scrollIntoView({behavior: 'instant'})"); t.locator('#compactResult').click(); t.wait_for_timeout(100)
    assert 61 <= t.locator('.result-panel').bounding_box()['y'] <= 90, 'The first tap on the result in the header leads there'


@case('The converted grade goes into the open subject', viewport={'width': 393, 'height': 852})
def points(open_tool):
    t = open_tool(model(subject('Mathematik', ['5', '', '4'])))
    t.locator('#pointsEarned').fill('34.5'); t.locator('#pointsMax').fill('57')
    button = t.locator('#pointsToGrade'); eq(button.text_content().strip(), 'Als Note in «Mathematik» übernehmen', 'Button')
    button.scroll_into_view_if_needed(); before = t.evaluate('scrollY'); button.click()
    eq((t.grades(), t.text('#toastMessage')), (['5', '4.03', '4'], '4.03 übernommen.'), 'First row without a grade')
    box = t.locator('#gradeToast').bounding_box()
    assert abs(t.evaluate('scrollY') - before) < 2 and box['y'] >= 0 and box['y'] + box['height'] <= 852, 'The page stays, the notice is in view'
    button.click(); eq(t.grades(), ['5', '4.03', '4', '4.03'], 'A new row when none is free')
    t.locator('#undoAction').click(); t.locator('#undoAction').click(); eq(t.grades(), ['5', '', '4'], 'Undo')
    t.locator('#pointsEarned').fill('99'); assert button.is_disabled(), 'No invalid grade can be taken over'


# 7. Phones and failures ---------------------------------------------------------------------------

@case('Phones open with the entries while nothing is saved', viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True)
def entries_first(open_tool):
    top = lambda t, selector: t.locator(selector).first.evaluate('el => el.getBoundingClientRect().top')
    t = open_tool()
    assert top(t, '#addEntry') + 52 <= 660 and top(t, '.input-panel') < top(t, '.result-panel'), 'Both rows and the add button are on the first screen'
    before = top(t, '.grade-grade'); t.grade(1).fill('5')
    eq(top(t, '.grade-grade'), before, 'Nothing jumps while typing')
    t.wait_for_function("!document.querySelector('#compactResult').hidden")
    pill = t.locator('#compactResult'); box, nav = pill.bounding_box(), t.locator('.main-nav').bounding_box()
    eq((pill.evaluate('el => el.tagName'), t.locator('.bar-short').inner_text(), t.text('#compactArrow')), ('A', 'Ø 5.00', '↓'), 'The header carries the result while it is below')
    assert box['height'] >= 44 and box['y'] + box['height'] <= 61 and box['x'] + box['width'] <= nav['x'], f'The pill sits inside the free part of the header: {box}'
    t.locator('.settings-panel').evaluate("el => el.scrollIntoView({behavior: 'instant'})")
    t.wait_for_function("document.querySelector('#compactArrow').textContent === '↑'") # also after a jump right past the result
    t.reload(); t.evaluate("scrollTo({top: 0, behavior: 'instant'})")
    assert top(t, '.result-panel') < top(t, '.input-panel') and top(t, '.grade-grade') < 700, 'With saved grades the result comes first, compact enough to keep the first grade on the first screen'
    t.store(model(subject('Allgemein', ['5', '4.5']), subject('Mathematik', ['4']))); t.reload()
    for width in (320, 393, 680):
        t.set_viewport_size({'width': width, 'height': 660}); t.evaluate(SETTLED)
        total, line, title = t.locator('#subjectSummary').bounding_box(), *t.evaluate("""['.opening .eyebrow', '.opening h1'].map(selector => { const range = document.createRange(); range.selectNodeContents(document.querySelector(selector));
          const {right, y, height, bottom} = range.getBoundingClientRect(); return {right, middle: y + height / 2, bottom}; })""")
        assert total['height'] >= 44 and total['x'] >= line['right'] + 8 and abs(total['y'] + total['height'] / 2 - line['middle']) < 5, f'{width}px: the total of all subjects ends the line above the title: {total} {line}'
        assert t.locator('#subjectSelect').bounding_box()['y'] - title['bottom'] < 30, f'{width}px: and costs no height'
    t.set_viewport_size({'width': 393, 'height': 660}); t.evaluate(SETTLED); t.evaluate("scrollTo({top: 0, behavior: 'instant'})"); assert top(t, '.grade-grade') < 700, 'The first grade stays on the first screen'
    t.locator('.next-panel').evaluate("el => el.scrollIntoView({behavior: 'instant'})")
    t.wait_for_function("!document.querySelector('#compactResult').hidden && document.querySelector('#compactArrow').textContent === '↑'")
    pill.click(); t.wait_for_timeout(300); gap = top(t, '.result-panel') - 61
    assert 8 <= gap <= 24, f'The jump ends with the result right below the header: {gap}'


@case('The average stays in sight above the keyboard', viewport={'width': 393, 'height': 714}, has_touch=True, is_mobile=True)
def average_above_keyboard(open_tool):
    t = open_tool(model(subject('Allgemein', ['5', '4.5', '6', '3.5', '5', '4', '5.5'])))
    keys = lambda height: t.evaluate("height => { Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => height}); visualViewport.dispatchEvent(new Event('resize')); }", height)
    t.grade(6).focus(); keys(361)
    t.evaluate("scrollBy({top: document.activeElement.getBoundingClientRect().top - 240, behavior: 'instant'})")
    title = "() => { const el = document.querySelector('.input-panel .panel-heading'), at = box => Math.round(box.top); return [el.matches('.afloat:not(.adrift)'), at(el.getBoundingClientRect()) - Math.round(document.querySelector('.site-header').getBoundingClientRect().bottom), document.querySelector('.live-average').checkVisibility({opacityProperty: true})]; }"
    t.evaluate("visualViewport.dispatchEvent(new Event('scroll'))"); t.wait_for_function("document.querySelector('.panel-heading.afloat:not(.adrift)')"); t.wait_for_timeout(260)
    eq(t.evaluate(title), [True, 0, True], 'The title has come along to the edge of the header and says the average')
    t.keyboard.press('Backspace'); eq(t.text('#liveValue'), t.average(), 'and follows every key')
    keys(714); t.wait_for_function("!document.querySelector('.panel-heading.afloat')")
    eq(t.locator('.input-panel .panel-heading').evaluate("el => el.style.translate"), '', 'Without the keyboard it is back in its place')


@case('A new grade stands above the keyboard, and card and bars make room in motion', viewport={'width': 402, 'height': 714}, has_touch=True, is_mobile=True, reduced_motion='no-preference')
def new_row(open_tool):
    t = open_tool(model(subject('Allgemein', ['5', '4.5', '6', '3.5', '5'])))
    t.evaluate("scrollTo({top: document.querySelector('#addEntry').getBoundingClientRect().top + scrollY - 600, behavior: 'instant'})"); t.wait_for_timeout(200)
    t.evaluate("() => { document.addEventListener('focusin', () => setTimeout(() => { Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => 361}); visualViewport.dispatchEvent(new Event('resize')); }, 60)); }")
    t.locator('#addEntry').click()
    t.wait_for_function("() => { const b = document.activeElement.getBoundingClientRect(); return document.activeElement.matches('.grade-row:last-child .grade-grade') && b.bottom <= 361 && b.top > 60; }")
    t.wait_for_function("!document.querySelector('.input-panel').getAnimations({subtree: true}).some(run => run.playState === 'running')")
    # Taken away and brought back: nothing jumps, and at the end everything stands as before.
    spots = "() => [...document.querySelectorAll('.grade-row, #addEntry, .input-limits, .next-panel')].map(el => Math.round(el.getBoundingClientRect().top + scrollY))"
    before = t.evaluate(spots); t.locator('.grade-row .icon-button').nth(1).click()
    first = t.evaluate(spots); eq([first[0], abs(first[1] - before[2]) < 60], [before[0], True], 'The rows below start where they stood')
    eq(t.locator('.chart-bars .is-gone').count(), 1, 'The bar of the grade leaves')
    t.wait_for_function("!document.querySelector('.is-gone')"); eq(t.locator('.chart-bars i:not(.is-ghost)').count(), 4, 'Bars left')
    t.wait_for_timeout(200); t.locator('#undoAction').click(); t.wait_for_timeout(450)
    eq(t.evaluate(spots), before, 'Everything is back in its place'); eq(t.locator('.chart-bars i:not(.is-ghost)').count(), 5, 'Bars again')


@case('The undo notice stays readable on the narrowest phones', viewport={'width': 320, 'height': 640}, has_touch=True, is_mobile=True)
def narrow_toast(open_tool):
    t = open_tool(); t.locator('#loadExample').click()
    overlap = t.evaluate("""() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('#toastMessage')); const a = range.getBoundingClientRect(), b = document.querySelector('#undoAction .icon').getBoundingClientRect();
      return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); }""")
    eq(overlap, 0, 'Message and undo icon')
    tall = lambda selector: t.locator(selector).bounding_box()['height'] >= 44
    assert tall('#undoAction') and tall('#closeToast'), 'Both buttons are large enough for a finger'
    t.locator('#closeToast').click(); assert tall('#undoLast'), 'So is the one in the heading'


@case('A script that fails is announced instead of leaving a dead form')
def load_error(open_tool, context):
    for script in ('grades', 'tool-math', 'tool-storage'):
        page = context.new_page(); page.route(f'**/assets/{script}.js*', lambda route: route.abort()); page.goto(PAGE, wait_until='load')
        assert page.locator('#loadError').is_visible() and 'Bitte lade die Seite neu.' in page.locator('#loadError').inner_text(), f'{script}.js missing'
        eq(page.evaluate("[...document.querySelectorAll('.calculator-layout, .points-panel')].map(el => el.inert)"), [True, True], 'The dead form is out of reach')
        page.close()
    t = open_tool(); assert not t.visible('#loadError'), 'No message when everything works'


# 8. Print -------------------------------------------------------------------------------------------

def sheet(t):
    t.evaluate("dispatchEvent(new Event('beforeprint'))"); t.emulate_media(media='print')
    return lambda part: t.evaluate("part => [...document.querySelectorAll(`.report ${part}`)].map(el => el.textContent.trim().replace(/\\s+/g, ' '))", part)


@case('Print shows one sheet with the subject, all subjects and the date', color_scheme='dark')
def print_sheet(open_tool):
    t = open_tool(model(subject('Mathematik', [row('Algebra', '45', ''), row('', '5', '2'), ''], target='5.5'), subject('<b>Bio</b>', ['3.5']), subject('Sport', [''])))
    before = t.evaluate('JSON.stringify(localStorage)'); part = sheet(t)
    eq(t.evaluate("[...document.body.children].filter(el => el.checkVisibility()).map(el => el.className)"), ['report'], 'Nothing else is printed')
    eq((part('h1'), part('h2'), part('time')), (['Mein Zwischenstand'], ['Mathematik', 'Alle Fächer'], [t.evaluate("new Intl.DateTimeFormat('de-CH', {dateStyle: 'long'}).format(new Date())")]), 'Title, headings and date')
    eq((part('.r-average'), part('.r-count'), part('.report-grades tbody tr')), (['4.83'], ['2 Noten'], ['Algebra× 14.5', 'Prüfung 2× 25']), 'Average and grades, with 45 as 4.5 and the blank weight as 1')
    eq((part('.r-label'), part('.r-answer')), (['Zielschnitt 5.5Nächste Note mit Gewicht 1'], ['Selbst eine 6.00 reicht als nächste Note nicht.']), 'Target')
    eq((part('.r-rows p'), part('.r-total b')), (['Mathematik+0.834.83', '<b>Bio</b>−0.503.50', 'Sport––'], ['4.17']), 'All subjects, names as plain text')
    color = t.evaluate("[document.documentElement.dataset.theme, getComputedStyle(document.querySelector('.report')).color]")
    eq((color, t.evaluate('JSON.stringify(localStorage)')), (['light', 'rgb(0, 0, 0)'], before), 'Light palette, storage untouched')
    t.evaluate("dispatchEvent(new Event('afterprint'))"); t.emulate_media(media='screen')
    eq((t.evaluate('document.documentElement.dataset.theme'), t.visible('.report'), t.visible('.result-panel')), ('dark', False, True), 'The screen is back as it was')


@case('Long lists keep the sheet short')
def print_pages(open_tool):
    pages = {'one subject': ([['4', '5']], 1), 'a typical term': ([['4.5', '5', '3.75', '6', '5.25']] + [['4', '5']] * 8, 1), '100 grades, 30 subjects': ([['4.25'] * 100] + [['4']] * 29, 2)}
    for name, (subjects, limit) in pages.items():
        t = open_tool(model(*[subject(f'Fach {i}', grades) for i, grades in enumerate(subjects)]))
        part = sheet(t); eq(len(part('.report-grades tbody tr')), len(subjects[0]), f'{name}: every grade is listed')
        wide = t.evaluate("[...document.querySelectorAll('.report *')].filter(el => el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display === 'block').map(el => el.className)")
        eq(wide, [], f'{name}: nothing sticks out')
        if args.browser == 'chromium':
            count = len(re.findall(rb'/Type\s*/Page\b(?!s)', t.pdf(prefer_css_page_size=True))); assert count <= limit, f'{name}: {count} pages instead of {limit}'
        t.page.close()


@case('Other pages print complete and dark on white', color_scheme='dark', reduced_motion='no-preference')
def print_site(open_tool, context):
    for path in ('', 'wisperpfister/', 'spielchischte/', 'sleepcalculator/'):
        page = context.new_page(); page.goto(args.base_url.rstrip('/') + '/' + path)
        page.evaluate("dispatchEvent(new Event('beforeprint'))"); page.emulate_media(media='print')
        eq(page.evaluate("[...document.querySelectorAll('.skip-link, .find-trigger, .main-nav, .hero::before')].filter(el => el.checkVisibility()).length"), 0, f'/{path}: controls stay off the paper')
        eq(page.evaluate("[...document.querySelectorAll('.reveal')].filter(el => getComputedStyle(el).clipPath !== 'none').length"), 0, f'/{path}: no section is cut off')
        light = page.evaluate("[...document.querySelectorAll('h1, h2')].filter(el => el.checkVisibility() && Math.max(...getComputedStyle(el).color.match(/\\d+/g).slice(0, 3)) > 120).length")
        eq(light, 0, f'/{path}: pale headings'); page.close()


# 9. The way in: opening, tickets, search ------------------------------------------------------------

ROOT = args.base_url.rstrip('/') + '/'
TOOLS = ['sechserrechner/', 'sleepcalculator/']
PRIVACY = ['spielchischte/datenschutz/', 'en/spielchischte/privacy/', 'wisperpfister/datenschutz/', 'en/wisperpfister/privacy/']


@case('Calculators and privacy pages open on one line, and the instrument keeps its place')
def openings(open_tool, context):
    page = context.new_page(); page.set_default_timeout(4000 * PATIENCE)
    for width, height in [(320, 640), (393, 852), (768, 1024), (1024, 900), (1440, 900), (1920, 1080), (2560, 1440)]:
        page.set_viewport_size({'width': width, 'height': height}); lines, cards = set(), []
        for path in TOOLS + PRIVACY:
            page.goto(ROOT + path); page.evaluate(SETTLED)
            line, card, over = page.evaluate("""() => { const box = selector => document.querySelector(selector).getBoundingClientRect(), edge = box('main > .wrap').x, over = box('.opening .eyebrow'), title = box('.opening h1'), card = document.querySelector('.result-panel, .sleep-visual')?.getBoundingClientRect();
              return [[over.x - edge, over.y, title.x - edge, title.y, title.height].map(Math.round), card && [card.x, card.width, document.querySelector('.calculator-layout, .sleep-layout').getBoundingClientRect().y].map(Math.round), document.documentElement.scrollWidth - innerWidth]; }""")
            lines.add(tuple(line)); cards += [card] if card else []
            assert over <= 0, f'{width}px: /{path} is {over} px too wide'
        assert len(lines) == 1 and next(iter(lines))[::2][:2] == (0, 0), f'{width}px: kicker and title at different places or off the edge: {lines}'
        assert max(abs(a - b) for a, b in zip(*cards)) <= 1, f'{width}px: the instrument jumps from one calculator to the other: {cards}'
    page.close()


@case('Every ticket is printed matter of its own')
def tickets(open_tool, context):
    page = context.new_page(); page.set_default_timeout(4000 * PATIENCE)
    for path in ('', 'en/'):
        page.goto(ROOT + path)
        for width in (320, 393, 768, 1024, 1440):
            page.set_viewport_size({'width': width, 'height': 900}); page.evaluate(SETTLED)
            codes, buttons, averages, wide = page.evaluate("""() => { const all = selector => [...document.querySelectorAll('.tools-section ' + selector)];
              return [all('.ticket-stub').map(stub => getComputedStyle(stub, '::after').maskImage), all('.round-arrow').length, all('.card-grade *').filter(el => !el.childElementCount && el.textContent.trim() === '5.25').length,
                all('.ticket-stub').map(stub => stub.scrollWidth - stub.clientWidth)]; }""")
            assert len(set(codes)) == 2 and all('svg' in code for code in codes), f'/{path}: every ticket has its own barcode'
            eq((buttons, averages, max(wide)), (0, 1, 0), f'/{path} at {width}px: round buttons, times the average is printed, overflow of the stub')
    page.close()


def pull(page, dx, dy, steps=14):
    """Takes the first stub at its right third with the mouse and pulls it."""
    page.goto(ROOT); page.wait_for_load_state('load')
    page.evaluate("document.querySelector('.card-grade .ticket-stub').scrollIntoView({block: 'center', behavior: 'instant'})"); page.wait_for_timeout(200)
    box = page.locator('.card-grade .ticket-stub').bounding_box(); x, y = box['x'] + box['width'] * .8, box['y'] + box['height'] / 2
    page.mouse.move(x, y); page.mouse.down()
    for step in range(1, steps + 1): page.mouse.move(x + dx * step / steps, y + dy * step / steps); page.wait_for_timeout(16)
    page.wait_for_timeout(120)


@case('A ticket is torn off by hand: pulled far it opens, let go early it is whole again', reduced_motion='no-preference')
def tear(open_tool, context):
    page = context.new_page(); page.set_default_timeout(5000 * PATIENCE); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    turned = "() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.card-grade .ticket-stub')).transform); return Math.round(Math.atan2(m.b, m.a) * 1800 / Math.PI) / 10; }"
    pull(page, 30, 80); short = page.evaluate(turned)
    assert 1 < short < 5, f'Pulled a little, the stub hangs on its other end: {short} degrees'
    page.mouse.up(); page.wait_for_function("!document.querySelector('.pulled')")
    eq((page.url, page.locator('.torn').count()), (ROOT, 0), 'Let go early: still on the page, the ticket whole')
    pull(page, 60, 190); box = page.locator('.card-grade .ticket-stub').bounding_box(); far = page.evaluate("document.querySelector('.card-grade').getBoundingClientRect().bottom")
    assert box['y'] + box['height'] / 2 > far, 'Pulled far, the stub is in the hand, below the ticket'
    page.mouse.up(); page.wait_for_url(PAGE); assert not errors, errors
    page.go_back(); page.wait_for_function("!document.querySelector('.torn, .pulled')")
    page.close()


@case('A thumb is shown once that the ticket gives way', viewport={'width': 393, 'height': 760}, has_touch=True, is_mobile=True, reduced_motion='no-preference')
def hint(open_tool, context):
    page = context.new_page(); page.set_default_timeout(5000 * PATIENCE)
    page.add_init_script("window.turns = []; setInterval(() => { const card = document.querySelector('.tool-card.pulled'); if (card) turns.push([card.classList.contains('card-grade'), parseFloat(card.style.getPropertyValue('--turn'))]); }, 30)")
    def rest(at):
        page.evaluate("([name, block]) => document.querySelector(name + ' .ticket-stub').scrollIntoView({block, behavior: 'instant'})", at); page.wait_for_timeout(1200 * PATIENCE)
    page.goto(ROOT); page.wait_for_load_state('load')
    rest(('.card-grade', 'end')); assert not page.evaluate('turns.length'), 'At the edge of the window nothing happens yet'
    rest(('.card-grade', 'center')); page.wait_for_function("turns.length && !document.querySelector('.pulled')")
    turns = page.evaluate('turns'); assert all(first for first, _ in turns) and 1.5 < max(turn for _, turn in turns) < 6, f'The first ticket gives a little: {max(turn for _, turn in turns)} degrees'
    count = len(turns); rest(('.card-sleep', 'center')); rest(('.card-grade', 'center'))
    eq((page.evaluate('turns.length'), page.url), (count, ROOT), 'Once is enough, and the page stays')
    page.reload(); page.locator('.card-sleep .ticket-stub').dispatch_event('pointerdown'); rest(('.card-grade', 'center'))
    eq(page.evaluate('turns.length'), 0, 'Whoever has touched a stub needs no hint'); page.close()


@case('Both results of the converter stand on one line', viewport={'width': 1440, 'height': 900})
def converter_lines(open_tool):
    t = open_tool()
    for width in (1025, 1100, 1440, 1920, 2560):
        t.set_viewport_size({'width': width, 'height': 900}); t.wait_for_timeout(80)
        ends = t.evaluate("['#pointsResult', '#pointsNeeded'].map(id => document.querySelector(id).getBoundingClientRect().bottom)")
        assert abs(ends[0] - ends[1]) <= 1, f'{width}px: {ends}'


@case('The search leaves its button and returns to it', reduced_motion='no-preference')
def finder(open_tool, context):
    page = context.new_page(); page.set_default_timeout(4000 * PATIENCE)
    for width in (1440, 393):
        page.set_viewport_size({'width': width, 'height': 852}); page.goto(PAGE)
        page.wait_for_selector('.find-trigger')
        button, box, origin = page.evaluate("""async () => { const trigger = document.querySelector('.find-trigger'), at = trigger.getBoundingClientRect(); trigger.click();
          for (let dialog; !(dialog = document.querySelector('.finder[open]'));) await new Promise(requestAnimationFrame);
          const dialog = document.querySelector('.finder'); await Promise.all(dialog.getAnimations().map(motion => motion.finished.catch(() => 0)));
          const {x, y} = dialog.getBoundingClientRect(), [ox, oy] = getComputedStyle(dialog).transformOrigin.split(' ').map(parseFloat); return [[at.x + at.width / 2, at.y + at.height / 2], [x, y], [ox, oy]]; }""")
        assert all(abs(place + from_ - middle) < 2 for place, from_, middle in zip(box, origin, button)), f'{width}px: grows out of the button: {button} {box} {origin}'
        away = page.evaluate("""async () => { const dialog = document.querySelector('.finder'); dialog.close(); await new Promise(requestAnimationFrame); const motions = dialog.getAnimations(), longest = Math.max(0, ...motions.map(motion => motion.effect.getComputedTiming().endTime));
          await Promise.all(motions.map(motion => motion.finished.catch(() => 0))); return longest; }""")
        assert away < 400, f'{width}px: closed in one short movement: {away:.0f} ms'
    page.close()


failures, total = [], 0
with sync_playwright() as w:
    browser = getattr(w, args.browser).launch()
    for name, fn, options in CASES:
        if args.only and not re.search(args.only, name, re.I): continue
        context = browser.new_context(**{'viewport': {'width': 1440, 'height': 1000}, 'locale': 'de-CH', 'color_scheme': 'dark', 'reduced_motion': 'reduce', 'accept_downloads': True, **options})
        tools = []

        def open_tool(saved=None, same=None):
            tools.append(Tool(context, saved)); return tools[-1]
        try:
            total += 1
            fn(open_tool, context) if fn.__code__.co_argcount > 1 else fn(open_tool)
            problems = [e for t in tools for e in t.errors]
            assert not problems, f'Page errors: {problems}'
        except Exception as error:
            failures.append(name); print(f'FAIL {name}\n     {str(error).splitlines()[0][:400]}')
            for i, t in enumerate(tools):
                try: t.page.screenshot(path=str(args.output / f'failure-{len(failures)}-{i}.png'))
                except Exception: pass
        context.close()
    browser.close()
if failures:
    print(f'{len(failures)} of {total} grade cases failed ({args.browser})'); sys.exit(1)
print(f'PASS: {total} grade cases in {args.browser}: stored data, entry, undo, planning, instrument, overview, points, phones, failures, print, openings, tickets and search')
