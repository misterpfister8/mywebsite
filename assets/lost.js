/* 404: picks the language before the first paint and puts the requested address on the departure board. */
(() => {
  'use strict';
  const root = document.documentElement, { pathname } = location;
  // Everything below /en/ is English; elsewhere the first language of the browser that this site speaks decides.
  const spoken = navigator.languages?.map((tag) => tag.slice(0, 2)).find((tag) => tag === 'de' || tag === 'en');
  const en = pathname.startsWith('/en/') || spoken === 'en';
  if (en) {
    root.lang = 'en';
    document.title = 'Page not found · misterpfister.net';
  }

  // Plain characters only: decoded where that works, nothing invisible, and the middle gives way when it gets long.
  let asked = pathname;
  try { asked = decodeURIComponent(pathname); } catch { /* not UTF-8: stays as it came */ }
  asked = [...asked.normalize('NFC').replace(/\p{C}/gu, '').replace(/\p{Z}+/gu, ' ')];
  const shorten = (room) => asked.length <= room ? asked : [...asked.slice(0, Math.ceil(room * .4)), '…', ...asked.slice(1 - Math.floor(room * .6))];

  const GAP = 3, FLIP = 62; // px between the flaps, ms per turn
  const DRUM = ' abcdefghijklmnopqrstuvwxyz0123456789-./';

  /* A split-flap display. Every cell turns through the letters before its own and stops there, like the real thing. */
  function board(canvas, notice, landed) {
    const pen = canvas.getContext('2d'), style = getComputedStyle(canvas);
    let cells, tiles, wide, high, half, dense, size, turning, start = 0;

    // One pair of flaps with its letter. The light falls from above, so each half is brighter along its upper edge.
    function tile(letter, hot) {
      const key = letter + hot;
      if (tiles.has(key)) return tiles.get(key);
      const art = Object.assign(document.createElement('canvas'), { width: wide, height: high }), ink = art.getContext('2d'), soft = 3 * dense;
      tiles.set(key, art);
      for (const [y, from, to, corners] of [[0, '#2c4560', '#22384f', [soft, soft, 0, 0]], [half, '#1c3047', '#253c55', [0, 0, soft, soft]]]) {
        const sheen = ink.createLinearGradient(0, y, 0, y + half);
        sheen.addColorStop(0, from);
        sheen.addColorStop(1, to);
        ink.fillStyle = sheen;
        ink.beginPath();
        if (ink.roundRect) ink.roundRect(0, y, wide, half, corners); else ink.rect(0, y, wide, half);
        ink.fill();
      }
      ink.fillStyle = hot ? '#ffa288' : '#fbf6ea';
      ink.font = `600 ${high * .6}px ${style.fontFamily}`;
      ink.textAlign = 'center';
      ink.fillText(letter, wide / 2, high * .71, wide * .94);
      const slit = Math.max(1, Math.round(high / 46)), pin = Math.round(high / 24);
      ink.fillStyle = '#0a1626'; // the slit between the halves, and the axle on both sides
      ink.fillRect(0, half - slit / 2, wide, slit);
      for (const x of [0, wide - pin]) ink.fillRect(x, half - 1.5 * pin, pin, 3 * pin);
      return art;
    }

    function draw(cell, now) {
      const { x, y, turns, hot } = cell, age = Math.max(0, (now - start - cell.delay) / FLIP), turn = Math.min(Math.floor(age), turns.length - 1);
      const from = tile(turns[turn - 1] ?? ' ', hot), to = tile(turns[turn], hot), over = age - turns.length;
      pen.clearRect(x - dense, y, wide + 2 * dense, high);
      pen.drawImage(to, x, y);
      cell.done = over > 3;
      if (cell.done) return;
      // A flap falls faster and faster; the last one rebounds a little when it lands.
      const angle = Math.PI * (over < 0 ? (age - turn) ** 2 : 1 - .09 * Math.max(0, Math.sin(over * 2.2)) * Math.exp(-over * 1.6));
      const lean = Math.cos(angle), lift = Math.sin(angle), deep = half * Math.abs(lean), near = 1.5 * dense * lift;
      const shade = (colour, top, height) => { pen.fillStyle = colour; pen.fillRect(x, top, wide, height); };
      pen.drawImage(from, 0, half, wide, half, x, y + half, wide, half);
      shade(`rgb(3 10 20 / ${.55 * lift})`, y + half, half);
      if (lean > 0) {
        pen.drawImage(from, 0, 0, wide, half, x - near / 2, y + half - deep, wide + near, deep);
        shade(`rgb(3 10 20 / ${.6 * (1 - lean)})`, y + half - deep, deep);
      } else {
        pen.drawImage(to, 0, half, wide, half, x - near / 2, y + half, wide + near, deep);
        shade(`rgb(255 255 255 / ${.22 * (1 + lean)})`, y + half, deep);
      }
    }

    // The stylesheet decides on one line or two and on the width of a cell. The notice stands at the end or on the second line.
    function layout() {
      const { clientWidth: w, clientHeight: h } = canvas, [lines, cell] = ['--lines', '--cell'].map((name) => parseFloat(style.getPropertyValue(name)));
      const cols = Math.max(notice.length, Math.round((w + GAP) / (cell + GAP))), pitch = (w + GAP) / cols, step = (h + GAP) / lines;
      dense = Math.min(devicePixelRatio, 3);
      canvas.width = Math.round(w * dense);
      canvas.height = Math.round(h * dense);
      wide = Math.floor((pitch - GAP) * dense);
      half = Math.floor((step - GAP) * dense / 2);
      high = 2 * half;
      tiles = new Map();
      const address = shorten(lines > 1 ? cols : cols - notice.length - 1), from = cols * lines - (lines > 1 ? cols : notice.length);
      cells = Array.from({ length: cols * lines }, (_, i) => {
        const column = i % cols, hot = i >= from, letter = (hot ? notice[i - from] : address[i]) ?? ' ';
        const run = 5 + Math.round(column / cols * 13 + Math.random() * 6), stop = DRUM.length + Math.max(0, DRUM.indexOf(letter.toLowerCase()));
        return {
          x: Math.round(column * pitch * dense), y: Math.round(Math.floor(i / cols) * step * dense), hot, delay: Math.random() * 90,
          turns: [...Array.from({ length: run }, (_, k) => DRUM[(stop - run + k) % DRUM.length]), letter],
        };
      });
    }

    function run(now) {
      for (const cell of cells) if (!cell.done) draw(cell, now);
      turning = cells.some((cell) => !cell.done);
      if (turning) requestAnimationFrame(run); else landed();
    }
    // The first size starts the board, any later one only draws it again. Forced colours show the text instead.
    new ResizeObserver(() => {
      const now = [canvas.clientWidth, canvas.clientHeight, devicePixelRatio].join();
      if (!canvas.clientWidth) landed();
      if (!canvas.clientWidth || now === size) return;
      const first = !size && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      size = now;
      layout();
      if (first) {
        turning = true;
        requestAnimationFrame((time) => { start = time + 240; run(time); });
      }
      if (turning) cells.forEach((cell) => draw(cell, 0)); else run(1e9);
    }).observe(canvas);
  }

  const $ = (part) => document.querySelector(part);
  // Parsed, but nothing deferred has run yet: the search must only find the links of this language.
  document.addEventListener('readystatechange', () => {
    document.querySelectorAll(`[data-l=${en ? 'de' : 'en'}]`).forEach((other) => other.remove());
    $('.board time').textContent = new Date().toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
    $('.asked').textContent = shorten(80).join('');
    // A half remembered address: the first line that knows one of its words is the connection.
    const words = asked.join('').toLowerCase().split(/[^\p{L}]+/u);
    const next = [...document.querySelectorAll('[data-words]')].find(({ dataset }) => dataset.words.split(' ').some((stem) => words.some((word) => word.startsWith(stem))));
    board($('.board canvas'), [...$('.halt').textContent], () => {
      if (!next) return;
      next.classList.add('next');
      next.querySelector('.via').textContent = en ? 'Your connection' : 'Dein Anschluss';
    });
  }, { once: true });
})();
