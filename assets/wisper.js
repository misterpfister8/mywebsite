/* Wisperpfister page: the gesture itself. Hold right ⌘ or the drawn key (iPhone: tap, tap «Fertig»), words
   arrive while it is held, letting go cleans the sentence and types it into the field. A finite sample:
   no microphone, nothing stored. silk.js draws the voice; without it or without WebGL everything still works. */
(() => {
  'use strict';
  const demo = document.querySelector('[data-wisper-demo]');
  if (!demo) return;
  const $ = selector => demo.querySelector(selector);
  const key = $('[data-wisper-key]'), play = $('[data-wisper-play]'), status = $('[data-wisper-status]'), caret = $('.wisper-caret');
  const words = [...demo.querySelectorAll('[data-word]')], typed = [...demo.querySelectorAll('.wisper-final span')], spoken = words.filter(word => !word.matches('del'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 681px)');
  const beside = matchMedia('(min-width: 901px), (min-width: 641px) and (orientation: landscape)'); // the last stage: words beside the mark
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const TEXT = document.documentElement.lang.startsWith('en') ? {
    done:'In the field: ',
    mac:{key:key.getAttribute('aria-label'), hint:'Try it: hold right ⌘ or this key.', listen:'Right ⌘ held · the example speaks, your microphone stays off.', said:'That’s all. Now let go.', clean:'Released · cleaning up.'},
    iphone:{key:'Tap the mic, example without microphone', stop:'Fertig (Done)', hint:'Try it: tap the mic.', listen:'Mic tapped · the example speaks, your microphone stays off.', said:'That’s all. Now tap “Fertig”.', clean:'“Fertig” tapped · cleaning up.'},
  } : {
    done:'Im Feld: ',
    mac:{key:key.getAttribute('aria-label'), hint:'Probier es aus: Halte die rechte ⌘ oder diese Taste.', listen:'Rechte ⌘ gehalten · das Beispiel spricht, dein Mikrofon bleibt aus.', said:'Alles gesagt. Jetzt loslassen.', clean:'Losgelassen · wird bereinigt.'},
    iphone:{key:'Mikrofon tippen, Beispiel ohne Mikrofon', stop:'Fertig', hint:'Probier es aus: Tippe auf das Mikrofon.', listen:'Mikrofon getippt · das Beispiel spricht, dein Mikrofon bleibt aus.', said:'Alles gesagt. Jetzt «Fertig» tippen.', clean:'«Fertig» getippt · wird bereinigt.'},
  };
  const silk = $('.sound-silk').silk;
  const CLEAN = 860, STEP = 52, FLIGHT = 600, YAW = .3, ROOM = 1.35; // the keycap pictures are larger than their box: room for the shadow

  /* 1. Keycaps: one hidden WebGL canvas draws all of them, each .keycap shows its picture. On the platform cards the
     whole picture is drawn: the key stands in raked ground, a press sends a wave through the ridges.
     Without WebGL the CSS keycaps and the drawn rings stay. */
  const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 at; // position; 0 ground, 1 socket, 2 cap
layout(location = 1) in vec3 normal;
uniform vec4 pose;  // yaw, pitch, rocking
uniform vec4 state; // pressed, lit, aspect, day
uniform float zoom; // size of the key in the picture
centroid out vec3 P, N, Q; // centroid: no stray lights where antialiasing samples past an edge
out vec2 screen;
flat out int part;
flat out vec3 lamp, other; // two lamps over the raked ground; they stay where they are while the key turns
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void main() {
  part = int(at.w); Q = at.xyz; P = Q; N = normal;
  if (part == 2) { mat3 rock = rx(pose.z) * ry(pose.w); P = rock * P - vec3(0., 0., state.x * .3); N = rock * N; }
  mat3 turn = rx(-pose.y) * rz(pose.x);
  lamp = vec3(-3.6, 3.4, 3.8) * turn; other = vec3(4.4, 4., 3.6) * turn;
  vec3 e = turn * P;
  float w = 1. - e.z * .13;
  gl_Position = vec4(e.x * .43 * zoom / state.z, e.y * .43 * zoom, -e.z * .13 * w, w);
  screen = gl_Position.xy / w;
}`;
  const FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 pose, state;
uniform float raked;
uniform vec3 skin, print, glow, silk; // silk: where its light comes from, longer = brighter
uniform vec4 wave; // two waves running outwards: distance, strength
uniform sampler2D legend;
centroid in vec3 P, N, Q;
in vec2 screen;
flat in int part;
flat in vec3 lamp, other;
out vec4 color;
float box(vec2 p, float b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float running(float at, float wide) { vec2 r = (at - wave.xz) / wide; return dot(wave.yw, exp(-r * r)); }
// Studio: a large softbox upper left, a narrow one to the right, a dim room
vec3 room(vec3 d) {
  float soft = smoothstep(.75, .2, abs(d.x + .45)) * smoothstep(.6, .15, abs(d.y - .45)) * step(0., d.z);
  float strip = smoothstep(.2, .05, abs(d.x - .74)) * smoothstep(.85, .3, abs(d.y)) * step(-.2, d.z);
  return vec3(.09, .08, .11) + .12 * (d.z * .5 + .5) + vec3(1., .97, .94) * soft * 1.4 + vec3(.8, .74, 1.) * strip * .8;
}
// One fine bright line per ridge, where its flank mirrors the lamp: the light that wanders over a record
float glint(vec3 from, vec3 v, vec2 away, float steep) {
  vec3 h = normalize(normalize(from - Q) + v);
  float along = dot(h.xy, vec2(-away.y, away.x)), wide = max(.09, 1.1 * fwidth(steep)), off = (dot(h.xy, away) / h.z - steep) / wide;
  return exp(-off * off) * .09 / wide * pow(1. - along * along, 9.); // thinner than a pixel means dimmer, not dotted
}
float grain(vec3 at) { return fract(sin(dot(floor(at), vec3(12.99, 78.23, 37.72))) * 43758.55) - .5; }
void main() {
  float up = 1. - state.x, lit = state.y, day = state.w;
  float c = cos(pose.y), s = sin(pose.y), cz = cos(pose.x), sz = sin(pose.x);
  vec3 v = vec3(-sz * s, -cz * s, c), sun = normalize(vec3(-.5, .5, .72));
  if (part == 0) { // shadow on the stage, and the light of a pressed key around the socket
    float far = box(Q.xy, 1.2, .5);
    float fall = 1. - smoothstep(-.45, .8, box(Q.xy - vec2(.42, -.34) * (.7 + .3 * up), 1.2, .5));
    float touch = 1. - smoothstep(-.08, .22, far);
    float rim = mix(smoothstep(1., .7, max(abs(screen.x), abs(screen.y))), 1., raked); // gone before the picture ends
    float a = max(fall * mix(.62, .34, day), touch * mix(.85, .5, day)) * rim;
    vec3 spill = glow * lit * exp(-max(0., far) * 3.4) * mix(.34, .2, day) * rim;
    vec3 ink = vec3(.16, .08, .1);
    float light = 0.;
    if (raked > 0.) { // ridges around the socket: combed sand by day, the grooves of a record by night
      float run = running(far, .5);
      float x = (far - .1 * run) / .26, f = fract(x) - .5, fine = fwidth(x);
      float steep = -f * smoothstep(.5, .5 - max(.12, 1.4 * fine), abs(f)) * smoothstep(-.02, .1, far) * smoothstep(.7, .2, fine) * (1. + 1.6 * run);
      vec2 away = normalize(max(abs(Q.xy) - .7, 1e-4)) * sign(Q.xy);
      float relief = dot(normalize(vec3(away * steep, 1.)), sun) - sun.z + .035 * grain(Q * 80.);
      vec3 shine = vec3(1., .7, .84) * glint(lamp, v, away, steep) + vec3(.56, .42, 1.) * .8 * glint(other, v, away, steep);
      spill += (shine * (.62 + 2.2 * run) * (1. - .75 * fall) + glow * run * (.1 + .4 * max(0., relief))) * (1. - day);
      a = mix(a, 1., clamp(-relief * mix(.9, .5 + .5 * run, day), 0., 1.));
      ink = mix(ink, vec3(.72, .16, .4), min(1., run * 1.2)); // by day the wave is dyed like the silk
      light = clamp(relief * 1.1, 0., 1.) * day * (1. - .7 * fall);
    }
    color = mix(vec4(ink * a * day + spill, max(a, max(spill.r, max(spill.g, spill.b)))), vec4(1., .99, .97, 1.), light);
    return;
  }
  vec3 n = normalize(N);
  float nl = max(0., dot(n, sun)), nv = max(0., dot(n, v));
  float fresnel = .045 + .5 * pow(max(0., 1. - nv), 4.);
  vec3 base = part == 1 ? mix(vec3(.07, .058, .088), vec3(.66, .61, .56), day) : skin, col;
  float shade = part == 1 ? mix(.25, 1., smoothstep(-.02, .2, box(P.xy, 1., .42) + .1 * up)) : mix(.62, 1., smoothstep(-.1, .5, P.z + state.x * .3));
  col = base * (.42 + .8 * nl + .5 * room(n)) * shade + room(reflect(-v, n)) * fresnel * 1.9 * shade;
  col += glow * lit * (part == 1 ? .28 : .1) * (.4 + max(0., n.x));
  col += vec3(.62, .34, 1.) * pow(max(0., dot(n, silk)), 1.6) * shade; // the silk next to it
  col *= 1. + .07 * grain(Q * 150.); // cast plastic is never quite smooth
  if (part == 2) { // printed legend; it lights up while the key is held
    vec2 uv = Q.xy / .8 * vec2(.5, -.5) + .5;
    float on = smoothstep(.6, .85, n.z), ink = texture(legend, uv).a * on;
    col = mix(col, print * (.4 + .7 * nl), ink);
    float backlit = step(.5, print.r);
    col += glow * lit * (backlit * (ink * .55 + textureLod(legend, uv, 5.5).a * on * .4) + (1. - backlit) * (1. - ink) * .16);
  }
  color = vec4(pow(col / (1. + .16 * col), vec3(.9)), 1.);
}`;
  /* The last stage: a cloth of the same threads over the whole window, the app's mark pushed into it from below. One height
     field says where every thread lies; hand, waves and scrolling only change its numbers. */
  const FOLDS = `#version 300 es
precision highp float;
uniform vec4 pose;    // yaw, pitch, shape of the picture, day
uniform vec4 state;   // the mark: how far through the cloth, its light; how far the folds have run; units of a thread
uniform vec4 seat;    // the mark in the picture; size of a unit; the part of the height in which the threads end
uniform vec4 calm;    // how the cloth comes to rest where the words stand; the part of the height in which it comes out of the haze
uniform vec4 wave[2]; // middle, distance, strength
uniform vec4 hand;    // middle, lift, reach
uniform vec2 haul;    // how far it pulls the cloth along
uniform sampler2D legend;
float box(vec2 p, float b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec2 pulled(vec2 p) { vec2 o = (p - hand.xy) / hand.w; return p - haul * exp(-.7 * dot(o, o)); }
float print(vec2 p, float soft) { return textureLod(legend, p / 1.02 * vec2(.5, -.5) + .5, soft).a * smoothstep(.98, .7, max(abs(p.x), abs(p.y))); }
vec2 lying(vec2 p) { return vec2(p.x * cos(pose.x) - p.y * sin(pose.x), p.x * sin(pose.x) + p.y * cos(pose.x)); } // as the picture sees it
float free(vec2 q) { return smoothstep(0., 1., dot(q, calm.xy) + calm.z); }
float cloth(vec2 at) {
  vec2 p = pulled(at); // the cloth is pulled, the mark below it stays where it is
  float off = max(0., box(at, .84, .38) + .05), turn = atan(p.y, p.x + 1e-4), dome = min(1., dot(at * at, at * at) * 1.3);
  // Tight over the edge of the mark, then a long way down to the ground; pleats start at the corners
  float z = state.x * (.5 * exp(-pow(off * 2.1, 1.7)) + .5 * exp(.16 - .85 * sqrt(off * off + .036)) + .07 * (1. - dome) + .05 * print(at, 4.));
  z += state.x * .15 * sin(12. * turn + 1.4) * (.5 - .5 * cos(4. * turn)) * smoothstep(.05, .7, off) * exp(-off * .5);
  // Long folds run to it from both sides
  vec2 q = lying(p), g = q * vec2(.42, 1.15) + vec2(1e-4, 0.);
  float loose = mix(.34, 1., free(q)), r = length(g), a = atan(g.y, g.x);
  float one = 7. * a + 1.1 * sin(.8 * r + state.z) + .6, two = 12. * a - 1.4 * sin(.6 * r - .7 * state.z) + 2.;
  z += loose * smoothstep(.5, 2.6, off) * (.2 * sin(one + .55 * sin(one)) + .085 * sin(two + .5 * sin(two)));
  z += loose * .12 * sin(.75 * q.x + .9 * q.y + 1.3 * state.z) * smoothstep(.2, 2., off);
  // The hand below it, and what runs outwards from a press
  vec2 o = (at - hand.xy) / hand.w;
  z += hand.z * exp(-1.6 * dot(o, o));
  for (int i = 0; i < 2; i++) { float s = (length(at - wave[i].xy) - wave[i].z) / .5; z += .3 * wave[i].w * exp(-s * s); }
  return z;
}`;
  // All that depends on the folds is found out per knot of the net, which is finer around the mark; a pixel only adds threads and light
  const DRAPE = `
layout(location = 0) in vec2 knot; // -1..1, the mark in the middle
out vec2 sheet, screen, rise;
out vec3 air; // shade, how freely the cloth lies, waves
vec3 sun() { return normalize(vec3(-.62 + .25 * sin(state.z), .5, .62)); }
void main() {
  float c = cos(pose.y), s = sin(pose.y), cz = cos(pose.x), sz = sin(pose.x), K = seat.z;
  vec2 e = knot * (.45 + .55 * knot * knot) * mix(vec2(1.25, 1.5) + seat.xy, vec2(1.25, 1.1) - seat.xy, step(0., knot));
  float y = e.y / (c * K - .13 * s * e.y), x = e.x * (1. + .13 * s * y) * pose.z / K;
  sheet = vec2(cz * x + sz * y, cz * y - sz * x);
  float z = cloth(sheet), near = c * z - s * y, w = 1. - .13 * near;
  gl_Position = vec4(x * K / pose.z + seat.x * w, (c * y + s * z) * K + seat.y * w, -near * .13 * w, w);
  screen = gl_Position.xy / w;
  rise = vec2(cloth(sheet + vec2(.018, 0.)) - z, cloth(sheet + vec2(0., .018)) - z) / .018;
  air = vec3(1., free(vec2(x, y)), 0.);
  vec3 to = sun(); // folds shade each other
  for (int i = 1; i < 4; i++) { float t = .16 * float(i * i); air.x = min(air.x, 1. - .8 * clamp((cloth(sheet + to.xy * t) - z - to.z * t * 1.1) / (.12 + .3 * t), 0., 1.)); }
  for (int i = 0; i < 2; i++) { float q = (length(sheet - wave[i].xy) - wave[i].z) / .42; air.z += wave[i].w * exp(-q * q); }
}`;
  const SATIN = `
uniform vec3 dye[5];
in vec2 sheet, screen, rise;
in vec3 air;
out vec4 color;
float chance(float i) { return fract(sin(i * 91.345 + 3.7) * 47453.5453); }
void main() {
  float c = cos(pose.y), s = sin(pose.y), cz = cos(pose.x), sz = sin(pose.x), day = pose.w, open = air.y;
  vec3 v = vec3(-sz * s, -cz * s, c), n = normalize(vec3(-rise, 1.)), along = normalize(vec3(cz, -sz, dot(rise, vec2(cz, -sz))));
  vec3 sun = normalize(vec3(-.62 + .25 * sin(state.z), .5, .62)), back = normalize(vec3(.8, .35, .4));
  float nl = mix(.5, 1., open) * max(0., dot(n, sun)) * air.x + mix(.34, 0., open) * day, nb = max(0., dot(n, back));
  float ah = dot(along, normalize(sun + v)), bh = dot(along, normalize(back + v));
  float sheen = pow(max(0., 1. - ah * ah), 22.) * nl * nl * mix(.12 + .5 * day, 1., open), glint = pow(max(0., 1. - bh * bh), 30.) * nb * nb, rim = pow(1. - max(0., dot(n, v)), 3.);
  // Threads
  vec2 own = pulled(sheet);
  float line = (own.x * sz + own.y * cz) / state.w, fine = fwidth(line), far = smoothstep(.3, .8, fine), id = floor(line);
  float kind = mix(chance(id), .5, far), thread = mix(clamp(1.1 + .4 * kind - abs(fract(line) - .5) / fine, 0., 1.), .45, far);
  float g = clamp(screen.x * .5 + .5, 0., .999) * 4.;
  int k = int(g);
  vec3 tint = mix(dye[k], dye[k + 1], smoothstep(0., 1., fract(g)));
  float mark = print(sheet, 3.), inside = state.y * (mark * 1.1 + print(sheet, 6.) * .9);
  // It comes out of the haze; at its lower end the threads run out one by one
  float foot = (screen.y * .5 + .5) / seat.w, whole = smoothstep(.6, 1.2, foot), top = smoothstep(1., 1. - 2. * calm.w, screen.y);
  float ends = smoothstep(0., .22, foot - .8 * chance(id + 17.) - .14 * sin(.9 * (own.x * cz - own.y * sz) + 40. * chance(id)) - .1);
  vec3 night = mix(vec3(.028, .012, .05), vec3(.235, .095, .29), nl) + tint * (.05 + .55 * sheen * (.5 + .5 * kind)) + dye[4] * glint * .22 + tint * rim * .1;
  night += tint * thread * (.05 + .2 * nl + .75 * sheen + .5 * air.z) + vec3(1., .72, .86) * (inside * (.3 + .45 * thread) + sheen * sheen * .3);
  vec3 light = mix(mix(vec3(.74, .53, .68), tint, .3), vec3(1., .965, .955), smoothstep(.05, .85, nl)) - (1. - tint) * thread * (.1 + .16 * (1. - nl)) * (1. - .7 * sheen) + sheen * .12 - (1. - dye[4]) * glint * .1;
  light = mix(light, mix(vec3(.72, .24, .47), tint, .2), mark * (.34 + .4 * state.y) + .3 * air.z * thread);
  float a = max(whole, ends * thread * .7) * top;
  color = vec4(clamp(mix(mix(tint, vec3(1., .95, .96), day * .75), mix(night, light, day), whole), 0., 1.) * a, a);
}`;
  const PATHS = {
    cmd:'M9 9h6v6H9zM9 9V6.2A2.8 2.8 0 1 0 6.2 9H9M15 9V6.2A2.8 2.8 0 1 1 17.8 9H15M9 15v2.8A2.8 2.8 0 1 1 6.2 15H9M15 15v2.8a2.8 2.8 0 1 0 2.8-2.8H15',
    bars:'M5.1 10.9v2.2M7.4 9.3v5.4M9.7 7.3v9.4M12 5.3v13.4M14.3 7.3v9.4M16.6 9.3v5.4M18.9 10.9v2.2',
    mic:'M12 3a2.6 2.6 0 0 1 2.6 2.6v5.8a2.6 2.6 0 0 1-5.2 0V5.6A2.6 2.6 0 0 1 12 3zM5.8 11.2a6.2 6.2 0 0 0 12.4 0M12 17.4V21M8.6 21h6.8',
  };
  const SKINS = {
    cmd:{skin:[.125, .105, .16], print:[1, .97, 1], glow:[1, .42, .66]},
    mic:{skin:[.95, .27, .47], print:[.13, .012, .07], glow:[1, .62, .76]},
  };
  SKINS.stop = SKINS.mic; SKINS.bars = SKINS.cmd;

  // Rings of rounded squares, inside out: [half size, corner, height, normal outward, normal up]; no normal = the dish
  function solid() {
    const at = [], normal = [], index = [], ARC = 8, rim = 4 * (ARC + 1);
    const add = (part, rings) => rings.forEach(([half, corner, z, out, up], j) => {
      const size = Math.hypot(out, up), first = at.length / 4;
      for (let c = 0; c < 4; c++) for (let i = 0; i <= ARC; i++) {
        const a = (c + i / ARC) * Math.PI / 2, x = c % 3 ? -1 : 1, y = c < 2 ? 1 : -1;
        at.push(x * (half - corner) + corner * Math.cos(a), y * (half - corner) + corner * Math.sin(a), z, part);
        normal.push(...(up ?? 0) + (out ?? 0) ? [Math.cos(a) * out / size, Math.sin(a) * out / size, up / size] : at.slice(-4, -2).map(q => -.3 * q).concat(1));
      }
      if (j) for (let i = 0; i < rim; i++) {
        const b = first + i, d = first + (i + 1) % rim;
        index.push(b - rim, b, d - rim, d - rim, b, d);
      }
    });
    const steps = (n, fn) => Array.from({length:n}, (_, i) => fn((i + 1) / n));
    const round = (half, corner, z, f, turn) => steps(6, t => [half + f * Math.sin(t * turn), corner + f * Math.sin(t * turn), z - f * (1 - Math.cos(t * turn)), Math.sin(t * turn), Math.cos(t * turn)]);
    const dish = steps(7, t => [.7 * t, .3 * t, .56 + .08 * t * t]), edge = round(.7, .3, .64, .1, 1.3), [half, , z] = edge.at(-1);
    add(0, [[.01, .001, -.4, 0, 1], [7.5, .1, -.4, 0, 1]]);
    add(1, [[.3, .1, -.14, 0, 1], [1.14, .44, -.14, 0, 1], ...round(1.14, .44, -.14, .06, Math.PI / 2), [1.2, .5, -.4, 1, 0]]);
    add(2, [[.001, .0005, .56], ...dish, ...edge, [half, .397, z, z, 1 - half], [1, .42, 0, z, 1 - half], [.98, .4, -.04, 1, 0]]);
    return {at:new Float32Array(at), normal:new Float32Array(normal), index:new Uint16Array(index)};
  }

  function legend(kind) {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    canvas.width = canvas.height = 512;
    pen.translate(256, 256);
    pen.strokeStyle = pen.fillStyle = '#fff'; pen.lineCap = pen.lineJoin = 'round';
    if (kind === 'stop') {
      pen.font = '600 118px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
      pen.fillText('Fertig', 0, 8);
    } else {
      pen.scale(12.5, 12.5); pen.translate(-12, -12); pen.lineWidth = 1.7;
      const path = new Path2D(PATHS[kind]);
      pen.stroke(path);
      if (kind === 'mic') pen.fill(new Path2D(PATHS.mic.split('M5.8')[0]));
    }
    return canvas;
  }

  // Each cap: a spring for the press, one for the light, two for rocking under the finger
  function forge() {
    const caps = [...document.querySelectorAll('.keycap')].map(host => {
      const picture = host.closest('.platform-icon');
      const cap = {host, picture, waves:[], kind:host.matches('.keycap-mic') ? 'mic' : 'cmd', now:[0, 0, 0, 0], speed:[0, 0, 0, 0], goal:[0, 0, 0, 0], stiff:[1300, 160, 260, 260], damp:[30, 22, 22, 22], yaw:host.closest('.platform-card:nth-child(2)') ? YAW : -YAW, near:key.contains(host), pen:null, paint:() => paint(cap)};
      host.cap = cap;
      return cap;
    });
    // The cloth of the last stage has springs for: the mark, its light, the hand (across, up, how high), the folds, the pull (across, up)
    const stage = document.querySelector('.wisper-soon'), veil = {picture:stage.querySelector('.wisper-veil'), waves:[], now:Array(8).fill(0), speed:Array(8).fill(0), goal:Array(8).fill(0), stiff:[230, 90, 110, 110, 130, 60, 150, 150], damp:[14, 15, 20, 20, 17, 15.5, 9, 9], pen:null, paint:() => drape()};
    const things = [...caps, veil];
    const shop = document.createElement('canvas');
    let gl, U, V, frame = 0, last = 0;

    const strip = () => { V = null; stage.dataset.cloth = 'print'; things.forEach(thing => { thing.pen?.canvas.parentElement.classList.remove('is-solid'); thing.pen?.canvas.remove(); thing.pen = null; }); silk?.begin(); };
    // A program with its net: use() makes both the current ones
    function equip({program, uniforms}, data, index) {
      const net = gl.createVertexArray();
      gl.bindVertexArray(net);
      data.forEach(([list, size], slot) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      return Object.assign(uniforms, {use() { gl.useProgram(program); gl.bindVertexArray(net); }, draw() { gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0); }});
    }
    function build() {
      const next = globalThis.SilkGL?.open(shop, {antialias:true, depth:true});
      if (!next) { strip(); return; }
      // The canvases take their place at once, so nothing moves later; the pictures follow when the shader is ready
      delete stage.dataset.cloth;
      things.forEach(thing => { const canvas = document.createElement('canvas'); thing.pen = canvas.getContext('2d'); (thing.picture || thing.host).append(canvas); });
      SilkGL.link(next, VERTEX, FRAGMENT, made => {
        if (!made) { strip(); return; }
        gl = next;
        const mesh = solid();
        U = equip(made, [[mesh.at, 4], [mesh.normal, 3]], mesh.index); U.prints = {};
        for (const kind of ['cmd', 'mic', 'stop', 'bars']) {
          gl.bindTexture(gl.TEXTURE_2D, U.prints[kind] = gl.createTexture());
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, legend(kind)); gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        }
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        all();
        silk?.begin();
        wake(); // whatever was pressed in the meantime
        weave();
      });
    }
    // The cloth lies at the end of the page: it is woven when that comes near
    function weave() {
      if (!gl || !veil.near || V || veil.busy) return;
      const loom = gl;
      veil.busy = true;
      SilkGL.link(gl, FOLDS + DRAPE, FOLDS + SATIN, made => {
        veil.busy = false;
        if (!made || loom !== gl) return;
        const WIDE = 320, HIGH = 200, knots = [], index = [];
        for (let j = 0; j <= HIGH; j++) for (let i = 0; i <= WIDE; i++) {
          knots.push(2 * i / WIDE - 1, 2 * j / HIGH - 1);
          if (i && j) { const b = j * (WIDE + 1) + i, d = b - WIDE - 1; index.push(d - 1, d, b, d - 1, b, b - 1); }
        }
        V = equip(made, [[new Float32Array(knots), 2]], new Uint16Array(index));
        drape();
      });
    }
    function paint(cap) {
      const key = cap.host.clientHeight * ROOM, ratio = Math.min(3, devicePixelRatio);
      const [width, height] = cap.picture ? [cap.picture.clientWidth, cap.picture.clientHeight] : [cap.host.clientWidth * ROOM, key];
      if (!gl || !cap.pen || !width) return;
      const w = Math.round(width * ratio), h = Math.round(height * ratio), {skin, print, glow} = SKINS[cap.kind], canvas = cap.pen.canvas;
      const day = document.documentElement.dataset.theme === 'light', silk = cap.near ? (day ? .2 : .55) + .4 * cap.now[1] : day ? 0 : .3;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (shop.width < w || shop.height < h) { shop.width = Math.max(shop.width, w); shop.height = Math.max(shop.height, h); }
      gl.viewport(0, shop.height - h, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      U.use();
      gl.bindTexture(gl.TEXTURE_2D, U.prints[cap.kind]);
      gl.uniform4f(U.pose, cap.yaw + cap.now[3] * .5, .62 - cap.now[2] * .4, cap.now[2], cap.now[3]);
      gl.uniform4f(U.state, clamp(cap.now[0], -.3, 1.15), cap.now[1], w / h, day ? 1 : 0);
      gl.uniform1f(U.zoom, key / height); gl.uniform1f(U.raked, cap.picture ? 1 : 0);
      gl.uniform4fv(U.wave, [0, 1].flatMap(i => cap.waves[i] ? [cap.waves[i].at, cap.waves[i].loud] : [0, 0]));
      gl.uniform3fv(U.skin, skin); gl.uniform3fv(U.print, print); gl.uniform3fv(U.glow, glow);
      gl.uniform3fv(U.silk, (wide.matches || !cap.near ? [1, .3, .3] : [-.3, 1, .3]).map(x => x * silk)); // beside the key, on phones above it
      U.draw();
      cap.pen.clearRect(0, 0, w, h);
      cap.pen.drawImage(shop, 0, 0, w, h, 0, 0, w, h);
      canvas.parentElement.classList.add('is-solid'); // only now: the flat key stays until the solid one is there
    }
    // Where the mark stands in the picture (its height is 2), how large it is, and how the cloth comes to rest for the words: beside them or above them
    const TILT = .56;
    function lens() {
      const {clientWidth:w, clientHeight:h} = veil.picture, unit = beside.matches ? Math.min(w * .098, h * .21) : Math.min(w * .27, h * .2);
      return {w, h, unit, size:2 * unit / h, x:beside.matches ? .4 : .08, y:beside.matches ? .2 : 1 - 3.8 * unit / h, calm:beside.matches ? [.34, .12, 1.3] : [0, .5, 1.7]};
    }
    function drape() {
      const {w:width, h:height, unit, size, x, y, calm} = lens();
      if (!V || !veil.pen || !width) return;
      const ratio = Math.min(3, devicePixelRatio, Math.sqrt(2.8e6 / width / height)), w = Math.round(width * ratio), h = Math.round(height * ratio), {canvas} = veil.pen;
      const day = document.documentElement.dataset.theme === 'light', [mark, lit, across, up, high, run, pullX, pullY] = veil.now;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (shop.width < w || shop.height < h) { shop.width = Math.max(shop.width, w); shop.height = Math.max(shop.height, h); }
      gl.viewport(0, shop.height - h, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      V.use();
      gl.bindTexture(gl.TEXTURE_2D, U.prints.bars);
      gl.uniform4f(V.pose, -.34, TILT, w / h, day ? 1 : 0);
      gl.uniform4f(V.state, mark, lit + (day ? 0 : .3) * mark, run, 3.1 / unit);
      gl.uniform4f(V.seat, x, y, size, Math.min(.3, 150 / height));
      gl.uniform4f(V.calm, ...calm, Math.min(.25, (beside.matches ? 200 : 110) / height));
      gl.uniform4fv(V.wave, [0, 1].flatMap(i => veil.waves[i] ? [veil.waves[i].x, veil.waves[i].y, veil.waves[i].at, veil.waves[i].loud] : [0, 0, 0, 0]));
      gl.uniform4f(V.hand, across, up, high, 1.15);
      gl.uniform2f(V.haul, pullX, pullY);
      gl.uniform3fv(V.dye, SilkGL.dye(day));
      V.draw();
      veil.pen.clearRect(0, 0, w, h);
      veil.pen.drawImage(shop, 0, 0, w, h, 0, 0, w, h);
      veil.picture.classList.add('is-solid');
    }
    function tick(now) {
      // The springs need steps of 1/60 s at most, but keep their speed on a phone that saves power at 30 frames
      const past = clamp((now - last) / 1000, 0, .1), steps = Math.ceil(past * 60) || 1, dt = past / steps;
      last = now; frame = 0;
      let busy = false;
      for (const cap of things) {
        let moves = false;
        cap.now.forEach((_, i) => {
          for (let n = 0; n < steps; n++) {
            cap.speed[i] += ((cap.goal[i] - cap.now[i]) * cap.stiff[i] - cap.speed[i] * cap.damp[i]) * dt;
            cap.now[i] += cap.speed[i] * dt;
          }
          if (Math.abs(cap.goal[i] - cap.now[i]) + Math.abs(cap.speed[i]) * .02 > .001) moves = true;
          else { cap.now[i] = cap.goal[i]; cap.speed[i] = 0; }
        });
        if (cap !== veil && cap.now[0] > 1 && cap.speed[0] > 0) { // hits the bottom and bounces
          if (cap.speed[0] > 8) cap.thump?.();
          cap.speed[0] *= -.3; cap.now[0] = 1;
        }
        cap.waves = cap.waves.filter(wave => { wave.at += past * 5.2; wave.loud *= Math.exp(-past * 1.9); return wave.at < 7; });
        moves = cap.waves.length > 0 || moves;
        // A new legend arrives while the cap is down
        if (cap.next && cap.now[0] > .8) { cap.kind = cap.next; cap.next = null; if (!cap.held) cap.goal[0] = 0; moves = true; }
        if (moves || cap.fresh) { cap.paint(); cap.fresh = moves; }
        busy = moves || busy;
      }
      if (busy && !document.hidden) frame = requestAnimationFrame(tick);
    }
    const wake = () => { if (gl && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    const all = () => things.forEach(thing => thing.paint());
    shop.addEventListener('webglcontextlost', event => {
      event.preventDefault(); gl = null; cancelAnimationFrame(frame); frame = 0;
      strip();
    });
    shop.addEventListener('webglcontextrestored', build);
    build();
    const sizes = new ResizeObserver(all);
    sizes.observe(demo); sizes.observe(stage);
    if (reduced.matches) veil.now[0] = veil.goal[0] = 1;
    new IntersectionObserver(entries => {
      veil.near = entries.at(-1).isIntersecting;
      if (veil.near) weave(); else shop.width = shop.height = 1; // its large picture is no longer needed
    }, {rootMargin:'900px 0px'}).observe(stage);
    document.addEventListener('themechange', all);
    addEventListener('pageshow', event => { if (event.persisted) all(); });

    return {
      press(cap, on, x = 0, y = 0) {
        cap.held = on;
        cap.goal[0] = on || cap.next ? 1 : 0; cap.goal[2] = on ? y * .1 : 0; cap.goal[3] = on ? x * .1 : 0;
        if (reduced.matches) { cap.now = [...cap.goal]; cap.speed.fill(0); paint(cap); } else wake();
      },
      tilt(cap, x, y) { if (!cap.held && !reduced.matches) { cap.goal[2] = y * .16; cap.goal[3] = x * .16; wake(); } },
      light(cap, now, then) { cap.goal[1] = then; if (now) cap.speed[1] += now; if (reduced.matches) { cap.now[1] = then; paint(cap); } else wake(); },
      strike(cap, loud, spot = {}) { if (!reduced.matches) { cap.waves.unshift({at:-.2, loud, ...spot}); cap.waves.length = Math.min(2, cap.waves.length); wake(); } },
      drop(cap) { cap.speed[0] += 20; wake(); },
      show(cap, kind) {
        if (cap.kind === kind || reduced.matches || !gl) { cap.kind = kind; cap.next = null; paint(cap); return; }
        cap.next = kind; cap.goal[0] = 1; wake();
      },
      stage, veil, wake,
      // The point of the lying cloth below a point of the window
      below({clientX, clientY}) {
        const {w, h, size:K, x, y} = lens(), box = veil.picture.getBoundingClientRect(), ex = 2 * (clientX - box.left) / w - 1 - x, ey = 1 - 2 * (clientY - box.top) / h - y;
        const c = Math.cos(TILT), s = Math.sin(TILT), cz = Math.cos(-.34), sz = Math.sin(-.34), up = ey / (c * K - .13 * s * ey), across = ex * (1 + .13 * s * up) * w / h / K;
        return [cz * across + sz * up, cz * up - sz * across];
      },
    };
  }
  const smith = forge(), cap = key.querySelector('.keycap').cap;
  cap.thump = () => silk?.thump();
  // Flown in from the home page (transitions.js) it lands with its weight
  const land = () => setTimeout(() => smith.drop(cap), globalThis.KeyTrip.end - performance.now() - 50);
  document.addEventListener('keytrip', land);
  if (globalThis.KeyTrip) land();

  /* 2. The gesture */
  let timers = [], by = null, waiting = 0;
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  const platform = () => demo.querySelector('input[name=platform]:checked').value;
  const text = () => TEXT[platform()];
  const listening = () => demo.dataset.phase === 'listen';
  function phase(name, line) { demo.dataset.phase = name; status.textContent = line; }
  function way(share) { demo.style.setProperty('--said', share); }
  function press(on, x, y) { key.classList.toggle('is-down', on); smith.press(cap, on, x, y); }
  function dress() {
    const iphone = platform() === 'iphone', stopping = iphone && listening();
    key.setAttribute('aria-label', stopping ? text().stop : text().key);
    key.classList.toggle('is-stop', stopping);
    smith.show(cap, stopping ? 'stop' : iphone ? 'mic' : 'cmd');
  }

  const loud = word => clamp(word.textContent.length / 9, .3, 1);
  const speak = word => { silk?.say(loud(word)); smith.light(cap, 3 + 6 * loud(word), .55); };
  function utter(word) {
    word.dataset.on = '';
    way(words.filter(w => 'on' in w.dataset).length / words.length);
  }
  // Speech rhythm: long words take longer, a comma is a breath
  const pace = word => 110 + 24 * word.textContent.length + (word.textContent.endsWith(',') ? 110 : 0);

  function listen(source) {
    stop(); by = source;
    words.forEach(word => delete word.dataset.on); delete demo.dataset.said; way(0);
    phase('listen', text().listen);
    dress();
    if (reduced.matches) { // the same steps as hard cuts
      words.forEach(utter);
      if (source === 'play') later(finish, 1600);
      return;
    }
    silk?.breathe(true); smith.light(cap, 0, .55);
    // Its wave leaves the key earlier and drops the word where it belongs, just as it passes there
    let at = 220;
    for (const word of words) {
      const box = word.getBoundingClientRect();
      later(() => speak(word), Math.max(60, at - (silk?.travel(box.left + box.width / 2) ?? 0)));
      later(() => utter(word), at);
      at += pace(word);
    }
    later(() => { if (source === 'play') release(); else { demo.dataset.said = 'all'; status.textContent = text().said; } }, at);
  }
  // Letting go early says the rest quickly, so the clean sentence always matches what was said
  function release() {
    if (!listening()) return;
    if (reduced.matches) return finish();
    stop(); by = null;
    if (platform() === 'mac') press(false);
    const rest = words.filter(word => !('on' in word.dataset));
    rest.forEach((word, i) => later(() => { speak(word); utter(word); }, i * 36));
    later(clean, rest.length ? rest.length * 36 + 160 : 0);
  }
  function clean() {
    strike();
    phase('clean', text().clean);
    press(false); dress(); smith.light(cap, 0, 0);
    // A strand of the silk runs into the field and stands there as the caret, just as the first word lands
    const first = typed[0].getBoundingClientRect(), last = typed.at(-1).getBoundingClientRect(), box = caret.getBoundingClientRect();
    silk?.pull({x:first.left - 2, y:box.top + first.top - last.top, height:box.height}, CLEAN);
    fly();
    later(settle, CLEAN);
  }
  // One hand strikes everything out: it writes at one speed and lifts the pen between the words
  function strike() {
    const strokes = [...demo.querySelectorAll('.wisper-raw del')], speed = strokes.reduce((sum, del) => sum + del.offsetWidth, 0) / 340;
    let at = 0;
    strokes.forEach((del, i) => {
      const ms = del.offsetWidth / speed;
      del.style.setProperty('--at', `${Math.round(at)}ms`); del.style.setProperty('--ms', `${Math.round(ms)}ms`);
      at += ms + (del.nextElementSibling === strokes[i + 1] ? 14 : 60);
    });
  }
  // What is left lights up on the spoken line, closes ranks, lifts off one word after the other, straightens up and lands in the field
  function fly() {
    const whole = FLIGHT + (typed.length - 1) * STEP, steps = Array.from({length:37}, (_, i) => i / 36), smooth = (a, b, t) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    const boxes = list => list.map(word => word.getBoundingClientRect()), long = list => list.reduce((sum, box) => sum + box.width, 0), grade = word => parseFloat(getComputedStyle(word).fontSize);
    const places = boxes(typed), end = caret.getBoundingClientRect(), timing = {duration:whole, delay:CLEAN - FLIGHT, fill:'backwards'};
    const size = Math.min(grade(spoken[0]) / grade(typed[0]) * .92, long(boxes(spoken)) / long(places)); // without our fonts the typed words are the wider ones
    typed.forEach((word, i) => {
      const from = spoken[i].getBoundingClientRect(), to = places[i], x = from.left - to.left, y = from.top + from.height / 2 - to.top - to.height / 2;
      const lift = y < 0 ? 30 : 0; // the field lies below: they rise before they drop
      word.animate(steps.map(offset => {
        const all = offset * whole / FLIGHT, t = clamp(all - i * STEP / FLIGHT, 0, 1), away = 1 - smooth(0, .78, all); // sideways all at once, so nobody overtakes
        const wide = 1 + (size - 1) * away, high = y * (1 - smooth(.16, .94, t)) - lift * Math.sin(Math.PI * Math.min(1, t / .7));
        return {offset, opacity:Math.min(1, all * 8), color:t < .8 ? 'var(--wisper-text)' : 'var(--ink)', transform:`translate(${x * away}px, ${high}px) skewX(${-13 * away}deg) scale(${wide}, ${wide * (1 - .12 * Math.sin(Math.PI * smooth(.9, 1, t)))})`};
      }), timing);
      spoken[i].animate({opacity:[1, .22, .22, 1], offset:[0, .16, .7, 1]}, {...timing, duration:whole + 300});
    });
    // The caret runs ahead of them; a new line starts on the left again
    const frames = [];
    places.forEach((box, i) => {
      const offset = i / typed.length, y = box.top - places.at(-1).top;
      if (i && places[i - 1].top !== box.top) frames.push({offset, transform:`translate(${places[i - 1].right - end.left}px, ${places[i - 1].top - places.at(-1).top}px)`});
      frames.push({offset, transform:`translate(${box.left - 3 - end.left}px, ${y}px)`});
    });
    caret.animate([...frames, {offset:1, transform:'none'}], {duration:typed.length * STEP, delay:CLEAN, fill:'backwards'});
  }
  function settle() {
    stop(); by = null; delete demo.dataset.said; way(1);
    words.forEach(word => { word.dataset.on = ''; });
    phase('done', TEXT.done + typed.map(word => word.textContent).join(' '));
    press(false); dress(); smith.light(cap, 0, 0);
  }
  function finish() { [...typed, ...spoken, caret].forEach(el => el.getAnimations().forEach(run => run.cancel())); settle(); silk?.drape(); }
  const auto = () => { listen('play'); if (listening()) { press(true); if (platform() === 'iphone') later(() => press(false), 150); } };
  const toggle = () => { if (listening()) release(); else listen('tap'); };
  let held = 0, lifted = -1e4; // the mic is made for a tap; whoever keeps the thumb on it speaks as long as it stays
  const spot = event => {
    const box = key.getBoundingClientRect();
    return [clamp(2 * (event.clientX - box.left) / box.width - 1, -1, 1), clamp(2 * (event.clientY - box.top) / box.height - 1, -1, 1)];
  };

  key.addEventListener('pointerdown', event => {
    if (event.button || !event.isPrimary) return;
    press(true, ...spot(event));
    if (platform() === 'iphone') { // a tap: click decides
      clearTimeout(held);
      held = listening() ? 0 : setTimeout(() => { held = 0; listen('hold'); }, 260);
      return;
    }
    key.setPointerCapture(event.pointerId);
    listen('pointer');
  });
  key.addEventListener('pointerup', event => {
    if (!event.isPrimary) return;
    clearTimeout(held); press(false);
    if (by === 'hold') { lifted = event.timeStamp; release(); } else if (by === 'pointer') release();
  });
  key.addEventListener('pointercancel', () => { clearTimeout(held); press(false); if (by === 'pointer' || by === 'hold') finish(); });
  key.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') smith.tilt(cap, ...spot(event)); });
  // The Mac key stays down for whoever holds it; the iPhone key only under the finger
  key.addEventListener('pointerleave', () => { if (!waiting && (!by || platform() === 'iphone') && by !== 'hold') press(false); });
  key.addEventListener('contextmenu', event => event.preventDefault());
  key.addEventListener('click', event => {
    if (platform() === 'iphone') { if (event.timeStamp - lifted > 400) toggle(); } // the end of a hold is no tap
    else if (!event.detail) auto(); // assistive technology cannot hold
  });
  key.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat) return;
    press(true);
    if (platform() === 'iphone') toggle(); else listen('key');
  });
  key.addEventListener('keyup', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    press(false);
    if (by === 'key') release();
  });
  key.addEventListener('blur', () => { if (by === 'key') finish(); });

  // The real right ⌘: only while the drawn key is on screen, and never in the way of a shortcut
  let inView = false;
  new IntersectionObserver(entries => { inView = entries.at(-1).intersectionRatio >= .6; }, {threshold:.6}).observe(key);
  // Scrolled away: the sample ends on its result instead of running unseen
  new IntersectionObserver(entries => { if (!entries.at(-1).isIntersecting && (waiting || demo.dataset.phase !== 'done')) drop(); }).observe(demo);
  function drop() { clearTimeout(waiting); waiting = 0; if (demo.dataset.phase !== 'done') finish(); else press(false); }
  addEventListener('keydown', event => {
    if (!/^(Meta|OS)Right$/.test(event.code)) { if (waiting || by === 'meta') drop(); return; }
    if (event.repeat || by || !inView || platform() !== 'mac' || document.activeElement?.matches('input:not([type=radio]), textarea, [contenteditable]')) return;
    press(true);
    waiting = setTimeout(() => { waiting = 0; listen('meta'); }, 140);
  });
  addEventListener('keyup', event => {
    if (!/^(Meta|OS)Right$/.test(event.code)) return;
    if (waiting) drop();
    else if (by === 'meta') { press(false); release(); }
  });
  addEventListener('blur', () => { if (waiting || (by && by !== 'play')) drop(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && (waiting || demo.dataset.phase !== 'done')) drop(); });
  addEventListener('pagehide', () => { if (demo.dataset.phase !== 'done') finish(); });

  play.addEventListener('click', auto);
  const invite = () => { status.textContent = text().hint; dress(); };
  demo.addEventListener('change', () => { const again = by === 'play'; if (demo.dataset.phase !== 'done') finish(); invite(); if (again) auto(); });
  if (matchMedia('(pointer: coarse)').matches) demo.querySelector('input[value=iphone]').checked = true;
  demo.dataset.ready = '';
  invite();

  /* 3. The keys on the platform cards follow the pointer and go down under it; one ring runs outwards.
     Once, when the picture has arrived on screen, each key does it by itself. */
  document.querySelectorAll('.platform-card .platform-icon').forEach((picture, i) => {
    const {cap} = picture.querySelector('.keycap'), card = picture.closest('.platform-card');
    let timer = 0;
    const up = () => { picture.classList.remove('is-down'); smith.press(cap, false); smith.light(cap, 0, 0); };
    const down = () => {
      clearTimeout(timer);
      picture.classList.remove('is-struck'); picture.getBoundingClientRect(); picture.classList.add('is-down', 'is-struck');
      smith.press(cap, true); smith.light(cap, 6, .5); smith.strike(cap, 1);
    };
    picture.addEventListener('pointerdown', event => { if (!event.button) down(); });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) picture.addEventListener(type, up);
    card.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      const box = card.getBoundingClientRect();
      smith.tilt(cap, 2 * (event.clientX - box.left) / box.width - 1, 2 * (event.clientY - box.top) / box.height - 1);
    });
    card.addEventListener('pointerleave', () => smith.tilt(cap, 0, 0));
    new IntersectionObserver((entries, io) => {
      if (entries.at(-1).intersectionRatio < .9) return;
      io.disconnect();
      if (!reduced.matches) timer = setTimeout(() => { down(); timer = setTimeout(up, 170); }, 240 + 260 * i);
    }, {threshold:.9}).observe(picture);
  });

  /* 4. The cloth at the end. When it comes into view the mark is pushed up through it, scrolling makes the light wander over
     the folds. A mouse lifts them like a hand below the cloth; a press or a finger takes hold of them and pulls. */
  {
    const {stage, veil, wake, below, strike} = smith, {now, goal, speed} = veil;
    const mouse = matchMedia('(hover: hover)'); // on a phone Safari sends moves of a mouse that is not there, at the place of the last tap
    let seen = false, grip = null, timer = 0;
    const far = (x, y, most) => { const k = Math.min(1, most / Math.max(1e-6, Math.hypot(x, y))); return [x * k, y * k]; };
    const onMark = ([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < 1.15;
    const rest = () => { goal[4] = goal[6] = goal[7] = 0; };
    const hover = spot => {
      if (goal[4] === 0 && now[4] < .02) { [now[2], now[3]] = spot; speed[2] = speed[3] = 0; } // comes up where the pointer is
      [goal[2], goal[3]] = spot; goal[4] = onMark(spot) ? .12 : .6;
    };
    stage.addEventListener('pointerdown', event => {
      if (event.button || !event.isPrimary || reduced.matches) return;
      const spot = below(event);
      hover(spot); clearTimeout(timer);
      grip = {id:event.pointerId, spot, mark:onMark(spot)};
      if (grip.mark) { goal[0] = 1.32; speed[0] += 3.5; goal[1] = 1; } else { goal[4] = .9; goal[1] = .35; }
      strike(veil, grip.mark ? 1 : .7, {x:grip.mark ? 0 : spot[0], y:grip.mark ? 0 : spot[1]});
    });
    addEventListener('pointermove', event => {
      if (reduced.matches || (grip ? event.pointerId !== grip.id : event.pointerType !== 'mouse' || !mouse.matches || !seen || !stage.contains(event.target))) return;
      const spot = below(event);
      if (grip) { [goal[6], goal[7]] = far(spot[0] - grip.spot[0], spot[1] - grip.spot[1], 1.9); now[6] += (goal[6] - now[6]) * .5; now[7] += (goal[7] - now[7]) * .5; } else hover(spot);
      wake();
    });
    const release = event => {
      if (event.pointerId !== grip?.id) return;
      const {spot, mark} = grip, pull = Math.hypot(now[6], now[7]);
      grip = null; rest(); goal[0] = 1; goal[1] = 0;
      if (mark || pull > .3) strike(veil, mark ? .8 : Math.min(1, pull * .7), {x:mark ? 0 : spot[0], y:mark ? 0 : spot[1]});
      if (event.pointerType === 'mouse' && event.type === 'pointerup') hover(below(event));
      wake();
    };
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, release);
    stage.addEventListener('pointerleave', () => { if (!grip) { rest(); wake(); } });
    const run = () => { const box = stage.getBoundingClientRect(); goal[5] = 1.5 * clamp((box.top + box.height / 2) / innerHeight - .5, -1, 1); };
    addEventListener('scroll', () => { if (seen && !reduced.matches) { run(); wake(); } }, {passive:true});
    new IntersectionObserver(entries => {
      seen = entries.at(-1).isIntersecting;
      if (seen) { if (!reduced.matches) { run(); if (!now[0]) now[5] = goal[5]; wake(); } return; }
      grip = null; rest(); veil.waves.length = 0; // nothing moves out of sight
      goal.forEach((v, i) => { now[i] = v; speed[i] = 0; });
    }).observe(stage);
    new IntersectionObserver((entries, io) => {
      if (!entries.at(-1).isIntersecting) return;
      io.disconnect();
      goal[0] = 1;
      if (reduced.matches) { now[0] = 1; veil.paint(); return; }
      goal[1] = .8; strike(veil, 1, {x:0, y:0});
      timer = setTimeout(() => { goal[1] = 0; wake(); }, 700);
    }, {threshold:.4}).observe(stage);
  }
})();
