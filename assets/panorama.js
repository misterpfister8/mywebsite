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
  const dialog = document.querySelector('#focus');
  const open = document.querySelector('#focusOpen');
  const backdrop = dialog.querySelector('.focus-image');
  const caption = hero.querySelector('.view-title');
  const next = dialog.querySelector('[data-next-view]');
  const views = [
    ['flight', t('Alpenflug', 'Alpine flight'), 'balloon'],
    ['lake', t('Bergsee', 'Alpine lake'), 'sail'],
    ['rail', t('Viadukt', 'Viaduct'), 'train'],
    ['pass', t('Winterpass', 'Winter pass'), 'cabin'],
  ];
  let current = 0;
  let wanted = 0;
  let request = 0;

  const cinema = document.querySelector('#cinema');
  const screen = cinema.querySelector('.screen');
  const play = cinema.querySelector('[data-play]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const title = cinema.querySelector('h2');
  let paused = reduced.matches;
  let visible = false;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let weatherAt = 0;
  let weather;

  // A short run on the home page. Continuous playback requires opening the viewer.
  function tick(now) {
    if (last) elapsed += Math.min(100, now - last) / 1000;
    last = now;
    if (!cinema.open && elapsed >= 4.8) {
      if (root.dataset.theme === 'dark') weather.draw(elapsed, 0);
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
    if ((cinema.open || !reduced.matches || root.dataset.theme === 'dark') && typeof alpineWeather === 'function') {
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
    sync();
  }).observe(hero);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('themechange', () => {
    if (cinema.open) weather?.draw(elapsed, 1);
    else run();
  });
  reduced.addEventListener('change', () => {
    setPaused(reduced.matches);
    run();
  });

  // Move only within the illustrated area of the print.
  let drag;
  const center = .76;
  let position = center;
  function pan(offset) {
    position = Math.max(.56, Math.min(1, offset));
    screen.lastElementChild.style.setProperty('--pos', position * 100 + '%');
    screen.style.setProperty('--pines', (center - position) * 22 + '%');
  }
  screen.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    screen.setPointerCapture(event.pointerId);
    drag = {x: event.clientX, position};
  };
  screen.onpointermove = event => {
    if (!drag || !event.isPrimary) return;
    const range = screen.lastElementChild.offsetWidth - screen.offsetWidth;
    if (range > 0) pan(drag.position - (event.clientX - drag.x) / range);
  };
  screen.onlostpointercapture = () => { drag = null; };
  cinema.querySelector('[data-back]').onclick = () => change(-1);
  cinema.querySelector('[data-forward]').onclick = () => change(1);
  cinema.querySelector('[data-exit]').onclick = () => cinema.close();
  play.onclick = () => setPaused(!paused);
  cinema.onkeydown = event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      if (event.shiftKey) pan(position + direction * .04);
      else change(direction);
    }
  };
  document.querySelector('#expandView').onclick = () => {
    screen.replaceChildren(newScene());
    pan(center);
    title.textContent = views[current][1];
    cinema.showModal();
    setPaused(reduced.matches);
    run();
  };
  cinema.onclose = () => {
    if (cinema.open) return;
    screen.replaceChildren();
    run();
  };

  function describe() {
    title.textContent = views[current][1];
    caption.firstElementChild.textContent = '0' + (current + 1) + ' / 0' + views.length;
    caption.lastChild.textContent = ' ' + views[current][1];
    next.querySelector('span').textContent = views[current][1];
    next.setAttribute('aria-label', t('Nächste Landschaft', 'Next landscape') + ' · ' + views[current][1]);
  }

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
      const from = getComputedStyle(previous).transform;
      previous.getAnimations().forEach(a => { if (a.id === 'panorama-entry') a.cancel(); });
      previous.animate([{transform:from},{transform:'scale(1.18) translateX('+(-travel/2)+'%)'}],timing);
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

  async function change(step) {
    const id = ++request;
    wanted = (wanted + step + views.length) % views.length;
    describe();
    if (wanted === current) return;
    const [name, , vehicle] = views[wanted];
    const prefix = name === 'rail' ? '' : name + '-';
    const theme = root.dataset.theme;
    try {
      await Promise.all([preload(prefix + (theme === 'light' ? 'day' : 'night') + '.webp'), preload(vehicle + '.svg')]);
    } catch {
      if (id !== request) return;
      wanted = current;
      const error = t('Ladefehler', 'Load error');
      caption.lastChild.textContent = ' ' + error;
      next.querySelector('span').textContent = error;
      if (cinema.open) title.textContent = error;
      return;
    }
    if (id !== request) return;
    if (theme !== root.dataset.theme) return change(0);
    current = wanted;
    paint(landscape, step);
    if (dialog.open) paint(backdrop, step);
    if (cinema.open) {
      paint(screen, step);
      pan(center);
    }
    run();
    describe();
  }

  hero.querySelectorAll('[data-step]').forEach(button => {
    button.onclick = () => change(Number(button.dataset.step));
  });
  hero.querySelector('.view-switch').onkeydown = event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      change(event.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  next.onclick = () => change(1);
  // Move the sky and its hit target with the print. Vertical gestures stay native.
  const layers = [landscape, hero.querySelector('.sky-layer')];
  const returns = new Map();
  let touch;
  function releaseView() {
    if (touch?.moved) {
      for (const layer of layers) {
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
    if (event.touches.length !== 1 || event.target.closest('button,a,.hero-copy,.envelope')) return;
    const {clientX,clientY}=event.touches[0];
    touch={clientX,clientY,width:landscape.offsetWidth};
  }, {passive: true});
  hero.addEventListener('touchmove', event => {
    if (!touch || reduced.matches) return;
    const dx=event.touches[0].clientX-touch.clientX;
    const dy=event.touches[0].clientY-touch.clientY;
    if (!touch.moved && Math.abs(dx)<Math.max(6,2*Math.abs(dy))) return;
    const pull=Math.tanh(dx*5/touch.width);
    for (const layer of layers) {
      if (!touch.moved) returns.get(layer)?.cancel();
      layer.style.translate=pull*2.95+'%';
      layer.style.scale=1+Math.abs(pull)*.12;
    }
    touch.moved=true;
  }, {passive: true});
  hero.addEventListener('touchcancel', releaseView, {passive:true});
  hero.addEventListener('touchend', event => {
    if (!touch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    if (Math.abs(dx) > Math.max(50, 2 * Math.abs(end.clientY - touch.clientY))) change(-Math.sign(dx));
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
  const start = dialog.querySelector('[data-start]');
  const intervals = [...dialog.querySelectorAll('[data-minutes]')];
  const initial = minutes => ({minutes, left: minutes * 60000, until: 0});
  let timer = initial(25);
  let timeout;

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved && [5, 25, 50].includes(saved.minutes) &&
          Number.isSafeInteger(saved.left) && saved.left >= 0 && saved.left <= saved.minutes * 60000 &&
          Number.isSafeInteger(saved.until) && saved.until >= 0 && saved.until <= 8640000000000000) timer = saved;
    } catch { /* Storage may be unavailable. */ }
    render();
  }

  function save() {
    try { sessionStorage.setItem(key, JSON.stringify(timer)); } catch { /* Continue in memory. */ }
  }

  function render() {
    clearTimeout(timeout);
    const total = timer.minutes * 60000;
    if (timer.until) {
      timer.left = Math.min(total, Math.max(0, timer.until - Date.now()));
      if (!timer.left) {
        timer.until = 0;
        save();
      }
    }
    const running = Boolean(timer.until);
    const seconds = Math.ceil(timer.left / 1000);
    const pad = value => String(value).padStart(2, '0');
    const value = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
    const paused = !running && timer.left < total && timer.left > 0;
    const done = t('Geschafft!', 'Done!');
    time.textContent = value;
    progress.style.transform = 'scaleX(' + timer.left / total + ')';
    const message = running ? t('Bis ', 'Until ') + new Date(timer.until).toLocaleTimeString('de-CH', {hour:'2-digit', minute:'2-digit'})
      : !seconds ? done : paused ? t('Pausiert', 'Paused') : t('Wähle deine Fokuszeit.', 'Choose your focus time.');
    if (status.textContent !== message) status.textContent = message;
    start.textContent = running ? 'Pause' : paused ? t('Fortsetzen', 'Resume') : t('Starten', 'Start');
    label.textContent = running || paused ? value : !seconds ? done : originalLabel;
    open.classList.toggle('compact', label.textContent === originalLabel);
    open.classList.toggle('finished', !seconds);
    open.setAttribute('aria-label', label.textContent === originalLabel ? originalLabel : originalLabel + ' · ' + label.textContent);
    document.title = running || !seconds ? label.textContent + ' · ' + originalTitle : originalTitle;
    for (const button of intervals) {
      button.disabled = running;
      button.setAttribute('aria-pressed', String(Number(button.dataset.minutes) === timer.minutes));
    }
    if (running && !document.hidden) timeout = setTimeout(render, timer.left % 1000 || 1000);
  }

  function reset(minutes) {
    timer = initial(minutes);
    save();
    render();
  }
  start.onclick = () => {
    if (timer.until) {
      timer.left = Math.max(0, Math.min(timer.minutes * 60000, timer.until - Date.now()));
      timer.until = 0;
    } else timer.until = Date.now() + (timer.left || timer.minutes * 60000);
    save();
    render();
  };
  dialog.querySelector('[data-reset]').onclick = () => reset(timer.minutes);
  intervals.forEach(button => button.onclick = () => reset(Number(button.dataset.minutes)));
  document.addEventListener('visibilitychange', render);
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });

  function show() {
    backdrop.replaceChildren(newScene());
    dialog.showModal();
    sync();
    render();
  }
  open.onclick = show;
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (!dialog.open) backdrop.replaceChildren();
    sync();
  };
  function checkHash() {
    if (location.hash !== '#focus') return;
    history.replaceState(history.state, '', location.pathname + location.search);
    show();
  }
  window.addEventListener('hashchange', checkHash);
  describe();
  restore();
  run();
  checkHash();
  root.classList.add('has-panorama');
})();
