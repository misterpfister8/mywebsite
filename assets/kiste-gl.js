/* The boards of the Spielchischte page as lit objects: one swept mesh for the board, one for the stone, a table below
   them, three materials. kiste.js owns the game, the motion and the accessible buttons; this file only draws the
   picture it is asked for. Axes follow CSS (x right, y down, z to the viewer), one unit is the width of a board. */
(() => {
  'use strict';
  const flag = new URLSearchParams(location.search).get('gl');
  const SOFT = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
  const LOOKS = ['classic', 'acrylic', 'minimal'];
  // Half width and corner of a stone, its height, the floor of the well, half width and corner of the well, the table.
  const S = .13, SR = .042, H = .076, FLOOR = -.044, WELL = .4205, WR = .0705, TABLE = -.09;

  const vertex = `#version 300 es
    layout(location=0) in vec3 place;
    layout(location=1) in vec3 facing;
    layout(location=2) in float kind;
    uniform mat3 rot;
    uniform vec3 at;      // centre of the body
    uniform vec3 flip;    // axis in the board plane, angle
    uniform vec4 view;    // middle and half size of the picture
    uniform vec2 lens;    // distance of the eye, height of the board over the table
    centroid out vec3 p, n, q; // place and normal on the board, place on the body; never beyond the edge of a triangle
    out vec3 m;           // the normal once more, evenly spaced from pixel to pixel
    out float up;         // 1 on the top of the body, whichever way it is turned
    flat out float part;
    vec3 turn(vec3 a) {
      vec3 k = vec3(flip.xy, 0.);
      return a * cos(flip.z) + cross(k, a) * sin(flip.z) + k * dot(k, a) * (1. - cos(flip.z));
    }
    void main() {
      q = place; n = m = turn(facing); up = facing.z; part = kind;
      p = turn(place) + at;
      vec3 v = rot * (p + vec3(0., 0., lens.y));
      float w = 1. - v.z / lens.x;
      gl_Position = vec4((v.x - view.x * w) / view.z, (view.y * w - v.y) / view.w, -v.z * .1 * w, w);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    centroid in vec3 p, n, q;
    in vec3 m;
    in float up;
    flat in float part;     // 0 frame, 1 inlay, 2 well, 3 stone, 4 table
    uniform mat3 rot;
    uniform vec2 lens;
    uniform vec3 key;       // the lamp, over the board
    uniform vec4 pane;      // middle of its pool of light on the board, middle of the window that polished surfaces show
    uniform vec4 stones[8]; // centre, height, cosine of the flip
    uniform vec3 beam;      // a light that travels over the board: place and strength
    uniform vec2 look;      // the board, this stone
    uniform vec3 mood;      // daylight, drift of the acrylic colours, extra light
    uniform vec3 sun, print; // the disc on the page: place and radius, its colour
    uniform float digit, set, fine; // set: the table is a set of its own, not the page; fine: the level of the digits in this size
    uniform sampler2D glyphs;
    out vec4 color;

    const float S = ${S}, SR = ${SR}, H = ${H}, FLOOR = ${FLOOR}, WELL = ${WELL}, WR = ${WR}, TABLE = ${TABLE};
    vec3 N, V, R, room, bounce; // normal, view, reflection; position and reflection in the room
    vec2 slant;                 // towards the lamp, per unit of height
    float facing, lamp, lit, open, spot; // angles to the eye and the lamp; lamp light, open sky, pool of light
    float spread;               // how far the reflection turns within a pixel; on a narrow edge a highlight is no thinner, but dimmer

    float box(vec2 a, vec2 b, float r) {
      vec2 d = abs(a) - b + r;
      return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r;
    }
    float noise(vec2 a) { return fract(sin(dot(a, vec2(127.1, 311.7))) * 43758.5453); }

    // The window: a tall softbox with one bar, bright below and fading out above.
    float window(float blur) {
      float far = (1.35 - room.z) / max(bounce.z, .05);
      vec2 s = mat2(.906, .423, -.423, .906) * (room.xy + bounce.xy * far - pane.zw);
      float d = box(s, vec2(.6, .235), .03), soft = (blur + spread * .5) * far + .001;
      float bar = smoothstep(-soft, soft, abs(s.x + .14) - .012);
      return smoothstep(soft, -soft, d) / (1. + spread * 2.) * mix(1., bar, exp(-(blur + spread) * 60.)) * mix(.16, 1., smoothstep(-.24, .24, s.y)) * smoothstep(0., .2, bounce.z);
    }
    // What polished edges pick up from the rest of the room: a high light, a low strip, and the page the board lies on.
    vec3 around(vec3 sky) {
      vec3 page = mix(vec3(.15, .165, .25), vec3(.95, .90, .80), mood.x);
      return sky * (.04 + .55 * pow(smoothstep(-.3, 1., -bounce.y), 2.)) + page * .5 * smoothstep(.45, .95, bounce.y) * smoothstep(-.14, .0, p.z)
        + vec3(1., .95, .86) * 6. / (1. + spread * 2.) * smoothstep(.33 + spread * .5, .155 - spread * .5, acos(min(dot(bounce, normalize(vec3(-.42, -.82, .38))), 1.)));
    }
    float fresnel(float f0) { return f0 + (1. - f0) * pow(1. - facing, 5.); }

    // Lamp light and open sky on the floor and the frame, between bodies that may be in the air.
    void shadows() {
      for (int i = 0; i < 8; i++) {
        vec4 s = stones[i];
        vec2 a = p.xy - s.xy, b = vec2(S) * max(abs(s.w), .3);
        float under = max(s.z - H * .5 - p.z, 0.), r = SR * max(abs(s.w), .3);
        float foot = box(a + slant * under, b, r), head = box(a + slant * (under + H), b, r);
        lit = min(lit, min(smoothstep(-.004 - under * .3, .004 + under * .3, foot), smoothstep(-.016 - under * .3, .016 + under * .3, head)));
        open *= 1. - .85 * exp(-max(box(a, b, r), 0.) / (.016 + under * .4)) / (1. + under * 14.);
      }
      if (part > 1.5) {
        float wall = box(p.xy, vec2(WELL), WR);
        lit = min(lit, smoothstep(.012, -.012, box(p.xy + slant * -FLOOR, vec2(WELL), WR)));
        open *= 1. - .75 * exp(wall / .022);
      }
    }

    // Indigo to turquoise, drifting slowly while the board is being touched.
    vec3 flow(vec2 a) {
      float t = dot(a, vec2(.62, .78)) + .5 + .09 * sin(a.x * 5. + mood.y) + .07 * sin(a.y * 6. - mood.y * 1.3 + a.x * 3.);
      return mix(mix(vec3(.05, .018, .33), vec3(.012, .115, .56), smoothstep(.02, .52, t)), vec3(.004, .44, .47), smoothstep(.42, 1.02, t));
    }
    vec2 cell(vec2 a, float weight) {
      vec2 uv = clamp(a / .156 + .5, .004, .996);
      return vec2((uv.x + digit) / 8., (uv.y + weight) * .5);
    }
    float ink(vec2 a, float weight, float level) { return textureLod(glyphs, cell(a, weight), max(level, fine)).r; }

    vec3 classic() {
      vec3 warm = vec3(1., .84, .63), sky = mix(vec3(.07, .10, .18), vec3(.40, .42, .44), mood.x), air = around(sky);
      if (part > 2.5) {
        // Ivory on a honey-coloured base, the digit cut in and filled with ink.
        float base = smoothstep(.0012, -.0012, q.z + H * .1), top = step(.6, up);
        vec3 body = mix(vec3(.84, .755, .575), vec3(.46, .20, .038), base);
        float cut = ink(q.xy, 0., 0.) * top, lip = ink(q.xy - vec2(slant.x * .004, .0026), 0., 1.) * top;
        // Light creeps through the material: a soft, warm terminator.
        vec3 c = body * (warm * lit * spot * 1.42 * pow(vec3(clamp((lamp + .3) / 1.2, 0., 1.)), vec3(.9, 1.12, 1.4)) + sky * .55 * open);
        c = mix(c * (1. - .4 * lip * (1. - cut)), vec3(.013, .011, .010) * (.6 + spot), cut);
        return c + fresnel(.045) * (warm * window(.01) * 9. + air * .6) * (1. - .7 * cut) * (.2 + .8 * open);
      }
      if (part > .5 && part < 1.5) return vec3(1., .69, .30) * (warm * window(.07) * 3. + air * 1.6 + warm * .24 * spot * smoothstep(-.6, .8, -bounce.y));
      bool satin = part > 1.5; // the floor is polished less than the frame
      vec3 c = vec3(.0022, .002, .0024) + fresnel(.05) * (warm * window(satin ? .07 : .006) * (satin ? 5. : 8.) + air);
      if (part > 1.5) {
        // The polished floor mirrors the lit sides of the stones.
        vec2 slope = R.xy / max(R.z, .1);
        for (int i = 0; i < 8; i++) {
          vec4 s = stones[i];
          float under = max(s.z - H * .5 - FLOOR, 0.), hit = 0.;
          for (float h = .15; h < 1.; h += .17) hit += smoothstep(.002, -.002, box(p.xy + slope * (under + H * h) - s.xy, vec2(S) * abs(s.w), SR)) * .2;
          c += vec3(.62, .36, .12) * hit * .07 * spot;
        }
        c *= .25 + .75 * open;
      }
      return c;
    }

    vec3 acrylic() {
      vec3 white = vec3(.92, .97, 1.), air = around(mix(vec3(.10, .16, .36), vec3(.7, .8, .95), mood.x));
      vec3 gloss = fresnel(.045) * (white * window(.012) * 6. + air);
      if (part > 2.5) {
        // Look through the clear block onto the floor below it.
        vec3 d = refract(-V, N, .67);
        vec2 seen = p.xy + d.xy / max(-d.z, .35) * (p.z - FLOOR);
        float edge = smoothstep(-.018, -.001, box(q.xy, vec2(S), SR));
        float cut = ink(q.xy, 0., 0.) * step(.6, up);
        vec2 base = seen - p.xy + q.xy; // on its own base
        vec3 c = flow(seen * 1.04) * (1.7 + .8 * spot);
        c *= 1. - .5 * ink(base + slant * .03, 0., 3.7) * step(.5, up);
        c += vec3(.35, .75, 1.) * .5 * exp(-pow((box(base, vec2(S), SR) + .006) / .0035, 2.)) * smoothstep(.5, 1., up);
        c = mix(c, vec3(.62, .82, 1.) * (.6 + .7 * spot * lit), .22 + .2 * smoothstep(-.1, .1, -q.y));
        c = mix(c, mix(vec3(.10, .46, 1.), white * 1.5, .35 + .65 * max(0., -N.y)) * (.6 + .7 * spot), edge * .7);
        if (up < .5) c = mix(vec3(.02, .2, .7), vec3(.3, .85, 1.2), smoothstep(-H * .5, H * .5, q.z)) * (.4 + .6 * open + .4 * spot);
        return mix(c, vec3(.004, .007, .045), cut * .97) + gloss * (1. - .85 * cut);
      }
      vec3 c = flow(p.xy) * (part > 1.5 ? 1.3 : .82);
      if (part > 1.5) {
        c *= .4 + .35 * lit + .25 * open;
        // Clear blocks gather the light at the far edge of their shadows.
        for (int i = 0; i < 8; i++) {
          float rim = box(p.xy - stones[i].xy + slant * H, vec2(S), SR);
          c += vec3(.14, .5, .75) * (rim < 0. ? exp(rim / .012) : exp(-rim / .0025)) * .34 * spot;
        }
      } else if (part > .5) c = mix(c, white * 1.3, .6) * (.7 + .5 * spot);
      else c = mix(c * (.6 + .3 * lit), white, .015 + .34 * (1. - smoothstep(.55, 1., N.z)) * max(0., .3 - N.y));
      return c * (.72 + .45 * spot) + gloss;
    }

    vec3 minimal() {
      vec3 sky = mix(vec3(.80, .76, .70), vec3(1.05, 1.01, .94), mood.x), warm = vec3(1.02, .97, .88);
      float grain = 1. + .05 * (noise(floor(p.xy * 900.)) - .5), sunny = lit * clamp(lamp * 1.3, 0., 1.);
      vec3 body = part > 1.5 ? vec3(.54, .435, .30) : part > .5 ? vec3(.86, .77, .63) : vec3(.70, .60, .455);
      if (part > 2.5) {
        bool first = digit < .5;
        body = mix(first ? vec3(.80, .036, .005) : vec3(.97, .92, .83), first ? vec3(.97, .92, .83) : vec3(.62, .026, .004), ink(q.xy, 1., 0.) * step(.6, up));
      }
      return body * (warm * sunny * spot + sky * open) * grain;
    }

    vec3 shade(float k) { return k < .5 ? classic() : k < 1.5 ? acrylic() : minimal(); }
    vec3 develop(vec3 c) { // filmic shoulder, then the display
      c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
      return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
    }

    float fibres(vec2 a) { // wood: long fibres with wide rings
      a = mat2(.88, .47, -.47, .88) * a;
      float f = 0.;
      for (float i = 0.; i < 3.; i++) {
        vec2 b = a * vec2(5., 120.) * (1. + i * 1.3) + i * 7.3, j = floor(b), w = smoothstep(0., 1., b - j);
        f += mix(mix(noise(j), noise(j + vec2(1., 0.)), w.x), mix(noise(j + vec2(0., 1.)), noise(j + 1.), w.x), w.y) / (1.6 + i);
      }
      return f * (.6 + .4 * sin(a.y * 26. + sin(a.x * 3.) * 1.4));
    }

    // The table below the board. Either the page itself, with a printed sun and the shadow the board throws on both,
    // or a set of its own: dark wood under a spotlight, a lit gradient, paper.
    vec4 table() {
      float d = box(p.xy, vec2(.5), .15), shade = 0.;
      for (float i = 0.; i < 4.; i++) { // sharp where the two touch, softer the higher the edge
        float h = lens.y + .03 * i;
        shade = max(shade, smoothstep(1., -1., box(p.xy + slant * h, vec2(.5), .15) / (.004 + h * .22)));
      }
      shade /= 1. + lens.y * 3.;
      float near = exp(-max(d, 0.) / .022) * .42 / (1. + lens.y * 12.) + pow(max(1. - max(d, 0.) / .3, 0.), 3.) * .13;
      // Clear material gathers light along the edge of its shadow and tints the rest.
      float rim = box(p.xy + slant * .085, vec2(.5), .15);
      vec3 glow = vec3(.55, .9, 1.) * (rim < 0. ? exp(rim / .025) : exp(-rim / .0055)) * smoothstep(-.01, .03, d), stain = flow(p.xy + slant * .1);
      if (set > .5) {
        float light = 1. + mood.z;
        vec3 c = look.x < .5 ? mix(vec3(.030, .011, .004), vec3(.075, .032, .013), fibres(p.xy)) * (vec3(1., .82, .6) * 5.4 * light * exp(-dot(p.xy - pane.xy, p.xy - pane.xy) * 2.6) * (1. - shade * .95) + .05) * (1. - near)
          : look.x < 1.5 ? (flow(p.xy * .62 + vec2(.05, -.06)) * (1.05 - shade * .25) * (1. - near * .35) + stain * max(shade, near) * .7 + glow * .25) * (.55 + .45 * light)
          : vec3(.80, .735, .62) * (vec3(1.02, .97, .88) * .62 * spot * (1. - shade * .8) + vec3(.62, .60, .57) * (.6 + .4 * light) * (1. - near));
        return vec4(develop(c), 1.);
      }
      float glass = float(look.x == 1.), paper = float(look.x == 2.);
      float dark = (1. - (1. - shade * (.62 - .12 * mood.x)) * (1. - near)) * (1. - .38 * glass - .34 * paper);
      float disc = smoothstep(fwidth(d), -fwidth(d), length(p.xy - sun.xy) - sun.z);
      vec3 c = print * (1. + .035 * (noise(floor(p.xy * 700.)) - .5) - .05 * dot(p.xy - sun.xy, vec2(.7)) / max(sun.z, .1));
      c = mix(c * disc, vec3(.15, .10, .05) * mood.x, dark) + glass * (dark * develop(stain * 1.6) * .8 + glow * .13);
      return vec4(c, 1. - (1. - disc) * (1. - dark));
    }

    void main() {
      vec2 off = p.xy - pane.xy, by = p.xy - beam.xy;
      spot = (1. + mood.z) * mix(.42, 1.12, exp(-dot(off, off) * 1.7)) + beam.z * exp(-dot(by, by) * 26.);
      N = normalize(n);
      V = normalize(vec3(0., 0., lens.x) * rot - vec3(0., 0., lens.y) - p); // a row vector times rot: from the room to the board
      vec3 l = key - p;
      slant = l.xy / l.z;
      if (part > 3.5) { color = table() + (noise(gl_FragCoord.xy) - .5) / 255.; return; }
      if (part > 2.5) N = normalize(N + vec3(q.xy * max(up, 0.) * .7, 0.)); // a slightly domed top catches the light
      R = reflect(-V, N);
      room = rot * p; bounce = rot * R; spread = 2. * length(fwidth(m));
      facing = clamp(dot(N, V), 0., 1.);
      lit = 1.; open = 1.;
      if (part < 2.5) shadows();
      lamp = dot(N, normalize(l));
      if (part > 2.5 && up < .9) {
        // Walls between two stones are dark, a wall next to the gap stands in the light.
        float free = -box(p.xy + N.xy * .03, vec2(WELL), WR);
        for (int i = 0; i < 8; i++) free = min(free, box(p.xy + N.xy * .03 - stones[i].xy, vec2(S), SR));
        free = max(smoothstep(-.02, .02, free), smoothstep(0., .05, p.z - FLOOR - H));
        float depth = q.z / H + .5;
        open = mix(mix(.03 + .5 * depth * depth, .3 + .7 * depth, free), 1., smoothstep(.1, .8, up));
        lit = open;
      }
      vec3 c = shade(part > 2.5 ? look.y : look.x);
      color = vec4(develop(c) + (noise(gl_FragCoord.xy) - .5) / 255., 1.);
    }`;

  // Sweeps profile rings [inset, z, outward, up, part] around a rounded square and closes the first and the last one.
  function sweep(half, radius, steps, rings) {
    const data = [], index = [], around = 4 * (steps + 1);
    for (const [inset, z, out, up, part] of rings) {
      for (let c = 0; c < 4; c++) for (let s = 0; s <= steps; s++) {
        const a = (c + s / steps) * Math.PI / 2, x = Math.cos(a), y = Math.sin(a), k = half - radius;
        data.push((c % 3 ? -k : k) + x * (radius - inset), (c < 2 ? k : -k) + y * (radius - inset), z, x * out, y * out, up, part);
      }
    }
    for (let j = 1; j < rings.length; j++) for (let i = 0; i < around; i++) {
      const a = (j - 1) * around + i, b = (j - 1) * around + (i + 1) % around;
      index.push(a, b, a + around, b, b + around, a + around);
    }
    [rings[0], rings.at(-1)].forEach(([, z, , , part], end) => {
      const first = end * (rings.length - 1) * around, centre = rings.length * around + end;
      data.push(0, 0, z, 0, 0, end * 2 - 1, part);
      for (let i = 0; i < around; i++) index.push(first + i, first + (i + 1) % around, centre);
    });
    return { data: new Float32Array(data), index: new Uint16Array(index) };
  }
  // A quarter of an ellipse, `r` wide and `t` high: from the wall (outward) up to the flat top.
  const bevel = (top, r, t, part) => Array.from({ length: 11 }, (_, i) => {
    const x = Math.cos(i * Math.PI / 20), y = Math.sin(i * Math.PI / 20), l = Math.hypot(x / r, y / t);
    return [r * (1 - x), top - t + t * y, x / r / l, y / t / l, part];
  });
  const STONE = sweep(S, SR, 12, [[0, -H / 2, 0, -1, 3], [0, -H / 2, 1, 0, 3], ...bevel(H / 2, .026, .018, 3)]);
  const BOARD = sweep(.5, .15, 28, [
    [.01, TABLE, 0, -1, 0], [.01, TABLE, 1, 0, 0], [0, -.075, 1, 0, 0], ...bevel(0, .03, .024, 0), [.061, 0, 0, 1, 0],
    ...Array.from({ length: 9 }, (_, i) => [.0675 - .0065 * Math.cos(i * Math.PI / 8), .0045 * Math.sin(i * Math.PI / 8), Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8), 1]),
    [.074, 0, -.5, .5, 0], [.0795, -.006, -1, 0, 0], [.0795, FLOOR, -1, 0, 0], [.0795, FLOOR, 0, 1, 2],
  ]);
  const TABLES = { data: new Float32Array([[-9, -9], [9, -9], [9, 9], [-9, 9]].flatMap(([x, y]) => [x, y, TABLE, 0, 0, 1, 4])), index: new Uint16Array([0, 1, 2, 0, 2, 3]) };

  // Both digit weights of the site font in one texture, 256 px for the middle 60 % of a stone.
  function glyphs(font) {
    const sheet = document.createElement('canvas'), pen = sheet.getContext('2d');
    sheet.width = 2048; sheet.height = 512;
    pen.fillStyle = '#000'; pen.fillRect(0, 0, 2048, 512);
    pen.fillStyle = '#fff'; pen.textAlign = 'center';
    [700, 400].forEach((weight, row) => {
      pen.font = `${weight} 184px ${font}`;
      for (let i = 1; i < 9; i++) {
        const m = pen.measureText(i);
        pen.fillText(i, i * 256 - 128, row * 256 + 128 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      }
    });
    return sheet;
  }

  /** Draws into `canvas`. `changed(ready)` fires when the first picture is there and when the context is lost. */
  function create(canvas, font, changed) {
    if (flag === 'off' || navigator.connection?.saveData || matchMedia('(forced-colors: active)').matches) return null;
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (flag !== 'force' && SOFT.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) return null;
    let program, ready = false, u = {}, meshes;

    function compile() {
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      const check = () => {
        if (gl.isContextLost()) return;
        if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return void setTimeout(check, 30);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) setup();
        else console.warn('KisteGL:', gl.getProgramInfoLog(program) || gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join() || 'link failed');
      };
      setTimeout(check); // never before create() has returned
    }
    function setup() {
      gl.useProgram(program);
      u = {};
      for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
        const { name } = gl.getActiveUniform(program, i);
        u[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
      }
      meshes = [BOARD, STONE, TABLES].map(({ data, index }) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
        [3, 3, 1].forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, i * 12); });
        return { vao, count: index.length };
      });
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, glyphs(font));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.enable(gl.DEPTH_TEST);
      ready = true;
      changed(true);
    }

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ready = false; changed(false); });
    canvas.addEventListener('webglcontextrestored', compile);
    compile();

    /** size: px in the lower left corner of the canvas · view: middle and half size of the picture · rot, eye: the camera ·
        lift: height over the table · key: the lamp · glint: where the window is mirrored · light: 0 is normal ·
        stones [{x, y, z, turn, axis, look}] · look: of the board · beam [x, y, strength]: a light on its way over the stones ·
        sun [x, y, radius] and ink for the page as a table, none for a set of its own */
    return function draw(s) {
      if (!ready) return;
      const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = s.rot, [gx, gy] = s.glint;
      // Mirror the way from the eye to the glint at the board: the window hangs where it leaves the room.
      const room = [m0 * gx + m3 * gy, m1 * gx + m4 * gy, m2 * gx + m5 * gy], back = [-room[0], -room[1], s.eye - room[2]], k = 2 * (back[0] * m6 + back[1] * m7 + back[2] * m8);
      const far = (1.35 - room[2]) / (k * m8 - back[2]), board = LOOKS.indexOf(s.look);
      const body = ({ vao, count }) => { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0); };
      gl.viewport(0, 0, ...s.size);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(u.rot, false, s.rot);
      gl.uniform4fv(u.view, s.view); gl.uniform2f(u.lens, s.eye, s.lift); gl.uniform3fv(u.key, s.key);
      gl.uniform4f(u.pane, gx, gy, room[0] + (k * m6 - back[0]) * far, room[1] + (k * m7 - back[1]) * far);
      gl.uniform3f(u.mood, s.day, s.drift, s.light); gl.uniform3fv(u.beam, s.beam);
      gl.uniform1f(u.set, s.sun ? 0 : 1);
      gl.uniform1f(u.fine, Math.max(0, Math.log2(256 / .156 * 2 * s.view[2] / s.size[0]) - .35)); // small digits would be ragged
      if (s.sun) { gl.uniform3fv(u.sun, s.sun); gl.uniform3fv(u.print, s.ink); }
      gl.uniform4fv(u.stones, s.stones.flatMap((t) => [t.x, t.y, t.z, Math.cos(t.turn)]));
      gl.uniform3f(u.at, 0, 0, 0); gl.uniform3f(u.flip, 1, 0, 0); gl.uniform2f(u.look, board, 0);
      body(meshes[0]);
      s.stones.forEach((t, i) => {
        gl.uniform3f(u.at, t.x, t.y, t.z); gl.uniform3f(u.flip, t.axis[0], t.axis[1], t.turn);
        gl.uniform2f(u.look, board, LOOKS.indexOf(t.look)); gl.uniform1f(u.digit, i);
        body(meshes[1]);
      });
      gl.uniform3f(u.at, 0, 0, -s.lift); gl.uniform3f(u.flip, 1, 0, 0);
      body(meshes[2]);
    };
  }

  globalThis.KisteGL = Object.freeze({ create, pitch: .27, rest: FLOOR + H / 2, top: FLOOR + H });
})();
