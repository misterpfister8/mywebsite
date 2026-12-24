/* Fictional SpasstoCSV walkthrough. No files, passwords, or network requests. */
(() => {
  'use strict';
  const demo = document.querySelector('[data-conversion-demo]');
  if (!demo) return;
  const EN = document.documentElement.lang.startsWith('en');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const format = demo.querySelector('[data-conversion-format]');
  const example = demo.querySelector('[data-conversion-example]');
  const status = demo.querySelector('[data-conversion-status]');
  const run = demo.querySelector('[data-conversion-run]');
  const buttons = [...demo.querySelectorAll('[data-format]')];
  const steps = [...demo.querySelectorAll('[data-conversion-step]')];
  const pending = demo.querySelector('[data-conversion-pending]');
  const rows = [
    { name: EN ? 'Example 1' : 'Beispiel 1', url: 'https://example.com/1', username: 'demo.01' },
    { name: EN ? 'Example 2' : 'Beispiel 2', url: 'https://example.com/2', username: 'demo.02' },
  ];
  let selected = 'csv', playing = false, sequence = 0;
  const timers = new Set();

  function cancel() {
    sequence++;
    timers.forEach(clearTimeout); timers.clear();
    format.classList.remove('is-flipping');
  }
  function later(callback, delay) {
    const expected = sequence;
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (sequence === expected) callback();
    }, delay);
    timers.add(timer);
  }
  function output() {
    if (selected === 'json') {
      const items = rows.map(row => [` {"name": "${row.name}",`, '  "login": {', `   "username": "${row.username}",`, '   "uris": [{', `    "uri": "${row.url}"`, '   }]}}'].join('\n'));
      return '{"items": [\n' + items.join(',\n') + '\n]}';
    }
    return 'name,url,username\n' + rows.map(row => [row.name, row.url, row.username].join(',')).join('\n');
  }
  // One element per line, so that the output can be printed line by line, in the same time for either format.
  function print() {
    const lines = output().split('\n');
    example.style.setProperty('--beat', `${330 / lines.length}ms`);
    example.replaceChildren(...lines.flatMap((text, index) => {
      const line = document.createElement('span');
      line.className = 'code-line'; line.style.setProperty('--line', index);
      line.append(...text.match(/[^,]+,?/g).flatMap(part => [part, document.createElement('wbr')]));
      return index ? ['\n', line] : [line];
    }));
  }
  // The way every value travels: from its line in the export, which lies beside or above the target.
  function route() {
    const starts = demo.querySelectorAll('.conversion-source b');
    demo.querySelectorAll('.conversion-field-value').forEach((value, index) => {
      const start = starts[index], inset = parseFloat(getComputedStyle(value).paddingLeft);
      value.style.setProperty('--dx', `${start.offsetLeft - value.offsetLeft - inset}px`);
      value.style.setProperty('--dy', `${start.offsetTop + start.offsetHeight / 2 - value.offsetTop - value.offsetHeight / 2}px`);
    });
  }
  function stage(name, announce = true) {
    demo.dataset.conversionStage = name;
    const index = ['export', 'mapping', 'output'].indexOf(name);
    steps.forEach((step, i) => {
      step.dataset.state = i < index ? 'done' : i === index ? 'current' : 'waiting';
      if (i === index) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    });
    const messages = EN ? {
      export: 'Loading two made-up entries.',
      mapping: 'Title, address and login become target fields.',
      output: `Two sample records as ${selected === 'json' ? 'Bitwarden JSON' : 'CSV'}.`,
    } : {
      export: 'Zwei erfundene Einträge laden.',
      mapping: 'Titel, Adresse und Anmeldung werden Zielfelder.',
      output: `Zwei Beispieldatensätze als ${selected === 'json' ? 'Bitwarden JSON' : 'CSV'}.`,
    };
    pending.textContent = name === 'export' ? (EN ? 'Loading sample export …' : 'Beispiel-Export laden …') : (EN ? 'Mapping fields …' : 'Felder neu zuordnen …');
    example.setAttribute('aria-hidden', String(name !== 'output'));
    // Initial paint must not generate a live-region announcement.
    if (announce || document.hidden) status.textContent = messages[name];
    // The key rack next to it (tables.js) moves its keys along with the fields.
    if (playing) demo.dispatchEvent(new CustomEvent('conversionstage', { bubbles: true, detail: name }));
  }
  function complete(announce = true) {
    playing = false;
    demo.dataset.conversionPlaying = 'false';
    run.textContent = EN ? 'Play the example' : 'Beispiel durchspielen';
    stage('output', announce);
  }
  function play() {
    cancel(); print();
    if (reduced.matches || document.hidden) { complete(); return; }
    route(); playing = true;
    demo.dataset.conversionPlaying = 'true';
    run.textContent = EN ? 'Restart' : 'Neu starten';
    stage('export');
    later(() => stage('mapping'), 700);
    later(() => complete(), 1900);
  }
  function select(name) {
    if (!['csv', 'json'].includes(name) || selected === name) return;
    const restart = playing;
    cancel(); selected = name;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.format === name)));
    format.replaceChildren(document.createTextNode(name === 'json' ? '.json' : '.csv'));
    const label = document.createElement('small'); label.textContent = EN ? 'Your format' : 'Dein Format'; format.append(label);
    demo.querySelectorAll('[data-conversion-key]').forEach(key => {
      key.textContent = key.dataset.conversionKey === 'url' && name === 'json' ? 'uri' : key.dataset.conversionKey;
    });
    if (restart) { play(); return; }
    print(); complete();
    if (!reduced.matches) {
      format.classList.add('is-flipping');
      later(() => format.classList.remove('is-flipping'), 500);
    }
  }

  run.addEventListener('click', play);
  buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.format)));
  demo.querySelector('.demo-tabs').addEventListener('keydown', event => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    const focused = buttons.indexOf(document.activeElement);
    if (focused < 0) return;
    event.preventDefault();
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (focused + 1) % buttons.length;
    buttons[index].focus(); select(buttons[index].dataset.format);
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) { cancel(); complete(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancel(); complete(false); }
  });
  format.addEventListener('animationend', () => format.classList.remove('is-flipping'));
  complete(false);
})();
