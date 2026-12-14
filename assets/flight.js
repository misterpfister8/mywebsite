// One reusable mesh for the foreground balloon. The SVG stays in place until the first draw.
(() => {
  'use strict';
  const hero = document.querySelector('.hero');
  const cinema = document.querySelector('#cinema');
  const focus = document.querySelector('#focus');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  if (!hero || new URLSearchParams(location.search).get('gl')==='off' || navigator.connection?.saveData || matchMedia('(forced-colors: active)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'envelope';
  const gl = canvas.getContext('webgl', {antialias:true, powerPreference:'low-power'});
  if (!gl) return;

  // Model units match the 200 x 270 fallback. Each gore bows between sewn edges.
  const vertex = `
    attribute vec4 section;
    attribute vec2 detail;
    uniform vec4 pose;
    varying vec3 normal;
    varying vec3 uv;
    void main() {
      float angle = section.x + pose.x;
      float radius = section.y;
      float y = section.z;
      float part = detail.x;
      float seam = fract(section.x * 3.81971863);
      float arch = 4. * seam * (1. - seam);
      float slope = 0.;
      if (part < .5) {
        radius *= 1. + .018 * arch;
        slope = (seam - .5) * .55;
      }
      vec2 d = vec2(sin(angle),cos(angle));
      vec2 p = radius * d;
      if (part == 2.) p += detail.y * vec2(d.y,-d.x);
      float pitch = pose.y;
      float c = cos(pitch), s = sin(pitch);
      vec3 n = normalize(vec3(d.x+slope*d.y,section.w,d.y-slope*d.x));
      normal = vec3(n.x,n.y*c-n.z*s,n.z*c+n.y*s);
      float v = y - 96.;
      float depth = p.y * c + v * s;
      vec2 pos = vec2(p.x,v*c - p.y*s);
      pos.x += pose.z * max(0.,y-181.);
      pos *= 920./(920.-depth);
      gl_Position = vec4(pos.x/100.,(39.-pos.y)/135.,-depth*.008,1.);
      uv = vec3(section.x, y, part);
    }`;
  const fragment = `
    precision highp float;
    uniform vec4 pose;
    uniform float night;
    varying vec3 normal;
    varying vec3 uv;
    void main() {
      vec3 n = normalize(normal);
      float y = uv.y;
      float light = max(0., dot(n,normalize(vec3(-.84,-.46,.52))));
      float rim = pow(1.-clamp(n.z,0.,1.),2.);
      float flame = pose.w;
      vec3 col;
      if (uv.z < .5) {
        float a = abs(mod(uv.x + 1.5707963, 3.14159265) - 1.5707963);
        float panel = a * 3.81971863;
        float white = smoothstep(2.48,2.52,panel) - smoothstep(4.48,4.52,panel);
        vec2 xy = vec2(a*92., abs(y-89.));
        float edge = max(max(xy.x,xy.y)-34.,min(xy.x,xy.y)-10.);
        white = max(white,1.-smoothstep(-.46,.46,edge));
        float seam = abs(fract(panel)-.5);
        float weft = abs(fract((y+5.)/18.)-.5);
        float thread = .17*smoothstep(.456,.499,seam)+.09*smoothstep(.448,.499,weft);
        float folds = .013*cos(128.*uv.x + .21*y)*cos(uv.x*27. + y*.6);
        vec3 red = mix(vec3(.47,.016,.052),vec3(1.,.19,.078),light);
        vec3 ivory = mix(vec3(.66,.46,.41),vec3(1.,.978,.84),sqrt(light));
        col = mix(red,ivory,white) * (1.-thread+folds);
        col *= 1.-.24*night;
        col += vec3(1.,.64,.22) * (.26*light*light + .4*rim*light);
        col += vec3(.34,.29,.55)*rim*(.34+.36*night);
        float heat = smoothstep(70.-night*68.,212.,y);
        col += flame * heat * mix(vec3(.83,.34,.038),vec3(.51,.39,.19),white);
        col *= 1.-.43*smoothstep(201.,205.,y);
        col += .025*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.54)-.5);
      } else if (uv.z < 1.5) {
        float weave = sin(uv.x*40.)*cos(3.2*y);
        col = vec3(.8,.415,.14)*(.46+.65*light+.12*weave);
        if (y < 245. || y > 263. || cos(uv.x*8.)>.85) col *= .47;
      } else if (uv.z < 2.5) {
        col = vec3(.12,.062,.086)+vec3(.3,.18,.06)*light;
      } else {
        col = mix(vec3(1.,.39,.03),vec3(1.,1.,.8),flame);
      }
      gl_FragColor = vec4(col,1.);
    }`;

  function mesh() {
    const data = [];
    const indices = [];
    function strip(profile, count, part, start=0) {
      profile.forEach(([y,r],j) => {
        const [a,b] = profile[Math.max(0,j-1)];
        const [c,d] = profile[Math.min(j+1,profile.length-1)];
        for (let i=0; i<=count; i++) {
          const rope = part === 2;
          const angle = rope ? start : i * Math.PI * 2 / count;
          const k = data.length / 6;
          data.push(angle,r,y,(b-d)/Math.max(.01,c-a),part,rope ? (i-.5)*1.6 : 0);
          if (j && i) {
            const prev = k - count - 1;
            indices.push(prev-1,prev,k,k, k-1,prev-1);
          }
        }
      });
    }
    const profile = [];
    for (let i=0; i<=24; i++) {
      const t = i * Math.PI / 48;
      profile.push([94-88*Math.cos(t),95*Math.sin(t)]);
    }
    for (let i=1; i<=26; i++) {
      const t=i/26, u=1-t;
      profile.push([94+162*t-63*t*t+21*t*t*t,95*u*u*u+285*t*u*u+90*u*t*t+18*t*t*t]);
    }
    strip(profile,192,0);
    strip([[237,0],[238,15],[243,15],[245,14],[263,12],[266,10],[266.5,0]],48,1);
    for (let i=0; i<8; i++) strip([[201,25],[239,12]],1,2,i*Math.PI/4);
    strip([[211,4],[222,6],[233,1]],24,3);
    return [new Float32Array(data),new Uint16Array(indices)];
  }

  function setup() {
    const program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return;
    gl.useProgram(program);
    const [data,indices] = mesh();
    for (const [target,array] of [[gl.ARRAY_BUFFER,data],[gl.ELEMENT_ARRAY_BUFFER,indices]]) {
      gl.bindBuffer(target,gl.createBuffer());
      gl.bufferData(target,array,gl.STATIC_DRAW);
    }
    for (const [name,size,offset] of [['section',4,0],['detail',2,16]]) {
      const loc = gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,size,gl.FLOAT,false,24,offset);
    }
    gl.enable(gl.DEPTH_TEST);
    const pose = gl.getUniformLocation(program,'pose');
    const night = gl.getUniformLocation(program,'night');
    return (yaw,pitch,swing,heat) => {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(pose,yaw,pitch,swing,heat);
      gl.uniform1f(night,document.documentElement.dataset.theme==='dark' ? 1 : 0);
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    };
  }

  let render = setup();
  if (!render) return;
  let filmTime=0, frame=0, inside=false, last=0, start=0, pulse=-1e5, scene, drag;
  let yaw=0, speed=0, target=0, lean=0, pitch=0, roll=0;
  const clamp = (v,m=1) => Math.max(-m,Math.min(m,v));
  const playing = () => cinema.open && cinema.classList.contains('playing');
  function wake() {
    if (!frame && render && scene && !document.hidden && !focus.open && (cinema.open || inside)) {
      frame = requestAnimationFrame(draw);
    }
  }
  function draw(now) {
    frame=0;
    if (!render || !scene || document.hidden || focus.open || (!cinema.open && !inside)) return;
    const dt=Math.max(.001,Math.min(.04,(now-last)/1000));
    last=now;
    const animated=motion.matches && (!cinema.open || playing());
    const t=(now-start)/1000;
    const intro=animated && !cinema.open ? Math.max(0,1-t/3.6) : 0;
    const burn=animated ? Math.max(0,1-(now-pulse)/1e3) : 0;
    if (animated && cinema.open) filmTime+=dt;
    const wind=cinema.open ? Math.sin(filmTime*.72)*.44 : 0;
    if (!animated) yaw=target=speed=pitch=lean=roll=0;
    // Torsional spring with a small lag between the canopy and its suspended basket.
    speed+=((target-yaw)*95-speed*15)*dt;
    yaw+=speed*dt;
    pitch+=(lean-pitch)*dt*9;
    roll+=(clamp(speed*.043,.19)-roll)*dt*7;
    const fire=.28+burn*.7+intro*.45*(1+Math.cos(t*6));
    render(.13+yaw+wind-1.6*intro**3, -.085+pitch+.13*intro,roll,fire);
    canvas.style.transform='translateY('+(-burn*6*Math.sin(burn*Math.PI))+'%) rotate('+(roll*25+wind*4)+'deg)';
    if (animated && (intro || burn || playing() || Math.abs(target-yaw)+Math.abs(speed)+Math.abs(lean-pitch)+Math.abs(roll)>.002)) wake();
  }
  function resize() {
    if (!scene) return;
    const w=Math.max(100,Math.min(840,Math.ceil(scene.offsetWidth*Math.min(devicePixelRatio,3))));
    if (canvas.width!==w) {canvas.width=w; canvas.height=Math.round(w*1.35);}
    wake();
  }
  const observer = new ResizeObserver(resize);
  function mount() {
    const next = (cinema.open ? cinema : hero).querySelector('.scenery:last-child[data-view=flight] .vehicle');
    if (scene===next) return wake();
    observer.disconnect();
    canvas.remove();
    scene=next;
    drag=null;
    target=lean=speed=yaw=0;
    if (!scene) return;
    scene.append(canvas);
    observer.observe(scene);
    start=performance.now();
    resize();
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); render=null; canvas.hidden=true;});
  canvas.addEventListener('webglcontextrestored',()=>{render=setup(); canvas.hidden=!render; wake();});
  new IntersectionObserver(([e])=>{inside=e.isIntersecting; wake();}).observe(hero);
  const changes=new MutationObserver(mount);
  for (const el of [hero.querySelector('.landscape'),cinema.querySelector('.screen')]) changes.observe(el,{childList:true});
  for (const dialog of [focus,cinema]) changes.observe(dialog,{attributes:true,attributeFilter:['open']});
  cinema.querySelector('[data-play]').addEventListener('click',wake);
  document.addEventListener('themechange',wake);
  document.addEventListener('visibilitychange',wake);
  motion.addEventListener('change',wake);
  canvas.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button || !scene || !motion.matches || cinema.open) return;
    const r=canvas.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,w:r.width,yaw};
    hero.setPointerCapture(e.pointerId);
    pulse=performance.now();
    wake();
  });
  hero.addEventListener('pointermove',e=>{
    if (!scene || !motion.matches || !e.isPrimary) return;
    if (drag?.id===e.pointerId) target=drag.yaw+(e.clientX-drag.x)/drag.w*3.3;
    else if (e.pointerType==='mouse') {
      const r=hero.getBoundingClientRect();
      target=clamp((e.clientX-r.left)/r.width-.72)*.84;
      lean=clamp((e.clientY-r.top)/r.height-.37)*.37;
    } else return;
    wake();
  });
  function release(e) {
    if (drag && drag.id!==e.pointerId) return;
    drag=null;
    target=lean=0;
    wake();
  }
  hero.addEventListener('lostpointercapture',release);
  hero.addEventListener('pointerleave',release);
  mount();
})();
