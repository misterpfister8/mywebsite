/* Worker. Draws an alpine print as flat masks, one colour channel per layer. alps.js inks and lights them.
   Coordinates follow the 1440 x 650 prints; the seeds fix every ridge, tree and house. */
'use strict';
const EDGE = 96; // spare print on both sides for the camera
const FAR = 1440 + EDGE + 12;
const snow = '#f00', ice = '#0f0', shade = '#00f', deep = '#000';
const channel = ['#f00', '#0f0', '#00f'];
let c, k, seed;
const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const rnd = () => r() * 2 - 1;
// Extra detail must not move the seeded shapes that follow it.
const aside = (start, draw) => { const keep = seed; seed = start; draw(); seed = keep; };

let sheets;
function sheet(name, x0, y0, x1, y1) {
  const canvas = new OffscreenCanvas(Math.ceil((x1 - x0) * k), Math.ceil((y1 - y0) * k));
  // Thousands of small trees: painted on the graphics card, they hold up everything else on it, on a phone for a third of a second.
  const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  sheets[name] = {canvas, box: [x0, y0, canvas.width / k, canvas.height / k]};
  return ctx;
}
// Masks add up, so three layers share a sheet without cutting each other.
const mask = (ctx, i) => { c = ctx; c.globalCompositeOperation = 'lighter'; return channel[i]; };

