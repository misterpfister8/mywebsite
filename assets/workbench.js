/* Home laboratory: which instrument is on the bench (single owner). */
(() => {
  'use strict';
  const bench = document.querySelector('[data-workbench]');
  if (bench) {
    const link = bench.querySelector('[data-scene-link]'), buttons = [...bench.querySelectorAll('[data-select]')];
    function select(name, source = 'user') {
      const chosen = buttons.find(button => button.dataset.select === name);
      if (!chosen) return;
      bench.dataset.selection = name;
      for (const button of buttons) button.setAttribute('aria-pressed', String(button === chosen));
      link.setAttribute('href', chosen.dataset.href); link.querySelector('span').textContent = chosen.dataset.open;
      if (link.origin === location.origin) { link.removeAttribute('target'); link.removeAttribute('rel'); }
      else { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      bench.dispatchEvent(new CustomEvent('benchselect', { detail: { name, source } }));
    }
    for (const button of buttons) button.addEventListener('click', () => select(button.dataset.select));
    bench.querySelector('.scene-switches').addEventListener('keydown', event => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      let index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[index].focus(); buttons[index].click();
    });

    // Back from a tool: preselect it. A fresh visit stays on grade.
    let from = '';
    try {
      const a = globalThis.navigation?.activation, url = new URL(a ? a.from?.url : document.referrer);
      if (url.origin === location.origin) from = url.pathname;
    } catch { /* no usable referrer */ }
    // Init jumps without a gliding switch (style flushed in between)
    bench.classList.add('is-instant');
    select(from.includes('/sleepcalculator/') ? 'sleep' : from.includes('/sechserrechner/') ? 'grade' : bench.dataset.selection, 'init');
    void bench.offsetWidth; bench.classList.remove('is-instant');
  }

  // VT arrival: keep the load choreography off once html.vt-arrival goes (it would replay)
  const html = document.documentElement, is = (c) => html.classList.contains(c);
  const arrived = () => { if (is('vt-arrival') && !is('vt-arrived')) html.classList.add('vt-arrived'); }; // guard: add() re-fires the observer
  arrived(); new MutationObserver(arrived).observe(html, { attributes: true, attributeFilter: ['class'] });
})();
