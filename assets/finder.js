/* Nothing typed on this site may leave the device: from here on the browser itself refuses every request to another server,
   whatever a script tries. In the markup the same tag would keep Chromium from loading ahead and delay the first paint by a
   round trip. eval stays open for the browser tests, these rules bind it as well. */
document.head.append(Object.assign(document.createElement('meta'), {
  httpEquiv: 'Content-Security-Policy',
  content: "default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; manifest-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'",
}));

/* Quick search: a local index of this site. What is typed here is neither sent nor stored. */
(() => {
  'use strict';
  const toggle = document.querySelector('[data-theme-toggle]');
  if (!toggle || !window.HTMLDialogElement) return;
  const html = document.documentElement, en = html.lang.startsWith('en');
  const t = (de, english) => en ? english : de;
  const root = new URL('../', document.currentScript.src); // also right on a 404
  const home = en ? 'en/' : './', baseline = 'https://misterpfister.net/baseline-tennis/';
  const twin = document.querySelector('.lang-link')?.href || (en ? './' : 'en/');

  const icons = {
    gauge: '<path d="M6.3 17.7a8 8 0 1 1 11.4 0M12 12l5.2.4"/><circle cx="12" cy="12" r="1.2"/>',
    line: '<path d="M5 4v15h15M8.5 15.5 16 8"/><circle cx="17.6" cy="6.4" r="1.9"/>',
    dial: '<circle cx="12" cy="12" r="8.5"/><path stroke-width="3" d="M9.8 3.8a8.5 8.5 0 0 1 10.4 10.4"/><path d="M15.2 12.6a3.1 3.1 0 0 1-3.8-3.8 3.4 3.4 0 1 0 3.8 3.8Z"/>',
    timer: '<circle cx="12" cy="14" r="7.5"/><path d="M10 2.5h4M12 6.5v-4M18 8l1.6-1.6M12 10.2V14l2 1.2"/>',
    cube: '<path d="M12 3.5 19.4 7.8v8.4L12 20.5l-7.4-4.3V7.8ZM4.6 7.8 12 12l7.4-4.2M12 12v8.5"/>',
    wave: '<path d="M4 10.5v3M8 7v10M12 3.5v17M16 8v8M20 10.5v3"/>',
    board: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M9.3 4v16M14.7 4v10.7M4 9.3h16M4 14.7h10.7"/>',
    racket: '<ellipse cx="14.5" cy="8.5" rx="4.7" ry="6" transform="rotate(42 14.5 8.5)"/><path d="m10.3 13.3-6 6.7M11.5 8l5.5 5M14.3 4.7l4 4"/>',
    bat: '<g transform="rotate(45 12 12)"><path d="M7.4 12.6h9.2M10.2 15v5.5a1.8 1.8 0 0 0 3.6 0V15a6.4 6.4 0 1 0-3.6 0Z"/></g><circle cx="19" cy="18.5" r="1.7"/>',
    peak: '<path d="M2.5 19.5 9 8l4.2 7.3 2.3-3.6 6 7.8ZM7.3 11l1.7 1.3 1.5-1.5"/><circle cx="17" cy="6" r="2"/>',
    sliders: '<path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20"/><circle cx="15" cy="7.5" r="2.5"/><circle cx="9" cy="16.5" r="2.5"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.7-4 3.6-6 7.5-6s6.8 2 7.5 6"/>',
    code: '<path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  };
  const svg = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

  // Path, icon, colour, name, note and further words. The word that matches replaces the note.
  const german = 'In German';
  const policy = 'Privacy policy, Datenschutzerklärung';
  const app = 'App, Apps, App Store, iPhone, iPad, Support, Kontakt, Contact, E-Mail, Email, Mail';
  const game = 'Browserspiel, Browser game, Spiel, Game, Sport, Match, Online';
  const index = [
    [t('Werkzeuge', 'Tools'), [
      ['sechserrechner/', 'gauge', 'grade', t('Notenrechner', 'Grade calculator'), t('Schnitt und Zielnote', german),
        'Notenrechner, Noten berechnen, Schnitt, Notenschnitt, Durchschnitt, Zielnote, Simulation, Was-wäre-wenn, Fächer, Schule, Schweiz, Grade calculator, Calculate grades, Average, Target grade, What-if, Marks, School, Swiss'],
      ['sechserrechner/#points-title', 'line', 'grade', t('Punkte in Noten umrechnen', 'Points to grades'), t('Prüfungspunkte', german),
        'Punkte, Prüfung, Notenskala, Wunschnote, Points, Score, Exam, Test'],
      ['sleepcalculator/', 'dial', 'sleep', t('Schlafrechner', 'Sleep calculator'), t('Bett- und Aufstehzeit', german),
        'Schlafrechner, Schlaf planen, Bettzeit, Schlafenszeit, Aufstehen, Aufstehzeit, Einschlafen, Wecker, Sleep calculator, Plan your sleep, Bedtime, Wake up, Alarm'],
      [home + '#focus', 'timer', '', t('Fokusmodus', 'Focus mode'), 'Timer', 'Fokus, Focus, Lernen, Study, Pomodoro'],
      [home + '#format-demo', 'cube', 'data', 'SpasstoCSV', t('Passwörter umziehen', 'Move your passwords'),
        'Passwort, Passwortmanager, Password manager, Samsung Pass, Bitwarden, Proton, Chrome, Export, CSV, JSON, Python'],
    ]],
    ['Apps', [
      [home + 'wisperpfister/', 'wave', 'wisper', 'Wisperpfister', t('Diktier-App, demnächst', 'Dictation, coming soon'),
        app + ', Mac, Diktat, Diktieren, Spracherkennung, Sprache, Text, Mikrofon, Tastatur, Flüstern, Whispering, Dictation, Dictate, Transcribe, Speech, Voice, Microphone, Keyboard, Typing'],
      [home + 'spielchischte/', 'board', 'kiste', 'Spielchischte', t('21 Spiele, demnächst', '21 games, coming soon'),
        app + ', Spiele, Games, Brettspiele, Board games, Schach, Chess, Mühle, Nine men’s morris, Vier in einer Reihe, Four in a row, Tic-Tac-Toe, '
        + 'Schiffe versenken, Battleship, Würfel, Dice, Zehntausend, Ten thousand, Eile mit Weile, Ludo, Meiern, Mia, Billard, Pool, Minigolf, Mini golf, '
        + 'Darts, Air-Hockey, Curling, Schnippbrett, Shuffleboard, Carrom, Kopfsport, Brain training, 15-Puzzle, Solitär, Peg solitaire, Stirnzettel, '
        + 'Hochstapler, Pfisterkiste'],
      [baseline, 'racket', 'game', 'Baseline · Tennis', t('Browserspiel', 'Game in German'), game + ', Turnier, Tournament'],
      [baseline + '#tischtennis', 'bat', 'game', t('Baseline · Tischtennis', 'Baseline · Table tennis'), t('Browserspiel', 'Game in German'),
        game + ', Tischtennis, Table tennis, Ping-Pong, Pingpong'],
    ]],
    [t('Seiten', 'Pages'), [
      [home, 'peak', '', t('Startseite', 'Home'), t('Werkzeuge und Projekte', 'Tools and projects'), 'misterpfister, Werkplatz, Workshop, Home'],
      [home + '#labor', 'sliders', 'data', t('Interaktives Labor', 'Interactive lab'), t('Was wäre, wenn?', 'What if?'), 'Labor, Lab, Glas, Glass, WebGL, 3D, Demo'],
      [home + t('#hintergrund', '#about'), 'person', '', t('Über mich', 'About me'), 'Kilian Pfister', 'System Engineering, Automatisierung, Automation, About'],
      [home + 'wisperpfister/' + t('datenschutz/', 'privacy/'), 'lock', '', t('Datenschutz · Wisperpfister', 'Privacy · Wisperpfister'), '', policy],
      [home + 'spielchischte/' + t('datenschutz/', 'privacy/'), 'lock', '', t('Datenschutz · Spielchischte', 'Privacy · Spielchischte'), '', policy],
      ['https://github.com/misterpfister8', 'code', '', 'GitHub', 'misterpfister8', 'Code, Open Source, Quellcode, Source code'],
      [twin, t('EN', 'DE'), '', t('English', 'Deutsch'), t('Switch language', 'Sprache wechseln'), 'Language, Sprache, English, Englisch, German, Deutsch'],
    ]],
  ];

  // Letters and digits only, umlauts and accents folded: "ü", "ue" and "u" are the same, everything else is a gap.
  const fold = (text) => text.toLowerCase().replace(/([aou])e/g, '$1').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, ' ');
  const begins = (text, word) => ` ${text}`.indexOf(` ${word}`);
  const make = (tag, className, ...content) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...content);
    return el;
  };
  // Text with the letters that belong to one of the words marked.
  function paint(el, text, words) {
    const flat = fold(text), hits = words.map((word) => [begins(flat, word) < 0 ? flat.indexOf(word) : begins(flat, word), word.length]).filter(([at]) => at >= 0);
    el.replaceChildren();
    for (let i = 0, last = null; i < text.length; i++) {
      const at = fold(text.slice(0, i + 1)).length - 1, lit = hits.some(([from, length]) => at >= from && at < from + length);
      if (!last || lit !== (last.nodeName === 'MARK')) el.append(last = lit ? make('mark') : new Text());
      last.textContent += text[i];
    }
  }

  const title = t('Schnellsuche', 'Quick search'), close = t('Schliessen', 'Close');
  const trigger = make('button', 'find-trigger');
  trigger.type = 'button';
  trigger.title = `${title} (⌘ K, Ctrl K ${t('oder', 'or')} /)`;
  trigger.setAttribute('aria-label', title);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-keyshortcuts', 'Meta+K Control+K /');
  trigger.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
  toggle.before(trigger);

  const dialog = make('dialog', 'finder'), bar = make('i', 'bar');
  let input, list, sheet, status, tips, groups, rows = [], at = 0, spoken, pressed, stood = 0;

  function build() {
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = `<div class="finder-ticket">
      <div class="finder-head">${svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>')}
        <input type="search" autofocus autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="${title}" placeholder="${t('Wohin?', 'Where to?')}">
        <button type="button" class="finder-close" aria-label="${close} (Esc)"><kbd>esc</kbd><span>${close}</span></button></div>
      <nav aria-label="${t('Treffer', 'Results')}"><div class="finder-sheet"></div></nav>
      <div class="finder-empty"><p role="status"></p><div class="finder-tips">${[t('Noten', 'grades'), t('Schlaf', 'sleep')].map((word) => `<button type="button" class="chip">${word}</button>`).join('')}</div></div>
      <div class="finder-stub" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd>${t('wählen', 'choose')}</span><span><kbd>↵</kbd>${t('öffnen', 'open')}</span></div></div>`;
    [input, list, sheet, status, tips] = ['input', 'nav', '.finder-sheet', 'p', '.finder-tips'].map((part) => dialog.querySelector(part));
    groups = index.map(([name, entries], g) => {
      const label = make('span', 'finder-group', name), group = make('div', '', label);
      label.id = `finder-group-${g}`;
      group.setAttribute('role', 'group');
      group.setAttribute('aria-labelledby', label.id);
      return { group, label, entries: entries.map(([path, icon, tone, name, note, words]) => {
        const url = new URL(path, root), row = make('a'), tile = make('span', 'finder-tile'), external = url.hostname === 'github.com';
        row.href = url;
        row.dataset.tone = tone;
        tile.innerHTML = icons[icon] ? svg(icons[icon]) : icon;
        tile.setAttribute('aria-hidden', 'true');
        row.append(tile, make('span', 'finder-text', make('span', 'finder-name'), make('span', 'finder-note')));
        row.insertAdjacentHTML('beforeend', svg(external ? '<path d="M6 18 18 6M8 6h10v10"/>' : '<path d="M5 12h14M13 6l6 6-6 6"/>'));
        if (external) Object.assign(row, { target: '_blank', rel: 'noopener noreferrer' });
        if (path === twin) row.lang = t('en', 'de');
        if (url.origin === location.origin && url.pathname === location.pathname && !url.hash) row.setAttribute('aria-current', 'page');
        return { row, name, note, phrases: [note, ...words.split(', ')], flat: fold(name), all: fold(`${name}, ${note}, ${words}`) };
      }) };
    });
    input.addEventListener('input', search);
    for (const type of ['focusin', 'pointermove', 'pointerdown']) list.addEventListener(type, pick);
    dialog.addEventListener('keydown', steer);
    dialog.addEventListener('pointerdown', (e) => { pressed = e.target; });
    dialog.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      const row = e.target.closest('a'), tip = e.target.closest('.chip');
      if (row?.matches('[aria-current]')) e.preventDefault();
      if (tip) { input.value = tip.textContent; search(); input.focus(); }
      else if (row || e.target.closest('button') || (e.target === dialog && pressed === dialog)) dialog.close();
    });
    dialog.addEventListener('close', () => {
      clearTimeout(spoken);
      for (const type of ['resize', 'scroll']) visualViewport?.removeEventListener(type, fit);
      bar.remove();
    });
    document.body.append(dialog);
  }

  // Name begins with the query: 2. Every word begins a word of the name or the index: 1. Somewhere in the name: 0.
  function search() {
    const query = fold(input.value).trim(), words = query.split(/\s+/).filter(Boolean), text = input.value.trim();
    const found = groups.map(({ group, label, entries }) => {
      const hits = entries.map((entry) => ({ entry, rank: entry.flat.startsWith(query) ? 2 : words.every((w) => begins(entry.all, w) >= 0) ? 1
        : words.every((w) => begins(entry.all, w) >= 0 || entry.flat.includes(w)) ? 0 : -1 })).filter(({ rank }) => rank >= 0 && (query || !text));
      hits.sort((a, b) => b.rank - a.rank);
      group.replaceChildren(label, ...hits.map(({ entry }) => entry.row));
      return { group, hits, best: hits[0]?.rank ?? -1 };
    }).filter(({ hits }) => hits.length).sort((a, b) => b.best - a.best);
    sheet.replaceChildren(...found.map(({ group }) => group));
    const hits = found.flatMap((group) => group.hits);
    rows = hits.map(({ entry }) => entry.row);
    for (const { entry: { row, name, note, flat, phrases } } of hits) {
      const reason = words.find((word) => !flat.includes(word)), phrase = reason && phrases.find((text) => begins(fold(text), reason) >= 0);
      const [label, aside] = row.children[1].children;
      paint(label, name, words);
      paint(aside, phrase || note, phrase ? words : []);
    }
    list.style.height = `${sheet.offsetHeight}px`;
    list.scrollTop = 0;
    if (rows.length) choose(0);
    // The region stays in the page, only its text changes; a running count would interrupt the typing.
    clearTimeout(spoken);
    status.className = rows.length ? 'sr-only' : '';
    tips.hidden = !!rows.length;
    const say = (message) => { status.textContent = message; };
    if (rows.length) spoken = setTimeout(say, text ? 300 : 0, !text ? '' : t(`${rows.length} Treffer, zuerst ${hits[0].entry.name}`, `${rows.length} result${rows.length > 1 ? 's' : ''}, first ${hits[0].entry.name}`));
    else say(t(`Kein Treffer für «${text}». Versuche es mit:`, `No results for “${text}”. Try:`));
  }

  function choose(i) {
    const row = rows[at = i];
    rows.forEach((other) => other.classList.toggle('on', other === row));
    list.dataset.tone = row.dataset.tone;
    list.style.setProperty('--y', `${row.offsetTop}px`);
    list.style.setProperty('--h', `${row.offsetHeight}px`);
  }
  function pick(e) {
    // Safari reports a resting pointer as moving when the list scrolls beneath it.
    if (e.type === 'pointermove' && !e.movementX && !e.movementY) return;
    const i = rows.indexOf(e.target.closest('a'));
    if (i >= 0 && i !== at) choose(i);
  }
  function steer(e) {
    if (e.isComposing) return;
    const typing = e.target === input, last = rows.length - 1;
    if (e.key === 'Escape') { // a search field would only clear itself
      e.preventDefault();
      dialog.close();
    } else if (e.key === 'Enter' && typing) {
      e.preventDefault();
      rows[at]?.click();
    } else if (e.key === 'ArrowUp' && !typing && at === 0) {
      e.preventDefault();
      input.focus();
    } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) && rows.length && !(typing && input.value && e.key.length < 5)) {
      e.preventDefault();
      const next = rows[{ ArrowUp: at ? at - 1 : last, ArrowDown: at < last ? at + 1 : 0, Home: 0, End: last }[e.key]];
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest' });
    } else if (!typing && (e.key === 'Backspace' || (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey))) input.focus();
  }

  // Phones shrink only the visual viewport when the keyboard comes up.
  function fit() {
    if (visualViewport.height < 90) return; // for a moment Safari reports less than nothing
    dialog.style.setProperty('--top', `${visualViewport.offsetTop}px`);
    dialog.style.setProperty('--room', `${visualViewport.height}px`);
    if (rows.length) list.style.height = `${sheet.offsetHeight}px`;
  }
  function open() {
    if (!input) build();
    if (window.visualViewport) {
      fit();
      for (const type of ['resize', 'scroll']) visualViewport.addEventListener(type, fit);
    }
    html.style.setProperty('--bar', `${innerWidth - html.clientWidth}px`); // the page behind stays put while its scrollbar is gone
    input.value = '';
    stood = scrollY;
    // The keyboard of an iPhone measures the field the moment that has the focus: it shall find it in its place, not on the way there.
    const phone = typeof navigator.standalone === 'boolean';
    if (phone) dialog.style.transition = 'none';
    dialog.showModal();
    // The ticket comes out of the button and goes back into it
    const from = trigger.getBoundingClientRect();
    dialog.style.setProperty('--from', `${from.x + from.width / 2 - dialog.offsetLeft}px ${from.y + from.height / 2 - dialog.offsetTop}px`);
    search();
    input.focus();
    if (!phone) return;
    dialog.offsetWidth;
    dialog.style.transition = '';
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.animate({ opacity: [0, 1] }, 100);
      dialog.animate({ transform: ['scale(.12) rotate(5deg)', 'none'] }, { duration: 260, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    // The clock stands on the dimmed header (theme.js, .bar), once the ticket lies still: until then a layer inside it has no fixed place.
    const header = document.querySelector('.site-header'), ground = header.matches('.in-room') ? header.style.getPropertyValue('--room-wall') : getComputedStyle(header).backgroundColor;
    bar.style.background = `color-mix(in srgb, #04101c 58%, ${/rgba|\//.test(ground) ? 'var(--bg)' : ground})`;
    Promise.allSettled(dialog.getAnimations().map((motion) => motion.finished)).then(() => { if (dialog.open) dialog.append(bar); });
  }
  // An iPhone pushes the page behind along while its keyboard comes up. The search never moves, so the page need not either.
  addEventListener('scroll', () => { if (dialog.open && scrollY !== stood) scrollTo({ top: stood, behavior: 'instant' }); }, { passive: true });
  trigger.addEventListener('click', () => {
    trigger.focus(); // Safari leaves a clicked button without focus, so nothing would get it back
    open();
  });
  document.addEventListener('keydown', (e) => {
    const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !dialog.open && !e.target.closest?.('input,select,textarea,[contenteditable]');
    if (!slash && !(e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey)) return;
    if (document.querySelector('dialog[open]:not(.finder)')) return;
    e.preventDefault();
    if (!e.repeat) dialog.open ? dialog.close() : open();
  });
})();