function poly(fill, pts) { c.fillStyle = fill; c.beginPath(); for (const p of pts) c.lineTo(...p); c.closePath(); c.fill(); }
function line(color, w, ...pts) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); for (const p of pts) c.lineTo(...p); c.stroke(); }
function circle(x, y, a, f) { c.fillStyle = f; c.beginPath(); c.arc(x, y, a, 0, 7); c.fill(); }
function jag([x, y], [u, v], j = .17) {
  const d = Math.hypot(x - u, y - v);
  if (d < 2) return [[x, y]];
  const m = [(x + u) / 2 + rnd() * j * d * .54, (y + v) / 2 + rnd() * j * d];
  return jag([x, y], m, j).concat(jag(m, [u, v], j));
}
const rough = (pts, j) => pts.slice(1).flatMap((p, i) => jag(pts[i], p, j));
function rock(f, pts, j = .12) { poly(f, pts.flatMap((p, i) => jag(p, pts[(i + 1) % pts.length], j))); }
// Continue a contour past the print with its own seed, so nothing ends inside the picture.
function beyond(pts) {
  const out = [], a = pts[0], z = pts.at(-1);
  if (a[0] > -EDGE) out.push([[-EDGE - 12, a[1] + (a[0] > 20 ? a[0] * .13 : 12)], [a[0] + 2, a[1]]]);
  if (z[0] >= 1420 && z[0] < FAR) out.push([[z[0] - 2, z[1]], [FAR, z[1] - 18]]);
  return out;
}
const body = (f, path, end) => poly(f, [...path, end, [end[0], 720], [path[0][0], 720]]);
function ridge(f, pts, j = .09) {
  poly(f, [...rough(pts, j), pts.at(-1), [1500, 700], [-50, 700]]);
  aside(91, () => beyond(pts).forEach(p => body(f, rough(p, j), p[1])));
}
function pine(x, y, h, f) {
  const w = h * (.1 + .11 * r());
  // A tapering stem; a constant line would leave a blunt tip.
  poly(f, [[x - h * .0125, y], [x - h * .009, y - h * .5], [x, y - h * 1.015], [x + h * .009, y - h * .5], [x + h * .0125, y]]);
  const pts = [[x, y - h]];
  for (const side of [1, -1]) {
    const a = [];
    for (let i = 1; i < 19; i++) {
      const t = i / 20, b = y - h + t * h * .92;
      a.push([x + side * w * t * (.56 + r() * .6), b], [x + side * w * t * (.14 + r() * .37), b - h * .045]);
    }
    pts.push(...(side > 0 ? a : a.reverse()));
  }
  poly(f, pts);
}
function forest(f, pts, h) {
  const a = pts[0], z = pts.at(-1), shore = Math.abs(a[0] - z[0]) < 40;
  const grow = (p, end) => {
    const path = rough(p, .045);
    if (end) poly(f, [...path, p.at(-1), ...end]); else body(f, path, p.at(-1));
    for (const [x, y] of path) if (r() < .52) pine(x, y + 3, h * (.25 + r() ** 3), f);
  };
  grow(pts, shore && []);
  aside(57, () => {
    if (!shore) beyond(pts).forEach(p => grow(p));
    // A headland keeps its own waterline: it leaves the print, or runs out into the lake.
    else if (a[0] > 720) grow([[a[0] - 2, a[1]], [FAR, a[1] - 26]], [[FAR, z[1] + 12], [z[0] - 2, z[1]]]);
    else grow([a[0] < 20 ? [-EDGE - 12, a[1] + 8] : [a[0] - 176, z[1] - 6], [a[0] + 2, a[1]]], [[z[0] + 2, z[1]], a[0] < 20 ? [-EDGE - 12, z[1] + 14] : [a[0] - 60, z[1] + 5]]);
  });
}
// Paint in one channel, then clear another one below the same shapes.
function covering(paint, clear) {
  const start = seed;
  paint(mask(c, 0));
  seed = start;
  c.globalCompositeOperation = 'multiply';
  paint(clear);
}
// Tall trees past both edges of the print.
const flank = (f, start, y, right, left) => aside(start, () => {
  for (let x = 1452; x < FAR; x += 9 + r() * 22) pine(x, y, right * (.35 + r() * .7), f);
  for (let x = -10; x > -EDGE - 12; x -= 11 + r() * 26) pine(x, y, left * (.35 + r() * .7), f);
});
const burn = n => { while (n--) r(); };
const outline = [[-380, 354], [-233, 248], [-216, 213], [-170, 194], [-139, 142], [-104, 127], [-85, 96], [-65, 92], [-42, 38], [-5, 0], [13, 8], [25, 38], [59, 79], [81, 128], [125, 156], [146, 193], [173, 196], [200, 232], [267, 250], [349, 340], [365, 450], [-380, 450]];
// Four tones per summit, plus its silhouette in a mask channel.
function peaks(tones, [cover, i], list) {
  for (const [x, y, s] of list) {
    const shape = new Path2D();
    outline.slice(1).forEach((p, n) => jag(outline[n], p, .108).forEach(q => shape.lineTo(...q)));
    shape.closePath();
    const f = mask(cover, i);
    for (const ctx of [cover, tones]) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); }
    cover.fillStyle = f; cover.fill(shape);
    c = tones; c.clip(shape);
    c.fillStyle = ice; c.fillRect(-400, -20, 800, 520);
    for (let n = 0; n < 70; n++) {
      const x = r() * 315, y = x * 1.04 + rnd() * 55;
      rock(r() < .4 ? deep : shade, [[x, y], [x + 35 + r() * 80, y + 130], [x - 20, y + 80], [x - r() * 54, y - 37]]);
    }
    rock(shade, [[-20, -28], [20, 15], [28, 107], [88, 215], [-37, 172], [-140, 308], [-125, 80]]);
    for (let n = 0; n < 90; n++) {
      const x = rnd() * 245, y = r() * 280 + 40;
      rock(r() < .55 ? shade : deep, [[x, y], [x + rnd() * 61, y + r() * 139], [x - 33, y + 85], [x - 20, y + 30]]);
    }
    rock(snow, [[-400, 295], [-65, -25], [7, -6], [-27, 70], [-25, 93], [-62, 112], [-76, 157], [-148, 184], [-179, 231], [-305, 296]], .085);
    for (let n = 0; n < 85; n++) {
      const x = -r() * 281, y = -x * .85 + r() * 90 - 6;
      rock(r() < .48 ? shade : snow, [[x, y], [x - r() * 25, y + 42], [x - 82, y + 82], [x - 24, y + 21]], .15);
    }
    for (let n = 0; n < 110; n++) {
      const x = rnd() * 270, y = r() * 355;
      rock(x < 0 ? snow : ice, [[x, y], [x + 13, y + 20], [x - 2, y + 14], [x - 48 * r(), y + r() * 55]], .15);
    }
    for (let n = 0; n < 35; n++) {
      const x = r() * 80, y = x * 1.58 + rnd() * 30;
      rock(ice, [[x, y], [x + 30, y + 70], [x, y + 32], [x - 13, y - 29]]);
    }
    cover.restore(); tones.restore();
  }
}
function stars(f, n, depth, bright = 1) {
  aside(4711, () => { for (let i = 0; i < n; i++) { const x = r() * (1440 + 2 * EDGE) - EDGE, y = r() * depth; c.globalAlpha = .35 + .65 * r(); circle(x, y, r() ** 5 * 1.64 * bright + .3, f); } c.globalAlpha = 1; });
}
function clouds(f, list, n, flat, spread, alpha) {
  c.globalAlpha = alpha;
  for (const [x, y, w] of list) for (let i = 0; i < n; i++) {
    const X = x + rnd() * w * .38, Y = y + rnd() * flat, a = r() * w * spread;
    poly(f, [[X - a, Y], [X - a * .25, Y - r() * (flat > 8 ? 5 : 4)], [X + a, Y], [X, Y + r() * 2]]);
  }
  c.globalAlpha = 1;
}

