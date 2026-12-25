/* Local-only grade workspace. User strings are inserted with textContent/value. */
(() => {
  'use strict';
  const q = selector => document.querySelector(selector);
  if (!q('[data-grade-app]')) return;
  const M = globalThis.WorkshopMath;
  const $ = id => document.getElementById(id);
  const root = document.documentElement, ASSETS = document.currentScript.src;
  const KEY = 'misterpfister-grades-v2', PREF = 'misterpfister-grades-saving';
  const MAX_SUBJECTS = 30, MAX_ROWS = 100, MAX_UNDO = 20, MAX_IMPORT = 2 * 1024 * 1024;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 901px)');
  const smooth = () => (reduced.matches ? 'auto' : 'smooth');
  const clone = object => JSON.parse(JSON.stringify(object));
  const inRange = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
  const num = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 2 }).format;
  const signed = value => (Math.abs(value) < .005 ? '0.00' : `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const make = (tag, className = '', content = null) => Object.assign(document.createElement(tag), className && { className }, content !== null && { textContent: content });
  const setVar = (el, name, value) => el.style.setProperty(name, Number(value).toFixed(4));
  const emptyRow = () => ({ name: '', grade: '', weight: '1' });
  const newSubject = (name = 'Allgemein') => ({ name, entries: [emptyRow(), emptyRow()], rounding: '0.01', gradeStep: '0.01', target: '4.00', nextWeight: '1', scenario: '5.00', basis: 'exact' });
  const RULES = { rounding: ['0.01', '0.1', '0.5', '1'], gradeStep: ['0.01', '0.1', '0.25', '0.5', '1'], basis: ['exact', 'display'] };
  const FIELDS = [['rounding', 'rounding'], ['gradeStep', 'gradeStep'], ['targetAverage', 'target'], ['nextWeight', 'nextWeight'], ['scenarioGrade', 'scenario'], ['targetBasis', 'basis']];
  const PLAN = ['nextWeight', 'scenarioGrade', 'targetAverage'];
  // Wherever entries are read, "45" counts as 4.5 and a blank weight as 1.
  const tidy = entries => entries.map(entry => ({ ...entry, grade: M.quickGrade(entry.grade), weight: entry.weight.trim() || '1' }));
  const scale = $('gradeScale'), chart = $('entryChart'), bars = chart.querySelector('.chart-bars'), pool = [];
  const layout = q('.calculator-layout');
  const resultPanel = q('.result-panel'), inputPanel = q('.input-panel'), header = q('.site-header');
  const metric = q('.grade-metric'), wrap = q('.gauge-wrap'), slider = $('scenarioSlider'), list = $('gradeEntries'), errorBox = $('gradeError');
  const chips = document.querySelectorAll('[data-next-weight]');
  const toastBox = $('gradeToast'), select = $('subjectSelect');
  const flag = (el, bad, message) => {
    el.setAttribute('aria-invalid', String(bad));
    if (bad && message) el.setAttribute('aria-describedby', message); else el.removeAttribute('aria-describedby');
  };
  const label = value => scale.setAttribute('aria-label', value);
  const twoFrames = fn => requestAnimationFrame(() => requestAnimationFrame(fn));
  const EMPTY_MODEL = { type: 'misterpfister-grades', version: 1 };
  let model = { ...EMPTY_MODEL, active: 0, subjects: [newSubject()] };
  const passed = { above: false, below: false, grades: false };
  let current = null, persistent = true, lastGrade = null, leaving = null, rendering = false, removal = null;
  // `drafts` is the own store: single values are repaired there, so no field can cost the other grades.
  function validateImport(data, drafts = false) {
    const fail = message => { throw new Error(message); };
    if (!data || data.type !== 'misterpfister-grades' || data.version !== 1 || !Array.isArray(data.subjects) || !data.subjects.length || data.subjects.length > MAX_SUBJECTS) fail('Keine gültige Noten-Sicherungsdatei.');
    const subjects = data.subjects.map(s => {
      const named = typeof s?.name === 'string' && s.name.trim() && s.name.length <= 60;
      if (!s || !(named || drafts) || !Array.isArray(s.entries) || !s.entries.length || s.entries.length > MAX_ROWS) fail('Ungültiges Fach oder zu viele Noten.');
      const result = newSubject(String(s.name ?? '').trim().slice(0, 60) || undefined);
      result.entries = s.entries.map(row => {
        const entry = emptyRow();
        for (const key in entry) {
          const max = key === 'name' ? 120 : 20, value = row?.[key];
          if (typeof value === 'string' && (drafts || value.length <= max)) entry[key] = value.slice(0, max); else if (!drafts) fail('Ungültige Notenzeile.');
        }
        if (drafts) return entry;
        if (!entry.grade.trim()) return { ...entry, weight: inRange(M.decimal(entry.weight), .01, 100) ? entry.weight : '1' };
        if (!inRange(M.decimal(entry.grade), 1, 6)) fail('Noten müssen zwischen 1 und 6 liegen.');
        if (!inRange(M.weightOf(entry.weight), .01, 100)) fail('Ungültiges Gewicht in der Sicherung.');
        return { ...entry, weight: entry.weight.trim() || '1' };
      });
      for (const [key, allowed] of Object.entries(RULES)) {
        if (allowed.includes(s[key])) result[key] = s[key]; else if (!drafts) fail('Ungültige Rundungsregel.');
      }
      // Older saves carry scenarioWeight; the simulation now uses the next grade's weight.
      for (const [key, max] of [['target', 6], ['nextWeight', 100], ['scenario', 6]]) {
        const input = s[key];
        if (typeof input === 'string' && input.length <= 20 && (drafts || inRange(M.decimal(input), key === 'nextWeight' ? .01 : 1, max))) result[key] = input;
        else if (!drafts) fail('Ungültige Planungseinstellung.');
      }
      return result;
    });
    return { ...EMPTY_MODEL, active: Number.isInteger(data.active) && data.active >= 0 && data.active < subjects.length ? data.active : 0, subjects };
  }
  const storage = globalThis.WorkshopStorage(KEY, PREF, data => validateImport(data, true));
  const restored = storage.load();
  persistent = restored.enabled;
  if (restored.data) model = restored.data;
  $('saveGrades').checked = persistent;
  let synced = ''; // what this tab last stored or took over; anything else is an edit nobody has saved
  const active = () => model.subjects[model.active];
  const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
  function status(value, error = false) { text('saveStatus', value); $('saveStatus').dataset.error = String(error); text('saveFault', error ? value : ''); }
  function persist() {
    const saved = storage.save(persistent, model);
    status(saved.text, saved.error);
    if (persistent && !saved.error) synced = JSON.stringify(model);
  }
  function result(id, value) {
    text(id, value ?? '–');
    $(id).dataset.state = value === null ? 'empty' : '';
  }
  function glint() {
    if (reduced.matches) return;
    metric.classList.remove('is-glint'); void metric.offsetWidth; metric.classList.add('is-glint');
  }
  metric.addEventListener('animationend', () => metric.classList.remove('is-glint'));
  // One calm sentence for screen readers instead of live regions that fire on every key.
  let said = null, sayTimer = 0;
  function announce(sentence) {
    clearTimeout(sayTimer);
    if (said !== null && sentence !== said) sayTimer = setTimeout(() => { said = sentence; text('gradeSummary', sentence); }, 500);
    said ??= sentence;
  }
  let toastTimer = 0;
  const toastFixed = () => getComputedStyle(toastBox).position === 'fixed';
  // A floating notice covers what lies below it, so it leaves after ten seconds, but not while a pointer or the keyboard is on it. "Rückgängig" goes on in the heading.
  function toastLater(delay = 10000) {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastBox.hidden || !toastFixed()) return;
      if (toastBox.matches(':hover, :has(:focus-visible)')) { toastLater(3000); return; }
      const inside = toastBox.contains(document.activeElement);
      toastBox.hidden = true; syncUndo();
      if (inside) ($('undoLast').hidden ? $('addEntry') : $('undoLast')).focus({ preventScroll: true });
    }, delay);
  }
  // Once the notice is closed, the way back waits in the heading of the entries.
  const syncUndo = () => { $('undoLast').hidden = !steps.length || !(toastBox.hidden || $('undoAction').hidden); };
  // `far`: the action sits away from the grade rows, so the notice floats on phones as well.
  function toast(message, canUndo = false, far = false) {
    text('toastMessage', message); toastBox.classList.toggle('is-far', far);
    $('undoAction').hidden = !canUndo; toastBox.hidden = false; syncUndo(); toastLater();
    // Phones: the notice sits in the panel flow, so bring it into view.
    const box = toastBox.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) toastBox.scrollIntoView({ block: 'nearest', behavior: smooth() });
  }
  // Undo steps { model, after, undone, row }: checkpoint() before a change, done() after it.
  const steps = [];
  const subjectsNow = () => JSON.stringify(model.subjects);
  function checkpoint(undone = 'Rückgängig gemacht.', row) {
    steps.push({ model: clone(model), undone, row });
    if (steps.length > MAX_UNDO) steps.shift();
  }
  function done(message, far = false) { steps.at(-1).after = subjectsNow(); toast(message, true, far); }
  function renderSubjects() {
    select.replaceChildren(...model.subjects.map((subject, index) => {
      const option = make('option', '', subject.name); option.value = String(index); return option;
    }));
    select.value = String(model.active);
    $('renameSubject').value = active().name;
    text('resultSubject', active().name);
    text('pointsToGrade', `Als Note in «${active().name}» übernehmen`);
  }
  const closeIcon = $('cancelSubject').querySelector('svg');
  function renderRows(focusIndex = null) {
    rendering = true; // Chromium fires focusout on a field that is removed while it has focus
    inputPanel.append(errorBox); list.replaceChildren();
    rendering = false;
    active().entries.forEach((entry, index) => {
      const row = make('div', 'grade-row');
      for (const [key, label, placeholder] of [['name', `Prüfung ${index + 1} (optional)`, 'Prüfung'], ['grade', `Note ${index + 1}`, 'Note'], ['weight', `Gewicht ${index + 1}`, '1']]) {
        const input = Object.assign(make('input', `grade-${key}`), { type: 'text', value: entry[key], placeholder, autocomplete: 'off', maxLength: key === 'name' ? 120 : 20, enterKeyHint: 'next' });
        input.setAttribute('aria-label', label);
        if (key !== 'name') input.inputMode = 'decimal';
        input.addEventListener('input', () => { entry[key] = input.value; compute(); persist(); });
        if (key === 'grade') input.addEventListener('paste', event => {
          const { rows, skipped, odd } = M.gradeList(event.clipboardData?.getData('text/plain'));
          if (rows.length < 2 && !rows[0]?.name) return; // a single value is pasted as usual
          event.preventDefault(); pasteRows(index, rows, skipped, odd);
        });
        if (key === 'weight') {
          const cell = make('span', 'weight-cell'), sign = make('span', '', '×');
          sign.setAttribute('aria-hidden', 'true'); cell.append(sign, input); row.append(cell);
        } else row.append(input);
      }
      const remove = Object.assign(make('button', 'icon-button'), { type: 'button' }); remove.setAttribute('aria-label', `Note ${index + 1} entfernen`);
      remove.append(closeIcon.cloneNode(true));
      remove.addEventListener('click', event => {
        removal = event;
        checkpoint('Note wiederhergestellt.', index); active().entries.splice(index, 1);
        if (!active().entries.length) active().entries.push(emptyRow());
        lastGrade = Math.min(index, active().entries.length - 1);
        glide(() => { renderRows(); compute(); persist(); done('Note entfernt.'); }, index);
        // Straight to "Rückgängig": the phone keyboard stays closed, and the notice stays while it has focus.
        $('undoAction').focus({ preventScroll: true });
      });
      row.append(remove); list.append(row);
    });
    if (focusIndex !== null) list.children[focusIndex]?.querySelector('.grade-grade').focus();
    $('addEntry').disabled = active().entries.length >= MAX_ROWS;
  }
  // Rows and notice move under the finger: the second half of a double tap does nothing, whatever it hits.
  inputPanel.addEventListener('click', event => {
    if (removal && event.detail > 0 && event.timeStamp - removal.timeStamp < 350 && Math.hypot(event.clientX - removal.clientX, event.clientY - removal.clientY) < 24) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  // A pasted list fills this row and the empty ones below it. Later grades move down, none is overwritten.
  function pasteRows(index, rows, skipped, odd) {
    checkpoint('Einfügen rückgängig gemacht.', index);
    const entries = active().entries;
    let free = 1;
    while (free < rows.length && entries[index + free] && !entries[index + free].grade.trim()) free++;
    const fits = rows.slice(0, MAX_ROWS - entries.length + free), extra = rows.length - fits.length;
    entries.splice(index, free, ...fits.map((row, i) => {
      const old = i < free ? entries[index + i] : emptyRow();
      return { name: (row.name || old.name).slice(0, 120), grade: row.grade, weight: row.weight || old.weight };
    }));
    renderRows(index + fits.length - 1); compute(); persist(); glint();
    done([`${plural(fits.length, 'Note', 'Noten')} eingefügt.`, extra && `${extra} weitere haben keinen Platz: höchstens ${MAX_ROWS} pro Fach.`,
      skipped && `${plural(skipped, 'Zeile', 'Zeilen')} ohne gültige Note ausgelassen.`, odd && `${plural(odd, 'Gewicht', 'Gewichte')} nicht erkannt.`].filter(Boolean).join(' '));
  }
  // A row or a notice that comes or goes makes its room in motion. Only margins move, so rows, button, the edge of the card and all below it keep one clock.
  let gliding = [];
  function glide(change, at = Infinity) {
    if (reduced.matches || !list.animate) { change(); return; }
    const button = $('addEntry'), limits = inputPanel.querySelector('.input-limits');
    const room = () => [list.offsetHeight, limits.offsetTop - button.offsetTop], [rows, below] = room();
    for (const run of gliding) run.cancel();
    gliding = [];
    change();
    const [rowsNow, belowNow] = room(), more = rowsNow - rows, row = list.children[Math.min(at, list.children.length - (more > 0 ? 1 : 0))];
    const run = (el, frames) => gliding.push(el.animate(frames, { duration: 320, easing: 'cubic-bezier(.22,.9,.26,1)' }));
    const make = (el, side, from) => { const rest = parseFloat(getComputedStyle(el)[side]); run(el, { [side]: [`${rest + from}px`, `${rest}px`] }); };
    if (more) make(more > 0 ? row : row ?? button, more > 0 ? 'marginBottom' : 'marginTop', -more);
    if (more > 0) run(row, { opacity: [0, .3, 1] });
    if (belowNow !== below) make(limits, 'marginTop', below - belowNow);
    if (belowNow > below) run(toastBox, { opacity: [0, .3, 1] });
  }
  const syncSlider = () => setVar(slider, '--p', (Number(slider.value) - 1) / 5);
  function populate() {
    renderSubjects(); renderRows();
    const s = active();
    for (const [id, key] of FIELDS) $(id).value = s[key];
    slider.step = s.gradeStep; slider.value = s.scenario; syncSlider();
    compute();
  }
  // "0" or "0." can still become 0.5: such a field stays neutral until it is left.
  const unfinished = el => el === document.activeElement && el !== leaving && /^0?[.,]?0?$/.test(el.value.trim());
  function problem(key, n, value) {
    const digits = /^\d*[.,]\d{3,}$/.test(value.trim()) && 'höchstens zwei Dezimalstellen.';
    return key === 'grade' ? `Note ${n}: ${digits || 'zwischen 1 und 6.'}` : `Gewicht ${n}: ${digits || '0.01 bis 100, ohne %.'}`;
  }
  /* The instrument. Numbers are set at once; only the picture travels: needle, simulation and target have one spring each,
     shared by the scale (0 = grade 1, 1 = grade 6) and the mountain. Nothing moves unseen, and no frame is spent at rest. */
  const needles = Object.fromEntries(['avg', 'sim', 'target', 'hoist'].map(name => [name, { at: 0, v: 0, to: 0, k: 1 }]));
  // The route climbs evenly: a grade is a height on the mountain.
  const route = $('route'), trail = Array.from({ length: 121 }, (_, i) => route.getPointAtLength(route.getTotalLength() * i / 120));
  function along(t) {
    const y = trail[0].y + (trail[120].y - trail[0].y) * t, i = Math.max(1, trail.findIndex(point => point.y <= y + 1e-6)), a = trail[i - 1], b = trail[i];
    return { x: a.x + (b.x - a.x) * (a.y - y) / (a.y - b.y), y };
  }
  const put = (id, { x, y }) => $(id).setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
  // The flag, measured in 32nds of its side. It waits furled at the foot of its pole; a full 6 hoists it once, and it waves until the wind has died.
  const CROSS = [[13, 6], [19, 6], [19, 13], [26, 13], [26, 19], [19, 19], [19, 26], [13, 26], [13, 19], [6, 19], [6, 13], [13, 13]];
  const HEM = [0, 4, 8, 12, 16, 20, 24, 28, 32], CLOTH = [...HEM.map(u => [u, 0]), ...[...HEM].reverse().map(u => [u, 32])];
  const [cloth, cross] = $('summitFlag').children;
  let wind = 0, full = false;
  function drawFlag(up) {
    const open = up ** 3, gust = wind * wind, wave = u => Math.sin(u / 5.5 + .6 - 18 * gust) * Math.sqrt(u / 32) * open * (.75 + 1.5 * gust);
    const sew = points => `M${points.map(([u, v]) => `${(.9 + u * .4 * (.22 + .78 * open)).toFixed(2)} ${(-62.6 - 12.4 * up + v * .4 * (.3 + .7 * open) + wave(u)).toFixed(2)}`).join('L')}Z`;
    cloth.setAttribute('d', sew(CLOTH)); cross.setAttribute('d', sew(CROSS));
  }
  function draw() {
    const { avg: { at: avg }, sim: { at: sim }, target: { at: target }, hoist } = needles, here = along(avg);
    setVar(scale, '--avg', avg); setVar(scale, '--sim', sim); setVar(scale, '--target', target);
    $('scaleFill').style.strokeDasharray = `${(avg * 75).toFixed(3)} 100`;
    $('scenarioArc').style.strokeDasharray = `0 ${(Math.min(avg, sim) * 75).toFixed(3)} ${(Math.abs(sim - avg) * 75).toFixed(3)} 100`;
    $('routeWalked').setAttribute('y', current || check ? here.y.toFixed(2) : 44);
    put('climber', here); put('simClimber', along(sim)); put('routeTarget', along(target));
    setVar(scale, '--near', $('scenarioPointer').hidden ? 0 : Math.max(0, 1 - Math.abs(sim - target) * 30));
    $('routeTarget').style.opacity = target > .97 ? 1 - hoist.at : ''; // the flag takes the place of the mark
    drawFlag(hoist.at);
  }
  let seen = !('IntersectionObserver' in window), frame = 0, last = 0;
  // Switched on, the instrument checks itself like a dashboard: once up to the 6 and back to where it belongs. The first input ends that.
  let check = 0;
  function checking(stage) { check = stage; wrap.classList.toggle('is-checking', seen && stage > 0); }
  function aim(needle, grade) {
    needle.to = (grade - 1) / 5;
    needle.k = 150 / (1 + 4 * Math.abs(needle.to - needle.at)); // a long way takes longer, as in any real movement
    wake();
  }
  function hoist(up) { Object.assign(needles.hoist, { to: up, k: up ? 15 : 90 }); wind = up; }
  function wake() {
    if (reduced.matches) {
      needles.hoist.to = Number(full); wind = 0;
      for (const needle of Object.values(needles)) { needle.at = needle.to; needle.v = 0; }
      draw();
    } else if (seen && !frame) { if (check) checking(check); last = performance.now(); frame = requestAnimationFrame(tick); }
  }
  function tick(now) {
    const time = Math.min(.05, Math.max(0, now - last) / 1000), STEP = .004;
    let moving = false;
    last = now;
    if (check === 2 && needles.avg.at > .97) { check = 1; needles.avg.k = 38; }
    if (check === 1 && Math.abs(needles.avg.at - needles.avg.to) < .004 && Math.abs(needles.avg.v) < .05) checking(0);
    for (const needle of Object.values(needles)) {
      const up = check === 2 && needle === needles.avg;
      for (let rest = time; rest > 0; rest -= STEP) {
        const dt = Math.min(rest, STEP);
        needle.v += (((up ? 1 : needle.to) - needle.at) * (up ? 26 : needle.k) - needle.v * 1.42 * Math.sqrt(up ? 26 : needle.k)) * dt;
        needle.at += needle.v * dt;
        if (needle.at < 0 || needle.at > 1) { needle.at = Math.round(needle.at); needle.v *= -.3; } // the stop pins at 1 and 6
      }
      if (!up && Math.abs(needle.to - needle.at) < 5e-4 && Math.abs(needle.v) < 5e-3) { needle.at = needle.to; needle.v = 0; } else moving = true;
    }
    if (full && !needles.hoist.to && needles.avg.at > .985) { hoist(1); moving = true; }
    if (wind) { wind = Math.max(0, wind - time / 3); moving = true; } // three seconds
    draw();
    frame = moving ? requestAnimationFrame(tick) : 0;
  }
  function compute() {
    const s = active(), entries = tidy(s.entries);
    let fault = '', waiting = false;
    [...list.children].forEach((row, index) => {
      const entry = entries[index], filled = entry.grade !== '', weight = row.querySelector('.grade-weight'), open = weight.value.trim() !== '' && unfinished(weight);
      const bad = { grade: filled && !inRange(M.decimal(entry.grade), 1, 6), weight: filled && !open && !inRange(M.decimal(entry.weight), .01, 100) };
      if (filled && open) waiting = true;
      for (const key of ['grade', 'weight']) {
        const first = bad[key] && !fault;
        flag(row.querySelector(`.grade-${key}`), bad[key], first && 'gradeError');
        // The reason stands right below the first faulty row.
        if (first) { fault = problem(key, index + 1, s.entries[index][key]); if (errorBox.parentElement !== row) row.append(errorBox); }
      }
    });
    if (!fault && errorBox.parentElement !== inputPanel) inputPanel.append(errorBox);
    text('gradeError', fault);
    if (waiting && !fault) return; // the last valid result stays until the weight is complete
    current = fault ? null : M.summary(entries);
    $('resultExample').hidden = Boolean(current || fault);
    $('scalePointer').hidden = !current;
    if (!current) {
      result('average', null); text('averageDetail', fault ? 'Bitte Eingaben prüfen.' : 'Trage deine erste Note ein.');
      text('averageRounding', ''); text('averageExact', ''); text('gradeCount', fault ? 'Eingabe prüfen' : 'Noch keine Noten');
      $('gradeCount').dataset.state = fault ? 'invalid' : 'empty';
      label('Notenskala von 1 bis 6. Noch kein gültiges Ergebnis.');
    } else {
      result('average', M.round(current.average, Number(s.rounding)).toFixed(2));
      text('averageDetail', `Gewicht ${num(current.weight)}`); text('averageRounding', ` · Rundung ${s.rounding}`);
      text('averageExact', `Rechenwert ≈ ${current.average.toFixed(4)}`);
      text('gradeCount', plural(current.count, 'Note', 'Noten'));
      $('gradeCount').dataset.state = '';
      label(`Notenskala 1 bis 6. Ungerundeter Schnitt ${current.average.toFixed(4)}.`);
    }
    $('climber').toggleAttribute('hidden', !current);
    wrap.classList.toggle('is-empty', !current);
    full = Boolean(current) && M.round(current.average, .01) === 6;
    if (!full && needles.hoist.to) hoist(0);
    if (current) aim(needles.avg, current.average); else wake();
    updatePlan();
    renderOverview();
  }
  // Reuse the simulation input so previews never create an exam.
  const comparison = $('gradeComparison');
  const options = [3, 4, 4.5, 5, 5.5, 6].map(grade => {
    const button = make('button');
    button.type = 'button';
    const value = make('strong');
    button.append(make('span', '', grade.toFixed(1)), value);
    button.addEventListener('click', () => {
      slider.value = String(grade);
      slider.dispatchEvent(new Event('input'));
    });
    comparison.querySelector('.compare-options').append(button);
    return { button, value, grade };
  });

  function updatePlan() {
    if (PLAN.some(id => unfinished($(id)))) return; // the last valid plan stays while a value is being typed
    const s = active(), next = M.weightOf(s.nextWeight), simulated = M.decimal(s.scenario), target = M.decimal(s.target), r = Number(s.rounding), step = Number(s.gradeStep), weight = s.nextWeight.trim() || '1';
    const validWeight = inRange(next, .01, 100), validTarget = inRange(target, 1, 6);
    const validSim = inRange(simulated, 1, 6) && Math.abs((simulated - 1) / step - Math.round((simulated - 1) / step)) < 1e-7;
    flag($('nextWeight'), !validWeight, 'targetResult targetDetail'); flag($('targetAverage'), !validTarget, 'targetResult targetDetail'); flag($('scenarioGrade'), !validSim, 'scenarioHint');
    text('scenarioWeightLabel', validWeight ? `mit Gewicht ${weight}` : 'Gewicht prüfen');
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(validWeight && Number(chip.dataset.nextWeight) === next)));
    comparison.hidden = !current || !validWeight;
    if (!comparison.hidden) {
      for (const { button, value, grade } of options) {
        button.hidden = step === 1 && !Number.isInteger(grade);
        const projected = (current.sum + grade * next) / (current.weight + next);
        value.textContent = M.round(projected, r).toFixed(2);
        button.setAttribute('aria-label', `Note ${grade} simulieren, neuer Schnitt ${value.textContent}`);
        button.setAttribute('aria-pressed', String(grade === simulated));
      }
    }
    let sim = null, need = null, delta = null;
    const simulates = Boolean(current && validWeight && validSim);
    $('scenarioPointer').hidden = $('readingSim').hidden = !simulates; $('simClimber').toggleAttribute('hidden', !simulates); $('scenarioArc').toggleAttribute('hidden', !simulates);
    if (simulates) {
      const projected = (current.sum + simulated * next) / (current.weight + next);
      result('scenarioResult', M.round(projected, r).toFixed(2));
      text('scenarioHint', `Rechenwert ≈ ${projected.toFixed(4)}. Simulation, keine gespeicherte Prüfung.`);
      label(`Skala 1 bis 6. Aktuell ${current.average.toFixed(4)}, simuliert ${projected.toFixed(4)}. 4 ist eine Orientierung, keine Bestehensgarantie.`);
      aim(needles.sim, projected);
      delta = M.round(projected, r) - M.round(current.average, r); sim = [simulated, next];
    } else {
      result('scenarioResult', null); text('scenarioHint', current ? `Nächste Note in ${s.gradeStep}er-Schritten und gültiges Gewicht eingeben.` : 'Mindestens eine gültige aktuelle Note eingeben.');
    }
    const dir = delta === null ? 'none' : Math.abs(delta) < .005 ? 'flat' : delta > 0 ? 'up' : 'down';
    $('scenarioDelta').dataset.dir = dir;
    text('scenarioDelta', dir === 'none' ? '' : `${{ up: '▲ +', down: '▼ −', flat: '= ' }[dir]}${Math.abs(delta).toFixed(2)} ggü. jetzt`);
    $('targetPointer').hidden = $('readingTarget').hidden = !validTarget; $('routeTarget').toggleAttribute('hidden', !validTarget);
    if (validTarget) aim(needles.target, target);
    text('keySim', simulates ? $('scenarioResult').textContent : ''); text('keyTarget', validTarget ? target.toFixed(2) : '');
    let say = ['Zuerst eine gültige aktuelle Note eingeben.', '', 'Der Planer berücksichtigt deine gewählten Notenschritte.'], series = null;
    if (current && !(validWeight && validTarget)) {
      say = [!validTarget && !validWeight ? 'Zielschnitt und Gewicht prüfen.' : !validTarget ? 'Zielschnitt prüfen.' : 'Gewicht der nächsten Note prüfen.', 'danger',
        [!validTarget && 'Zielschnitt: 1–6.', !validWeight && 'Gewicht: 0.01–100.'].filter(Boolean).join(' ') + ' Höchstens 2 Dezimalstellen.'];
    } else if (current) {
      const [plan, ...more] = M.neededSeries(current, target, next, step, r, s.basis);
      say = !plan.possible ? ['Selbst eine 6.00 reicht als nächste Note nicht.', 'danger'] : plan.secured ? ['Mit jeder nächsten Note ab 1.00 erreicht.', 'secured'] : [`Du brauchst mindestens eine ${plan.required.toFixed(2)}.`, ''];
      if (plan.possible && !plan.secured) need = plan.required;
      if (!plan.secured) series = more.filter(item => item.possible).slice(0, 3);
      const best = (current.sum + 6 * next) / (current.weight + next);
      const how = plan.secured ? 'Ziel auch mit der Mindestnote erreicht' : !plan.possible
        ? `Mit einer 6.00 höchstens ${s.basis === 'display' ? M.round(best, r).toFixed(2) : `≈ ${best.toFixed(4)}`}` : `Rechnerisch ${plan.raw.toFixed(3)}`;
      say[2] = `${how} · ${s.gradeStep}er-Schritte · Ziel für ${s.basis === 'display' ? 'die gerundete Anzeige' : 'den ungerundeten Schnitt'}.`;
    }
    text('targetResult', say[0]); text('targetDetail', say[2]);
    if (say[1]) $('targetResult').dataset.tone = say[1]; else $('targetResult').removeAttribute('data-tone');
    // Several exams share what a single one cannot carry.
    $('targetSeries').hidden = !series;
    text('seriesTitle', series?.length ? `Verteilt auf mehrere Noten mit Gewicht ${weight}` : 'Auch mit fünf Mal 6.00 nicht erreichbar.');
    $('seriesList').replaceChildren(...(series ?? []).map(({ count, required }) => {
      const item = make('li'); item.append(make('span', '', `${count} Noten`), ' ', make('b', '', `je ${required.toFixed(2)}`)); return item;
    }));
    renderChart(sim, need);
    $('noten').classList.toggle('has-average', Boolean(current));
    if (current) {
      const shown = $('average').textContent, count = plural(current.count, 'Note', 'Noten'), projected = sim && $('scenarioResult').textContent;
      text('liveValue', shown); $('liveAverage').style.setProperty('--p', Math.min(1, (parseFloat(shown) - 1) / 5)); // the title shows it while a keyboard covers the gauge
      text('compactAverage', `Schnitt ${shown} · ${count}${sim ? ` · Simulation ${projected}` : ''}`); text('compactShort', `Ø ${shown}`);
      announce([`Schnitt ${shown} aus ${count}.`, sim && `Mit einer ${s.scenario} neu ${projected}.`, say[0]].filter(Boolean).join(' '));
    } else announce(errorBox.textContent || 'Noch keine Noten.');
    syncCompact();
  }
  // The bar needs a valid average, and leaves once the points converter takes over.
  function syncCompact() {
    $('compactResult').hidden = !current || !(passed.above || passed.below) || passed.grades; text('compactArrow', passed.above ? '↑' : '↓');
  }
  // Bars: width = weight, height = grade. The dashed one is the next grade.
  const ghost = make('i', 'is-ghost'), tab = make('span', 'chart-tab');
  ghost.append(tab, make('span', 'chart-grab'));
  let drawn = [];
  const shape = (bar, grade, weight) => { setVar(bar, '--h', (grade - 1) / 5); bar.style.setProperty('--w', weight); };
  function renderChart(sim, need) {
    const data = tidy(active().entries).map(entry => [M.decimal(entry.grade), M.decimal(entry.weight)]).filter(([grade, weight]) => inRange(grade, 1, 6) && inRange(weight, .01, 100));
    const real = data.length, before = drawn.length;
    // One bar more or less comes or goes at its own place, and its neighbours make room or close up.
    if (Math.abs(real - before) === 1) {
      let at = 0;
      while (at < Math.min(real, before) && String(data[at]) === String(drawn[at])) at++;
      if (real > before) pool.splice(at, 0, make('i'));
      else { const [bar] = pool.splice(at, 1); bar.className = 'is-gone'; setTimeout(() => bar.remove(), reduced.matches ? 0 : 300); }
    }
    drawn = data;
    while (pool.length < real) pool.push(make('i'));
    pool.forEach((bar, index) => {
      if (index >= real) { bar.remove(); return; }
      shape(bar, ...data[index]);
      if (!bar.isConnected) bars.insertBefore(bar, pool.slice(index + 1).find(next => next.isConnected) ?? (ghost.isConnected ? ghost : null));
    });
    if (sim && real) {
      shape(ghost, ...sim); tab.textContent = sim[0].toFixed(2).replace(/0$/, '');
      if (!ghost.isConnected) bars.append(ghost);
    } else ghost.remove();
    chart.dataset.empty = String(!real);
    chart.dataset.invalid = String(!current && real > 0);
    chart.toggleAttribute('data-dense', real > 30);
    for (const [name, value, word] of [['is-avg', current && M.round(current.average, Number(active().rounding)), 'Ø'], ['is-need', need, 'nötig']]) {
      const line = chart.querySelector(`.${name}`);
      line.hidden = !value;
      if (value) { setVar(line, '--h', (value - 1) / 5); line.dataset.label = `${word} ${value.toFixed(2)}`; }
    }
    $('captionNext').hidden = !ghost.isConnected; $('captionNeed').hidden = !need;
  }
  function renderOverview() {
    const link = $('subjectSummary'), n = model.subjects.length, rounded = [];
    $('overviewPanel').hidden = link.hidden = n < 2;
    delete root.dataset.gradeMulti;
    if (n < 2) return;
    const table = $('overviewRows');
    while (table.rows.length > n) table.lastElementChild.remove();
    model.subjects.forEach((subject, index) => {
      let summary = null, invalid = false;
      try { summary = M.summary(tidy(subject.entries)); } catch { invalid = true; }
      const value = summary ? M.round(summary.average, Number(subject.rounding)) : null, count = summary ? summary.count : 0, here = index === model.active, old = table.rows[index];
      if (value !== null) rounded.push(value);
      // A row that says the same stays in place: pressing a name takes the focus from a field, which computes again before the click arrives.
      const facts = JSON.stringify([subject.name, value, count, invalid, here]);
      if (old?.facts === facts) return;
      const row = Object.assign(make('tr'), { facts }), name = make('th'), open = make('button', 'text-button', subject.name), bar = make('span', 'ov-bar'), average = make('td');
      const diff = make('td', 'ov-diff', value === null ? '–' : signed(value - 4));
      if (value !== null) diff.dataset.dir = Math.abs(value - 4) < .005 ? 'flat' : value > 4 ? 'up' : 'down';
      name.scope = 'row'; open.type = 'button'; bar.setAttribute('aria-hidden', 'true');
      open.addEventListener('click', event => {
        model.active = index; populate(); persist(); glint();
        layout.scrollIntoView({ block: 'start', behavior: smooth() });
        if (event.detail === 0) select.focus();
      });
      name.append(open);
      if (here) { row.setAttribute('aria-current', 'true'); name.append(make('small', 'tag', 'Aktiv')); }
      if (value !== null) setVar(bar, '--v', (value - 1) / 5);
      average.append(bar, make('span', 'ov-value', invalid ? 'prüfen' : value === null ? '–' : value.toFixed(2)));
      row.append(name, make('td', '', String(count)), diff, average);
      if (old) old.replaceWith(row); else table.append(row);
    });
    const mean = rounded.length ? M.round(rounded.reduce((sum, value) => sum + value, 0) / rounded.length, .01).toFixed(2) : null, balance = M.plusPoints(rounded);
    text('overviewAverage', mean ?? '–');
    text('overviewCount', `${rounded.length} von ${n} mit Noten`);
    // Narrow phones break the line between the three statements only.
    text('overviewBalance', [`Über 4.0: ${signed(balance.above)}`, `Unter 4.0: ${signed(balance.below)}`, `${balance.under ? plural(balance.under, 'Fach', 'Fächer') : 'kein Fach'} unter 4`].map(part => part.replaceAll(' ', '\u00a0')).join(' · '));
    text('summaryCount', mean ? `${n} Fächer · ` : ''); text('summaryTotal', mean ? `Gesamt ${mean} ↓` : `${n} Fächer ↓`);
  }
  $('addEntry').addEventListener('click', () => {
    if (active().entries.length >= MAX_ROWS) return;
    glide(() => { active().entries.push(emptyRow()); renderRows(active().entries.length - 1); compute(); persist(); });
  });
  // Leaving a field, or Enter in it, completes the value: 45 becomes 4.5, a blank weight 1, and "0" is judged.
  function settle(field) {
    const entry = active().entries[[...list.children].indexOf(field?.closest?.('.grade-row'))];
    const key = entry && ['grade', 'weight'].find(name => field.classList.contains(`grade-${name}`));
    if (!key && !PLAN.includes(field?.id)) return;
    const value = key === 'grade' ? M.quickGrade(field.value) : (key || field.id === 'nextWeight') && !field.value.trim() ? '1' : field.value;
    if (value !== field.value) { field.value = value; if (key) entry[key] = value; else active().nextWeight = value; persist(); }
    leaving = field; compute(); leaving = null;
  }
  // Enter: name → its grade; grade or weight → next row's grade.
  $('gradeForm').addEventListener('submit', event => {
    event.preventDefault();
    const input = document.activeElement, row = input?.closest?.('.grade-row');
    settle(input);
    if (!row) return;
    const rows = [...list.children], index = rows.indexOf(row);
    if (input.classList.contains('grade-name')) row.querySelector('.grade-grade').focus();
    else if (index < rows.length - 1) rows[index + 1].querySelector('.grade-grade').focus();
    else if (active().entries[index].grade.trim() && active().entries.length < MAX_ROWS) $('addEntry').click();
  });
  list.addEventListener('focusin', ({ target }) => { if (target.matches('.grade-grade')) lastGrade = [...list.children].indexOf(target.closest('.grade-row')); });
  select.addEventListener('change', () => { model.active = Number(select.value); populate(); persist(); glint(); });
  // A new subject follows the rounding rules already chosen.
  const siblingSubject = name => { const subject = newSubject(name); for (const key in RULES) subject[key] = active()[key]; return subject; };
  function subjectError(message) { text('subjectError', message); flag($('subjectName'), Boolean(message), 'subjectError'); }
  $('addSubject').addEventListener('click', () => {
    if (model.subjects.length >= MAX_SUBJECTS) { toast(`Höchstens ${MAX_SUBJECTS} Fächer möglich.`); return; }
    subjectError(''); $('subjectForm').hidden = false; $('subjectName').focus();
  });
  $('cancelSubject').addEventListener('click', () => { $('subjectForm').hidden = true; $('addSubject').focus(); });
  $('subjectName').addEventListener('input', () => subjectError(''));
  $('subjectForm').addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); $('cancelSubject').click(); } });
  $('subjectForm').addEventListener('submit', event => {
    event.preventDefault(); const name = $('subjectName').value.trim();
    if (!name || model.subjects.length >= MAX_SUBJECTS) { subjectError(name ? `Höchstens ${MAX_SUBJECTS} Fächer möglich.` : 'Bitte einen Namen eingeben.'); $('subjectName').focus(); return; }
    model.subjects.push(siblingSubject(name.slice(0, 60))); model.active = model.subjects.length - 1;
    $('subjectName').value = ''; $('subjectForm').hidden = true; populate(); persist(); list.querySelector('.grade-grade').focus();
  });
  // Opens "Fach & Datensicherung" instantly and focuses it.
  $('openSubjectSettings').addEventListener('click', () => {
    const details = $('subjectSettings');
    details.classList.add('is-instant'); details.open = true;
    details.scrollIntoView({ block: 'nearest', behavior: smooth() });
    details.querySelector('summary').focus({ preventScroll: true });
    twoFrames(() => details.classList.remove('is-instant'));
  });
  $('renameSubject').addEventListener('change', () => {
    const name = $('renameSubject').value.trim(); if (name) active().name = name.slice(0, 60); renderSubjects(); renderOverview(); persist();
  });
  $('deleteSubject').addEventListener('click', () => {
    const count = active().entries.filter(entry => entry.grade.trim()).length;
    if (!confirm(`Fach «${active().name}»${count ? ` mit ${plural(count, 'Note', 'Noten')}` : ''} löschen?`)) return;
    checkpoint('Fach wiederhergestellt.'); model.subjects.splice(model.active, 1);
    if (!model.subjects.length) model.subjects.push(newSubject());
    model.active = Math.min(model.active, model.subjects.length - 1); populate(); persist(); done('Fach gelöscht.');
  });
  const EXAMPLE = ['4.5', '5.5', '5', '6'].map((grade, i) => ({ name: `Prüfung ${i + 1}`, grade, weight: '1' }));
  $('loadExample').addEventListener('click', () => {
    const own = tidy(active().entries).some(entry => entry.grade || entry.name.trim() || entry.weight !== '1') && JSON.stringify(active().entries) !== JSON.stringify(EXAMPLE);
    if (own && model.subjects.length >= MAX_SUBJECTS) { toast(`Höchstens ${MAX_SUBJECTS} Fächer: für das Beispiel zuerst ein Fach löschen.`); return; }
    checkpoint('Beispiel entfernt.');
    // Own grades stay untouched: the example opens as its own subject.
    if (own) { model.subjects.push(siblingSubject('Beispiel')); model.active = model.subjects.length - 1; }
    active().entries = clone(EXAMPLE);
    glide(() => {
      if (own) populate(); else { renderRows(); compute(); }
      persist(); done(own ? 'Beispiel als neues Fach «Beispiel» geöffnet.' : 'Beispielnoten eingesetzt.'); glint();
    });
  });
  $('resultExample').addEventListener('click', () => {
    $('loadExample').click();
    // The entry action disappears after loading; focus moves to a visible result.
    $('result-title').setAttribute('tabindex', '-1'); $('result-title').focus({preventScroll: true});
  });
  // Focus never falls back to <body>: keyboard → a grade, pointer → "Note hinzufügen", far away → back to the action.
  function closeToast(keyboard, index = lastGrade) {
    const grade = keyboard && index !== null && list.children[index]?.querySelector('.grade-grade');
    toastBox.hidden = true; syncUndo();
    if (toastBox.classList.contains('is-far')) $('pointsToGrade').focus({ preventScroll: true });
    else if (grade) grade.focus(); else $('addEntry').focus({ preventScroll: true });
  }
  function undo(event) {
    const step = steps.at(-1);
    if (!step) return;
    if (step.after !== subjectsNow() && !confirm('Inzwischen hast du weitere Eingaben geändert. Rückgängig setzt auch diese auf den vorherigen Stand zurück. Trotzdem rückgängig machen?')) return;
    glide(() => {
      steps.pop(); model = step.model; removal = null; populate(); persist(); glint();
      if (steps.length) toast(`${step.undone} Noch ${plural(steps.length, 'Schritt', 'Schritte')}.`, true, toastBox.classList.contains('is-far'));
      else closeToast(event.detail === 0, step.row ?? 0);
    }, step.row);
  }
  $('undoAction').addEventListener('click', undo);
  $('undoLast').addEventListener('click', undo);
  // Cmd/Ctrl+Z, unless a text field has its own.
  document.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z' || !steps.length) return;
    if (event.target.closest?.('input:not([type=range], [type=checkbox], [type=radio]), dialog')) return;
    event.preventDefault(); undo(event);
  });
  $('closeToast').addEventListener('click', event => glide(() => closeToast(event.detail === 0)));
  toastBox.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); closeToast(true); } });
  $('saveGrades').addEventListener('change', () => {
    persistent = $('saveGrades').checked;
    const stored = persistent && storage.load().data;
    // Another tab may have saved something else meanwhile: never replace it unasked.
    if (stored && JSON.stringify(stored.subjects) !== subjectsNow()
      && !confirm('Auf diesem Gerät sind inzwischen andere Noten gespeichert. Durch die Noten in diesem Fenster ersetzen?')) persistent = $('saveGrades').checked = false;
    else persist();
  });
  // Another tab saved, or this page returns from the back/forward cache: take over what is stored now, write nothing.
  storage.watch(({ enabled, data, error }) => {
    if (error) { status(error, true); return; }
    // Edits that were never stored (saving off, or a full disk) stay here, from now on for this session only.
    if (!enabled || (data && JSON.stringify(model) !== synced)) { persistent = $('saveGrades').checked = false; status('Nur für diese Sitzung'); return; }
    if (!data) { if (persistent) status('Noch nicht gespeichert'); return; }
    persistent = $('saveGrades').checked = true; status('Lokal gespeichert');
    // The subject open in this tab stays open.
    const own = active().name, at = data.subjects[model.active]?.name === own ? model.active : data.subjects.findIndex(subject => subject.name === own);
    if (at >= 0) data.active = at;
    if (JSON.stringify(data) === JSON.stringify(model)) return;
    const field = document.activeElement, row = [...list.children].indexOf(field.closest('.grade-row')), typed = field.value, caret = row >= 0 && field.matches('input') && [field.selectionStart, field.selectionEnd];
    steps.length = 0; toastBox.hidden = true; syncUndo(); // these steps would bring back the older data
    model = data; populate(); synced = JSON.stringify(model);
    if (field.id === 'renameSubject') field.value = typed;
    const again = row >= 0 && list.children[row]?.querySelector(`.${field.classList[0]}`);
    if (again) { again.focus({ preventScroll: true }); if (caret) again.setSelectionRange(...caret); }
  });
  for (const [id, key] of FIELDS) {
    $(id).addEventListener('input', () => {
      const s = active();
      s[key] = $(id).value;
      // The simulated grade moves to the nearest one the new steps allow.
      if (key === 'gradeStep' && Number.isFinite(M.decimal(s.scenario))) $('scenarioGrade').value = s.scenario = Math.max(1, Math.min(6, M.round(M.decimal(s.scenario), Number(s.gradeStep)))).toFixed(2);
      slider.step = s.gradeStep;
      if (Number.isFinite(M.decimal(s.scenario))) slider.value = s.scenario;
      syncSlider(); compute(); persist();
    });
  }
  chips.forEach(chip => chip.addEventListener('click', () => {
    $('nextWeight').value = chip.dataset.nextWeight; $('nextWeight').dispatchEvent(new Event('input'));
  }));
  function simulate(grade) {
    active().scenario = grade.toFixed(2); $('scenarioGrade').value = active().scenario; slider.value = active().scenario;
    syncSlider(); updatePlan();
  }
  slider.addEventListener('input', () => { simulate(Number(slider.value)); persist(); });
  // The dashed bar follows the finger in tenths, or in the chosen grade steps if they are wider. Stored once, on release.
  let held = null;
  function pull({ clientY }) {
    const box = bars.getBoundingClientRect(), step = Math.max(.1, Number(active().gradeStep));
    const grade = Math.max(1, Math.min(6, M.round(6 - 5 * (clientY - held - box.top) / box.height, step)));
    if (grade !== M.decimal(active().scenario)) simulate(grade);
  }
  ghost.addEventListener('pointerdown', event => {
    // A finger takes the handle, so the rest of the column still scrolls the page; a mouse takes the whole bar.
    if (event.button || held !== null || (event.pointerType !== 'mouse' && !event.target.matches('.chart-grab'))) return;
    event.preventDefault();
    // Taken at its edge the bar stays under the finger; anywhere else in the column the edge comes to the finger.
    const box = bars.getBoundingClientRect(), offset = event.clientY - box.top - box.height * (6 - M.decimal(active().scenario)) / 5;
    held = Math.abs(offset) < 24 ? offset : 0;
    ghost.setPointerCapture(event.pointerId); ghost.classList.add('is-held');
    if (!held) pull(event);
  });
  ghost.addEventListener('pointermove', event => { if (held !== null) pull(event); });
  ghost.addEventListener('lostpointercapture', () => { held = null; ghost.classList.remove('is-held'); persist(); });
  $('exportGrades').addEventListener('click', () => {
    const subjects = model.subjects.map(subject => ({ ...subject, entries: tidy(subject.entries), nextWeight: subject.nextWeight.trim() || '1' }));
    const faulty = subjects.findIndex(subject => { try { validateImport({ ...model, subjects: [subject] }); return false; } catch { return true; } });
    if (faulty >= 0) {
      if (faulty !== model.active) { model.active = faulty; populate(); persist(); }
      layout.querySelector('[aria-invalid=true]')?.focus();
      toast(`Export nicht möglich: ungültige Eingabe in «${active().name}».`);
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(validateImport({ ...model, subjects }), null, 2)], { type: 'application/json' }));
    const a = make('a'); a.href = url; a.download = 'misterpfister-noten.json'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('importGrades').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async () => {
    const file = $('importFile').files[0]; $('importFile').value = ''; if (!file) return;
    if (file.size > MAX_IMPORT) { toast('Die Sicherung darf höchstens 2 MB gross sein.'); return; }
    try {
      const imported = validateImport(JSON.parse(await file.text()));
      if (!confirm(`${plural(imported.subjects.length, 'Fach', 'Fächer')} importieren und die aktuellen Fächer ersetzen?`)) return;
      checkpoint('Import rückgängig gemacht.'); model = imported; populate(); persist(); done('Sicherung importiert.'); glint();
    } catch (error) { toast(error instanceof SyntaxError ? 'Die Datei enthält kein gültiges JSON.' : error.message); }
  });
  $('printGrades').addEventListener('click', () => print());
  // Paper gets a sheet of its own (#reportTemplate), filled with what the page shows at that moment.
  addEventListener('beforeprint', () => {
    q('.report')?.remove();
    const sheet = $('reportTemplate').content.cloneNode(true).firstElementChild, part = name => sheet.querySelector(`[data-r=${name}]`);
    const put = (name, value) => { part(name).textContent = value; };
    const s = active(), target = M.decimal(s.target), entries = current ? tidy(s.entries).filter(entry => entry.grade) : [];
    const turn = grade => `rotate(${(grade - 1) * 54 - 135})`;
    put('date', new Intl.DateTimeFormat('de-CH', { dateStyle: 'long' }).format(new Date()));
    put('name', s.name); put('average', $('average').textContent); put('count', $('gradeCount').textContent);
    put('exact', ['averageDetail', 'averageRounding'].map(id => $(id).textContent).join('') + (current ? ` · ${$('averageExact').textContent}` : ''));
    part('arc').setAttribute('stroke-dasharray', `${current ? (current.average - 1) * 30 : 0} 300`);
    if (current) part('needle').setAttribute('transform', turn(current.average)); else part('needle').remove();
    if (inRange(target, 1, 6)) part('target').setAttribute('transform', turn(target)); else part('target').remove();
    // Up to twelve grades stand beside the gauge, longer lists run below it in columns.
    const columns = [0, 12, 30, 60].filter(limit => entries.length > limit).length, size = Math.ceil(entries.length / columns), table = part('grades').firstElementChild;
    part('grades').replaceChildren(...Array.from({ length: columns }, (_, column) => {
      const copy = table.cloneNode(true);
      copy.tBodies[0].append(...entries.slice(column * size, (column + 1) * size).map((entry, index) => {
        const row = make('tr'); row.append(make('td', '', entry.name.trim() || `Prüfung ${column * size + index + 1}`), make('td', '', `× ${entry.weight}`), make('td', '', entry.grade)); return row;
      }));
      return copy;
    }));
    sheet.dataset.columns = columns;
    put('goal', `Zielschnitt ${s.target}`); put('weight', `Nächste Note mit Gewicht ${s.nextWeight.trim() || 1}`); put('answer', $('targetResult').textContent);
    const series = [...$('seriesList').children].map(item => item.textContent.replaceAll(' ', '\u00a0'));
    put('detail', $('targetSeries').hidden ? $('targetDetail').textContent : series.length ? `Verteilt: ${new Intl.ListFormat('de-CH', { type: 'disjunction' }).format(series)}.` : $('seriesTitle').textContent);
    if (model.subjects.length < 2) { part('all').remove(); sheet.classList.add('is-single'); } else {
      sheet.classList.toggle('is-dense', model.subjects.length > 18);
      part('subjects').append(...[...$('overviewRows').rows].map(({ cells: [name, , diff, average] }) => {
        const row = make('p'), axis = make('i'), value = Number(average.textContent), known = Number.isFinite(value);
        if (known) { axis.append(make('b'), make('u', value < 4 ? 'is-under' : '')); setVar(axis, '--from', (Math.min(value, 4) - 1) / 5); setVar(axis, '--to', (Math.max(value, 4) - 1) / 5); setVar(axis, '--v', (value - 1) / 5); }
        row.append(make('span', '', name.querySelector('button').textContent), axis, make('small', '', diff.textContent), make('strong', '', average.textContent));
        return row;
      }));
      put('balance', $('overviewBalance').textContent); put('total', $('overviewAverage').textContent);
    }
    document.body.append(sheet);
  });
  const POINTS = ['pointsEarned', 'pointsMax', 'pointsMinGrade', 'pointsMaxGrade'];
  const [meterA, meterB] = document.querySelectorAll('.points-meter');
  function computePoints() {
    const [earned, max, low, high] = POINTS.map(id => M.decimal($(id).value));
    const grade = M.points(earned, max, low, high), valid = Number.isFinite(grade), span = num(M.round(high - low, .01));
    // Each field is judged on its own; the message names what is wrong.
    const badMax = !inRange(max, 1e-9, 1e6), badLow = !inRange(low, 1, 6), badHigh = !inRange(high, 1, 6), badOrder = !badLow && !badHigh && low >= high;
    const bad = valid ? [] : [!inRange(earned, 0, badMax ? Infinity : max), badMax, badLow || badOrder, badHigh || badOrder];
    if (!valid && !bad.includes(true)) bad.fill(true);
    const precise = POINTS.some((id, i) => bad[i] && /[.,]\d{3,}/.test($(id).value));
    result('pointsResult', valid ? M.round(grade).toFixed(2) : null);
    $('pointsToGrade').disabled = !valid;
    $('pointsResult').previousElementSibling.textContent = valid ? 'Rechnerische Note' : 'Punkte und Notengrenzen prüfen';
    text('pointsError', valid ? '' : [bad[0] && `Erreichte Punkte: 0 bis ${badMax ? 'Maximum' : num(max)}.`, bad[1] && `Maximale Punkte: mehr als 0, höchstens ${num(1e6)}.`,
      (bad[2] || bad[3]) && 'Notenskala: 1–6, Mindestnote kleiner als Höchstnote.', precise && 'Höchstens 2 Dezimalstellen.'].filter(Boolean).join(' '));
    POINTS.forEach((id, i) => flag($(id), !!bad[i], 'pointsError'));
    text('pointsFormula', valid ? `${num(low)} + (${num(earned)} ÷ ${num(max)}) × ${span} = ${M.round(grade).toFixed(2)}` : '–');
    // Inverse: minimum points for a wished grade, independent of the points earned.
    const target = M.decimal($('pointsTarget').value), needed = M.pointsFor(target, max, low, high), found = Number.isFinite(needed), scaled = Number.isFinite(M.points(0, max, low, high));
    flag($('pointsTarget'), scaled && !found, 'pointsNeededLabel');
    text('pointsNeededLabel', found ? `Nötig für eine ${target.toFixed(2)}` : scaled ? 'Wunschnote prüfen' : 'Maximum und Notenskala prüfen');
    result('pointsNeeded', found ? `${num(M.round(needed, .01))} von ${num(max)}` : null);
    text('pointsNeededFormula', found ? `(${num(target)} − ${num(low)}) ÷ ${span} × ${num(max)} = ${num(M.round(needed, .01))}` : '–');
    setVar(meterA, '--p', valid ? earned / max : 0);
    setVar(meterB, '--p', found ? needed / max : 0);
  }
  [...POINTS, 'pointsTarget'].forEach(id => $(id).addEventListener('input', computePoints));
  // The converted grade goes into the first row without one.
  $('pointsToGrade').addEventListener('click', () => {
    const { entries } = active(), grade = $('pointsResult').textContent;
    let index = entries.findIndex(entry => !entry.grade.trim());
    if (index < 0 && entries.length >= MAX_ROWS) { toast(`Höchstens ${MAX_ROWS} Noten pro Fach.`, false, true); return; }
    checkpoint(`${grade} wieder entfernt.`);
    if (index < 0) index = entries.push(emptyRow()) - 1;
    entries[index].grade = grade;
    renderRows(); compute(); persist(); done(`${grade} übernommen.`, true); glint();
  });
  // Invalid fields shake once on leave, never while typing.
  const SHAKE = '.grade-grade, .grade-weight, #targetAverage, #scenarioGrade, #nextWeight, .points-panel input';
  document.addEventListener('focusout', ({ target: field }) => {
    if (rendering || !field.matches?.(SHAKE)) return;
    settle(field);
    if (reduced.matches || field.getAttribute('aria-invalid') !== 'true') return;
    field.classList.remove('is-shake'); void field.offsetWidth; field.classList.add('is-shake');
  });
  document.addEventListener('animationend', event => event.target.classList?.remove('is-shake'));
  // Phones start with the entries while no grade is saved. Decided once, so nothing jumps while typing.
  if ('gradeFilled' in root.dataset) layout.classList.remove('starts-empty');
  populate(); computePoints();
  persist();
  if (!reduced.matches && !root.matches('.vt-arrival, .vt-arrived')) {
    checking(2);
    for (const type of ['input', 'click']) document.addEventListener(type, () => checking(0), { capture: true, once: true });
  }
  // The head script's layout reservation has done its job; the live DOM decides from here.
  delete root.dataset.gradeFilled; root.style.removeProperty('--grade-rows');
  if (!seen) setTimeout(() => new IntersectionObserver((entries) => {
    seen = entries.at(-1).isIntersecting;
    if (seen) wake(); else { cancelAnimationFrame(frame); frame = 0; }
  }, { rootMargin: '-10% 0px' }).observe(scale), reduced.matches ? 0 : 320);
  // The other print is decoded before the page turns, so the circle never opens on an empty sky.
  document.addEventListener('themeprepare', ({ detail }) => {
    const plate = new Image();
    plate.src = new URL(`summit-${detail.theme === 'light' ? 'day' : 'night'}.avif`, ASSETS);
    detail.wait(plate.decode().catch(() => {}));
  });
  // Compact bar while the number is off screen: behind the header, or still below the entries on phones.
  if ('IntersectionObserver' in window) {
    // One observer per direction, endless in the other, so a jump right past the number is noticed as well.
    for (const [side, rootMargin] of [['above', '-76px 0px 99999px'], ['below', '99999px 0px 0px']]) new IntersectionObserver((entries) => {
      passed[side] = !entries.at(-1).isIntersecting; syncCompact();
    }, { rootMargin }).observe($('average'));
    // Everything above the top fifth of the screen counts, so a jump to the footer is seen as well.
    new IntersectionObserver((entries) => {
      passed.grades = entries.at(-1).isIntersecting; syncCompact();
    }, { rootMargin: '99999px 0px -80%' }).observe(q('.points-panel'));
  }
  // With many grades the title of the card, which says the average, leaves above the open keyboard. It comes along to the upper edge of what
  // can be seen, but only once the scrolling rests: what a script moves lags behind a finger.
  const title = $('entries-title').parentElement, view = window.visualViewport;
  let pan = 0, rest;
  const follow = () => {
    const field = document.activeElement, seenAt = (edge) => edge + scrollY - view.pageTop;
    const top = seenAt(title.getBoundingClientRect().top) - pan, lid = Math.max(0, seenAt(header.getBoundingClientRect().bottom));
    const typing = view.height < innerHeight - 150 && view.scale === 1 && field.matches('.input-panel.has-average .grade-entries input');
    pan = typing && top < lid && seenAt(field.getBoundingClientRect().top) > lid + title.offsetHeight ? lid - top : 0;
    title.style.translate = pan ? `0 ${pan}px` : ''; title.classList.toggle('afloat', pan > 0); title.classList.remove('adrift');
  };
  const drift = () => { if (pan) title.classList.add('adrift'); clearTimeout(rest); rest = setTimeout(follow, 140); };
  if (view) { for (const type of ['scroll', 'resize']) view.addEventListener(type, drift); for (const type of ['focusin', 'focusout']) list.addEventListener(type, drift); }
  // Sticky result while it fits; the input-panel class is a legacy hook.
  const fitPanel = () => {
    inputPanel.classList.toggle('fits-viewport', inputPanel.offsetHeight + 32 <= innerHeight);
    resultPanel.classList.toggle('fits-viewport', wide.matches && resultPanel.offsetHeight + header.offsetHeight + 32 <= innerHeight);
  };
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(fitPanel); ro.observe(inputPanel); ro.observe(resultPanel); }
  addEventListener('resize', fitPanel); fitPanel();
  root.dataset.ready = '1'; // see #loadError
})();
