/* The bar of the laboratory and the result on the page: sample values only, shared calculator math, no storage. */
(() => {
  'use strict';
  const doc = document, M = globalThis.WorkshopMath;
  const panel = doc.querySelector('[data-hero-demo]'), visual = doc.querySelector('[data-glass]');
  if (!panel || !visual || !M) return;
  const EN = doc.documentElement.lang.startsWith('en'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = selector => panel.querySelector(selector), all = selector => [...panel.querySelectorAll(selector)];
  const grade = $('[data-demo-grade]'), sleep = $('[data-demo-sleep]');
  const material = $('[data-look-material]'), palette = $('[data-look-palette]'), light = $('[data-look-light]'), look = $('[data-look-panel]');
  const base = M.summary([4.5, 5.5, 5, 6].map(value => ({grade: String(value), weight: '1'})));
  const modulo = (n, m) => ((n % m) + m) % m;

  /* The result stands on the page as a row of drums, like the counter of an instrument. A drum shows the glyph `a` and, while it
     turns, the next one `b` a line below. `y` is the line `a` stands on: 0 in the window, -1 above it. hero-gl.js prints the same
     drums into the glass and turns them in its own frames. */
  const DRUMS = { // unit of each drum and its glyph after k of them
    grade: [[100, k => k], 0, [10, k => k % 10], [1, k => k % 10]],
    sleep: [[60, k => modulo(k, 24) / 10 | 0], [60, k => modulo(k, 24) % 10], 0, [10, k => modulo(k, 6)], [1, k => modulo(k, 10)]],
  };
  const reading = {grade: {x: 540, t: 540, v: 0, k: 230, c: 26}, sleep: {x: 1370, t: 1370, v: 0, k: 230, c: 26}};
  const order = ['grade', 'sleep', 'code'];
  const lines = [...visual.querySelectorAll('.lab-figure')].map(el => {
    const shown = el.classList.contains('on'), cells = [...el.children].map(cell => {
      const glyphs = [0, 1].map(() => doc.createElement('i')), text = cell.textContent;
      cell.replaceChildren(...glyphs); glyphs[0].textContent = text; // letters are as wide as they are: hero-gl.js measures them before they show
      return {el: cell, glyphs, a: text, b: '', y: 0, from: +!shown, at: +!shown, drawn: [text]};
    });
    return {el, name: el.dataset.figure, cells, to: +!shown, t0: 0};
  });
  let last = 0, raf = 0, version = 0, turning = false;

  function step(t) {
    if (t === last) return turning;
    const dt = Math.min(.064, Math.max(0, (t - last) / 1000)), parts = Math.max(1, Math.ceil(dt * 240)), h = dt / parts;
    last = t; turning = false;
    for (const r of Object.values(reading)) {
      for (let i = 0; i < parts; i++) { r.v += (-r.k * (r.x - r.t) - r.c * r.v) * h; r.x += r.v * h; }
      if (Math.abs(r.x - r.t) < .012 && Math.abs(r.v) < .4) { r.x = r.t; r.v = 0; } else turning = true;
    }
    for (const line of lines) line.cells.forEach((cell, i) => {
      const k = Math.min(1, Math.max(0, (t - line.t0 - i * 38) / 560));
      cell.at = cell.from + (line.to - cell.from) * (1 - (1 - k) ** 4);
      if (k < 1 && cell.from !== line.to) turning = true;
    });
    print();
    return turning;
  }
  function print() {
    version++;
    for (const line of lines) {
      const shown = line.cells.some(cell => Math.abs(cell.at) < 1);
      if (line.el.classList.contains('on') !== shown) line.el.classList.toggle('on', shown);
      line.cells.forEach((cell, i) => {
        const [unit, glyph] = DRUMS[line.name]?.[i] || [];
        cell.y = cell.at; // also out of sight: the glass prints what stands less than a line away
        if (!shown) return;
        if (unit) { // the last step of the drum to its right carries a drum along
          const x = reading[line.name].x, k = Math.floor((x + .001) / unit), rest = Math.max(0, x - k * unit - unit + 1);
          cell.a = String(glyph(k)); cell.b = rest ? String(glyph(k + 1)) : '';
          if (cell.a !== cell.b) cell.y -= rest;
        }
        const next = [cell.a, cell.b, cell.y.toFixed(4)];
        if (next[0] !== cell.drawn[0]) cell.glyphs[0].textContent = next[0];
        if (next[1] !== cell.drawn[1]) cell.glyphs[1].textContent = next[1];
        if (next[2] !== cell.drawn[2]) cell.glyphs.forEach((el, n) => { el.style.transform = `translateY(${((cell.y + n) * 100).toFixed(2)}%)`; });
        cell.drawn = next;
      });
    }
  }
  function settle() {
    for (const r of Object.values(reading)) { r.x = r.t; r.v = 0; }
    for (const line of lines) for (const cell of line.cells) cell.at = cell.from = line.to;
    turning = false; print(); panel.dispatchEvent(new Event('benchfigure'));
  }
  const frame = t => { raf = step(t) ? requestAnimationFrame(frame) : 0; };
  function turn() {
    if (calm.matches || doc.hidden) { settle(); return; }
    if (!turning) { turning = true; last = performance.now(); }
    raf ||= requestAnimationFrame(frame);
  }
  function show(name) {
    const before = lines.find(line => !line.to)?.name;
    if (before === name) return;
    const way = order.indexOf(name) > order.indexOf(before) ? 1 : -1;
    for (const line of lines) {
      const comes = line.name === name;
      if (!comes && line.to) continue;
      for (const cell of line.cells) cell.from = comes && Math.abs(cell.at) >= 1 ? way : cell.at;
      line.to = comes ? 0 : -way; line.t0 = performance.now() + (comes ? 110 : 0); // the old number makes way first
    }
    turn();
  }
  globalThis.LabFigure = {
    lines, step, get version() { return version; },
    // The first look: four grades average 5.25, the slider adds a fifth. The number goes back while nobody sees it and counts when the glass opens.
    hold() { const r = reading.grade; if (calm.matches || lines[0].to || r.x !== r.t) return; r.x = 100 * base.sum / base.weight; print(); },
    enter() { const r = reading.grade; if (r.x === r.t) return; Object.assign(r, {k: 34, c: 10}); turn(); },
  };
  doc.addEventListener('visibilitychange', () => { if (doc.hidden && turning) { cancelAnimationFrame(raf); raf = 0; settle(); } });

  const write = (selector, value) => { for (const el of all(selector)) el.textContent = value; };
  const polar = (degrees, radius) => { const a = degrees * Math.PI / 180; return [Math.sin(a) * radius, -Math.cos(a) * radius].map(v => v.toFixed(3)); };
  // The photograph of the glass shows one form at one value
  const pictured = () => visual.toggleAttribute('data-pictured', panel.dataset.selection === 'grade' && grade.value === grade.defaultValue);
  function sync() {
    const next = Number(grade.value), length = Number(sleep.value), average = (base.sum + next) / (base.weight + 1);
    const night = M.sleepPlan('wake', '07:00', Math.floor(length / 60), length % 60, 10), result = M.round(average, .01).toFixed(2);
    write('[data-demo-grade-value], [data-demo-next]', next.toFixed(2)); write('[data-demo-average]', result);
    write('[data-demo-duration], [data-demo-hours]', M.duration(length)); write('[data-demo-bed]', M.clock(night.bed));
    grade.setAttribute('aria-valuetext', `${next.toFixed(2)}; ${EN ? 'new average' : 'neuer Schnitt'} ${result}`);
    sleep.setAttribute('aria-valuetext', EN ? `${M.duration(length)}; bed at ${M.clock(night.bed)}` : `${M.duration(length)}; um ${M.clock(night.bed)} ins Bett`);
    grade.style.setProperty('--progress', (next - 1) / 5); sleep.style.setProperty('--progress', (length - 360) / 180);
    reading.grade.t = Math.round(result * 100);
    reading.sleep.t = reading.sleep.x + modulo(night.bed - reading.sleep.x + 720, 1440) - 720; // the short way round, also past midnight
    for (const r of Object.values(reading)) Object.assign(r, {k: 230, c: 26});
    turn(); pictured();

    // The drawn instruments show the same sample while no picture of the engine is there.
    const drawn = name => part => visual.querySelector(`.glass-fallback [data-form=${name}] ${part}`), scale = drawn('grade'), ring = drawn('sleep');
    const put = (bead, [x, y]) => { bead.setAttribute('cx', x); bead.setAttribute('cy', y); }, tip = polar(54 * average - 189, .74);
    scale('.thread').setAttribute('d', `M-.523 .523A.74 .74 0 ${average > 13 / 3 ? 1 : 0} 1 ${tip}`); put(scale('[data-bead]'), tip);
    ring('.thread').setAttribute('d', `M${polar(night.onset / 4, .84)}A.84 .84 0 ${length > 720 ? 1 : 0} 1 ${polar(night.wake / 4, .84)}`); put(ring('[data-bead]'), polar(night.bed / 4, .84));
    panel.dispatchEvent(new CustomEvent('benchdemo', {detail: {average, length, wake: night.wake, bed: night.bed, onset: night.onset}}));
  }
  function selection() {
    const name = panel.dataset.selection;
    for (const el of all('[data-demo-panel], [data-demo-note]')) el.hidden = (el.dataset.demoPanel || el.dataset.demoNote) !== name;
    show(name); pictured();
  }
  function appearance() {
    const side = Number(light.value);
    light.style.setProperty('--progress', (side + 100) / 200);
    light.setAttribute('aria-valuetext', EN ? (side ? `Light ${Math.abs(side)} % ${side < 0 ? 'left' : 'right'}` : 'Light centred') : side ? `Licht ${Math.abs(side)} % ${side < 0 ? 'links' : 'rechts'}` : 'Licht mittig');
    panel.dispatchEvent(new CustomEvent('benchlook', {detail: {material: material.value, palette: palette.value, light: side / 100}}));
  }
  const choose = name => { if (panel.dataset.selection !== name) $(`[data-select="${name}"]`).click(); };
  for (const [slider, name] of [[grade, 'grade'], [sleep, 'sleep']]) {
    // Focusing a sample must lock its form before keyboard scrolling can hide it.
    slider.addEventListener('focus', () => $(`[data-select="${name}"]`).click());
    slider.addEventListener('input', () => { choose(name); sync(); });
  }
  // The bead on the glass is a second handle of the slider: 54° to a grade, 15° to an hour.
  panel.addEventListener('benchturn', ({detail: {form, degrees}}) => {
    const slider = form === 'grade' ? grade : sleep, {min, max, step: size} = slider;
    const value = form === 'grade' ? (degrees + 189) / 54 * (base.weight + 1) - base.sum : modulo(410 - degrees * 4 + 270, 1440) - 270;
    const next = String(Math.min(max, Math.max(min, Math.round((value - min) / size) * size + +min)));
    if (next !== slider.value) { slider.value = next; slider.dispatchEvent(new Event('input', {bubbles: true})); }
  });
  material.addEventListener('change', appearance); palette.addEventListener('change', appearance); light.addEventListener('input', appearance);
  $('[data-look-reset]').addEventListener('click', () => { material.value = 'default'; palette.value = 'original'; light.value = '0'; appearance(); });
  look.addEventListener('keydown', event => { if (event.key === 'Escape') { look.open = false; look.querySelector('summary').focus(); } });
  // A tap elsewhere puts the panel away; scrolling, and turning the figure to see the new look, leave it open.
  let pressed = null;
  document.addEventListener('pointerdown', event => { pressed = event.target; });
  document.addEventListener('pointerup', () => { if (look.open && !look.contains(pressed) && !visual.contains(pressed)) look.open = false; });
  const availability = () => { look.hidden = !globalThis.HeroGL || visual.dataset.glassTier === 'fallback'; };
  new MutationObserver(availability).observe(visual, {attributes: true, attributeFilter: ['data-glass-tier']});
  panel.addEventListener('benchselect', selection);
  sync(); selection(); settle(); appearance(); availability(); panel.hidden = false;
})();