/* Buildings are painted four times with the same seed: day, night, silhouette, lights. */
const palettes = {
  day: {ink: '#132d37', wood: '#913e29', wall: '#fff0ce', side: '#bf997f', roof: '#c85331', church: '#b9a28d', gold: '#ffac44', snow: '#fffcf2', tower: '#ffe6ad', towerSide: '#a46757', spire: '#b43d26', spireLit: '#ff6b31', pole: '#311e30'},
  night: {ink: '#071526', wood: '#3c2a3a', wall: '#60657a', side: '#353a54', roof: '#553647', church: '#434459', gold: '#ffd078', snow: '#c2daef', tower: '#8a6587', towerSide: '#483653', spire: '#321f42', spireLit: '#893b59', pole: '#311e30'},
};
function town(name, x0, y0, x1, y1, groups = 1) {
  const h = Math.ceil((y1 - y0) * k) / k, ctx = sheet(name, x0, y0, x1, y0 + h * 4 * groups);
  return (g, draw) => {
    const start = seed;
    ['day', 'night', 'cover', 'light'].forEach((pass, i) => {
      seed = start;
      c = ctx;
      c.save();
      c.translate(0, h * (g * 4 + i));
      c.beginPath(); c.rect(x0, y0, x1 - x0, h); c.clip();
      // Silhouette: every colour is white. Lights: buildings are black, windows carry coverage and a switch-on time.
      const flat = pass === 'cover' ? '#fff' : '#000';
      draw(palettes[pass] || new Proxy({}, {get: () => flat}), pass);
      c.restore();
    });
  };
}
function pane(x, y, w, h, pass, p) {
  if (pass === 'light') aside(Math.round(Math.abs(x * 7919 + y * 104729 + seed)) % 2147483646 + 1, () => {
    r();
    if (r() > .85) return;
    const on = Math.round(40 + r() * 200);
    c.fillStyle = 'rgb(0,' + on + ',0)'; c.fillRect(x - w * .3, y - h * .3, w * 1.6, h * 1.6);
    c.fillStyle = 'rgb(255,' + on + ',0)'; c.fillRect(x, y, w, h);
  });
  else { c.fillStyle = p.ink; c.fillRect(x, y, w, h); }
}
function house(x, y, s, p, pass, church = false, roof = p.roof) {
  c.save(); c.translate(x, y); c.scale(s, s);
  if (pass === 'light') {
    c.globalCompositeOperation = 'lighter';
    const glow = c.createRadialGradient(7, -8, 1, 7, -8, 28);
    glow.addColorStop(0, '#000055'); glow.addColorStop(1, '#000000');
    c.fillStyle = glow; c.fillRect(-30, -45, 80, 80);
  } else {
    c.fillStyle = p.wall; c.fillRect(-13, -18, 31, 19);
    poly(p.side, [[0, -19], [18, -18], [18, 1], [0, 1]]);
    poly(p.wall, [[-13, -17], [-6, -26], [1, -17]]);
    poly(p.wood, [[-16, -16], [-6, -27], [13, -27], [22, -16], [0, -16], [-6, -24]]);
    poly(roof, [[-17, -17], [-6, -29], [13, -29], [23, -17], [1, -17], [-6, -26]]);
    c.fillStyle = p.ink; c.fillRect(-9, -7, 5, 8);
  }
  for (const i of [-11, -5, 3, 8, 13]) for (const j of [-14, -7]) {
    if (i < 0 && j === -7) continue;
    pane(i, j, 2.8, 4, pass, p);
  }
  if (pass !== 'light') {
    if (church) {
      c.fillStyle = p.wall; c.fillRect(-17, -42, 10, 42); c.fillStyle = p.church; c.fillRect(-7, -42, 6, 42);
      poly(p.ink, [[-20, -40], [-10, -74], [1, -40]]);
      line(p.ink, 1, [-10, -80], [-10, -71]); line(p.ink, 1, [-13, -77], [-7, -77]);
      circle(-12, -34, 3, p.ink); circle(-12, -34, 2, p.gold); line(p.ink, .55, [-12, -36], [-12, -34], [-10, -34]);
    } else {
      c.fillStyle = p.wood; c.fillRect(8, -34, 4, 9);
      c.fillStyle = roof; c.fillRect(7, -35, 6, 2);
    }
  }
  c.restore();
}

