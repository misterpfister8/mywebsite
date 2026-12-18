// Shared local project index. Resolve paths relative to this script, including on 404s.
(() => {
  'use strict';
  const toggle = document.querySelector('[data-theme-toggle]');
  if (!toggle || !window.HTMLDialogElement) return;
  const en = document.documentElement.lang.startsWith('en');
  const t = (de, english) => en ? english : de;
  const root = new URL('../', document.currentScript.src);
  const home = en ? 'en/' : './';
  const pages = [
    ['sechserrechner/', t('Notenrechner', 'Grade calculator · DE'), 'schnitt durchschnitt zielnote simulation average'],
    ['sechserrechner/#points-title', t('Punkte in Noten umrechnen', 'Points to grades · DE'), 'prüfung notenskala'],
    ['sleepcalculator/', t('Schlafrechner', 'Sleep calculator · DE'), 'bettzeit aufstehen wake bedtime'],
    [home + 'wisperpfister/', 'Wisperpfister', 'diktieren sprache text dictation mac iphone'],
    [home + 'spielchischte/', 'Spielchischte', 'spiele games puzzle iphone ipad schach'],
    ['https://misterpfister.net/baseline-tennis/', 'Baseline · Tennis', 'spiel browser game turnier match sport online'],
    ['https://misterpfister.net/baseline-tennis/#tischtennis', t('Baseline · Tischtennis', 'Baseline · Table tennis'), 'tischtennis table tennis ping pong ping-pong pingpong spiel sport game online'],
    [home + '#focus', t('Fokusmodus', 'Focus mode'), 'timer lernen study pomodoro'],
    [home + '#labor', t('Interaktives Labor', 'Interactive lab'), 'webgl glas 3d demo'],
    [home + '#format-demo', 'SpasstoCSV', 'passwort export bitwarden passwords json'],
    [home + 'wisperpfister/' + t('datenschutz/', 'privacy/'), t('Datenschutz · Wisperpfister', 'Privacy · Wisperpfister'), 'privacy datenschutz'],
    [home + 'spielchischte/' + t('datenschutz/', 'privacy/'), t('Datenschutz · Spielchischte', 'Privacy · Spielchischte'), 'privacy datenschutz'],
    [home + t('#hintergrund', '#about'), t('Über mich', 'About me'), 'kilian pfister github'],
    [home, t('Startseite', 'Home'), 'misterpfister'],
  ];
  const title = t('Schnellsuche', 'Quick search');
  const trigger = document.createElement('button');
  trigger.className = 'find-trigger';
  trigger.type = 'button';
  trigger.title = title + ' (⌘ K / Ctrl K)';
  trigger.setAttribute('aria-label', title);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-keyshortcuts', 'Meta+k Control+k');
  trigger.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
  toggle.before(trigger);
  const dialog = document.createElement('dialog');
  dialog.className = 'finder';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<div><input autofocus type="search" aria-label="${title}" placeholder="${t('Werkzeuge und Apps suchen …', 'Find tools and apps …')}"><button type="button" aria-label="${t('Schliessen','Close')}">×</button></div><nav aria-label="${title}"></nav><p role="status" hidden>${t('Keine Treffer. Versuche «Noten» oder «Schlaf».','No results. Try “grades” or “sleep”.')}</p>`;
  document.body.append(dialog);
  const input = dialog.querySelector('input');
  const list = dialog.querySelector('nav');
  const normalize = text => text.toLowerCase().replace(/([aou])e/g, '$1').normalize('NFD').replace(/\p{M}/gu, '');
  function search() {
    const words = normalize(input.value.trim()).split(/\s+/);
    list.replaceChildren();
    for (const [path, label, keywords] of pages) {
      if (!words.every(word => normalize(label + ' ' + keywords).includes(word))) continue;
      const link = document.createElement('a');
      link.href = new URL(path, root);
      link.textContent = label;
      list.append(link);
    }
    dialog.querySelector('p').hidden = !!list.childElementCount;
  }
  function open() {
    input.value = '';
    search();
    dialog.showModal();
    input.focus();
    dialog.scrollTop = 0;
  }
  trigger.addEventListener('click', open);
  input.addEventListener('input', search);
  dialog.addEventListener('click', e => {
    if (e.target === dialog || e.target.closest('a,button')) dialog.close();
  });
  dialog.addEventListener('keydown', e => {
    // Search inputs in Chrome otherwise consume Escape just to clear the query.
    if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault();
      dialog.close();
      return;
    }
    if (e.key === 'Enter' && e.target === input && !e.isComposing) list.firstElementChild?.click();
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const items = [input, ...list.children];
    const i = items.indexOf(e.target);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  });
  document.addEventListener('keydown', e => {
    if (document.querySelector('#focus[open],#cinema[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      if (!e.repeat) dialog.open ? dialog.close() : open();
    }
  });
})();
