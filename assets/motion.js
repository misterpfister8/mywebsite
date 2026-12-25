/* Motion: reveal fallback, magnet, spotlight, tilt. No rAF while idle. */
(() => {
  'use strict';
  const doc = document;
  const rm = matchMedia('(prefers-reduced-motion: reduce)'), fq = matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = () => rm.matches;
  const fine = (e) => fq.matches && !reduced() && e.pointerType !== 'touch';
  const passive = { passive: true };
  const clamp = (v, max) => Math.max(-max, Math.min(max, v)).toFixed(2);
  const hasIO = 'IntersectionObserver' in window;

  // A cold graphics card builds its programs for up to half a second, and meanwhile the picture stands still. So the 3D engines start
  // one after the other and only while nothing moves: beside a landscape that runs live (a real graphics card) early, otherwise when one is needed.
  // The one whose picture is closest to the window comes first.
  const queue = [];
  let building = null, early = false, stirred = -1e3, alarm = 0;
  const stir = () => { stirred = performance.now(); };
  const rests = (ms = 250) => performance.now() - stirred > ms;
  const away = ({ places }) => Math.min(...places.map((el) => { const { top, bottom } = el.getBoundingClientRect(); return Math.max(0, top - innerHeight, -bottom); }));
  function engine(start, ...places) {
    const e = { start, places, needed: false };
    queue.push(e);
    turn();
    return () => { e.needed = true; clearTimeout(alarm); alarm = setTimeout(turn); }; // all that are needed at once compare their distance
  }
  function turn() {
    clearTimeout(alarm);
    const e = queue.filter((o) => o.needed || early).sort((a, b) => b.needed - a.needed || away(a) - away(b))[0];
    if (building || !e) return;
    if (!rests()) { alarm = setTimeout(turn, 260 + stirred - performance.now()); return; }
    queue.splice(queue.indexOf(e), 1);
    building = e;
    const done = () => { clearTimeout(late); if (building === e) { building = null; turn(); } }, late = setTimeout(done, 5000);
    e.start(done);
  }
  // Calls back once the graphics card has finished everything so far. Safari answers no question before that: there it gets the time it may need.
  function settled(gl, then, ms = 450) {
    const from = performance.now(), sync = 'GestureEvent' in window ? null : gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) { setTimeout(then, ms); return; }
    setTimeout(function look() {
      if (!gl.isContextLost() && performance.now() - from < 3000 && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) { setTimeout(look, 16); return; }
      gl.deleteSync(sync);
      then();
    }, 16);
  }
  let epoch = 0; // scroll/resize invalidate cached rects
  let holding = false; // the scroll holds the key of Wisperpfister down

  // One rect read per gesture; moves only write custom properties.
  function track(el, move, leave) {
    let rect = null, seen = -1;
    el.addEventListener('pointermove', (e) => {
      if (!fine(e)) return;
      if (!rect || seen !== epoch) { rect = el.getBoundingClientRect(); seen = epoch; }
      move(e.clientX - rect.left, e.clientY - rect.top, rect);
    }, passive);
    el.addEventListener('pointerleave', () => { rect = null; leave?.(); }, passive);
  }
  const set = (el, props) => { for (const k in props) el.style.setProperty(k, props[k]); };

  const bindMagnetic = (el) => track(el, (x, y, r) => {
    if (el.matches(':focus-visible')) return;
    set(el, { '--mag-x': `${clamp((x - r.width / 2) * 0.25, 8)}px`, '--mag-y': `${clamp((y - r.height / 2) * 0.3, 6)}px`, '--mx': `${x.toFixed(1)}px`, '--my': `${y.toFixed(1)}px` });
  }, () => { el.style.removeProperty('--mag-x'); el.style.removeProperty('--mag-y'); });

  // px on HTML elements; % of the box on SVG (footer wordmark).
  const bindSpotlight = (el) => {
    const pct = el instanceof SVGElement;
    track(el, (x, y, r) => set(el, pct
      ? { '--mx': `${(x / r.width * 100).toFixed(2)}%`, '--my': `${(y / r.height * 100).toFixed(2)}%` }
      : { '--mx': `${x.toFixed(1)}px`, '--my': `${y.toFixed(1)}px` }));
  };

  // No scroll-driven animations: html.no-sda, then .is-in once in view.
  function initReveals() {
    const items = [...doc.querySelectorAll('.reveal')];
    if (!items.length || CSS.supports?.('animation-timeline: view()')) return;
    const show = (el) => el.classList.add('is-in');
    if (hasIO) {
      const io = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (e.isIntersecting) { show(e.target); io.unobserve(e.target); }
      }), { threshold: 0.15, rootMargin: '99999px 0px -8% 0px' }); // passed by a jump = seen
      // On screen or above already: stays put.
      items.forEach((el) => { if (el.getBoundingClientRect().top < innerHeight) show(el); else io.observe(el); });
    } else items.forEach(show);
    doc.documentElement.classList.add('no-sda');
  }

  function initPrints() {
    const key = doc.querySelector('.app-teaser kbd');
    if (key) {
      const cap = doc.createElement('b'), top = 18;
      for (let i = 0; i <= top; i++) {
        const slice = doc.createElement('i');
        set(slice, {'--k':i / top, '--round':(i / top) ** 16});
        cap.append(slice);
      }
      cap.lastChild.append(key.firstChild);
      key.append(cap);
      // A tap is over before the key is down: it stays pressed for a moment.
      const link = key.closest('a');
      let up = 0;
      const press = () => { clearTimeout(up); link.classList.add('held'); };
      const release = () => { up = setTimeout(() => { if (!holding) link.classList.remove('held'); }, 140); };
      link.addEventListener('pointerdown', e => { if (!e.button) press(); });
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) link.addEventListener(type, release);
      link.addEventListener('keydown', e => { if (e.key === 'Enter') { press(); release(); } });
    }
    // The dots of a hidden word stand at equal distances, whatever its letters measure.
    doc.querySelectorAll('.secret').forEach(word => {
      const box = word.getBoundingClientRect(), size = parseFloat(getComputedStyle(word).fontSize), step = box.width / word.childElementCount;
      const offsets = [...word.children].map((letter, i) => { const r = letter.getBoundingClientRect(); return box.left + (i + .5) * step - r.left - r.width / 2; });
      offsets.forEach((x, i) => set(word.children[i], {'--off':(x / size).toFixed(3) + 'em'}));
    });
    const reset = el => {
      el.style.removeProperty('--tilt-x');
      el.style.removeProperty('--tilt-y');
    };
    doc.querySelectorAll('.hero, .tool-card, .app-teaser, .kiste-look, .platform-card').forEach(el => {
      track(el, (x,y,rect) => {
        set(el, {'--tilt-x':clamp(2*x/rect.width-1,1), '--tilt-y':clamp(2*y/rect.height-1,1)});
      }, () => reset(el));
    });
    // The pictures of the tickets come after everything the first screen needs, and only once they are close. The photographs that wait
    // for an engine, glass and silk, come earlier: whoever flicks through the page is there sooner than any engine, and whoever lands there needs them at once.
    const bring = (prints, ahead) => {
      const near = el => el.classList.add('near');
      if (!hasIO) return doc.querySelectorAll(prints).forEach(near);
      const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { near(e.target); io.unobserve(e.target); } }), {rootMargin:`${ahead}px`});
      doc.querySelectorAll(prints).forEach(el => io.observe(el));
    };
    const waiting = '.glass-photo, .app-teaser .sound-silk', load = () => { bring('.ticket-art', 600); bring(waiting, 2000); };
    bring(waiting, 0);
    if (doc.readyState === 'complete') load(); else addEventListener('load', load, {once:true});
    // A ticket is torn off on the side of the finger. The link is followed as usual; the page kept for "back" is whole again.
    doc.querySelectorAll('.tool-card').forEach(card => {
      // A finger that scrolls does not press, although Safari keeps :active for the whole drag.
      let press;
      const free = () => { clearTimeout(press); card.classList.remove('pressed'); };
      card.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') press = setTimeout(() => card.classList.add('pressed'), 80); }, {passive:true});
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) card.addEventListener(type, free, {passive:true});
      const mend = () => card.classList.remove('torn');
      card.addEventListener('click', e => {
        if (reduced() || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const {left, width} = card.getBoundingClientRect();
        card.style.setProperty('--side', e.detail && e.clientX < left + width / 2 ? -1 : 1);
        card.classList.add('torn');
        setTimeout(mend, 4000);
      });
      addEventListener('pagehide', mend);
    });
  }

  // The pinned stages of the home page (home.css).
  function initHold() {
    // Enlarged words make a poster higher than the window: --own lets it rest on its foot, so that the link is in view.
    const posters = '.story-stage, .app-teaser, .app-slab', high = ({ target }) => {
      const section = target.closest('section');
      set(section, {'--own':Math.max(...[...section.querySelectorAll(posters)].map(poster => poster.offsetHeight)) + 'px'});
    };
    const sizes = new ResizeObserver(entries => entries.forEach(high));
    doc.querySelectorAll(posters).forEach(poster => sizes.observe(poster));
    // The toolbar of an iPhone takes the ground of the layer on the lower edge of the window and keeps it as long as that layer stays, even under the
    // posters that cover it. A strip nobody sees carries the ground of the one on top (.bar, see theme.js).
    if (typeof navigator.standalone === 'boolean' && hasIO) {
      const grounds = [...doc.querySelectorAll('.project-story, .app-teaser, .app-slab, .app-teaser-section .baseline')], below = new Set();
      const strip = Object.assign(doc.createElement('i'), { className: 'bar foot' });
      const edge = new IntersectionObserver((entries) => {
        entries.forEach(({ target, isIntersecting: on }) => { below[on ? 'add' : 'delete'](target); });
        const top = grounds.findLast(el => below.has(el));
        strip.remove();
        if (top) { strip.style.background = getComputedStyle(top).backgroundColor; doc.body.append(strip); }
      }, { rootMargin: '-99% 0px 0px' });
      grounds.forEach(el => edge.observe(el));
    }
    // Wisperpfister answers the scroll while it holds still (--hold). The way through the hold is the finger: the key goes down and clicks, the
    // silk speaks as loud as the scroll is fast, and both let go before the next stage arrives. Backwards as well.
    const stage = doc.querySelector('.app-teaser'), next = stage?.nextElementSibling;
    if (!next || !hasIO) return;
    let top = 0, then = 0;
    const press = (down) => { holding = down; stage.classList.toggle('held', down); };
    const answer = ({ timeStamp: now }) => {
      const silk = stage.querySelector('.sound-silk').silk, hold = parseFloat(getComputedStyle(stage).getPropertyValue('--hold')) / 100; // none, NaN: nothing is pinned
      const way = 1 - (next.getBoundingClientRect().top / innerHeight - 1) / hold, down = !reduced() && way > .16 && way < .82;
      if (down !== holding) { press(down); silk?.breathe(down); }
      if (now - then < 190) return;
      if (down) { silk?.breathe(true); silk?.say(Math.min(1, .3 + Math.abs(scrollY - top) / (now - then) / 2)); } // breathe again: the pulse of the arrival may just have run out
      top = scrollY; then = now;
    };
    new IntersectionObserver((entries) => {
      if (entries.at(-1).isIntersecting) addEventListener('scroll', answer, passive); else { removeEventListener('scroll', answer); if (holding) press(false); }
    }).observe(stage);
  }

  // The game tables are a 3D engine of their own. It loads shortly before the first picture comes into view;
  // with reduced motion or on a data plan the still pictures stay until somebody presses a button.
  function initTables() {
    const tables = [...doc.querySelectorAll('[data-table]')], src = tables[0]?.dataset.engine;
    if (!src || !hasIO || !globalThis.WebGL2RenderingContext) return;
    const buttons = tables.flatMap((el) => [...el.querySelectorAll('button')]);
    const onerror = () => buttons.forEach((b) => { b.hidden = true; }); // no engine, no dead buttons
    const load = (onload = null, fail = onerror) => doc.head.append(Object.assign(doc.createElement('script'), { src, onload, onerror: fail }));
    if (reduced() || navigator.connection?.saveData) {
      const ask = ({ currentTarget: button }) => {
        buttons.forEach((b) => b.removeEventListener('click', ask));
        load(() => button.click());
      };
      buttons.forEach((b) => { b.hidden = false; b.addEventListener('click', ask); });
      return;
    }
    const needed = engine((done) => { doc.addEventListener('tablesopen', done, { once: true }); load(null, () => { onerror(); done(); }); }, ...tables);
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      near.disconnect();
      needed();
    }, { rootMargin: '1200px 0px' });
    const watch = () => tables.forEach((el) => near.observe(el));
    if (doc.readyState === 'complete') watch(); else addEventListener('load', watch, { once: true });
  }

  function init() {
    initPrints();
    initHold();
    initTables();
    initReveals();
    const magnets = doc.querySelectorAll('[data-magnetic]'), spots = doc.querySelectorAll('[data-spotlight]');
    if (magnets.length || spots.length || doc.querySelector('.kiste-game, .wisper-demo')) {
      const bump = () => { epoch++; };
      addEventListener('scroll', bump, { passive: true, capture: true });
      addEventListener('resize', bump, passive);
      magnets.forEach(bindMagnetic);
      spots.forEach(bindSpotlight);
    }
  }

  addEventListener('scroll', stir, { passive: true, capture: true });
  globalThis.Motion = Object.freeze({ reduced, engine, settled, stir, rests, early() { early = true; turn(); } });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
