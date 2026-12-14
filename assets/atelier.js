// Render at a fixed 1800 × 2400 design size, scaled down for the preview.
(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const shop = document.querySelector('#atelier');
  const view = shop.querySelector('#printView');
  const sky = shop.querySelector('#printSky');
  const title = shop.querySelector('#printTitle');
  const preview = shop.querySelector('canvas');
  const save = shop.querySelector('[data-print-save]');
  const status = shop.querySelector('[data-print-status]');
  const original = status.textContent;
  const en = document.documentElement.lang === 'en';
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const night = () => document.documentElement.dataset.theme === 'dark';
  const positions = {
    // Left edge of the square crop, then x, y, width and height of the moving part.
    flight: [705, 976, 66, 193, 261],
    lake: [700, 972, 395, 114, 154],
    rail: [631, 822, 460, 362, 44],
    pass: [684, 984, 223, 152, 152]
  };

  let art;
  let sequence = 0;
  let frame;
  let exporting = false;
  let observer;
  let independentSky = false;
  const image = async file => {
    const img = new Image();
    img.src = new URL(file, base).href;
    await img.decode();
    return img;
  };

  // Balance long captions at the word boundary closest to the optical centre.
  function drawTitle(ctx, text) {
    ctx.font = '900 324px "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = '-10px';
    ctx.textAlign = 'center';
    const width = s => {
      const m = ctx.measureText(s);
      return Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight, 1);
    };
    const words = text.split(/\s+/);
    let lines = [text];
    let widest = width(text);
    if (widest > 2750) {
      for (let i = 1; i < words.length; i++) {
        const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
        const size = Math.max(...pair.map(width));
        if (size < widest) {
          lines = pair;
          widest = size;
        }
      }
    }
    const sx = Math.min(1.25 / lines.length, 1620 / widest);
    const metrics = lines.map(line => ctx.measureText(line));
    const step = 360 / lines.length;
    const height = Math.max(1, ...metrics.map(m => m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
    const sy = Math.min(1.15 / lines.length, (step - 24) / height, sx * 1.85);
    ctx.save();
    ctx.translate(900, 1954 - (lines.length - 1) * step / 2);
    ctx.scale(sx, sy);
    lines.forEach((line, i) => {
      const m = metrics[i];
      const centre = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
      ctx.fillText(line, centre, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 + i * step / sy);
    });
    ctx.restore();
  }

  function render(canvas) {
    const ctx = canvas.getContext('2d');
    const scale = canvas.width / 1800;
    const {landscape, vehicle, key, name} = art;
    const [left, x, y, w, h] = positions[key];
    const paper = '#fff8e7', red = '#d63720', ink = '#0d2230';
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 1800, 2400);
    ctx.save();
    ctx.translate(66, 66);
    ctx.scale(1668 / 650, 1668 / 650);
    ctx.beginPath();
    ctx.rect(0, 0, 650, 650);
    ctx.clip();
    ctx.drawImage(landscape, -left, 0, 1440, 650);
    ctx.drawImage(vehicle, x - left, y, w, h);
    if (key === 'flight') ctx.drawImage(vehicle, 793 - left, 278, 43, 58);
    ctx.restore();

    ctx.fillStyle = ink;
    const headline = (title.value.trim() || name).toLocaleUpperCase(en ? 'en' : 'de-CH');
    drawTitle(ctx, headline);
    ctx.fillRect(66, 2174, 1668, 5);
    ctx.fillStyle = red;
    ctx.fillRect(66, 2228, 110, 110);
    ctx.fillStyle = paper;
    ctx.fillRect(88, 2273, 66, 20);
    ctx.fillRect(111, 2250, 20, 66);
    ctx.fillStyle = ink;
    ctx.font = 'bold 48px "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = '0px';
    ctx.textAlign = 'left';
    ctx.fillText('Schweiz   Suisse   Svizzera   Svizra', 214, 2300);
    ctx.textAlign = 'right';
    ctx.font = '46px monospace';
    ctx.fillText('0' + (view.selectedIndex + 1) + ' / 04', 1734, 2300);
  }

  function updateTitle() {
    if (!art) return;
    render(preview);
    preview.setAttribute('aria-label', [title.value.trim() || art.name, art.name, sky.selectedOptions[0].text].join(' · '));
  }

  async function load() {
    observer?.disconnect();
    const id = ++sequence;
    const {value: key, text: name, dataset} = view.selectedOptions[0];
    title.placeholder = name;
    art = null;
    save.disabled = true;
    preview.setAttribute('aria-busy', 'true');
    status.textContent = en ? 'Loading artwork…' : 'Motiv wird geladen …';
    try {
      const prefix = key === 'rail' ? '' : key + '-';
      const [landscape, vehicle] = await Promise.all([
        image(prefix + sky.value + '.webp'), image(dataset.vehicle + '.svg')
      ]);
      if (sequence !== id) return;
      art = {landscape, vehicle, key, name};
      updateTitle();
      status.textContent = original;
      if (motion.matches) {
        frame?.cancel();
        frame = preview.animate([{transform:'translate(8%, -4%) rotate(9deg)', opacity:.4}, {transform:'none', opacity:1}],
          {duration:540, easing:'cubic-bezier(.2,.8,.2,1)'});
      }
    } catch {
      if (sequence !== id) return;
      art = null;
      preview.getContext('2d')?.clearRect(0, 0, preview.width, preview.height);
      preview.setAttribute('aria-label', en ? 'Artwork unavailable' : 'Motiv nicht verfügbar');
      status.textContent = en ? 'Could not load scene. Pick another scene.' : 'Ladefehler. Wähle ein anderes Motiv.';
    } finally {
      if (sequence === id) {
        preview.removeAttribute('aria-busy');
        save.disabled = !art || exporting;
      }
    }
  }

  async function download() {
    if (exporting || !art) return;
    exporting = save.disabled = true;
    const id = sequence;
    try {
      const file = 'alpen-' + art.key + '-' + sky.value + '.png';
      const canvas = document.createElement('canvas');
      canvas.width = 1800;
      canvas.height = 2400;
      render(canvas);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG');
      const a = document.createElement('a');
      a.download = file;
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      if (sequence === id) status.textContent = en ? 'PNG download started.' : 'PNG-Download gestartet.';
    } catch {
      if (sequence === id) status.textContent = en ? 'Export failed. Please retry.' : 'Export fehlgeschlagen. Versuche es erneut.';
    } finally {
      exporting = false;
      save.disabled = !art;
    }
  }

  view.onchange = load;
  sky.onchange = () => { independentSky = true; load(); };
  title.oninput = () => { if (art) { updateTitle(); status.textContent = original; } };
  function turn(direction) {
    const count = view.options.length;
    view.selectedIndex = (view.selectedIndex + direction + count) % count;
    load();
  }

  // Direct manipulation of the sheet. Vertical page scrolling stays native.
  let grab;
  preview.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0 || !art) return;
    frame?.cancel();
    grab = {x: event.clientX, y: event.clientY, id: event.pointerId};
    preview.setPointerCapture(event.pointerId);
  };
  preview.onpointermove = event => {
    if (event.pointerId !== grab?.id || !motion.matches) return;
    const dx = Math.max(-120, Math.min(120, event.clientX - grab.x));
    preview.style.transform = 'translateX(' + dx * .58 + 'px) rotate(' + dx / 11 + 'deg)';
  };
  function release(event) {
    if (event.pointerId !== grab?.id) return;
    const dx = event.clientX - grab.x;
    const dy = event.clientY - grab.y;
    grab = null;
    const pose = preview.style.transform;
    preview.style.removeProperty('transform');
    if (event.type === 'pointerup' && Math.abs(dx) > Math.max(40, Math.abs(dy))) {
      turn(dx < 0 ? 1 : -1);
    } else if (pose && motion.matches) {
      frame = preview.animate([{transform:pose}, {transform:'none'}], {duration:260, easing:'ease-out'});
    }
  }
  preview.onlostpointercapture = preview.onpointercancel = preview.onpointerup = release;
  shop.querySelector('[data-print-next]').onclick = () => turn(1);
  save.disabled = true;
  save.onclick = download;
  document.querySelector('.postmark').onclick = () => {
    view.value = document.querySelector('.landscape .scenery:last-child').dataset.view;
    load();
  };
  function setSky() {
    if (independentSky) return;
    sky.value = night() ? 'night' : 'day';
    if (sequence) load();
  }
  setSky();
  document.addEventListener('themechange', setSky);
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) load();
    }, {rootMargin:'450px'});
    observer.observe(shop);
  } else load();
})();
