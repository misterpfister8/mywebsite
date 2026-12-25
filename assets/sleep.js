/* Clock-only sleep planner (no alarm, network or sleep stages). The inputs stay the source of truth; the dial writes them. */
(() => {
'use strict';
const doc = document;
if (!doc.querySelector('[data-sleep-app]')) return;
const M = globalThis.WorkshopMath, $ = id => doc.getElementById(id);
const MIN = 10, MAX = 960; // sleep in minutes: from a nap to 16 h
const defaults = () => ({ mode: 'wake', time: '07:00', hours: 8, minutes: 0, latency: 10 });
const mod = m => ((m % 1440) + 1440) % 1440;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
// The text node stays: Safari drops a click whose text is replaced between press and release, and leaving a field recalculates just then.
const write = (el, value) => { if (el.textContent !== value) { if (el.firstChild) el.firstChild.data = value; else el.textContent = value; } };
const text = (id, value) => write($(id), value);
const attr = (el, values) => { for (const k in values) el.setAttribute(k, values[k]); };
const make = (tag, className, content = '') => Object.assign(doc.createElement(tag), { className, textContent: content });
const on = (el, type, fn) => el.addEventListener(type, fn);
const frame = fn => requestAnimationFrame(fn);
const update = () => { render(); persist(); };
// "8 h", "7 h 30", "20 min": the compact form for figures; sentences use M.duration.
const short = minutes => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ' ' + String(minutes % 60).padStart(2, '0') : ''}`;
const asleep = minutes => minutes ? `${short(minutes)} Einschlafen` : 'Sofort eingeschlafen';
const wide = matchMedia('(min-width: 901px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
let state = defaults(), persistent = true, lastValidState = defaults(), undoPresets = null, undoPresetsAfter = null, validPlan = null, drag = null;
let ringPx = 0, beadPx = 22, summaryTimer = 0, rendered = false, following = false, typing = '', quiet = false, moving = null, sky = '';
let presets = [
  { name: 'Früh raus', mode: 'wake', time: '06:30', hours: 8, minutes: 0, latency: 10 },
  { name: 'Später Start', mode: 'wake', time: '09:00', hours: 8, minutes: 0, latency: 10 },
];
const visual = doc.querySelector('.sleep-visual'), wrap = visual.querySelector('.sleep-clock-wrap');
const bar = visual.querySelector('.night-bar'), midnight = bar.querySelector('.midnight');
const anchor = $('dialAnchor'), end = $('dialEnd'), handles = [anchor, end], grip = $('arcGrip'), knurl = $('arcKnurl'), compact = $('sleepCompact'), compactTime = compact.querySelector('b');
const scales = [$('scaleAnchor'), $('scaleEnd')], trails = wrap.querySelector('.star-trails'), light = wrap.querySelector('.dial-light');
const dayOf = m => m < -420 ? 'Vortag' : m < 0 ? 'Vorabend' : m >= 1440 ? 'Folgetag' : '';
// The shared plan starts at one hour; a nap pulls the free end in.
function night({ mode, time, latency }, length) {
  const nap = Math.max(0, 60 - length), wake = mode === 'wake', p = M.sleepPlan(mode, time, Math.floor((length + nap) / 60), (length + nap) % 60, latency);
  if (length < MIN) throw new RangeError('duration');
  const bed = p.bed + (wake ? nap : 0), onset = bed + latency, up = onset + length, result = wake ? bed : up;
  return { bed, onset, wake: up, length, latency, total: length + latency, result, day: `Am ${dayOf(result) || 'selben Tag'}` };
}
function validState(value) {
  if (!value || typeof value.time !== 'string') throw new Error('Ungültige Uhrzeit');
  const { mode, time, hours, minutes, latency } = value;
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || minutes < 0 || minutes > 59) throw new Error('Ungültige Dauer');
  night(value, hours * 60 + minutes);
  return { mode, time, hours, minutes, latency };
}
function validateBackup(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.presets) || data.presets.length > 10) throw new Error('Ungültige Sicherung');
  return {
    state: validState(data.state),
    presets: data.presets.map(preset => {
      if (!preset || typeof preset.name !== 'string' || !preset.name.trim() || preset.name.length > 30) throw new Error('Ungültiges Preset');
      return { name: preset.name, ...validState(preset) };
    }),
  };
}
const storage = globalThis.WorkshopStorage('misterpfister-sleep-v2', 'misterpfister-sleep-saving', validateBackup);
const restored = storage.load();
persistent = restored.enabled;
if (restored.data) { state = restored.data.state; presets = restored.data.presets; }
lastValidState = { ...state };
$('saveSleep').checked = persistent;
function persist() {
  const result = storage.save(persistent, { version: 1, state: lastValidState, presets });
  text('sleepSaveStatus', result.text + (persistent && !result.error && !validPlan ? '. Letzte gültige Zeiten beibehalten.' : ''));
  $('sleepSaveStatus').dataset.error = String(result.error); text('saveFault', result.error ? result.text : '');
}
function populate() {
  doc.querySelector(`input[name="sleepMode"][value="${state.mode}"]`).checked = true;
  $('anchorTime').value = state.time; $('sleepHours').value = String(state.hours);
  $('sleepMinutes').value = String(state.minutes); $('sleepLatency').value = String(state.latency);
  $('durationSlider').value = String(state.hours * 60 + state.minutes);
}
// Times as people type or paste them: "19 Uhr", "19h30", "7:", "07:30:00", "7:30 pm", "24:00". M.parseTime knows the plain forms.
const plainTime = value => value.trim().toLowerCase().replace(/[:.,]$/, '').replace(/\s*(?:uhr|h)\s*(?=\d)/, ':').replace(/\s*(?:uhr|h)$/, '').replace(/^(\d\d?[:.]\d\d)[:.]\d\d\b/, '$1').replace(/^24(?=$|[:.,]?00$)/, '00');
function toTime(value) {
  const v = plainTime(value), half = /\s*([ap])\.?\s?m\.?$/.exec(v), time = M.parseTime(half ? v.slice(0, half.index) : v), hour = parseInt(time, 10);
  return !half || !time || hour > 12 ? time : M.clock((hour % 12 + (half[1] === 'p' ? 12 : 0)) * 60 + Number(time.slice(3)));
}
// While typing, a value that can still become a time waits ('1' → 12, '233' → 23:30, '7:3' → 7:30, '7 p' → 7 pm) instead of flashing an error.
function unfinished(value) {
  const v = plainTime(value);
  if (/^[0-2]$|^([01]\d|2[0-3])[0-5]$|^240$/.test(v)) return true;
  if (toTime(v)) return false;
  return v === '' || /^([01]?\d|2[0-4])[:.,][0-5]$|^\d[\d:.,]*\s*(uh?|[ap]\.?)$/.test(v) || /^\d\d$/.test(v) && [...'012345'].some(d => M.parseTime(v + d));
}
// Whole minutes; an empty field is 0.
const whole = value => { const match = /^(\d*)\s*(?:min\w*\.?)?$/i.exec(value.trim()); return match ? Number(match[1]) : NaN; };
// The hours field also takes a whole duration (7.5, 7:30, 7 Std 30) and minutes may carry over (90). Names the one field that is wrong.
function readLength() {
  const hours = $('sleepHours').value.toLowerCase().replace(/s[a-z]*\.?/, 'h').trim(), rest = whole($('sleepMinutes').value);
  const split = /^(\d\d?)\s*[:h]\s*([0-5]?\d)\s*(?:m\w*\.?)?$/.exec(hours), plain = /^(\d*)\s*[:.,h]?$/.exec(hours);
  const length = split ? split[1] * 60 + Number(split[2]) : plain ? plain[1] * 60 + rest : Math.round(M.decimal(hours.replace(/\s*h$/, '')) * 60);
  return { length, fault: length >= MIN && length <= MAX ? '' : plain && plain[1] <= 16 && rest !== 0 ? 'sleepMinutes' : 'sleepHours' };
}
function setLength(minutes) {
  $('sleepHours').value = String(Math.floor(minutes / 60)); $('sleepMinutes').value = String(minutes % 60);
  $('durationSlider').value = String(minutes);
}
// Shortest path: nothing spins the long way round.
const angles = new Map();
function turn(key, minutes) {
  const target = minutes / 4, previous = angles.get(key);
  const angle = previous === undefined ? target : previous + ((target - previous + 180) % 360 + 360) % 360 - 180;
  angles.set(key, angle);
  return angle;
}
// Anchor = typed time; end = the other end of the night.
const ends = () => { const wake = state.mode === 'wake', p = validPlan; return { anchor: mod(wake ? p.wake : p.bed), end: mod(wake ? p.bed : p.wake) }; };
// Short nights: the beads would cover each other and the arc, so they step off the ring (CSS).
const syncClose = () => { const p = validPlan; wrap.toggleAttribute('data-close', !!p && Math.min(p.total, 1440 - p.total) / 1440 * 2 * Math.PI * ringPx < beadPx * 1.9); };
// Screen readers get one calm summary: never per drag frame, keys and typing settle first.
function announce(message) {
  clearTimeout(summaryTimer);
  if (drag || quiet) return;
  if (!rendered) text('sleepSummary', message);
  else summaryTimer = setTimeout(() => text('sleepSummary', message), 400);
}

function syncDial(p) {
  const wake = state.mode === 'wake';
  anchor.setAttribute('aria-label', `${wake ? 'Aufstehzeit' : 'Bettzeit'} am Zifferblatt`);
  end.setAttribute('aria-label', `Schlafdauer, Ende bei der ${wake ? 'Bettzeit' : 'Aufstehzeit'}`);
  anchor.firstElementChild.dataset.icon = wake ? 'sun' : 'moon';
  end.firstElementChild.dataset.icon = wake ? 'moon' : 'sun';
  handles.forEach(h => attr(h, p ? { 'aria-disabled': 'false' } : { 'aria-disabled': 'true', 'aria-valuetext': 'Eingaben prüfen' }));
  compact.dataset.mode = state.mode;
  write(compactTime, p ? M.clock(p.result) : '—:—');
  write(compactTime.previousElementSibling, wake ? 'Ins Bett ' : 'Aufstehen ');
  write(compactTime.nextElementSibling, ` · ${p ? p.day : 'Eingaben prüfen'}`);
  if (!p) return;
  const at = ends();
  attr(anchor, { 'aria-valuenow': at.anchor, 'aria-valuetext': `${M.clock(at.anchor)} ${wake ? 'Aufstehen' : 'Ins Bett'}` });
  attr(end, { 'aria-valuenow': p.length, 'aria-valuetext': `${M.duration(p.length)} Schlaf, ${wake ? 'ins Bett' : 'aufstehen'} um ${M.clock(at.end)}` });
  // The readout already shows the end time, so its tip needs only the length, unless a hand may cover the readout.
  const time = M.clock(at.end), length = short(p.length);
  write(anchor.lastElementChild, M.clock(at.anchor));
  write(end.lastElementChild, !drag?.readout ? length : drag.arc ? time : `${time} · ${length}`);
  paint(); syncClose();
  // Night bar; midnight tick only when crossing 00:00.
  const bed = mod(p.bed), crosses = bed > 0 && bed + p.total > 1440, mid = (1440 - bed) / p.total;
  bar.style.cssText = `--lat:${p.latency};--len:${p.length};--mid:${mid.toFixed(4)}`;
  bar.toggleAttribute('data-nolat', !p.latency);
  bar.dataset.edge = mid < .12 ? 'start' : mid > .88 ? 'end' : '';
  midnight.hidden = !crosses;
}
// Geometry. While dragging, bead and arc stay under the pointer (`off` minutes from the detent); values and scale click.
function paint(passed = true) {
  const p = validPlan, wake = state.mode === 'wake', off = drag?.off || 0, one = drag?.handle === end;
  const bed = p.bed + (!one ? off : wake ? -off : 0), up = passed ? p.wake + (one && wake ? 0 : off) : bed, length = passed ? up - bed - p.latency : 0;
  const onset = turn('onset', bed + p.latency), dusk = turn('bed', bed), dawn = turn('wake', up);
  const [sun, moon] = wake ? handles : [end, anchor];
  sun.style.setProperty('--a', `${dawn}deg`); moon.style.setProperty('--a', `${dusk}deg`);
  // The lit side of the moon faces the sun; the light on the metal comes from there too.
  moon.style.setProperty('--lit', `${dusk + (up - bed) / 8 - 135}deg`);
  light.style.transform = `rotate(${dawn}deg)`;
  // Star trails are as long as the night.
  trails.style.strokeDasharray = `${length} 1440`;
  $('nightArc').setAttribute('stroke-dasharray', `${length} ${1440 - length}`);
  for (const id of ['latencyArc', 'latencyMark']) $(id).setAttribute('stroke-dasharray', `${p.latency} ${1440 - p.latency}`);
  $('sleepArcRotation').style.transform = `rotate(${onset}deg)`;
  $('latencyArcRotation').style.transform = `rotate(${dusk}deg)`;
  knurl.style.transform = `rotate(${turn('middle', bed + p.latency + length / 2)}deg)`;
  knurl.style.opacity = clamp((length - 75) / 45, 0, 1);
  // The fine scale stands on the nearest 5-minute mark of each bead.
  [ends().anchor, ends().end].forEach((minutes, i) => { scales[i].style.transform = `rotate(${Math.round(minutes / 5) * 1.25}deg)`; });
}
// The sky follows the plan: properties for CSS, an event for whoever draws it.
function daylight() {
  const wake = mod(validPlan.wake), bed = mod(validPlan.bed), detail = { wake, bed, active: moving };
  visual.style.setProperty('--rise', wake / 1440);
  visual.style.setProperty('--sunlight', Math.max(0, -Math.cos(wake / 720 * Math.PI)));
  if (!rendered || sky === (sky = [...Object.values(detail), state.mode].join())) return; // the dial shows the other time in the other mode
  visual.toggleAttribute('data-glides', !detail.active && !!visual.querySelector('.shore.live')); // the ink of the words waits for a sky that takes its time
  visual.dispatchEvent(new CustomEvent('daylight', { detail }));
}
function syncLength(length) {
  $('durationSlider').value = String(length);
  $('durationSlider').style.setProperty('--p', ((length - MIN) / (MAX - MIN)).toFixed(4));
}

// The wrong field is marked, its message stands right below it.
function check(fields, error, message, wrong = fields[0]) {
  text(error, message || '');
  fields.forEach(id => $(id).setAttribute('aria-invalid', String(!!message && id === wrong)));
}
function render() {
  const { length, fault } = readLength(), time = toTime($('anchorTime').value), latency = whole($('sleepLatency').value), latencyBad = !(latency <= 180);
  state = { mode: doc.querySelector('input[name="sleepMode"]:checked').value, time, hours: Math.floor(length / 60), minutes: length % 60, latency };
  const wake = state.mode === 'wake', p = validPlan = time && !fault && !latencyBad ? night(state, length) : null;
  text('anchorTimeLabel', following ? 'Ich gehe jetzt ins Bett' : wake ? 'Ich möchte aufstehen um' : 'Ich gehe ins Bett um');
  text('timeHint', following ? 'Folgt der Uhr, bis du die Zeit änderst.' : '24 h · z. B. 07:00, 7.00 oder 700');
  $('sleepNow').setAttribute('aria-pressed', String(following));
  check(['anchorTime'], 'sleepError', !time && 'Ungültige Uhrzeit, z. B. 07:00.');
  check(['sleepLatency'], 'latencyError', latencyBad && 'Bitte 0 bis 180 ganze Minuten.');
  // An emptied field or the "0" of "0.5" is no mistake while it is being typed.
  const lengths = ['sleepHours', 'sleepMinutes'];
  check(lengths, 'durationError', fault && !(lengths.includes(typing) && length < MIN)
    && (length >= 0 ? 'Bitte 10 Minuten bis 16 Stunden.' : fault === 'sleepHours' ? 'Bitte Stunden wie 8, 7.5 oder 7:30.' : 'Bitte ganze Minuten, z. B. 30.'), fault);
  // What is still valid keeps showing (a bad time leaves the duration alone).
  text('durationLabel', fault ? '—' : short(length)); text('legendDuration', fault ? 'Schlafdauer' : `${short(length)} Schlaf`);
  text('legendLatency', latencyBad ? 'Einschlafdauer' : asleep(latency)); visual.toggleAttribute('data-nolat', latency === 0);
  if (!fault) syncLength(length);
  syncDurationPresets(fault ? null : length);
  visual.dataset.invalid = String(!p); wrap.removeAttribute('data-dawn');
  // Fingers cover the bead they move, so the readout shows its value; moving the whole night shows both ends.
  const reading = !!p && !!drag?.readout && drag.held, own = reading && drag.handle === anchor && !drag.arc;
  text('sleepResultLabel', wake !== own ? 'INS BETT' : 'AUFSTEHEN'); text('liveLabel', wake ? 'Ins Bett' : 'Aufstehen');
  // Only times that cross midnight get a day label.
  ['bed', 'onset', 'wake'].forEach(id => { text(id + 'Day', p ? dayOf(p[id]) : '—'); text(id + 'TimeDisplay', p ? M.clock(p[id]) : '—:—'); });
  if (!p) {
    text('sleepResultTime', '—:—'); text('sleepDayLabel', 'Eingaben prüfen'); text('liveTime', '—:—'); text('liveDay', 'Eingaben prüfen');
    announce('Kein gültiges Ergebnis. Bitte Eingaben prüfen.');
    $('sleepClock').setAttribute('aria-label', '24-Stunden-Uhr. Noch kein gültiger Zeitplan.');
    syncDial(null); syncPresets();
    return;
  }
  // "Jetzt" belongs to this visit: the own plan stays saved, and comes back once it ends.
  if (!following) lastValidState = { ...state };
  const result = M.clock(p.result), chosen = M.clock(ends().anchor);
  text('sleepResultTime', own ? chosen : result); text('liveTime', result); text('liveDay', p.day); // the title shows it while a keyboard covers the dial
  text('sleepDayLabel', !reading ? p.day : own ? `${wake ? 'Ins Bett' : 'Aufstehen'} ${result}` : drag.arc ? `${wake ? 'Aufstehen' : 'Ins Bett'} ${chosen}` : `${M.duration(p.length)} Schlaf`);
  announce(`${wake ? 'Ins Bett' : 'Aufstehen'} um ${result} (${p.day}) · ${M.duration(p.length)} Schlaf${p.latency ? `, ${M.duration(p.latency)} Einschlafen` : ''}.`);
  $('sleepClock').setAttribute('aria-label', `24-Stunden-Uhr: ${M.clock(p.bed)} ins Bett, ${M.clock(p.onset)} einschlafen, ${M.clock(p.wake)} aufstehen. ${M.duration(p.length)} Schlaf und ${p.latency} Minuten zum Einschlafen.`);
  syncDial(p); syncPresets(); daylight();
}
function syncDurationPresets(length) {
  const wake = state.mode === 'wake';
  text('compareTimes', wake ? 'Schlafdauer → ins Bett um' : 'Schlafdauer → aufstehen um');
  doc.querySelectorAll('[data-duration]').forEach(button => {
    const minutes = Number(button.dataset.duration);
    button.hidden = wake && minutes < 420; // naps start with going to bed
    button.setAttribute('aria-pressed', String(minutes === length));
    const preview = button.querySelector('strong');
    if (!validPlan) {
      write(preview, '–');
      button.removeAttribute('aria-label');
      return;
    }
    const alternative = night(state, minutes), time = M.clock(alternative.result);
    write(preview, time);
    button.setAttribute('aria-label', `${M.duration(minutes)} Schlaf, ${wake ? 'ins Bett' : 'aufstehen'} um ${time}, ${alternative.day}`);
  });
}
// The preset that matches the current plan is pressed.
function syncPresets() {
  const same = preset => !!validPlan && ['mode', 'time', 'hours', 'minutes', 'latency'].every(key => preset[key] === state[key]);
  $('presetList').querySelectorAll('.preset-chip').forEach((chip, index) => {
    const active = !!presets[index] && same(presets[index]);
    chip.toggleAttribute('data-active', active); chip.firstElementChild.setAttribute('aria-pressed', String(active));
  });
}
const presetHint = () => text('presetHint', presets.length ? 'Zeiten mit einem Klick einsetzen. Eigene Presets lassen sich wieder löschen.' : 'Noch keine Presets. «Merken» legt die eingestellten Zeiten hier ab.');
function renderPresets() {
  $('presetList').replaceChildren(...presets.map((preset, index) => {
    const chip = make('div', 'preset-chip'), use = make('button', ''), remove = make('button', 'preset-delete');
    const length = preset.hours * 60 + preset.minutes, about = make('span', 'sr-only', `${M.duration(length)} Schlaf, ${preset.latency ? `${M.duration(preset.latency)} Einschlafen` : 'ohne Einschlafzeit'}`);
    chip.dataset.mode = preset.mode; use.type = remove.type = 'button'; about.id = `presetAbout${index}`;
    use.append(make('i', 'preset-icon'), make('span', 'preset-name', preset.name), make('span', 'preset-time', preset.time), make('span', 'preset-length', short(length)));
    use.setAttribute('aria-label', `${preset.name}: ${preset.mode === 'wake' ? 'aufstehen' : 'ins Bett'} um ${preset.time}`);
    use.setAttribute('aria-describedby', about.id);
    on(use, 'click', () => { adopt(validState(preset)); persist(); });
    remove.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>';
    remove.setAttribute('aria-label', `Preset ${preset.name} löschen`);
    on(remove, 'click', () => {
      undoPresets = presets.map(p => ({ ...p })); presets.splice(index, 1);
      undoPresetsAfter = JSON.stringify(presets);
      renderPresets(); persist(); text('presetHint', 'Preset gelöscht.');
      $('undoConfirm').hidden = true; $('undoPreset').hidden = false; $('undoPreset').focus();
    });
    chip.append(use, remove, about); return chip;
  }));
  presetHint(); syncPresets();
}

// Same night, other end fixed: the typed time becomes the previous result and the beads swap roles in place, like coins turned over.
function setMode(mode) {
  if (mode === state.mode) return;
  doc.querySelector(`input[name="sleepMode"][value="${mode}"]`).checked = true;
  if (validPlan) $('anchorTime').value = M.clock(validPlan.result);
  following = false;
  wrap.classList.add('is-resizing'); render(); void wrap.offsetWidth; wrap.classList.remove('is-resizing'); // what changes next moves again
  if (rendered && !calm.matches) for (const handle of handles) handle.firstElementChild.animate?.([{ transform: 'perspective(90px) rotateY(-100deg)' }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3, 1.5, .5, 1)' });
}
function adopt(next) { setMode(next.mode); following = false; state = { ...next }; populate(); render(); }

/* The dial writes the inputs: the anchor bead and the arc set the time (the whole night moves), the end bead sets the duration. */
const setAnchor = minutes => { following = false; $('anchorTime').value = M.clock(minutes); };
// Position on the dial in clock minutes; null near the centre, where the angle means nothing.
function minutesAt({ x, y }) {
  const r = wrap.getBoundingClientRect(), dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2;
  return Math.hypot(dx, dy) < r.width * 127 / 360 * .35 ? null : M.pointerAngle(dx, dy) * 4;
}
const pointOf = event => ({ x: event.clientX, y: event.clientY, time: event.timeStamp, fine: event.shiftKey || event.altKey });
// Beads close together overlap: the nearer one is meant.
const nearest = ({ x, y }) => { const [a, e] = handles.map(h => { const r = h.getBoundingClientRect(); return Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2); }); return a <= e ? anchor : end; };
// Pointer focus: no keyboard ring (focusVisible where supported, data-pointer elsewhere).
const focusQuietly = handle => { handle.dataset.pointer = ''; handle.focus({ preventScroll: true, focusVisible: false }); };
// Every 5 minutes the dial clicks: the fine scale jumps, and phones that can vibrate tick (the browser wants a first tap before that).
const flicks = scales.map(scale => { const flick = scale.firstElementChild.animate?.([{ transform: 'scale(1.028)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); flick?.cancel(); return flick; });
function tick(time, hard) {
  if (!calm.matches) flicks.forEach((flick, i) => { if (drag.arc || handles[i] === drag.handle) flick?.play(); });
  if (!drag.touch || !navigator.vibrate || navigator.userActivation?.hasBeenActive === false || time - drag.ticked < 28) return;
  navigator.vibrate(hard ? 22 : 7); drag.ticked = time;
}
function dragStart(event) {
  if (drag || event.button) return;
  const point = pointOf(event), arc = event.currentTarget === grip, handle = arc ? anchor : nearest(point);
  event.preventDefault();
  if (!arc) focusQuietly(handle);
  if (!validPlan) return;
  const start = handle === end ? validPlan.length : ends().anchor;
  drag = {
    id: event.pointerId, handle, arc, touch: event.pointerType !== 'mouse', readout: event.pointerType !== 'mouse' || !wide.matches, // a pen scrolls like a finger
    from: point, last: point, at: minutesAt(point), raw: start, value: start, off: 0, since: point.time, ticked: 0,
    sign: handle === end && state.mode === 'wake' ? -1 : 1, saved: [$('anchorTime').value, $('sleepHours').value, $('sleepMinutes').value], following,
  };
  try { (arc ? grip : handle).setPointerCapture(event.pointerId); } catch { /* synthetic */ }
  // A tap on the arc still moves the nearest bead, and an up or down swipe scrolls: the night is only taken after a short hold or a sideways pull.
  if (arc) drag.timer = setTimeout(() => { if (drag && Math.hypot(drag.last.x - drag.from.x, drag.last.y - drag.from.y) < 8) lift(); }, 200);
  else lift();
}
function lift() {
  clearTimeout(drag.timer);
  drag.held = true;
  // Fingers need a longer way before it counts as a pull; that way is not made up for, or the night would jump.
  if (drag.touch) drag.at = minutesAt(drag.last); else { drag.point = drag.last; drag.frame ||= frame(dragFrame); }
  moving = (drag.handle === anchor) === (state.mode === 'wake') ? 'wake' : 'bed';
  if (drag.arc) { focusQuietly(anchor); tick(drag.last.time); }
  wrap.classList.add('is-dragging'); wrap.toggleAttribute('data-arc', drag.arc); wrap.toggleAttribute('data-readout', drag.readout);
  drag.handle.classList.add('is-dragging');
  render();
}
function dragMove(event) {
  if (event.pointerId !== drag?.id) return;
  const point = drag.last = pointOf(event), dx = Math.abs(point.x - drag.from.x), dy = Math.abs(point.y - drag.from.y);
  if (drag.held) { drag.point = point; drag.frame ||= frame(dragFrame); } // one render per frame
  else if (drag.touch ? Math.hypot(dx, dy) > 8 && (drag.own || dx > dy) : dx + dy > 3) lift();
}
function dragFrame() {
  if (!drag) return;
  const { point, handle } = drag;
  drag.frame = 0; drag.point = null;
  // Measured per frame: a scroll during the drag must not skew the angle.
  const at = point && minutesAt(point);
  if (at == null || !validPlan) return;
  // The bead follows the way of the pointer, not its position: no jump when it is grabbed off centre.
  if (drag.at !== null) drag.raw += (mod(at - drag.at + 720) - 720) * drag.sign;
  drag.at = at;
  // Past its bounds the bead waits until the pointer is back at it, also after a lap round the dial.
  if (handle === end) drag.raw += drag.raw > MAX + 1430 ? -1440 : drag.raw < MIN - 1430 ? 1440 : 0;
  const step = point.fine ? 1 : 5, raw = drag.raw, hold = handle === end ? clamp(raw, MIN, MAX) : raw, over = raw - hold;
  const value = Math.abs(hold - drag.value) > step * .6 || over ? Math.round(hold / step) * step : drag.value, off = hold - value;
  // Between two marks the bead dwells and then slips over, like a notched wheel; past a bound it gives a little.
  drag.off = over ? Math.max(-7, Math.sign(over) * 15 * (1 - 60 / (Math.abs(over) + 60))) : off - (step === 5 ? .6 * Math.sin(off * .4 * Math.PI) : 0);
  if (value === drag.value) { paint(); return; }
  if (point.time - drag.since > 300) drag.rest = { value: drag.value, left: point.time };
  drag.value = value; drag.since = point.time;
  dragWrite(value); render(); tick(point.time, !!over);
}
const dragWrite = value => { if (drag.handle === end) setLength(value); else setAnchor(value); };
function dragEnd(event) {
  if (event.pointerId !== drag?.id) return;
  const { handle, held, arc, saved, touch } = drag, cancelled = event.type !== 'pointerup';
  clearTimeout(drag.timer); cancelAnimationFrame(drag.frame);
  if (held && !cancelled) {
    dragFrame();
    // A finger rolls while it lifts: a value it had settled on wins over the last instant.
    if (touch && event.timeStamp - drag.rest?.left < 90) dragWrite(drag.rest.value);
  }
  if (cancelled) { [$('anchorTime').value, $('sleepHours').value, $('sleepMinutes').value] = saved; following = drag.following; }
  drag = moving = null;
  if (!held) return;
  dragged = arc;
  wrap.classList.remove('is-dragging'); wrap.removeAttribute('data-arc'); wrap.removeAttribute('data-readout'); handle.classList.remove('is-dragging');
  render();
  if (!cancelled) persist(); // one write per drag
}
function dialKey(event) {
  delete event.currentTarget.dataset.pointer;
  const key = event.key, step = event.shiftKey ? 1 : 5;
  if (drag && key === 'Escape') dragEnd({ pointerId: drag.id });
  const delta = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: 60, PageDown: -60 }[key];
  if ((delta === undefined && key !== 'Home' && key !== 'End') || !validPlan || drag) return;
  event.preventDefault();
  if (event.currentTarget === end) setLength(key === 'Home' ? MIN : key === 'End' ? MAX : clamp(validPlan.length + delta, MIN, MAX));
  else setAnchor(key === 'Home' ? 0 : key === 'End' ? 1435 : ends().anchor + delta);
  moving = (event.currentTarget === anchor) === (state.mode === 'wake') ? 'wake' : 'bed';
  update();
}
const letGo = () => { if (!moving || drag) return; moving = null; if (validPlan) daylight(); };
for (const target of [...handles, grip]) for (const [type, fn] of [['pointerdown', dragStart], ['pointermove', dragMove], ['pointerup', dragEnd], ['pointercancel', dragEnd]]) on(target, type, fn);
for (const handle of handles) {
  on(handle, 'keydown', dialKey); on(handle, 'keyup', letGo);
  on(handle, 'blur', () => { delete handle.dataset.pointer; letGo(); });
}
// Once the night is in the hand or is pulled sideways, the page must not scroll with it. Browsers ask only once, on the first move.
grip.addEventListener('touchmove', event => {
  if (!drag || !event.cancelable) return;
  const { clientX, clientY } = event.touches[0];
  drag.own ??= drag.held || (event.touches.length === 1 && Math.abs(clientX - drag.from.x) > Math.abs(clientY - drag.from.y));
  if (drag.own) event.preventDefault();
}, { passive: false });
on(grip, 'contextmenu', event => { if (drag) event.preventDefault(); });
// Ring tap: the nearest bead moves there. The click that ends a drag of the arc is none.
let dragged = false;
on($('sleepClock'), 'pointerdown', () => { dragged = false; });
on($('sleepClock'), 'click', event => {
  const r = event.currentTarget.getBoundingClientRect(), at = minutesAt(pointOf(event)), ratio = Math.hypot(event.clientX - r.left - r.width / 2, event.clientY - r.top - r.height / 2) / (r.width / 2);
  if (dragged || !validPlan || ratio < .55 || ratio > 1) return;
  const minutes = Math.round(at / 5) * 5, to = ends(), gap = other => Math.abs(mod(minutes - other + 720) - 720);
  if (gap(to.anchor) <= gap(to.end)) setAnchor(minutes);
  else {
    const raw = mod((state.mode === 'wake' ? to.anchor - minutes : minutes - to.anchor) - validPlan.latency);
    setLength(raw <= MAX ? Math.max(MIN, raw) : raw - MAX < 1440 - raw ? MAX : MIN);
  }
  update();
});
// Label scale, radius fallback; resizing snaps the handles.
const cqi = CSS.supports('width: 1cqi');
let settle = 0;
const snap = () => { wrap.classList.add('is-resizing'); cancelAnimationFrame(settle); settle = frame(() => { settle = frame(() => wrap.classList.remove('is-resizing')); }); };
if ('ResizeObserver' in window) new ResizeObserver(([entry]) => {
  const width = entry.contentRect.width;
  if (!width) return;
  if (rendered) snap();
  ringPx = width * 127 / 360; beadPx = anchor.firstElementChild.offsetWidth || beadPx; syncClose();
  wrap.style.setProperty('--k', (360 / width).toFixed(4));
  if (!cqi) wrap.style.setProperty('--ring', `${ringPx.toFixed(2)}px`);
}).observe(wrap);
// Wide screens keep the night panel under the header while it fits; otherwise the compact bar repeats the result.
const header = doc.querySelector('.site-header');
// A queued observer entry can still refer to the pre-rotation layout in WebKit.
// Past the controls the bar would only cover the notes and the footer.
const tuning = doc.querySelector('.sleep-tuning');
const syncCompact = () => {
  if (compact) compact.hidden = visual.classList.contains('fits-viewport') || wrap.getBoundingClientRect().bottom > 76 || tuning.getBoundingClientRect().bottom < 160;
};
const fit = () => { visual.classList.toggle('fits-viewport', wide.matches && visual.offsetHeight + header.offsetHeight + 32 <= innerHeight); syncCompact(); };
if ('ResizeObserver' in window) new ResizeObserver(fit).observe(visual);
on(window, 'resize', fit); wide.addEventListener?.('change', fit);
if (compact && 'IntersectionObserver' in window) {
  new IntersectionObserver(syncCompact, { rootMargin: '-76px 0px 0px' }).observe(wrap);
  new IntersectionObserver(syncCompact, { rootMargin: '-160px 0px 0px' }).observe(tuning);
}

doc.querySelectorAll('input[name="sleepMode"]').forEach(input => on(input, 'change', () => { if (following) adopt(lastValidState); setMode(input.value); persist(); }));
// Once a field is left, "19 Uhr" becomes 19:00, 7.5 becomes 7 h 30 and 90 minutes 1 h 30, and what is missing gets its message.
function decide() {
  const { length, fault } = readLength(), time = toTime($('anchorTime').value), latency = whole($('sleepLatency').value);
  const next = typing === 'anchorTime' ? update : render; // only an unfinished time has not been saved yet
  if (time) $('anchorTime').value = time;
  if (!fault) setLength(length);
  if (latency <= 180) $('sleepLatency').value = String(latency);
  typing = ''; next();
}
['anchorTime', 'sleepHours', 'sleepMinutes', 'sleepLatency'].forEach(id => {
  on($(id), 'input', () => {
    typing = id;
    if (id === 'anchorTime') {
      following = false;
      if (/^\d{4}$/.test($(id).value)) $(id).value = $(id).value.slice(0, 2) + ':' + $(id).value.slice(2);
      if (unfinished($(id).value)) return; // decided once the field is left
      typing = '';
    }
    update();
  });
  on($(id), 'change', decide);
  // The same text typed again is no change, so blur looks too; with another window in front the field keeps its focus.
  on($(id), 'blur', () => { if (typing && doc.activeElement !== $(id)) decide(); });
  if (id === 'anchorTime') return;
  // Text fields (they take 7:30) that still step like number fields.
  on($(id), 'keydown', event => {
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!step || !validPlan) return;
    event.preventDefault();
    if (id === 'sleepLatency') $(id).value = String(clamp(validPlan.latency + step, 0, 180));
    else setLength(clamp(validPlan.length + step * (id === 'sleepHours' ? 60 : 1), MIN, MAX));
    update();
  });
});
doc.querySelectorAll('[data-duration]').forEach(button => on(button, 'click', () => { setLength(Number(button.dataset.duration)); update(); }));
// Pointers move the slider in 5-minute steps, arrow keys by the minute. A thumb that starts on it to scroll changes nothing.
const slider = $('durationSlider');
let before = 0;
on(slider, 'pointerdown', () => { before = validPlan?.length || 0; slider.dataset.pointer = ''; });
on(slider, 'pointercancel', () => { if (before) { setLength(before); update(); } });
for (const type of ['pointerup', 'pointercancel', 'keydown']) on(slider, type, () => delete slider.dataset.pointer);
on(slider, 'input', () => {
  const minutes = Number(slider.value);
  setLength('pointer' in slider.dataset ? Math.round(minutes / 5) * 5 : minutes);
  moving = state.mode === 'wake' ? 'bed' : 'wake'; update();
});
on(slider, 'change', letGo);
on($('sleepForm'), 'submit', event => { event.preventDefault(); decide(); });
// "Jetzt" keeps up with the clock for this visit: one timer to the next full minute, none while the page is hidden.
let minute = 0;
function follow() {
  clearTimeout(minute);
  if (!following || doc.hidden) return;
  const now = new Date(), time = M.clock(now.getHours() * 60 + now.getMinutes());
  if (!drag && $('anchorTime').value !== time) { $('anchorTime').value = time; quiet = true; render(); quiet = false; }
  minute = setTimeout(follow, 60020 - now % 60000);
}
on(doc, 'visibilitychange', follow);
on($('sleepNow'), 'click', () => {
  if (following) adopt(lastValidState);
  else { const chosen = lastValidState; setMode('bed'); lastValidState = chosen; following = true; follow(); }
  update();
});
// Preset form: a disclosure (Escape closes it); a full list still allows replacing a preset by its name.
function presetForm(open) {
  $('presetForm').hidden = !open;
  $('showPresetForm').setAttribute('aria-expanded', String(open));
  $('showPresetForm').querySelector('span').textContent = open ? 'Abbrechen' : 'Merken';
  $('presetName').removeAttribute('aria-invalid'); presetHint();
}
on($('showPresetForm'), 'click', () => {
  const open = $('presetForm').hidden;
  presetForm(open);
  if (!open) return;
  if (presets.length >= 10) text('presetHint', 'Zehn Presets gespeichert. Ein gleicher Name ersetzt das bestehende.');
  $('presetName').focus();
});
on($('presetForm'), 'keydown', event => {
  if (event.key !== 'Escape') return;
  event.preventDefault(); presetForm(false); $('showPresetForm').focus();
});
on($('presetName'), 'input', () => $('presetName').removeAttribute('aria-invalid'));
on($('presetForm'), 'submit', event => {
  event.preventDefault(); const name = $('presetName').value.trim();
  if (!name) { text('presetHint', 'Bitte einen Namen eingeben.'); $('presetName').setAttribute('aria-invalid', 'true'); $('presetName').focus(); return; }
  if (!validPlan) { text('presetHint', 'Bitte zuerst gültige Zeiten einstellen.'); return; }
  const existing = presets.findIndex(preset => preset.name.toLocaleLowerCase('de-CH') === name.toLocaleLowerCase('de-CH'));
  const preset = { name: name.slice(0, 30), ...validState(state) };
  if (existing >= 0) { undoPresets = presets.map(p => ({ ...p })); presets[existing] = preset; undoPresetsAfter = JSON.stringify(presets); $('undoConfirm').hidden = true; $('undoPreset').hidden = false; }
  else if (presets.length < 10) presets.push(preset);
  else { text('presetHint', 'Höchstens zehn Presets. Bitte zuerst eines löschen oder einen bestehenden Namen verwenden.'); return; }
  presetForm(false); $('presetName').value = ''; renderPresets(); persist();
  text('presetHint', existing >= 0 ? 'Gleichnamiges Preset ersetzt. Rückgängig ist möglich.' : 'Preset gemerkt. Speicherstatus siehe unten.');
  $('showPresetForm').focus();
});
// Undo after later additions asks inline instead of a native dialog.
function undoPresetChange() {
  if (undoPresets) { presets = undoPresets; undoPresets = null; renderPresets(); persist(); }
  $('undoPreset').hidden = true; $('undoConfirm').hidden = true; text('presetHint', 'Preset-Änderung rückgängig gemacht.');
  $('showPresetForm').focus();
}
on($('undoPreset'), 'click', () => {
  if (!undoPresets || undoPresetsAfter === JSON.stringify(presets)) { undoPresetChange(); return; }
  $('undoPreset').hidden = true; $('undoConfirm').hidden = false;
  text('presetHint', 'Rückgängig setzt auch die später hinzugefügten Presets zurück. Trotzdem?');
  $('undoYes').focus();
});
on($('undoYes'), 'click', undoPresetChange);
on($('undoNo'), 'click', () => { $('undoConfirm').hidden = true; $('undoPreset').hidden = false; text('presetHint', 'Presets unverändert.'); $('undoPreset').focus(); });
on($('saveSleep'), 'change', () => { persistent = $('saveSleep').checked; persist(); });
populate(); render(); renderPresets();
persist(); fit();
// Another tab saved, or this page came back from the cache: its presets and its last plan are newer. Never written back from here.
storage.watch(({ enabled, data, error }) => {
  if (error) { text('sleepSaveStatus', error); $('sleepSaveStatus').dataset.error = 'true'; text('saveFault', error); return; }
  persistent = $('saveSleep').checked = enabled;
  text('sleepSaveStatus', enabled ? 'Lokal gespeichert' : 'Nur für diese Sitzung'); $('sleepSaveStatus').dataset.error = 'false'; text('saveFault', '');
  if (!data) return;
  if (JSON.stringify(data.presets) !== JSON.stringify(presets)) {
    presets = data.presets; undoPresets = null; $('undoPreset').hidden = $('undoConfirm').hidden = true; renderPresets();
  }
  if (drag || JSON.stringify(data.state) === JSON.stringify(lastValidState)) return;
  if (!following) { adopt(data.state); return; }
  lastValidState = data.state; setLength(data.state.hours * 60 + data.state.minutes); $('sleepLatency').value = String(data.state.latency); render();
});
// The page opens at bedtime and the night passes once: the sun runs to its hour, the trails grow behind it. Not where a page transition already carries the dial over.
const passes = !!validPlan && !calm.matches && !doc.documentElement.matches('.vt-arrival, .vt-arrived');
if (passes) paint(false);
// Transitions, and the first word to the sky, start after the first frames.
frame(() => frame(() => {
  wrap.setAttribute('data-ready', ''); rendered = true;
  if (!validPlan) return;
  if (passes) {
    wrap.setAttribute('data-dawn', ''); setTimeout(() => wrap.removeAttribute('data-dawn'), 1500); // or with the first change
    angles.set('wake', angles.get('bed') + validPlan.total / 4); // forwards, also for more than half a day
    paint();
  }
  daylight();
}));
$('anchorTime').addEventListener('focus', ({ target }) => setTimeout(() => target.setSelectionRange(0, 99), 60)); // the new time replaces the old one; select() would take the focus back
// On a phone the keyboard covers the dial, and the title of its card says the answer. Safari mostly scrolls until both stand above the keys.
$('anchorTime').addEventListener('focus', ({ target }) => setTimeout(() => {
  const view = window.visualViewport, over = view ? $('liveTime').getBoundingClientRect().bottom + scrollY - view.pageTop + 14 - view.height : 0;
  if (over > 0 && target === doc.activeElement && view.scale === 1 && view.height < innerHeight - 150) scrollBy(0, over);
}, 800));
doc.documentElement.dataset.ready = '1'; // see #loadError
})();

