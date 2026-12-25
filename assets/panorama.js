(() => {
  'use strict';
  const root = document.documentElement;
  const asset = new URL('.', document.currentScript.src);
  const t = (de, en) => root.lang.startsWith('en') ? en : de;
  const hero = document.querySelector('.hero');
  // Keep the text heading if the custom drawing cannot be loaded.
  const letters = new Image();
  letters.src = new URL('kilian.svg', asset).href;
  letters.decode().then(() => hero.classList.add('lettered')).catch(() => {});
  const landscape = hero.querySelector('.landscape');
  const deck = hero.querySelector('.deck');
  const dialog = document.querySelector('#focus');
  const open = document.querySelector('#focusOpen');
  const backdrop = dialog.querySelector('.focus-image');
  const caption = hero.querySelector('.view-title');
  const next = dialog.querySelector('[data-next-view]');
  // name, title, vehicle file, depth of the vehicle in the live picture, what portrait screens centre on
  const views = [
    // last: how low and how near the camera ends in the flight on a wide screen
    ['flight', t('Alpenflug', 'Alpine flight'), 'balloon', .9, 1050, [.3, .8]],
    ['lake', t('Bergsee', 'Alpine lake'), 'sail', .55, 1080, [.62, .78]],
    ['rail', t('Viadukt', 'Viaduct'), 'train', .6, 1040, [.96, .82]],
    ['pass', t('Winterpass', 'Winter pass'), 'cabin', .7, 1050, [.5, .78]],
  ];
  // The landscape stays the same for the visit, also after a change of language.
  const kept = 'mp.view.v1';
  let current = 0;
  try { current = Math.max(0, views.findIndex(([name]) => name === sessionStorage.getItem(kept))); } catch { /* the first one */ }
  let wanted = current;
  let request = 0;

  const cinema = document.querySelector('#cinema');
  const screen = cinema.querySelector('.screen');
  const play = cinema.querySelector('[data-play]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const title = cinema.querySelector('h2');
  const dark = () => root.dataset.theme === 'dark';
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
  let paused = reduced.matches;
  let visible = false;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let weatherAt = 0;
  let weather;

  /* The live picture (alps.js). Until its first frame, and wherever it cannot run, the still prints stay in charge. */
  let stage = null; // engine with its own canvas
  let live = null; // the same object once it has taken over
  let host = landscape;
  let departure = null; // frame a dialog opens from: the picture exactly where the page showed it
  let shift = 0, pace = 0, film = 0, travel = null, carried = [0, 0], laid = 1, told = -1, follow = null;
  let turning = false, leaving = false, retired = false;
  let share = 0; // how much of a focus session has passed

  // The part of the print inside the hero, plus sky up to the header. The still print ends lower and fades out there.
  // On a phone the copy stands in that sky, so it comes up slowly behind the lines.
  const copy = hero.querySelector('.hero-copy');
  /* The first scroll is a flight. The deck stays while the copy scrolls away as usual and takes the mist along;
     the camera moves in, the sun sinks, and then the paper forest rolls over the picture. */
  const geo = {x: 0, y: 0, k: 1, w: 1, h: 1, tall: 1, copy: 0, from: 0, flight: 0, crop: false};
  function survey() {
    const {offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h} = landscape;
    const tall = deck.offsetHeight, wide = deck.clientWidth, top = hero.getBoundingClientRect().top;
    const above = w > wide ? 0 : hero.offsetTop; // the sky goes on behind the header
    Object.assign(geo, {
      // These are whole pixels, the layout is not: one more on each side, or the page shines through at the edge.
      x: -x - 1, y: y + above, k: w / 1440, w: wide + 2, h: y + h + above, tall, crop: w > wide,
      copy: copy.getBoundingClientRect().bottom - top + above, name: (copy.querySelector('.masthead').getBoundingClientRect().right - x) / (w / 1440), flight: hero.offsetHeight - tall,
      from: Math.max(0, top + scrollY - Math.min(parseFloat(getComputedStyle(deck).top) || 0, innerHeight - tall)),
    });
    hero.style.setProperty('--tall', tall + 'px');
    hero.style.setProperty('--from', geo.from + 'px');
    hero.style.setProperty('--top0', copy.getBoundingClientRect().top + scrollY + 'px');
    lid();
  }
  // After a jump into the hero or a turn of the phone camera and mist stand where the page stands, without waiting for a scroll.
  const settle = () => { if (live && host === landscape) for (const [key, value] of [['dive', along()], ['fog', haze()]]) live.glide(key, value); };
  new ResizeObserver(() => { survey(); settle(); }).observe(deck);
  // No live picture on this machine: nothing to fly through, so the page is as short as it was.
  const land = () => { if (scrollY <= geo.from) root.classList.remove('voyage'); };
  // 0 at rest, 1 when the deck lets go, up to 1.6 while the forest covers it.
  const along = () => {
    const s = scrollY - geo.from;
    return geo.flight > 8 ? clamp(s / geo.flight) + .6 * clamp((s - geo.flight) / geo.tall) : 1.6 * clamp(s / geo.tall);
  };
  // While the picture stands behind it, the header needs no ground of its own. Its lettering turns light once the words have gone.
  // A still print leaves with the page: there it has none only at the very top, and on an upright screen it keeps the colour of the sky
  // until the landscape comes up to it.
  function lid() {
    const s = scrollY, gone = s - geo.from - geo.flight, bare = !geo.crop && (live ? gone < geo.tall - 120 : s < 8), late = !!live && s > geo.copy - 60;
    root.classList.toggle('aloft', bare && !late);
    root.classList.toggle('dusk', bare && late);
    if (!live) crown('', clamp((geo.y - 60 - gone) / 100));
  }
  // A stage below the next one is stuck in its place, so no browser scrolls to it. The keyboard finds it where it lies open.
  document.addEventListener('focusin', ({target}) => {
    const stage = target.closest('.story-stage, .app-teaser, .app-slab');
    if (!stage || !target.matches(':focus-visible') || getComputedStyle(stage).position !== 'sticky') return;
    requestAnimationFrame(() => {
      if (document.activeElement !== target) return;
      stage.style.animation = 'none';
      const pin = parseFloat(getComputedStyle(stage).top);
      stage.style.position = 'static';
      (stage.matches('.app-teaser') ? stage.closest('.app-teaser-section') : stage).scrollIntoView({behavior: 'instant'});
      const rest = stage.getBoundingClientRect().top - pin; // a stage higher than the window rests with its lower edge
      if (rest > 0) scrollBy({top: rest, behavior: 'instant'});
      stage.style.position = stage.style.animation = '';
    });
  });
  const reachIn = () => stage.at.dive * (geo.crop ? .17 : .3) + (stage.at.rush || 0);
  // The mist is there for the lines in front of it. On a poster they stand in the sky, so it clears.
  const haze = () => geo.crop ? 0 : 1;
  function heroShot(dive = stage?.at.dive ?? 0) {
    const {x, y, k, w, h, crop} = geo, rest = [x / k, -y / k, w / k, h / k];
    if (!dive) return {box: [x, -y, w, h], frame: rest};
    // At rest the subject stands beside the copy. Once the copy leaves, the camera turns to it and moves in, no nearer
    // than the highest summit allows. A phone shows a crop below the copy, which grows into a poster.
    const [, , , , middle, [low, near]] = views[current];
    const wide = crop ? clamp(650 * w / h, 460, rest[2]) : rest[2] * near, high = h * wide / w;
    const goal = crop ? [clamp(middle - wide / 2, 0, 1440 - wide), (650 - high) * .86, wide, high]
      : [Math.min(middle - wide * .58, 1520 - wide), Math.min(rest[1] + (rest[3] - high) * low, 40), wide, high];
    return {box: [x, -y, w, h], frame: Alps.mix(rest, goal, Alps.smooth(0, 1, dive))};
  }
  // The mist leaves with the lines that stand in it, always a hand below them.
  function dew() {
    const {k, h, copy, flight} = geo, {dive} = stage.at;
    if (!dive) return 1e4;
    const gone = dive * (flight || geo.tall), [, top, , high] = stage.frame;
    const foot = copy - gone; // on a wide window nothing of it is left when the last line reaches the header
    return top + Math.max(h + 150 * k - 2.1 * gone, foot + 96 - (geo.crop ? 0 : 3 * Math.max(0, 170 - foot))) / h * high;
  }
  // Full screen: a wide crop, or on a portrait screen a tall poster with more sky above and forest below.
  function fullShot() {
    const w = host.clientWidth, h = host.clientHeight, wide = clamp(650 * w / h, 460, 1125), tall = h * wide / w;
    const middle = dialog.open && w < h ? views[current][4] - 110 : views[current][4];
    return {box: [0, 0, w, h], frame: [clamp(middle - wide / 2, 0, 1440 - wide) + shift, (650 - tall) * .62, wide, tall]};
  }
  function layout() {
    if (host === landscape) { survey(); laid = geo.k; return heroShot(); }
    const shot = fullShot(), {reach = 1} = stage.at;
    laid = host.clientWidth / shot.frame[2];
    host.style.setProperty('--laid', laid * 1440 + 'px');
    if (departure && reach < 1) shot.frame = Alps.mix(departure, shot.frame, reach);
    return shot;
  }
  // How far the viewer may pan before a layer runs out of paper.
  function limits() {
    const rest = fullShot().frame, home = rest[0] - shift;
    return [(-88 - home) / 1.22, (1528 - home - rest[2]) / 1.22];
  }
  function step(dt) {
    let busy = false;
    const {at} = stage;
    if (host === landscape) {
      stage.frame = heroShot().frame;
      at.dew = dew();
      // The mist ends where the name ends, and the northern lights hang behind the words. Both set out from where the print has them (awake 0).
      const printed = [428, 746], high = geo.crop ? Math.max(0, geo.y / geo.k - 60) : 0, low = Math.min(200, high); // nearer than that the clouds stand in their way
      at.brink = geo.crop ? undefined : dark() ? printed : Alps.mix(printed, [Math.max(428, geo.name - 70), Math.max(746, geo.name + 150)], at.awake);
      at.loft = (low + (high - low) * at.awake) * (1 - Alps.smooth(0, .8, at.dive));
    } else Object.assign(at, {brink: undefined, loft: 0});
    at.dusk = .62 * Alps.smooth(.1, 1.3, at.dive);
    if (cinema.open && !paused) film += dt;
    travel?.(cinema.open ? film : null, at.reach, carried);
    if (host !== landscape) {
      if (!drag) {
        const [min, max] = limits(), edge = clamp(shift, min, max);
        shift += pace * dt;
        pace *= Math.exp(-dt / (edge === shift ? .34 : .06));
        if (edge !== shift) shift += (edge - shift) * -Math.expm1(-dt * 9);
        busy = Math.abs(pace) > 3 || Math.abs(edge - shift) > .3;
        if (!busy) pace = 0;
      }
      const sway = cinema.open && !paused ? 1 : 0;
      at.pan = shift * .22 + sway * Math.sin(film * .17) * 7;
      at.zoom = reachIn() + sway * .016 * (1 - Math.cos(film * .12));
      stage.frame = layout().frame;
    } else at.zoom = reachIn();
    return busy;
  }
  // The header of a phone is part of the poster: it takes the colour of the zenith, and iOS continues it behind the clock.
  let zenith = '', opened = '';
  const crowned = [document.querySelector('.site-header'), copy];
  function crown(colour, part) {
    if (colour !== zenith) for (const el of crowned) el.style.setProperty('--zenith', zenith = colour);
    if ((part = part.toFixed(2)) !== opened) for (const el of crowned) el.style.setProperty('--open', opened = part);
  }
  // Vehicles and the sun are page elements. They follow the same camera as the shader.
  const sky = hero.querySelector('.sky-layer');
  const disc = sky.querySelector('.day-switch');
  function place() {
    const scene = host.lastElementChild;
    if (!scene?.matches('.scenery')) return;
    const left = parseFloat(stage.canvas.style.left) || 0, top = parseFloat(stage.canvas.style.top) || 0;
    const [x, y, scale] = stage.where([0, 0], views[current][3]);
    scene.style.transform = `translate(${(left + x).toFixed(2)}px,${(top + y).toFixed(2)}px) scale(${(stage.k / laid * scale).toFixed(5)})`;
    if (host === landscape) {
      if (geo.crop && visible) crown(ceiling(), 1 - Alps.smooth(1.02, 1.22, stage.at.dive));
      const sun = stage.sun();
      disc.style.left = disc.style.top = '0';
      disc.style.width = 2 * sun.r + 'px';
      disc.style.transform = `translate(${(left + sun.x).toFixed(1)}px,${(top + sun.y).toFixed(1)}px)`;
      // The ring goes with the sun, and with everything else behind the mist.
      disc.style.setProperty('--set', clamp(Math.max(1.6 * (1 - Math.abs(1 - 2 * stage.hour)), 1.5 * (1 - Math.abs(1 - stage.at.veil)), 2.5 * stage.at.dive)).toFixed(3));
    }
    follow?.();
    if (bar.isConnected && ceiling() !== bar.style.background) bar.style.background = ceiling();
    if (Math.abs(stage.hour - told) > .003) {
      told = stage.hour;
      document.dispatchEvent(new CustomEvent('skylight', {detail: told}));
    }
  }
  // The sky at the upper edge. A focus session dims the scene (home.css, .focus-stage::before), so its sky is darker.
  function ceiling() {
    const veil = !dialog.open ? [1, 1, 1, 0] : dark() ? [.667, .667, .667, .333] : [.56, .525, .722, 0];
    const sky = Alps.mix(Alps.zenith(views[current][0], stage.hour), stage.mist, Alps.smooth(.35, .75, 1 - Math.abs(1 - stage.at.veil))); // and the mist between two landscapes
    return `rgb(${sky.map((v, i) => Math.round(255 * (v * veil[i] + veil[3] * [.027, .086, .141][i]))).join(', ')})`;
  }
  // iOS Safari paints its status bar in the colour of a layer fixed to the upper edge (theme.js) and the ground of its toolbar in that of
  // one at the lower edge: the sky goes on behind the clock, the foot of the picture behind the buttons.
  const [bar, foot] = ['bar', 'bar foot'].map(name => Object.assign(document.createElement('i'), {className: name}));
  function tint() {
    bar.remove();
    foot.remove();
    const box = cinema.open ? cinema : dialog.open ? dialog : null;
    if (!box || !live || typeof navigator.standalone !== 'boolean') return;
    bar.style.background = ceiling();
    box.append(bar, foot);
  }
  // 0 is day, 1 is night. A focus session moves the sun from there to the ridge.
  // By day a session starts in the late light, which goes better with the veil behind the clock than noon.
  const light = () => !dialog.open ? +dark() : dark() ? 1 - share / 2 : .4 + share * .1;
  const density = () => clamp(landscape.offsetWidth / 1440 * Math.min(devicePixelRatio, 2), 1, matchMedia('(pointer: coarse)').matches ? 1.2 : 1.5);

  async function ignite() {
    if (live || retired) return;
    if (!globalThis.Alps) return land();
    if (Alps.still()) return;
    stage ??= Alps.stage({layout, step, onframe: place, onlost: extinguish, onrestored: ignite});
    if (!stage) return land();
    const name = views[current][0];
    try {
      const scene = await stage.prepare(name, density());
      if (live || Alps.still()) return;
      if (name !== views[current][0]) return ignite();
      host = cinema.open ? screen : dialog.open ? backdrop : landscape;
      const page = host === landscape, known = !page || twin();
      Object.assign(stage.at, {t: light(), fog: page ? haze() : 0, bank: page ? -400 : 1100, veil: 0, pan: 0, zoom: 0, reach: 1, awake: Number(known), dive: 0});
      departure = null;
      shift = pace = 0;
      layout();
      stage.heading = null;
      stage.use(scene);
      stage.mount(host);
      // The print on the page and the sky above it (home.css) equal the first frame. They stay below while that fades in: only stars, northern lights and light are new.
      const print = host.lastElementChild.cloneNode();
      print.removeAttribute('style');
      print.classList.add('still');
      stage.canvas.before(print);
      live = stage;
      root.classList.add('live-alps');
      Motion.early();
      tint();
      lid();
      run();
      if (!known) live.glide('awake', 1, 2600, Alps.ease.soft);
      stage.canvas.animate({opacity: [0, 1]}, {duration: twin() ? 120 : 600, easing: 'ease-out'}).onfinish = () => {
        print.remove();
        if (live && host === landscape) live.follow('dive', along(), 6, .0004); // the print was taken at the top of the page. Moving off earlier would show two suns
      };
      setTimeout(hint, 3600);
    } catch {
      retired ||= !stage?.lost;
      extinguish();
    }
  }
  function extinguish() {
    live = null;
    host = landscape;
    // Whatever was under way ends here: a sunset, a pull, a change of landscape.
    departure = travel = pull = drag = null;
    leaving = turning = false;
    follow = null; document.querySelector('.sun-tip')?.remove(); // the hint has no sun to go with
    wanted = current;
    request++;
    describe();
    stage?.mount(null);
    if (stage?.gone) { stage = null; retired = true; }
    if (retired) land();
    // An open viewer or a running focus session carries on with the still print.
    for (const [box, picture] of [[cinema, screen], [dialog, backdrop]]) {
      box.classList.remove('leaving');
      if (box.open) picture.replaceChildren(newScene());
    }
    if (cinema.open) pan(center);
    tint();
    root.classList.remove('live-alps');
    lid();
    document.querySelectorAll('.scenery.still').forEach(print => print.remove());
    landscape.lastElementChild.style.transform = '';
    disc.removeAttribute('style');
    document.dispatchEvent(new CustomEvent('skylight', {detail: dark() ? 1 : 0}));
    run();
  }

  // A short run on the home page. Continuous playback requires opening the viewer.
  function tick(now) {
    if (last) elapsed += Math.min(100, now - last) / 1000;
    last = now;
    if (!cinema.open && elapsed >= 4.8) {
      if (dark()) weather.draw(elapsed, 0);
      else landscape.lastElementChild.querySelector(':scope > canvas')?.remove();
      weather = null;
      return;
    }
    // Vehicles travel on every display frame. Keep the weather on its own
    // clock so a single delayed frame cannot halve the animation rate.
    if (cinema.open) weather.travel(elapsed);
    if (elapsed+.001 >= weatherAt) {
      weather.draw(elapsed, cinema.open ? 1 : Math.min(1, elapsed * 3, 4.8 - elapsed));
      weatherAt = (Math.floor((elapsed+.001)*30)+1)/30;
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (live) {
      live.active = cinema.open || dialog.open || visible;
      live.loop = cinema.open && !paused;
      return;
    }
    if (!weather || document.hidden || dialog.open) return;
    if (cinema.open ? paused : reduced.matches || !visible) return;
    frame = requestAnimationFrame(tick);
  }

  function run() {
    const target = (cinema.open ? screen : landscape).lastElementChild;
    target.querySelector(':scope > canvas')?.remove();
    elapsed = 0;
    weatherAt = 1/30;
    weather = null;
    if (live) {
      film = 0;
      travel = host === landscape ? null : alpineTravel(host.lastElementChild);
      sync();
      if (!cinema.open) live.play(2900);
      return;
    }
    if ((cinema.open || !reduced.matches || dark()) && typeof alpineWeather === 'function') {
      weather = alpineWeather(target, cinema.open);
      if (cinema.open) weather?.travel(0);
      weather?.draw(0, cinema.open ? 1 : 0);
    }
    sync();
  }

  function setPaused(value) {
    paused = value;
    cinema.classList.toggle('playing', !paused);
    const label = paused ? t('Animation starten', 'Play animation') : t('Animation pausieren', 'Pause animation');
    play.title = label;
    play.setAttribute('aria-label', label);
    play.querySelector('path').setAttribute('d', paused ? 'M8 5l11 7-11 7Z' : 'M9 6v12M15 6v12');
    sync();
  }
  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (!visible) crown(zenith, 0);
    sync();
    if (visible) settle();
    if (visible && !live) whenQuiet(ignite);
  }).observe(hero);
  // The page came from its other language (transitions.js, before the first frame): the same picture has just been standing there.
  const twin = () => root.classList.contains('vt-twin');
  const whenQuiet = done => {
    if (twin() && !live) return done();
    // Setting up the landscape blocks a phone for a moment, so it waits until the name has been drawn.
    const idle = () => setTimeout(() => globalThis.requestIdleCallback ? requestIdleCallback(done, {timeout: 900}) : done(), Math.max(0, 1250 - performance.now()));
    if (document.readyState === 'complete') idle(); else addEventListener('load', idle, {once: true});
  };
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('themechange', () => {
    if (live) {
      // The mist takes the new page colour in the same frame; the sky follows at its own pace.
      live.paint();
      live.glide('t', light(), live.active ? 500 + 1100 * Math.abs(light() - live.at.t) : 0, Alps.ease.soft);
      if (!cinema.open) live.play(3200);
    } else if (cinema.open) weather?.draw(elapsed, 1);
    else run();
  });
  reduced.addEventListener('change', () => {
    setPaused(reduced.matches);
    if (reduced.matches && live) extinguish(); else run();
    if (!reduced.matches) ignite();
  });
  // The other print is fetched before the page turns, so the circle never opens on an empty sky.
  const otherPrint = theme => Promise.allSettled([preloadPrint(fileOf(views[current][0], theme)), preloadVehicle(views[current][2], theme)]);
  document.addEventListener('themeprepare', ({detail}) => { if (!live && visible) detail.wait(otherPrint(detail.theme)); });
  document.querySelectorAll('[data-theme-toggle],.day-switch,[data-sky]').forEach(button => {
    for (const type of ['pointerenter', 'pointerdown', 'focus']) button.addEventListener(type, () => { if (!live && visible) otherPrint(dark() ? 'light' : 'dark'); });
  });

  /* The sun is a handle. Pull it behind the ridge and night falls; pull the moon down and day breaks. */
  let pull = null, dragged = false, hinted = false;
  const grab = y => { hinted = dragged = true; touch = null; pull = {y, down: 1 - Math.abs(1 - 2 * live.at.t)}; live.glide('t', live.at.t); };
  function lower(y) {
    const down = clamp(pull.down + (y - pull.y) / live.sun().drop);
    live.glide('t', dark() ? 1 - down / 2 : down / 2);
    live.play(1500);
    if (down > .985) turn(0);
  }
  function release() {
    if (!pull) return;
    pull = null;
    const down = 1 - Math.abs(1 - 2 * live.at.t);
    if (down > .35) turn(620 * (1 - down));
    else live.glide('t', light(), 460, Alps.ease.out);
  }
  document.addEventListener('themeask', event => {
    const box = disc.getBoundingClientRect();
    if (!live || host !== landscape || !visible || turning || box.bottom < 90 || box.top > innerHeight) return;
    event.preventDefault();
    turn(300);
  });
  async function turn(ms) {
    if (turning) return;
    turning = true;
    pull = null;
    hinted = true;
    live.play(2600);
    // The new palette opens out of the sun while it still sinks: taking the picture for it costs the rest of its way.
    // The sun itself says when: on a busy device it sets later. The timer only helps if the picture stops altogether.
    await Promise.race([live.glide('t', .5, ms, Alps.ease.soft, 1 - 80 / ms), ms && new Promise(go => setTimeout(go, ms + 600))]);
    turning = false;
    if (!live) return;
    const at = live.sun(), box = live.canvas.getBoundingClientRect();
    document.dispatchEvent(new CustomEvent('themeflip', {detail: {x: box.left + at.x, y: box.top + at.y}}));
  }
  // Once, after the opening: the sun dips and comes back, which says that it can be moved.
  async function hint() {
    if (hinted || !live || !visible || host !== landscape || turning || pull) return;
    hinted = true;
    await live.glide('t', dark() ? .94 : .06, 420, Alps.ease.soft);
    if (live && !pull && !turning) live.glide('t', light(), 700, Alps.ease.soft);
  }
  sky.addEventListener('click', event => {
    if (!live) return;
    event.stopPropagation();
    if (!dragged) turn(480);
    dragged = false;
  }, true);
  disc.addEventListener('pointerdown', event => {
    dragged = false;
    if (!live || turning || event.pointerType === 'touch' || event.button !== 0) return;
    pull = {y: event.clientY, waiting: true};
    disc.setPointerCapture(event.pointerId);
  });
  disc.addEventListener('pointermove', event => {
    if (!pull || event.pointerType === 'touch') return;
    if (pull.waiting) {
      if (Math.abs(event.clientY - pull.y) < 4) return;
      grab(pull.y);
    }
    lower(event.clientY);
  });
  disc.addEventListener('lostpointercapture', () => { if (pull?.waiting) pull = null; else release(); });
  // Touch: only a pull downwards takes the sun, so the page still scrolls from here.
  let finger = null;
  disc.addEventListener('touchstart', event => {
    dragged = false;
    const {clientX, clientY} = event.touches[0];
    finger = live && !turning && event.touches.length === 1 && scrollY < innerHeight * .2 ? {clientX, clientY} : null;
  }, {passive: true});
  disc.addEventListener('touchmove', event => {
    if (!finger || !live) return;
    const {clientX, clientY} = event.touches[0], dy = clientY - finger.clientY;
    if (!pull && !dragged) {
      if (!event.cancelable || dy < 3 || dy < 1.4 * Math.abs(clientX - finger.clientX)) { finger = null; return; }
      grab(finger.clientY);
    }
    event.preventDefault();
    if (pull) lower(clientY);
  }, {passive: false});
  for (const type of ['touchend', 'touchcancel']) disc.addEventListener(type, event => {
    if (finger && dragged && event.cancelable) event.preventDefault();
    finger = null;
    release();
  });

  // Depth follows the pointer, and the scroll position flies the camera into the picture.
  hero.addEventListener('pointermove', event => {
    if (!live || event.pointerType !== 'mouse') return;
    live.follow('x', (event.clientX / innerWidth - .5) * 30, 4.5);
    live.follow('y', (event.clientY / innerHeight - .5) * 12, 4.5);
    live.play(1400);
  }, {passive: true});
  hero.addEventListener('pointerleave', () => { live?.follow('x', 0, 3); live?.follow('y', 0, 3); });
  addEventListener('scroll', () => {
    lid();
    if (!live || !visible || host !== landscape || landscape.querySelector('.still')) return; // while it fades in over its print it stays where that lies
    live.follow('dive', along(), 13, .0004);
    live.play(420);
  }, {passive: true});

  // Move only within the illustrated area of the print.
  let drag = null;
  const center = .76;
  let position = center;
  function pan(offset) {
    if (live) {
      const [min, max] = limits();
      shift = clamp(offset, min, max);
      pace = 0;
      return live.wake();
    }
    position = Math.max(.56, Math.min(1, offset));
    screen.lastElementChild.style.setProperty('--pos', position * 100 + '%');
    screen.style.setProperty('--pines', (center - position) * 22 + '%');
  }
  const overSun = event => {
    const sun = live.sun();
    return Math.hypot(event.clientX - sun.x, event.clientY - sun.y) < sun.r;
  };
  screen.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('.envelope')) return;
    screen.setPointerCapture(event.pointerId);
    if (live && !turning && overSun(event)) return grab(event.clientY);
    drag = {x: event.clientX, position, shift, seen: event.clientX, at: event.timeStamp};
    pace = 0;
  };
  screen.onpointermove = event => {
    if (!event.isPrimary) return;
    if (pull) return lower(event.clientY);
    if (live && !drag) { screen.classList.toggle('on-sun', overSun(event)); return; }
    if (!drag) return;
    if (live) {
      const [min, max] = limits(), to = drag.shift - (event.clientX - drag.x) / live.k, edge = clamp(to, min, max);
      shift = edge + (to - edge) * .3;
      const dt = Math.max(1, event.timeStamp - drag.at) / 1000;
      pace += ((drag.seen - event.clientX) / live.k / dt - pace) * Math.min(1, dt * 24);
      Object.assign(drag, {seen: event.clientX, at: event.timeStamp});
      return live.wake();
    }
    const range = screen.lastElementChild.offsetWidth - screen.offsetWidth;
    if (range > 0) pan(drag.position - (event.clientX - drag.x) / range);
  };
  screen.onlostpointercapture = event => {
    if (drag && event.timeStamp - drag.at > 90) pace = 0;
    drag = null;
    release();
    live?.wake();
  };
  cinema.querySelector('[data-back]').onclick = () => change(-1);
  cinema.querySelector('[data-forward]').onclick = () => change(1);
  cinema.querySelector('[data-exit]').onclick = () => leave(cinema);
  play.onclick = () => setPaused(!paused);
  cinema.onkeydown = event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      if (event.shiftKey) {
        if (live) { const [min, max] = limits(); pace = clamp((clamp(shift + direction * 60, min, max) - shift) / .34, -400, 400); live.wake(); }
        else pan(position + direction * .04);
      } else if (!event.repeat) change(direction);
    }
  };

  /* Opening a dialog moves the camera, not the page: the picture starts where the hero shows it. */
  const onPage = () => {
    const {left, top} = landscape.getBoundingClientRect(), {box: [x, y, w], frame} = heroShot(along()), k = w / frame[2];
    return [frame[0] - (left + x) / k, frame[1] - (top + y) / k, document.documentElement.clientWidth / k, innerHeight / k];
  };
  // How far the scroll has carried the vehicle on the page, in per cent of its size.
  function carry() {
    const vehicle = landscape.lastElementChild.querySelector('.vehicle'), {m41, m42} = new DOMMatrix(getComputedStyle(vehicle).transform);
    carried = [m41 / vehicle.offsetWidth * 100, m42 / vehicle.offsetHeight * 100];
  }
  function enter(el) {
    host = el;
    carry();
    travel = alpineTravel(el.lastElementChild);
    shift = pace = 0;
    live.at.reach = 0;
    live.at.dew = 1e4;
    live.follow('x', 0); live.follow('y', 0); live.glide('dive', 0, 900);
    live.mount(el);
    live.canvas.getAnimations().forEach(fade => fade.finish()); // the print it was fading in over stays on the page
    live.glide('reach', 1, 1050);
    live.glide('bank', 1100, 900, Alps.ease.soft);
    live.glide('fog', 0, 1000, Alps.ease.soft);
    tint();
  }
  function home() {
    if (!live || host === landscape) return;
    host = landscape;
    tint();
    departure = travel = null;
    shift = pace = 0;
    leaving = false;
    for (const [key, value] of [['reach', 1], ['fog', haze()], ['bank', -400], ['pan', 0], ['dive', along()]]) live.glide(key, value);
    live.mount(landscape);
  }
  // The landscape goes home in the step in which its dialog closes, whoever closes it. The close event is a task of its own: a frame without the landscape could come before it.
  for (const box of [cinema, dialog]) new MutationObserver(() => { if (!box.open) home(); }).observe(box, {attributeFilter: ['open']});
  let stood = 0; // Where the page stood: the keyboard of an iPhone pushes it away behind the dialog.
  const backInPlace = () => { if (scrollY !== stood) scrollTo({top: stood, behavior: 'instant'}); };
  async function leave(box) {
    backInPlace();
    if (!live || leaving || !box.open) return box.close();
    leaving = true;
    box.classList.add('leaving');
    departure = onPage();
    carry();
    live.glide('fog', haze(), 520, Alps.ease.soft);
    live.glide('bank', -400, 560, Alps.ease.soft);
    live.glide('dive', along(), 620);
    await live.glide('reach', 0, 620);
    if (leaving && box.open) box.close();
  }
  // The words leave first, then the camera moves. The class stays until the page is seen again.
  let parting = 0;
  const part = then => {
    if (parting) return;
    root.classList.add('wordless');
    parting = setTimeout(() => { parting = 0; then(); }, live && !reduced.matches ? 140 : 0);
  };
  const expand = document.querySelector('#expandView');
  expand.onclick = () => part(() => {
    if (live) departure = onPage();
    screen.replaceChildren(newScene());
    if (!live) pan(center);
    title.textContent = views[current][1];
    stood = scrollY;
    cinema.showModal();
    if (live) enter(screen);
    setPaused(reduced.matches);
    run();
    if (live && !reduced.matches) setTimeout(teach, 2000);
  });
  // The poster itself opens the viewer too, for everybody who taps on what they see.
  landscape.addEventListener('click', event => { if (live && !event.target.closest('button,a,.envelope')) expand.click(); });

  // Once per visit the viewer shows what can be pulled: the moon dips, with a line of text below it.
  let shown = false;
  async function teach() {
    if (shown || !cinema.open || !live || leaving || turning || drag || pull) return;
    shown = true;
    const tip = document.createElement('p');
    tip.className = 'sun-tip';
    tip.setAttribute('aria-hidden', 'true');
    const words = document.createElement('span');
    words.textContent = dark() ? t('Zieh den Mond nach unten', 'Pull the moon down') : t('Zieh die Sonne nach unten', 'Pull the sun down');
    tip.append(document.createElement('i'), words);
    cinema.append(tip);
    const half = words.offsetWidth / 2 + 16;
    follow = () => {
      const sun = live.sun(), x = parseFloat(live.canvas.style.left || 0) + sun.x, y = parseFloat(live.canvas.style.top || 0) + sun.y;
      tip.style.setProperty('--r', sun.r.toFixed(1) + 'px');
      tip.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      words.style.left = (clamp(x, half, Math.max(half, innerWidth - half)) - x).toFixed(1) + 'px'; // the words stay on the screen
    };
    follow();
    const done = () => { follow = null; tip.classList.add('gone'); setTimeout(() => tip.remove(), 400); };
    for (const type of ['pointerdown', 'keydown', 'click']) cinema.addEventListener(type, done, {once: true}); // the first act of the visitor
    setTimeout(done, 4200);
    await live.glide('t', dark() ? .84 : .16, 700, Alps.ease.soft);
    if (live && cinema.open && !pull && !turning) live.glide('t', light(), 900, Alps.ease.out);
  }
  cinema.oncancel = event => { if (live && !leaving) { event.preventDefault(); leave(cinema); } };
  cinema.onclose = () => {
    if (cinema.open) return;
    backInPlace();
    root.classList.remove('wordless');
    home();
    cinema.classList.remove('leaving');
    screen.replaceChildren();
    run();
    if (!live) ignite();
  };

  function describe() {
    title.textContent = views[current][1];
    caption.firstElementChild.textContent = '0' + (current + 1) + ' / 0' + views.length;
    caption.lastChild.textContent = ' ' + views[current][1];
    next.querySelector('span').textContent = views[current][1];
    next.setAttribute('aria-label', t('Nächste Landschaft', 'Next landscape') + ' · ' + views[current][1]);
  }

  const keep = () => { try { sessionStorage.setItem(kept, views[current][0]); } catch { /* only for this page */ } };

  function newScene() {
    const scene = document.createElement('div');
    scene.className = 'scenery';
    const vehicle = document.createElement('div');
    vehicle.className = 'vehicle';
    scene.append(vehicle);
    scene.dataset.view = views[current][0];
    return scene;
  }

  function paint(container, direction) {
    const scene = newScene();
    const previous = container.lastElementChild;
    // Reparenting the outgoing scene restarts its vehicle's arrival animation.
    while (container.firstElementChild !== previous) container.firstElementChild.remove();
    container.append(scene);
    if (reduced.matches || (cinema.open && paused)) previous.remove();
    else {
      // Keep the sun and the vehicle locked to the mountain as the camera banks.
      const travel = Math.sign(direction) * (cinema.open ? 4 : 9);
      const timing = {duration:860, easing:'cubic-bezier(.22,.68,.21,1)'};
      const {transform: from, opacity} = getComputedStyle(previous);
      previous.getAnimations().forEach(a => { if (a.id === 'panorama-entry') a.cancel(); });
      previous.animate([{transform:from,opacity},{opacity:1,offset:.2},{transform:'scale(1.18) translateX('+(-travel/2)+'%)',opacity:1}],timing);
      const transition = scene.animate([
        {opacity:0,transform:'scale(1.35) translateX('+travel+'%) rotate('+(-travel*.2)+'deg)'},
        {opacity:1,offset:.57},
        {opacity:1,transform:'none'}
      ],{...timing, id:'panorama-entry'});
      transition.onfinish = transition.oncancel = () => previous.remove();
    }
  }

  function preload(file) {
    const image = new Image();
    image.src = new URL(file, asset).href;
    return image.decode();
  }

  // Fetch the file the stylesheet will pick (see the image-set rules in home.css).
  const typed = CSS.supports('background-image', 'image-set(url("a.avif") type("image/avif"),url("a.webp") type("image/webp"))');
  const preloadPrint = (name, version = '') => typed
    ? preload(name + '.avif' + version).catch(() => preload(name + '.webp' + version))
    : preload(name + '.webp' + version);
  // The balloon is printed as well, by day and by night. The other vehicles are drawings.
  const preloadVehicle = (name, theme = root.dataset.theme) => name === 'balloon' ? preloadPrint(theme === 'light' ? 'balloon-day' : 'balloon-night', '?v=flug-2') : preload(name + '.svg');
  const phone = matchMedia('(max-width: 680px)');
  const fileOf = (view, theme) => (view === 'rail' ? '' : view + '-') + (theme === 'light' ? 'day' : 'night')
    + (!typed ? '' : cinema.open || dialog.open ? '-open' : phone.matches ? '-m' : '');

  function failed() {
    wanted = current;
    const error = t('Ladefehler', 'Load error');
    caption.lastChild.textContent = ' ' + error;
    next.querySelector('span').textContent = error;
    if (cinema.open) title.textContent = error;
  }

  async function change(step) {
    const id = ++request;
    wanted = (wanted + step + views.length) % views.length;
    describe();
    if (live) return sweep(id, step);
    if (wanted === current) return;
    const [name, , vehicle] = views[wanted];
    const theme = root.dataset.theme;
    try {
      await Promise.all([preloadPrint(fileOf(name, theme)), preloadVehicle(vehicle)]);
    } catch {
      if (id === request) failed();
      return;
    }
    if (id !== request) return;
    if (live || theme !== root.dataset.theme) return change(0); // the live picture has taken over while the print was on its way
    current = wanted;
    keep();
    paint(landscape, step);
    if (dialog.open) paint(backdrop, step);
    if (cinema.open) {
      paint(screen, step);
      pan(center);
    }
    run();
    describe();
  }

  // Bars of mist close over the old landscape; the next one is set up behind them.
  async function sweep(id, step) {
    const [name, , vehicle] = views[wanted];
    const ready = Promise.all([live.prepare(name, density()), preloadVehicle(vehicle)]);
    ready.catch(() => {});
    if (!live.at.veil) live.side = Math.sign(step) || 1;
    host.lastElementChild.classList.add('leaving');
    live.play(4000);
    live.heading = name;
    live.at.rush ??= 0;
    live.glide('rush', .11, 560, t => t * t);
    const ms = 580 * Math.abs(1 - live.at.veil) + 1;
    live.glide('near', 1, ms, Alps.ease.line);
    await live.glide('veil', 1, ms, Alps.ease.line);
    let scene;
    try { [scene] = await ready; } catch { if (id === request) failed(); }
    if (id !== request || !live) return;
    if (scene && wanted !== current) {
      current = wanted;
      keep();
      for (const box of new Set([landscape, host])) {
        const fresh = newScene();
        box.lastElementChild.replaceWith(fresh);
        fresh.animate({opacity: [0, 1]}, {duration: 420, delay: 160, fill: 'backwards'});
      }
      shift = pace = 0;
      live.use(scene);
      live.glide('rush', 0, 1700, t => 1 - (1 - t) ** 4);
      live.fit();
      run();
      describe();
    } else {
      host.lastElementChild.classList.remove('leaving');
      live.heading = views[current][0];
      live.glide('near', 1, 430, Alps.ease.line);
    }
    if (await live.glide('veil', 2, 860, Alps.ease.line) && live) live.glide('veil', 0);
  }

  hero.querySelectorAll('[data-step]').forEach(button => {
    button.onclick = () => change(Number(button.dataset.step));
  });
  hero.querySelector('.view-switch').onkeydown = event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      if (!event.repeat) change(event.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  next.onclick = () => change(1);
  // Move the sky and its hit target with the print. A sideways swipe belongs to the picture, whatever the finger drifts to
  // afterwards; any other one scrolls. Browsers ask only once, on the first move.
  const layers = [landscape, sky];
  const returns = new Map();
  let touch;
  function releaseView() {
    if (touch?.moved) {
      if (live) {
        live.follow('x', 0, 5);
        if (live.at.veil > 0 && live.at.veil < 1) live.glide('veil', 0, 260);
      } else for (const layer of layers) {
        const {translate,scale}=layer.style;
        layer.style.removeProperty('translate');
        layer.style.removeProperty('scale');
        if (!reduced.matches) returns.set(layer,layer.animate(
          [{translate,scale},{translate:'0%',scale:'1'}],
          {duration:410,easing:'cubic-bezier(.16,.8,.25,1)'}));
      }
    }
    touch=null;
  }
  hero.addEventListener('touchstart', event => {
    releaseView();
    if (event.touches.length !== 1 || event.target.closest('button:not(.day-switch),a,.hero-copy,.envelope')) return;
    const {clientX,clientY}=event.touches[0];
    touch={clientX,clientY,width:landscape.offsetWidth};
  }, {passive: true});
  deck.addEventListener('touchmove', event => {
    if (!touch) return;
    const dx=event.touches[0].clientX-touch.clientX;
    const dy=event.touches[0].clientY-touch.clientY;
    if (event.cancelable) {
      touch.own??=event.touches.length===1 && Math.abs(dx)>Math.abs(dy);
      if (touch.own) event.preventDefault();
    }
    if (reduced.matches || !touch.moved && Math.abs(dx)<Math.max(6,touch.own ? 0 : 2*Math.abs(dy))) return;
    if (live) {
      // The finger pulls the mist in from the side it comes from.
      if (live.at.veil < 1) {
        live.side = -Math.sign(dx) || 1;
        live.glide('veil', Math.min(.72, Math.abs(dx) / innerWidth * 1.15));
      }
      live.follow('x', -dx * .22, 12);
      live.play(1200);
      touch.moved = true;
      return;
    }
    const pull=Math.tanh(dx*5/touch.width);
    for (const layer of layers) {
      if (!touch.moved) returns.get(layer)?.cancel();
      layer.style.translate=pull*2.95+'%';
      layer.style.scale=1+Math.abs(pull)*.12;
    }
    touch.moved=true;
  }, {passive: false});
  hero.addEventListener('touchcancel', releaseView, {passive:true});
  hero.addEventListener('touchend', event => {
    if (!touch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    if (Math.abs(dx) > Math.max(50, touch.own ? 0 : 2 * Math.abs(end.clientY - touch.clientY))) {
      if (live) touch.moved = false;
      change(-Math.sign(dx));
    }
    releaseView();
  }, {passive: true});

  // Persist the deadline, so background throttling never adds time to a session.
  const key = 'mp.focus.v1';
  const originalTitle = document.title;
  const label = open.querySelector('span');
  const originalLabel = label.textContent;
  const time = dialog.querySelector('.time-left');
  const progress = dialog.querySelector('.time-track i');
  const status = dialog.querySelector('.focus-state');
  const spoken = document.querySelector('#focusDone');
  const start = dialog.querySelector('[data-start]');
  const intervals = [...dialog.querySelectorAll('[data-minutes]')];
  const choices = dialog.querySelector('.intervals');
  const custom = dialog.querySelector('[data-custom]');
  const customText = custom.querySelector('span');
  const customLabel = customText.textContent;
  const editor = dialog.querySelector('#durationEditor');
  const minutes = dialog.querySelector('#focusMinutes');
  const adjust = [...editor.querySelectorAll('[data-adjust]')];
  const session = dialog.querySelector('.focus-session');
  const extend = session.querySelector('[data-extend]');
  const clear = dialog.querySelector('[data-reset]');
  const resetLabel = clear.getAttribute('aria-label');
  const resetIcon = clear.querySelector('path');
  const resetPath = resetIcon.getAttribute('d');
  const maxMinutes = 180;
  const valid = n => Number.isInteger(n) && n >= 1 && n <= maxMinutes;
  const initial = minutes => ({minutes, left: minutes * 60000, until: 0});
  let timer = initial(25);
  let timeout;
  let awake = null; // screen wake lock while a session is on screen

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved && valid(saved.minutes) &&
          Number.isSafeInteger(saved.left) && saved.left >= 0 && saved.left <= saved.minutes * 60000 &&
          Number.isSafeInteger(saved.until) && saved.until >= 0 && saved.until <= Date.now() + saved.minutes * 60000) timer = saved;
    } catch { /* Storage may be unavailable. */ }
    render();
  }

  function save() {
    try { sessionStorage.setItem(key, JSON.stringify(timer)); } catch { /* Continue in memory. */ }
  }

  function display(seconds, duration = timer.minutes) {
    const pad = value => String(value).padStart(2, '0');
    time.classList.toggle('long-time', duration >= 100);
    time.textContent = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
  }

  function render() {
    clearTimeout(timeout);
    const total = timer.minutes * 60000;
    const done = t('Geschafft!', 'Done!');
    if (timer.until) {
      timer.left = Math.min(total, Math.max(0, timer.until - Date.now()));
      if (!timer.left) {
        timer.until = 0;
        save();
        finish();
      }
    }
    const running = Boolean(timer.until);
    const seconds = Math.ceil(timer.left / 1000);
    display(seconds);
    const paused = !running && timer.left < total && timer.left > 0;
    progress.style.transform = 'scaleX(' + timer.left / total + ')';
    const until = running && t('Bis ', 'Until ') + new Date(timer.until).toLocaleTimeString('de-CH', {hour:'2-digit', minute:'2-digit'});
    const message = running ? until
      : !seconds ? done : paused ? t('Pausiert', 'Paused') : t('Wähle deine Fokuszeit.', 'Choose your focus time.');
    if (status.textContent !== message) status.textContent = message;
    start.textContent = running ? 'Pause' : paused ? t('Fortsetzen', 'Resume') : t('Starten', 'Start');
    label.textContent = running || paused ? time.textContent : !seconds ? done : originalLabel;
    open.classList.toggle('compact', label.textContent === originalLabel);
    open.classList.toggle('finished', !seconds);
    // The name tells the state, not the countdown: a screen reader would read out every second.
    const name = label.textContent === originalLabel ? originalLabel : originalLabel + ' · ' + message;
    if (open.getAttribute('aria-label') !== name) open.setAttribute('aria-label', name);
    // A hidden tab shows the end time, which stays right without a single wake-up.
    document.title = running ? (document.hidden ? until : label.textContent) + ' · ' + originalTitle : !seconds ? done + ' · ' + originalTitle : originalTitle;
    if (running) editor.hidden = true;
    choices.hidden = running || !editor.hidden;
    if (!running && session.contains(document.activeElement)) start.focus();
    session.hidden = !running;
    dialog.classList.toggle('done', !seconds);
    share = running || paused || !seconds ? 1 - timer.left / total : 0;
    backdrop.style.setProperty('--p', share.toFixed(4));
    if (live && dialog.open && !turning) live.follow('t', light(), 2.4, .0006);
    keepAwake(running && dialog.open && !document.hidden);
    if (running) {
      session.querySelector('span').textContent = timer.minutes + ' min';
      extend.disabled = timer.minutes + 5 > maxMinutes;
    }
    const own = !intervals.some(button => Number(button.dataset.minutes) === timer.minutes);
    custom.setAttribute('aria-pressed', String(own));
    customText.textContent = own ? timer.minutes + ' min' : customLabel;
    clear.setAttribute('aria-label', editor.hidden ? resetLabel : t('Abbrechen', 'Cancel'));
    resetIcon.setAttribute('d', editor.hidden ? resetPath : 'm6 6 12 12M6 18 18 6');
    if (!editor.hidden) preview();
    lift();
    for (const button of intervals) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.minutes) === timer.minutes));
    }
    if (running) timeout = setTimeout(render, document.hidden ? timer.left : timer.left % 1000 || 1000);
  }
  // The session ends with the sun at the ridge. Someone reading the page hears it too.
  function finish() {
    if (!dialog.open) spoken.textContent = t('Fokuszeit vorbei.', 'Focus time is over.');
    live?.play(3000);
  }
  async function keepAwake(wanted) {
    if (!navigator.wakeLock || wanted === Boolean(awake)) return;
    if (!wanted) { const lock = awake; awake = null; if (lock !== true) lock.release().catch(() => {}); return; }
    awake = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (awake === true) { awake = lock; lock.onrelease = () => { if (awake === lock) awake = null; }; } else lock.release();
    } catch { awake = null; }
  }

  // Preview edits without discarding a paused session until the user confirms.
  function preview() {
    const value = minutes.value.trim();
    const n = /^[0-9]{1,3}$/.test(value) ? Number(value) : 0;
    const ok = valid(n);
    minutes.setAttribute('aria-invalid', String(!ok));
    const message = ok ? t('Eigene Dauer · 1–180 Minuten', 'Custom duration · 1–180 minutes')
      : t('Gib 1 bis 180 ganze Minuten ein.', 'Enter 1 to 180 whole minutes.');
    if (status.textContent !== message) status.textContent = message;
    if (ok) display(n * 60, n);
    else time.textContent = '––:––';
    progress.style.transform = 'scaleX(' + Number(ok) + ')';
    start.textContent = t('Starten', 'Start');
    adjust[0].disabled = !ok || n <= 1;
    adjust[1].disabled = !ok || n >= maxMinutes;
    return ok;
  }
  // A keyboard on the screen shrinks only the visual viewport. The lines then rise until the field for the own duration stands above it,
  // but never past the upper edge.
  const lines = editor.parentElement, view = globalThis.visualViewport;
  function lift(foot = view?.offsetTop + view?.height) {
    const risen = parseFloat(getComputedStyle(lines).translate.split(' ')[1]) || 0, {top, bottom} = editor.getBoundingClientRect();
    const over = editor.hidden || !view || view.scale > 1 ? 0 : Math.min(bottom + 16 - foot, top - 2) - risen;
    dialog.style.setProperty('--lift', Math.min(0, -over) + 'px');
  }
  for (const type of ['resize', 'scroll']) view?.addEventListener(type, () => lift());
  function cancelEdit() {
    editor.hidden = true;
    render();
    custom.focus();
  }
  function applyEdit() {
    if (!preview()) {
      minutes.focus();
      return false;
    }
    reset(Number(minutes.value));
    start.focus();
    return true;
  }
  custom.onclick = () => {
    minutes.value = String(timer.minutes);
    editor.hidden = false;
    render();
    // iOS pushes the whole page up unless the field is out of the way when it gets the focus. Its keyboard takes half of the screen, and
    // on a phone that lies on its side nearly all of it.
    const touch = matchMedia('(pointer: coarse)').matches, from = getComputedStyle(lines).translate;
    lines.style.transition = 'none';
    if (touch) lift(dialog.clientHeight > 400 ? dialog.clientHeight / 2 : 0);
    minutes.focus();
    minutes.select();
    const to = getComputedStyle(lines).translate;
    lines.style.transition = '';
    if (touch && !reduced.matches) lines.animate({translate: [from, to]}, {duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)'});
    if (touch) setTimeout(lift, 900);
  };
  minutes.oninput = preview;
  minutes.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyEdit();
    }
  };
  dialog.oncancel = event => {
    if (!editor.hidden) {
      event.preventDefault();
      cancelEdit();
    } else if (live && !leaving) {
      event.preventDefault();
      leave(dialog);
    }
  };
  editor.querySelector('[data-apply]').onclick = applyEdit;
  adjust.forEach(button => button.onclick = () => {
    const base = Number(minutes.value);
    minutes.value = String(Math.min(maxMinutes, Math.max(1, base + Number(button.dataset.adjust))));
    preview();
  });
  extend.onclick = () => {
    if (timer.until > Date.now() && timer.minutes + 5 <= maxMinutes) {
      timer.minutes += 5;
      timer.until += 300000;
      save();
    }
    render();
    if (extend.disabled || session.hidden) start.focus();
  };

  function reset(minutes) {
    editor.hidden = true;
    timer = initial(minutes);
    save();
    render();
  }
  start.onclick = () => {
    if (!editor.hidden && !applyEdit()) return;
    if (timer.until) {
      timer.left = Math.max(0, Math.min(timer.minutes * 60000, timer.until - Date.now()));
      timer.until = 0;
    } else {
      timer.until = Date.now() + (timer.left || timer.minutes * 60000);
      spoken.textContent = '';
    }
    save();
    render();
  };
  clear.onclick = () => editor.hidden ? reset(timer.minutes) : cancelEdit();
  intervals.forEach(button => button.onclick = () => reset(Number(button.dataset.minutes)));
  document.addEventListener('visibilitychange', render);
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });

  function openSession() {
    if (live) departure = onPage();
    backdrop.replaceChildren(newScene());
    stood = scrollY;
    dialog.showModal();
    if (live && !dark()) live.glide('t', light(), 1300, Alps.ease.soft);
    if (live) enter(backdrop);
    sync();
    render();
    live?.play(2900);
  }
  open.onclick = () => part(openSession);
  dialog.querySelector('[data-close]').onclick = () => leave(dialog);
  dialog.onclose = () => {
    if (!dialog.open) {
      backInPlace();
      root.classList.remove('wordless');
      editor.hidden = true;
      home();
      dialog.classList.remove('leaving');
      backdrop.replaceChildren();
      live?.follow('t', dark() ? 1 : 0, 3);
      if (!live) ignite();
    }
    sync();
    render();
  };
  function checkHash() {
    if (location.hash !== '#focus') return;
    history.replaceState(history.state, '', location.pathname + location.search);
    openSession();
  }
  window.addEventListener('hashchange', checkHash);
  if (current) landscape.lastElementChild.replaceWith(newScene());
  describe();
  restore();
  run();
  checkHash();
  survey(); // so that the header goes on in the state in which home.css has it until here
  root.classList.add('has-panorama');
})();
