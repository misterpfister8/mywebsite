// Coordinates follow the original 1440 × 650 landscape prints.
function alpineWeather(scene, panoramic) {
  const view = scene.dataset.view;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  canvas.width = panoramic ? 1728 : 1152;
  canvas.height = panoramic ? 780 : 520;
  ctx.scale(canvas.width / 1440, canvas.height / 650);
  scene.append(canvas);

  const {sin, cos, PI} = Math;
  const clamp = n => Math.max(0, Math.min(1, n));
  const wrap = (n, limit) => (n % limit + limit) % limit;
  function dot(x, y, size) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * PI);
    ctx.fill();
  }

  // A ribbon of translucent vertical folds above the ridge.
  function aurora(t) {
    const base = view === 'rail' ? 56 : 80;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gradient = ctx.createLinearGradient(0, -144, 0, 0);
    gradient.addColorStop(0, '#b382ff00');
    gradient.addColorStop(.42, '#978dff36');
    gradient.addColorStop(.85, '#45e6c969');
    gradient.addColorStop(1, '#4dfbd500');
    ctx.fillStyle = gradient;
    let last = 0;
    for (let x = 610; x <= 1440; x += 3) {
      const y = base + sin(x * .011 + t * .47) * 33 + sin(x * .022 - t * .24) * 17
        + 36 * sin(x * .006 + t * .29);
      ctx.translate(0, y - last);
      last = y;
      const fold = .65 + .25 * sin(x * .04 + t) + .1 * cos(x + t * .8);
      ctx.globalAlpha = fold * clamp((x - 610) / 190) * (1 - .88 * Math.exp(-(((x - 930) / 95) ** 2)));
      ctx.fillRect(x, -144, 3, 144);
    }
    ctx.restore();
  }

  function meteor(t) {
    const f = wrap(t - .74, 9) / 1.3;
    if (f >= 1) return;
    const x = 1170 - 337 * f, y = 6 + 124 * f;
    const tail = ctx.createLinearGradient(x, y, x + 141, y - 52);
    tail.addColorStop(0, '#fffce9');
    tail.addColorStop(1, '#fffce900');
    ctx.globalAlpha = sin(f * PI);
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(x, y - 1.1);
    ctx.lineTo(x + 141, y - 52);
    ctx.lineTo(x, y + 1.1);
    ctx.fill();
    dot(x, y, 2);
  }

  function snow(t, fade) {
    ctx.fillStyle = '#fffdf7';
    for (let i = 1; i <= 245; i++) {
      const near = (i % 17 / 16) ** 3;
      const speed = 21 + near * 76;
      const x = 570 + wrap(i * 257.6 - t * speed * .34 + sin(i + t * .92) * (7 + 21 * near), 900);
      const y = wrap(i * 113.21 + t * speed, 670) - 10;
      ctx.globalAlpha = fade * (.42 + near * .42) * clamp((x - 570) / 155);
      dot(x, y, .83 + near * 2.65);
    }
  }

  function water(t, fade) {
    ctx.fillStyle = '#fff1bf';
    for (let i = 0; i < 144; i++) {
      const y = 435 + i * 43.713 % 150;
      const x = (view === 'flight' ? 864 : 1026) + sin(i * 72) * (y - 385) * .89 + 5 * cos(i + t);
      // Keep reflections inside the nearer tree line of the flight print.
      if (view === 'flight' && (x < 821 || y > 538 + (x - 821) * .25)) continue;
      const glow = (.5 + .5 * sin(i * 7 + t * (1.6 + i % 4))) ** 3;
      ctx.globalAlpha = fade * glow * .92;
      ctx.fillRect(x, y, 3 + glow * (y - 410) * .12, 1.3);
      if (i % 9 === 0) ctx.fillRect(x + 3, y - glow * 5, 1, glow * 10);
    }
  }

  function flock(t, fade) {
    const lead = wrap(60 * t, 1060);
    ctx.strokeStyle = '#142c40';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 7; i++) {
      const x = 745 + lead - 26 * i;
      const y = 143 + 11 * sin(t + i) + (i % 2 ? 1 : -1) * i * 6 - lead * .096;
      const flap = 6 * sin(t * 5 + i) - 2;
      ctx.globalAlpha = clamp((x - 690) / 90) * .88 * fade;
      ctx.beginPath();
      ctx.moveTo(x - 9, y + flap);
      ctx.quadraticCurveTo(x - 3, y - 3, x, y);
      ctx.quadraticCurveTo(x + 4, y - 3, x + 10, y + flap);
      ctx.stroke();
    }
  }

  function draw(t, fade) {
    ctx.clearRect(0, 0, 1440, 650);
    ctx.globalAlpha = 1;
    if (document.documentElement.dataset.theme === 'dark') {
      aurora(t);
      if (!fade) return;
      meteor(t);
    } else if (fade) flock(t, fade);
    else return;
    if (view === 'pass') snow(t, fade);
    if (view === 'lake' || view === 'flight') water(t, fade);
  }
  return {draw, travel: alpineTravel(scene)};
}

// The course of balloon, cabin, sail and train in the full-screen viewer: per cent of the vehicle and degrees.
// The live picture blends it in from the place where the page showed the vehicle; without a time the vehicle rests.
function alpineTravel(scene) {
  const vehicle = scene.querySelector('.vehicle');
  const {sin, cos} = Math;
  const portrait = matchMedia('(max-aspect-ratio: 3/4)');
  const course = {
    flight: t => [(portrait.matches ? 21 : 49) * sin(t * .24), 18 + 15 * sin(t * .4) + 3 * cos(t * 1.2), 3 * sin(t * .72)],
    pass: t => {
      const down = (portrait.matches ? 43 : 101) * sin(t * .23) + 29;
      return [-down, down * .416, sin(t * 2.3) * 1.5 + sin(t * .195)];
    },
    lake: t => [66 * sin(t * .19), 1.2 * sin(t * 2.1), 2.5 * sin(t * 1.6)],
    rail: t => [(591 - (591 + t * 88) % 1250) / 3.62, 0, 0],
  }[scene.dataset.view];
  return (t, arrived = 1, from = [0, 0]) => {
    const [x, y, turn] = t === null ? [0, 0, 0] : course(t);
    vehicle.style.translate = `${from[0] + (x - from[0]) * arrived}% ${from[1] + (y - from[1]) * arrived}%`;
    vehicle.style.rotate = turn * arrived + 'deg';
  };
}
