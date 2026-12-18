// The two ordinary links and the static artwork also work without this script.
(() => {
  'use strict';
  const panel = document.getElementById('baseline');
  if (!panel || !window.IntersectionObserver) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const racket = panel.querySelector('.baseline-racket');
  const bat = panel.querySelector('.baseline-bat');
  const ping = panel.querySelector('.baseline-ping');
  const ball = panel.querySelector('.baseline-ball');
  const canvas = ball.querySelector('canvas');
  const links = panel.querySelectorAll('a');
  let ctx, felt, seam, thread;
  const tau = 2*Math.PI;

  function prepareBall() {
    ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Stable speckle, generated once at the size of the largest Retina ball.
    const size = canvas.width;
    const surface = document.createElement('canvas');
    surface.width = surface.height = size;
    const brush = surface.getContext('2d');
    if (!brush) { ctx = null; return; }
    const pixels = brush.createImageData(size, size);
    let seed = 19;
    for (let i=0; i<pixels.data.length; i+=4) {
      seed = (Math.imul(1664525, seed)+1013904223) >>> 0;
      const tone = seed & 0x8000 ? 255 : 20;
      pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = tone;
      pixels.data[i+3] = (seed >>> 26)*.56;
    }
    brush.putImageData(pixels, 0, 0);
    felt = surface;
    // One continuous seam on a unit sphere. Only its front hemisphere is drawn.
    seam = Array.from({length: 201}, (_, i) => {
      const angle = tau*i/200;
      const a = .66, b = 1-a;
      return [a*Math.cos(angle)-b*Math.cos(3*angle),
        a*Math.sin(angle)+b*Math.sin(3*angle), 2*Math.sqrt(a*b)*Math.cos(2*angle)];
    });
    ctx.translate(size/2,size/2);
    ctx.scale(size/2,size/2);
    thread = ctx.createLinearGradient(-.6,-.6,.7,.8);
    thread.addColorStop(0,'#fffffb');
    thread.addColorStop(.55,'#fffedc');
    thread.addColorStop(1,'#abb480');
    ball.classList.add('spinning');
  }

  function spin(angle) {
    if (!ctx) return;
    const s = Math.sin(angle), c = Math.cos(angle);
    ctx.clearRect(-1,-1,2,2);
    ctx.save();
    ctx.rotate(-.56+.4*Math.sin(angle));
    ctx.beginPath();
    let visible = false;
    for (const [x,y,z] of seam) {
      const front = y*s+z*c >= 0;
      if (front) {
        if (visible) ctx.lineTo(x,y*c-z*s);
        else ctx.moveTo(x,y*c-z*s);
      }
      visible = front;
    }
    ctx.restore();
    ctx.lineWidth = .086;
    ctx.strokeStyle = '#6e800382';
    ctx.stroke();
    ctx.lineWidth = .064;
    ctx.strokeStyle = thread;
    ctx.stroke();
    ctx.drawImage(felt,-1,-1,2,2);
  }

  let inView = false, frame = 0, last = 0, start = 0, mode = '';
  let x = 0, y = 0, wantX = 0, wantY = 0;
  const canMove = () => inView && !reduced.matches && !document.hidden;
  function wake() {
    if (!frame && canMove()) frame = requestAnimationFrame(draw);
  }
  function serve(which) {
    if (!canMove()) return;
    start = performance.now();
    mode = which;
    wake();
  }
  // Each rebound is a shorter parabola. The final position matches the artwork.
  function bounce(t) {
    for (const duration of [1, .58, .3]) {
      if (t < duration) return 4*t*(duration-t);
      t -= duration;
    }
    return 0;
  }
  function pose(t) {
    const hit = mode === 'table' ? 0 : bounce(t);
    const tap = mode === 'tennis' ? 0 : bounce(Math.max(0, (t-(mode === 'both' ? .28 : 0))*1.36));
    const turn = mode === 'table' ? 0 : (1-Math.min(1,t/1.88))**2;
    racket.style.transform = `translate(${x*2}%,${y*2+hit*1.9}%) rotate(${26+x*5-hit*12}deg) rotateY(${x*13}deg)`;
    bat.style.transform = `translate(${x*3}%,${y*2.4+tap*2}%) rotate(${-34-x*6+tap*16}deg) rotateY(${x*16}deg)`;
    ball.style.transform = `translate(${x*11-hit*26}%,${y*10-hit*69}%) scale(${1+hit*.22})`;
    ping.style.transform = `translate(${x*21+tap*60}%,${y*15+tap*80}%) scale(${1+tap*.28})`;
    spin(.11+x*.83+y*.3-tau*turn);
  }
  function draw(now) {
    frame = 0;
    const dt = last ? Math.max(0,now-last) : 16;
    last = now;
    const follow = -Math.expm1(-dt/92);
    x += (wantX-x)*follow;
    y += (wantY-y)*follow;
    const t = Math.max(0,now-start)/960;
    const moving = Math.abs(wantX-x)+Math.abs(wantY-y) > .002;
    if (!moving) { x = wantX; y = wantY; }
    pose(t);
    if (moving || t < 1.88) wake();
    else last = 0;
  }
  function sync() {
    if (frame) cancelAnimationFrame(frame);
    frame = last = 0;
    x = y = wantX = wantY = 0;
    if (!inView || document.hidden) return;
    if (!felt) prepareBall();
    if (canMove()) serve('both');
    else pose(2);
  }
  new IntersectionObserver(([entry]) => {
    const next = entry.isIntersecting && entry.intersectionRatio >= .15;
    if (next === inView) return;
    inView = next;
    sync();
  }, {threshold: .15}).observe(panel);
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  panel.addEventListener('pointermove', e => {
    if (!canMove() || e.pointerType !== 'mouse') return;
    const box = panel.getBoundingClientRect();
    wantX = 2*(e.clientX-box.left)/box.width-1;
    wantY = 2*(e.clientY-box.top)/box.height-1;
    wake();
  });
  panel.addEventListener('pointerleave', () => { wantX = wantY = 0; wake(); });
  links.forEach((link, i) => {
    const play = () => serve(i ? 'table' : 'tennis');
    link.addEventListener('pointerenter', play);
    link.addEventListener('focus', play);
  });
})();
