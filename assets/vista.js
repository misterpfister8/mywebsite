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
        next = Alps.stage({layout, onframe: () => self.stage && place(self.stage), onlost: () => stop(true), onrestored: start});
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
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || self.stage) return;
      late ||= setTimeout(still, 650);
      whenQuiet(Motion.engine(done => start().then(done)));
    }, {rootMargin: '1100px 0px'}).observe(el);
    new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stop(false); }, {rootMargin: '4000px 0px'}).observe(el);
    new IntersectionObserver(([entry]) => {
      self.visible = entry.isIntersecting;
      if (!self.stage) return;
      self.stage.active = self.visible;
      if (self.visible) { seen(); self.stage.play(3800); }
    }).observe(el);
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => { if (event.matches) stop(true); else { retired = false; start(); } });
    return self;
  }

  // By day the sun sets while the page ends, at night the moon comes up.
  const end = document.querySelector('.terminus');
  if (end) {
    const page = end.parentElement, vehicle = end.querySelector('.express'), view = end.dataset.view;
    const depth = {flight: .9, lake: .55, rail: .6, pass: .7, valley: .6}[view];
    const dark = () => root.dataset.theme === 'dark';
    // Whatever shows beyond the page's end takes the colour of the evening, but never above its beginning. The change repaints
    // the whole page (0.1 s in Safari), so it waits for a pause in the lower half; a rush to the end or to the top cannot wait.
    // On an iPhone the ground also shines through the toolbar of Safari: there it waits for the landscape itself.
    let low = false, rest = 0;
    const soon = typeof navigator.standalone === 'boolean' ? () => page.getBoundingClientRect().top < innerHeight * .65 : () => scrollY > (root.scrollHeight - innerHeight) / 2;
    const ground = () => root.classList.toggle('at-end', scrollY > 8 && (low || soon()));
    new IntersectionObserver(([entry]) => { low = entry.isIntersecting; if (low) ground(); }).observe(end.nextElementSibling);
    addEventListener('scroll', () => {
      clearTimeout(rest);
      if (scrollY < (low ? 9 : 160)) ground(); else rest = setTimeout(ground, 200);
    }, {passive: true});
    // Once the landscape has reached the header, that gives up its own ground (core.css, wide windows): first the sky is still as pale
    // as the page, 330 pixels further down it is evening.
    const bar = document.querySelector('.site-header');
    let lines = [];
    const meet = () => {
      for (const line of lines) line.disconnect();
      const under = [false, false];
      lines = [0, 330].map((deep, i) => {
        const y = bar.offsetHeight - deep, line = new IntersectionObserver(([entry]) => {
          under[i] = entry.isIntersecting;
          root.classList.toggle('pale', under[0] && !under[1]);
          root.classList.toggle('evening', under[1]);
        }, {rootMargin: `${1 - y}px 0px ${y - innerHeight}px`});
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
    };
    // 0 when the first row shows at the lower edge of the window, 1 at the end of the page.
    const shown = () => clamp((innerHeight - page.getBoundingClientRect().top) / Math.min(page.offsetHeight, innerHeight * 1.4));
    const light = () => { const s = ramp(.2, 1, shown()); return dark() ? .58 + .42 * s : .34 * s; };
    // The trees come up last, so the view opens as the page scrolls in.
    const lift = () => -54 * (1 - shown());
    const follow = () => { picture.stage.follow('t', light(), 9, .0008); picture.stage.follow('lift', lift(), 14, .05); };
    const picture = live(end, {
      view, still, seen: follow, rise: [0, view === 'flight' ? .16 : .32, 1],
      values: () => ({t: light(), lift: lift()}),
      clear: () => { end.classList.remove('near'); if (!picture.stage) vehicle.removeAttribute('style'); },
      layout: () => {
        // An upright screen steps closer to the subject instead of showing the whole width in miniature.
        const w = end.clientWidth, h = end.clientHeight, near = h > w, k = near ? h / 690 : Math.max(w, 512) / 1440;
        const middle = near ? {valley: 792, rail: 1000, flight: 1030, lake: 1090, pass: 990}[view] : 720;
        return {box: [0, 0, w, h], frame: [Math.min(1440 - w / k, middle - w / k / 2), Math.min(56, 650 - h / k), w / k, h / k]};
      },
      place: stage => {
        // Its box stays where the print has it (middle and bottom edge): only the transform changes, which is no layout shift.
        const [x, y, scale] = stage.where([0, 0], depth), w = end.clientWidth, k = Math.max(w, 512) / 1440;
        vehicle.style.transform = `translate(${(x - w / 2).toFixed(2)}px,${(y - end.clientHeight + 650 * k).toFixed(2)}px) scale(${(scale * stage.k / k).toFixed(4)})`;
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
