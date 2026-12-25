/* Five game tables and the home teaser, photographed in real time. One WebGL2 context renders off-screen and
   every picture receives its frames on a plain 2D canvas. The still <img> stays in place until the first frame. */
(() => {
  'use strict';
  const doc = document, arts = [...doc.querySelectorAll('[data-table]')];
  if (!arts.length) return;
  const {PI, sin, cos, tan, sqrt, exp, min, max, abs, hypot, floor, round, sign} = Math;
  const TAU = 2 * PI, UP = [0, 0, 1], NONE = [0, 0, 0, 1];
  // Pictures are composed for 8:5. Wider frames crop them like object-fit: cover, upright ones step back a little.
  const cover = (aspect) => aspect < 1.25 ? 1.25 / aspect : Math.min(1, 1.6 / aspect);
  const POSTER = .9; // The upright pictures of the home page hang from their upper edge: higher frames cut their sides, lower ones their foot.
  const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t = clamp(t), t * t * t * (t * (t * 6 - 15) + 10));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const unit = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); };
  // Quaternions as [x, y, z, w]
  const about = (axis, t) => [...unit(axis).map((v) => v * sin(t / 2)), cos(t / 2)];
  const times = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const spin = (q, v) => { const t = cross(q, v), w = q[3]; return add(v, cross(q, [t[0] + w * v[0], t[1] + w * v[1], t[2] + w * v[2]]), 2); };
  const back = (q, v) => spin([-q[0], -q[1], -q[2], q[3]], v);
  const roll = (q, w, dt) => { const l = hypot(...w); return l < 1e-6 ? q : unit(times(about(w, l * dt), q)); };
  // The same numbers every time: the still and the first live frame must match
  const seeded = (n) => () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296);
  const loose = (rnd) => about([rnd() - .5, rnd() - .5, rnd() - .5], rnd() * TAU);

  // --- Geometry: every body is a profile swept around a point or a rounded rectangle, as on a lathe or a mill.
  const verts = [], faces = [], mesh = {};
  const arc = (r, z, rad, from, to, n = 6) => Array.from({length: n + 1}, (_, i) => {
    const a = (from + (to - from) * i / n) * PI / 180;
    return [r + rad * cos(a), z + rad * sin(a)];
  });
  // Catmull-Rom through a turned contour: r, z, r, z, ...
  function contour(list, n = 2) {
    const p = [];
    for (let i = 0; i < list.length; i += 2) p.push([list[i], list[i + 1]]);
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b, c, d] = [p[max(0, i - 1)], p[i], p[i + 1], p[min(p.length - 1, i + 2)]];
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        out.push([0, 1].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
      }
    }
    return out;
  }
  function turn(path, segs = 48, {x = 0, y = 0, from = 0, to = TAU, warp} = {}) {
    const first = faces.length, cols = [], full = to - from > 6.28;
    if (full) {
      for (let q = 0; q < 4; q++) for (let i = 0; i <= segs / 4; i++) cols.push([(q + 4 * i / segs) * PI / 2, q === 1 || q === 2 ? -x : x, q < 2 ? y : -y]);
      cols.push([TAU, x, y]);
    } else for (let i = 0; i <= segs; i++) cols.push([from + (to - from) * i / segs, 0, 0]);
    const p = path.map(([r, z, part = 0]) => [max(0, r), z, part, 1]);
    if (x || y) {
      if (!p[0][0]) p.unshift([0, p[0][1], p[0][2], 0]);
      if (!p.at(-1)[0]) p.push([0, p.at(-1)[1], p.at(-1)[2], 0]);
    }
    const reach = max(...p.map((q) => q[0])), rows = [];
    const normal = p.slice(1).map((b, i) => {
      const dr = b[0] - p[i][0] + (b[3] - p[i][3]) * 9, dz = b[1] - p[i][1], l = hypot(dr, dz) || 1;
      return [dz / l, -dr / l, l];
    });
    let along = 0;
    p.forEach((q, i) => {
      const a = normal[i - 1], b = normal[i];
      if (a) along += min(a[2], 8);
      if (!a || !b) rows.push([q, a || b, along, !a]);
      else if (a[0] * b[0] + a[1] * b[1] < .76) rows.push([q, a, along], [q, b, along, true]); // a hard edge keeps both normals
      else rows.push([q, [a[0] * a[2] + b[0] * b[2], a[1] * a[2] + b[1] * b[2]], along]);
    });
    const base = verts.length / 9, n = cols.length;
    for (const [[r, z, part, k], nr, v] of rows) {
      const l = hypot(nr[0], nr[1]) || 1;
      let u = 0;
      cols.forEach(([a, cx, cy], j) => {
        if (j) u += reach * (a - cols[j - 1][0]) + hypot(cx - cols[j - 1][1], cy - cols[j - 1][2]);
        const at = [cx * k + r * cos(a), cy * k + r * sin(a), z];
        verts.push(...(warp ? warp(at, a) : at), nr[0] / l * cos(a), nr[0] / l * sin(a), nr[1] / l, u, v, part);
      });
    }
    for (let j = 1; j < rows.length; j++) {
      if (rows[j][3]) continue;
      for (let i = 0; i < n - 1; i++) {
        const c = base + (j - 1) * n + i, d = c + n;
        faces.push(c, c + 1, d + 1, c, d + 1, d);
      }
    }
    if (!full) for (const [col, s] of [[cols[0], -1], [cols.at(-1), 1]]) { // close the cut ends of an open sweep
      const at = verts.length / 9;
      for (const [r, z, part] of p) verts.push(r * cos(col[0]), r * sin(col[0]), z, -s * sin(col[0]), s * cos(col[0]), 0, r, z, part);
      for (let i = 1; i < p.length - 1; i++) faces.push(at, at + (s > 0 ? i + 1 : i), at + (s > 0 ? i : i + 1));
    }
    return [first, faces.length - first];
  }
  const join = (...parts) => [parts[0][0], parts.reduce((sum, q) => sum + q[1], 0)];
  // A bar along a curve in a plane with normal n, u half as thick in it and v across: rings, bows, hooks. A closed curve ends with its first point.
  function bar(curve, u, v, n = UP, segs = 12) {
    const first = faces.length, base = verts.length / 9, last = curve.length - 1, closed = hypot(...add(curve[0], curve[last], -1)) < 1e-6;
    let along = 0;
    curve.forEach((p, i) => {
      const a = curve[closed ? (i + last - 1) % last : max(0, i - 1)], b = curve[closed ? (i + 1) % last : min(last, i + 1)], side = unit(cross(n, add(b, a, -1)));
      if (i) along += hypot(...add(p, curve[i - 1], -1));
      for (let j = 0; j <= segs; j++) {
        const t = TAU * j / segs, c = cos(t), s = sin(t);
        verts.push(...add(add(p, side, u * c), n, v * s), ...unit(add(side.map((k) => k * c / u), n, s / v)), t * u, along, 0);
        if (i && j) { const d = base + i * (segs + 1) + j, e = d - segs - 1; faces.push(e - 1, e, d, e - 1, d, d - 1); }
      }
    });
    return [first, faces.length - first];
  }
  // Whatever run builds, turned by q and put at p
  function laid(q, p, run) {
    const from = verts.length, part = run();
    for (let i = from; i < verts.length; i += 9) [...add(spin(q, verts.slice(i, i + 3)), p), ...spin(q, verts.slice(i + 3, i + 6))].forEach((v, k) => { verts[i + k] = v; });
    return part;
  }
  const paint = (path, part) => path.map((q) => [q[0], q[1], part]);
  // A disc of radius r, or with x and y a block, between z0 and z1 with a milled edge b
  const slab = (r, z0, z1, b) => [[0, z0], ...arc(r - b, z0 + b, b, -90, 0, 4), ...arc(r - b, z1 - b, b, 0, 90, 5), [0, z1]];

  // Roles are rows of the material table; from part 1 on a profile switches to role part - 1.
  const GROUND = 0, BOARD = 1, FRAME = 2, METAL = 3, LIGHT = 4, DARK = 5, ACCENT = 6, HIDE = 7, CLOTH = 8, BOWL = 9, SECOND = 10, SHELL = 11, NICKEL = 12, IRON = 13, BRASS = 14, BAIZE = 15;
  // Kinds select what the shader draws on a body.
  const PLAIN = 0, DIE = 1, BALL = 2, MILL = 3, CHESS = 4, SOLO = 5, TILE = 6, MARBLE = 7, TRAY = 8, BED = 9, STAGE = 10, BISHOP = 11, TAG = 12;

  function* build() {
    for (const [x, y] of [[-1, -1], [3, -1], [-1, 3]]) verts.push(x, y, 0, 0, 0, 1, 0, 0, 0); // covers the screen
    faces.push(0, 1, 2);
    mesh.ball = turn(arc(0, 0, 1, -90, 90, 24), 48);
    mesh.bead = turn(arc(0, 0, 1, -90, 90, 18), 36);
    mesh.floor = turn([[0, -.1], [1, -.1], [1, 0], [0, 0]], 8, {x: 400, y: 400});
    mesh.die = turn([[0, -1], ...arc(0, -.7, .3, -90, 0, 6), ...arc(0, .7, .3, 0, 90, 6), [0, 1]], 32, {x: .7, y: .7});
    // Mill board, 22 cm square, and its turned stones with a dished top
    mesh.mill = turn(slab(1.1, -2, 0, .2), 32, {x: 10.4, y: 10.4});
    mesh.stone = turn([[0, 0], ...arc(1.16, .12, .12, -90, 0, 3), ...arc(1.1, .44, .18, 0, 90, 5), ...arc(.94, .6, .02, 60, 120, 2), ...contour([.9, .57, .84, .48, .76, .45, .67, .48, .6, .54]), ...contour([.52, .535, .3, .47, 0, .45])], 48);
    // Chess: one foot for all pieces, then each head
    const foot = (s, h) => [[0, 0], ...arc(1.86 * s, .1, .1, -90, 0, 3), ...arc(1.84 * s, .46, .12, 0, 80, 3),
      ...contour([1.74 * s, .6, 1.62 * s, .72, 1.6 * s, .84, 1.66 * s, .98, 1.6 * s, 1.14, 1.4 * s, 1.24]), ...contour([1.36 * s, 1.26, 1.06 * s, 1.55, .86 * s, 2.05, .74 * s, h * .6 + .7, .66 * s, h], 3)];
    const collar = (r, z) => paint([...arc(r, z, .1, -90, 90, 4), ...arc(r * .82, z + .19, .085, -90, 90, 3)], 1 + METAL);
    const rod = (x, y, z0, z1) => turn(paint(slab(.07, z0, z1, .05), 1 + METAL), 12, {x, y});
    yield;
    mesh.king = join(turn([...foot(1, 5.2), ...contour([.68, 5.3, .8, 5.46, .98, 5.56]), ...collar(1.02, 5.68),
      ...contour([.76, 6, .8, 6.3, .95, 6.9, 1.12, 7.6, 1.2, 7.98]), ...arc(1.13, 8.02, .08, 0, 90, 3), ...contour([1.02, 8.1, .86, 8.24, .5, 8.42, .26, 8.5]), ...contour([.2, 8.52, .17, 8.62, .24, 8.72, .2, 8.84, 0, 8.86])], 48),
    rod(.09, .05, 8.7, 9.85), rod(.36, .05, 9.16, 9.46));
    yield;
    mesh.queen = turn([...foot(.95, 4.7), ...contour([.64, 4.8, .76, 4.94, .94, 5.02]), ...collar(.98, 5.14),
      ...contour([.7, 5.46, .72, 5.8, .86, 6.4, 1.12, 7.05, 1.2, 7.3], 3), [1.13, 7.33], ...contour([.95, 7.12, .5, 7.22, .2, 7.42]), ...contour([.14, 7.44, .24, 7.56, .26, 7.7, .16, 7.86, 0, 7.9])], 72,
    {warp: ([x, y, z], a) => { const k = clamp((z - 6.7) / .6) * (hypot(x, y) > .9) * (.5 + .5 * cos(a * 9)); return [x * (1 - k * .03), y * (1 - k * .03), z - k * .22]; }});
    yield;
    mesh.bishop = turn([...foot(.86, 3.7), ...contour([.58, 3.78, .7, 3.9, .84, 3.98]), ...collar(.87, 4.08),
      ...contour([.56, 4.4, .72, 4.62, .84, 5, .78, 5.5, .5, 6.02, .24, 6.34, .15, 6.42], 3), ...contour([.12, 6.44, .2, 6.54, .2, 6.66, .1, 6.78, 0, 6.8])], 40);
    const wall = [[.72, 4.72], [1.14, 4.72], [1.17, 4.75], [1.18, 5.3], [1.13, 5.35], [.83, 5.35], [.78, 5.3], [.72, 4.72]];
    yield;
    mesh.rook = join(turn([...foot(.92, 3.5), ...contour([.62, 3.55, .74, 3.74, 1.02, 3.88, 1.1, 3.94]), ...contour([1.12, 3.98, 1.12, 4.3, 1.17, 4.72]), [.74, 4.73], [.72, 4.45], [0, 4.4]], 44),
      ...Array.from({length: 6}, (_, i) => turn(wall, 8, {from: i * TAU / 6 + .13, to: (i + 1) * TAU / 6 - .13})));
    yield;
    mesh.pawn = turn([...foot(.8, 2.5), ...contour([.54, 2.56, .66, 2.68, .82, 2.74]), ...paint(arc(.84, 2.84, .09, -90, 90, 4), 1 + METAL), [.6, 2.97], [.44, 3.06], ...arc(0, 3.72, .78, -56, 90, 12)], 40);
    mesh.chess = turn(slab(.4, -2.2, 0, .16), 24, {x: 22.4, y: 22.4});
    // Solitaire: a turned board with a groove for the marbles that are out
    mesh.solo = turn([[0, -2.1], ...arc(10.9, -1.6, .5, -90, 0, 5), ...arc(11, -.5, .4, 0, 90, 6), ...arc(9.9, 0, .82, 0, -180, 14).map(([r, z]) => [r, -.1 + z * .8]), ...arc(9, -.06, .06, 0, 90, 2), [0, 0]], 96);
    mesh.puck = turn(slab(11.3, -2, -1, .3), 64); // casts the shadow for it: the groove would shade itself
    // Leather tray: outer wall, rolled rim, inner wall and a rounded inner edge
    const rim = [[0, -.4], ...arc(1.9, -.1, .3, -90, 0, 4), ...arc(1.84, 1.7, .34, 0, 180, 10), ...arc(.5, 1, 1, 0, -90, 8), [0, 0]];
    yield;
    mesh.tray = turn(rim, 48, {x: 7.6, y: 4.9});
    mesh.deck = turn(rim, 48, {x: 10.4, y: 6});
    // Number board of the app icon: lacquer frame, brass lip and well; eight loose tiles
    mesh.icon = turn([[0, 0], ...arc(1.42, .2, .2, -90, 0, 3), ...arc(1.36, 1.2, .26, 0, 90, 6), ...paint([[1.02, 1.46], ...arc(.93, 1.46, .06, 0, 180, 5)], 1 + METAL), [.85, 1.4], [.83, .5], [0, .46]], 48, {x: 3.2, y: 3.2});
    mesh.tile = turn(slab(.3, 0, .95, .13), 28, {x: .92, y: .92});
    // Pool table: rail, cushion with cut jaws, corner casting, and the lined pocket the cloth leaves open
    mesh.rail = turn(slab(1, -6, 4.3, .5), 16, {x: 44, y: 5.4});
    mesh.cushion = turn([[0, -.4], ...arc(.7, .1, .5, -90, 0, 2), ...contour([1.0, 2, 1.5, 3, 1.52, 3.7, 1.2, 4.1]), [0, 4.25]], 16, {x: 44, y: 1.4, warp: ([x, y, z]) => [x - sign(x) * (2.9 - y) * .7, y, z]});
    yield;
    mesh.casting = turn([[12.4, -6], ...arc(11.6, 3.9, .8, 0, 90, 5), ...paint([[8.6, 4.72], ...arc(7, 4.3, .9, 90, 180, 8)], 1 + METAL), ...paint([[6.1, 4.2], [6.1, -8]], 1 + HIDE)], 64, {from: .10, to: 4.61});
    mesh.pocket = turn([[0, -9], [6.2, -9], [6.2, .3]].reverse(), 48);
    mesh.cloth = turn([[300, 0], [6.1, 0], [6.1, -.6]], 48);
    mesh.dot = turn(slab(.55, 0, .04, .03), 24);
    // Key rack: three old keys hang from the origin, their bits to the right
    const circle = (n, f) => Array.from({length: n + 1}, (_, i) => f(i % n / n * TAU)), shank = about([1, 0, 0], PI / 2);
    const loop = (x, y) => bar(circle(36, (a) => [x + .72 * sin(a), y + .72 * cos(a), 0]), .2, .18);
    const stem = (y, path) => laid(shank, [0, y, 0], () => turn(path, 28));
    // The bit is sawn out of plates: [x, y, width, height, half as thick]
    const bit = (...list) => join(...list.map(([x, y, w, h, t = .2]) => laid(NONE, [x + w / 2, y + h / 2, 0], () => turn(slab(.1, -t, t, .1), 12, {x: w / 2 - .1, y: h / 2 - .1}))));
    yield;
    mesh.key1 = join(bar(circle(64, (a) => [1.55 * sin(a), 1.25 * cos(a) - 1.03, 0]), .24, .21),
      stem(-2.3, [[0, 0], [.34, 0], ...arc(.4, .16, .14, -90, 90, 5), [.4, .36], ...arc(.5, .52, .14, -90, 90, 6), [.4, .7], ...arc(.42, .82, .1, -90, 90, 4), ...contour([.38, .98, .34, 1.3, .36, 3.4, .33, 6.6]), ...arc(.21, 6.7, .12, 0, 90, 4), [0, 6.82]]),
      bit([.2, -8.7, .8, 2.3], [.2, -7.15, 1.95, .75], [1.18, -8.4, .97, 2], [.52, -8.7, .2, 2.3, .27]));
    yield;
    mesh.key2 = join(loop(0, -.52), loop(-.66, -1.68), loop(.66, -1.68), laid(NONE, [0, -1.3, 0], () => turn(arc(0, 0, .29, -90, 90, 10), 20)),
      stem(-2.35, [[0, 0], ...arc(.34, .12, .12, -90, 90, 4), [.32, .3], ...arc(.46, .52, .22, -90, 90, 7), [.32, .76], ...arc(.36, .9, .11, -90, 90, 4), ...contour([.34, 1.04, .3, 1.35, .32, 3.2, .3, 6.4]), ...arc(.19, 6.5, .11, 0, 90, 4), [0, 6.61]]),
      bit([.2, -8.5, .9, 2.1], [.5, -7.85, .95, 1.45], [.5, -7.15, 1.5, .75], [.6, -8.5, .22, 2.1, .27]));
    yield;
    mesh.key3 = join(bar(circle(72, (a) => [1.66 * sin(a), 1.18 * cos(a) - .95 + .55 * exp(-(((a - PI) / .55) ** 2)), 0]), .23, .2),
      stem(-1.42, [[0, 0], [.3, 0], [.3, .75], ...arc(.38, .88, .13, -90, 90, 5), [.38, 1.08], ...arc(.48, 1.2, .12, -90, 90, 5), ...contour([.4, 1.36, .35, 1.7, .37, 4, .34, 5.2]), ...arc(.36, 5.35, .1, -90, 90, 4), [.34, 5.5], [.33, 7.7], ...arc(.21, 7.8, .12, 0, 90, 4), [0, 7.92]]),
      bit([.2, -9, .9, 2.4], [.5, -9, 1.7, .95], [.5, -7.87, 1.7, 1.27], [.66, -9, .22, 2.4, .27]));
    yield;
    mesh.hook = join(bar(contour([[-1.05, .1], [-.7, .08], [-.35, -.05], [0, -.17], [.34, -.1], [.55, .16], [.58, .5]].flat(), 3).map(([z, y]) => [0, y, z]), .17, .17, [1, 0, 0]),
      laid(NONE, [0, .66, .59], () => turn(arc(0, 0, .27, -90, 90, 10), 20)), laid(NONE, [0, .1, -1.05], () => turn([[0, 0], ...arc(.62, .08, .08, -90, 80, 4), ...contour([.5, .16, .42, .2, .36, .3, .24, .34, .17, .5]), [0, .5]], 32)));
    mesh.bar = turn([[.6, 0], ...arc(.18, 0, .42, 0, 90, 9), [0, .42]], 12, {x: 60, y: .1});
    mesh.rack = turn([[1.6, -1], ...arc(1.35, .65, .25, 0, 90, 5), ...arc(.4, .72, .18, 90, 180, 4), [.22, -1]], 24, {x: 60, y: 30});
    mesh.felt = turn(slab(.4, -1, 0, .02), 8, {x: 60, y: 30});
    mesh.tag = turn([...paint([[0, 0], [.26, 0], ...arc(.28, .08, .08, -90, 90, 6), [.22, .16]], 1 + METAL), [.21, .13], [0, .13]], 24, {x: .98, y: .32});
    mesh.ring = bar(circle(28, (a) => [.55 * sin(a), .55 * cos(a), 0]), .06, .06, UP, 8);
    mesh.cue = turn([[0, 0], ...paint(arc(.42, .2, .2, -90, 0, 3), 1 + CLOTH), [.62, .62, 1 + CLOTH], [.63, .62, 1 + LIGHT], [.66, 3.1, 1 + LIGHT], [.66, 3.1], [1.15, 90], [0, 90]].map((q, i) => (i ? q : [0, 0, 1 + CLOTH])), 24);
  }

  // --- Shaders
  const HEAD = '#version 300 es\nprecision highp float;precision highp int;\n';
  const VERTEX = HEAD + `
  layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec3 aU;
  layout(location=3) in vec4 aI;layout(location=4) in vec4 aQ;layout(location=5) in vec4 aM;layout(location=6) in vec4 aE;
  uniform mat4 uVP;
  out vec3 vP,vN,vO,vU;flat out vec4 vI,vQ,vM,vE;
  vec3 spin(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
  void main(){
    vO=aP*aI.w;vP=aI.xyz+spin(aQ,vO);vN=spin(aQ,aN);vU=aU;vI=aI;vQ=aQ;vM=aM;vE=aE;
    gl_Position=uVP*vec4(vP,1.);
  }`;
  const SCREEN = HEAD + 'layout(location=0) in vec3 aP;out vec2 vUv;void main(){vUv=aP.xy*.5+.5;gl_Position=vec4(aP.xy,0.,1.);}';

  // Grain of the materials, baked once: R wood figure, G wood pores, B leather, A felt and paper
  const BAKE = HEAD + `in vec2 vUv;out vec4 o;
  uint H(uvec2 q){q=1103515245u*((q>>1u)^q.yx);return 1103515245u*(q.x^(q.y>>3u));}
  float h(ivec2 p){return float(H(uvec2(p+4096))>>8u)/16777216.;}
  float vn(vec2 p,ivec2 per){ivec2 i=ivec2(floor(p));vec2 f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
    ivec2 a=((i%per)+per)%per,b=(a+1)%per;
    return mix(mix(h(a),h(ivec2(b.x,a.y)),f.x),mix(h(ivec2(a.x,b.y)),h(b),f.x),f.y);}
  float fbm(vec2 p,ivec2 per){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p,per);p*=2.;per*=2;a*=.5;}return s;}
  float ring(float r){float f=fract(r);return pow(f,2.2)*smoothstep(1.,.8,f)*(.55+.45*h(ivec2(int(floor(r)),7)));}
  void main(){
    vec2 p=vUv;
    // Flat-sawn plank: the cut meets the growth rings at a shallow angle and draws long arches
    float y=p.y-.44+.10*(fbm(vec2(p.x*2.,p.y*3.),ivec2(2,3))-.5);
    float r=length(vec2(y,.045+.20*p.x+.05*fbm(vec2(p.x*3.,5.),ivec2(3,8))))*34.;
    r+=1.5*vn(vec2(r*.5,1.),ivec2(64))+.35*fbm(p*vec2(8.,40.),ivec2(8,40));
    float rings=ring(r)+.35*ring(r*2.7+.4),tone=fbm(p*vec2(1.,9.),ivec2(1,9)),fibre=fbm(vec2(p.x*7.,p.y*170.),ivec2(7,170));
    vec2 e=vec2(p.x*42.+h(ivec2(int(p.y*420.),3))*40.,p.y*420.),k=fract(e);
    float pore=step(.90-.22*rings,h(ivec2(e)))*smoothstep(0.,.16,k.x)*smoothstep(1.,.45,k.x)*(1.-abs(2.*k.y-1.));
    // Leather: pebbles between creases
    float d1=9.,d2=9.;vec2 q=p*64.;ivec2 c=ivec2(floor(q));
    for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){ivec2 g=c+ivec2(i,j),w=((g%64)+64)%64;
      vec2 s=vec2(g)+vec2(h(w),h(w+77))-q;float d=dot(s,s);if(d<d1){d2=d1;d1=d;}else d2=min(d2,d);}
    float pebble=smoothstep(.0,.5,sqrt(d2)-sqrt(d1))*(.6+.4*fbm(p*32.,ivec2(32)))+.25*fbm(p*180.,ivec2(180));
    float felt=.55*fbm(p*200.,ivec2(200))+.45*vn(p*512.,ivec2(512));
    o=vec4(clamp(1.05-.74*rings-.62*(tone-.35)-.34*(fibre-.4),0.,1.),clamp(1.-pore,0.,1.),pebble*.8,felt);
  }`;

  const NAMES = {GROUND, BOARD, FRAME, METAL, LIGHT, DARK, SECOND, SHELL, DIE, BALL, MILL, CHESS, SOLO, TILE, MARBLE, TRAY, BED, STAGE, BISHOP, TAG};
  // A smaller picture fills only a corner of the film: whatever is soft must not read the colours another table left beyond its edge
  const SHOT = `uniform sampler2D uScene;uniform vec4 uPx;
  vec4 shot(vec2 p,float lod){return textureLod(uScene,min(p,uPx.xy-1.5*exp2(ceil(lod)))*uPx.zw,lod);}
`;
  const STUDIO = HEAD + SHOT + Object.entries(NAMES).map(([k, v]) => `#define ${k} ${v}\n`).join('') + `
  in vec3 vP,vN,vO,vU;flat in vec4 vI,vQ,vM,vE;out vec4 o;
  uniform mat4 uVP,uLM;uniform vec3 uEye;uniform vec4 uLens,uPool,uSoft,uBase,uTable,uLine,uGlint;
  uniform vec3 uL[3],uT[3],uC[3],uE[3],uSky[2],uBack[3],uPal[16];uniform vec2 uS[3];
  uniform vec4 uBlob[40],uTint[40],uA[16],uB[16],uDisk[24];uniform int uN,uSeek,uSift;uniform float uMirrored,uBeam,uGrow;
  uniform sampler2D uTex,uNum,uMirror,uDepth;
  vec3 V,P,N;vec2 QX,QY;
  float sat(float x){return clamp(x,0.,1.);}
  vec3 spin(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
  vec3 home(vec3 v){return spin(vec4(-vQ.xyz,vQ.w),v);}
  float noise(){return fract(52.9829189*fract(dot(gl_FragCoord.xy+uLens.z*5.588,vec2(.06711056,.00583715))));}
  vec3 enc(vec3 c){return c/(1.+max(c.r,max(c.g,c.b)));}
  vec3 dec(vec3 c){return c/max(.004,1.-max(c.r,max(c.g,c.b)));}
  // Studio: three soft boxes, a dim room and the paper roll behind the table
  float edge(float x){return .5+.5*x/sqrt(1.+x*x);}
  vec3 box(int i,vec3 d,float w){
    float c=dot(d,uL[i]);if(c<=.02)return vec3(0);
    vec2 q=vec2(dot(d,uT[i]),dot(d,cross(uL[i],uT[i])))/c,s=uS[i];w=max(w,.008);
    return uC[i]*(edge((q.x+s.x)/w)-edge((q.x-s.x)/w))*(edge((q.y+s.y)/w)-edge((q.y-s.y)/w))*smoothstep(.02,.3,c)*mix(1.,.72+.28*q.y/s.y,smoothstep(.4,0.,w));
  }
  vec3 back(){
    vec2 s=gl_FragCoord.xy/uPx.xy;s.y=(s.y-.5)*uGrow+.5;float t=uBase.w>0.?length((s-vec2(.5,.8))*vec2(1.3,1.))/uBase.w:dot(s,vec2(.55,-.65))+.62;
    return t<.5?mix(uBack[0],uBack[1],smoothstep(0.,1.,t*2.)):mix(uBack[1],uBack[2],smoothstep(0.,1.,t*2.-1.));
  }
  vec3 room(vec3 d){return mix(uSky[1],uSky[0],smoothstep(-.2,.9,d.z));}
  vec3 env(vec3 d,float w,float key){return room(d)+box(0,d,w)*key+box(1,d,w)+box(2,d,max(w,.4));}
  float pool(vec2 p){return mix(uPool.w,1.,1.-smoothstep(uPool.z*.3,uPool.z,length(p-uPool.xy)));}
  // The surface everything stands on, seen from p along d: dark in the contact, dark again outside the lamp
  vec3 table(vec3 p,vec3 d){
    bool low=p.z<uTable.w-.05;float t=max(p.z-uTable.w,0.)/max(-d.z,.04);
    return (low?uTable.rgb:uBase.rgb)*(uE[0]*uL[0].z*pool(p.xy+d.xy*t)*mix(.2,1.,sat(t*.5))*smoothstep(-.1,.9,p.z-uTable.w)/(1.+t*.07)+room(vec3(0,0,1))*2.);
  }
  // Neighbours as spheres: soft shadows and contact darkening without noise
  void near(vec3 p,vec3 n,float self,out float ao,out vec3 sh){
    ao=1.;sh=vec3(1);
    for(int i=0;i<uN;i++){
      vec4 b=uBlob[i];vec3 d=b.xyz-p;float l2=dot(d,d),r2=b.w*b.w,id=uTint[i].w,kind=fract(id)*4.;if(floor(id)==self)continue;
      if(l2<r2*36.){float l=sqrt(l2),k=min(1.,r2/l2),c=dot(n,d)/l;ao*=1.-k*sat((c+.45*sqrt(k))/(1.+.45*sqrt(k)));}
      if(kind>.5){
        float t=dot(d,uL[0]),w=max(t*uSoft.w,.02),a=length(d-t*uL[0]);if(t<=0.||a>b.w+w)continue;
        float s=mix(1.,smoothstep(-1.,1.,(a-b.w)/w),min(1.,b.w/w));
        if(kind<1.5)sh*=s;
        else{float f=a/b.w;sh*=mix(uTint[i].rgb*(.22+2.4*exp(-f*f*6.))+.12*exp(-f*f*40.),vec3(1),s);}
      }
    }
  }
  // Everything else casts through the depth map, softer the farther the caster (PCSS). Compared here and not with a
  // sampler2DShadow: Safari in the iOS simulator answers 0 to every one of those, and in the average nobody sees a difference.
  float veil(vec3 p,vec3 n,bool ball){
    float lit=dot(n,uL[0]),turn=ball?1.:smoothstep(0.,.10,lit);if(turn<=0.)return 0.;
    vec3 q=(uLM*vec4(p+n*.06*(1.-lit),1.)).xyz;
    if(any(lessThan(q,vec3(.002)))||any(greaterThan(q,vec3(.998))))return turn;
    float a=noise()*1.3,s=0.,k=0.;mat2 m=mat2(cos(a),sin(a),-sin(a),cos(a));
    for(int i=0;i<uSeek;i++){float z=textureLod(uDepth,q.xy+m*uDisk[i].zw*uSoft.x,0.).r;if(z<q.z-uSoft.z){s+=z;k++;}}
    if(k<.5)return turn;
    m*=clamp((q.z-s/k)*uSoft.y,.0009,uSoft.x);s=0.;
    for(int i=0;i<uSift;i++)s+=step(q.z-uSoft.z,textureLod(uDepth,q.xy+m*uDisk[i].xy,0.).r);
    return s/float(uSift)*turn;
  }
  vec3 diffuse(vec3 n,vec3 sh,float ao){
    float lit=dot(n,uL[0]),k=sat(lit*2.5+.5);
    return uE[0]*mix(k*k*.2,max(lit,0.),step(.2,lit))*sh+(uE[1]*sat((dot(n,uL[1])+.3)/1.3)+uE[2]*sat((dot(n,uL[2])+.5)/1.5)+room(n))*ao;
  }
  vec2 dfg(float nv,float r){vec4 c=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
    float a=min(c.x*c.x,exp2(-9.28*nv))*c.x+c.y;return vec2(-1.04,1.04)*a+c.zw;}
  void bump(vec2 uv,vec3 t,vec3 b,int ch,float k){
    const float e=1./1024.;float h=texture(uTex,uv)[ch];
    N=normalize(N-(t*(texture(uTex,uv+vec2(e,0))[ch]-h)+b*(texture(uTex,uv+vec2(0,e))[ch]-h))*k);
  }
  // A line of half width w at distance d. g is the way d grows, so that far lines blur only across.
  float stroke(float d,float w,vec2 g){float f=max((abs(dot(g,QX))+abs(dot(g,QY)))*.6,1e-4);return smoothstep(w+f,w-f,d);}
  float disc(vec2 q,float r){float l=length(q);return stroke(l,r,q/max(l,1e-4));}
  float digit(vec2 q,vec2 x,vec2 y,int cell){
    if(max(abs(q.x),abs(q.y))>1.)return 0.;
    vec2 s=vec2(8.,3.);
    return textureGrad(uNum,(vec2(cell%8,cell/8)+vec2(q.x,-q.y)*.5+.5)/s,x*.5/s,y*.5/s).r;
  }
  // A drilled bowl of radius r and depth h around q = 0: normal and light where the view ray meets its wall
  vec4 bowl(vec2 q,vec3 rd,vec3 l,float r,float h){
    float R=(r*r+h*h)/(2.*h);vec3 p=vec3(q,h-R);float b=dot(p,rd),t=-b+sqrt(max(0.,b*b-dot(p,p)+R*R));
    vec3 g=vec3(q,0.)+rd*t;vec2 e=g.xy-l.xy*g.z/max(l.z,.12);
    return vec4((vec3(0.,0.,R-h)-g)/R,smoothstep(r*1.12,r*.72,length(e))*mix(.45,1.,smoothstep(-h,0.,g.z)));
  }
  vec2 pip(vec2 q,int n){
    const float s=.5;if(n==1)return vec2(0);
    vec2 a=n<4?vec2(q.x+q.y>0.?s:-s):vec2(q.x>0.?s:-s,n==6&&abs(q.y)<s*.5?0.:q.y>0.?s:-s);
    return n%2==1&&length(q)<length(q-a)?vec2(0):a;
  }
  // What lies behind a clear body: the picture so far where the ray meets the table (its edge goes on outside), else the room
  vec3 behind(vec3 p,vec3 d,float lod){
    if(d.z>-.04)return env(d,.05,1.)+back()*.4;
    vec4 s=uVP*vec4(p-d*((p.z-uTable.w)/d.z),1.);
    return dec(shot(clamp(s.xy/s.w*.5+.5,.004,.996)*uPx.xy,lod).rgb);
  }
  // Other balls seen along a ray, the nearest one on top
  vec3 others(vec3 p,vec3 d,vec3 c){
    float most=1e4;
    for(int i=0;i<uN;i++){
      if(floor(uTint[i].w)==vM.w||fract(uTint[i].w)<.2)continue;
      vec3 m=uBlob[i].xyz-p;float b=dot(m,d),h=dot(m,m)-b*b,r=uBlob[i].w*uBlob[i].w;
      if(b>0.&&h<r&&b-sqrt(r-h)<most){most=b-sqrt(r-h);vec3 n=normalize(p+d*most-uBlob[i].xyz);
        c=mix(c,uTint[i].rgb*(diffuse(n,vec3(pool(uBlob[i].xy)),1.)+table(uBlob[i].xyz,vec3(0,0,-1))*sat(-n.z)*.6)+env(reflect(d,n),.03,1.)*.05,smoothstep(r,r*.93,h));}
    }
    return c;
  }
  void main(){
    P=vP;V=normalize(uEye-P);N=normalize(vN);if(!gl_FrontFacing)N=-N;
    int role=vU.z>.5?int(vU.z-.5):int(vM.x+.5),kind=int(vM.y+.5),data=int(vM.z+.5);
    vec3 c=uA[role].rgb,O=vO/vI.w,X=vec3(1,0,0),Y=vec3(0,1,0),lo=home(uL[0]),rd=home(-V),M=N;
    float r=uA[role].a,metal=uB[role].x,coat=uB[role].y,clear=uB[role].z,cav=1.,hole=1.;vec3 glow=vec3(0);int grain=int(uB[role].w+.5);
    vec2 q=P.xy;QX=dFdx(q);QY=dFdy(q);
    if(kind==DIE){
      vec3 a=abs(O),n=vec3(0);int ax=a.x>a.y&&a.x>a.z?0:a.y>a.z?1:2;n[ax]=sign(O[ax]);
      int num=int[6](2,5,3,4,1,6)[ax*2+(O[ax]<0.?1:0)];
      vec3 u=ax==0?Y:X,v=cross(n,u);vec2 f=vec2(dot(O,u),dot(O,v)),g=pip(f,num);
      vec3 ox=dFdx(vO)/vI.w,oy=dFdy(vO)/vI.w;QX=vec2(dot(ox,u),dot(ox,v));QY=vec2(dot(oy,u),dot(oy,v));
      float R=num==1?.25:.175,k=disc(f-g,R);
      M=N=normalize(N+spin(vQ,O-n*O[ax])*.07); // faces are a little pillowed, like tumbled ivory
      if(k>0.){
        vec4 b=bowl(f-g,vec3(dot(rd,u),dot(rd,v),dot(rd,n)),vec3(dot(lo,u),dot(lo,v),dot(lo,n)),R,R*.5);
        N=normalize(mix(N,spin(vQ,u*b.x+v*b.y+n*b.z),k));hole=mix(1.,b.w,k);cav=mix(1.,.72,k);
        c=mix(c,uPal[data>0?14:num==1?13:12],k);r=mix(r,.2,k);clear*=1.-k;
      }
    }else if(kind==BALL&&data>0){
      vec3 d=normalize(vO),dx=dFdx(d),dy=dFdy(d),ink=uPal[(data-1)%8];float f=fwidth(d.z);
      c=data>8?mix(c,ink,smoothstep(.56+f,.56-f,abs(d.z))):ink;
      vec2 s=vec2(d.y*sign(d.x),d.z);QX=vec2(dx.y*sign(d.x),dx.z);QY=vec2(dy.y*sign(d.x),dy.z);
      c=mix(c,uA[SHELL].rgb,disc(s,.41)*step(.3,abs(d.x)));
      c=mix(c,uPal[12],digit(s/.3,QX/.3,QY/.3,data-1)*step(.5,abs(d.x)));
    }else if(kind==MILL&&N.z>.9){
      const float a=3.;vec2 g=abs(q),z=sign(q);float m=max(g.x,g.y),l=clamp(floor(m/a+.5),1.,3.)*a,d=abs(m-l);
      vec2 way=(m<l?-1.:1.)*(g.x>g.y?vec2(z.x,0):vec2(0,z.y));
      if(m>a&&m<3.*a&&min(g.x,g.y)<d){d=min(g.x,g.y);way=g.x<g.y?vec2(z.x,0):vec2(0,z.y);}
      float k=stroke(d,.14,way);N=normalize(mix(N,normalize(vec3(-way*sat(d/.14)*1.5,1.)),k));cav=mix(1.,.3,k);hole=mix(1.,.55,k);coat*=1.-k;
      c=mix(c,uLine.rgb,k*uLine.a);clear*=1.-k*uLine.a;
      vec2 s=uGlint.zw-uGlint.xy;float at=dot(q-uGlint.xy,s)/dot(s,s),off=length(q-uGlint.xy-s*sat(at));
      glow=uE[0]*vec3(1.,.78,.42)*k*exp(-off*off*9.)*exp(-pow((at-uBeam)*5.,2.))*2.5;
      vec2 e=floor(q/a+.5),ea=abs(e),t=q-e*a;float far=max(ea.x,ea.y),low=min(ea.x,ea.y);
      if(far>.5&&far<3.5&&(low<.5||low==far)){
        k=disc(t,.38);c=mix(c*mix(1.,.35,disc(t,.45)),uA[METAL].rgb,k);hole=mix(hole,1.,k);clear*=1.-k;metal=k;r=mix(r,uA[METAL].a,k);cav=mix(cav,1.,k);coat*=1.-k;
        N=normalize(mix(N,normalize(vec3(t*.7,1.)),k));if(k>.5)grain=0;
      }
    }else if(kind==CHESS&&N.z>.9){
      vec2 g=abs(q);float m=max(g.x,g.y);vec2 way=g.x>g.y?X.xy:Y.xy;
      if(m<20.){
        vec2 e=floor(q/5.),f=abs(q/5.-e-.5);bool black=mod(e.x+e.y,2.)<.5;role=black?BOARD:SECOND;
        c=uA[role].rgb;r=uA[role].a;grain=int(uB[role].w+.5);if(uB[role].z>.5){c=vec3(0);glow=back()*.9;coat=1.;}
        cav=1.-.55*stroke(5.*(.5-max(f.x,f.y)),.03,f.x>f.y?X.xy:Y.xy);
        q=(black?q.yx:q)+e.yx*vec2(7.3,3.1);
      }else{float k=stroke(abs(m-20.5),.10,way);c=mix(c,uA[METAL].rgb,k);metal=k;r=mix(r,.25,k);coat*=1.-k;}
    }else if(kind==SOLO&&N.z>.9){
      vec2 e=floor(q/2.5+.5),ea=abs(e),f=q-e*2.5;
      if(max(ea.x,ea.y)<3.5&&min(ea.x,ea.y)<1.5){
        float k=disc(f,.72);vec4 b=bowl(f,-V,uL[0],.72,.30);N=normalize(mix(N,b.xyz,k));hole=mix(1.,b.w,k);cav=mix(1.,.62,k);coat*=1.-k;
      }
    }else if(kind==TILE&&O.z>.7){
      vec3 ox=dFdx(O)/.74,oy=dFdy(O)/.74;vec2 s=O.xy/.74;const vec2 e=vec2(.03,0);
      float k=digit(s,ox.xy,oy.xy,data+15);N=normalize(N+spin(vQ,vec3(digit(s+e,ox.xy,oy.xy,data+15)-k,digit(s+e.yx,ox.xy,oy.xy,data+15)-k,0.)*.35));c=mix(c,clear>.5?uLine.rgb:uPal[12],k);clear*=1.-k;
    }else if(kind==BISHOP&&O.x>-.12&&O.z>4.5){
      float k=smoothstep(.09,.05,abs(dot(O-vec3(.42,0.,5.45),normalize(vec3(-.55,0.,1.)))));cav*=1.-.85*k;hole*=1.-.7*k;
    }else if(kind==TAG&&vU.z<.5){
      // Four punched dots, then the hole with its brass eyelet
      vec2 s=O.xy,d=vec2(s.x-clamp(floor(s.x/.52)+.5,-1.5,1.5)*.52,s.y+.13),e=s-vec2(0.,.38);QX=dFdx(s);QY=dFdy(s);
      M=N=normalize(N+spin(vQ,vec3(s*vec2(.10,.22),0.)));float k=disc(d,.16);
      if(k>0.){vec4 b=bowl(d,rd,lo,.16,.11);N=normalize(mix(N,spin(vQ,b.xyz),k));hole=mix(1.,b.w,k);cav=mix(1.,.6,k);c=mix(c,uPal[12],k);coat*=1.-k;}
      k=disc(e,.21);c=mix(c,uA[METAL].rgb,k);metal=k;r=mix(r,.24,k);coat*=1.-k;N=normalize(mix(N,spin(vQ,vec3(e*2.4,1.)),k));
      k=disc(e,.11);c=mix(c,vec3(.004),k);metal*=1.-k;
    }else if(kind==TRAY&&N.z<.6&&dot(N.xy,O.xy)>0.){
      // Saddle stitch just below the rim
      float f=fract(vU.x/.58),d=abs(P.z-1.28-(f-.5)*.05),k=smoothstep(.055,.035,d)*smoothstep(.06,.16,f)*smoothstep(.90,.80,f);
      cav=1.-.5*smoothstep(.16,.05,d);if(k>0.){c=mix(c,uPal[15],k);cav=mix(cav,1.,k);r=mix(r,.6,k);if(k>.5)grain=0;}
    }else if(kind==BED&&(q.x<vE.x||q.y>vE.y)){kind=STAGE;role=GROUND;c=uA[GROUND].rgb;clear=uB[GROUND].z;}
    if(grain==1){
      vec2 uv=(N.z<.6&&kind!=STAGE?vec2(vU.x,P.z):q)/vec2(46.,23.)+vec2(.37,.52);vec2 t=texture(uTex,uv).rg;
      c*=mix(vec3(.26,.20,.17),vec3(1),t.r)*mix(.45,1.,t.g);r=mix(r+.2,r,t.g);bump(uv,X,Y,1,.25);
    }else if(grain==2){
      bool up=N.z>.8;vec2 uv=(up?q:vU.xy)/6.5;vec3 t=up?X:normalize(cross(vec3(0,0,1),N)+vec3(1e-4,0,0));
      float h=texture(uTex,uv).b;c*=mix(.70,1.06,h)*mix(.85,1.15,texture(uTex,uv*.07).a);r+=.16*(1.-h);bump(uv,t,up?Y:cross(N,t),2,.55);
    }else if(grain==3){
      c*=mix(.84,1.14,texture(uTex,q/9.).a)*mix(.9,1.1,texture(uTex,q/70.).a);bump(q/9.,X,Y,3,.5);
    }else if(grain==5){ // polished metal: fine lines across a key and along the rail
      vec2 uv=O.xy*vec2(.0025,.06);float h=texture(uTex,uv).a;r*=mix(.6,1.6,h);
      N=normalize(N+spin(vQ,vec3((O.xy-vE.xy)*vE.z+vec2(0,texture(uTex,uv+vec2(0,.001)).a-h)*vE.w,0.))*smoothstep(.9,1.,abs(home(N).z)));
    }else if(grain==4)c*=mix(.96,1.03,texture(uTex,q/14.).a);
    // Highlights stay calm where a surface curls inside one pixel
    vec3 nx=dFdx(N),ny=dFdy(N);float curl=min(.16,.4*(dot(nx,nx)+dot(ny,ny)));r=sqrt(sat(r*r+curl));
    float nv=sat(dot(N,V)),ao=1.,lamp=pool(P.xy),far=smoothstep(uPool.z*.8,uPool.z*2.2,length(P.xy-uPool.xy));vec3 sh=vec3(0),light=sh,R=reflect(-V,N),K=reflect(-V,M);
    // Clear glass and the dark far away show no shadows
    if(kind==STAGE)c*=1.+vE.x; // the wood of a wide stage
    if(kind==STAGE?far<1.||clear>0.:kind==BED||(kind!=MARBLE&&clear<1.)){near(P,N,vM.w,ao,sh);sh*=veil(P,normalize(vN),kind==BALL)*lamp*hole;ao*=cav;light=diffuse(N,sh,ao);}
    float gate=mix(.12,1.,sat(sh.g/max(lamp,.01)));
    if(kind==STAGE||(kind==BED&&clear>0.)){
      vec3 b=back()*mix(vec3(1),light/diffuse(N,vec3(1),1.),clear);
      float f=.04+.96*pow(1.-nv,5.);
      c=clear>0.?b:mix(mix(c*light,env(K,r*r,gate)*lamp,f*coat),b,far);
    }else if(kind==MARBLE||clear>.5){
      // Glass: refract into the body, tint by the way through it, refract out again
      vec3 a=refract(-V,N,1./1.49),e,d,ink=kind==MARBLE?uPal[data]:c;float len,R0=vI.w;bool round_=kind==MARBLE||kind==BALL||vE.x<=0.;
      if(round_){
        if(vE.x<=0.)R0=min(length(O.xy)/max(length(home(N).xy),.3),2.2)*vI.w;
        vec3 ce=kind==MARBLE||kind==BALL?vI.xyz:P-N*R0;len=-2.*dot(P-ce,a);e=P+a*len;vec3 n=normalize(e-ce);d=refract(a,-n,1.49);if(dot(d,d)<.5)d=reflect(a,-n);
      }else{
        vec3 E=vE.xyz,m=home(P-vI.xyz)-vec3(0,0,vE.w),w=home(a),t=(E*sign(w)-m)/w;float l=max(0.,min(t.x,min(t.y,t.z)));vec3 n=vec3(equal(t,vec3(l)))*sign(w);
        m+=w*l;len=l;d=refract(w,-n,1.49);
        if(dot(d,d)<.5){w=reflect(w,-n);t=(E*sign(w)-m)/w;l=max(0.,min(t.x,min(t.y,t.z)));n=vec3(equal(t,vec3(l)))*sign(w);m+=w*l;len+=l;d=refract(w,-n,1.49);if(dot(d,d)<.5)d=w;}
        e=vI.xyz+spin(vQ,m+vec3(0,0,vE.w));d=spin(vQ,d);
      }
      vec3 col=others(e,d,behind(e,d,.4+r*9.))*exp((ink-1.)*len*uLens.w/(round_?R0:vE.z*vI.w));
      if(kind==MARBLE){
        // A twisted ribbon of coloured glass turns with the marble
        vec3 s=home(P-vI.xyz)/R0,g=home(a)*len/R0/14.,rib=vec3(0);float left=1.;s-=g*fract(uLens.z*.618+noise());
        for(int i=0;i<14;i++){
          s+=g;float an=atan(s.y,s.x)+s.z*2.6,k=smoothstep(.16,.03,abs(sin(an*1.5))*length(s.xy))*smoothstep(.80,.55,length(s))*.42;
          rib+=left*k*mix(ink,vec3(1),.12+.6*smoothstep(-.1,.8,sin(an*3.+s.z*3.)))*(uE[0]*.2*lamp+uE[2]*.4+room(Y.xzy));left*=1.-k;
        }
        col=col*left+rib;
      }
      vec2 k=dfg(nv,r);float F=.04*k.x+k.y;
      c=mix(ink*light,col,kind==MARBLE?1.:clear)*(1.-F)+env(R,.02+r*r*1.5,1.)*F;
    }else{
      // Paint and wood below, a clear polish above; both mirror the lamps, the table and other balls
      vec3 F0=mix(vec3(.04),c,metal);vec2 k=dfg(nv,r);
      vec3 seen=env(R,.02+r*r*1.5,gate),up=table(P,R)*(grain==5?.4:1.);seen=mix(seen,up,smoothstep(.05,-.2,R.z));
      if(kind==BALL)seen=others(P,R,seen);
      light+=table(P,vec3(0,0,-1))*sat(.45-.55*N.z)*ao*.7;
      vec3 col=c*(1.-metal)*light+seen*(F0*k.x+k.y)*mix(ao,1.,metal*.5);
      if(grain==3)col+=c*light*pow(1.-nv,3.)*.7-seen*k.y;
      if(coat>0.){
        float f=(.04+.96*pow(1.-sat(dot(M,V)),5.))*coat;vec3 e=mix(env(K,.02+curl,gate),table(P,K),smoothstep(.03,-.1,K.z));
        if(uMirrored<.5&&(kind==CHESS||kind==MILL||kind==SOLO)&&M.z>.9){vec4 m=textureLod(uMirror,(gl_FragCoord.xy+N.xy*8.)*uPx.zw,1.);m=textureLod(uMirror,gl_FragCoord.xy*uPx.zw,1.+3.*(1.-m.a));e=mix(e,dec(m.rgb/max(m.a,.01)),m.a);}
        col=mix(col,e*mix(ao,1.,.3),f);
      }
      c=col+glow;
    }
    float z=1./gl_FragCoord.w;
    o=vec4(enc(max(c,0.)),clamp(uLens.y*(z-uLens.x)/z,-1.,1.)*.5+.5);
    if(uMirrored>.5){o.a=exp(-P.z*.14);o.rgb=min(o.rgb,.58)*o.a;}
  }`;

  // Lens: depth of field, a breath of halation, print curve, vignette
  const LENS = HEAD + SHOT + `in vec2 vUv;out vec4 o;uniform vec4 uLens,uGrade,uTap[48];uniform int uSift;
  vec3 dec(vec3 c){return c/max(.004,1.-max(c.r,max(c.g,c.b)));}
  void main(){
    vec2 px=gl_FragCoord.xy,uv=px*uPx.zw;vec4 a=textureLod(uScene,uv,0.);
    // What lies in front of this point, level with it and behind it is blurred apart and laid over each other by coverage
    vec4 e4=vec4(textureLod(uScene,uv+vec2(uPx.z,0),0.).a,textureLod(uScene,uv-vec2(uPx.z,0),0.).a,textureLod(uScene,uv+vec2(0,uPx.w),0.).a,textureLod(uScene,uv-vec2(0,uPx.w),0.).a);
    float lo=min(min(e4.x,e4.y),min(e4.z,e4.w)),hi=max(max(e4.x,e4.y),max(e4.z,e4.w));
    if(a.a>lo+.03&&a.a<hi-.03)a.a=lo; // a contour, half covered: it belongs to the nearer body
    float R=uLens.x,m=(a.a*2.-1.)*R,r=min(R,1.+1.3*max(abs(m),R*abs(shot(px,4.).a*2.-1.)));
    vec3 s=dec(a.rgb);
    if(r>1.2){
      vec4 near=vec4(0),own=vec4(s,1.)*.02,far=vec4(0);float g=.8+.2*abs(m),l=log2(r);
      for(int i=0;i<uSift;i++){
        vec4 t=uTap[i];float d=t.z*r;
        vec4 b=shot(px+t.xy*r,max(0.,l+t.w));float w=(b.a*2.-1.)*R,q=max(abs(w),.8);
        vec4 c=vec4(dec(b.rgb),1.)*smoothstep(d-.7,d+.7,q)*t.z*r*r*2./(float(uSift)*q*q);
        float f=smoothstep(g,g*2.,m-w),k=smoothstep(g,g*2.,w-m);near+=c*f;far+=c*k*q*q/(r*r);own+=c*(1.-f-k);
      }
      s=mix(own.rgb/own.a,far.rgb/max(far.a,.001),max(0.,1.-own.a)*min(1.,far.a*20.));
      s=mix(s,near.rgb/max(near.a,.001),min(near.a,1.));
    }
    vec3 glow=vec3(0);for(int i=3;i<7;i++){float e=exp2(float(i));for(int j=0;j<4;j++)glow+=dec(min(shot(px+e*(vec2(j&1,j>>1)-.5),float(i)).rgb,vec3(.93)));}
    s=mix(s,glow/16.,uGrade.y);
    s*=uGrade.x;vec2 v=px/uPx.xy-.5;s*=1.-uGrade.z*smoothstep(.25,1.05,length(v*vec2(1.15,uLens.y)));
    // Neutral print curve: keeps the hue of saturated paint, rolls off only the lights
    float x=min(s.r,min(s.g,s.b)),f=x<.08?x-6.25*x*x:.04;s-=f;float p=max(s.r,max(s.g,s.b));
    if(p>.76){float d=.24,q=1.-d*d/(p+d-.76);s*=q/p;s=mix(vec3(q),s,1./(.15*(p-q)+1.));}
    o=vec4(mix(s*12.92,1.055*pow(max(s,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,s))+(fract(52.9829189*fract(dot(px,vec2(.06711056,.00583715))))-.5)*uGrade.w,1.);
  }`;
  const PRINT = HEAD + `in vec2 vUv;out vec4 o;uniform sampler2D uScene;uniform vec4 uPx;
  void main(){float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));o=vec4(texture(uScene,gl_FragCoord.xy*uPx.zw).rgb+(n-.5)/255.,1.);}`;

  // --- Looks. A light is a direction for a camera looking along +y, half width, half height, colour, radiance, diffuse share.
  const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
  const paintbox = (list) => list.map(([colour, rough, {metal = 0, coat = 0, clear = 0, grain = 0} = {}]) => [...hex(colour), rough, metal, coat, clear, grain]);
  const LOOKS = {
    classic: {
      lights: [[[-.55, .46, .70], .42, .30, [1, .88, .72], 15, 3.3], [[.82, .52, .25], .08, .80, [.74, .86, 1], 12, .25], [[-.25, -.62, .74], .8, .42, [1, .92, .82], .9, .13]],
      sky: [[.030, .030, .034], [.018, .014, .012]], back: ['#2a1b12', '#120c09', '#060404'], halo: .95, pool: .03, soft: .13, grade: [1, .05, .5], tint: 1,
      roles: paintbox([
        ['#2a1d16', .40, {coat: .5, grain: 1}], ['#7d4f35', .42, {coat: .9, grain: 1}], ['#0a0909', .10, {coat: 1}], ['#e0b25c', .24, {metal: 1}],
        ['#eadcc0', .30, {coat: .9}], ['#0d0c0d', .16, {coat: 1}], ['#c23a1e', .22, {coat: .9}], ['#6e3420', .44, {grain: 2}],
        ['#0a4a4e', .9, {grain: 3}], ['#c98d58', .40, {coat: .9, grain: 1}], ['#d8b07c', .40, {coat: .9, grain: 1}], ['#f1e8d4', .12, {coat: 1}],
        ['#cfcac0', .20, {metal: 1, grain: 5}], ['#4d4e53', .30, {metal: 1, grain: 5}], ['#e0b25c', .24, {metal: 1, grain: 5}], ['#07403c', .9, {grain: 3}]]), // for the key rack, which hangs on a page without looks
      line: ['#1c0f08', 0], ink: '#17120f', red: '#c0281a', pale: '#f3e8d0', thread: '#e3cfa6',
      balls: ['#f0ab12', '#12389c', '#c4201a', '#46226f', '#e4590f', '#07603a', '#741319', '#0a0a0c'], marbles: ['#ff5a2a', '#12a88c', '#2b55d8', '#f0a21c', '#d5e4ee'],
    },
    acrylic: {
      lights: [[[-.50, .34, .80], .55, .42, [1, .98, .95], 12, 2.4], [[.84, .46, .28], .10, .90, [.86, .95, 1], 14, .5], [[-.30, -.62, .72], .9, .5, [.80, .92, 1], .9, .4]],
      sky: [[.16, .20, .34], [.05, .10, .20]], back: ['#4030ac', '#2459b8', '#17a3ae'], halo: 0, pool: .45, soft: .16, grade: [1, .07, .25], tint: .8,
      roles: paintbox([
        ['#2459b8', .3, {clear: 1}], ['#cfe8ff', .05, {clear: 1}], ['#2f38c0', .10, {coat: 1}], ['#f2f8ff', .16, {metal: 1}],
        ['#f3faff', .04, {clear: 1}], ['#2414a0', .05, {clear: 1}], ['#ff4f5e', .05, {clear: .72}], ['#168ea4', .34, {coat: 1}],
        ['#17a3ae', .5, {clear: 1}], ['#d6efff', .05, {clear: 1}], ['#e9f5ff', .28, {coat: 1}], ['#f6fbff', .08, {coat: 1}]]),
      line: ['#ffffff', .85], ink: '#1a1a4f', red: '#ff4f5e', pale: '#ffffff', thread: '#ffffff',
      balls: ['#ffc23d', '#2b2fd6', '#ff4f5e', '#7a35e0', '#ff8a3c', '#12b98f', '#b3246b', '#12122e'], marbles: ['#ff5a62', '#1fd0b0', '#4a5cff', '#ffc04a', '#ecf7ff'],
    },
    minimal: {
      lights: [[[-.56, .30, .77], .85, .60, [1, .98, .95], 1.6, 2.05], [[.80, .40, .45], .5, .8, [1, .98, .95], .5, .22], [[-.10, -.70, .70], 1.2, .7, [1, .98, .95], .5, .20]],
      sky: [[.44, .44, .43], [.26, .25, .23]], back: ['#f6f0e3', '#ece3d2', '#d8ccb6'], halo: 1.15, pool: .8, soft: .30, grade: [1, 0, .10], tint: 1, one: true,
      roles: paintbox([
        ['#ece3d2', .9, {clear: 1}], ['#d2c3a6', .85, {grain: 4}], ['#e6dcc8', .8, {grain: 4}], ['#2c2a27', .6],
        ['#f5f0e5', .62], ['#2f2c29', .55], ['#e2521c', .5], ['#d9cdb8', .9, {grain: 4}],
        ['#d3c8b3', .9, {grain: 3}], ['#e4dac6', .85, {grain: 4}], ['#f1eadb', .85, {grain: 4}], ['#f5f0e5', .45]]),
      line: ['#2c2a27', 1], ink: '#2c2a27', red: '#e2521c', pale: '#fbf7ee', thread: '#2c2a27',
      balls: ['#e2521c', '#2f2c29', '#a3977f', '#5f574b', '#c9bb9f', '#7c7260', '#3f3a34', '#1d1b19'],
    },
  };

  // --- Rigid bodies: rounded boxes and balls, sequential impulses, fixed steps, sleep
  const G = 640, TICK = 1 / 240;
  const CUBE = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z])));
  // half: inner box, r: rounding; points on the box are tested as small balls of radius r
  const body = (prop, half, r, mass, inertia, more) => ({prop, p: [...prop.p], q: [...prop.q], v: [0, 0, 0], w: [0, 0, 0], half, r, im: mass && 1 / mass, ii: inertia.map((i) => i && 1 / i),
    pts: CUBE.filter((c) => c.filter((v, i) => v && half[i]).length > 1).map((c) => c.map((v, i) => v * half[i])), ...more});
  const swing = (b, t) => spin(b.q, back(b.q, t).map((v, i) => v * b.ii[i]));
  // Inside of a tray with half sides x, y, corner radius c and a rounded edge f along the floor
  const tray = (x, y, c, f) => (p) => {
    const ax = abs(p[0]) - x + c, ay = abs(p[1]) - y + c, ox = max(ax, 0), oy = max(ay, 0), l = hypot(ox, oy);
    const wall = l ? c - l : c - max(ax, ay), n = l ? [-sign(p[0]) * ox / l, -sign(p[1]) * oy / l, 0] : ax > ay ? [-sign(p[0]), 0, 0] : [0, -sign(p[1]), 0];
    if (wall < f && p[2] < f) { const a = f - wall, b = f - p[2], k = hypot(a, b); return [f - k, [n[0] * a / k, n[1] * a / k, b / k]]; }
    return wall < p[2] ? [wall, n] : [p[2], UP];
  };
  function touch(a, b, hits) { // points of a against the rounded box b
    for (const k of a.pts) {
      const x = add(a.p, spin(a.q, k)), l = back(b.q, add(x, b.p, -1)), o = l.map((v, i) => abs(v) - b.half[i]), far = o.map((v) => max(v, 0));
      let d = hypot(...far), n;
      if (d > 1e-6) n = far.map((v, i) => v / d * sign(l[i]));
      else { d = max(...o); const i = o.indexOf(d); n = [0, 0, 0]; n[i] = sign(l[i]) || 1; }
      const gap = d - a.r - b.r;
      if (gap < 0) { n = spin(b.q, n); hits.push({a, b, n, deep: -gap, x: add(x, n, -a.r)}); }
    }
  }
  function tick(world) {
    const {bodies, room} = world, hits = [], rows = [];
    for (const b of bodies) b.was = [b.p, b.q];
    for (const b of bodies) if (b.im) { b.v[2] -= G * TICK; world.guide?.(b); }
    bodies.forEach((a, i) => {
      if (a.im) for (const k of a.pts) {
        const x = add(a.p, spin(a.q, k)), [d, n] = room(x, a);
        if (d < a.r) hits.push({a, n, deep: a.r - d, x: add(x, n, -a.r)});
      }
      for (let j = 0; j < i; j++) {
        const b = bodies[j], d = add(a.p, b.p, -1), reach = hypot(...a.half) + a.r + hypot(...b.half) + b.r;
        if ((a.im || b.im) && !a.away && !b.away && dot(d, d) < reach * reach) { touch(a, b, hits); touch(b, a, hits); }
      }
    });
    const row = ({a, b, x}, d) => {
      const ja = cross(add(x, a.p, -1), d), ia = swing(a, ja), jb = b && cross(add(x, b.p, -1), d), ib = b && swing(b, jb);
      return {a, b, d, ja, ia, jb, ib, k: 1 / (a.im + dot(ja, ia) + (b ? b.im + dot(jb, ib) : 0)), sum: 0, goal: 0};
    };
    const speed = (r) => dot(r.a.v, r.d) + dot(r.a.w, r.ja) - (r.b ? dot(r.b.v, r.d) + dot(r.b.w, r.jb) : 0);
    const kick = (r, j) => {
      for (let i = 0; i < 3; i++) {
        r.a.v[i] += r.d[i] * j * r.a.im; r.a.w[i] += r.ia[i] * j;
        if (r.b) { r.b.v[i] -= r.d[i] * j * r.b.im; r.b.w[i] -= r.ib[i] * j; }
      }
    };
    for (const h of hits) {
      const n = row(h, h.n), t = unit(cross(h.n, abs(h.n[2]) < .9 ? UP : [1, 0, 0])), v = speed(n);
      const wall = !h.b && h.n[2] < .5; // smoother than the floor, so that nothing climbs it
      n.goal = max(v < -24 ? -v * (h.b ? .42 : world.bounce) : 0, min(max(h.deep - .015, 0) * 30, 60)); n.rough = world.grip * (wall ? .2 : 1);
      rows.push([n, row(h, t), row(h, cross(h.n, t))]);
    }
    for (let i = 0; i < 9; i++) for (const [n, ...sides] of rows) {
      const j = max(n.sum + (n.goal - speed(n)) * n.k, 0) - n.sum;
      n.sum += j; kick(n, j);
      for (const s of sides) { const most = n.sum * n.rough, to = clamp(s.sum - speed(s) * s.k, -most, most); kick(s, to - s.sum); s.sum = to; }
    }
    let quiet = true;
    for (const b of bodies) if (b.im) {
      const slow = hypot(...b.v) + hypot(...b.w) * 1.5, held = rows.some(([n]) => n.a === b || n.b === b);
      const drag = held ? (slow < (world.lazy ?? 5) ? .955 : 1 - world.drag) : 1;
      b.p = add(b.p, b.v, TICK); b.q = roll(b.q, b.w, TICK);
      b.v = b.v.map((v) => v * drag); b.w = b.w.map((v) => v * drag);
      if (slow > 2.2 || !held) quiet = false;
    }
    world.rest = quiet ? (world.rest || 0) + TICK : 0;
  }
  // Props follow their bodies, k of the way through the last step: frames and steps never fall together
  const pose = (bodies, k = 1) => bodies.forEach((b) => {
    const [p, q] = b.was && k < 1 ? [lerp(b.was[0], b.p, k), unit(lerp(b.was[1], b.q, k))] : [b.p, b.q];
    b.prop.q = q; b.prop.p = b.low ? add(p, spin(q, b.low)) : p;
  });
  // A tape of all props: every action can run backwards
  function tape(props) {
    const frames = [];
    let clock = 0;
    return {
      add(dt) { clock += dt; if (clock >= 1 / 60 || !frames.length) { clock = 0; frames.push(props.flatMap((p) => [...p.p, ...p.q])); } },
      show(t) { // 1 is now, 0 the beginning
        const at = clamp(t) * (frames.length - 1), a = frames[floor(at)], b = frames[Math.ceil(at)];
        props.forEach((p, i) => { const v = lerp(a.slice(i * 7, i * 7 + 7), b.slice(i * 7, i * 7 + 7), at % 1); p.p = v.slice(0, 3); p.q = unit(v.slice(3)); });
      },
      get length() { return frames.length / 60; }, clear() { frames.length = 0; this.add(0); },
    };
  }

  // --- Dice: nothing is scripted, a throw only decides how they leave the hand
  const dieBody = (p) => body(p, [1.05, 1.05, 1.05], .45, 1, [1.5, 1.5, 1.5]);
  const FACES = [2, 5, 3, 4, 1, 6];
  const facing = (q) => { const u = back(q, UP), a = u.map(abs), i = a.indexOf(max(...a)); return {value: FACES[i * 2 + (u[i] < 0)], flat: a[i]}; };
  // lo, hi: the free leather, goals: where they may come down, from: the hand, outside of the picture
  function dice(list, {bodies = list, lo, hi, goals, from, room, guide}) {
    const any = (r) => (Math.random() * 2 - 1) * r;
    const world = {bodies, bounce: .6, grip: .4, drag: .002, room: (p, b) => (b.away ? [p[2], UP] : room(p)),
      guide(b) {
        if (!list.includes(b)) { guide?.(b); return; }
        const p = b.p, out = [0, 1].map((i) => max(p[i] - hi[i], lo[i] - p[i])), side = [0, 1].map((i) => sign(p[i] - (lo[i] + hi[i]) / 2)), high = p[2] > 2.6;
        if (b.away) { b.away = max(...out) > .5; return; }
        for (const i of [0, 1]) { // an invisible hand keeps them over the tray, and off its walls
          if (high) b.v[i] -= side[i] * clamp(out[i], 0, 3) * 900 * TICK;
          if (hypot(...b.v) > 12) b.v[i] -= side[i] * max(0, out[i] + 1.4) * 300 * TICK;
        }
        if (p[2] > 5.5 && b.v[2] > 0) b.v[2] *= 1 - (p[2] - 5.5) * 30 * TICK; // and in the picture
        if (high || hypot(...b.v) > 12) for (const o of list) { // and some distance between them
          const x = p[0] - o.p[0], y = p[1] - o.p[1], l = hypot(x, y) || 1, k = max(0, 8 - l) * 160 * TICK / l;
          b.v[0] += x * k; b.v[1] += y * k;
        }
      }};
    // Over the goal after t seconds by gravity alone, turning like a wheel on its way
    const toss = (b, [x, y], t) => {
      b.v = [(x - b.p[0]) / t, (y - b.p[1]) / t, (1.5 - b.p[2]) / t + G * t / 2];
      b.w = add(cross(UP, b.v).map((v) => v * .4), unit([any(1), any(1), any(1)]), 10 + Math.random() * 12);
    };
    const start = (each) => { // the dice leave the hand one after the other
      const spots = goals.map((g) => [Math.random(), g]).sort((a, b) => a[0] - b[0]).map((g) => g[1]);
      world.rest = world.clock = world.left = 0; world.limit = 3; list.forEach((b, i) => { b.im = 0; b.late = i * .02; b.was = null; each(b, spots[i]); });
    };
    return {
      act(flick) {
        const way = Math.random() * TAU, push = flick ? hypot(...flick) : 0, k = min(push, 150) / (push || 1);
        start((b, spot) => {
          const t = .23 + Math.random() * .06;
          toss(b, flick ? add(b.p, flick, k * t) : add([...spot, 0], [cos(way), sin(way), 0], 120 * t), t);
        });
      },
      // Out of the picture, and thrown in from there
      hide() { for (const b of list) { b.p = [...from]; b.im = 0; } pose(list); },
      enter() { start((b, spot) => { b.away = true; b.late *= 2.5; b.q = loose(Math.random); b.p = add(from, [any(3), any(1), any(1)]); toss(b, spot, .32 + Math.random() * .04); }); },
      // Runs whole ticks; true while something moves. A die that leans on another one is tossed again.
      run(dt) {
        // The top of the flight in slow motion
        for (world.left += dt * (1 - .6 * exp(-(((world.clock - .12) / .1) ** 2))); world.left >= TICK; world.left -= TICK) {
          for (const b of list) if (!b.im && world.clock >= b.late) b.im = 1;
          tick(world); world.clock += TICK;
          if (world.rest < .12 && world.clock < world.limit) continue;
          const again = list.filter((b) => b.p[2] > 1.7 || facing(b.q).flat < .985);
          if (!again.length || world.clock > 6) { pose(bodies); return false; }
          for (const b of again) toss(b, goals[floor(Math.random() * goals.length)], .24);
          world.rest = 0; world.limit = world.clock + 2;
        }
        pose(bodies, world.left / TICK);
        return true;
      },
      values: () => list.map((b) => facing(b.q).value),
    };
  }

  // --- Scenes: camera, lamp and props, plus act() for one action and run(dt), true while something moves.
  // Units are centimetres; the playing surface lies at z = 0. Blobs stand in for a prop in contact shading.
  const prop = (shape, role, p, more) => ({shape, role, p, q: NONE, s: 1, kind: PLAIN, data: 0, e: [0, 0, 0, 0], blobs: [], cast: true, ...more});
  const orb = (p, r, role, more) => prop(r < 2 ? 'bead' : 'ball', role, p, {s: r, kind: BALL, blobs: [[0, 0, 0, r, .25]], cast: false, ...more});
  const die = (x, y, z, turns, data = 0) => prop('die', data ? ACCENT : LIGHT, [x, y, 1.5], {kind: DIE, data, s: 1.5, e: [1, 1, 1, 0], blobs: [[0, 0, 0, 1.7, 0]],
    q: times(about(UP, z), turns ? about(turns, abs(turns[0] + turns[1]) > 1 ? PI : PI / 2) : NONE)});
  const SCENES = {
    muehle() {
      const stone = (role, x, y) => prop('stone', role, [x * 3, y * 3, 0], {e: [1.25, 1.25, .3, .3], blobs: [[0, 0, .3, 1.02, 0]]});
      // The double mill: white closes a4-b4-c4 or a7-d7-g7 with the same stone
      const mover = {...stone(LIGHT, -3, 3), hero: true}, mills = [[mover, stone(LIGHT, 0, 3), stone(LIGHT, 3, 3)], [mover, stone(LIGHT, -2, 0), stone(LIGHT, -1, 0)]];
      const ends = [[-9, 9, 0], [-9, 0, 0]], glint = {line: [-9, 9, 9, 9], at: -2};
      let side = 0, t = 9;
      return {cam: {at: [-4.2, 3.2, 0], yaw: -.95, tilt: .50, far: 60, fov: 13.4, focus: [-7.5, 3, .5], blur: .06}, pool: [-3.5, 3, 16], reach: 16, mirror: true, base: BOARD, glint,
        props: [prop('floor', GROUND, [0, 0, -2], {kind: STAGE, cast: false}), prop('mill', BOARD, [0, 0, 0], {kind: MILL, e: [11.5, 11.5, 1, -1]}), ...mills[0], ...mills[1].slice(1), stone(LIGHT, 1, -1),
          ...[[0, 2], [0, 1], [2, 0], [-2, -2], [0, -2], [2, 2]].map((p) => stone(DARK, ...p))],
        act() { if (t < .75) return false; side ^= 1; t = 0; glint.line = side ? [-9, 0, -3, 0] : [-9, 9, 9, 9]; },
        run(dt) {
          t += dt;
          const go = ease(t / .72);
          mover.p = lerp(ends[side ^ 1], ends[side], go); mover.q = about(UP, (side ? 1 - go : go) * -.9);
          glint.at = (t - .68) / .55 - .2;
          // The closed row answers with a small hop, one stone after the other
          mills.forEach((row, m) => row.forEach((s, i) => { if (m === side && (i || t > .72)) s.p[2] = .55 * max(0, sin(PI * clamp((t - .78 - i * .10) / .20))); }));
          return t < 1.6;
        }};
    },
    schach() {
      const rnd = seeded(5), at = (f, r) => [(f - 3.5) * 5, (r - 3.5) * 5, 0];
      const man = (shape, role, f, r, h) => prop(shape, role, at(f, r), {kind: shape === 'bishop' ? BISHOP : PLAIN, q: about(UP, rnd() * TAU), blobs: [[0, 0, .7, 1.5, 0], [0, 0, h * .45, .95, 0], [0, 0, h * .8, 1.1, 0]]});
      const king = man('king', DARK, 6, 7, 9.5), rook = man('rook', LIGHT, 3, 3, 5.4), from = rook.p, to = at(3, 7);
      rook.hero = true;
      const props = [prop('floor', GROUND, [0, 0, -2.2], {kind: STAGE, cast: false}), prop('chess', FRAME, [0, 0, 0], {kind: CHESS, e: [22.8, 22.8, 1.1, -1.1]}),
        king, rook, man('pawn', DARK, 5, 6, 4.5), man('pawn', DARK, 6, 6, 4.5), man('pawn', DARK, 7, 6, 4.5),
        man('queen', LIGHT, 4, 1, 8), man('bishop', LIGHT, 2, 2, 7), man('king', LIGHT, 6, 0, 9.5), man('pawn', LIGHT, 5, 1, 4.5), man('pawn', LIGHT, 6, 1, 4.5), man('pawn', LIGHT, 7, 2, 4.5), man('pawn', LIGHT, 1, 3, 4.5)];
      const film = tape([king, rook]), stand = king.q, ring = (r, z, n = 12) => Array.from({length: n}, (_, i) => [r * cos(i * TAU / n), r * sin(i * TAU / n), z - 3.3]);
      let t = 0, world;
      const scene = {cam: {at: [5.2, 15, 4.1], yaw: PI + .18, tilt: .17, far: 70, fov: 12.6, focus: [11, 17.5, 4], blur: .10}, pool: [5, 10, 36], reach: 24, mirror: true, base: BOARD, props,
        act() {
          if (scene.turned) { scene.turned = false; t = 1; return; }
          scene.turned = true; t = 0; film.clear();
          const b = body(king, [0, 0, 0], .1, 1, [7.6, 7.6, 1.1], {low: [0, 0, -3.3], pts: [...ring(1.8, .1, 16), ...ring(1.03, 5.7), ...ring(1.12, 8), [.36, 0, 6], [-.36, 0, 6], [0, 0, 6.45]]});
          b.p = add(king.p, UP, 3.3);
          world = {bodies: [b], room: (p) => [p[2], UP], bounce: .36, grip: .3, drag: .0015, lazy: 2.4, left: 0, age: 0};
        },
        run(dt) {
          if (!scene.turned) { t -= dt / min(1.05, film.length + .2); film.show(ease(t)); return t > 0; }
          t += dt;
          rook.p = lerp(from, to, 1 - (1 - clamp(t / .9)) ** 3.2);
          // A finger pushes the king over his rim, from there on he falls by himself
          const b = world.bodies[0], fall = unit([-1, .12, 0]), axis = cross(UP, fall), rim = add(at(6, 7), fall, 1.8);
          for (world.left += dt; world.left >= TICK; world.left -= TICK) {
            const push = clamp(((world.age += TICK) - 1) / .55), lean = push * push * .53;
            if (push === 1) { tick(world); continue; }
            b.was = [b.p, b.q]; b.q = times(about(axis, lean), stand); b.p = add(rim, spin(about(axis, lean), add([0, 0, 3.3], fall, -1.8)));
            b.w = axis.map((v) => v * 1.93); b.v = cross(b.w, add(b.p, rim, -1)); b.w = add(b.w, spin(b.q, UP), -3.2);
          }
          pose(world.bodies, world.left / TICK); film.add(dt);
          return !(world.rest > .1);
        }};
      return scene;
    },
    wuerfel() {
      const X = [1, 0, 0], Y = [0, 1, 0], list = [die(-4.9, 1.3, .5, X), die(-1.2, -1.8, -.35, Y, 1), die(2.6, 1.9, .9, [-1, 0, 0]), die(5.1, -1.7, .25, [2, 0, 0]), die(-1.1, 3, 1.3)];
      const bodies = list.map(dieBody), hand = dice(bodies, {lo: [-7, -3.4], hi: [7, 4.3], room: tray(9.1, 6.4, 1.5, 1), from: [-6.7, -23.8, 4], goals: [[-5.4, 2.4], [-3.4, -2.4], [0, 1.4], [3.6, -2.2], [5.6, 2.2]]});
      return {cam: {at: [-.1, -.1, .9], yaw: -.52, tilt: .56, far: 62, fov: 11.6, focus: [-.8, -1.6, 1.8], blur: .055}, pool: [0, 0, 14], reach: 13.5, base: HIDE, flick: true,
        props: [prop('floor', GROUND, [0, 0, -.4], {kind: STAGE, cast: false}), prop('tray', HIDE, [0, 0, 0], {kind: TRAY}), ...list],
        ...hand};
    },
    billard() {
      const R = 2.86, rnd = seeded(11), order = [1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12], left = -23, far = 40, hole = [left - 1.7, far + 1.7, 0];
      // Numbers look roughly at the camera
      const look = () => times(times(about(UP, -PI / 2 + .38 + (rnd() - .5) * 1.1), about([0, 1, 0], -.25 - rnd() * .5)), about([1, 0, 0], (rnd() - .5) * .9));
      const balls = [];
      for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) balls.push(orb([(i - row / 2) * 5.74, row * 4.98, R], R, SHELL, {data: order[balls.length], q: look()}));
      const cue = orb([-3.4, -25, R], R, SHELL), all = [...balls, cue], film = tape(all), stick = prop('cue', SECOND, [0, 0, 0]);
      const aim = unit([3.4, 25, 0]), hold = times(about(cross(UP, [-aim[0], -aim[1], 0]), PI / 2 - .10), NONE);
      const S = 1 / 480, home = all.map((o) => [o.p, o.q]), BREAKS = [-.00495, -.00615, .00075, .00315, -.02565, -.02175, .02145, .01305]; // these leave a well filled picture
      let t = 9, state = [], clock = 0;
      function step() {
        for (const b of state) {
          const {v, w, p} = b;
          b.was = p;
          if (b.sunk) { v[2] -= 980 * S; b.p = p[2] < -8 ? [p[0], p[1], -30] : add(p, [mix(v[0], (hole[0] - p[0]) * 9, .1), mix(v[1], (hole[1] - p[1]) * 9, .1), v[2]], S); continue; }
          // Cloth: a slipping ball is dragged into rolling, a rolling ball slowly runs out
          const slip = [v[0] - R * w[1], v[1] + R * w[0]], s = hypot(...slip), go = hypot(v[0], v[1]);
          if (s > 2.5) { const k = -190 * S / s, x = slip[0] * k, y = slip[1] * k; v[0] += x; v[1] += y; w[0] += 2.5 / R * y; w[1] -= 2.5 / R * x; }
          else { const k = go ? max(0, go - (14 + go * .16) * S) / go : 0; v[0] *= k; v[1] *= k; w[0] = -v[1] / R; w[1] = v[0] / R; w[2] *= .995; }
          b.p = add(p, v, S); b.o.q = roll(b.o.q, w, S);
        }
        const bounce = (b, n, d) => { b.p = add(b.p, n, d); const k = dot(b.v, n); if (k < 0) b.v = add(b.v, n, -1.74 * k); };
        state.forEach((a, i) => {
          if (a.sunk) return;
          for (let j = 0; j < i; j++) {
            const b = state[j], d = add(a.p, b.p, -1), l = hypot(...d);
            if (b.sunk || l >= 2 * R) continue;
            const n = d.map((c) => c / l), k = dot(add(a.v, b.v, -1), n);
            a.p = add(a.p, n, R - l / 2); b.p = add(b.p, n, l / 2 - R);
            if (k < 0) { a.v = add(a.v, n, -.965 * k); b.v = add(b.v, n, .965 * k); }
          }
          const p = a.p;
          if (hypot(p[0] - hole[0], p[1] - hole[1]) < 5.4) { a.sunk = true; return; }
          if (p[0] < left + R && p[1] < far - 5.6) bounce(a, [1, 0, 0], left + R - p[0]);
          if (p[1] > far - R && p[0] > left + 5.6) bounce(a, [0, -1, 0], p[1] - far + R);
          if (p[0] > 62) bounce(a, [-1, 0, 0], p[0] - 62);
          if (p[1] < -74) bounce(a, UP.map((_, i) => +(i === 1)), -74 - p[1]);
          for (const jaw of [[left - .7, far - 5.6, R], [left + 5.6, far + .7, R]]) { const d = add(p, jaw, -1), l = hypot(...d); if (l < R + .7) bounce(a, d.map((c) => c / l), R + .7 - l); }
        });
      }
      const scene = {cam: {at: [-1.5, 6, 1.4], yaw: .36, tilt: .27, far: 118, fov: 13.8, focus: [0, -2, 3], blur: .11}, pool: [0, 5, 44], reach: 44, base: CLOTH,
        props: [prop('cloth', CLOTH, hole, {kind: BED, cast: false, e: [left - 1, far + 1, 0, 0]}), prop('pocket', FRAME, hole, {cast: false}), prop('casting', FRAME, hole),
          prop('cushion', CLOTH, [left + 6 + 45.4, far + 1.6, 0]), prop('cushion', CLOTH, [left - 1.6, far - 6 - 45.4, 0], {q: about(UP, PI / 2)}),
          prop('rail', FRAME, [left + 9 + 45, far + 9.2, 0]), prop('rail', FRAME, [left - 9.2, far - 9 - 45, 0], {q: about(UP, PI / 2)}),
          ...[14, 28].map((d) => prop('dot', METAL, [left + 6 + d, far + 8.6, 4.3], {cast: false})), ...[14, 28].map((d) => prop('dot', METAL, [left - 8.6, far - 6 - d, 4.3], {cast: false})), ...all, stick],
        act() {
          if (scene.turned) { scene.turned = false; t = 1; return; }
          scene.turned = true; t = clock = 0;
          state = all.map((o, i) => { [o.p, o.q] = home[i]; return {o, p: o.p, v: [0, 0, 0], w: [0, 0, 0]}; });
          film.clear();
        },
        run(dt) {
          if (!scene.turned) { t -= dt / min(1.15, film.length + .2); film.show(ease(t)); return t > 0; }
          t += dt;
          const free = state.at(-1), stroke = t < .45 ? 4 + 9 * ease(t / .45) : t < .58 ? 13 - 13 * ((t - .45) / .13) ** 2 : 60 * ease((t - .7) / .7);
          stick.p = add(add([-3.4, -25, R + .4], aim, -R - stroke), UP, stroke * .1); stick.q = hold;
          if (t >= .58 && !free.off) { free.off = true; const a = BREAKS[floor(Math.random() * BREAKS.length)]; free.v = [900 * (aim[0] - aim[1] * a), 900 * (aim[1] + aim[0] * a), 0]; }
          if (free.off) { // the hit itself in slow motion
            clock += dt * mix(.16, 1, ease((t - .72) / .75));
            for (; clock >= S; clock -= S) step();
            for (const b of state) if (b.was) b.o.p = lerp(b.was, b.p, clock / S);
            film.add(dt);
          }
          return !free.off || t < 1.6 || state.some((b) => (b.sunk ? b.p[2] > -20 : hypot(b.v[0], b.v[1]) > .6));
        }};
      stick.p = [0, -200, 0];
      return scene;
    },
    solitaer() {
      const SOLUTION = 'd2^f3<e1^d3>c1>b3>c5va4>c7ve7<d5^f5<d4<c7>e7vd5>g5<e5vg4<e4vg3<d3>e1^f3<d3<a3>c2^c4^a5>c6vb4>';
      const R = .92, FRONT = -PI / 2 + .42, hole = (x, y) => [x * 2.5, y * 2.5, .62], groove = (a) => [9.9 * cos(a), 9.9 * sin(a), .32], rnd = seeded(3), marbles = [];
      for (let y = -3; y < 4; y++) for (let x = -3; x < 4; x++) if (min(abs(x), abs(y)) < 2 && (x || y)) {
        marbles.push(orb(hole(x, y), R, x || y !== -2 ? y & 1 ? DARK : LIGHT : ACCENT, {kind: MARBLE, data: (x + 2 * y + 20) % 5, q: loose(rnd), blobs: [[0, 0, 0, R, .5]], home: [x, y], spot: [x, y]}));
      }
      // Flight and roll as [seconds, path(0..1)]; the marble turns with the way it makes
      const fly = (a, b, h) => (t) => add(lerp(a, b, t), UP, 4 * h * t * (1 - t));
      const lead = (o, wait, ...legs) => ({o, t: -wait, legs});
      let moves = 0, out = 0, going = [];
      const find = (x, y) => marbles.find((o) => o.spot && o.spot[0] === x && o.spot[1] === y);
      const scene = {cam: {at: [.6, -1.7, .3], yaw: .42, tilt: .40, far: 70, fov: 10.8, focus: [1.6, -4, .6], blur: .05}, pool: [0, 0, 17], reach: 12.5, mirror: true, base: BOWL,
        props: [prop('floor', GROUND, [0, 0, -2.1], {kind: STAGE, cast: false}), prop('solo', BOWL, [0, 0, 0], {kind: SOLO, cast: false, e: [11.4, 11.4, 1.05, -1.05]}), prop('puck', BOWL, [0, 0, 0], {ghost: true}), ...marbles],
        act() {
          if (going.length) return false;
          if (scene.turned) { // all marbles hop home in one wave
            scene.turned = false; moves = out = 0;
            marbles.forEach((o) => { const b = hole(...o.home); o.spot = o.home; going.push(lead(o, .05 + (o.home[0] + 3) * .05 + (o.home[1] + 3) * .03, [.62, fly(o.p, b, 3.4)], [.1, fly(b, b, .16)])); });
            return;
          }
          const [f, r, d] = SOLUTION.slice(moves * 3), x = f.charCodeAt() - 100, y = r - 4, [dx, dy] = {'>': [1, 0], '<': [-1, 0], '^': [0, 1], v: [0, -1]}[d];
          const a = find(x, y), b = find(x + dx, y + dy), end = hole(a.spot[0] + 2 * dx, a.spot[1] + 2 * dy);
          a.spot = [x + 2 * dx, y + 2 * dy]; b.spot = null;
          const way = out % 2 ? 1 : -1, slot = FRONT + way * Math.ceil(out / 2) * .192, start = slot + way * .75;
          out++; scene.turned = ++moves === 31;
          going = [lead(a, .02, [.5, fly(a.p, end, 2.3)], [.13, fly(end, end, .22)], [.09, fly(end, end, .06)]),
            lead(b, .42, [.55, fly(b.p, groove(start), 2.7)], [.75, (t) => groove(mix(start, slot, 1 - (1 - t) ** 2.4))])];
        },
        run(dt) {
          going = going.filter((g) => {
            g.t += dt;
            const leg = g.legs[0], k = clamp(g.t / leg[0]), p = g.t < 0 ? g.o.p : leg[1](k), d = add(p, g.o.p, -1);
            g.o.q = roll(g.o.q, cross(UP, d).map((v) => v / R), 1); g.o.p = p;
            if (k >= 1) { g.t -= leg[0]; g.legs.shift(); }
            return g.legs.length;
          });
          return going.length > 0;
        }};
      return scene;
    },
    kiste() {
      const at = [-4.6, .2, 0], tip = about(UP, .16), place = (x, y, z) => add(at, spin(tip, [x, y, z]));
      const tile = (n) => prop('tile', LIGHT, place(((n < 8 ? (n - 1) % 3 : 1.55) - 1) * 2.6, (1 - floor((n - 1) / 3)) * 2.6, .46), {kind: TILE, data: n, q: tip, e: [1.22, 1.22, .48, .48]});
      const board = prop('icon', FRAME, at, {q: tip, blobs: [[0, 0, -1.5, 4.8, 0]]}), eight = orb([7.4, 3.3, 2.86], 2.86, SHELL, {data: 8, q: times(about(UP, -1.2), about([0, 1, 0], -.42))});
      const list = [die(3.6, -2.4, .5, [1, 0, 0]), die(8.4, -3.2, -.3, [0, 1, 0])];
      const block = body(board, [4.3, 4.3, .5], .3, 0, [0, 0, 0], {pts: [], low: [0, 0, -.7]}), heavy = body(eight, [0, 0, 0], 2.86, 3.4, [11, 11, 11], {pts: [[0, 0, 0]]}), home = [eight.p, eight.q];
      block.p = add(at, UP, .7);
      for (let k = -4.3; k < 4.4; k += .86) block.pts.push([k, 4.3, .5], [k, -4.3, .5], [4.3, k, .5], [-4.3, k, .5]);
      const pair = list.map(dieBody), bodies = [block, heavy, ...pair];
      const hand = dice(pair, {bodies, lo: [2.6, -5], hi: [9.8, -.2], room: tray(11.9, 7.5, 1.5, 1), from: [15, -22, 4], goals: [[4, -2.6], [8.2, -3.4]],
        guide(b) { // the ball lies in a hollow and swings back until its number faces the front
          const turn = times(home[1], [-b.q[0], -b.q[1], -b.q[2], b.q[3]]), way = turn[3] < 0 ? -1 : 1;
          for (const i of [0, 1, 2]) { if (i < 2) b.v[i] += ((home[0][i] - b.p[i]) * 25 - b.v[i] * 8) * TICK; b.w[i] += (turn[i] * way * 90 - b.w[i] * 8) * TICK; }
        }});
      const cam = {far: 76, blur: .05}, pool = [0, 0, 19], wood = prop('floor', GROUND, [0, 0, -.4], {kind: STAGE, cast: false, e: [0, 0, 0, 0]});
      // On a wide stage the lamp hangs over the whole table. As long as it is away (1) it stands at the back on the left, and its light comes over the wood ahead of the tray.
      // The shadows stay sharp around the tray, wherever it hangs (about).
      const frame = (wide, away = 0) => {
        Object.assign(cam, wide ? {at: [.35, -.3, .8], yaw: .28, tilt: .55, fov: 13.2, focus: [1, -1, 1.4]} : {at: [4.4, -3.4, .8], yaw: .93, tilt: .76, fov: 16.6, focus: [3, -1.6, 1.4]});
        Object.assign(pool, wide ? lerp([-1, 13, 46], [-12, 32, 30], away) : [0, 0, 19]); wood.e[0] = wide ? 2.4 : 0;
      };
      frame(false);
      return {lens: -.45, wide: 1.55, poster: true, cam, frame, pool, about: [0, 0], lamp: true, reach: 16, base: HIDE, flick: true,
        props: [wood, prop('deck', HIDE, [0, 0, 0], {kind: TRAY}), board, ...[1, 2, 3, 4, 5, 6, 7, 8].map(tile), eight, ...list],
        corners: [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => place(x * 2.6, y * 2.6, 1.41)), // the tiles 1, 3, 9 and 7: transitions.js lets the board fly from here
        ...hand};
    },
    // A key rack. Its wall is a table on its edge: x to the right, y up, z towards the room.
    schluessel() {
      const G = 700, LONG = 6.8, STEP = 1 / 480, GAP = 3.4, X = [1, 0, 0], Y = [0, 1, 0], spot = (i) => [(i - 2.5) * GAP, 0, 1.45], lie = (k, i) => (i > 2 ? PI - k.turn : k.turn);
      // Every key is a pendulum on its hook or on the hand that carries it. Angles a, speeds w: along the wall, away from it, around its own axis, the tag
      const keys = [[1, BRASS, -.6, -2.05, -.22], [3, IRON, -.75, -1.95, -.06], [2, NICKEL, -.66, -2.2, -.16]].map(([n, role, x, y, turn], i) => ({
        i, x, y, turn, p: spot(i), v: X.map(() => 0), a: [0, 0, turn, 0], w: [0, 0, 0, 0],
        key: prop('key' + n, role, X, {e: [1.1, -7.8, .18, .3]}), ring: prop('ring', METAL, X), tag: prop('tag', LIGHT, X, {kind: TAG, blobs: [[0, 0, 0, .3, 0]]})}));
      const cam = {wall: true, blur: .1}, pool = [0, -2, 15], glow = [0, .05, 1];
      let side = 0, left = 0, wind = 0, gust = 0, follow = -1, drift = 0, at = -1;
      // Puts a key where it will be in t seconds, always behind its tag
      const pose = (k, t = 0) => {
        const [a, b, c, d] = k.a.map((v, i) => v + k.w[i] * t), tip = about(X, b), swing = times(about(UP, a), tip), lean = times(about(UP, d), tip);
        const eye = add(k.key.p = add(k.p, k.v, t), spin(swing, [k.x * cos(c), k.y, abs(k.x * sin(c))]));
        k.key.q = times(swing, about(Y, c));
        k.ring.p = add(eye, spin(lean, [0, -.45, .16])); k.ring.q = times(lean, about(Y, 1 + c * .4));
        k.tag.p = add(eye, spin(lean, [0, -1.45, .46])); k.tag.q = times(lean, about(Y, sin(c) * .5 - .05));
        return eye;
      };
      // To another hook, from the speed the key has to the one that lets it swing
      const send = (k, to, late, haste) => {
        const goal = [...spot(to), lie(k, to)], from = [...k.p, k.a[2]], gap = hypot(...add(k.p, goal, -1)), way = abs(goal[0] - from[0]) / GAP / 3, free = 1 - clamp((from[2] - 1.45) / 5), T = (.36 + .36 * way) * (haste ? .75 : 1);
        k.to = to;
        k.fly = gap < .01 ? null : {t: k.fly?.t > 0 ? 0 : -late, T, from, goal, v0: [...k.v, k.w[2]].map((v) => v * T), v1: goal.map((g, i) => [1.9, 0, 0, 1.2][i] * (g - from[i])), out: 4.2 * free * way, lift: 1.2 + .8 * free};
      };
      function step() {
        gust += (wind - gust) * STEP * 14;
        for (const k of keys) {
          const {a, w, fly} = k;
          let v = [0, 0, 0];
          if (fly && (fly.t += STEP) >= 0) {
            const s = min(1, fly.t / fly.T), u = 1 - s, {from, goal, v0, v1} = fly, at = from.map((f, i) => (f * (1 + 2 * s) + v0[i] * s) * u * u + (goal[i] * (3 - 2 * s) - v1[i] * u) * s * s);
            const p = [at[0], at[1] + fly.lift * 16 * s * s * u * u, at[2] + fly.out * 64 * (s * u) ** 3];
            v = add(p, k.p, -1).map((d) => d / STEP); k.p = p; w[2] = (at[3] - a[2]) / STEP;
            if (s === 1) { v = [0, 0, 0]; w[2] = v1[3] / fly.T; k.fly = null; k.i = k.to; }
          }
          const hung = !k.fly || k.fly.t < 0, dv = add(v, k.v, -1);
          k.v = v;
          // Dry friction on the hook brings everything to a real stop
          const move = (i, push, air, hold) => { w[i] = (w[i] - push) * max(0, 1 - air * (1 + .6 * abs(w[i])) * STEP); w[i] -= clamp(w[i], -hold * STEP, hold * STEP); a[i] += w[i] * STEP; };
          move(0, (G * (sin(a[0]) - gust * (1 + k.turn)) * STEP + dv[0] * cos(a[0]) + dv[1] * sin(a[0])) / LONG, hung ? .6 : .3, hung ? 1.2 : 0);
          move(1, (G * sin(a[1]) * STEP - dv[2] * cos(a[1]) + dv[1] * sin(a[1])) / LONG, hung ? 2.5 : .3, hung ? 1 : 0);
          if (hung) move(2, (a[2] - lie(k, k.i)) * 80 * STEP, 2.2, 1); else a[2] += w[2] * STEP;
          const most = (k.p[2] - .5) / 9; // the wall
          if (a[1] > most) { a[1] = most; w[1] = min(w[1], w[1] * -.35); }
          const eye = pose(k), run = add(eye, k.eye || eye, -1).map((d) => d / STEP), jerk = add(run, k.run || run, -1);
          k.eye = eye; k.run = run;
          move(3, (G * sin(a[3]) * STEP + jerk[0] * cos(a[3]) + jerk[1] * sin(a[3])) / 1.6, 3, 5);
        }
        // Neighbours knock against each other with their bits
        const row = [...keys].sort((m, n) => m.p[0] - n.p[0]), end = (k, d) => k.p[0] + 8.1 * sin(k.a[0]) + d * (d * cos(k.a[2]) > 0 ? 2.05 : .36);
        row.slice(1).forEach((n, i) => {
          const m = row[i], over = (end(m, 1) - end(n, -1)) / 16.2, rush = (m.w[0] - n.w[0]) * .78;
          if (over <= 0 || abs(m.p[2] - n.p[2]) > .6) return;
          m.a[0] -= over; n.a[0] += over;
          if (rush > 0) { m.w[0] -= rush; n.w[0] += rush; }
        });
        // The camera, its focus and the lamp follow the keys
        const far = keys.reduce((sum, k) => sum + k.p[0], 0) / GAP / 4.5;
        drift += ((far - follow) * 110 - drift * 20) * STEP; follow += drift * STEP;
        if (abs(far - follow) + abs(drift) < 4e-4) { follow = far; drift = 0; }
      }
      const scene = {cam, pool, reach: 17, base: BAIZE, wait: 700, wide: 1, lens: .4, poster: true, lights: [[[-.4, .62, .68], .42, .30, [1, .88, .72], 15, 3.3], LOOKS.classic.lights[1], [glow, .16, .55, [1, .93, .82], 3.6, .13]],
        props: [prop('floor', GROUND, [0, 0, -1], {kind: STAGE, cast: false}), prop('felt', BAIZE, [0, -28, 0]), prop('rack', BOARD, [0, -28, 0]), prop('bar', BRASS, [0, .1, 0], {e: [0, 0, 0, .3]}),
          ...[0, 1, 2, 3, 4, 5].map((i) => prop('hook', METAL, spot(i))), ...keys.flatMap((k) => [k.key, k.ring, k.tag])],
        act(haste) { wind = 0; side ^= 1; scene.turned = !!side; keys.forEach((k, i) => send(k, i + 3 * side, (haste ? .05 : .13) * (side ? 2 - i : i), haste)); },
        run(dt) {
          for (left += dt; left >= STEP; left -= STEP) step();
          for (const k of keys) pose(k, left);
          at = follow + drift * left;
          return !!(wind || abs(gust) > 1e-4 || drift || keys.some((k) => k.fly || k.w.some(Boolean)));
        },
        // The camera looks up along the rail. On a stage it comes closer still and leaves the left of the wall to the words.
        frame(wide) {
          const t = (at + 1) / 2;
          Object.assign(cam, wide ? {at: [mix(-1.1, 1.5, t), mix(-3.9, -4.4, t), 0], yaw: mix(-.55, -.14, t), tilt: -.24, far: 24 + 1.5 * t, fov: 44.5, focus: [5 * at, -5, 1.4]}
            : {at: [1.8 * at, -7.3, 0], yaw: .58 * at, tilt: -.25, far: 26, fov: 50, focus: [5.4 * at, -4.5, 1.4]});
          pool[0] = 4.5 * at; pool[2] = wide ? 12.5 : 15; glow[0] = -.2 * at;
        },
        blow(v) { wind = v * .2; }, // -1 to 1
        // A stroke from a to b within dt seconds takes along every key it crosses. Were there any?
        brush: (a, b, dt) => keys.filter((k) => {
          const c = cos(k.a[0]), s = sin(k.a[0]), [m, n] = [a, b].map((q) => add(q, k.p, -1)).map(([x, y]) => [x * c + y * s, x * s - y * c]), rush = clamp((n[0] - m[0]) / dt / max(n[1], 3.5), -6, 6);
          if (k.fly || n[1] < 0 || n[1] > 9.5 || m[0] * n[0] > 0 && abs(n[0]) > .5 || rush * (rush - k.w[0]) <= 0) return false;
          k.w[0] += (rush - k.w[0]) * .7; k.w[2] += rush * .5;
          return true;
        }).length};
      scene.run(0); scene.frame(false);
      return scene;
    },
  };

  // --- Studio: one context, one film and one developing tray for all pictures
  const SHADOW = 2048, MOST = 96, flag = new URLSearchParams(location.search).get('gl');
  let gl, canvas, studio;
  // Asking a busy graphics card for anything holds up the page: give it the time
  function* finish(ms) {
    let ready = false;
    Motion.settled(gl, () => { ready = true; }, ms);
    do yield true; while (!ready);
  }
  // Opens in slices of a few milliseconds and yields true while the driver still compiles
  function* open() {
    if (!canvas) {
      canvas = doc.createElement('canvas');
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); studio = null; stats.state = 'lost'; });
      canvas.addEventListener('webglcontextrestored', () => start());
    }
    gl = canvas.getContext('webgl2', {antialias: false, depth: false, alpha: false, powerPreference: 'high-performance'});
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')) return null;
    yield;
    const wait = gl.getExtension('KHR_parallel_shader_compile'), crisp = gl.getExtension('EXT_texture_filter_anisotropic');
    const programs = [[SCREEN, BAKE], [VERTEX, HEAD + 'void main(){}'], [VERTEX, STUDIO], [SCREEN, LENS], [SCREEN, PRINT]].map((sources) => {
      const p = gl.createProgram();
      sources.forEach((source, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); });
      gl.linkProgram(p);
      return p;
    });
    if (!verts.length) yield* build();
    while (wait && !gl.isContextLost() && programs.some((p) => !gl.getProgramParameter(p, wait.COMPLETION_STATUS_KHR))) yield true;
    if (programs.some((p) => !gl.getProgramParameter(p, gl.LINK_STATUS))) { programs.forEach((p) => gl.getAttachedShaders(p)?.forEach((s) => { const l = gl.getShaderInfoLog(s); if (l) console.error(l); })); return null; }
    const units = {uTex: 0, uNum: 1, uScene: 2, uMirror: 3, uDepth: 4};
    const [bake, paper, stage, lens, print] = programs.map((p) => {
      const set = {}, calls = {[gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv'};
      gl.useProgram(p);
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const {name, type} = gl.getActiveUniform(p, i), key = name.replace('[0]', ''), at = gl.getUniformLocation(p, name);
        if (key in units) gl.uniform1i(at, units[key]);
        else set[key] = type === gl.FLOAT_MAT4 ? (v) => gl.uniformMatrix4fv(at, false, v) : type === gl.INT ? (v) => gl.uniform1i(at, v) : (v) => gl[calls[type]](at, v);
      }
      return (values) => { gl.useProgram(p); for (const k in values) set[k]?.(values[k]); };
    });
    yield;
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(faces), gl.STATIC_DRAW);
    yield;
    const store = new Float32Array(16 * MOST);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, store.byteLength, gl.DYNAMIC_DRAW);
    const from = (first) => { for (let i = 0; i < 4; i++) gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 64, first * 64 + i * 16); };
    for (let i = 3; i < 7; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
    from(0);

    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    function texture(unit, w, h, format, filter, mips, wrap = gl.CLAMP_TO_EDGE) {
      const t = gl.createTexture();
      bind(unit, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? floor(Math.log2(max(w, h))) + 1 : 1, format, w, h);
      for (const [k, v] of [[gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    const frame = (t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (t) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
    const buffer = (format, where, w, h, samples) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, r);
      return r;
    };
    const screen = () => gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_INT, 0);
    // Samples of a blur, spread like the seeds of a sunflower
    const seeds = (n, turn) => Array.from({length: n}, (_, i) => [(i + .5) / n, cos((i + turn) * 2.3999632), sin((i + turn) * 2.3999632)]);
    const shadows = (seek, sift, turn) => {
      const a = seeds(seek, turn), b = seeds(sift, turn);
      return {uSeek: seek, uSift: sift, uDisk: b.flatMap(([u, x, y], i) => { const [v, s, t] = a[i] || [0, 0, 0]; return [sqrt(u) * x, sqrt(u) * y, sqrt(v) * s, sqrt(v) * t]; })};
    };
    // Material grain
    const grain = texture(0, 1024, 1024, gl.RGBA8, gl.LINEAR, true, gl.MIRRORED_REPEAT), baking = frame(grain);
    if (crisp) gl.texParameterf(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    bind(0, null); gl.viewport(0, 0, 1024, 1024); bake({}); screen(); gl.deleteFramebuffer(baking);
    bind(0, grain); gl.generateMipmap(gl.TEXTURE_2D);
    yield* finish(150);
    // Numerals: 1 to 15 for the balls, then 1 to 8 for the tiles
    const sheet = doc.createElement('canvas'), pen = sheet.getContext('2d'), font = getComputedStyle(doc.documentElement).getPropertyValue('--font-display') || 'sans-serif';
    sheet.width = 1024; sheet.height = 384; pen.fillRect(0, 0, 1024, 384); pen.fillStyle = '#fff'; pen.textAlign = 'center';
    for (let i = 0; i < 24; i++) if (i !== 15) {
      const n = i < 15 ? i + 1 : i - 15, x = i % 8 * 128 + 64, y = floor(i / 8) * 128 + 64;
      pen.font = `700 ${n > 9 ? 88 : 104}px ${font}`; pen.fillText(n, x, y + (n > 9 ? 31 : 37));
      if (i < 15 && (n === 6 || n === 9)) pen.fillRect(x - 24, y + 45, 48, 8);
    }
    texture(1, 1024, 384, gl.R8, gl.LINEAR, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, sheet); gl.generateMipmap(gl.TEXTURE_2D);
    if (crisp) gl.texParameterf(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    yield;
    // Shadow map: read to find what casts, then once more for the penumbra
    const depth = texture(4, SHADOW, SHADOW, gl.DEPTH_COMPONENT24, gl.NEAREST);
    const shade = frame();
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); gl.drawBuffers([gl.NONE]);

    // Film, resolved picture, mirror and developing tray grow with the largest picture
    let W = 0, H = 0, film, flat, tray, mirror, old = [], turns = 0;
    function size(w, h) {
      if (w <= W && h <= H && w) return;
      old.forEach(([kind, o]) => gl['delete' + kind](o)); old = [];
      W = w && max(w, W); H = h && max(h, H); canvas.width = W || 1; canvas.height = H || 1;
      if (!w) return;
      const samples = min(4, gl.getParameter(gl.MAX_SAMPLES)), make = (unit, w, h, mips) => { const t = texture(unit, w, h, gl.RGBA16F, gl.LINEAR, mips); return {t, f: frame(t)}; };
      film = frame();
      const a = buffer(gl.RGBA16F, gl.COLOR_ATTACHMENT0, W, H, samples), b = buffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, W, H, samples);
      flat = make(2, W, H, true); tray = make(6, W, H); mirror = make(3, W >> 1, H >> 1, true);
      const c = buffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, W >> 1, H >> 1, 0);
      old = [['Framebuffer', film], ['Renderbuffer', a], ['Renderbuffer', b], ['Renderbuffer', c], ...[flat, tray, mirror].flatMap((x) => [['Texture', x.t], ['Framebuffer', x.f]])];
    }

    // One exposure, averaged with the ones before it. A frame in motion takes one or a few right on the canvas, a picture at rest develops in the tray.
    function expose(scene, L, w, h, {nth = 1, of = 1, skip = 0, sway = [0, 0, 0], grow = 1, rest = false} = {}) {
      size(w, h);
      const c = scene.cam, aspect = w / h * grow, wide = aspect > 1.73, poster = !wide && scene.poster;
      scene.frame?.(wide, sway[2]);
      const yaw = c.yaw + sway[0], tilt = c.tilt + sway[1], stand = c.wall ? ([x, y, z]) => [x, z, -y] : (v) => v, away = stand([sin(yaw) * cos(tilt), -cos(yaw) * cos(tilt), sin(tilt)]), focus = c.far - dot(add(c.focus, c.at, -1), away);
      const f = away.map((v) => -v), right = unit(cross(f, stand(UP))), up = cross(right, f), near = c.far * .25, far = c.far * 6;
      // The picture is composed for 8:5. A stage over the whole window shows more of the table and puts it to one side.
      const sy = tan(c.fov * PI / 360) * (poster ? min(1, POSTER / aspect) : cover(aspect)) * (wide ? scene.wide ?? 1.4 : 1), sx = sy * aspect, seed = skip + nth;
      const shift = wide ? scene.lens ?? .5 : 0, rise = poster ? max(0, aspect / POSTER - 1) : 0;
      c.view = [right, up, f, sx, sy, shift, rise];
      // Every exposure lies elsewhere within the pixel, a few of them around its centre
      const [px, py] = rest ? [seed * .7548776662 % 1, seed * .569840291 % 1] : [(nth - .5) / of, (nth * (of > 4 ? 2 : of - 1) % of + .5) / of];
      // Every exposure of a resting picture looks through another point of the aperture; the film blurs only what lies between them
      const open = rest ? 8 * c.blur * c.blur * focus * sy * sqrt(seed * .8191725134 % 1) : 0, turn = seed * .6710436067 * TAU, lx = open * cos(turn), ly = open * sin(turn), eye = add(add(add(c.at, away, c.far), right, lx), up, ly);
      const row = (axis, s, j) => [...axis.map((v, i) => v / s + f[i] * j), -dot(axis, eye) / s - dot(f, eye) * j], a = (far + near) / (far - near);
      const view = [row(right, sx, (2 * px - 1) / w + lx / focus / sx + shift), row(up, sy * grow, (2 * py - 1) / h + ly / focus / sy / grow - rise), [...f.map((v) => v * a), -dot(f, eye) * a - 2 * far * near / (far - near)], [...f, -dot(f, eye)]];
      const columns = (m) => [0, 1, 2, 3].flatMap((i) => m.map((r) => r[i])), VP = columns(view), mirrored = VP.map((v, i) => (i > 7 && i < 12 ? -v : v));
      // Lamps belong to the camera set-up, not to its sway
      const face = c.wall ? 0 : c.yaw, turned = ([x, y, z]) => unit([x * cos(face) - y * sin(face), x * sin(face) + y * cos(face), z]), lights = scene.lights || L.lights, dirs = lights.map((l) => turned(l[0])), sides = dirs.map((d) => unit(cross(UP, d)));
      const R = scene.reach, D = R * 1.7, mid = [...(scene.about || scene.pool).slice(0, 2), 2], axis = (d, s) => [...d.map((v) => v / s), -dot(d, mid) / s];
      const lamp = [axis(sides[0], R), axis(cross(dirs[0], sides[0]), R), axis(dirs[0], -D), [0, 0, 0, 1]], LVP = columns(lamp), LM = columns(lamp.map((r, i) => (i < 3 ? r.map((v, k) => v * .5 + (k === 3 ? .5 : 0)) : r)));
      // Props go into one instance buffer, grouped by layer and shape: solid, clear boards, clear pieces
      const matte = (p) => !L.marbles && p.kind === MARBLE, kind = (p) => (matte(p) ? PLAIN : p.kind), part = (p) => (L.one && p.hero ? ACCENT : p.role);
      const role = (p) => L.roles[part(p)], glass = (p) => kind(p) === MARBLE || (p.kind !== STAGE && p.kind !== BED && role(p)[6] > .5), layer = (p) => (glass(p) ? 1 + (p.blobs.length > 0) : 0);
      const blobs = [], high = [], groups = [];
      scene.props.forEach((p, i) => p.blobs.forEach(([x, y, z, r, type]) => {
        const ink = kind(p) === MARBLE ? L.marbles[p.data] : p.kind === BALL && p.data ? L.balls[(p.data - 1) % 8] : null, at = add(p.p, spin(p.q, [x, y, z]));
        // The heads of standing chess pieces only darken each other, not the board
        (p.kind || at[2] < 3 * r ? blobs : high).push([[...at, r], [...(ink ? hex(ink) : role(p).slice(0, 3)), i + 1 + (glass(p) ? .5 : matte(p) ? .25 : type)]]);
      }));
      const low = blobs.length;
      blobs.push(...high);
      let n = 0;
      for (const l of [0, 1, 2]) {
        const shapes = new Map();
        scene.props.forEach((p, i) => { if (layer(p) === l) shapes.set(p.shape, [...(shapes.get(p.shape) || []), [p, i]]); });
        for (const [shape, list] of [...shapes].reverse()) { // the floor comes last and is mostly hidden
          groups.push({shape, l, first: n, count: list.length, cast: list[0][0].cast && !l, ghost: list[0][0].ghost, stands: list[0][0].blobs.length});
          for (const [p, i] of list) store.set([...p.p, p.s, ...p.q, part(p), kind(p), p.data, i + 1, ...p.e], n++ * 16);
        }
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, store, 0, n * 16);
      const draw = (pick, light) => groups.filter(pick).forEach((g) => { light?.({uN: g.stands ? blobs.length : g.shape === 'floor' && !L.roles[scene.base][6] ? 0 : low}); from(g.first); gl.drawElementsInstanced(gl.TRIANGLES, mesh[g.shape][1], gl.UNSIGNED_INT, mesh[g.shape][0] * 4, g.count); });
      const into = (target, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); };
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0);
      into(shade, SHADOW, SHADOW); gl.cullFace(gl.FRONT); paper({uVP: LVP}); draw((g) => g.cast); gl.cullFace(gl.BACK);

      // In motion few samples do: they turn with every exposure, and the eye averages
      const [bokeh, seek, sift] = rest ? [48, 14, 24] : [24, 8, 12].map((v) => Math.ceil(v / sqrt(of))), phase = rest ? seed : (turns = turns % 64 + 1);
      const inks = scene.props.some((p) => kind(p) === MARBLE) ? L.marbles : L.balls;
      const pal = Array.from({length: 16}, (_, i) => hex(inks[i] || {12: L.ink, 13: L.red, 14: L.pale, 15: L.thread}[i] || '#000000'));
      const common = {uEye: eye, uLM: LM, uPx: [w, h, 1 / W, 1 / H], uLens: [focus, 1 / .6, phase, L.tint], uPool: [...scene.pool, L.pool], uSoft: [2.6 / (2 * R), D * L.soft / R, .02 / (2 * D), L.soft],
        uL: dirs.flat(), uT: sides.flat(), uS: lights.flatMap((l) => [l[1], l[2]]), uC: lights.flatMap((l) => l[3].map((v) => v * l[4])), uE: lights.flatMap((l) => l[3].map((v) => v * l[5])),
        uSky: L.sky.flat(), uBack: L.back.flatMap(hex), uPal: pal.flat(), uBase: [...L.roles[scene.base].slice(0, 3), L.halo], uTable: [...L.roles[GROUND].slice(0, 3), 0], uLine: [...hex(L.line[0]), L.line[1]],
        uGlint: scene.glint?.line || [0, 0, 1, 0], uBeam: [scene.glint?.at ?? -9], uGrow: [grow], uBlob: blobs.flatMap((b) => b[0]), uTint: blobs.flatMap((b) => b[1]), uA: L.roles.flatMap((r) => r.slice(0, 4)), uB: L.roles.flatMap((r) => r.slice(4)), ...shadows(seek, sift, phase)};
      if (scene.mirror) {
        bind(3, null); into(mirror.f, w >> 1, h >> 1); gl.cullFace(gl.FRONT); stage({...common, ...shadows(4, 6, phase), uVP: mirrored, uMirrored: [1], uN: 0}); draw((g) => g.stands); gl.cullFace(gl.BACK);
        bind(3, mirror.t); gl.generateMipmap(gl.TEXTURE_2D);
      }
      const resolve = () => {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, film); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat.f);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        bind(2, flat.t); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, film);
      };
      bind(2, null); into(film, w, h); stage({...common, uVP: VP, uMirrored: [0]});
      draw((g) => !g.l && !g.ghost, stage); resolve();
      for (const l of [1, 2]) if (groups.some((g) => g.l === l)) { draw((g) => g.l === l, stage); resolve(); }
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, rest ? tray.f : null);
      if (nth > 1) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / nth); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
      lens({uPx: common.uPx, uLens: [c.blur * c.blur * h / grow * (rest ? 1 : 2.4), grow, 0, 0], uSift: bokeh, uTap: seeds(bokeh, phase).flatMap(([u, x, y]) => [u * x, u * y, u, Math.log2(.26 * sqrt(u * 48 / bokeh))]), uGrade: [...L.grade, rest ? 0 : 1 / 255]}); screen(); gl.disable(gl.BLEND);
    }
    // Copies the frame, or with dark the print from the tray, into the canvas of a picture
    function copy(target, w, h, dark) {
      if (dark) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); bind(2, tray.t); print({uPx: [w, h, 1 / W, 1 / H]}); screen(); }
      target.drawImage(canvas, 0, H - h, w, h, 0, 0, target.canvas.width, target.canvas.height);
    }
    // Calls back as soon as the graphics card has finished everything so far, with the time it took
    function done(then) {
      const at = performance.now(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), {port1, port2} = new MessageChannel();
      port1.onmessage = () => {
        const ms = performance.now() - at;
        if (gl.isContextLost()) return;
        if (ms < 500 && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) port2.postMessage(0); else { gl.deleteSync(sync); port1.close(); then(ms); }
      };
      gl.flush(); port2.postMessage(0);
    }
    // Graphics cards build their pipelines with the first real picture: better now than in the middle of a throw
    const trial = SCENES.solitaer(); // glass and a mirror: the most of them
    for (const o of [{rest: true}, {rest: true, nth: 2}, {}, {of: 2, nth: 2}]) { expose(trial, LOOKS.classic, 64, 40, o); yield* finish(o.rest && !o.nth ? 500 : 50); }
    return {expose, copy, size, done};
  }
  // --- Stage: every picture on the page, and one loop that sleeps as soon as nothing moves
  const FINE = 16, DONE = FINE + 6; // exposures until a resting picture is developed, steps until it has faded in
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = {state: 'idle', frames: 0, shots: 0, quality: 1, tables: {}};
  const look = () => LOOKS[doc.body.dataset.look] || LOOKS.classic;
  const auto = () => flag !== 'still' && !calm.matches && !navigator.connection?.saveData;
  let raf = 0, last = 0, beat = .017, pace = 0, movers = 0, cue = 0, busy = false, pause = 0, steps = null, developing = null, wanted = [];
  const wake = () => { if (studio && !raf && !doc.hidden) { last = 0; raf = requestAnimationFrame(loop); } };

  function table(el) {
    const scene = SCENES[el.dataset.table](), {cam} = scene, canvas = doc.createElement('canvas'), pen = canvas.getContext('2d', {alpha: false});
    const button = el.querySelector('button'), label = button?.textContent, note = el.querySelector('[role=status]');
    const link = el.closest('a'), row = el.closest('.kiste-games'), card = el.closest('.kiste-game,.story-stage') || link || el;
    const coarse = matchMedia('(pointer: coarse)').matches, [sway, aim, walk, pull] = [0, 0, 0, 0].map(() => [0, 0, 0]), me = stats.tables[el.dataset.table] = {acts: 0, moving: false, turned: false, live: false, away: false, cost: Infinity}; // ms per exposure
    let w = 0, h = 0, grow = 1, speed = 0, age = 9, top = 0, seen = 0, grab = null, dragged = false, asked = false;
    canvas.setAttribute('aria-hidden', 'true');
    // Where they are in the picture right now, as shares of its box
    if (scene.corners) me.corners = () => cam.view && scene.corners.map((p) => {
      const [right, up, f, sx, sy, shift, rise] = cam.view, q = add(p, add(cam.at, f, -cam.far), -1), d = dot(q, f);
      return [(1 + dot(q, right) / sx / d + shift) / 2, (1 - dot(q, up) / sy / d + rise) / 2];
    });
    const expose = (a, b, more) => studio.expose(scene, look(), a, b, {sway, grow, ...more});
    const print = (a, b, dark, alpha = 1) => {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; alpha = 1; }
      pen.globalAlpha = alpha; studio.copy(pen, a, b, dark); pen.globalAlpha = 1;
    };
    const show = () => { if (!me.live) { el.append(canvas); me.live = true; direct(scene.wait); } };
    const t = {el, me, button, wait: scene.wait, shelf: row || el, near: false, seen: false, inside: false, busy: false, fresh: 0,
      get due() { return t.near && !t.busy && t.fresh < DONE; },
      measure() {
        // The picture of a stage may reach beyond its box, above and below (--bleed)
        const {clientWidth: x, clientHeight: box} = el, over = parseFloat(getComputedStyle(el).getPropertyValue('--bleed')) || 0, y = box + 2 * over, k = min(devicePixelRatio || 1, 3, sqrt((x > 1000 ? 2.4e6 : 1.15e6) / max(1, x * y))), a = max(2, round(x * k)), b = max(2, round(y * k));
        grow = y / max(1, box); canvas.style.cssText = over ? `top:${-over}px;height:${y}px` : '';
        if (a !== w || b !== h) { w = a; h = b; t.dress(); wake(); } // at once, or the old picture would be stretched until the page rests
      },
      play(flick, own) {
        if (!studio) { wanted.push(() => t.play(flick, own)); start(); return; }
        if (me.away) scene.enter(); else if (scene.act(flick) === false) return;
        Object.assign(me, {acts: me.acts + 1, moving: true, away: false, turned: !!scene.turned}); asked = own; age = 0; stats.quality = min(1, stats.quality * 1.1);
        if (note) note.textContent = '';
        if (button?.dataset.again) button.textContent = scene.turned ? button.dataset.again : label;
        if (calm.matches) { while (scene.run(1 / 60)); t.rest(); } // no motion: straight to the result
        wake();
      },
      rest() { me.moving = false; t.fresh = 0; if (note && asked) note.textContent = note.dataset.done.replace('{}', scene.values().join(', ')); },
      // Nobody counts the pixels of a flying die
      fast() { const k = stats.quality * min(1, 2.25 * el.clientWidth / w); return [max(2, round(w * k)), max(2, round(h * k))]; },
      // The shutter is open for half of the time. Whatever gets far meanwhile is exposed several times, as often as this graphics card can take it.
      shoot(dt, a, b) {
        const spare = min(beat, .017) * 550 * clamp(stats.quality * 4 - 3) * clamp(6 - 5 * pace / beat) / max(1, movers), cost = me.cost * (.2 + .4 * a * b / w / h);
        const of = clamp(min(Math.ceil(speed * dt * b / 12), floor(spare / cost)), 1, 5);
        const was = scene.props.map((p) => [p.p, p.q]), fov = 2 * tan(cam.fov * PI / 360) * cam.far;
        if (of > 1) scene.run(dt / 2);
        for (let nth = 1; nth <= of && me.moving; nth++) {
          if (!scene.run(of > 1 ? dt / 2 / of : dt)) t.rest();
          expose(a, b, {nth, of});
        }
        // The fastest thing, in heights of the picture per second. Turning counts as well.
        speed = max(...scene.props.map(({p, q}, i) => { const [x, r] = was[i]; return hypot(...add(p, x, -1)) + 6 * Math.acos(min(1, abs(dot(q, r) + q[3] * r[3]))); })) / fov / dt;
        stats.shots = max(stats.shots, of);
      },
      // One frame of motion; false when nothing moves any more
      frame(dt, now) {
        const run = me.moving;
        if (run && scene.blow) { scene.blow(now - seen < 99 && !calm.matches ? clamp((scrollY - top) / dt / 1300, -1, 1) : 0); top = scrollY; seen = now; }
        // The camera leans towards the pointer on a soft spring, and swings to one side and back with every action
        const swing = run ? (me.acts % 2 ? .06 : -.06) * sin(PI * clamp((age += dt) / 1.8)) ** 2 : 0;
        const lean = sway.map((v, i) => {
          const goal = aim[i] + walk[i] + [swing, abs(swing) * .4, 0][i];
          pull[i] += ((goal - v) * 70 - pull[i] * 15) * dt; sway[i] += pull[i] * dt;
          if (abs(goal - sway[i]) + abs(pull[i]) * .1 > 2e-4) return true;
          sway[i] = goal; pull[i] = 0;
        }).some(Boolean);
        t.busy = run || lean;
        if (!t.busy) return false;
        t.fresh = 0;
        const [a, b] = t.fast();
        if (run) t.shoot(dt, a, b); else expose(a, b);
        print(a, b); show();
        return true;
      },
      // At rest: soft shadows, lens blur and edges settle in the dark, then the finished print fades in. True once per print.
      develop() {
        if (developing !== t) { if (developing?.fresh < DONE) developing.fresh = 0; developing = t; t.fresh = 0; }
        const k = ++t.fresh - FINE;
        if (k <= 0) { expose(w, h, {nth: t.fresh, rest: true}); if (k < 0) return false; }
        if (me.live) print(w, h, true, 1 / (7 - k)); else { print(w, h, true); show(); t.fresh = DONE; }
        // Nobody has seen the dice yet: they wait outside of the picture and are thrown in
        if (t.fresh >= DONE && scene.hide && auto() && !me.acts && !me.away && !t.seen) { me.away = true; scene.hide(); t.fresh = 0; }
        return true;
      },
      dress() { // a new look is drawn at once: the page around it changes in the same moment (kiste.js)
        t.fresh = 0;
        if (!studio || !t.seen || !me.live) return;
        const [a, b] = t.fast();
        expose(a, b); print(a, b);
      },
    };

    card.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || calm.matches || !me.live) return;
      const b = el.getBoundingClientRect();
      aim[0] = (clamp((e.clientX - b.left) / b.width) - .5) * .17; aim[1] = (clamp((e.clientY - b.top) / b.height) - .5) * .10; wake();
    });
    card.addEventListener('pointerleave', () => { if (!coarse) { aim[0] = aim[1] = 0; wake(); } });
    // The scroll walks around the table: without a mouse always, with one while the stage is pinned (home.css), unless a frame is hard work. A pinned
    // stage stands still, so the next one tells how far. In the middle of the hold the camera is where the still was taken.
    // The lamp of a wide stage comes with the scroll on every machine that is quick enough.
    const drift = () => {
      if (!me.live || !t.seen) return;
      const next = getComputedStyle(card).position === 'sticky' && card.nextElementSibling, stroll = coarse || next, way = [0, 0, 0];
      if (auto() && (stroll || scene.lamp) && (coarse || me.cost < beat * 600)) {
        const hold = next ? parseFloat(getComputedStyle(next).marginTop) : 0, high = card.offsetHeight;
        const top = next ? next.getBoundingClientRect().top - hold - high : card.getBoundingClientRect().top, p = clamp((innerHeight - top) / (innerHeight + high + hold));
        if (stroll) { way[0] = (p - .5) * .62; way[1] = ((next ? .5 : .42) - p) * .32; }
        if (scene.lamp) way[2] = 1 - ease(p / .42);
      }
      if (way.every((v, i) => abs(walk[i] - v) < 1e-4)) return;
      Object.assign(walk, way); wake();
    };
    addEventListener('scroll', drift, {passive: true});
    // A jump brings the stage into view with the lamp where it belongs
    if (scene.lamp) t.enter = () => { drift(); if (sway[2] !== walk[2]) { sway[2] = walk[2]; t.dress(); } };
    if (scene.flick) {
      // Centimetres on the table per pixel
      const scale = () => 2 * cam.view[4] / el.clientHeight;
      const under = (x, y) => scene.props.some((p) => { // is there a die below the finger?
        if (p.kind !== DIE) return false;
        const d = add(p.p, cam.at, -1), side = d[0] * cos(cam.yaw) + d[1] * sin(cam.yaw), deep = d[1] * cos(cam.yaw) - d[0] * sin(cam.yaw), b = el.getBoundingClientRect();
        const k = scale() * (cam.far - d[2] * sin(cam.tilt) + deep * cos(cam.tilt));
        return hypot(x - b.left - b.width / 2 - side / k, y - b.top - b.height / 2 + (deep * sin(cam.tilt) + d[2] * cos(cam.tilt)) / k) < max(24, 2.4 / k);
      });
      el.classList.add('is-flick');
      el.addEventListener('pointerdown', (e) => { dragged = false; if (!e.button && e.isPrimary && me.live) grab = {id: e.pointerId, trail: [[e.clientX, e.clientY, e.timeStamp]]}; });
      addEventListener('pointermove', (e) => {
        if (grab?.id !== e.pointerId) return;
        grab.trail.push([e.clientX, e.clientY, e.timeStamp]);
        dragged ||= hypot(e.clientX - grab.trail[0][0], e.clientY - grab.trail[0][1]) > 8;
      });
      // A finger scrolls the page. Only a sideways flick throws, and in a row that scrolls sideways itself only a die held for a moment.
      el.addEventListener('touchmove', (e) => {
        if (!grab || !e.cancelable) return;
        const {clientX, clientY} = e.touches[0], [x, y, since] = grab.trail[0];
        grab.own ??= e.touches.length === 1 && (row && row.scrollWidth > row.clientWidth + 1 ? e.timeStamp - since > 160 && under(x, y) : abs(clientX - x) > abs(clientY - y));
        if (grab.own) e.preventDefault();
      }, {passive: false});
      addEventListener('pointerup', (e) => {
        if (grab?.id !== e.pointerId) return;
        const now = [e.clientX, e.clientY, e.timeStamp], from = grab.trail.find((p) => now[2] - p[2] < 110) || grab.trail.at(-1), k = scale() * cam.far / max(.016, (now[2] - from[2]) / 1000);
        grab = null;
        if (!dragged) return;
        setTimeout(() => { dragged = false; }, 60); // the click that ends the drag of a mouse belongs to it, the next tap does not
        const x = (now[0] - from[0]) * k, y = (from[1] - now[1]) * k / sin(cam.tilt);
        t.play([cos(cam.yaw) * x - sin(cam.yaw) * y, sin(cam.yaw) * x + cos(cam.yaw) * y, 0], true);
      });
      addEventListener('pointercancel', () => { grab = null; dragged = false; }); // the finger scrolls
      (link || el).addEventListener('dragstart', (e) => e.preventDefault());
      (link || el).addEventListener('click', (e) => { if (dragged) { e.preventDefault(); e.stopImmediatePropagation(); dragged = false; } }, true);
    }
    if (scene.brush) {
      // Mouse and finger push what they stroke across, and scrolling makes a draught
      const stir = () => { me.moving = true; wake(); };
      let hand = null;
      const under = (x, y) => { // the point between the keys
        const b = el.getBoundingClientRect(), [right, up, f, sx, sy, shift, rise] = cam.view, ray = add(add(f, right, (2 * (x - b.left) / b.width - 1 - shift) * sx), up, (1 - 2 * (y - b.top) / b.height + rise) * sy), eye = add(cam.at, f, -cam.far);
        return add(eye, ray, (cam.focus[2] - eye[2]) / ray[2]);
      };
      el.addEventListener('pointermove', (e) => {
        if (calm.matches || !me.live) return;
        const at = [e.clientX, e.clientY, e.timeStamp], dt = hand ? (at[2] - hand[2]) / 1000 : 0;
        if (dt > 0 && dt < .12 && scene.brush(under(...hand), under(...at), dt)) stir();
        if (dt || !hand) hand = at;
      });
      for (const type of ['pointerleave', 'pointercancel']) el.addEventListener(type, () => { hand = null; });
      addEventListener('scroll', () => { if (t.seen && me.live && !calm.matches && me.cost < beat * 600) stir(); }, {passive: true}); // not where a frame is hard work
      // The keys leave together with the fields of the format example next to them, and come back for the next export
      doc.addEventListener('conversionstage', (e) => { const back = e.detail === 'export'; if (t.seen && me.live && !!scene.turned === back) t.play(back); });
    }
    if (!link) el.addEventListener('click', () => t.play(null, true));
    return t;
  }

  const tables = arts.map(table);
  function loop(now) {
    raf = 0;
    if (!studio || doc.hidden) return;
    const dt = last ? min(.034, (now - last) / 1000) : 1 / 60;
    let moving = 0;
    for (const t of tables) if (t.seen && t.frame(dt, now)) moving++;
    movers = moving;
    if (moving && last) { // slower machines get fewer pixels while something moves, never at rest
      pace = mix(pace || dt, dt, .08);
      if (pace > max(.021, beat * 1.3) && stats.quality > .55) { stats.quality = max(.55, stats.quality * .85); pace = beat; }
    }
    const first = (test) => [developing, ...tables].find((t) => t && test(t)), next = first((t) => t.due && t.seen) || first((t) => t.due);
    // Fast graphics cards develop up to four exposures per frame. Slow ones get a break as long as the work before it, and none of this work during a throw. While the page scrolls, the stills do.
    if (next && !busy && now > pause && Motion.rests(120) && !(moving && next.me.cost > beat * 300)) {
      const {me} = next, most = moving ? 1 : clamp(floor(7 / me.cost), 1, 4);
      let n = 0, done = false;
      while (!done && n < most) { done = next.develop(); n++; }
      if (!done) {
        busy = true;
        studio.done((ms) => {
          busy = false; if (ms > 9) pause = performance.now() + ms;
          me.cost = min(me.cost * (next.fresh > n ? 1 : 1.2), max(1, ms - 2) / n); // the way there and back takes about two
        });
      }
    }
    stats.frames++; last = now;
    if (moving || next) raf = requestAnimationFrame(loop);
  }
  // Every table plays once when it comes into view, side by side one after the other. An empty tray goes first.
  const direct = (wait = 400) => { cue ||= setTimeout(() => {
    cue = 0;
    if (doc.hidden || !studio) return;
    const due = tables.filter((t) => t.inside && t.me.live && !t.me.acts && (auto() || t.me.away)), t = due.find((s) => s.me.away) || due[0];
    t?.play();
    if (due.length > 1) direct(1100);
  }, wait); };

  // Opens the studio in slices of a few milliseconds, so that the page never stutters
  function start() {
    if (studio || steps || stats.state === 'off') return;
    stats.state = 'compiling'; steps = open(); busy = false;
    // Meanwhile: how fast is this display? An iPhone that saves power draws 30 pictures a second.
    const ticks = [];
    requestAnimationFrame(function count(now) { ticks.push(now); if (steps) requestAnimationFrame(count); });
    setTimeout(function slice() {
      const until = performance.now() + 6;
      let step;
      do step = steps.next(); while (!step.done && !step.value && performance.now() < until);
      if (!step.done) { setTimeout(slice, step.value ? 16 : 0); return; }
      steps = null; studio = step.value;
      beat = (ticks.slice(1).map((v, i) => v - ticks[i]).sort((a, b) => a - b)[ticks.length >> 1] || 17) / 1000; // the median
      stats.state = studio ? 'live' : gl?.isContextLost() ? 'lost' : 'off';
      doc.dispatchEvent(new Event('tablesopen'));
      for (const t of tables) { if (t.button) t.button.hidden = stats.state === 'off'; t.measure(); t.fresh = 0; }
      if (!studio) return;
      for (const go of wanted.splice(0)) go();
      wake(); direct();
    });
  }
  if (flag === 'off' || !globalThis.WebGL2RenderingContext) { stats.state = 'off'; doc.dispatchEvent(new Event('tablesopen')); }
  else {
    const watch = (options, target, react) => {
      const o = new IntersectionObserver((list) => { for (const e of list) for (const t of tables) if (target(t) === e.target) react(t, e); wake(); }, options);
      for (const el of new Set(tables.map(target))) o.observe(el);
    };
    watch({rootMargin: '700px 0px'}, (t) => t.shelf, (t, e) => {
      t.near = e.isIntersecting;
      if (studio && !tables.some((o) => o.near)) { studio.size(0, 0); developing = null; } // far away: give the memory back
    });
    watch({}, (t) => t.el, (t, e) => { const came = e.isIntersecting && !t.seen; t.seen = e.isIntersecting; t.measure(); if (came) t.enter?.(); });
    watch({threshold: [.3, .6]}, (t) => t.el, (t, e) => { t.inside = e.intersectionRatio >= .6 || e.intersectionRect.height > innerHeight * .45; if (t.inside) direct(t.wait); });
    const size = new ResizeObserver(() => { for (const t of tables) t.measure(); });
    for (const el of arts) { size.observe(el); size.observe(el.parentElement); } // --bleed goes with the sheet around the box
    doc.addEventListener('visibilitychange', () => { wake(); direct(); });
    doc.addEventListener('lookchange', () => { for (const t of tables) t.dress(); pause = performance.now() + 700; wake(); }); // no other work during the change
    if (auto() || flag === 'still') start();
  }

  // The stills of the page come from the same engine: averages of several prints, as half floats lose light after some dozen exposures
  async function still(name, {w = 1200, h = 750, dress = 'classic', samples = FINE, from = 0} = {}) {
    if (!studio) await new Promise((done) => { wanted.push(done); start(); });
    const scene = SCENES[name](), out = doc.createElement('canvas');
    out.width = w; out.height = h;
    for (let k = 1; k <= samples; k++) studio.expose(scene, LOOKS[dress], w, h, {nth: k, skip: from, rest: true});
    studio.copy(out.getContext('2d'), w, h, true);
    return out;
  }
  // Throws the dice without a picture and counts the faces
  function odds(throws) {
    const scene = SCENES.wuerfel(), count = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < throws; i++) { scene.act(); while (scene.run(1 / 60)); for (const n of scene.values()) count[n - 1]++; }
    return count;
  }
  globalThis.Tables = Object.freeze({stats, still, odds});
})();
