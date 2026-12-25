/* A ticket torn by hand: pulled at the stub, the perforation gives hole by hole from the side of the finger, until the stub
   hangs from it. Let go then, and the calculator opens. A click, a tap and the keyboard work without any of this. */
(() => {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const HOLES = 11, STEP = 1 / 120, SLOP = 6;
  const UNITS = { x: 'px', y: 'px', turn: 'deg', lift: '', give: 'deg' };
  const hints = new Map();
  for (const card of document.querySelectorAll('.tool-card')) {
    const stub = card.querySelector('.ticket-stub');
    // A spring for everything that moves: where the stub is, how far it turns and lifts, how much the ticket gives
    const parts = Object.fromEntries(Object.keys(UNITS).map(name => [name, { at: 0, v: 0, to: 0, k: 0, c: 0 }]));
    const { x, y, turn, lift, give } = parts;
    let grab = null, loose = false, swallow = false, frame = 0, last = 0, mend = 0;
    const tune = (k, c, ...springs) => springs.forEach(spring => Object.assign(spring, { k, c }));
    const pivot = (px, py) => { card.style.setProperty('--ox', `${px.toFixed(1)}px`); card.style.setProperty('--oy', `${py.toFixed(1)}px`); };
    const paint = () => { for (const name in UNITS) card.style.setProperty(`--${name}`, parts[name].at.toFixed(3) + UNITS[name]); };
    const whole = () => {
      cancelAnimationFrame(frame); clearTimeout(mend);
      frame = 0; loose = false; card.classList.remove('pulled');
      for (const spring of Object.values(parts)) Object.assign(spring, { at: 0, v: 0, to: 0 });
    };
    // Off. The stub now turns around the finger, so the pivot moves there without the paper jumping.
    const tear = () => {
      const angle = turn.at * Math.PI / 180, ax = grab.at - grab.end, sin = Math.sin(angle), cos = Math.cos(angle) - 1;
      loose = true;
      x.at += ax * cos - grab.down * sin; y.at += ax * sin + grab.down * cos;
      pivot(grab.at, grab.down);
      tune(620, 34, x, y); tune(170, 9, turn); tune(260, 11, give);
      turn.v += grab.side * 70; give.v += grab.side * 15;
    };
    const aim = () => {
      const { side, dx, dy, reach } = grab, force = Math.min(1, Math.hypot(dx, dy) / reach);
      if (!loose && force === 1) tear();
      if (loose) {
        x.to = dx; y.to = dy; lift.to = 1; give.to = 0;
        turn.to = side * 5 - Math.max(-16, Math.min(16, x.v * .012)); // it trails behind the hand
        return;
      }
      // Between two holes the paper only stretches, then the next bridge breaks
      const open = Math.floor(force * HOLES) / HOLES * .8 + force * .2;
      x.to = dx * .05; y.to = open * 2; lift.to = .25 + open * .75;
      turn.to = side * open * 5.2; give.to = side * open * -.35;
    };
    const tick = now => {
      let moving = !!grab;
      const time = Math.min(.05, (now - last) / 1000);
      last = now;
      if (grab) aim();
      for (const spring of Object.values(parts)) {
        for (let rest = time; rest > 0; rest -= STEP) {
          const dt = Math.min(rest, STEP);
          spring.v += ((spring.to - spring.at) * spring.k - spring.v * spring.c) * dt;
          spring.at += spring.v * dt;
        }
        moving ||= Math.abs(spring.to - spring.at) > .02 || Math.abs(spring.v) > .2;
      }
      paint();
      if (moving) frame = requestAnimationFrame(tick); else whole();
    };
    stub.addEventListener('pointerdown', e => {
      if (e.button || !e.isPrimary || calm.matches || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || card.matches('.torn')) return;
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    });
    stub.addEventListener('pointermove', e => {
      if (e.pointerId !== grab?.id || grab.own === false) return;
      if (!e.buttons) { grab = null; return; } // let go outside the stub, before it held the pointer
      grab.dx = e.clientX - grab.x; grab.dy = e.clientY - grab.y;
      if (grab.reach || Math.hypot(grab.dx, grab.dy) < SLOP) return;
      // It gives on the side of the finger and turns around the other end; from the middle the direction decides.
      whole();
      const box = card.getBoundingClientRect(), at = grab.x - box.left, off = at / box.width - .5;
      const side = Math.sign(Math.abs(off) > .12 ? off : grab.dx) || 1;
      Object.assign(grab, { side, at, down: grab.y - box.bottom + stub.offsetHeight, end: side > 0 ? 0 : box.width, reach: Math.min(150, box.width * .34) });
      stub.setPointerCapture(grab.id);
      tune(900, 40, x, y, turn, lift, give);
      card.style.setProperty('--side', side); pivot(grab.end, 0); paint();
      card.classList.add('pulled');
      last = performance.now(); frame = requestAnimationFrame(tick);
    });
    // Sideways the finger tears, whatever it drifts to afterwards; any other swipe scrolls. Browsers ask only once, on the first move.
    stub.addEventListener('touchmove', e => {
      if (!grab || !e.cancelable) return;
      const { clientX, clientY } = e.touches[0];
      grab.own ??= e.touches.length === 1 && Math.abs(clientX - grab.x) > Math.abs(clientY - grab.y);
      if (grab.own) e.preventDefault();
    }, { passive: false });
    const drop = e => {
      if (e.pointerId !== grab?.id) return;
      const pulled = grab.reach, up = e.type === 'pointerup';
      grab = null;
      if (!pulled) return;
      if (up) { swallow = true; setTimeout(() => { swallow = false; }, 60); } // the click that ends the drag of a mouse
      if (loose && up) {
        cancelAnimationFrame(frame); frame = 0;
        mend = setTimeout(whole, 4000);
        card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, detail: 1, clientX: e.clientX, clientY: e.clientY }));
        return;
      }
      for (const spring of Object.values(parts)) spring.to = 0;
      tune(300, 13, x, y, turn, lift, give);
    };
    for (const type of ['pointerup', 'pointercancel']) stub.addEventListener(type, drop);
    card.addEventListener('click', e => { if (swallow && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    addEventListener('pagehide', whole);
    // One corner comes loose, as far as the first holes, and springs back.
    hints.set(stub, () => {
      if (grab || frame || calm.matches || card.matches('.torn')) return;
      card.style.setProperty('--side', 1); pivot(0, 0); card.classList.add('pulled');
      tune(150, 13, turn, lift, y, give);
      turn.to = 3.8; lift.to = .85; y.to = 2; give.to = -.3;
      last = performance.now(); frame = requestAnimationFrame(tick);
      setTimeout(() => { if (!grab) for (const spring of Object.values(parts)) spring.to = 0; }, 300);
    });
  }
  // Under a mouse the stub answers. A thumb learns it once, from the first ticket whose stub comes to rest in the middle of the window.
  if (matchMedia('(hover: none)').matches && hints.size) {
    let timer = 0, resting = null;
    const wait = () => { clearTimeout(timer); if (resting) timer = setTimeout(() => { hints.get(resting)(); done(); }, 500); };
    const eye = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) { if (isIntersecting) resting = target; else if (resting === target) resting = null; }
      wait();
    }, { rootMargin: '-25% 0px' });
    const done = () => { clearTimeout(timer); eye.disconnect(); removeEventListener('scroll', wait); for (const stub of hints.keys()) stub.removeEventListener('pointerdown', done); };
    addEventListener('scroll', wait, { passive: true });
    for (const stub of hints.keys()) { eye.observe(stub); stub.addEventListener('pointerdown', done); }
  }
})();