/* Shared opening of the viaduct, lake and pass prints. */
function opening(a, b, starCount = 440) {
  seed = 523;
  stars(mask(a, 0), starCount, 400);
  clouds(mask(a, 1), [[740, 183, 230], [869, 197, 100], [1010, 119, 125], [1200, 190, 295], [1350, 91, 240], [613, 326, 310], [865, 239, 320]], 24, 7, .57, .5);
  const f = mask(a, 2);
  for (const [x, y, w] of [[757, 135, 11], [790, 113, 7], [800, 147, 6], [1290, 218, 6], [1330, 199, 10]]) {
    c.save(); c.translate(x, y); c.rotate(rnd() * .32);
    poly(f, [[-w, -w * .4], [-w * .35, -w * .33], [0, 0], [w * .5, -w * .56], [w, -w * .59], [w * .45, -w * .4], [0, w * .24], [-w * .45, -w * .22]]);
    c.restore();
  }
  ridge(mask(b, 0), [[-10, 550], [425, 474], [570, 398], [625, 410], [720, 352], [771, 362], [925, 250], [1110, 340], [1360, 223], [1460, 240]]);
  ridge(mask(b, 1), [[-10, 549], [485, 482], [676, 379], [746, 402], [840, 316], [870, 332], [948, 288], [1140, 368], [1300, 241], [1350, 270], [1450, 171]]);
  // The original prints end in blank paper on the left. The open panorama needs a horizon there.
  aside(2024, () => {
    ridge(mask(b, 0), [[-120, 262], [18, 318], [120, 276], [236, 352], [330, 330], [452, 436], [560, 500]]);
    ridge(mask(b, 1), [[-120, 352], [-30, 330], [96, 392], [190, 366], [318, 446], [420, 480], [520, 530]]);
  });
}
// Summits for the blank half, painted behind the seeded ones.
const west = (tones, cover, list) => aside(1848, () => peaks(tones, cover, list));
const full = (name, y0, y1) => sheet(name, -EDGE, y0, 1440 + EDGE, y1);
function glints(sea, n, x0, w, y0, kind, size) {
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * w, y = y0 + r() * 231;
    c.fillStyle = mask(sea, kind(x)); c.fillRect(x, y, ...size());
  }
}

