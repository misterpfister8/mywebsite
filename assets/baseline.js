// The two ordinary links and the static artwork also work without this script.
(() => {
  'use strict';
  const panel = document.getElementById('baseline');
  if (!panel || !window.IntersectionObserver) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const art = panel.querySelector('.baseline-art');
  const ball = panel.querySelector('.baseline-ball');
  const ping = panel.querySelector('.baseline-ping');
  const canvas = ball.querySelector('canvas');
  let ctx, felt, seam, thread;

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
    felt = ctx.createPattern(surface, 'repeat');
    felt.setTransform(new DOMMatrix().scale(2/size));
    // One continuous seam on a unit sphere. Only its front hemisphere is drawn.
    seam = Array.from({length: 201}, (_, i) => {
      const angle = Math.PI*i/100;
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
    roll(-.35,.6);
    ball.classList.add('spinning');
  }
  // Rolls the ball by a distance given in its radii: the seam turns around an axis in the picture plane.
  let feltX = 0, feltY = 0;
  function roll(dx, dy) {
    const angle = Math.hypot(dx,dy);
    if (!seam || !angle) return;
    const s = Math.sin(angle), c = Math.cos(angle), ax = -dy/angle, ay = dx/angle;
    for (const p of seam) {
      const [x,y,z] = p, along = (ax*x+ay*y)*(1-c);
      p[0] = x*c+ay*z*s+ax*along;
      p[1] = y*c-ax*z*s+ay*along;
      p[2] = z*c+(ax*y-ay*x)*s;
    }
    feltX = (feltX+dx)%2; feltY = (feltY+dy)%2;
  }
  function paint() {
    if (!ctx) return;
    ctx.clearRect(-1,-1,2,2);
    ctx.beginPath();
    let visible = false;
    for (const [x,y,z] of seam) {
      if (z >= 0) ctx[visible ? 'lineTo' : 'moveTo'](x,y);
      visible = z >= 0;
    }
    ctx.lineWidth = .086;
    ctx.strokeStyle = '#6e800382';
    ctx.stroke();
    ctx.lineWidth = .064;
    ctx.strokeStyle = thread;
    ctx.stroke();
    ctx.translate(feltX,feltY);
    ctx.fillStyle = felt;
    ctx.fillRect(-1-feltX,-1-feltY,2,2);
    ctx.translate(-feltX,-feltY);
  }

  /* The court from above. Lengths in widths of the artwork, z towards the viewer, time in seconds.
     A rally is a list of legs: where the ball comes down next, after how long, and how hard it is hit there. */
  const GRAVITY = 14;
  const RALLY = {
    tennis: [[-.12,-.08,.4,1], [.74,-.44,.52], [-.1,-.1,.56,1], [-.04,-.03,.44,.5], [0,0,.3], [0,0,.17], [0,0,.1]],
    table: [[-.11,.21,.3,.8], [-.14,.17,.36,1], [-.09,.2,.42,1], [0,0,.36], [0,0,.2], [0,0,.13], [0,0,.08]],
  };
  RALLY.first = [[0,0,.62,1], ...RALLY.tennis];
  // Every ball gets its shadow as a picture of its own: it parts from the ball in the air.
  const side = (el, tool, turn, radius, near) => {
    const shade = el.cloneNode();
    shade.classList.add('spinning', 'baseline-shade');
    ball.before(shade);
    return {el, shade, tool:panel.querySelector(tool), turn, radius, near};
  };
  const sides = {tennis:side(ball, '.baseline-racket', 26, .125, .62), table:side(ping, '.baseline-bat', -34, .0525, 1.25)};
  const still = {x:0, y:0, z:0, swing:0, speed:0, spinX:0, spinY:0};
  // The pointer tilts everything towards itself; the ball rolls after the tilt and a little beyond.
  const lean = {}, level = {wantX:0, wantY:0, x:0, y:0, ballX:0, ballY:0, speedX:0, speedY:0};
  let inView = false, frame = 0, last = 0, most = false, played = false, cue;
  const canMove = () => inView && !reduced.matches && !document.hidden;
  const wake = () => { if (!frame && canMove()) frame = requestAnimationFrame(step); };
  function serve(name, what = name) {
    if (!canMove()) return;
    const me = sides[name];
    me.legs = RALLY[what].map(([x,y,time,hit = 0]) => ({x,y,time,hit}));
    if (what === 'tennis') me.speed += 20; // thrown up; at table tennis the ball first jumps onto the bat
    launch(me, 0);
    wake();
  }
  // The next leg starts where the ball is now. It turns as if it had rolled the distance.
  function launch(me, late) {
    const leg = me.legs[0];
    if (!leg) return;
    leg.from = {x:me.x, y:me.y, z:me.z}; leg.now = late;
    const wide = leg.time*me.radius, dx = (leg.x-me.x)/wide, dy = (leg.y-me.y)/wide;
    if (Math.hypot(dx,dy) > .5) { me.spinX = dx; me.spinY = dy; }
  }
  function fly(me, dt) {
    const leg = me.legs[0];
    if (!leg) {
      const brake = Math.exp(-dt*9);
      me.spinX *= brake; me.spinY *= brake;
      return;
    }
    leg.now += dt;
    if (leg.now >= leg.time) {
      Object.assign(me, {x:leg.x, y:leg.y, z:0});
      me.speed += 30*leg.hit; me.spinX *= .7; me.spinY *= .7;
      me.legs.shift();
      launch(me, leg.now-leg.time);
      return;
    }
    const k = leg.now/leg.time;
    me.x = leg.from.x+(leg.x-leg.from.x)*k;
    me.y = leg.from.y+(leg.y-leg.from.y)*k;
    me.z = leg.from.z*(1-k)+GRAVITY/2*leg.time**2*k*(1-k);
  }
  // Racket and bat hang on springs: drawn back shortly before a hit, thrown forward by it.
  function swing(me, dt) {
    const leg = me.legs[0], back = leg?.hit && leg.time-leg.now < .15 ? -.45*leg.hit : 0;
    me.speed += ((back-me.swing)*320-me.speed*19)*dt;
    me.swing += me.speed*dt;
  }
  function follow(dt) {
    const ease = -Math.expm1(-dt/.09), before = [lean.ballX, lean.ballY];
    for (const axis of ['X','Y']) {
      const tilt = axis.toLowerCase();
      lean[tilt] += (lean['want'+axis]-lean[tilt])*ease;
      lean['speed'+axis] += ((lean[tilt]-lean['ball'+axis])*75-lean['speed'+axis]*8)*dt;
      lean['ball'+axis] += lean['speed'+axis]*dt;
    }
    roll((lean.ballX-before[0])*.05/.125+sides.tennis.spinX*dt, (lean.ballY-before[1])*.035/.125+sides.tennis.spinY*dt);
  }
  const calm = () => Object.values(sides).every(me => !me.legs.length && Math.abs(me.swing)+Math.abs(me.speed)*.05+Math.hypot(me.spinX,me.spinY)*.05 < .004)
    && ['X','Y'].every(axis => Math.abs(lean['want'+axis]-lean['ball'+axis])+Math.abs(lean['speed'+axis])*.05 < .004);
  function pose() {
    for (const {el, shade, tool, turn, radius, near, x, y, z, swing} of Object.values(sides)) {
      const at = (dx, dy) => `translate(${50*(x+lean.ballX*.05+dx)/radius}%,${50*(y+lean.ballY*.035+dy)/radius}%)`;
      el.style.transform = `${at(0,-.2*z)} scale(${1+near*z})`;
      shade.style.transform = `${at(.006+.12*z,.026+.2*z)} scale(${1+.5*z})`;
      shade.style.opacity = 1-.75*Math.min(1,z);
      tool.style.transform = `translate(${lean.x*2}%,${lean.y*2}%) rotate(${turn+lean.x*5}deg) rotateX(${-9*lean.y}deg) rotateY(${13*lean.x}deg) translateY(62%) rotateX(${-15*swing}deg) translateY(-62%)`;
    }
    paint();
  }
  function step(now) {
    frame = 0;
    const span = last ? Math.min(.04,(now-last)/1000) : .016;
    last = now;
    for (let left = span; left > 1e-6; left -= .005) {
      const dt = Math.min(left,.005);
      for (const me of Object.values(sides)) { fly(me,dt); swing(me,dt); }
      follow(dt);
    }
    pose();
    if (calm()) last = 0; else wake();
  }
  function sync() {
    if (frame) cancelAnimationFrame(frame);
    cue = clearTimeout(cue);
    frame = last = 0;
    Object.assign(lean, level);
    for (const me of Object.values(sides)) Object.assign(me, still, {legs:[]});
    if (!inView || document.hidden) return;
    if (!felt) prepareBall();
    if (!played && canMove()) sides.tennis.y = -9; // still on its way
    pose();
    expect();
  }
  const expect = () => { if (most && !played && canMove()) cue ??= setTimeout(open, 250); };
  // Once per visit, as soon as most of the court is there: the ball drops in from above the window, across the edge of the
  // stage before, and both games play one rally.
  function open() {
    const {top, width, height} = art.getBoundingClientRect(), me = sides.tennis;
    played = true;
    Object.assign(me, {x:.34, y:-(top+height*.36)/width-.42, z:.5});
    serve('tennis','first');
    cue = setTimeout(() => serve('table'), 900);
  }
  sync();
  new IntersectionObserver(entries => {
    const entry = entries.at(-1), next = entry.isIntersecting && entry.intersectionRatio >= .15;
    if (next !== inView) { inView = next; sync(); }
    most = entry.intersectionRatio >= .6 || entry.intersectionRect.height >= innerHeight*.6;
    expect();
  }, {threshold: Array.from({length: 21}, (_, i) => i/20)}).observe(panel);
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  const aim = e => {
    const box = panel.getBoundingClientRect();
    lean.wantX = 2*(e.clientX-box.left)/box.width-1;
    lean.wantY = 2*(e.clientY-box.top)/box.height-1;
    wake();
  };
  panel.addEventListener('pointermove', aim);
  panel.addEventListener('pointerleave', () => { lean.wantX = lean.wantY = 0; wake(); });
  // A tap on the picture plays the side that was hit.
  art.addEventListener('pointerdown', e => {
    if (e.button) return;
    const box = art.getBoundingClientRect();
    aim(e);
    serve(e.clientX < box.left+box.width*.55 ? 'tennis' : 'table');
  });
  panel.querySelectorAll('a').forEach((link, i) => {
    const play = () => serve(i ? 'table' : 'tennis');
    link.addEventListener('pointerenter', play);
    link.addEventListener('focus', play);
  });
})();
