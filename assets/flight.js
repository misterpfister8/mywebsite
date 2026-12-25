// One reusable mesh for the foreground balloon. Until it has been drawn, and where WebGL is missing, its place is taken by its own picture:
// balloon-day and balloon-night are this mesh at rest (home.css). Whoever changes the look or the pose of rest has to print both again.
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
      if (part < .5) {
        radius *= 1. + .021 * arch;
      } else if (part == 3. && y < 231.) {
        y = 231. + (y-231.) * (.54+.71*pose.w);
        radius *= .68+.48*pose.w;
      }
      vec2 d = vec2(sin(angle),cos(angle));
      vec2 p = radius * d;
      if (part == 2.) p.x += detail.y;
      float pitch = pose.y;
      float c = cos(pitch), s = sin(pitch);
      vec3 n = normalize(vec3(d.x,section.w,d.y));
      normal = vec3(n.x,n.y*c-n.z*s,n.z*c+n.y*s);
      float v = y - 96.;
      float depth = p.y * c + v * s;
      vec2 pos = vec2(p.x,v*c - p.y*s);
      pos.x += pose.z * clamp(y-203.,0.,36.);
      pos *= 920./(920.-depth);
      gl_Position = vec4(pos.x/100.,(39.-pos.y)/135.,-depth*.008,1.);
      uv = vec3(section.x, y, part);
    }`;
  const fragment = `
    precision highp float;
    uniform vec4 pose;
    uniform float night;
    uniform float dusk;
    varying vec3 normal;
    varying vec3 uv;
    // Filter the woven detail when a panel turns edge-on or shrinks on phones.
    float tape(float x, float width, float footprint) {
      float dist = abs(fract(x+.5)-.5);
      return (1.-smoothstep(max(0.,width-footprint),width+footprint,dist))
        * min(1.,width/footprint);
    }
    void main() {
      vec3 n = normalize(normal);
      float y = uv.y;
      float panel = uv.x * 3.81971863;
      float band = y/18. + .058*sin(6.2831853*panel+1.57);
      #ifdef HAS_DERIVATIVES
        float dx = clamp(fwidth(panel)*.54,.006,.48);
        float dy = clamp(fwidth(band)*.54,.008,.48);
      #else
        float dx = .036;
        float dy = .048;
      #endif
      if (uv.z < .5) {
        float rib = fract(panel)-.5;
        float crease = rib*(.31+.5*abs(rib))*(1.-smoothstep(.08,.45,dx));
        vec3 tangent = vec3(cos(uv.x+pose.x),0.,-sin(uv.x+pose.x));
        n = normalize(n + tangent*crease*length(n.xz));
      }
      float light = max(0., dot(n,normalize(vec3(-.84,-.46,.52))));
      float rim = pow(1.-clamp(n.z,0.,1.),2.);
      float flame = pose.w;
      vec3 col;
      if (uv.z < .5) {
        float a = abs(mod(uv.x + 1.5707963, 3.14159265) - 1.5707963);
        float white = 1.-smoothstep(1.-dx,1.+dx,abs(a*3.81971863-3.5));
        vec2 xy = vec2(a*92., abs(y-89.));
        float edge = max(max(xy.x,xy.y)-34.,min(xy.x,xy.y)-10.);
        float aa = max(.38,18.*dy);
        white = max(white,1.-smoothstep(-aa,aa,edge));
        float seam = tape(panel,.032,dx);
        float thread = .19*seam+.11*tape(band,.026,dy);
        float folds = .026*cos(128.*uv.x + .21*y)*cos(uv.x*27. + y*.6);
        float pleat = cos(panel*6.2831853);
        float backlight = max(0.,dot(n,normalize(vec3(.86,-.32,-.46))));
        vec3 red = mix(vec3(.38,.012,.062),vec3(1.,.205,.088),light);
        vec3 ivory = mix(vec3(.64,.44,.46),vec3(1.,.955,.81),sqrt(light));
        col = mix(red,ivory,white)*(1.-.32*night);
        col += vec3(1.,.66,.28)*(.29*light*light+.37*rim*light);
        col += vec3(.35,.36,.75)*(rim*.28+backlight*(.52+.46*night));
        // Transmitted burner light pools in the tapered lower panels.
        float heat = smoothstep(38.-night*54.,204.,y);
        float core = heat*heat*(.92-.08*pleat);
        col += flame * (heat*.45+core*1.24)*mix(vec3(.94,.36,.028),vec3(.6,.52,.29),white);
        col += vec3(.1,.16,.27)*night*(1.-light)*(1.-heat);
        col *= 1.-thread+folds-.046*pleat;
        col *= 1.-.51*smoothstep(199.,202.,y);
        col += vec3(.98,.64,.27)*tape((y-202.)/400.,.0016,.045*dy)*.48;
      } else if (uv.z < 1.5) {
        float weave = sin(uv.x*32.)*cos(2.1*y);
        col = vec3(.81,.45,.19)*(.36+.72*light+.12*weave);
        col += vec3(.45,.22,.05)*flame*(1.-smoothstep(236.,249.,y));
        if (y < 244. || y > 263. || cos(uv.x*8.)>.86) col *= .39;
        if (abs(y-240.) < .9) col += vec3(.66,.34,.11)*(.33+light);
      } else if (uv.z < 2.5) {
        col = vec3(.12,.062,.086)+vec3(.3,.18,.06)*light;
      } else {
        col = mix(vec3(1.,.42,.055),vec3(1.,.99,.79),smoothstep(211.,229.,y));
        if (y > 231.) col = vec3(.14,.09,.12)+light*.29;
      }
      // Evening sun: warm on the lit side, violet in the shade.
      col = mix(col,col*mix(vec3(.66,.5,.86),vec3(1.1,.82,.72),light)+vec3(.12,.03,.05)*rim,dusk);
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
    for (let i=0; i<8; i++) strip([[201,24],[240,12]],1,2,i*Math.PI/4);
    strip([[203,1],[216,6],[224,4],[231,1.6],[232,7],[237,7]],24,3);
    return [new Float32Array(data),new Uint16Array(indices)];
  }

  async function setup() {
    const program = gl.createProgram();
    const filter = gl.getExtension('OES_standard_derivatives')
      ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIVATIVES\n' : '';
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,filter+fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    // The printed balloon is on screen meanwhile. Asking for the result too early would block the page.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR)) await new Promise(done=>setTimeout(done,16));
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return null;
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
    const dusk = gl.getUniformLocation(program,'dusk');
    return (yaw,pitch,swing,heat) => {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(pose,yaw,pitch,swing,heat);
      gl.uniform1f(night,sky);
      gl.uniform1f(dusk,Math.max(0,1-Math.abs(1-2*sky)*1.15));
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    };
  }

  const themed = () => document.documentElement.dataset.theme==='dark' ? 1 : 0;
  const twin = () => document.documentElement.classList.contains('vt-twin'); // the page came from its other language (transitions.js)
  let render = null, sky = themed(); // 0 day, 1 night
  let filmTime=0, frame=0, inside=false, last=0, start=0, pulse=-1e5, scene, drag;
  let yaw=0, speed=0, target=0, lean=0, pitch=0, roll=0, rest=0, shown=0;
  const clamp = (v,m=1) => Math.max(-m,Math.min(m,v));
  const smooth = (a,b,n) => {const k=Math.min(1,Math.max(0,(n-a)/(b-a))); return k*k*(3-2*k);};
  const playing = () => cinema.open && cinema.classList.contains('playing');
  function wake() {
    if (!frame && render && scene && !document.hidden && (focus.open || cinema.open || inside)) {
      frame = requestAnimationFrame(draw);
    }
  }
  function draw(now) {
    frame=0;
    if (!render || !scene || document.hidden || (!focus.open && !cinema.open && !inside)) return;
    const dt=Math.max(.001,Math.min(.04,(now-last)/1000));
    last=now;
    const animated=motion.matches && !focus.open && (!cinema.open || playing());
    const t=Math.max(0,(now-start)/1000), held=start===Infinity; // the pose of the picture, until the mesh has covered it
    // The opening: the burner lights the envelope, the balloon rises, up there a gust turns it and makes the basket swing. Then it comes back to rest.
    const opening=animated && !cinema.open && !held && t<4.6 ? 1 : 0;
    const flame=opening*smooth(0,.17,t)*(1-smooth(1.2,1.8,t));
    const climb=opening*smooth(.14,1.7,t)*(1-smooth(1.9,4.6,t));
    const gust=opening*smooth(.65,1.9,t)*(1-smooth(1.9,4.6,t));
    const swing=opening*smooth(.65,1,t)*Math.exp(-1.35*Math.max(0,t-.65))*Math.sin(3.6*(t-.65));
    const burn=animated ? Math.max(0,1-Math.max(0,now-pulse)/1e3) : 0;
    if (animated && cinema.open) filmTime+=dt;
    const wind=cinema.open ? Math.sin(filmTime*.72)*.55 : 0;
    if (!motion.matches || held) yaw=target=speed=pitch=lean=roll=rest=0;
    // Exact damped oscillator. Track the finger tightly, then coast to a face.
    const damping=drag?25:6.8, frequency=drag?8:5.1;
    const delta=yaw-target, decay=Math.exp(-damping*dt);
    const c=Math.cos(frequency*dt), s=Math.sin(frequency*dt)/frequency;
    yaw=target+decay*((c+damping*s)*delta+s*speed);
    speed=decay*((c-damping*s)*speed-s*(damping*damping+frequency*frequency)*delta);
    pitch+=(lean-pitch)*-Math.expm1(-10*dt);
    roll+=(clamp(speed*.046,.31)-roll)*-Math.expm1(-6.5*dt);
    const lift=burn*Math.sin(burn*Math.PI)+climb;
    const fireTime=cinema.open ? filmTime : t;
    const flare=cinema.open ? Math.pow(.5+.5*Math.sin(fireTime*1.7),5) : Math.min(1,burn+flame);
    const fire=.32+flare*(.64+.04*Math.sin(fireTime*35));
    shown=yaw+wind-.78*gust;
    render(.13+shown, -.085+pitch+.1*gust,roll+.2*swing,fire);
    canvas.style.transform='translateY('+(-lift*6)+'%) rotate('+(roll*17+wind*4+2.6*swing)+'deg)';
    scene.style.setProperty('--fire',flare.toFixed(2)); // by night its light falls on the air around the basket
    if (animated && (opening || burn || playing() || Math.abs(target-yaw)+Math.abs(speed)+Math.abs(lean-pitch)+Math.abs(roll)>.002)) {Motion.stir(); wake();}
  }
  function resize() {
    if (!scene) return;
    // Fine enough for the moment the camera flies past it.
    const w=Math.max(100,Math.min(900,Math.ceil(scene.offsetWidth*Math.min(devicePixelRatio,3)*1.7)));
    if (canvas.width!==w) {canvas.width=w; canvas.height=Math.round(w*1.35);}
    wake();
  }
  const observer = new ResizeObserver(resize);
  function mount() {
    const next = (cinema.open ? cinema : focus.open ? focus : hero).querySelector('.scenery:last-child[data-view=flight] .vehicle');
    // Freeze the outgoing mesh in the crossfade instead of flashing its picture.
    if (!canvas.isConnected) canvas.remove();
    if (scene===next) return wake();
    observer.disconnect();
    // The same balloon in another frame: it keeps its pose and turns back to the front from there.
    const moved=scene && next;
    scene=next;
    drag=null;
    yaw=moved ? shown : 0;
    // Both sides carry the cross.
    target=rest=Math.round(yaw/Math.PI)*Math.PI;
    filmTime=lean=speed=pitch=roll=0;
    pulse=-1e5;
    if (!scene) return;
    scene.append(canvas);
    // The mesh fades in over its picture, which goes when it is covered: a new canvas may take some frames to show anything.
    start=moved ? -1e5 : Infinity;
    if (!moved) {
      canvas.classList.remove('seen');
      canvas.animate({opacity:[0,1]},{duration:280,delay:70,fill:'backwards'}).onfinish=()=>{
        canvas.classList.add('seen');
        if (start===Infinity) start=twin() ? -1e5 : performance.now(); // the other language shows the same balloon
        wake();
      };
    }
    observer.observe(scene);
    resize();
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); render=null; canvas.hidden=true;});
  canvas.addEventListener('webglcontextrestored',begin);
  new IntersectionObserver(list=>{inside=list.at(-1).isIntersecting; wake();}).observe(hero);
  const changes=new MutationObserver(mount);
  for (const el of [hero.querySelector('.landscape'),cinema.querySelector('.screen'),focus.querySelector('.focus-image')]) changes.observe(el,{childList:true});
  for (const dialog of [focus,cinema]) changes.observe(dialog,{attributes:true,attributeFilter:['open']});
  cinema.querySelector('[data-play]').addEventListener('click',wake);
  document.addEventListener('themechange',()=>{ if (!document.documentElement.classList.contains('live-alps')) sky=themed(); wake(); });
  document.addEventListener('skylight',({detail})=>{ sky=detail; wake(); });
  document.addEventListener('visibilitychange',wake);
  motion.addEventListener('change',wake);
  canvas.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button || !scene || !motion.matches || focus.open) return;
    const r=canvas.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,w:r.width,yaw,at:e.timeStamp};
    target=yaw;
    e.stopPropagation();
    (cinema.open ? cinema : hero).setPointerCapture(e.pointerId);
    pulse=performance.now();
    wake();
  });
  // Sideways the finger turns the balloon, any other swipe scrolls the page. Browsers ask only once, on the first move.
  canvas.addEventListener('touchmove',e=>{
    if (!drag || !e.cancelable) return;
    const {clientX,clientY}=e.touches[0];
    drag.own??=e.touches.length===1 && Math.abs(clientX-drag.x)>Math.abs(clientY-drag.y);
    if (drag.own) e.preventDefault();
  },{passive:false});
  function move(e) {
    if (!scene || !motion.matches || !e.isPrimary) return;
    if (drag?.id===e.pointerId) {
      target=drag.yaw+(e.clientX-drag.x)/drag.w*3.3;
      lean=clamp((e.clientY-drag.y)/drag.w*.55,.24);
      drag.at=e.timeStamp;
    }
    else if (e.pointerType==='mouse' && !cinema.open) {
      const r=hero.getBoundingClientRect();
      target=rest+clamp((e.clientX-r.left)/r.width-.72)*.84;
      lean=clamp((e.clientY-r.top)/r.height-.37)*.37;
    } else return;
    wake();
  }
  function release(e) {
    if (drag && drag.id!==e.pointerId) return;
    if (drag) {
      const fling=e.type==='pointerup' && e.timeStamp-drag.at<85;
      speed=fling ? clamp(speed+(target-yaw)*9,14) : 0;
      // Both sides carry the cross. Never unwind a whole turn on release.
      rest=Math.round((yaw+speed*.17)/Math.PI)*Math.PI;
    }
    drag=null;
    target=rest;
    lean=0;
    wake();
  }
  for (const area of [hero,cinema]) {
    area.addEventListener('pointermove',move);
    for (const type of ['pointerup','lostpointercapture']) area.addEventListener(type,e=>{if (drag) release(e);});
  }
  hero.addEventListener('pointerleave',release);

  // The mesh replaces its picture with its first frame, so the balloon never disappears.
  async function begin() {
    canvas.hidden=true;
    render=await setup();
    if (!render) return;
    canvas.hidden=false;
    if (scene) {start=performance.now(); resize();} else mount();
  }
  const quiet=()=>setTimeout(()=>globalThis.requestIdleCallback?requestIdleCallback(begin,{timeout:700}):begin(),twin()?0:Math.max(0,1500-performance.now())); // after the name has been drawn
  if (document.readyState==='complete') quiet(); else requestAnimationFrame(()=>setTimeout(quiet));
})();
