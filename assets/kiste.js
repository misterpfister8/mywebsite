/* Spielchischte: a playable 3 × 3 slide puzzle, and one look for the whole page.
   The board starts like the app icon, one move from solved. Tiles are buttons: click, drag and arrow keys all end in play().
   The game is decided at once and the picture follows. kiste-gl.js paints all boards of the page as lit objects where the
   device can; everywhere else the buttons and the CSS boards are the picture. One loop moves everything and stops when nothing moves. */
(() => {
  'use strict';
  const root = document.querySelector('[data-kiste-puzzle]');
  if (!root) return;
  const EN = document.documentElement.lang.startsWith('en');
  const n = 3, solved = [1, 2, 3, 4, 5, 6, 7, 8, 0], start = [1, 2, 3, 4, 5, 6, 7, 0, 8];
  const stage = root.querySelector('.kiste-stage'), frame = root.querySelector('.kiste-board'), well = root.querySelector('.kiste-well'), sun = root.querySelector('.kiste-sun');
  const status = root.querySelector('[data-kiste-status]'), shuffleButton = root.querySelector('[data-kiste-shuffle]');
  const tiles = [...well.querySelectorAll('[data-tile]')]; // in the order of their numbers
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const { stir = () => {}, engine = (start) => () => start(() => {}) } = globalThis.Motion || {}; // the board also stands without motion.js
  const column = (i) => i % n, row = (i) => Math.floor(i / n);
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const spring = (at, omega, damping = 1) => ({ at, v: 0, to: at, k: omega * omega, c: 2 * damping * omega });
  // Place and target in cells, speed on the way, height over the floor, the turn into a new look.
  const stonesOf = (cells) => tiles.map((el, k) => {
    const i = cells.indexOf(k + 1);
    return { x: column(i), y: row(i), tx: column(i), ty: row(i), v: 0, lift: spring(0, 34), z: 0, fall: 0, turn: null, look: '' };
  });

  /* 1. The game */
  let board = [...start], moves = 0, best = 0; // best: moves of the shortest solution, known after a shuffle
  const stones = stonesOf(start);
  const isSolved = () => board.every((v, i) => v === solved[i]);
  const say = (html) => { status.innerHTML = html; };
  const count = (k, dative) => EN ? `${k} ${k === 1 ? 'move' : 'moves'}` : `${k} ${k === 1 ? 'Zug' : dative ? 'Zügen' : 'Züge'}`;

  function arrange() {
    const gap = board.indexOf(0), done = isSolved();
    const at = (i) => EN ? `row ${row(i) + 1}, column ${column(i) + 1}` : `Reihe ${row(i) + 1}, Spalte ${column(i) + 1}`;
    tiles.forEach((el, k) => {
      const i = board.indexOf(k + 1);
      el.disabled = done || (column(i) !== column(gap) && row(i) !== row(gap));
      el.setAttribute('aria-label', `${k + 1}, ${at(i)}`);
      stones[k].tx = column(i); stones[k].ty = row(i);
    });
    frame.setAttribute('aria-label', EN ? `3 × 3 sliding puzzle, gap in ${at(gap)}. Arrow keys slide a tile.` : `Schiebepuzzle 3 × 3, Lücke in ${at(gap)}. Pfeiltasten schieben einen Stein.`);
  }

  // Cells from the gap to cell i, if they share a row or a column. Everything on them slides together.
  function train(i) {
    const gap = board.indexOf(0), sameRow = row(i) === row(gap), cells = [];
    if (!sameRow && column(i) !== column(gap)) return cells;
    const step = (sameRow ? 1 : n) * Math.sign(i - gap);
    for (let cell = gap; cell !== i;) cells.push(cell += step);
    return cells;
  }

  function play(i, speed = 3) {
    const cells = train(i);
    if (isSolved() || !cells.length) return;
    for (const cell of cells) {
      stones[board[cell] - 1].v = speed;
      board[board.indexOf(0)] = board[cell]; board[cell] = 0; moves++;
    }
    arrange();
    if (isSolved()) {
      root.dataset.solved = '';
      finish = 0;
      const proof = !best ? (EN ? '. The app adds best scores and a fanfare.' : '. In der App gibt es dazu Bestwerte und eine Fanfare.')
        : moves === best ? (EN ? ', and there is no shorter way.' : ', kürzer geht es nicht.')
          : EN ? `. The shortest way takes ${best}.` : `. Der kürzeste Weg hat ${best}.`;
      say(`<strong>${EN ? 'Solved!' : 'Gelöst!'}</strong> In ${count(moves, true)}${proof}`);
      shuffleButton.textContent = EN ? 'Shuffle again' : 'Nochmal mischen';
      // Safari does not focus clicked buttons. All tiles are disabled after the last move.
      shuffleButton.focus({ preventScroll: true });
    } else {
      say(count(moves) + (best ? `<span aria-hidden="true"> · ${EN ? 'shortest way' : 'kürzester Weg'} ${best}</span>` : ''));
    }
    wake();
  }

  const beside = (i) => [column(i) > 0 && i - 1, column(i) < n - 1 && i + 1, row(i) > 0 && i - n, row(i) < n - 1 && i + n].filter((j) => j !== false);

  // Breadth-first from both ends: the two searches meet after a few thousand of the 181'440 positions, so the length is exact.
  function shortest(from) {
    let [here, there] = [from, solved].map((cells) => ({ seen: new Set([cells.join('')]), edge: [cells.join('')] }));
    for (let steps = 1; ; steps++) {
      if (here.edge.length > there.edge.length) [here, there] = [there, here];
      const next = [];
      for (const key of here.edge) {
        const gap = key.indexOf('0');
        for (const j of beside(gap)) {
          const cells = [...key];
          cells[gap] = key[j]; cells[j] = '0';
          const to = cells.join('');
          if (there.seen.has(to)) return steps;
          if (!here.seen.has(to)) { here.seen.add(to); next.push(to); }
        }
      }
      here.edge = next;
    }
  }

  // Real moves from the present position, so the board stays solvable. Played back one by one.
  function shuffle() {
    settle();
    let walk, end;
    do {
      let last = -1;
      walk = []; end = [...board];
      for (let k = 0; k < 24; k++) {
        const gap = end.indexOf(0), options = beside(gap).filter((j) => j !== last), pick = options[Math.floor(Math.random() * options.length)];
        walk.push([end[pick] - 1, pick, gap]);
        end[gap] = end[pick]; end[pick] = 0; last = gap;
      }
      best = shortest(end);
    } while (best < 12);
    board = end; moves = 0; finish = -1;
    replay = { walk, done: 0, t: 0 };
    delete root.dataset.solved;
    shuffleButton.textContent = EN ? 'Shuffle' : 'Mischen';
    arrange();
    say(EN ? `Shuffled. Solvable in ${count(best)}.` : `Gemischt. Lösbar in ${count(best, true)}.`);
    wake();
  }

  /* 2. Bodies. Lengths are board widths, the origin is the middle of a board, z points to the viewer; angles are degrees. */
  const { create, pitch, rest, top } = globalThis.KisteGL ?? { pitch: .27, top: .032 };
  const look = () => document.body.dataset.look;

  // Falls onto what is below and bounces. True while it is in the air.
  function drop(body, dt, land) {
    if (!body.z && !body.fall) return false;
    body.fall -= 15 * dt;
    body.z += body.fall * dt;
    if (body.z > 0) return true;
    const hit = -body.fall;
    body.z = 0;
    body.fall = hit > .7 ? hit * .24 : 0;
    land?.(hit);
    return true;
  }
  // Drawn to its slot like by a magnet, stopped hard by the next edge.
  function slide(s, dt, knock) {
    const dx = s.tx - s.x, dy = s.ty - s.y, far = Math.hypot(dx, dy);
    if (!far) return false;
    s.v += 80 * dt;
    if (s.v * dt < far) { s.x += dx / far * s.v * dt; s.y += dy / far * s.v * dt; return true; }
    s.x = s.tx; s.y = s.ty;
    knock(dx / far, dy / far, s.v);
    s.v = 0;
    return true;
  }
  // Turns over into the new look when the change arrives.
  function flip(s, dt, into) {
    if (!s.turn) return false;
    if ((s.turn.wait -= dt) > 0) return true;
    s.turn.t = Math.min(1, s.turn.t + dt / .34);
    if (s.turn.t > .5) s.look = into;
    if (s.turn.t === 1) { s.turn = null; s.lift.v = -.35; }
    return true;
  }
  function relax(springs, dt) {
    let busy = false;
    const steps = Math.ceil(dt * 240), h = dt / steps;
    for (const s of springs) {
      for (let i = 0; i < steps; i++) { s.v += ((s.to - s.at) * s.k - s.v * s.c) * h; s.at += s.v * h; }
      if (Math.abs(s.to - s.at) < 4e-4 && Math.abs(s.v) < 4e-3) { s.at = s.to; s.v = 0; } else busy = true;
    }
    return busy;
  }
  function rested({ stones: all, springs }) {
    for (const s of all) Object.assign(s, { x: s.tx, y: s.ty, v: 0, z: 0, fall: 0, turn: null, look: '' });
    for (const s of springs) { s.at = s.to; s.v = 0; }
  }

  // rotateX(x) rotateY(y) rotateZ(z) as in CSS, column by column.
  function rotation(x, y, z) {
    const [a, b, c, d, e, f] = [x, y, z].flatMap((k) => [Math.cos(k * Math.PI / 180), Math.sin(k * Math.PI / 180)]);
    return [c * e, a * f + b * d * e, b * f - a * d * e, -c * f, a * e - b * d * f, b * e + a * d * f, d, -b * c, a * c];
  }
  // The point of the plane of the tiles under a point of the screen, and back. place() tells where the middle of the board is and how wide it is, in px.
  function toBoard(b, clientX, clientY) {
    const r = b.rot(), { x, y, unit } = b.place(), sx = (clientX - x) / unit, sy = (clientY - y) / unit;
    const from = [2, 5, 8].map((i) => r[i] * b.eye), way = [0, 3, 6].map((i, k) => r[i] * sx + r[i + 1] * sy - from[k]), t = (top - from[2]) / way[2];
    return [from[0] + way[0] * t, from[1] + way[1] * t];
  }
  function toScreen(b, bx, by) {
    const r = b.rot(), { x, y, unit } = b.place(), [px, py, pz] = [0, 1, 2].map((i) => r[i] * bx + r[i + 3] * by + r[i + 6] * top);
    return [x + px / (1 - pz / b.eye) * unit, y + py / (1 - pz / b.eye) * unit];
  }
  // All stones turn over, away from the place that was touched, as soon as the change reaches them: due() knows when, for a distance in px.
  function turnOver(b, clientX, clientY, due) {
    const [cx, cy] = toBoard(b, clientX, clientY), { unit } = b.place();
    for (const s of b.stones) {
      const x = (s.x - 1) * pitch, y = (s.y - 1) * pitch, [px, py] = toScreen(b, x, y), far = Math.hypot(x - cx, y - cy) || 1;
      s.turn = { wait: due(Math.max(0, Math.hypot(px - clientX, py - clientY) - unit * .1)), t: 0, axis: [(cy - y) / far, (x - cx) / far] };
    }
  }
  // What kiste-gl.js has to know about every board.
  const pictured = (b, own) => ({
    rot: b.rot(), eye: b.eye, view: b.view, look: own, beam: [0, 0, 0], lift: 0, light: 0, day: 1, drift: b.drift,
    stones: b.stones.map((s) => {
      const t = s.turn ? smooth(s.turn.t) : 0;
      return {
        x: (s.x - 1) * pitch, y: (s.y - 1) * pitch, z: rest + s.lift.at + s.z + Math.sin(Math.PI * t) * .15,
        turn: (t < .5 ? t : t - 1) * Math.PI, axis: s.turn?.axis ?? [1, 0], look: s.look || own,
      };
    }),
  });
  // The colours of the acrylic board flow while it is touched and calm down again.
  function flow(b, dt, own) {
    if (!b.energy || !lit || own !== 'acrylic') return false;
    b.drift += b.energy * dt * .9;
    b.energy = b.energy < .03 ? 0 : b.energy * Math.exp(-dt * 1.6);
    return true;
  }

  /* 3. The hero board */
  const REST = 26, CENTRE = .416, HOME = [-.3, -.34]; // as in kiste.css: tilt, middle of the board in its stage; where the light rests
  const lampX = spring(HOME[0], 9), lampY = spring(HOME[1], 9), leanX = spring(HOME[0], 9), leanY = spring(HOME[1], 9);
  const joltX = spring(0, 52, .26), joltY = spring(0, 52, .26), disc = spring(1, 9, .62);
  const hero = {
    eye: 2.7, view: [0, 0, 1, 1], drift: 0, energy: 0, stones, springs: [lampX, lampY, leanX, leanY, joltX, joltY, disc, ...stones.map((s) => s.lift)],
    z: 0, fall: 0, // the board over the table
    tilt: () => [REST + joltY.at - (leanY.at - HOME[1]) * 5, (leanX.at - HOME[0]) * 6 + joltX.at],
    rot: () => rotation(...hero.tilt(), 0),
    place() {
      const box = stage.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.width * CENTRE, unit: box.width };
    },
  };
  let draw = null, lit = false, onScreen = true, ticking = 0, before = 0;
  let replay = null, grip = null, hovered = null, over = false, finish = -1; // finish runs in seconds
  const BEAT = .1, FINISH = 1.15; // the light needs a beat from stone to stone
  const held = (s) => grip?.on && grip.stones.includes(s);

  // Ends every slide at once: the next hand finds the tiles where the game has them.
  function settle() {
    replay = null;
    hero.z = hero.fall = 0;
    for (const s of stones) if (!held(s)) { s.x = s.tx; s.y = s.ty; s.v = s.z = s.fall = 0; }
  }

  const knock = (dx, dy, speed) => { joltX.v += dx * speed * 5; joltY.v -= dy * speed * 5; hero.energy = 1; };

  // Advances the board by dt seconds and tells whether something still moves.
  function step(dt) {
    let busy = drop(hero, dt, (hit) => {
      fit();
      joltY.v -= hit * 9;
      stones.forEach((s, k) => { s.fall += hit * (.24 + k * 5 % 8 * .03); }); // the stones rattle, each in its own way
    });
    if (replay) {
      busy = true;
      replay.t = Math.min(1, replay.t + dt / 1.35);
      const played = (replay.t + smooth(replay.t)) / 2 * replay.walk.length;
      const put = (f) => {
        const [k, from, to] = replay.walk[replay.done];
        stones[k].x = column(from) + (column(to) - column(from)) * f; stones[k].y = row(from) + (row(to) - row(from)) * f;
        if (f === 1) knock(column(to) - column(from), row(to) - row(from), 3);
      };
      for (; replay.done + 1 <= played; replay.done++) put(1);
      if (replay.done === replay.walk.length) replay = null; else put(smooth(played - replay.done));
    }
    for (const s of stones) {
      if (drop(s, dt)) busy = true;
      if (!replay && !held(s) && slide(s, dt, knock)) busy = true;
      if (flip(s, dt, look())) busy = true;
    }
    // Solved: the last stone has clicked home. The board takes the knock, then a light reads the numbers, and every stone answers it.
    if (finish >= 0 && (finish || !busy)) {
      busy = true;
      if (!finish) { joltY.v -= 34; disc.v = 3; hero.energy = 1; }
      const was = finish;
      finish += dt;
      stones.forEach((s, k) => { const due = (k + 1.2) * BEAT; if (was <= due && finish > due) s.fall = 1.35; });
      if (finish > FINISH) finish = -1;
    }
    if (flow(hero, dt, look())) busy = true;
    return relax(hero.springs, dt) || busy;
  }

  // The light of the finish reads the board line by line: place and strength.
  function beam() {
    const at = finish / BEAT - .7, line = Math.floor(at / n), along = (at / n - line) * n;
    return finish < 0 || at < 0 || at >= 8 ? [0, 0, 0] : [(along - 1.5) * pitch, (line - 1) * pitch, 3 * smooth(Math.min(1, along * 2, ((line < 2 ? 3 : 2) - along) * 2))];
  }

  function paint() {
    const [rx, ry] = hero.tilt();
    frame.style.setProperty('--rx', `${rx.toFixed(3)}deg`);
    frame.style.setProperty('--ry', `${ry.toFixed(3)}deg`);
    stones.forEach((s, k) => {
      tiles[k].style.setProperty('--x', +s.x.toFixed(4));
      tiles[k].style.setProperty('--y', +s.y.toFixed(4));
      tiles[k].style.setProperty('--z', +(s.lift.at + s.z).toFixed(4));
    });
    if (!lit) {
      frame.style.setProperty('--light-x', `${(50 + lampX.at * 75).toFixed(1)}%`);
      frame.style.setProperty('--light-y', `${(50 + lampY.at * 75).toFixed(1)}%`);
      return;
    }
    const x = lampX.at, y = lampY.at;
    draw({
      ...pictured(hero, look()), size: [canvas.width, canvas.height], lift: hero.z, beam: beam(), light: finish < 0 ? 0 : -.5 * Math.sin(Math.PI * Math.min(1, finish / FINISH)) ** .5,
      glint: [x, y], key: [x * 1.1 - .55, y * 1.1 - .36, 1.25],
      sun: [disc.x, disc.y, disc.r * disc.at], ink: disc.ink, day: document.documentElement.dataset.theme === 'light' ? 1 : 0,
    });
  }

  function tick(now) {
    const late = now - before, dt = clamp(late / 1000, .001, .05);
    before = now;
    let busy = onScreen && step(dt), borrowed = false;
    if (cards.some((card) => card.seen) && relax(doors, dt)) { hang(); busy = true; }
    if (lit) for (const card of cards) if (card.seen) {
      const moves = card.step(dt);
      if (moves || card.moved) { card.paint(); borrowed = true; }
      card.moved = moves;
      busy ||= moves;
    }
    if (onScreen || (borrowed && !busy)) paint(); // last, because the cards are painted on the same canvas
    if (busy) stir();
    ticking = busy ? requestAnimationFrame(tick) : 0;
    if (lit) adapt(late);
  }
  // Fewer pixels for a slow device. If they do not make it faster, something else sets the pace, a power saving mode for example: then it keeps them all.
  let quality = 1, pace = 16, frames = 0, last = Infinity;
  const steps = [.7, .5], density = () => clamp(devicePixelRatio, 1.5, 2.5) * quality;
  function adapt(late) {
    pace += (late - pace) * .12;
    if (++frames < 30 || pace < 28 || !steps.length) return;
    if (pace < last * .85) quality = steps.shift();
    else { quality = 1; steps.length = 0; }
    last = pace; pace = 16; frames = 0;
    fit();
  }
  function wake() {
    if (ticking || document.hidden || !(onScreen || cards.some((card) => card.seen))) return;
    if (calm.matches) {
      settle();
      finish = -1; hero.energy = 0;
      for (const b of [hero, ...cards, { stones: [], springs: doors }]) rested(b);
      hang();
      if (lit) for (const card of cards) if (card.seen) card.paint();
      paint();
      return;
    }
    before = performance.now();
    ticking = requestAnimationFrame(tick);
  }
  function sleep() { cancelAnimationFrame(ticking); ticking = 0; }

  /* 4. The hands */
  const speedOf = ({ trace }) => {
    const [t1, f1] = trace.at(-1), [t0, f0] = trace.find(([t]) => t1 - t < 90);
    return performance.now() - t1 > 70 || t1 === t0 ? 0 : (f1 - f0) / (t1 - t0) * 1000; // cells per second towards the gap
  };
  let dragged = false; // the click after a drag is not a move

  well.addEventListener('pointerdown', (e) => {
    dragged = Boolean(replay);
    settle();
    const el = e.target.closest('[data-tile]');
    if (dragged || !el || el.disabled || !e.isPrimary || e.button) return;
    const i = board.indexOf(Number(el.dataset.tile)), gap = board.indexOf(0), cells = train(i);
    const dx = Math.sign(column(gap) - column(i)), dy = Math.sign(row(gap) - row(i));
    grip = { id: e.pointerId, i, dx, dy, x: e.clientX, y: e.clientY, start: null, f: 0, on: false, trace: [], stones: cells.map((cell) => stones[board[cell] - 1]) };
    stones[board[i] - 1].lift.to = -.004;
    wake();
  });

  addEventListener('pointermove', (e) => {
    if (!grip || e.pointerId !== grip.id) return;
    if (!grip.on) {
      if (Math.hypot(e.clientX - grip.x, e.clientY - grip.y) < 6) return;
      // The board holds still while a tile follows the finger; only the light goes along.
      for (const s of [leanX, leanY]) { s.to = s.at; s.v = 0; }
      for (const s of [joltX, joltY]) s.at = s.v = 0;
      grip.start = toBoard(hero, grip.x, grip.y);
      grip.on = dragged = true;
      well.setPointerCapture(e.pointerId);
      for (const s of grip.stones) s.lift.to = .012;
      root.dataset.drag = '';
    }
    const [x, y] = toBoard(hero, e.clientX, e.clientY);
    const f = ((x - grip.start[0]) * grip.dx + (y - grip.start[1]) * grip.dy) / pitch;
    grip.f = clamp(f, 0, 1);
    grip.trace.push([e.timeStamp, f]);
    for (const s of grip.stones) { s.x = s.tx + grip.dx * grip.f; s.y = s.ty + grip.dy * grip.f; }
    hero.energy = 1;
    wake();
  });

  const letGo = (e) => {
    if (!grip || e.pointerId !== grip.id) return;
    const { i, f, on, stones: moved } = grip, v = on ? speedOf(grip) : 0;
    grip = null;
    delete root.dataset.drag;
    for (const s of moved) s.lift.to = 0;
    if (on && e.type === 'pointerup' && v > -2.5 && (f > .35 || v > 2.5)) play(i, Math.max(3, Math.min(v, 14)));
    else if (on) for (const s of moved) s.v = -clamp(v, -14, 2.5);
    wake();
  };
  addEventListener('pointerup', letGo);
  addEventListener('pointercancel', letGo);

  // A swipe towards the gap moves the tile, any other swipe scrolls the page. Decided on the first move, browsers ask only once.
  well.addEventListener('touchmove', (e) => {
    if (!grip || e.touches.length > 1 || !e.cancelable) return;
    const { clientX, clientY } = e.touches[0], x = clientX - grip.x, y = clientY - grip.y;
    grip.swipe ??= x * grip.dx + y * grip.dy > Math.abs(x * grip.dy) + Math.abs(y * grip.dx);
    if (grip.swipe) e.preventDefault();
  }, { passive: false });

  well.addEventListener('click', (e) => {
    const el = e.target.closest('[data-tile]');
    if (!el || el.disabled || (dragged && e.detail)) return;
    settle();
    play(board.indexOf(Number(el.dataset.tile)));
  });

  // Arrow keys move the tile that sits on the opposite side of the gap. They never scroll the page while a tile has the focus.
  frame.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const gap = board.indexOf(0), x = column(gap) + dir[0], y = row(gap) + dir[1];
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    const el = tiles[board[y * n + x] - 1];
    settle();
    play(y * n + x);
    if (!el.disabled) el.focus();
  });
  shuffleButton.addEventListener('click', shuffle);

  // The light follows the pointer over the first screen, the finger on a tile, and on the way down the page the scroll position.
  const scene = root.closest('.kiste-hero');
  scene.addEventListener('pointermove', (e) => {
    if (calm.matches || (e.pointerType === 'touch' && !grip?.on)) return;
    const { x, y, unit } = hero.place();
    over = e.pointerType !== 'touch';
    lampX.to = clamp((e.clientX - x) / unit, -1.1, .8); lampY.to = clamp((e.clientY - y) / unit, -.6, .7);
    if (!grip?.on) { leanX.to = lampX.to; leanY.to = lampY.to; }
    hero.energy = 1;
    wake();
  }, { passive: true });
  function away() {
    if (calm.matches) return;
    const passed = clamp(-stage.getBoundingClientRect().top / innerHeight + .14, 0, 1);
    lampX.to = leanX.to = HOME[0]; leanY.to = HOME[1] - passed * 1.5;
    lampY.to = HOME[1] + passed * 1.3;
    wake();
  }
  scene.addEventListener('pointerleave', () => { over = false; if (!grip) away(); });
  addEventListener('scroll', () => { if (onScreen && !over && !grip) away(); }, { passive: true });
  const hover = (e) => {
    const el = e.pointerType === 'mouse' && e.type === 'pointerover' ? e.target.closest('[data-tile]:not(:disabled)') : null;
    if (el === hovered || grip) return;
    if (hovered) stones[tiles.indexOf(hovered)].lift.to = 0;
    if (el) stones[tiles.indexOf(el)].lift.to = .008;
    hovered = el;
    wake();
  };
  well.addEventListener('pointerover', hover, { passive: true });
  well.addEventListener('pointerleave', hover, { passive: true });

  /* 5. The triptych: the same body in its own material, painted on the canvas of the hero and copied over.
     One wing is open, the one below the pointer or else the look in use. The camera of each board follows the width of its wing. */
  const DIM = -.42; // the light over a look that is not in use
  const triptych = document.querySelector('.kiste-looks'), plan = getComputedStyle(triptych);
  const doors = [...triptych.children].map((el) => spring(el.querySelector('button').dataset.look === look() ? 1 : 0, 9.5, .9));
  const cards = [...triptych.children].map((el, i) => {
    const button = el.querySelector('button'), own = button.dataset.look, picture = document.createElement('canvas'), pen = picture.getContext('2d');
    const x = spring(0, 8), y = spring(0, 8), jolt = spring(0, 46, .28), lamp = spring(own === look() ? 0 : DIM, 7), all = stonesOf(start);
    const bump = (hit) => { jolt.v += hit * 3; card.energy = Math.max(card.energy, .6); };
    const card = {
      el, own, picture, lamp, eye: 4.6, view: [0, 0, 1, 1], drift: 0, energy: 0, seen: false, waiting: true, moved: true, stones: all, springs: [x, y, jolt, lamp, ...all.map((s) => s.lift)],
      rot: () => rotation(50 - y.at * 7 + jolt.at, x.at * 7, -30),
      place() {
        const box = button.getBoundingClientRect(), [cx, cy, half, tall] = card.view, unit = box.width / half / 2;
        return { x: box.left + (half - cx) * unit, y: box.top + (tall - cy) * unit, unit };
      },
      fit() {
        const w = button.clientWidth, h = button.clientHeight, dense = density();
        picture.width = Math.min(Math.round(w * dense), canvas.width); picture.height = Math.min(Math.round(h * dense), canvas.height);
      },
      // The board fills its part of the open space (see kiste.css): it measures 1.4 by 1.06 units in this view.
      aim(share) {
        const w = button.clientWidth, h = button.clientHeight, upright = w < triptych.clientWidth;
        const [across, up, roomX, roomY] = ['--anchor-x', '--anchor-y', '--room-x', '--room-y'].map((name) => Number(plan.getPropertyValue(name)));
        const free = upright ? [triptych.clientWidth * share, h] : [w, triptych.clientHeight * share], unit = Math.min(free[0] * roomX / 1.4, free[1] * roomY / 1.06);
        card.view = [(free[0] - unit * 1.4) * (.5 - across) / unit, .0225 + (free[1] - unit * 1.06) * (.5 - up) / unit, w / 2 / unit, h / 2 / unit];
        card.moved = true;
      },
      step(dt) {
        let busy = flow(card, dt, own);
        for (const s of all) {
          if (!card.waiting && drop(s, dt, bump)) busy = true;
          if (slide(s, dt, (dx, dy, speed) => bump(speed * .1))) busy = true;
          if (flip(s, dt, own)) busy = true;
        }
        return relax(card.springs, dt) || busy;
      },
      paint() {
        const glint = [-.1 + x.at * .35, -.42 + y.at * .3], { width, height } = picture;
        if (!width || !height) return; // hidden, on paper for example
        draw({ ...pictured(card, own), size: [width, height], light: lamp.at, glint, key: [glint[0] - .65, glint[1] - .63, 1.1] });
        pen.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
      },
    };
    picture.setAttribute('aria-hidden', 'true');
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || calm.matches) return;
      const box = el.getBoundingClientRect();
      open(own);
      x.to = (e.clientX - box.left) / box.width * 2 - 1; y.to = (e.clientY - box.top) / box.height * 2 - 1;
      if (all[7].tx === 2) { all[7].tx = 1; all[7].v = 3; } // one move is always left: the 8 slides into the gap
      card.energy = 1;
      wake();
    }, { passive: true });
    el.addEventListener('pointerleave', () => {
      if (all[7].tx === 1) { all[7].tx = 2; all[7].v = 3; }
      x.to = y.to = 0;
      wake();
    });
    return card;
  });
  triptych.addEventListener('pointerleave', () => open(worn));
  function open(name) {
    cards.forEach(({ own, lamp }, i) => { doors[i].to = own === name ? 1 : 0; lamp.to = own === worn ? 0 : own === name ? DIM / 3 : DIM; });
    wake();
  }
  function hang() {
    const grow = Number(plan.getPropertyValue('--grow')), all = 3 + grow * doors.reduce((sum, { at }) => sum + at, 0);
    doors.forEach(({ at }, i) => { triptych.style.setProperty(['--a', '--b', '--c'][i], at.toFixed(4)); });
    if (lit) doors.forEach(({ at }, i) => cards[i].aim((1 + grow * at) / all));
  }

  /* 6. One look for the whole page. The browser photographs the old page and uncovers the new one in a circle from the place
     that was touched: ground, type, board and sun change in one movement, and the stones turn over as its edge passes them. */
  const SPREAD = .62; // seconds until the edge has reached the farthest corner of the window
  const lookButtons = [...document.querySelectorAll('button[data-look]')], handle = root.querySelector('.look-handle'), page = document.documentElement;
  let worn = look(), opening = null;
  const ink = () => getComputedStyle(sun).backgroundColor.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255);

  // The edge moves like cubic-bezier(.65, 0, .35, 1). When does it pass a point this far away?
  const passing = (reach) => (far) => {
    const s = .5 - Math.sin(Math.asin(1 - 2 * Math.min(1, far / reach)) / 3);
    return SPREAD * s * (1.95 * (1 - s) ** 2 + 1.05 * s * (1 - s) + s * s);
  };
  // Chromium photographs a WebGL canvas that has just been drawn as a white box. A copy stands in for it.
  function still() {
    paint();
    const copy = canvas.cloneNode();
    copy.getContext('2d').drawImage(canvas, 0, 0);
    canvas.after(copy);
    canvas.style.visibility = 'hidden';
    return () => { copy.remove(); canvas.style.visibility = ''; };
  }
  function tint() { // the bar of a phone browser
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = getComputedStyle(document.body).getPropertyValue('--bg').trim();
    disc.ink = ink();
  }

  // Safari on the iPhone keeps the old ground of the page when only the body has a new colour. It paints it again after a change of
  // the root, here one that nobody sees.
  function ground() {
    page.style.backgroundColor = '#000';
    if (page.offsetWidth) page.style.backgroundColor = '';
  }

  function setLook(next, x, y) {
    if (next === worn) return;
    const from = worn, moving = !calm.matches && !document.hidden, at = handle.getBoundingClientRect().left, develop = moving && document.startViewTransition && lit && onScreen ? still() : null;
    worn = next;
    const change = () => {
      develop?.();
      page.classList.add('changing-theme'); // nothing fades on its own
      document.body.dataset.look = next;
      for (const b of lookButtons) { b.setAttribute('aria-checked', String(b.dataset.look === next)); b.tabIndex = b.dataset.look === next ? 0 : -1; }
      tint();
      if (moving) {
        for (const s of stones) { s.look ||= from; s.turn = null; } // the old side stays up until the edge is there
        handle.animate({ translate: [`${at - handle.getBoundingClientRect().left}px`, '0px'] }, { duration: 260, easing: 'cubic-bezier(.3, 1, .5, 1)' }); // drawn along like a tile
      }
      document.dispatchEvent(new CustomEvent('lookchange', { detail: next }));
      requestAnimationFrame(() => requestAnimationFrame(() => page.classList.remove('changing-theme')));
      paint();
      hero.energy = 1;
      open(next);
    };
    const turn = (due) => {
      if (onScreen) turnOver(hero, x, y, due);
      const chosen = cards.find(({ own }) => own === next);
      if (chosen.seen && lit) { turnOver(chosen, x, y, due); chosen.energy = 1; }
      wake();
    };
    opening?.skipTransition();
    if (!moving || !document.startViewTransition) { change(); ground(); if (moving) turn((far) => far / 1800); return; }
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    for (const [name, value] of [['x', `${x}px`], ['y', `${y}px`], ['r', `${reach}px`], ['t', `${SPREAD}s`]]) page.style.setProperty(`--vt-${name}`, value);
    page.classList.add('look-vt');
    const vt = opening = document.startViewTransition(change);
    vt.ready.then(() => turn(passing(reach)), () => {}); // a second choice ends the first one
    // The photograph lies over the page and swallows clicks: the next one ends it and is handed on.
    const handOn = ({ target, clientX, clientY }) => {
      if (target !== page) return;
      vt.skipTransition();
      vt.finished.then(() => document.elementFromPoint(clientX, clientY)?.closest('a[href], button')?.click());
    };
    addEventListener('click', handOn, true);
    vt.finished.finally(() => {
      removeEventListener('click', handOn, true);
      if (opening !== vt) return;
      opening = null;
      page.classList.remove('look-vt');
      ground();
      for (const s of stones) if (!s.turn) s.look = '';
      wake();
    });
  }
  for (const b of lookButtons) b.addEventListener('click', (e) => {
    const box = b.getBoundingClientRect(), hand = e.detail > 0;
    setLook(b.dataset.look, hand ? e.clientX : box.left + box.width / 2, hand ? e.clientY : box.top + box.height / 2);
  });
  // The switch and the triptych are the same radio group: the arrow keys choose.
  for (const group of document.querySelectorAll('[role=radiogroup]')) group.addEventListener('keydown', (e) => {
    const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 2 }[e.key], choices = [...group.querySelectorAll('[role=radio]')], i = choices.indexOf(e.target);
    if (!way || i < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const b = choices[(i + way) % 3];
    b.focus();
    b.click();
  });

  /* 7. Start */
  for (const b of lookButtons) b.disabled = false;
  arrange();

  const canvas = document.createElement('canvas');
  canvas.className = 'kiste-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  // The picture reaches as far as the sun and the shadow do, but not past the edge of the window or under the header. A falling board needs more room.
  function fit() {
    const style = getComputedStyle(sun), unit = stage.clientWidth, { x, y } = hero.place(), dense = density();
    [disc.x, disc.y, disc.r] = ['--sun-x', '--sun-y', '--sun-r'].map((name) => Number(style.getPropertyValue(name)));
    disc.ink = ink();
    const left = Math.round(-.86 * unit), right = Math.ceil(Math.min((disc.x + disc.r) * unit * 1.02, document.documentElement.clientWidth - x));
    const up = Math.floor(Math.max(hero.z ? -Infinity : (disc.y - disc.r) * unit, scene.getBoundingClientRect().top - y)), down = Math.round((hero.z ? 1.3 : .9) * unit), w = right - left, h = down - up;
    hero.view = [(left + right) / 2 / unit, (up + down) / 2 / unit, w / 2 / unit, h / 2 / unit];
    const snap = (px) => `${Math.round(px * devicePixelRatio) / devicePixelRatio}px`; // by translate, because a new top or left counts as a layout shift
    Object.assign(canvas.style, { translate: `${snap(unit / 2 + left)} ${snap(unit * CENTRE + up)}`, width: `${w}px`, height: `${h}px` });
    const size = [Math.round(w * dense), Math.round(h * dense)];
    if (canvas.width !== size[0] || canvas.height !== size[1]) [canvas.width, canvas.height] = size;
    if (lit) for (const card of cards) card.fit();
    hang();
    if (lit) for (const card of cards) if (card.seen) card.paint(); // the others when they come near
    paint(); // even while the loop runs: a resize is noticed after its frame
  }
  const show = () => { root.dataset.ready = ''; };
  function light(done) {
    draw = create?.(canvas, getComputedStyle(tiles[0]).fontFamily, (ready) => {
      const first = !canvas.isConnected;
      lit = ready;
      if (ready && first) {
        stage.prepend(canvas);
        cards.forEach((card, i) => {
          card.el.querySelector('button').append(card.picture);
          if (card.waiting) card.stones.forEach((s, k) => { s.z = 1.2 + i * .3 + k * (i * 2 + 1) % 8 * .22; }); // every set falls in its own order
        });
        // The board is set down on the page, unless it has been there for a while.
        if (!('ready' in root.dataset) && !calm.matches) {
          hero.z = .42; disc.at = 0;
          canvas.animate({ opacity: [0, 1] }, 150);
        }
      }
      document.body.toggleAttribute('data-lit', ready);
      if (!ready) return;
      fit();
      show();
      wake();
      stir();
      done();
    });
    if (draw) setTimeout(show, 1200); else { show(); done(); }
  }
  new ResizeObserver(fit).observe(stage);
  addEventListener('resize', fit);
  // Boards are painted from shortly before they come into view.
  const near = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (target === stage) onScreen = isIntersecting; else cards.find(({ el }) => el === target).seen = isIntersecting;
    }
    wake();
  }, { rootMargin: '20%' });
  // The stones of a look board wait above the picture and drop in, one after the other, once most of it is in view.
  const arrivals = new IntersectionObserver((entries) => {
    for (const { target, intersectionRatio, boundingClientRect } of entries) {
      if (intersectionRatio > .5 || boundingClientRect.top < 0) cards.find(({ el }) => el === target).waiting = false;
    }
    wake();
  }, { threshold: [0, .5] });
  near.observe(stage);
  for (const { el } of cards) { near.observe(el); arrivals.observe(el); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) sleep(); else wake(); });
  document.addEventListener('themechange', () => { tint(); paint(); });
  // After the other scripts: compiling must not hold them up. The tables further down wait until the board has landed.
  document.addEventListener('DOMContentLoaded', () => engine(light, stage)(), { once: true });
})();
