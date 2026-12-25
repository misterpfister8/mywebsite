/* Theme: set synchronously in <head>, persist the choice, reveal the new palette as a circle
   from the toggle (View Transitions) and announce it via the `themechange` event. */
(() => {
  'use strict';
  const root = document.documentElement;
  const storageKey = 'misterpfister-theme';
  const themeColors = { dark: '#101E31', light: '#FAF6EB' };
  // Keyed by the theme the button switches to: sun means "go light", moon means "go dark".
  const themeIcons = {
    light: '<circle cx="12" cy="12" r="4.1"/><path d="M12 2.5v2.4M12 19.1v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.5 12h2.4M19.1 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7"/>',
    dark: '<path d="M20 13a8.1 8.1 0 0 1-9-9 8.5 8.5 0 1 0 9 9Z"/>',
  };

  root.classList.add('js');
  addEventListener('pointerdown', e => root.setAttribute('data-by-hand', ''), { capture: true, passive: true });
  addEventListener('keydown', e => { if (/^(Tab|Arrow|Escape|Home|End|Page)/.test(e.key)) root.removeAttribute('data-by-hand'); }, true);
  const system = matchMedia('(prefers-color-scheme: light)');
  function chosen() {
    let stored = null;
    try { stored = localStorage.getItem(storageKey); } catch { /* follow the system */ }
    return stored === 'light' || stored === 'dark' ? stored : system.matches ? 'light' : 'dark';
  }
  root.dataset.theme = chosen();
  // Only the script knows which print the hero will show: theme, last landscape, phone crop.
  const prints = document.currentScript.dataset.prints;
  // Where the landscape can be rendered live, the first screen stays for a moment while the camera flies in.
  if (prints && typeof OffscreenCanvas === 'function' && !navigator.connection?.saveData && new URLSearchParams(location.search).get('gl') !== 'off') root.classList.add('voyage');
  if (prints && CSS.supports('background-image', 'image-set(url("a.avif") type("image/avif"))')) {
    let view = 'flight';
    try { view = sessionStorage.getItem('mp.view.v1') || view; } catch { /* the first one */ }
    const hour = root.dataset.theme === 'light' ? 'day' : 'night', phone = matchMedia('(max-width: 680px)').matches;
    const picture = (file) => new Promise((done) => {
      const link = document.createElement('link');
      Object.assign(link, { rel: 'preload', as: 'image', type: 'image/avif', fetchPriority: 'high', href: prints + file, onload: done, onerror: done });
      document.head.append(link);
    });
    // The scene appears together with its picture, never a balloon over bare paper.
    const arrived = () => root.classList.remove('print-due');
    root.classList.add('print-due');
    setTimeout(arrived, 2500);
    const placed = view === 'flight' || new Promise((done) => document.addEventListener('DOMContentLoaded', done)); // the HTML holds the first scene, panorama.js puts the chosen one there
    Promise.all([placed, picture(`${view === 'rail' ? '' : `${view}-`}${hour}${phone ? '-m' : ''}.avif`), view === 'flight' && picture(`balloon-${hour}.avif?v=flug-2`)]).then(arrived);
  }

  const current = () => (root.dataset.theme === 'light' ? 'light' : 'dark');
  const syncMeta = () => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = room || themeColors[current()];
  };
  let room = ''; // the wall of the dark room below the header of a narrow window (panorama.js)
  syncMeta();

  function syncControls() {
    const next = current() === 'light' ? 'dark' : 'light';
    const en = root.lang.startsWith('en');
    const label = en ? `Use ${next} theme` : next === 'light' ? 'Helles Farbschema verwenden' : 'Dunkles Farbschema verwenden';
    syncMeta();
    document.querySelectorAll('[data-theme-toggle], [data-sky], .day-switch').forEach((button) => {
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
      const text = button.querySelector('[data-theme-label]');
      if (text) text.textContent = en ? (next === 'light' ? 'Light' : 'Dark') : next === 'light' ? 'Hell' : 'Dunkel';
      const icon = button.querySelector('[data-theme-icon]');
      if (icon) icon.innerHTML = themeIcons[next];
    });
  }

  // Sets the theme, persists it, syncs the controls, then dispatches `themechange` synchronously.
  function apply(theme, save = true) {
    root.classList.add('changing-theme'); // palette switches at once, no per-element cross-fades
    root.dataset.theme = theme;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('changing-theme')));
    if (save) try { localStorage.setItem(storageKey, theme); } catch { /* still applies for this page view */ }
    syncControls();
    document.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
  }

  let running = null, pending = null, sequence = 0;
  // The new palette opens as a circle from x, y. After four fifths of its time it is 1 % short of its end, which is a little beyond the
  // farthest corner: there it is over, and the page and the status bar of an iPhone need not wait for the rest.
  async function flip(x, y, ms = 640) {
    // A second click while the circle runs ends it and flips from the pending theme.
    const next = (pending || current()) === 'light' ? 'dark' : 'light';
    const id = ++sequence;
    if (running || typeof document.startViewTransition !== 'function'
      || matchMedia('(prefers-reduced-motion: reduce)').matches || document.visibilityState !== 'visible') {
      running?.skipTransition();
      pending = null;
      apply(next);
      return;
    }
    pending = next;
    const waits = [];
    document.dispatchEvent(new CustomEvent('themeprepare', { detail: { theme: next, wait: (promise) => waits.push(promise) } }));
    if (waits.length) {
      await Promise.race([Promise.allSettled(waits), new Promise((done) => { setTimeout(done, 500); })]);
      if (id !== sequence) return;
    }
    const w = innerWidth, h = innerHeight;
    root.style.setProperty('--vt-x', `${Math.round(x)}px`);
    root.style.setProperty('--vt-y', `${Math.round(y)}px`);
    root.style.setProperty('--vt-r', `${Math.ceil(1.01 * Math.hypot(Math.max(x, w - x), Math.max(y, h - y)))}px`);
    root.style.setProperty('--vt-t', `${ms}ms`);
    root.classList.add('theme-vt');
    let vt;
    try {
      vt = document.startViewTransition(() => {
        if (id !== sequence) return;
        pending = null;
        apply(next);
      });
    } catch {
      pending = null;
      root.classList.remove('theme-vt');
      apply(next);
      return;
    }
    vt.ready.then(() => { setTimeout(() => vt.skipTransition(), ms * .8); }, () => {}); // a skipped circle rejects `ready`; expected
    running = vt;
    // The snapshot lies above the page and swallows clicks: end it and hand the click on.
    const forward = (event) => {
      if (event.target !== root) return;
      const { clientX, clientY } = event;
      const pass = () => document.elementFromPoint(clientX, clientY)?.closest('a[href],button')?.click();
      vt.finished.then(pass, pass);
      vt.skipTransition();
    };
    addEventListener('click', forward, true);
    const done = () => {
      removeEventListener('click', forward, true);
      if (running === vt) running = null;
      root.classList.remove('theme-vt');
    };
    vt.finished.then(done, done);
  }
  // iOS Safari colours its status bar like the topmost opaque layer fixed to the upper edge, or else like the ground of the page. It looks
  // again only when such a layer comes or goes, and finds none during a view transition. So a strip nobody sees (.bar) comes once one is
  // over, or a change of colours without one. Near the end, where the ground is the evening (html.at-end), and in a dark room it stays.
  // The same strip in a new colour would not count: every change brings a new one, and the old one goes a moment later. A dialog brings its own.
  // While the header's dark pane fades out behind a room, the strip shows the paper: Safari would keep the shade halfway.
  let phase = '', strip = null, fading = 0;
  function tintBar() {
    const own = document.querySelector('dialog[open] > .bar:not(.foot)'), old = strip;
    strip = null;
    if (phase && phase !== 'at-end') { old?.remove(); return; }
    setTimeout(() => old?.remove(), 120);
    own?.parentNode.append(own);
    const next = strip = document.createElement('i');
    next.className = 'bar';
    if (room || fading) next.style.cssText = `height:24px;background:${room || 'var(--bg)'}`;
    document.body.append(next);
    if (phase !== 'at-end' && !room && !fading) setTimeout(() => { next.remove(); if (strip === next) strip = null; }, 120);
  }
  const iOS = typeof navigator.standalone === 'boolean';
  if (iOS) new MutationObserver(() => {
    const now = ['at-end', 'changing-theme', 'theme-vt', 'look-vt', 'vt-arrival'].filter((name) => root.classList.contains(name)).join();
    if (now !== phase) { phase = now; tintBar(); }
  }).observe(root, { attributeFilter: ['class'] });
  if (iOS) matchMedia('(orientation: portrait)').addEventListener('change', () => { setTimeout(tintBar, 450); }); // a turn makes Safari forget the colour
  document.addEventListener('roomchange', ({ detail }) => {
    room = detail;
    syncMeta();
    if (!iOS) return;
    clearTimeout(fading);
    fading = room ? 0 : setTimeout(() => { fading = 0; tintBar(); }, 500);
    tintBar();
  });
  function toggle(event) {
    // The start scene may take over: its sun sets first and the new palette opens from there.
    if (event.currentTarget.matches('[data-theme-toggle]') && !document.dispatchEvent(new CustomEvent('themeask', { cancelable: true }))) return;
    const r = event.currentTarget.getBoundingClientRect();
    flip(r.left + r.width / 2, r.top + r.height / 2);
  }
  document.addEventListener('themeflip', ({ detail }) => { flip(detail.x, detail.y, 820); });

  // Other tabs, the back button and the system may change the theme behind this page's back.
  function follow() {
    const theme = chosen();
    if (theme !== current()) apply(theme, false);
  }
  addEventListener('storage', (event) => { if (event.key === storageKey || event.key === null) follow(); });
  addEventListener('pageshow', (event) => { if (event.persisted) follow(); });
  system.addEventListener('change', follow);

  // A thumb that scrolls across a slider presses it first. Put the value back once the browser takes the gesture.
  let slider = null, value;
  addEventListener('pointerdown', (event) => {
    slider = event.pointerType === 'touch' && event.target.type === 'range' ? event.target : null;
    value = slider?.value;
  }, true);
  addEventListener('pointercancel', () => {
    if (slider && slider.value !== value) {
      slider.value = value;
      for (const type of ['input', 'change']) slider.dispatchEvent(new Event(type, { bubbles: true }));
    }
    slider = null;
  }, true);

  // Paper is light. Only the palette changes for it: nothing is stored, and no `themechange` is sent.
  let screenTheme = null;
  addEventListener('beforeprint', () => { screenTheme ??= current(); root.classList.add('changing-theme'); root.dataset.theme = 'light'; });
  addEventListener('afterprint', () => {
    if (screenTheme) root.dataset.theme = screenTheme;
    screenTheme = null;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('changing-theme')));
  });

  function init() {
    syncControls();
    document.querySelectorAll('[data-theme-toggle], [data-sky], .day-switch').forEach((button) => button.addEventListener('click', toggle));
    root.classList.add('theme-enabled');
  }
  if (document.readyState === 'loading') document.addEventListener('readystatechange', init, { once: true }); // the page is parsed; DOMContentLoaded would wait for every script
  else init();
})();
