/* The landscapes outside the hero: one below every page and the lake behind the sleep ring. alps.js draws them
   live once they come near; still prints stand in until then and wherever the engine cannot run. */
(() => {
  'use strict';
  const script = document.currentScript;
  const root = document.documentElement;
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
  const ramp = (a, b, n) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };

  let engine;
  const load = () => engine ??= globalThis.Alps ? Promise.resolve() : new Promise((done, fail) => {
    const tag = document.createElement('script');
    tag.src = script.dataset.engine;
    tag.onload = done;
    tag.onerror = fail;
    document.head.append(tag);
  });
  const whenQuiet = done => {
    const idle = () => globalThis.requestIdleCallback ? requestIdleCallback(done, {timeout: 600}) : setTimeout(done, 60);
    if (document.readyState === 'complete') idle(); else addEventListener('load', idle, {once: true});
  };

  /* Keeps one live picture in el: starts it near the window, lets it rest out of sight, gives its memory back far away.
     layout, values and rise describe the shot; still and clear show and drop the print; place follows every frame;
     free holds the start back while something else moves. */
  function live(el, {view, layout, values, rise, still = () => {}, clear = () => {}, place = () => {}, seen = () => {}, free = () => true}) {
    const self = {stage: null, visible: false};
    let starting = false, retired = false, late = 0;
    async function start() {
      if (self.stage || starting || retired) return;
      if (!free()) { setTimeout(start, 120); return; }
      starting = true;
      let next = null;
      try {
        await load();
        next = Alps.stage({layout, onframe: () => self.stage && place(self.stage), onlost: () => stop(true), onrestored: () => { next.dispose(); start(); }});
        if (!next) throw new Error('still');
        const {box, frame} = layout(), dense = box[2] / frame[2] * Math.min(devicePixelRatio, 2);
        const scene = await next.prepare(view, clamp(dense, 1, matchMedia('(pointer: coarse)').matches ? 1.2 : 1.5));
        self.stage = next;
        Object.assign(next.at, {fog: 0}, values());
        next.rise = rise;
        next.use(scene);
        next.mount(el);
        next.active = self.visible;
        el.classList.add('live');
        next.canvas.animate({opacity: [0, 1]}, 420).onfinish = () => { if (self.stage) clear(); };
        next.play(3800);
      } catch {
        retired = !next?.lost;
        next?.dispose();
        still();
      }
      clearTimeout(late);
      starting = false; late = 0;
    }
    function stop(stay) {
      const old = self.stage;
      if (!old) return;
      self.stage = null;
      if (old.gone) retired = true;
      old.mount(null);
      if (!old.lost && !old.gone) old.dispose();
      el.classList.remove('live');
      if (stay) still(); else clear();
    }
    // A busy page hears of several changes at once; the last one counts.
    new IntersectionObserver(entries => {
      if (!entries.at(-1).isIntersecting || self.stage) return;
      late ||= setTimeout(still, 650);
      whenQuiet(Motion.engine(done => start().then(done), el));
    }, {rootMargin: '1100px 0px'}).observe(el);
    new IntersectionObserver(entries => { if (!entries.at(-1).isIntersecting) stop(false); }, {rootMargin: '4000px 0px'}).observe(el);
    new IntersectionObserver(entries => {
      self.visible = entries.at(-1).isIntersecting;
      if (self.visible && !self.stage) still(); // scrolled faster than the engine starts
      if (!self.stage) return;
      self.stage.active = self.visible;
      if (self.visible) { seen(); self.stage.play(3800); }
    }).observe(el);
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => { if (event.matches) stop(true); else { retired = false; start(); } });
    return self;
  }

  /* The header belongs to the room right below it: it takes the colour of that wall, --room-wall, with its ink and its accent, and the browser
     goes on with it behind the clock (theme.js). The wide home page shows its dark stages through the header instead: staged, in core.css. */
  const header = document.querySelector('.site-header'), wide = () => innerWidth > 1100, stages = [...document.querySelectorAll('.project-story, .app-teaser-section')];
  const rooms = [...document.querySelectorAll('.project-story, .app-teaser, .app-slab, .app-teaser-section .baseline, .app-teaser-section .baseline-copy, .game-art, .game-roll, .kiste-look, .kiste-end, .wisper-page main, .wisper-page .tool-intro, .wisper-demo, :is(.home-page, .kiste-page) .site-footer')];
  const below = new Set(), PAINTS = ['--room-wall', '--room-ink', '--room-mark'];
  let strip, room = '', leaving, latest;
  // Between paper and a room the edge of the wall passes through the header, up or down like the room itself. The dusk at the end of the page has no edge: it fades.
  function draw(open) {
    const {top, bottom} = latest.getBoundingClientRect(), high = header.offsetHeight, dusk = latest.matches('.site-footer');
    const rising = open ? Math.abs(top - high) < Math.abs(bottom - high) : top >= high - 1, clip = rising ? 'inset(100% 0 0)' : 'inset(0 0 100%)';
    const steps = dusk ? [{opacity: 0}, {opacity: 1}] : [{opacity: 1, clipPath: clip}, {opacity: 1, clipPath: 'inset(0)'}];
    header.querySelector('.nav-shell').animate(open ? steps : steps.reverse(), {duration: dusk ? 300 : 240, easing: dusk ? 'ease' : 'cubic-bezier(.3,.6,.4,1)', pseudoElement: '::before'});
  }
  function enter() {
    clearTimeout(leaving);
    const open = wide() && stages.length, last = !open && getComputedStyle(header).position === 'sticky' && rooms.findLast(el => below.has(el));
    const style = last ? getComputedStyle(last) : null, paints = style?.getPropertyValue('--room-ink') ? PAINTS.map(name => style.getPropertyValue(name).trim()) : []; // no ink: paper
    root.classList.toggle('staged', wide() && (open ? below.size > 0 : paints.length > 0));
    if (paints.join() === room) return;
    latest = last || latest;
    if (!paints.length !== !room && !wide() && !matchMedia('(prefers-reduced-motion: reduce)').matches) draw(paints.length > 0);
    header.classList.toggle('in-room', paints.length > 0);
    paints.forEach((paint, i) => header.style.setProperty(PAINTS[i], paint)); // the last ones stay while they fade
    document.dispatchEvent(new CustomEvent('roomchange', {detail: paints[0] || ''}));
    room = paints.join();
  }
  function watchRooms() {
    strip?.disconnect();
    below.clear();
    const open = wide() && stages.length, at = open ? header.offsetHeight / 2 : header.offsetHeight + 1;
    strip = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) below[isIntersecting ? 'add' : 'delete'](target);
      clearTimeout(leaving);
      if (below.size || open) enter(); else leaving = setTimeout(enter, 160); // a narrow strip of paper between two rooms does not count
    }, {rootMargin: `${-at}px 0px ${at + (open ? 1 : 16) - innerHeight}px`});
    (open ? stages : rooms).forEach(el => strip.observe(el));
  }
  if (rooms.length) {
    watchRooms();
    addEventListener('resize', watchRooms, {passive: true});
    for (const name of ['themechange', 'lookchange']) document.addEventListener(name, () => { if (room) enter(); });
  }

  // By day the sun sets while the page ends, at night the moon comes up.
  const end = document.querySelector('.terminus');
  if (end) {
    const page = end.parentElement, vehicle = end.querySelector('.express'), view = end.dataset.view;
    const depth = {flight: .9, lake: .55, rail: .6, pass: .7, valley: .6}[view];
    const table = document.querySelector('.kiste-end'); // lies over the beginning of the landscape: kiste.css
    if (table) new MutationObserver(() => { if (room) requestAnimationFrame(enter); }).observe(table.querySelector('.game-art'), {childList: true}); // its live picture has the colours of the look, the photograph is always of wood. Safari knows them one frame later
    const dark = () => root.dataset.theme === 'dark';
    const tall = () => parseFloat(getComputedStyle(end).getPropertyValue('--ending')) || end.clientHeight; // without the sky behind the greeting: home.css
    // Whatever shows beyond the page's end takes the colour of the evening, but never above its beginning. The change repaints
    // the whole page (0.1 s in Safari), so it waits for a pause in the lower half; a rush to the end or to the top cannot wait.
    // On an iPhone the ground also shines through the toolbar of Safari: there it waits for the landscape itself.
    let low = false, rest = 0;
    const soon = typeof navigator.standalone === 'boolean' ? () => page.getBoundingClientRect().top < innerHeight * .65 : () => scrollY > (root.scrollHeight - innerHeight) / 2;
    const ground = () => root.classList.toggle('at-end', scrollY > 8 && (low || soon()));
    new IntersectionObserver(entries => { low = entries.at(-1).isIntersecting; if (low) ground(); }).observe(end.nextElementSibling);
    addEventListener('scroll', () => {
      clearTimeout(rest);
      if (scrollY < (low ? 9 : 160)) ground(); else rest = setTimeout(ground, 200);
    }, {passive: true});
    // Once the landscape has reached the header, that gives up its own ground (core.css, wide windows): first the sky is still as pale
    // as the page, 260 pixels further down it is evening. By day a still print stays as light as in the afternoon.
    const bar = document.querySelector('.site-header');
    let lines = [], under = [false, false, false];
    const lid = () => {
      const drawn = end.matches('.live'), late = under[1] && (dark() || drawn);
      root.classList.toggle('pale', under[0] && !late);
      root.classList.toggle('rosy', under[2] && !late && drawn); // the narrow header goes with the sky in two steps: home.css
      root.classList.toggle('evening', late);
      if (!wide() || table) enter();
    };
    const meet = () => {
      for (const line of lines) line.disconnect();
      under = [false, false, false];
      const sky = wide() || table ? 0 : end.clientHeight - tall(); // on a narrow window the greeting is as high as this
      const lap = table ? -parseFloat(getComputedStyle(page).marginTop) : 0; // no paper below the table: its edge meets the evening
      lines = [0, table ? 0 : sky * .55 || 260, ...sky ? [sky * .22] : []].map((deep, i) => {
        const y = bar.offsetHeight - lap - deep, line = new IntersectionObserver(entries => { under[i] = entries.at(-1).isIntersecting; lid(); }, {rootMargin: `${1 - y}px 0px ${y - innerHeight}px`});
        line.observe(page);
        return line;
      });
    };
    meet();
    addEventListener('resize', meet, {passive: true});
    // The still print of this landscape, in the format the browser knows.
    const typed = CSS.supports('background-image', 'image-set(url("a.avif") type("image/avif"),url("a.webp") type("image/webp"))');
    const still = () => {
      const url = type => `url("${new URL(`${view === 'rail' ? '' : view + '-'}${dark() ? 'night' : 'day'}${view === 'valley' ? '' : '-open'}.${type}`, script.src)}")`;
      page.style.setProperty('--land', typed ? `image-set(${url('avif')} type("image/avif"),${url('webp')} type("image/webp"))` : url('webp'));
      end.classList.add('near');
      lid();
    };
    // 0 when the first row shows at the lower edge of the window, 1 at the end of the page.
    const shown = () => clamp((innerHeight - page.getBoundingClientRect().top) / Math.min(page.offsetHeight, innerHeight * 1.4));
    const light = () => { const s = ramp(.2, 1, shown()); return dark() ? .58 + .42 * s : .34 * s; };
    // The trees come up last, so the view opens as the page scrolls in.
    const lift = () => -54 * (1 - shown());
    const follow = () => { picture.stage.follow('t', light(), 9, .0008); picture.stage.follow('lift', lift(), 14, .05); };
    // An upright screen steps closer to the subject instead of showing the whole width in miniature: core.css, for the print.
    const upright = matchMedia('(max-width: 680px), (max-aspect-ratio: 5/6)'), middle = {valley: 792, rail: 1000, flight: 1030, lake: 1090, pass: 990}[view];
    const scale = w => upright.matches ? Math.max(tall() / 690, w / 1440) : Math.max(w, 512) / 1440;
    const loft = () => upright.matches && !table && end.clientHeight > tall() + 1 ? -200 : 0; // no clouds behind the greeting of the home page
    const picture = live(end, {
      view, still, seen: follow, rise: table ? [-2, -1] : [0, view === 'flight' ? .16 : .32, 1],
      // Where the print already stands the live picture starts as its twin, at full day or in full moonlight, and only then finds its hour.
      values: () => ({loft: loft(), ...end.matches('.near') ? {t: dark() ? 1 : 0, lift: 0} : {t: light(), lift: lift()}}),
      clear: () => {
        const twin = end.matches('.near');
        end.classList.remove('near');
        lid();
        if (!picture.stage) { vehicle.removeAttribute('style'); return; }
        if (!twin) return;
        picture.stage.glide('t', light(), 1500, Alps.ease.soft);
        picture.stage.play(3200);
      },
      layout: () => {
        const w = end.clientWidth, h = end.clientHeight, k = scale(w);
        if (picture.stage) picture.stage.at.loft = loft();
        return {box: [0, 0, w, h], frame: [Math.min(1440 - w / k, (upright.matches ? middle : 720) - w / k / 2), Math.min(56, 650 - h / k), w / k, h / k]};
      },
      place: stage => {
        // Its box stays where the print has it: only the transform changes, which is no layout shift.
        const [x, y, size] = stage.where([0, 0], depth), w = end.clientWidth, h = end.clientHeight, k = scale(w);
        const left = upright.matches ? Math.max(w - 1440 * k, w / 2 - middle * k) : w / 2;
        vehicle.style.transform = `translate(${(x - left).toFixed(2)}px,${(y - h + 650 * k).toFixed(2)}px) scale(${(size * stage.k / k).toFixed(4)})`;
      },
    });
    addEventListener('scroll', () => { if (picture.stage && picture.visible) { follow(); picture.stage.play(1400); } }, {passive: true});
    page.addEventListener('pointermove', event => {
      if (!picture.stage || event.pointerType !== 'mouse') return;
      picture.stage.follow('x', (event.clientX / innerWidth - .5) * 34, 4);
      picture.stage.play(1200);
    }, {passive: true});
    page.addEventListener('pointerleave', () => picture.stage?.follow('x', 0, 3));
    document.addEventListener('themechange', () => {
      lid();
      if (end.matches('.near')) still();
      if (!picture.stage) return;
      picture.stage.paint();
      picture.stage.glide('t', light(), picture.visible ? 1000 : 0, Alps.ease.soft);
      if (picture.visible) picture.stage.play(3200);
    });
  }

  // The sky behind the sleep ring stands at the hour the dial shows: dawn from five to eight, dusk from half past five to nine.
  // A hand on the sun or the moon takes the sky along: the hour of that bead counts until it is let go.
  const shore = document.querySelector('.shore');
  if (shore) {
    const dial = shore.parentElement, clock = dial.querySelector('output');
    let sky = 1;
    const light = held => {
      const [h, m] = clock.textContent.split(':').map(Number), hour = held ?? h + m / 60;
      if (hour >= 0) sky = hour < 12 ? 1 - ramp(4.8, 8, hour) : ramp(17.4, 21.2, hour);
      return sky;
    };
    // The ring covers the middle: the shot is framed so that peak and village stand in the free strip on its right.
    const ring = dial.querySelector('.sleep-clock-wrap'), [top, wide, tall, peak] = [-40, 1000, 706, 1190];
    const picture = live(shore, {
      view: 'lake', rise: [-2, -1], values: () => ({t: light()}),
      free: () => performance.now() > 5000 || ring.matches('[data-ready]:not([data-dawn])'), // first the night passes on the dial
      layout: () => {
        const w = shore.clientWidth + 1, h = shore.clientHeight + 1;
        if (h > w * 1.1) { // The picture fills the whole card: sun or moon stand behind the dial, their halo around it.
          const cy = ring.offsetTop + ring.offsetHeight / 2, cx = ring.offsetLeft + ring.offsetWidth / 2;
          const k = Math.max(w / 470, (h - cy) / (668 - 232));
          return {box: [0, 0, w, h], frame: [1026 - cx / k, 232 - cy / k, w / k, h / k]};
        }
        const k = Math.max(w / wide, h / tall); // rounded: never a gap at the edge
        const free = (ring.offsetLeft + ring.offsetWidth - shore.offsetLeft + w) / 2;
        return {box: [0, 0, w, h], frame: [Math.min(peak - free / k, 1440 - w / k), top + (tall - h / k) / 2, w / k, h / k]};
      },
    });
    // The words above the dial are dark on a morning sky and light on a night sky.
    const dress = (t = light()) => {
      const sky = globalThis.Alps?.zenith?.('lake', t)?.map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      if (sky) dial.dataset.sky = .2126 * sky[0] + .7152 * sky[1] + .0722 * sky[2] > .2 ? 'day' : 'night';
    };
    new MutationObserver(() => dress()).observe(shore, {attributes: true, attributeFilter: ['class']});
    dial.addEventListener('daylight', ({detail}) => {
      const t = light(ring.matches('.is-dragging') ? detail[detail.active] / 60 : null);
      dress(t);
      if (!picture.stage) return;
      if (detail.active) picture.stage.follow('t', t, 7, .0008); else picture.stage.glide('t', t, 1500, Alps.ease.soft); // a hand, or a whole sunrise
      picture.stage.play(1900);
    });
  }
})();
