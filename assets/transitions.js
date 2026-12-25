/* Cross-document view transitions; links stay native. */
(() => {
  'use strict';
  const root = document.documentElement, order = { home: 0, grade: 1, sleep: 2, wisper: 3, kiste: 4, privacy: 5 };
  const $ = (s) => document.querySelector(s), rechner = (page) => page === 'grade' || page === 'sleep';
  let undo = [];
  // Chromium asks for this rule before it has evaluated the style sheets of a new page, and without it the transition is lost.
  document.head.append(Object.assign(document.createElement('style'), { textContent: '@view-transition { navigation: auto; }' }));
  // Smooth scrolling is for links within the page. Chromium would also roll all the way back to the old place on a return.
  root.style.scrollBehavior = 'auto';
  addEventListener('load', () => requestAnimationFrame(() => { root.style.scrollBehavior = ''; }), { once: true });
  const pageOf = (url) => {
    try {
      const { origin, pathname: p } = new URL(url, location.href);
      if (!url || origin !== location.origin) return null;
      return /\/(datenschutz|privacy)\//.test(p) ? 'privacy' : p.includes('/sechserrechner/') ? 'grade' : p.includes('/sleepcalculator/') ? 'sleep'
        : p.includes('/wisperpfister/') ? 'wisper' : p.includes('/spielchischte/') ? 'kiste' : /^\/(en\/)?$/.test(p) ? 'home' : null;
    } catch { return null; }
  };
  const cameFrom = () => globalThis.navigation?.activation?.from?.url || document.referrer;
  // A change of pages waits until the new one has been read to its end. Otherwise it is photographed without its lower part
  // and before the old place exists. Chromium up to 159 is content with the start of an expected element, so this one never comes.
  if (pageOf(cameFrom())) {
    const wait = Object.assign(document.createElement('link'), { rel: 'expect', href: '#end', blocking: 'render' });
    document.head.append(wait);
    document.addEventListener('readystatechange', () => wait.remove(), { once: true });
  }
  // The same page in the other language.
  const isTwin = (url) => !!pageOf(url) && pageOf(url) === pageOf(location.href) && new URL(url).pathname.startsWith('/en/') !== location.pathname.startsWith('/en/');
  const inView = (el, share = 0) => {
    const r = el?.getBoundingClientRect();
    return !!r?.width && Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > r.height * share;
  };
  // Something else may lie on top: the stages of the apps cover each other like cards.
  const onTop = (el) => {
    const r = el.getBoundingClientRect(), mid = (a, b, end) => (Math.max(a, 0) + Math.min(b, end)) / 2, hit = document.elementFromPoint(mid(r.left, r.right, innerWidth), mid(r.top, r.bottom, innerHeight)), card = el.closest('a') || el;
    return !hit || card.contains(hit) || hit.contains(card);
  };
  const restore = () => { undo.forEach((fn) => fn()); undo = []; };
  const wakeUp = () => { root.classList.remove('vt-out'); restore(); };
  function name(el, value) {
    if (!el) return;
    el.style.viewTransitionName = value;
    undo.push(() => { el.style.viewTransitionName = ''; });
  }
  // Moves a part of the transition, and leaves with it: a page out of the browser's cache would wear the old move on its next one.
  function animate(part, frames, options) {
    const move = root.animate(frames, { fill: 'both', ...options, pseudoElement: `::view-transition-${part}` });
    undo.push(() => move.cancel());
    return move;
  }
  const LIDS = ['aloft', 'pale', 'dusk', 'evening', 'staged']; // what the header may lie on without a ground of its own: core.css
  const PAINTS = ['--room-wall', '--room-ink', '--room-mark'], paintsOf = (header) => header?.matches('.in-room') ? PAINTS.map((paint) => header.style.getPropertyValue(paint)) : []; // the room it belongs to: vista.js
  // The header's pane of glass is part of the page's picture and lies below everything that travels, only its content has a
  // name. So a solid copy of the pane goes along in front of the travellers. Over a landscape there is none. It hangs in the
  // header itself: while Safari's toolbar comes back, nothing that is fixed or measured stands where the header does.
  function nameGround() {
    const header = $('.site-header'), r = header.getBoundingClientRect(), pane = document.createElement('i');
    if (r.bottom <= 0 || (innerWidth > 1100 && LIDS.some((lid) => root.classList.contains(lid)))) return;
    const tint = paintsOf(header)[0] || getComputedStyle(header).backgroundColor;
    pane.className = 'site-header';
    pane.style.cssText = `position:absolute;inset:0 0 auto;height:${r.height}px;z-index:-1;background:linear-gradient(${tint},${tint}) var(--bg);backdrop-filter:none;transition:none`;
    header.append(pane); undo.push(() => pane.remove());
    name(pane, 'header-ground');
  }
  // Reduced motion skips (false).
  function prepare(vt, from, to, twin) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { vt.skipTransition(); return false; }
    const type = twin ? 'twin' : !from || !to || from === to ? '' : order[to] > order[from] ? 'forward' : 'back';
    if (type) try { vt.types?.add(type); } catch {}
    return true;
  }
  // The browser may drop a transition before the page is revealed. Its promise rejects out of reach of any script.
  addEventListener('unhandledrejection', (e) => { if (/^Transition was/.test(e.reason?.message)) e.preventDefault(); });
  // Home: the picture of a card or the whole hero <-> result panel, stage <-> glyph. Never from something off
  // screen. Words that lie on the picture travel with it.
  function nameHome(tool, outgoing) {
    const bench = $('[data-workbench]'), stage = $('.glass-stage'), poster = rechner(tool) ? $('.hero') : null;
    const card = $(`[data-transition-card=${tool}]`), picture = card?.querySelector('.app-art, .ticket-art');
    const [p, q] = [picture, card?.querySelector('h3')].map((el) => el?.getBoundingClientRect()), art = p && q && p.bottom > q.top && p.top < q.bottom && p.right > q.left && p.left < q.right ? card : picture;
    const found = [art, card].find((el) => inView(el) && onTop(el));
    const table = found?.closest('[data-table]'), tray = table && trayOf(found), source = table && !tray ? null : found;
    const form = bench?.getClientRects().length ? bench.dataset.selection : $('.hero-visual')?.dataset.glassForm;
    if (source) name(source, `${tool}-tool`);
    else if (inView(poster, .3)) { // its headline fades in place, the snowy ridge below stays in front
      name(poster, `${tool}-tool`); name($('.hero-copy'), 'hero-copy'); name($('.tools-section'), 'hero-ridge');
    }
    if (inView(stage) && (!outgoing || form === tool)) name(stage, 'glass-core');
    if (outgoing && tray) cutOut(source, tray);
    if (source && tool === 'wisper') nameKey(outgoing);
  }
  // Spielchischte: the number board in the tray of the home page is the board on the stage of its own page. It flies there
  // in true perspective. The places of the tiles 1, 3, 9 and 7 as shares of the marker on the tray and of the stage. Then the
  // outline of the board on the stage.
  const TRAY = [[.333, .151], [.792, .195], [.724, .583], [.239, .534]], STAGE = [[.239, .177], [.761, .177], [.786, .693], [.214, .693]];
  const BOARD = [[-.02, .81], [.036, .134], [.05, .087], [.097, .038], [.128, .022], [.18, .014], [.838, .015], [.888, .029], [.93, .06], [.957, .102], [.964, .134], [1.02, .81], [.997, .882], [.976, .915], [.946, .94], [.909, .956], [.87, .961], [.11, .96], [.072, .949], [.024, .915], [-.005, .868]];
  // The matrix that lays the unit square onto four corners, clockwise from the top left.
  function lay([a, b, c, d]) {
    const p = b[0] - c[0], q = d[0] - c[0], r = a[0] - b[0] - q, s = b[1] - c[1], t = d[1] - c[1], u = a[1] - b[1] - t, det = p * t - q * s, g = (r * t - q * u) / det, h = (p * u - r * s) / det;
    return new DOMMatrix([b[0] - a[0] + g * b[0], b[1] - a[1] + g * b[1], 0, g, d[0] - a[0] + h * d[0], d[1] - a[1] + h * d[1], 0, h, 0, 0, 1, 0, a[0], a[1], 0, 1]);
  }
  // The affine part of four corners: across, down and their middle.
  const frame = (corners) => new DOMMatrix([[-1, 1, 1, -1], [-1, -1, 1, 1], [1, 1, 1, 1]].flatMap((signs) => [0, 1].map((k) => signs.reduce((sum, sign, i) => sum + sign * corners[i][k] / 4, 0))));
  // The same tiles as shares of the two photographs, by their shape: the upright one, and the wide one of the stage.
  const PRINTS = [[.9, [[.3857, .12], [.5547, .2116], [.3834, .3124], [.2143, .2146]]], [1.748, [[.1244, .3855], [.237, .3972], [.2203, .501], [.1012, .4879]]]];
  // The picture of the tray and the place of the board in it, in pixels from the marker. The live scene knows: its camera
  // follows pointer and thumb. A photograph covers its frame. Any other picture keeps it to itself, then nothing flies.
  function trayOf(mark) {
    const art = mark.parentElement, live = art.querySelector(':scope > canvas'), img = art.querySelector('img'), photo = live || img, { offsetLeft: x, offsetTop: y } = mark, { clientWidth: w, clientHeight: h } = art;
    const due = [...art.querySelectorAll('source[media]')].find((s) => matchMedia(s.media).matches) || img; // the one that would be loaded
    const [W, H] = live ? [live.width, live.height] : ['Width', 'Height'].map((side) => img[`natural${side}`] || +due.getAttribute(side.toLowerCase())), k = Math.max(w / W, h / H);
    const [left, top] = getComputedStyle(img).objectPosition.split(' ').map((part, i) => ([w, h][i] - [W, H][i] * k) * parseFloat(part) / 100);
    const corners = live ? globalThis.Tables?.stats.tables.kiste.corners?.()?.map(([u, v]) => [u * w, v * h])
      : PRINTS.find(([shape]) => Math.abs(W / H - shape) < .01)?.[1].map(([u, v]) => [left + u * W * k, top + v * H * k]);
    return corners ? { photo, area: [left - x, top - y, W * k, H * k], corners: corners.map(([u, v]) => [u - x, v - y]) } : null;
  }
  // The large board needs a moment to be painted. Until then the photographed one flies, cut out of its picture. The marker
  // is laid onto it, because its matrix is all that the next page gets to know.
  function cutOut(mark, { photo, area, corners }) {
    const { offsetWidth: w, offsetHeight: h } = mark, copy = document.createElement('canvas'), pen = copy.getContext('2d'), k = devicePixelRatio;
    const onto = lay(TRAY).multiply(lay(STAGE).inverse()), tilt = frame(corners).multiply(frame(TRAY.map(([u, v]) => [u * w, v * h])).inverse());
    Object.assign(copy, { width: w * 1.1 * k, height: h * 1.1 * k }).style.cssText = 'position:absolute;inset:-5%;width:110%;height:110%';
    pen.scale(k, k); pen.translate(w * .05, h * .05);
    for (const [u, v] of BOARD) { const p = onto.transformPoint({ x: u, y: v }); pen.lineTo(p.x / p.w * w, p.y / p.w * h); }
    pen.clip();
    pen.setTransform(pen.getTransform().multiply(tilt.inverse()));
    if (photo.naturalWidth !== 0) pen.drawImage(photo, ...area);
    vacate(mark, { corners });
    mark.append(copy); Object.assign(mark.style, { transform: tilt, transformOrigin: '0 0' });
    undo.push(() => { copy.remove(); mark.style.transform = mark.style.transformOrigin = ''; });
  }
  // While its board is away the tray shows the empty place, so there is never a second one.
  function vacate(mark, { corners }) {
    const onto = lay(corners).multiply(lay(STAGE).inverse()), line = BOARD.map(([u, v]) => { const p = onto.transformPoint({ x: u, y: v }); return [p.x / p.w, p.y / p.w]; });
    const [x, y, right, foot] = [Math.min, Math.max].flatMap((pick) => [0, 1].map((i) => pick(...line.map((p) => p[i])))), gap = document.createElement('i'), print = document.createElement('canvas'), pen = print.getContext('2d'), k = devicePixelRatio, edge = (right - x) * .03;
    const w = right - x + 2 * edge, h = foot - y + 2 * edge;
    Object.assign(print, { width: w * k, height: h * k }).style.cssText = 'width:100%;height:100%';
    gap.style.cssText = `position:absolute;left:${mark.offsetLeft + x - edge}px;top:${mark.offsetTop + y - edge}px;width:${w}px;height:${h}px`;
    pen.scale(k, k); pen.translate(edge - x, edge - y);
    pen.beginPath(); for (const p of line) pen.lineTo(...p); pen.closePath();
    Object.assign(pen, { fillStyle: '#1f0d07', strokeStyle: '#1f0d07', lineWidth: 2 * edge, lineJoin: 'round' }); pen.stroke(); pen.fill(); // with the rim, which the outline of the board leaves out
    pen.clip(); Object.assign(pen, { strokeStyle: '#0c0402', shadowColor: '#0c0402', shadowBlur: 6 * edge * k, shadowOffsetY: 2 * edge * k }); pen.stroke();
    gap.append(print); mark.parentElement.append(gap);
    const fill = () => gap.remove();
    undo.push(fill);
    return fill;
  }
  function nameBoard() {
    const stage = $('.kiste-stage');
    if (!stage) return;
    name($('[data-transition-target=kiste]'), 'none');
    if (!inView(stage, .3)) return;
    name(stage, 'kiste-tool');
    name($('[data-kiste-shuffle]'), 'kiste-shuffle'); // lies on the shadow of the board
    stage.parentElement.dataset.ready = ''; // or kiste.js drops the board onto the page a second time
  }
  // Both snapshots follow the same corners, so that the photographed and the painted board stay on top of each other.
  const seat = (part) => {
    const { transform, transformOrigin, width, height } = getComputedStyle(root, `::view-transition-group(${part})`), [cx, cy] = transformOrigin.split(' ').map(parseFloat);
    return { at: new DOMMatrix().translate(cx, cy).multiply(new DOMMatrix(transform)).translate(-cx, -cy), width: parseFloat(width), height: parseFloat(height) };
  };
  // The page of an app opens as a circle around the thing that flies there, and closes around its place on the way back. Both pages
  // stay opaque: nothing dissolves, so no moment of it is grey.
  function circle(back, [cx, cy], dy = 0) {
    const far = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight + dy - cy));
    const disc = (x, y, r) => `circle(${r}px at ${x}px ${y}px)`, hole = (x, y, r) => `path(evenodd, "M-9999 -9999H9999V9999H-9999ZM${x - r} ${y}A${r} ${r} 0 0 1 ${x + r} ${y}A${r} ${r} 0 0 1 ${x - r} ${y}Z")`;
    const open = (kind, part, at, shape) => {
      const { x, y } = at.inverse().transformPoint({ x: cx, y: cy }), way = [0, far].map((r) => ({ clipPath: shape(x, y, r) }));
      animate(`${kind}(${part})`, back ? way.reverse() : way, back ? { duration: 520, delay: 90, easing: 'cubic-bezier(.8, 0, .7, .34)' } : { duration: 520, delay: 0, easing: 'cubic-bezier(.3, .66, .2, 1)' });
    };
    return { disc, hole, open, whole: (kind, part) => animate(`${kind}(${part})`, [{ opacity: 1 }, { opacity: 1 }], { duration: 1, delay: 0, easing: 'linear' }) };
  }
  function fly(back) {
    const part = (kind) => `::view-transition-${kind}(kiste-tool)`, preset = document.getAnimations().filter((a) => a.effect.pseudoElement?.endsWith('(kiste-tool)'));
    const target = $(back ? '[data-table] [data-transition-card=kiste]' : '.kiste-stage'), [leaves, arrives] = ['old', 'new'].map((kind) => preset.some((a) => a.effect.pseudoElement === part(kind)));
    if (!target || !preset.length) return;
    const { transform, transformOrigin, width, height } = getComputedStyle(root, part('group')), [cx, cy] = transformOrigin.split(' ').map(parseFloat);
    const left = new DOMMatrix().translate(cx, cy).multiply(new DOMMatrix(transform)).translate(-cx, -cy), from = { x: left.e, y: left.f, width: parseFloat(width), height: parseFloat(height) };
    const to = arrives ? target.getBoundingClientRect() : from, { width: w, height: h } = back ? from : to;
    const play = (kind, frames, duration = 680) => animate(`${kind}(kiste-tool)`, frames, { duration });
    const hold = (style) => [style, style], spots = (box, shares) => shares.map(([u, v]) => [u * box.width, v * box.height]);
    // On its page the sun ends at the header.
    play('image-pair', hold({ clipPath: `inset(${$('.site-header').getBoundingClientRect().bottom - to.y}px -100vw -100vh)` }), 1);
    // The marker may be scaled together with its stage.
    const landing = () => (back ? trayOf(target)?.corners.map((p) => p.map((v) => v * to.width / target.offsetWidth)) : spots(to, STAGE));
    let end = leaves && arrives && landing();
    if (!end) return;
    const top = ['header-ground', 'site-header'].map((name) => [name, seat(name)]);
    preset.forEach((a) => a.cancel()); // a second animation of the opacity would tie the flight to the main thread
    document.getAnimations().forEach((a) => { if (/\(root\)$|-(old|new|image-pair)\((header-ground|site-header)\)$/.test(a.effect.pseudoElement)) a.cancel(); });
    const steps = Array.from({ length: 31 }, (_, i) => i / 30), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    const ease = (t) => (!back ? 1 - (1 - t ** 1.6) ** 4 : t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3);
    const start = spots(from, back ? STAGE : TRAY).map(([x, y]) => { const p = left.transformPoint({ x, y }); return [p.x - to.x, p.y - to.y]; });
    const mid = (quad) => [0, 1].map((k) => quad.reduce((sum, p) => sum + p[k] / 4, 0)), [mx, my] = mid(back ? end : start), { disc, hole, open, whole } = circle(back, [mx + to.x, my + to.y]);
    animate('old(root)', hold({ opacity: 1, zIndex: back ? 1 : 0 }), { duration: 1 }); whole('new', 'root'); open(back ? 'old' : 'new', 'root', new DOMMatrix(), disc);
    for (const [name, { at, width }] of top) if (width) { whole('old', name); whole('new', name); open('old', name, at, back ? disc : hole); open('new', name, at, back ? hole : disc); }
    const move = (kind, box, shares, opacity) => {
      const own = lay(spots(box, shares)).inverse(), way = () => steps.map((t) => ({ opacity: opacity(t), transform: `${lay(start.map((s, i) => s.map((v, k) => mix(v, end[i][k], ease(t))))).multiply(own)}` }));
      play(kind, hold({ width: `${box.width}px`, height: `${box.height}px` }), 1);
      const flight = play(kind, way());
      if (!back) return;
      let tray = trayOf(target), fill = vacate(target, tray);
      // The live scene may take over during the flight and show the tray from elsewhere, and its camera may still be on its way.
      (function wait() {
        if (flight.currentTime >= 600 || flight.playState === 'idle') { fill(); return; }
        const now = trayOf(target);
        if (now && `${now.corners}` !== `${tray.corners}`) { tray = now; end = landing(); flight.effect.setKeyframes(way()); fill(); fill = vacate(target, tray); }
        requestAnimationFrame(wait);
      })();
    };
    // One board gives way to the other within a frame or two: its last tile lies elsewhere, and a slow change would show it twice.
    move('old', from, back ? STAGE : TRAY, (t) => 1 - smooth(...(back ? [.94, 1] : [.5, .7]), t));
    if (!back) move('new', to, STAGE, (t) => smooth(.13, .17, t));
    // The sun rises behind the board once that has landed and sets before it leaves, together with the shadow. The window cuts it, so it must not travel.
    const sun = $('.kiste-sun')?.getBoundingClientRect(), x = sun ? sun.x + sun.width / 2 - to.x : .89 * w, y = sun ? sun.y + sun.height / 2 - to.y : .34 * h;
    const board = `M${BOARD.map(([u, v]) => `${u * w} ${v * h}`).join('L')}z`;
    play(back ? 'old' : 'new', steps.map((t) => {
      const r = 1.5 * w * (back ? 1 - smooth(0, .16, t) : Math.max(0, (t - .5) / .5) ** 2);
      return { clipPath: `path("${board}M${x - r} ${y}A${r} ${r} 0 0 1 ${x + r} ${y}A${r} ${r} 0 0 1 ${x - r} ${y}z")` };
    }), back ? 680 : 860);
  }
  // Wisperpfister: the key on the stage of the home page is the key on its own page. Where the corners of its top lie in the
  // window: there it is built in the page, which can be asked. Here it always stands the same way: from the middle of its
  // picture, in heights of that.
  const CAP = [[-.143, -.329], [.281, -.232], [.167, .132], [-.304, .01]];
  const flat = ({ x, y, width, height }, shares, unit = [width, height]) => shares.map(([u, v]) => [x + u * unit[0], y + v * unit[1]]);
  function capOf() {
    const drawn = $('.wisper-key .keycap')?.getBoundingClientRect(), key = $('.app-teaser kbd');
    if (drawn) return flat({ x: drawn.x + drawn.width / 2, y: drawn.y + drawn.height / 2 }, CAP, [drawn.height, drawn.height]);
    return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
      const pin = document.createElement('s');
      pin.style.cssText = `position:absolute;left:${u * 100}%;top:${v * 100}%;width:0;height:0`;
      (key.querySelector('i:last-child') || key).append(pin);
      const { x, y } = pin.getBoundingClientRect();
      pin.remove();
      return [x, y];
    });
  }
  // A name presses what is spatial flat. So the key of the home page lies in a layer with the same view, from the start:
  // moved later it would lose the place that scrolling has given it.
  function wrapKey() {
    const key = $('.app-teaser .app-art > kbd'), layer = document.createElement('span');
    if (!key) return;
    layer.style.cssText = 'position:absolute;inset:0;' + ['display', 'place-items', 'place-content', 'padding', 'perspective'].map((p) => `${p}:inherit`).join(';');
    key.before(layer); layer.append(key);
  }
  // The key, its silk and the words get names of their own, so that what bears the name of the tool is nothing but ground.
  function nameKey(outgoing) {
    const own = $('.wisper-demo'), key = own ? $('.wisper-key .keycap') : $('.app-teaser kbd');
    if (own) name($('.wisper-stage'), inView($('.wisper-stage'), .3) ? 'wisper-tool' : 'none');
    if (!inView(key, .3)) return;
    wrapKey();
    const silk = $(own ? '.wisper-demo .sound-silk' : '.app-teaser .sound-silk');
    name(own ? key : key.parentElement, 'wisper-key'); name(silk, 'wisper-silk');
    if (own) { name($('.tool-intro'), 'wisper-name'); name(own, 'wisper-words'); }
    else if ($('.app-teaser').style.viewTransitionName) document.querySelectorAll('.app-teaser :is(.tool-number, h3, p, .text-cta)').forEach((el, i) => name(el, `teaser-${i}`)); // on phones they stand below the picture
    if (!outgoing) return;
    // A marker is laid onto the top of the key: its matrix is all that the next page gets to know, and by its width whether the silk is still the photograph on black (home.css).
    const mark = document.createElement('i');
    mark.style.cssText = `position:fixed;top:0;left:0;width:${own || silk.dataset.silk && !silk.getAnimations().length ? 1 : 2}px;height:1px;transform-origin:0 0;transform:${lay(capOf())}`;
    document.body.append(mark); undo.push(() => mark.remove());
    name(mark, 'wisper-cap');
  }
  // Header, page and key change in one move: the page of the app lies in a circle around the place that the key has at home,
  // which opens on the way there and closes on the way back. Nothing dissolves, so no moment of it is grey. The key crosses the
  // window above it in true perspective, silk.js moves the silk after it (globalThis.KeyTrip and the event keytrip tell it from where and until when).
  let read = false;
  document.addEventListener('DOMContentLoaded', () => { wrapKey(); setTimeout(() => { read = true; }); }, { once: true });
  function flyKey(back) {
    const parts = ['wisper-tool', 'wisper-silk', 'wisper-key'], words = ['wisper-name', 'wisper-words'], top = ['header-ground', 'site-header'], MS = 760;
    const old = Object.fromEntries([...parts, ...words, ...top, 'wisper-cap'].map((part) => [part, seat(part)]));
    if (!old['wisper-cap'].width) return; // the key was not on screen
    const play = (kind, part, frames, duration = 1, delay = 0, easing = 'linear') => animate(`${kind}(${part})`, frames, { duration, delay, easing });
    const hold = (style) => [style, style], size = ({ width, height }) => ({ width: `${width}px`, height: `${height}px`, maxHeight: 'none', transformOrigin: '0 0', objectFit: 'fill' });
    // The default moves go: Safari shows them until the delay of ours is over. But those of the header's two groups hold it in its place while the toolbar comes back.
    document.getAnimations().forEach((a) => { if (/\((root|(wisper|teaser)-\w+)\)$|-(old|new|image-pair)\((header-ground|site-header)\)$/.test(a.effect.pseudoElement)) a.cancel(); });
    const stage = $(back ? '.app-teaser' : '.wisper-stage'), ground = stage.style.viewTransitionName ? stage : stage.querySelector('.app-art'), now = seat('wisper-tool').at, there = ground.getBoundingClientRect(), dx = now.e - there.x, dy = now.f - there.y; // what a toolbar covers counts here
    const box = (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return { x: x + dx, y: y + dy, width, height }; };
    for (const part of parts) {
      play('group', part, hold({ transform: 'none', width: '0px', height: '0px', zIndex: part === 'wisper-key' ? 1 : 0 }), MS);
      play('image-pair', part, hold({ overflow: 'visible', clipPath: 'none', isolation: 'isolate' }));
      play('old', part, hold({ ...size(old[part]), transform: `${old[part].at}` }));
      play('new', part, hold({ opacity: 0 }));
    }
    const print = old['wisper-cap'].width > 1; // only its light may be seen, as on the page
    if (print) play('group', 'wisper-silk', hold({ mixBlendMode: 'screen' }));
    const show = [{ opacity: 0 }, { opacity: 1 }], hide = [{ opacity: 1 }, { opacity: 0 }], soft = 'cubic-bezier(.16, 1, .3, 1)';
    play('old', 'root', hold({ opacity: 1, zIndex: back ? 1 : 0 })); play('new', 'root', hold({ opacity: 0 }));
    for (const part of top) { play('old', part, hold({ opacity: 1 })); play('new', part, hold({ opacity: 0 })); }
    words.forEach((part, i) => {
      if (back) play('old', part, hold({ opacity: 1 })); else play('new', part, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], 460, 150 + i * 130, soft);
    });
    for (let i = 0; i < 4; i++) if (back) play('new', `teaser-${i}`, show, 240, 380 + i * 50); else play('old', `teaser-${i}`, hide, 110);
    // The key of the home page is built as soon as that has been read. Until then everything stands where it was.
    const over = () => !root.classList.contains('vt-arrival'); // skipped
    (function start() {
      if (over()) return;
      if (!read || standing) { requestAnimationFrame(start); return; }
      const [tool, silk, key] = [ground, stage.querySelector('.sound-silk'), $(back ? '.app-teaser kbd' : '.wisper-key .keycap')].map((el, i) => box(i === 2 && back ? el.parentElement : el));
      const from = flat({ x: 0, y: 0 }, [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1]).map(([x, y]) => { const p = old['wisper-cap'].at.transformPoint({ x, y }); return [p.x / p.w, p.y / p.w]; }), to = capOf().map(([x, y]) => [x + dx, y + dy]);
      const put = ({ x, y }) => new DOMMatrix().translate(x, y), mid = (quad) => [0, 1].map((k) => quad.reduce((sum, p) => sum + p[k] / 4, 0)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
      play('new', 'wisper-tool', hold({ ...size(tool), transform: `${put(tool)}`, opacity: 1 })); play('new', 'root', hold({ opacity: 1 }));
      // At home the ground below the key is a picture of its own in front of the page: it gets a hole where the circle is
      const { disc, hole, open } = circle(back, mid(back ? to : from), dy);
      open(back ? 'old' : 'new', 'root', new DOMMatrix(), disc);
      open('old', 'wisper-tool', old['wisper-tool'].at, back ? disc : hole); open('new', 'wisper-tool', put(tool), back ? hole : disc);
      if (back) words.forEach((part) => open('old', part, old[part].at, disc));
      // The header changes its colours where the edge of the circle passes it
      for (const part of top) if (old[part].width) { play('new', part, hold({ opacity: 1 })); open('old', part, old[part].at, back ? disc : hole); open('new', part, old[part].at, back ? hole : disc); }
      // Off the ground, over the silk and down again
      const a = mid(from), b = mid(to), rise = Math.min(90, Math.hypot(b[0] - a[0], b[1] - a[1]) * .16);
      const ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3), spot = (t) => { const e = ease(t); return [mix(a[0], b[0], e), mix(a[1], b[1], e) - rise * Math.sin(Math.PI * e)]; };
      const steps = Array.from({ length: 41 }, (_, i) => i / 40), quad = (t) => { const e = ease(t), near = 1 + .18 * Math.sin(Math.PI * e), c = spot(t); return from.map((p, i) => p.map((v, k) => c[k] + near * mix(v - a[k], to[i][k] - b[k], e))); };
      const fly = (kind, own, seen, picture, opacity) => { const back_ = lay(own).inverse().multiply(picture); play(kind, 'wisper-key', hold(size(seen))); play(kind, 'wisper-key', steps.map((t) => ({ opacity: opacity(t), transform: `${lay(quad(t)).multiply(back_)}` })), MS); };
      fly('old', from, old['wisper-key'], old['wisper-key'].at, (t) => 1 - smooth(.47, .57, t)); // one key turns into the other where it is fastest
      fly('new', to, key, put(key), (t) => smooth(.41, .5, t));
      // The photographed silk stays until the living one hangs in the same place.
      let drawn = false;
      play('new', 'wisper-silk', hold({ ...size(silk), transform: `${put(silk)}` }));
      const begin = performance.now(), dissolve = () => { if (drawn || over()) return; drawn = true; play('old', 'wisper-silk', hide.map((f) => ({ ...f, mixBlendMode: 'plus-lighter' })), 140); play('new', 'wisper-silk', show.map((f) => ({ ...f, mixBlendMode: 'plus-lighter' })), 140); if (print) play('group', 'wisper-silk', [{ mixBlendMode: 'screen' }, { mixBlendMode: 'normal' }], 140, 0, 'step-end'); };
      setTimeout(dissolve, MS - 160);
      const { at, width, height } = old['wisper-silk'];
      globalThis.KeyTrip = { silk: { x: at.e - dx, y: at.f - dy, width, height }, key: a[0] - dx, end: begin + MS, spot: (time) => { const [x, y] = spot(Math.min(1, (time - begin) / MS)); return [x - dx, y - dy]; }, drawn: dissolve };
      document.dispatchEvent(new Event('keytrip'));
    })();
  }
  // The first picture of a new page takes Safari some 150 ms, and the clock of the transition runs meanwhile: most of the
  // movement was never seen. So everything stands still until frames follow each other quickly, 300 ms at most.
  let standing = false;
  function standStill() {
    const moves = document.getAnimations().filter((a) => a.effect.pseudoElement?.startsWith('::view-transition')), since = performance.now();
    let last = 0, quick = 0;
    moves.forEach((a) => a.pause());
    standing = true;
    requestAnimationFrame(function look(now) {
      quick = now - last < 40 ? quick + 1 : 0; last = now;
      if (quick < 2 && performance.now() - since < 300) { requestAnimationFrame(look); return; }
      standing = false;
      moves.forEach((a) => { if (a.playState === 'paused') a.play(); }); // not what a broken-off flight has taken back
    });
  }
  function still(live) {
    let gl = true; // a canvas handed to a worker throws, but can be copied as well
    try { gl = live.getContext('webgl2') || live.getContext('webgl'); } catch {}
    const copy = live.cloneNode(), probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!gl || !live.width || !live.height) return;
    copy.getContext('2d').drawImage(live, 0, 0);
    probe.drawImage(copy, 0, 0, 8, 8);
    if (!probe.getImageData(0, 0, 8, 8).data.some((v, i) => v && i % 4 < 3)) return; // not drawn in this frame: its layer is intact
    const { transform, translate, opacity } = getComputedStyle(live);
    Object.assign(copy.style, { transform, translate, opacity, transition: 'none', animation: 'none' });
    live.after(copy);
    live.style.display = 'none';
    undo.push(() => { copy.remove(); live.style.display = ''; });
  }
  // Chromium 151 photographs a WebGL canvas as a white box, often even one that has been at rest for seconds. Its picture can
  // only be read in the frame that draws it. So every scene draws once more, as it does when a page becomes visible, and this
  // observer, which reports after all animation callbacks of the photographed frame, puts a 2D copy in its place.
  function freeze() {
    document.dispatchEvent(new Event('visibilitychange'));
    new ResizeObserver((_, observer) => {
      observer.disconnect();
      if (root.classList.contains('vt-out')) document.querySelectorAll('canvas').forEach((live) => { if (inView(live)) still(live); });
    }).observe(root);
  }
  // A skipped transition rejects both promises; expected, not an error of the page.
  const quiet = (vt) => { vt?.ready.catch(() => {}); vt?.finished.catch(() => {}); };
  addEventListener('pageswap', (e) => {
    quiet(e.viewTransition);
    const vt = e.viewTransition, url = e.activation?.entry?.url, from = pageOf(location.href), to = pageOf(url);
    // vt-out: capture without hover chrome; cleared on reveal (bfcache return)
    if (vt && prepare(vt, from, to, isTwin(url))) {
      root.classList.add('vt-out');
      nameGround();
      if (from === 'home' && order[to] > 0) nameHome(to, true);
      if (from === 'kiste' && to === 'home') nameBoard();
      if (from === 'wisper' && to === 'home') nameKey(true);
      if (rechner(from) && rechner(to)) name($('[data-transition-target]'), `${to}-tool`); // one instrument turns into the other
      freeze();
    }
  });
  // Safari shows a page you return to before it has gone back to where you left it, and a flight would land in the wrong
  // place. So every page notes that place itself.
  const NOTE = 'mp.places.v1', places = () => { try { return JSON.parse(sessionStorage.getItem(NOTE)) || {}; } catch { return {}; } };
  let returned = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  addEventListener('pagehide', () => { try { sessionStorage.setItem(NOTE, JSON.stringify({ ...places(), [location.pathname]: [Math.round(scrollY), ...LIDS.filter((lid) => root.classList.contains(lid)), paintsOf($('.site-header'))] })); } catch {} });
  addEventListener('pageshow', (e) => { if (e.persisted) { returned = true; wakeUp(); } });
  addEventListener('pagereveal', (e) => {
    quiet(e.viewTransition);
    wakeUp();
    const [left, ...lids] = (returned && places()[location.pathname]) || [];
    returned = false;
    if (left && !scrollY) scrollTo({ top: left, behavior: 'instant' });
    // The header looks at once as it did there. The scripts that watch what passes below it take over from here.
    if (left) for (const lid of LIDS) root.classList.toggle(lid, lids.includes(lid));
    const paints = left && lids.find(Array.isArray), header = $('.site-header');
    if (paints?.length && header) { header.classList.add('in-room'); PAINTS.forEach((paint, i) => header.style.setProperty(paint, paints[i])); }
    const vt = e.viewTransition, url = cameFrom(), from = pageOf(url), to = pageOf(location.href), twin = isTwin(url);
    if (!vt || !prepare(vt, from, to, twin)) return;
    root.classList.add('vt-arrival');
    nameGround();
    if (twin) root.classList.add('vt-twin');
    if (to === 'home' && order[from] > 0) nameHome(from, false);
    if (to === 'kiste' && from === 'home') nameBoard();
    if (to === 'wisper' && from === 'home') nameKey(false);
    const pair = [from, to].sort().join(), flight = { 'home,kiste': fly, 'home,wisper': flyKey }[pair];
    vt.ready.then(() => { flight?.(to === 'home'); standStill(); }, () => {});
    const done = () => { root.classList.replace('vt-arrival', 'vt-arrived'); restore(); };
    vt.finished.then(done, done);
  });

  // A turned phone or a window of another width changes every height of the page, and the same number of pixels is somewhere else. What the
  // reader has in front of them stays there: a stage at the upper edge, of anything else the point a little above the middle.
  const PLACE = ':is(section, article, .panel, .app-teaser, .app-slab, .site-footer, main > *):not(.fits-viewport)', EYE = .45; // not the result that runs along
  let width = 0, held = null, since = 0, resting;
  // Not in the <head>: there the page has no scrollbar yet, which takes its width from it on Windows.
  document.addEventListener('DOMContentLoaded', () => { width = root.clientWidth; });
  function hold() {
    if (root.clientWidth !== width) return; // already turned, but not reported yet: the browser has cut the page to its new length
    since = performance.now();
    if ($('dialog[open]')) return;
    const el = scrollY > 60 && document.elementFromPoint(innerWidth / 2, innerHeight * EYE)?.closest(PLACE), box = el && el.getBoundingClientRect();
    held = el ? { el, top: Math.abs(box.top) < innerHeight * .12 ? box.top : null, share: (innerHeight * EYE - box.top) / box.height } : null;
  }
  function keep() {
    const { el, top, share } = held, { position, animation } = el.style;
    Object.assign(el.style, { position: 'static', animation: 'none' }); // where it lies in the page, also while it sticks to the window
    const box = el.getBoundingClientRect(), y = box.top + scrollY;
    Object.assign(el.style, { position, animation });
    const place = top === null ? y + share * box.height - innerHeight * EYE : y - top;
    scrollTo({ top: Math.min(place, root.scrollHeight - innerHeight), behavior: 'instant' }); // while it turns, an iPhone goes past the end as well
    const lid = document.elementFromPoint(innerWidth / 2, innerHeight * EYE)?.closest('main > *'); // on a wide window the stage before may still lie on top
    if (lid && !lid.contains(el) && lid.compareDocumentPosition(el) & 4) scrollBy({ top: lid.getBoundingClientRect().bottom, behavior: 'instant' });
  }
  addEventListener('scroll', () => {
    if (performance.now() - since > 200) hold(); // also on the way: a phone is turned while the page still coasts
    clearTimeout(resting); resting = setTimeout(hold, 160);
  }, { passive: true });
  addEventListener('resize', () => {
    if (root.clientWidth === width) return;
    width = root.clientWidth; clearTimeout(resting);
    if (held) keep();
  });

  // Safari leaves a field that a script has chosen (a new row) behind the keyboard of an iPhone, now and then also one that was tapped.
  // Once the keyboard stands and nothing scrolls, the page moves by what is missing. A finger that scrolls ends this.
  const view = window.visualViewport;
  let until = 0, settled;
  const raise = (height) => {
    if (view.height !== height) { settle(); return; } // the keyboard is still on its way
    const field = document.activeElement, low = field.getBoundingClientRect().bottom + scrollY - view.pageTop + 16 - view.height;
    if (view.height < innerHeight - 150 && view.scale === 1 && field.matches('main input') && low > 0) scrollBy({ top: low, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const settle = () => { clearTimeout(settled); if (performance.now() < until) settled = setTimeout(raise, 180, view.height); };
  if (view) {
    document.addEventListener('focusin', () => { until = performance.now() + 1500; settle(); });
    addEventListener('touchmove', () => { until = 0; }, { passive: true });
    for (const type of ['resize', 'scroll']) view.addEventListener(type, settle);
  }
})();
