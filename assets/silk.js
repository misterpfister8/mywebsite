/* Sound silk: a cloth of fine threads on every .sound-silk (Wisperpfister demo, home teaser). One still frame
   at rest, frames only while it moves. It is a drawing: no microphone, no audio.
   host.silk = {begin(), breathe(on), say(loud), travel(x), thump(), pull(box, ms), drape()}; ?gl=off|force as in hero-gl.js. */
(() => {
  'use strict';
  const hosts = document.querySelectorAll('.sound-silk');
  if (!hosts.length) return;
  const flag = new URLSearchParams(location.search).get('gl');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
  const WORDS = 8, SEGMENTS = 180, TURN = Math.PI * 2;
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  // Threads of light by night, dyed threads on paper by day (--silk: day in the style sheet)
  const NIGHT = {dye:['#8440ee', '#ffa88d', '#ff65b5', '#ce86ff', '#63eeff'], hot:'#ffe3ef'};
  const DAY = {dye:['#56459a', '#c94329', '#b8327a', '#6a55c8', '#12897c'], hot:'#b8487f'};

  const VERTEX = `#version 300 es
precision highp float;
uniform vec4 view;     // width, height, device ratio, number of threads
uniform vec4 band;     // left, right, centre line, half height
uniform vec4 pose;     // phase, breath, tension of the strand, grown
uniform vec3 snap;     // tension of the cloth, its swing, how far the strand has grown back
uniform vec4 ends;     // left end open, right end open, key along the cloth, day
uniform vec4 road;     // where it bends, radius, down or up, right or left
uniform vec4 pull;     // stretch of road covered (tail, head), pluck, thickness
uniform vec4 words[${WORDS}]; // distance from the key, width, loudness, pitch
uniform vec4 touch;    // x, y, strength, reach
uniform vec3 dye[5], hot;
uniform float under;   // width of the soft pass below the cloth: its shadow by day, its light on the stage by night
out vec3 thread;       // distance from its middle, half width, both in device pixels; light
out vec3 tint;
flat out float soft;
const float PI = 3.14159265;
float grain, strand;   // each thread's own character; one in four leaves the cloth for the text field

vec3 place(float u, float v) {
  float spread = pow(max(0., sin(PI * mix(ends.x, 1. - ends.y, u))), .58);
  float q = u - ends.z, d = sqrt(q * q + .0025) - .05 + .02 * v * v, loud = 0.;
  vec2 wave = vec2(0.);
  for (int i = 0; i < ${WORDS}; i++) {
    float x = (d - words[i].x) / words[i].y, a = words[i].z * exp(-x * x);
    loud += a;
    wave += a * vec2(sin(words[i].w * x - 1.5 * v), cos(words[i].w * x - 1.5 * v));
  }
  float t = pose.x, roll = -.35 + 2.9 * u + .62 * sin(2. * PI * u + t) + .3 * loud;
  float wide = spread * (.8 + .06 * pose.y + .12 * loud) * (1. - .8 * snap.x);
  float fold = .17 * sin(4. * v + 5. * u + t) + .06 * sin(9. * v - 7. * u - t);
  float c = cos(roll), s = sin(roll);
  vec2 yz = wide * vec2(v * c - fold * s, v * s + fold * c) + spread * .3 * wave;
  yz.x += spread * ((.3 * sin(6.6 * u + .5 + t) + .04) * (1. - .7 * snap.x) - .08 * pose.y);
  yz.x += snap.y * sin(PI * 4. * q) * spread * (.8 + .2 * v); // plucked
  yz.x /= 1. - .2 * yz.y;
  vec3 p = vec3(mix(band.x, band.y, u), band.z + yz.x * band.w, yz.y * band.w);
  vec2 off = (p.xy - touch.xy) / touch.w;
  p.y += touch.z * touch.w * .55 * exp(-.4 * off.x * off.x - off.y * off.y) * off.y / (abs(off.y) + .3);
  if (pose.z * strand > 0.) {
    // Threads of different length: both ends fray, the heads gather on the way
    float h = road.w > 0. ? u : 1. - u;
    h = (1. - (1. - h) * (1. - .8 * fract(3.7 * grain) * pose.z)) * (1. - .09 * (pull.w - 1.) * fract(7.3 * grain));
    float s = mix(pull.x, pull.y, h), bend = clamp((s - road.x) / road.y, 0., PI / 2.);
    float past = max(0., s - road.x - road.y * PI / 2.);
    vec2 at = vec2((road.w > 0. ? band.x : band.y) + road.w * (min(s, road.x) + road.y * sin(bend)),
                   band.z + road.z * (road.y * (1. - cos(bend)) + past));
    vec2 across = vec2(-road.z * sin(bend), road.w * cos(bend));
    at += across * (v * pull.w + pull.z * sin(3. * PI * u) * (1. + .3 * v));
    p = mix(p, vec3(at, 0.), pose.z);
  }
  return p;
}

void main() {
  float n = float(gl_InstanceID), v = 2. * (n + .5) / view.w - 1.;
  grain = fract(sin(n * 91.345) * 47453.5453);
  strand = max(step(.75, grain), step(n, 1.));
  soft = pose.z * step(n, 1.); // two threads carry the glow of the tight line
  float u = float(gl_VertexID / 2) / ${SEGMENTS}., side = float(gl_VertexID % 2) * 2. - 1.;
  float tip = 1. - u;
  float late = .5 * mix(grain, fract(3.7 * grain), strand), grown = min(pose.w, mix(1., snap.z, strand));
  u = mix(ends.z, u, smoothstep(late, late + .5, grown)); // grows out of the key, thread by thread
  float g = clamp(u, 0., .999) * 4., day = ends.w;
  int k = int(g);
  tint = mix(dye[k], dye[k + 1], smoothstep(0., 1., fract(g)));
  vec3 p = place(u, v);
  vec3 along = normalize(place(u + .003, v) - place(u - .003, v)), facing = normalize(cross(along, place(u, v + .01) - p));
  vec3 sun = normalize(vec3(-.35, -.72, .6)), half_ = normalize(sun + vec3(0., 0., 1.));
  float lit = abs(dot(facing, sun)) * step(0., dot(facing, sun) * facing.z), h = dot(along, half_);
  float sheen = pow(max(0., 1. - h * h), 26.) * lit, loud = 0.;
  for (int i = 0; i < ${WORDS}; i++) {
    float q = u - ends.z, x = (sqrt(q * q + .0025) - .05 + .02 * v * v - words[i].x) / words[i].y;
    loud += words[i].z * exp(-x * x);
  }
  float light = (.13 + .4 * lit * lit + (.42 + .3 * grain) * sheen + .45 * loud) * (.7 + .6 * grain);
  light *= mix(smoothstep(0., .06, u), 1., smoothstep(0., .02, ends.x));
  float head = road.w > 0. ? u : 1. - u;
  float runs = pose.z * strand;
  tint = mix(tint, hot, max(runs * (.2 + .8 * head * head), (.5 * sheen + .3 * min(loud, 1.)) * (1. - day)));
  float wide = mix(1. + .55 * step(.86, grain), 1.2 + 26. * soft, runs) * view.z;
  vec2 across = vec2(-along.y, along.x) / max(.001, length(along.xy));
  if (under > 0.) {
    float high = 1. + .5 * p.z / band.w; // nearer to the eye: further from the stage
    soft = 1.; wide = under * high * view.z;
    across = vec2(0., 1.); // wide strips would fold over themselves in the waves
    p.xy += day * high * band.w * vec2(.1, .32);
    tint *= mix(1., .5, day);
    light = mix(.014, .034, day) * smoothstep(0., .1, u) * smoothstep(0., .001 + .4 * (1. - grown), tip) * (1. - runs) * (1. - .6 * max(0., snap.x));
  }
  else light = mix(light, mix(.6, .3 * head, soft), runs);
  thread = vec3(side * (wide * .5 + 1.), wide * .5, light * step(.001, grown));
  vec2 q = p.xy + across * thread.x / view.z;
  gl_Position = vec4(q / view.xy * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;
  const FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 ends;
in vec3 thread, tint;
flat in float soft;
out vec4 color;
void main() {
  float crisp = clamp(thread.y + .5 - abs(thread.x), 0., 1.), glow = smoothstep(1., 0., abs(thread.x) / thread.y);
  float a = clamp(thread.z * mix(crisp, glow * glow, soft), 0., 1.);
  color = vec4(tint * a, ends.w > .5 ? a : a * max(tint.r, max(tint.g, tint.b)));
}`;

  // Shared with the keycaps in wisper.js. A software renderer gets the plain drawing instead.
  function open(canvas, options) {
    if (flag === 'off' || forced.matches) return null;
    let gl = null;
    try { gl = canvas.getContext('webgl2', {premultipliedAlpha:true, powerPreference:'low-power', ...options}); } catch { gl = null; }
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    return flag !== 'force' && /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(name) ? null : gl;
  }
  // A cold browser compiles for up to 200 ms: where the driver offers it, beside the main thread
  function link(gl, vertex, fragment, done) {
    const program = gl.createProgram(), parallel = gl.getExtension('KHR_parallel_shader_compile');
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    (function check() {
      if (parallel && !gl.isContextLost() && gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === false) { setTimeout(check, 16); return; }
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        if (!gl.isContextLost()) console.warn('Silk:', gl.getProgramInfoLog(program));
        done(null); return;
      }
      const uniforms = {};
      for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        const {name} = gl.getActiveUniform(program, i);
        uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
      }
      done({program, uniforms});
    })();
  }
  globalThis.SilkGL = {open, link, dye:day => (day ? DAY : NIGHT).dye.flatMap(rgb)};

  // Threads on the GPU
  function draws(gl, {program, uniforms:U}) {
    const words = new Float32Array(WORDS * 4);
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    return (s, g) => {
      const {dye, hot} = g.day ? DAY : NIGHT;
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!s.grown) return;
      gl.blendFunc(gl.ONE, g.day ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE_MINUS_SRC_COLOR);
      words.fill(0);
      for (let i = 0; i < WORDS; i++) words.set(s.words[i] ? [s.words[i].at, s.words[i].wide, s.words[i].loud, s.words[i].pitch] : [9, 1, 0, 0], i * 4);
      gl.uniform4f(U.band, g.left, g.right, g.line, g.half);
      gl.uniform4f(U.pose, s.phase, s.breath, s.taut, s.grown);
      gl.uniform3f(U.snap, s.snap, s.swing, s.back);
      gl.uniform4f(U.ends, g.openLeft, g.openRight, g.key, g.day ? 1 : 0);
      gl.uniform4f(U.road, ...s.road);
      gl.uniform4f(U.pull, ...s.span);
      gl.uniform4fv(U.words, words);
      gl.uniform4f(U.touch, s.touch.x, s.touch.y, s.touch.press, g.reach);
      gl.uniform3fv(U.dye, dye.flatMap(rgb));
      gl.uniform3fv(U.hot, rgb(hot));
      for (const [under, threads] of [[g.half * .5, 26], [0, g.threads]]) {
        gl.uniform1f(U.under, under);
        gl.uniform4f(U.view, g.width, g.height, g.ratio, threads);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, Math.ceil(threads));
      }
    };
  }
  function loom(canvas, done) {
    const gl = open(canvas, {antialias:false, depth:false});
    if (gl) link(gl, VERTEX, FRAGMENT, made => done(made && draws(gl, made), gl)); else done(null);
  }

  // The same silk as a plain 2D drawing: no WebGL, software renderer, context lost. Forced colours: a line drawing, on the home page only that
  function sketch(canvas) {
    const pen = canvas.getContext('2d');
    return pen && ((s, g) => {
      const {dye} = g.day ? DAY : NIGHT, lines = forced.matches ? 14 : 52;
      const ink = forced.matches ? getComputedStyle(canvas).color : pen.createLinearGradient(g.left, 0, g.right, 0);
      if (!forced.matches) dye.forEach((c, i) => ink.addColorStop(i / 4, c));
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.scale(g.ratio, g.ratio);
      pen.globalCompositeOperation = g.day || forced.matches ? 'source-over' : 'lighter';
      pen.strokeStyle = ink;
      for (let n = 0; n < lines; n++) {
        const t = n / (lines - 1);
        pen.beginPath();
        pen.lineWidth = n % 13 ? .9 : 1.8;
        pen.globalAlpha = forced.matches ? s.grown : (.2 + .38 * t ** 4) * s.grown;
        for (let i = 0; i <= 140; i++) {
          const u = i / 140, loud = s.words.reduce((sum, w) => sum + w.loud * Math.exp(-(((Math.hypot(u - g.key, .05) - .05 - w.at) / w.wide) ** 2)), 0);
          const wave = .6 * Math.cos(u * 13 - t * 3.8 + s.phase) + .29 * Math.cos(u * 21 + t * 2.3 - s.phase);
          const x = g.left + (g.right - g.left) * u, y = g.line + g.half * Math.sin(u * Math.PI) ** .52 * (.72 + .2 * s.breath + .5 * loud) * (1 - .8 * s.snap) * wave;
          const dx = (x - s.touch.x) / g.reach, dy = (y - s.touch.y) / g.reach;
          pen.lineTo(x, y + s.touch.press * g.reach * .55 * Math.exp(-.4 * dx * dx - dy * dy) * dy / (Math.abs(dy) + .3));
        }
        pen.stroke();
      }
    });
  }

  function weave(host) {
    const demo = host.closest('.wisper-demo'), owner = demo || host.closest('.app-teaser') || host;
    const printed = owner.matches('.app-teaser') && !forced.matches; // its cloth hangs there as a photograph already (home.css)
    const key = owner.querySelector('.wisper-key, kbd');
    const g = {};
    const s = {phase:0, breath:0, taut:0, snap:0, swing:0, grown:1, back:1, words:[], road:[1e6, 1, 1, 1], span:[0, 1, 0, 1], touch:{x:0, y:0, press:0}};
    const speed = {phase:0, breath:0, snap:0, swing:0, x:0, y:0, press:0};
    const goal = {breath:0, snap:0, swing:0, x:0, y:0, press:0};
    let canvas = null, paint = null, frame = 0, last = 0, seen = false, met = false, flat = false, said = -1e4, pulled = null, grew = null, back = null, lost = null, begun = !demo, spun = false, waits = 0, trip = null;

    function mount(next, make) {
      flat = !make;
      if (flat && printed) { halt(); paint = null; g.width = 0; host.replaceChildren(); delete host.dataset.silk; return; } // no drawing is as good as the photograph
      canvas = make ? next : document.createElement('canvas');
      paint = make || sketch(canvas);
      if (!paint) return;
      host.replaceChildren(canvas);
      host.dataset.silk = flat ? 'flat' : 'gl';
      if (follow()) return;
      if (printed) { s.words = []; said = -1e4; } // spoken to the photograph
      measure(); meet();
      if (printed) relieve();
    }
    // The threads take the place of their photograph, then they answer the visitor who is waiting there
    function relieve() {
      const add = {mixBlendMode:['plus-lighter', 'plus-lighter']}, time = reduced.matches ? 0 : 200;
      canvas.animate({opacity:[0, 1], ...add}, time);
      host.animate({opacity:[1, 0]}, {duration:time, pseudoElement:'::before'});
      host.animate({mixBlendMode:['screen', 'screen']}, time);
      Motion.stir();
      if (seen) setTimeout(host.silk.pulse, time);
    }
    function spin(built) {
      const next = document.createElement('canvas');
      // The lost canvas stays referenced: once collected it could never report that its context is back
      next.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = next; mount(); });
      next.addEventListener('webglcontextrestored', () => { lost = null; spin(); });
      loom(next, (make, gl) => { mount(next, make); if (make && built) Motion.settled(gl, built); else built?.(); });
    }
    // How the cloth hangs in its box: past the key, or, where that stands at the left, out of it
    const hang = ({x, y, width, height}, from, own) => {
      const flows = own && from < x + width * .3, left = flows ? from : x - width * .04, right = x + width * 1.04, half = height / 2;
      return {left, right, half, line:y + half, openLeft:flows ? 0 : .02, openRight:flows ? .16 : .02, key:clamp((from - left) / (right - left)), reach:half * .5, threads:Math.round(clamp(half / 1.05, 54, 118))};
    };
    // The canvas may be larger than its host (the demo's silk runs on into the text field)
    function measure() {
      if (!paint || trip) return;
      const frameBox = canvas.getBoundingClientRect(), box = host.getBoundingClientRect(), keyBox = key?.getBoundingClientRect(), scale = canvas.clientWidth / frameBox.width;
      if (!frameBox.width || !frameBox.height) return;
      size();
      const from = keyBox ? keyBox.left + keyBox.width / 2 : box.left + box.width / 2;
      Object.assign(g, hang({x:(box.left - frameBox.left) * scale, y:(box.top - frameBox.top) * scale, width:box.width * scale, height:box.height * scale}, (from - frameBox.left) * scale, demo));
      draw();
    }
    function size() {
      const width = canvas.clientWidth, height = canvas.clientHeight, ratio = Math.min(flat ? 1.5 : 3, devicePixelRatio, Math.sqrt(5e6 / (width * height)));
      Object.assign(g, {width, height, ratio, day:getComputedStyle(host).getPropertyValue('--silk').trim() === 'day'});
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    }
    // Coming from the other page (transitions.js) the cloth hangs where it hung there and moves over with its key.
    // Until it has arrived its canvas is the whole window.
    function follow() {
      const next = globalThis.KeyTrip, now = performance.now();
      if (!paint || !next || next.end - now < 250) return false;
      const box = host.getBoundingClientRect(), keyBox = key.getBoundingClientRect();
      Object.assign(canvas.style, {position:'absolute', inset:'0 auto auto 0', width:`${innerWidth}px`, height:`${innerHeight}px`, translate:'0 0'});
      const at = canvas.getBoundingClientRect();
      canvas.style.translate = `${-at.x}px ${-at.y}px`;
      size();
      trip = {next, start:now, from:hang(next.silk, next.key, !demo), to:hang(box, keyBox.left + keyBox.width / 2, demo)};
      met = begun = seen = true; clearTimeout(waits); grew = back = pulled = null;
      Object.assign(s, {grown:1, back:1, taut:0});
      travel(now); draw(); next.drawn(); wake();
      return true;
    }
    function travel(now) {
      const {next, start, from, to} = trip, k = clamp((now - start) / (next.end - start)), e = ease(k), [x, y] = next.spot(now);
      for (const name in to) g[name] = from[name] + (to[name] - from[name]) * e;
      Object.assign(s.touch, {x, y, press:.8 * Math.sin(Math.PI * k)}); // the threads part under the key that flies over them
      if (k < 1) return;
      trip = null; canvas.style.cssText = ''; measure();
      if (demo) host.silk.thump(); else host.silk.pulse();
    }
    const draw = () => { if (paint && g.width) paint(s, g); };

    function spring(name, dt, stiff, damp, target = goal, value = s) {
      speed[name] += ((target[name] - value[name]) * stiff - speed[name] * damp) * dt;
      value[name] += speed[name] * dt;
      const calm = Math.abs(target[name] - value[name]) < .002 && Math.abs(speed[name]) < .01;
      if (calm) { value[name] = target[name]; speed[name] = 0; }
      return !calm;
    }
    // One step in time; true while something still moves
    function move(now, dt) {
      let busy = false;
      const talking = goal.breath && now - said < 1100;
      busy = spring('breath', dt, 120, 15) || busy;
      if (talking) { speed.phase += (.62 - speed.phase) * (1 - Math.exp(-5 * dt)); s.phase += speed.phase * dt; busy = true; }
      else if (goal.breath) { // held after the last word: drifts out and stands still
        speed.phase *= Math.exp(-3 * dt); s.phase += speed.phase * dt; busy = speed.phase > .02 || busy;
      } else { // back to the one composed still
        busy = spring('phase', dt, 9, 5, {phase:Math.round(s.phase / TURN) * TURN}) || busy;
        if (!speed.phase) s.phase = 0;
      }
      if (pulled && now - pulled.start > 200) goal.snap = 0; // let go: it springs open and swings out
      busy = spring('snap', dt, goal.snap ? 700 : 190, goal.snap ? 40 : 11) || busy;
      busy = spring('swing', dt, 1500, 9) || busy;
      if (!trip) busy = spring('press', dt, 90, 15, goal, s.touch) || busy;
      if (!trip && (s.touch.press || goal.press)) for (const axis of ['x', 'y']) busy = spring(axis, dt, 160, 22, goal, s.touch) || busy;
      s.words = s.words.filter(word => {
        word.at += dt * word.speed; word.wide += dt * .012; word.loud *= Math.exp(-dt * .8);
        return word.at < Math.max(g.key, 1 - g.key) + 2 * word.wide;
      });
      busy = s.words.length > 0 || busy;
      if (pulled) busy = tighten(now) || busy;
      if (grew) {
        const k = clamp((now - grew) / 1300);
        s.grown = Math.max(.001, k);
        if (k === 1) grew = null; else busy = true;
      }
      if (back) {
        s.back = clamp((now - back) / 1000);
        if (s.back === 1) back = null; else busy = true;
      }
      return busy;
    }
    // Released: the cloth snaps tight and springs open again. One thread in four leaves it as a single line, runs along
    // the road and stands in the text field as a caret
    function tighten(now) {
      const {start, ms, box} = pulled, k = (now - start) / ms, length = g.right - g.left;
      const way = box.x < g.left + length * .45 && g.key > .3 ? -1 : 1, down = box.y > g.line ? 1 : -1;
      const radius = Math.min(80, Math.abs(box.y - g.line) * .5), bend = (way > 0 ? box.x - g.left : g.right - box.x) - radius;
      const end = bend + radius * Math.PI / 2 + Math.abs((down > 0 ? box.y + box.height : box.y) - g.line) - radius;
      const gather = ease(k / .42), run = clamp((k - .42) / .58);
      const lead = run ? bend + (end - bend) * (1 - (1 - run) ** 2.4) : length + (bend - length) * gather;
      const tail = run ? bend * .5 + (end - box.height - bend * .5) * ease(run) : bend * .5 * gather;
      s.taut = ease(k / .3);
      s.road = [run ? bend : 1e6, radius, down, way];
      s.span = [tail, lead,
        9 * Math.sin(k * ms / 1000 * 95) * Math.exp(-Math.max(0, k - .16) * 9) * ease(k / .2) * (1 - run), 1 + 6 * (1 - ease(k / .7))];
      if (k < 1) return true;
      pulled = null; s.taut = 0; s.back = 0; back = now;
      return true;
    }

    function tick(now) {
      const dt = clamp((now - last) / 1000, 0, .034);
      frame = 0;
      if (flat && dt < .028) { frame = requestAnimationFrame(tick); return; } // the plain drawing runs at half speed
      last = now;
      if (trip) travel(now);
      const busy = move(now, dt) || trip;
      draw();
      if (trip || s.words.length) Motion.stir(); // the next engine would stop the wave
      if (busy) wake();
    }
    function wake() {
      if (frame || !paint || !seen || document.hidden || reduced.matches) return;
      if (performance.now() - last > 100) last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    const halt = () => { cancelAnimationFrame(frame); frame = 0; };
    // Out of the key, thread by thread
    function grow() {
      if (reduced.matches) return;
      Object.assign(s, {taut:0, grown:.001, phase:-1.5, words:[]}); speed.phase = 0;
      grew = performance.now();
      draw(); wake();
    }
    // Reduced motion shows the composed still, always
    function still() {
      halt();
      Object.assign(s, {phase:0, breath:0, taut:0, snap:0, swing:0, grown:1, back:1, words:[]}); s.touch.press = 0;
      Object.assign(speed, {phase:0, breath:0, snap:0, swing:0, press:0}); goal.press = goal.snap = 0;
      pulled = grew = back = null;
      draw();
    }

    const pace = () => clamp(760 / (g.right - g.left || 1), .7, 1.8); // of a wave, in lengths of the cloth per second
    host.silk = {
      // The key stands there: now the cloth may come out of it
      begin() {
        if (begun) return;
        begun = true; clearTimeout(waits);
        if (met) grow();
      },
      breathe(on) {
        goal.breath = on ? 1 : 0;
        if (on) said = performance.now();
        if (on && !begun) host.silk.begin();
        if (on && pulled) { pulled = null; s.taut = 0; s.back = 0; back = performance.now(); goal.snap = 0; }
        wake();
      },
      say(loud = 1) {
        if (reduced.matches) return;
        const wide = clamp(44 / (g.right - g.left || 1), .03, .12);
        said = performance.now();
        s.words.push({at:-wide, wide:wide * (.8 + .5 * loud), loud:.16 + .74 * loud, pitch:3 + 2 * loud, speed:pace()});
        if (s.words.length > WORDS) s.words.shift();
        wake();
      },
      // How long a wave takes from the key to a place in the window
      travel(x) {
        if (!canvas || !g.width) return 0;
        const at = ((x - canvas.getBoundingClientRect().left) - g.left) / (g.right - g.left);
        return Math.max(0, Math.abs(clamp(at) - g.key) - .04) / pace() * 1000;
      },
      // The key hits the bottom
      thump() {
        if (reduced.matches) return;
        speed.swing += 5; speed.snap += 3;
        wake();
      },
      pull(box, ms) {
        if (reduced.matches || !paint) return;
        const frameBox = canvas.getBoundingClientRect(), scale = g.width / frameBox.width;
        pulled = {start:performance.now(), ms, box:{x:(box.x - frameBox.left) * scale, y:(box.y - frameBox.top) * scale, height:box.height * scale}};
        goal.breath = goal.press = 0; goal.snap = 1; speed.swing += 14; grew = back = null; s.grown = s.back = 1;
        wake();
      },
      drape() {
        if (reduced.matches) return still();
        goal.breath = goal.snap = 0;
        if (pulled) { pulled = null; s.taut = 0; s.back = 0; back = performance.now(); }
        wake();
      },
    };

    // Nearby: get a context. On screen: may move. The two arrive in any order.
    const meet = () => {
      if (!paint || !seen) return;
      if (!met && demo) { // first sight: the cloth comes out of the key, as soon as that stands, after 600 ms at the latest
        if (begun) grow(); else { s.grown = 0; draw(); waits = setTimeout(host.silk.begin, 600); }
      }
      met = true; wake();
    };
    const start = built => { approach.disconnect(); if (spun) { built?.(); return; } spun = true; spin(built); };
    const needed = Motion.engine(start, host), approach = new IntersectionObserver((list) => { if (list.at(-1).isIntersecting) needed(); }, {rootMargin:'400px'});
    approach.observe(host);
    const arrive = () => { start(); follow(); };
    document.addEventListener('keytrip', arrive);
    if (globalThis.KeyTrip) arrive();
    new IntersectionObserver((list) => { seen = list.at(-1).isIntersecting; if (seen) meet(); else halt(); }).observe(host);
    new ResizeObserver(measure).observe(owner);
    document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); else wake(); });
    document.addEventListener('themechange', measure);
    addEventListener('pageshow', event => { if (event.persisted) measure(); });
    reduced.addEventListener('change', still);
    owner.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || reduced.matches || !g.width) return;
      const frameBox = canvas.getBoundingClientRect(), scale = g.width / frameBox.width;
      goal.x = (event.clientX - frameBox.left) * scale; goal.y = (event.clientY - frameBox.top) * scale;
      const near = Math.abs(goal.y - g.line) < g.half * 1.3 && goal.x > g.left && !pulled && s.grown === 1;
      if (!near && !goal.press) return;
      if (near && !s.touch.press) Object.assign(s.touch, {x:goal.x, y:goal.y});
      goal.press = near ? 1 : 0;
      wake();
    }, {passive:true});
    owner.addEventListener('pointerleave', () => { goal.press = 0; wake(); });
    if (demo) return;
    // Home teaser: one pulse on arrival, on hover, on focus and on every press (which also enters and focuses)
    let calm = 0;
    const pulse = host.silk.pulse = () => {
      if (trip || performance.now() - said < 250) return;
      host.silk.breathe(true); host.silk.say(1);
      clearTimeout(calm); calm = setTimeout(() => host.silk.breathe(false), 420);
    };
    for (const type of ['pointerenter', 'pointerdown', 'focus']) owner.addEventListener(type, pulse, {passive:true});
    new IntersectionObserver((list) => { if (list.at(-1).intersectionRatio >= .25) pulse(); }, {threshold:.25}).observe(host);
  }
  hosts.forEach(weave);
})();