const scenes = {
  flight() {
    const a = full('a', 0, 380), b = full('b', -40, 520), d = full('d', 110, 580), e = full('e', 220, 690);
    const tones = full('tones', 76, 520), sea = full('sea', 418, 680);
    stars(mask(a, 0), 1050, 363);
    clouds(mask(a, 1), [[689, 174, 253], [919, 127, 169], [1308, 87, 300], [1359, 125, 242], [736, 264, 303], [1005, 272, 184]], 25, 9, .58, .5);
    ridge(mask(a, 2), [[0, 330], [621, 140], [720, 241], [807, 220], [920, 264], [1180, 202], [1450, 98]]);
    peaks(tones, [b, 0], [[757, 236, .7], [1132, 173, .91], [1314, 86, 1.07], [1451, 109, .87]]);
    forest(mask(b, 1), [[0, 12], [509, 86], [757, 262], [881, 358], [1135, 310], [1343, 228], [1490, 149]], 18);
    forest(mask(b, 2), [[690, 429], [944, 386], [1040, 362], [1155, 329], [1300, 320], [1450, 167]], 22);
    forest(mask(d, 0), [[0, 142], [598, 216], [681, 264], [779, 338], [958, 391], [1013, 417]], 22);
    ridge(mask(d, 1), [[1020, 418], [1116, 389], [1237, 361], [1363, 349], [1450, 272]], .045);
    town('town', 880, 236, 1440 + EDGE, 516)(0, (p, pass) => {
      const tree = (x, y, h) => pine(x, y, h, p.ink);
      // The hill under the houses must not reach into the boats' part of the sheet.
      c.save(); c.beginPath(); c.rect(0, 0, 1600, 440); c.clip();
      for (let i = 0; i < 65; i++) {
        const x = 1070 + r() * 380, y = 414 - (x - 1070) * .17 - r() * 21;
        if (i % 4 === 1) tree(x, y, 22 + r() * 44); else house(x, y, .46 + r() * .5, p, pass);
      }
      for (let x = 1080; x < 1460; x += 17) house(x + r() * 6, 414, .5 + r() * .5, p, pass);
      forest(p.ink, [[1040, 423], [1150, 409], [1266, 368], [1440, 418]], 8);
      const tower = (x, y, w, h) => {
        c.fillStyle = p.tower; c.fillRect(x - w / 2, y - h, w, h);
        c.fillStyle = p.towerSide; c.fillRect(x, y - h, w * .5, h);
        for (let j = 1; j < 5; j++) for (const dx of [-.25, .17]) pane(x + w * dx, y - j * h / 5, Math.max(2, w * .1), h * .08, pass, p);
        poly(p.spire, [[x - w * .67, y - h], [x, y - h - w * 1.54], [x + w * .67, y - h]]);
        poly(p.spireLit, [[x - w * .67, y - h], [x, y - h - w * 1.54], [x - w * .06, y - h]]);
        line(p.pole, 1.4, [x, y - h - w * 1.5], [x, y - h - w * 1.9]);
      };
      house(1251, 394, 2.6, p, pass);
      tower(1223, 387, 35, 91); tower(1283, 389, 24, 73); tower(1191, 395, 19, 51);
      for (let x = 1243; x < 1440; x += 24) house(x + r() * 6, 412, .78 + r() * .46, p, pass);
      for (let x = 1333; x < 1440; x += 14) tree(x, 418, 27 + r() * 96);
      aside(77, () => { for (let x = 1446; x < FAR; x += 11) tree(x, 418, 40 + r() * 70); });
      c.restore();
      // Sailing boats share the sheet; the shader floats them on the nearer water.
      const sail = color => pass === 'cover' ? '#fff' : pass === 'light' ? '#000' : color;
      aside(13, () => { for (let n = 0; n < 3; n++) {
        const x = 903 + 105 * n, y = 486 + rnd() * 12, b = 6 + 5 * r();
        poly(p.ink, [[x - b, y], [x + b, y], [x + b * .72, y + 2], [x - b * .65, y + 2]]);
        poly(sail('#fffcd7'), [[x, y - b * 2.4], [x - b * .7, y - 2], [x, y - 2]]);
        poly(sail(n % 2 ? '#fa5420' : '#ffefbe'), [[x + 1, y - b * 1.8], [x + b * .69, y - 2], [x + 1, y - 2]]);
      } });
    });
    burn(232);
    glints(sea, 1900, 540, 905, 421, x => Math.abs(x - 864) < 18 + r() * 100 ? 2 : r() < .5 ? 0 : 1, () => [r() ** 3 * 74 + 3, .65 + r() ** 2 * 2]);
    aside(31, () => { for (const [n, x, w] of [[1100, -EDGE, 600], [190, 1440, EDGE]]) glints(sea, n, x, w, 421, () => r() < .5 ? 0 : 1, () => [r() ** 3 * 74 + 3, .65 + r() ** 2 * 2]); });
    forest(mask(d, 2), [[0, 238], [489, 367], [659, 365], [820, 457], [0, 567]], 45);
    forest(mask(e, 0), [[1450, 405], [1240, 491], [1163, 529], [1450, 571]], 27);
    burn(6);
    forest(mask(e, 1), [[-10, 606], [460, 613], [675, 488], [858, 571], [1030, 602], [1232, 515], [1460, 433]], 35);
    const near = mask(e, 2);
    forest(near, [[-10, 565], [452, 665], [743, 553], [932, 622], [1169, 570], [1448, 480]], 51);
    for (const [x, h] of [[1440, 415], [1393, 344], [1324, 235], [1362, 210], [625, 183], [715, 245], [752, 191], [57, 128], [7, 207]]) pine(x, 647, h, near);
    flank(near, 5, 660, 470, 250);
  },

  rail() {
    const a = full('a', 0, 400), b = full('b', 60, 720), d = full('d', 220, 720), e = full('e', 200, 720), tones = full('tones', 55, 560);
    opening(a, b);
    west(tones, [b, 2], [[292, 268, .58], [66, 176, .82]]);
    peaks(tones, [b, 2], [[790, 288, .49], [1432, 172, .86], [1103, 65, 1.06]]);
    ridge(mask(d, 0), [[-10, 600], [560, 480], [677, 435], [733, 448], [899, 367], [973, 378], [1103, 312], [1200, 360], [1450, 238]], .085);
    forest(mask(d, 1), [[520, 545], [731, 480], [849, 506], [1030, 427], [1118, 449], [1310, 342], [1450, 330]], 15);
    forest(mask(d, 2), [[785, 648], [968, 546], [1120, 529], [1374, 404], [1450, 355]], 31);
    aside(1291, () => {
      ridge(mask(d, 0), [[-120, 346], [40, 402], [176, 438], [322, 520], [440, 566], [560, 610]], .085);
      forest(mask(d, 1), [[-120, 432], [66, 470], [214, 540], [372, 586], [470, 640]], 17);
      forest(mask(d, 2), [[-120, 512], [58, 548], [196, 604], [300, 650]], 28);
    });
    const edge = mask(e, 1);
    for (let x = 590; x < FAR; x += 103) line(edge, 1, [x + 13, 647], [x + 10, 565], [x + 13, 553], [x + 20, 542], [x + 29, 534]);
    const wall = mask(e, 0);
    c.fillStyle = wall; c.fillRect(590, 504, 970, 12);
    for (let x = 590; x < FAR; x += 103) {
      c.beginPath(); c.moveTo(x, 510); c.lineTo(x, 660); c.lineTo(x + 14, 660); c.lineTo(x + 11, 570); c.arc(x + 52, 570, 41, Math.PI, 2 * Math.PI);
      c.lineTo(x + 90, 660); c.lineTo(x + 103, 660); c.lineTo(x + 103, 510); c.fill();
    }
    for (let x = 642; x < FAR; x += 134) {
      c.fillStyle = wall; c.fillRect(x, 448, 2, 60); c.fillRect(x - 6, 452, 15, 1.5);
      line(wall, 1, [x, 467], [x + 8, 453]);
      line(wall, .8, [x, 451], [x + 48, 455], [x + 86, 455], [x + 134, 451]);
      line(wall, .8, [x, 460], [x + 134, 460]);
      for (let i = 0; i < 4; i++) c.fillRect(x + i * 33, 455, .6, 5);
    }
    c.fillStyle = wall;
    for (let x = 600; x < FAR; x += 5) c.fillRect(x, 497, 1, 9);
    c.fillRect(610, 497, 950, 1.3);
    covering(f => forest(f, [[-5, 628], [360, 598], [490, 543], [594, 490], [680, 498], [740, 523], [840, 622], [950, 656]], 23), '#f0f');
    const near = mask(e, 2);
    forest(near, [[-10, 541], [102, 576], [253, 602], [444, 646], [630, 592], [722, 569], [820, 646], [968, 669], [1180, 640], [1318, 515], [1450, 448]], 45);
    for (const [x, y, h] of [[1418, 515, 210], [1377, 508, 131], [1323, 535, 79], [1283, 583, 112], [1266, 602, 89], [1238, 639, 115], [49, 574, 108], [86, 593, 71], [123, 607, 55], [735, 588, 75], [694, 578, 90], [643, 564, 65], [671, 564, 45], [771, 621, 69]]) pine(x, y, h, near);
    flank(near, 8, 540, 230, 120);
  },

  lake() {
    const a = full('a', 0, 400), b = full('b', 60, 520), d = full('d', 180, 470), e = full('e', 280, 720), f = full('f', 200, 720);
    const tones = full('tones', 90, 520), sea = full('sea', 430, 690);
    opening(a, b);
    west(tones, [b, 2], [[356, 292, .44], [108, 196, .7], [-86, 236, .72]]);
    peaks(tones, [b, 2], [[865, 174, .8], [1248, 103, 1.08], [1435, 211, .64]]);
    forest(mask(d, 0), [[350, 534], [600, 364], [828, 305], [1008, 388], [1100, 383], [1330, 260], [1450, 237]], 11);
    forest(mask(d, 1), [[837, 433], [1157, 361], [1361, 301], [1450, 265]], 15);
    forest(mask(d, 2), [[1030, 440], [1154, 405], [1392, 317], [1450, 281]], 28);
    aside(1291, () => {
      forest(mask(d, 0), [[-120, 300], [32, 334], [150, 372], [286, 402], [392, 440]], 13);
      forest(mask(d, 1), [[-120, 362], [20, 378], [130, 412], [232, 440]], 18);
    });
    ridge(mask(e, 0), [[1050, 432], [1113, 405], [1295, 367], [1450, 335]], .04);
    town('town', 1060, 280, 1440 + EDGE, 440)(0, (p, pass) => {
      for (let i = 0; i < 50; i++) {
        const x = 1105 + r() * 345, y = 409 - (x - 1105) * .19 + r() * 14;
        if (i % 3) pine(x, y, 15 + r() * 38, p.ink); else house(x, y, r() * .51 + .54, p, pass);
      }
      house(1254, 392, 1.23, p, pass, true);
      for (let x = 1104; x < 1450; x += 18) house(x + r() * 8, 415 + r() * 13, .44 + r() * .42, p, pass);
      for (let i = 0; i < 15; i++) pine(1290 + r() * 170, 434, 46 + r() * 68, p.ink);
      aside(77, () => { for (let x = 1455; x < FAR; x += 9) pine(x, 434, 40 + r() * 60, p.ink); });
    });
    burn(221);
    glints(sea, 1650, 420, 1040, 431, () => r() < .4 ? 0 : 1, () => [3 + 43 * r() ** 4, r() ** 3 * 1.4 + .25]);
    aside(31, () => { for (const [n, x, w] of [[900, -EDGE, 500 + EDGE], [150, 1440, EDGE]]) glints(sea, n, x, w, 431, () => r() < .4 ? 0 : 1, () => [3 + 43 * r() ** 4, r() ** 3 * 1.4 + .25]); });
    for (let i = 0; i < 230; i++) {
      const t = r(), x = 1026 + rnd() * (28 + t * 123);
      c.fillStyle = mask(sea, 2); c.fillRect(x, 431 + t * 200, 3 + 28 * r(), .4 + r() * 1.35);
    }
    forest(mask(e, 1), [[230, 475], [692, 405], [797, 466], [878, 487], [240, 518]], 19);
    forest(mask(e, 2), [[-12, 560], [197, 634], [444, 604], [576, 547], [706, 529], [923, 629], [1141, 650], [1450, 483]], 36);
    nearPines(mask(f, 0));
  },

  pass() {
    const a = full('a', 0, 400), b = full('b', 60, 600), d = full('d', 180, 720), e = full('e', 330, 720), f = full('f', 20, 640), g = full('g', 200, 720);
    const tones = full('tones', 85, 600);
    opening(a, b);
    west(tones, [b, 2], [[404, 262, .52], [134, 158, .84], [-92, 214, .7]]);
    peaks(tones, [b, 2], [[843, 184, .74], [1182, 95, 1.01], [1428, 139, .9]]);
    ridge(mask(d, 0), [[430, 523], [676, 363], [941, 427], [1152, 325], [1244, 337], [1450, 213]]);
    forest(mask(d, 1), [[301, 511], [713, 492], [1012, 416], [1194, 435], [1450, 296]], 36);
    ridge(mask(d, 2), [[516, 538], [813, 480], [988, 505], [1223, 421], [1450, 393]], .033);
    aside(1291, () => {
      ridge(mask(d, 0), [[-120, 368], [28, 420], [190, 446], [330, 512], [470, 556]]);
      forest(mask(d, 1), [[-120, 430], [70, 470], [222, 498], [360, 540], [452, 580]], 30);
    });
    forest(mask(e, 0), [[431, 503], [685, 418], [844, 492], [1012, 526], [1189, 539], [1450, 422]], 54);
    ridge(mask(e, 1), [[290, 567], [771, 480], [989, 554], [1230, 461], [1450, 423]], .027);
    const village = town('town', 760, 380, 1440 + EDGE, 620, 2);
    village(0, (p, pass) => {
      for (let i = 0; i < 65; i++) {
        const x = 1000 + r() * 374, y = 554 - (x - 1000) * .26 + r() * 18;
        if (i % 2) pine(x, y, 32 + r() * 50, p.ink); else house(x, y, .63 + r() * .6, p, pass, false, p.snow);
      }
      house(1150, 524, 1.55, p, pass, true, p.snow);
    });
    ridge(mask(e, 2), [[345, 590], [718, 503], [1027, 566], [1240, 506], [1450, 486]], .02);
    village(1, (p, pass) => {
      for (let i = 0; i < 29; i++) {
        const x = 788 + r() * 620, y = 549 - (x - 1040) * .07 + r() * 33;
        if (i % 3) pine(x, y, 36 + r() * 60, p.ink); else house(x, y, 1 + r() * .56, p, pass, false, p.snow);
      }
      house(1272, 549, 2, p, pass, false, p.snow);
    });
    ridge(mask(f, 0), [[465, 605], [802, 560], [906, 589], [1097, 568], [1260, 546], [1450, 562]], .023);
    // Two parallel cables, with a tower in the distance.
    const ink = mask(f, 1), slope = (x, y0, y1) => y0 + (y1 - y0) * (x - 620) / 820;
    for (const [w, y0, y1] of [[2.7, 418, 77], [1, 411, 70], [1.3, 422, 129]]) line(ink, w, [620, y0], [FAR, slope(FAR, y0, y1)]);
    line(ink, 4, [793, 340], [786, 461]); line(ink, 2.4, [783, 344], [811, 357]);
    line(ink, 3, [793, 350], [805, 353], [798, 378], [793, 350]);
    forest(mask(g, 0), [[-12, 560], [197, 634], [444, 604], [576, 547], [706, 529], [923, 629], [1141, 650], [1450, 483]], 36);
    nearPines(mask(g, 1));
  },

  valley() {
    const a = full('a', 0, 480), b = full('b', 0, 720), d = full('d', 250, 720), tones = full('tones', 55, 640);
    stars(mask(a, 0), 800, 401, 1.1);
    clouds(mask(a, 1), [], 0, 0, 0, 1);
    c.globalAlpha = .5;
    for (let i = 0; i < 82; i++) {
      const x = r() * 1440, y = 160 + r() * 229;
      poly(channel[1], [[x - 97, y], [x + 43, y - 3], [x + 110, y], [x + 14, y + 3]]);
    }
    c.globalAlpha = 1;
    peaks(tones, [b, 0], [[37, 142, .95], [455, 118, 1.13], [951, 181, .8], [1201, 65, 1.2]]);
    forest(mask(b, 1), [[-4, 223], [311, 290], [513, 412], [691, 467], [843, 382], [1031, 330], [1220, 274], [1450, 187]], 14);
    forest(mask(b, 2), [[-4, 335], [174, 285], [495, 441], [731, 555], [1046, 374], [1272, 392], [1450, 241]], 19);
    const edge = mask(d, 1);
    for (let x = -168; x < FAR; x += 145) { c.strokeStyle = edge; c.lineWidth = 2; c.beginPath(); c.arc(x + 72, 528, 64, Math.PI, 2 * Math.PI); c.stroke(); }
    const wall = mask(d, 0);
    for (let x = -168; x < FAR; x += 145) {
      c.beginPath(); c.moveTo(x, 443); c.lineTo(x, 650); c.lineTo(x + 12, 650); c.arc(x + 72, 528, 60, Math.PI, 2 * Math.PI);
      c.lineTo(x + 134, 650); c.lineTo(x + 145, 650); c.lineTo(x + 145, 443); c.fillStyle = wall; c.fill();
    }
    c.fillStyle = wall; c.fillRect(-EDGE, 441, 1440 + 2 * EDGE, 9);
    for (let x = -EDGE; x < FAR; x += 6) c.fillRect(x, 434, 1, 10);
    c.fillRect(-EDGE, 434, 1440 + 2 * EDGE, 1);
    for (let x = -228; x < FAR; x += 160) {
      c.fillStyle = wall; c.fillRect(x, 385, 2, 58); c.fillRect(x - 6, 389, 15, 1.5);
      line(wall, 1, [x, 405], [x + 9, 390]);
      line(wall, .8, [x, 387], [x + 71, 392], [x + 160, 387]); line(wall, .75, [x, 397], [x + 160, 397]);
    }
    covering(f => forest(f, [[-5, 314], [405, 540], [800, 656], [1154, 540], [1450, 350]], 39), '#f0f');
    const near = mask(d, 2);
    forest(near, [[-5, 444], [434, 590], [554, 574], [794, 627], [927, 553], [1175, 528], [1450, 432]], 52);
    for (let i = 0; i < 142; i++) {
      const x = r() ** 2 * 333;
      pine(r() < .5 ? x : 1440 - x, 704, 70 + (1 - x / 344) * r() ** 2 * 400, near);
    }
    flank(near, 9, 704, 400, 400);
  },
};
function nearPines(f) {
  forest(f, [[-12, 584], [166, 610], [333, 637], [696, 559], [912, 631], [1080, 625], [1228, 606], [1450, 548]], 45);
  for (const [x, y, h] of [[1414, 561, 330], [1362, 593, 227], [1396, 570, 163], [1310, 618, 135], [1255, 610, 81], [684, 588, 136], [728, 593, 90], [645, 583, 81], [780, 612, 115], [80, 612, 47], [19, 594, 94]]) pine(x, y, h, f);
  flank(f, 6, 610, 330, 150);
}

onmessage = ({data: {id, view, scale}}) => {
  k = scale;
  seed = 1225;
  sheets = {};
  const t = performance.now();
  scenes[view]();
  // Samplers repeat the first row upwards; keep it clear.
  for (const [name, {canvas}] of Object.entries(sheets)) if (name !== 'town') {
    const top = canvas.getContext('2d');
    top.setTransform(1, 0, 0, 1, 0, 0); top.globalCompositeOperation = 'source-over'; top.fillStyle = '#000';
    top.fillRect(0, 0, canvas.width, 2);
  }
  const out = Object.entries(sheets).map(([name, {canvas, box}]) => ({name, box, bitmap: canvas.transferToImageBitmap()}));
  postMessage({id, view, sheets: out, ms: performance.now() - t}, out.map(o => o.bitmap));
};
