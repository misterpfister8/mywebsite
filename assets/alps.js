/* The alpine prints, inked live. A worker paints flat masks (alps-paint.js); one fragment shader
   composes them front to back, so depth, light, water, mist and weather share a single pass.
   Without WebGL, with reduced motion, saved data or a software renderer the still prints stay. */
globalThis.Alps = (() => {
  'use strict';
  const source = document.currentScript.src;
  const W = 1440, H = 650;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
  const smooth = (a, b, n) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* Layers from back to front. Depth 0 is infinitely far, 1 is the tree line at the lower edge.
     mask: sheet, channel, depth, day, night   haze: y0, y1, depth, day, night   thin masks keep their hairlines. */
  const snow = [['#fff8df', '#c2daef'], ['#adc6cd', '#6483a7'], ['#486983', '#1a3556'], ['#274963', '#102741']];
  const prints = {
    flight: {
      eye: [880, 330], sea: [418, .4], sun: [863, 208, 102, 172, 1], disc: ['#fff6c6', '#ffeebc'],
      sky: [0, 480, ['#ffdeac', '#33285f', '#191d40'], ['#ff9d71', '#b94c78', '#643c80'], ['#ffce93', '#ff9a62', '#ff8868']],
      clouds: [1, '#fff8dc', '#fdbaba', 1, .32], fog: [398, 746],
      water: [['#ffecaa', '#f0907f', '#ef8f93', .37, .3, .235], ['#018894', '#6a4a86', '#185584', .87, .66, .705], ['#013751', '#231f4c', '#0d2045', 1, .96, 1]],
      glints: ['#113957', .37, '#bee1ce', .42, '#ffe4ae', .8],
      layers: [
        ['mask', 'a', 2, .08, '#de7860', '#804773'],
        ['peaks', 'b', 0, .14, ['#ffefc7', '#ffb69c'], ['#cf776a', '#9d6391'], ['#644064', '#4d3968'], ['#3c3055', '#2a274d']],
        ['haze', 263, 411, .16, '#ffa675', '#c66a81'],
        ['mask', 'b', 1, .22, '#624560', '#543867'],
        ['haze', 200, 400, .24, '#faaf85', '#d86e7b'],
        ['mask', 'b', 2, .3, '#215162', '#29284b'],
        ['mask', 'd', 0, .33, '#194456', '#222243'],
        ['haze', 319, 412, .36, '#d78b73', '#694574'],
        ['mask', 'd', 1, .4, '#697852', '#3b3857'],
        ['town', 0, .42, 1000, 440],
        ['water'],
        ['mask', 'd', 2, .5, '#113043', '#131d37'],
        ['mask', 'e', 0, .56, '#103844', '#131a2e'],
        ['boats', .6],
        ['fog'],
        ['mask', 'e', 1, .8, '#183340', '#101c33'],
        ['mask', 'e', 2, 1, '#081a28', '#081a28'],
      ],
    },
    rail: {
      eye: [960, 420], sun: [935, 199, 107, 230, .35], disc: ['#ff5939', '#ffe6ad'],
      sky: [60, 520, ['#faf6eb', '#262a55', '#101e31'], ['#faebd5', '#9a5c86', '#36455d'], ['#f9dfbf', '#ffab86', '#596b88']],
      clouds: [1, '#fffbed', '#a1aec3', .93, .38], birds: ['#203344', '#ffefd3'], fog: [420, 744],
      layers: [
        ['mask', 'b', 0, .07, '#d0c9ba', '#5c6880'],
        ['mask', 'b', 1, .1, '#94a8ae', '#344866'],
        ['peaks', 'b', 2, .15, ...snow],
        ['haze', 226, 488, .18, '#c6cfd0', '#455976'],
        ['mask', 'd', 0, .24, '#63889a', '#233957'],
        ['haze', 393, 544, .28, '#d2d4ce', '#576781'],
        ['mask', 'd', 1, .34, '#3b6273', '#172e49'],
        ['haze', 462, 630, .38, '#91a9ae', '#3e5267'],
        ['mask', 'd', 2, .46, '#244656', '#10243b'],
        ['fog'],
        ['thin', 'e', 0, .6, '#1a3440', '#0b192a'],
        ['thin', 'e', 1, .6, '#8a8f86', '#354861'],
        ['mask', 'e', 2, 1, '#102633', '#081422'],
      ],
    },
    lake: {
      eye: [1000, 400], sea: [430, .4], sun: [1026, 232, 116, 210, .35], disc: ['#ffb329', '#ffe6ad'],
      sky: [60, 520, ['#faf6eb', '#232f5a', '#101e31'], ['#d8ece5', '#84618f', '#284459'], ['#b5e2df', '#ffb38c', '#406a87']],
      clouds: [1, '#fffbed', '#a1aec3', .93, .38], birds: ['#203344', '#ffefd3'], fog: [520, 750],
      water: [['#1aa6ab', '#b56f8c', '#143855', .66, .4, .66], ['#1aa6ab', '#5a4c84', '#143855', .66, .6, .66], ['#1aa6ab', '#2c2c5c', '#143855', .66, .74, .66]],
      glints: ['#0c3746', .33, '#b7f7eb', .33, '#ffe9a6', .85],
      layers: [
        ['mask', 'b', 0, .07, '#d0c9ba', '#5c6880'],
        ['mask', 'b', 1, .1, '#94a8ae', '#344866'],
        ['peaks', 'b', 2, .15, ...snow],
        ['haze', 210, 410, .18, '#b2d7cf', '#557a8b'],
        ['mask', 'd', 0, .24, '#488e87', '#224968'],
        ['haze', 305, 434, .27, '#c6e6db', '#8a9eaa'],
        ['mask', 'd', 1, .31, '#256568', '#153b51'],
        ['mask', 'd', 2, .35, '#154854', '#09263c'],
        ['mask', 'e', 0, .39, '#8da447', '#314f53'],
        ['town', 0, .42, 1070, 440],
        ['water'],
        ['mask', 'e', 1, .5, '#184b4e', '#0e2b3a'],
        ['fog'],
        ['mask', 'e', 2, .8, '#1c4350', '#0d2034'],
        ['mask', 'f', 0, 1, '#132d37', '#071526'],
      ],
    },
    pass: {
      eye: [960, 380], sun: [916, 167, 91, 220, .35], disc: ['#ff7047', '#ffe6ad'],
      sky: [60, 520, ['#faf6eb', '#33295c', '#101e31'], ['#fce2cc', '#b1608a', '#4a3a53'], ['#fed0ae', '#ffbd94', '#845674']],
      clouds: [1, '#fffbed', '#a1aec3', .93, .38], birds: ['#203344', '#ffefd3'], fog: [420, 750], snow: true,
      layers: [
        ['mask', 'b', 0, .07, '#d0c9ba', '#5c6880'],
        ['mask', 'b', 1, .1, '#94a8ae', '#344866'],
        ['peaks', 'b', 2, .15, ['#fffcf2', '#c2daef'], ...snow.slice(1)],
        ['haze', 235, 455, .18, '#d7dfea', '#647698'],
        ['mask', 'd', 0, .24, '#7890ad', '#304264'],
        ['haze', 330, 500, .27, '#e9eaf2', '#637ca0'],
        ['mask', 'd', 1, .33, '#516e8c', '#1a2f55'],
        ['mask', 'd', 2, .37, '#adc6cd', '#6483a7'],
        ['mask', 'e', 0, .43, '#26435c', '#132744'],
        ['mask', 'e', 1, .47, '#fffcf2', '#c2daef'],
        ['town', 0, .49, 960, 620],
        ['mask', 'e', 2, .54, '#adc6cd', '#6483a7'],
        ['town', 1, .58, 760, 620],
        ['mask', 'f', 0, .64, '#fffcf2', '#c2daef'],
        ['fog'],
        ['thin', 'f', 1, .7, '#132d37', '#071526'],
        ['mask', 'g', 0, .82, '#1c4350', '#0d2034'],
        ['mask', 'g', 1, 1, '#132d37', '#071526'],
      ],
    },
    valley: {
      eye: [720, 430], sun: [704, 277, 139, 260, 1], disc: ['#ff6438', '#ffecb6'],
      sky: [15, 442, ['#faf6eb', '#31204f', '#101e31'], ['#fde2b9', '#b04468', '#3a325a'], ['#ffcd87', '#ff9458', '#634682']],
      clouds: [1, '#fff9dc', '#e0add2', .95, .27],
      layers: [
        ['peaks', 'b', 0, .14, ['#fff7d5', '#bcc1ed'], ['#ffb460', '#757faf'], ['#a94d48', '#3f4678'], ['#682942', '#242c54']],
        ['haze', 237, 492, .17, '#fc9553', '#9670a0'],
        ['mask', 'b', 1, .25, '#ae4239', '#45365f'],
        ['mask', 'b', 2, .34, '#5b2939', '#232445'],
        ['haze', 397, 551, .4, '#e45f34', '#814f6d'],
        ['thin', 'd', 0, .6, '#282136', '#101327'],
        ['thin', 'd', 1, .6, '#8a3b39', '#504268'],
        ['mask', 'd', 2, 1, '#081523', '#081523'],
      ],
    },
  };
  const paper = {light: hex('#faf6eb'), dark: hex('#101e31')};
  // On the way to sunset the sky passes through lilac, rose and apricot; a straight mix would turn to mud.
  const blush = ['#cf9cb4', '#f7a797', '#ffb184'].map(hex);
  const curve = (a, b, c, n) => a.map((v, i) => (1 - n) ** 2 * v + 2 * n * (1 - n) * b[i] + n * n * c[i]);

  // One ramp grades every ink at dusk, so all layers stand in the same light. Distance lifts the tone.
  const ramp = [[0, '#0d0b1e'], [.09, '#221a3d'], [.2, '#412d5c'], [.34, '#704577'], [.52, '#b06884'], [.72, '#ee9a88'], [1, '#ffdcb2']].map(([at, c]) => [at, hex(c)]);
  function dusk(day, night, depth) {
    const between = mix(hex(day), hex(night), .5);
    const v = clamp((between[0] * .3 + between[1] * .59 + between[2] * .11) * (1.08 - .28 * depth) + .05 * (1 - depth), 0, .999);
    const i = ramp.findIndex(([at]) => at > v), [a, from] = ramp[i - 1], [b, to] = ramp[i];
    return mix(mix(from, to, (v - a) / (b - a)), between, .16);
  }

  const common = `
precision highp float;
uniform vec2 res, eye;
uniform vec3 cam;                  // pan x, y and dolly
uniform vec4 frame;                // visible part of the print: x, y, width, height
uniform vec3 paper, light, tint;   // light: night, stars, windows; tint: colour cast on the houses
uniform vec4 sun;                  // x, y, radius, halo
uniform vec3 sunColor, beacon, haze; // beacon and haze: the sun and the colour of the mist while the landscape changes
uniform vec2 glow, veil;           // alpenglow and its lower edge; mist between two landscapes and its direction
uniform vec3 rise;                 // where the sky comes out of the paper, and whether the summits stand in front of it
uniform vec2 brink;                // right edge of the mist: where it thins out, where it ends
uniform float time, fogged, bank, dew, aurora, flock, spark, grain, sharp, alive, loft; // loft: open sky above the print, on an upright screen. Below zero only the clouds give way
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float billow(vec2 p){return noise(p)*.52+noise(p*2.1+7.3)*.3+noise(p*4.4+3.1)*.18;}
// The mist lies between the layers: clear is what the air lets through here, and the farther a layer, the deeper it stands in it.
float clear=1.,keep=0.;vec3 lit;
vec3 air(vec3 c, float k){return clear>.995?c:mix(lit,c,pow(clear,k));}
// A nearer layer is magnified by the dolly, its edge is cut that much harder.
float edge(float a, float d){return clamp((a-.5)*sharp/(1.-d*cam.z)+.5,0.,1.);}
`;
  const f3 = n => n.toFixed(3);
  const ink = h => `vec3(${hex(h).map(f3)})`;

  function build(print) {
    const colors = [], names = new Set();
    const color = (day, night, depth) => { colors.push([hex(day), dusk(day, night, depth), hex(night)]); return `col[${colors.length - 1}]`; };
    const triple = (stops, via) => { colors.push([...stops.map(hex), via]); return `col[${colors.length - 1}]`; };
    const at = (name, d) => { names.add(name); return `texture2D(s_${name},(p+s*${f3(d)}-b_${name}.xy)/b_${name}.zw)`; };
    const air = (c, d) => print.fog ? `air(${c},${f3(3.6 - 2.9 * Math.min(1, d / .6))})` : c;
    const lay = (a, c, d) => `a=${a};o+=(1.-w)*a*${air(c, d)};w+=(1.-w)*a;if(w>.996)return;`;
    const code = {
      mask: ([, name, i, d, ...c]) => lay(`edge(${at(name, d)}.${'rgb'[i]},${f3(d)})`, color(...c, d), d),
      thin: ([, name, i, d, ...c]) => lay(`min(1.,${at(name, d)}.${'rgb'[i]})`, color(...c, d), d),
      haze: ([, y0, y1, d, ...c]) => lay(`clamp((p.y+s.y*${f3(d)}-${y0}.)/${y1 - y0}.,0.,1.)`, color(...c, d), d),
      // Four tones of rock and snow. The last sunlight climbs to the summits while the valley is already in shade.
      peaks: ([, name, i, d, ...tones]) => {
        const [a, b, c, e] = tones.map(t => color(...t, d));
        return `a=${at(name, d)}.${'rgb'[i]};if(a>.003){vec3 t=${at('tones', d)}.rgb/a;t/=max(1.,t.r+t.g+t.b);a=edge(a,${f3(d)});float e=1.-t.r-t.g-t.b,g=glow.x*(1.-smoothstep(glow.y-60.,glow.y+60.,p.y+s.y*${f3(d)}));
    o+=(1.-w)*a*${air(`mix(t.r*${a}+t.g*${b}+t.b*${c}+e*${e},t.r*${ink('#ffc0a0')}+t.g*${ink('#f2857f')}+t.b*${ink('#a3557f')}+e*${ink('#673c70')},g)`, d)};keep+=(1.-w)*a;w+=(1.-w)*a;if(w>.996)return;}`;
      },
      town: ([, g, d, x, y]) => { names.add('town'); return `{vec2 q=p+s*${f3(d)};if(q.x>${x}.&&q.y>b_town.y&&q.y<${y}.){built(q,${g}.,o,w);if(w>.996)return;}}`; },
      boats: ([, d]) => `{vec2 q=p+s*${f3(d)}+vec2(0.,sin(time*1.6+floor((p.x-850.)/105.)*2.)*1.1);if(q.x>880.&&q.x<1130.&&q.y>441.&&q.y<514.){built(q,0.,o,w);if(w>.996)return;}}`,
      fog: () => 'a=mist(p);clear=1.-a;if(clear<.004){o+=(1.-w)*paper;w=1.;return;}lit=mix(mix(vec3(1.,.9,.86),vec3(.24,.19,.37),light.x),paper,smoothstep(0.,.7,a));',
    };
    const split = print.layers.findIndex(l => l[0] === 'water');
    const down = list => list.slice().reverse().map(l => code[l[0]](l)).join('\n  ');
    const back = down(split < 0 ? print.layers : print.layers.slice(0, split));
    const front = split < 0 ? '' : down(print.layers.slice(split + 1));
    const [y0, y1, ...stops] = print.sky, sky = stops.map((stop, i) => triple(stop, blush[i]));
    const [ci, cDay, cNight, aDay, aNight] = print.clouds, cloud = triple([cDay, '#ffb893', cNight]);
    const birds = print.birds && color(...print.birds, .1);
    names.add('a');
    let sea = '';
    if (split >= 0) {
      const k = print.glints;
      const [t1, t2, t3] = print.water.map(([day, set, night, a, b, c]) => `vec4(${triple([day, set, night])},mix(mix(${f3(a)},${f3(b)},ebb.x),${f3(c)},ebb.y))`);
      names.add('sea');
      // The print mirrored and broken into rows, then tinted and combed with glints.
      sea = `
  if(p.y>hz){
    float dy=p.y-hz, dn=${f3(print.sea[1])}+dy*.0019, row=floor(p.y+s.y*dn), beat=time*1.7;
    float n=mix(hash(vec2(row,floor(beat))),hash(vec2(row,floor(beat)+1.)),smoothstep(0.,1.,fract(beat)));
    vec3 m=vec3(0.);float u=0.;
    far(vec2(p.x+(n*2.-1.)*dy*.135,hz-dy),m,u);
    float t=clamp(dy/232.,0.,1.);
    vec4 c=t<.5?mix(${t1},${t2},t*2.):mix(${t2},${t3},t*2.-1.);
    m=mix(m,c.rgb,c.a);
    vec2 q=p+s*dn;q.x+=sin(time*.9+q.y*.7)*1.4*fract(row*.37);
    vec3 f=min(texture2D(s_sea,(q-b_sea.xy)/b_sea.zw).rgb,1.);
    float flick=.72+.28*sin(time*2.6+row*1.7+floor(q.x/37.)*2.1);
    m=mix(m,${ink(k[0])},f.r*${f3(k[1])});
    m=mix(m,mix(${ink(k[2])},sunColor,ebb.x*.7),f.g*${f3(k[3])}*flick);
    m=mix(m,mix(sunColor,${ink(k[4])},.6),f.b*${f3(k[5])}*flick*spark);
    o+=(1.-w)*${air('m', .5)};return;
  }`;
    }
    const uniforms = [...names].map(n => `uniform sampler2D s_${n};uniform vec4 b_${n};`).join('');
    return {colors, source: common + uniforms + `
uniform vec3 col[${colors.length}];
uniform float hz;
uniform vec2 ebb;
${names.has('town') ? `uniform float tiles;
void built(vec2 q, float g, inout vec3 o, inout float w){
  vec2 u=(q-b_town.xy)/b_town.zw+vec2(0.,g*4./tiles), v=vec2(0.,1./tiles);
  float a=min(1.,texture2D(s_town,u+v*2.).r);
  vec3 l=texture2D(s_town,u+v*3.).rgb;
  vec3 c=mix(texture2D(s_town,u).rgb,texture2D(s_town,u+v).rgb,light.x)*tint;
  c=mix(c,vec3(1.,.816,.47)*a,l.r*step(l.g,light.z)*step(.02,light.z));
  o+=(1.-w)*(c+(1.-c)*vec3(1.,.616,.224)*l.b*light.z);
  w+=(1.-w)*a;
}` : ''}
${print.fog ? `float mist(vec2 p){
  float n=noise(vec2(p.x*.006-time*.025,p.y*.012))*.65+noise(vec2(p.x*.017+time*.03,p.y*.034))*.35, x=p.x+(n-.5)*150.;
  return fogged*(1.-smoothstep(brink.x,brink.y,x))*smoothstep(bank-260.,bank,x)*(1.-smoothstep(dew-150.,dew+110.,p.y+(n-.5)*60.))*mix(1.,smoothstep(-150.,190.,p.y+(n-.5)*120.),light.x);
}` : ''}
void layers(vec2 p, inout vec3 o, inout float w){
  vec2 s=cam.xy-(p-eye)*cam.z;float a;
  ${back}
}
void far(vec2 p, inout vec3 o, inout float w){
  layers(p,o,w);
  if(w>.996)return;
  vec2 q=p+(cam.xy-(p-eye)*cam.z)*.03, m=vec2(q.x,abs(q.y)), n2=vec2(q.x,q.y<0.?b_a.w-14.-abs(mod(-q.y,2.*b_a.w-28.)-b_a.w+14.):q.y);
  float g=clamp((q.y-${y0}.)/${y1 - y0}.,0.,1.)*2.;
  vec3 c=g<1.?mix(${sky[0]},${sky[1]},g):mix(${sky[1]},${sky[2]},g-1.);
  if(aurora>.001){
    // Two curtains: a sharp lower hem, long rays that fade upwards from green to violet.
    for(int i=0;i<2;i++){
      float n=float(i), x=q.x+n*417., hem=${print === prints.rail ? '56.' : '80.'}-max(loft,0.)*.62-n*34.+sin(x*.011+time*.47)*33.+sin(x*.022-time*.24)*17.+36.*sin(x*.006+time*.29);
      float h=(hem-q.y)/((150.+n*50.)*(1.+max(loft,0.)*.0011));
      if(h>0.&&h<1.6){
        float ray=.42+.58*noise(vec2(x*.034+sin(x*.011+time*.3)*2.,time*.42+n*9.))+.22*noise(vec2(x*.13,time*.8));
        c+=mix(vec3(.16,.62,.5),vec3(.34,.24,.62),smoothstep(.12,.85,h))*smoothstep(0.,.1,h)*exp(-h*2.4)*(1.-smoothstep(1.,1.6,h))*ray*(.62-.3*n)*aurora*(1.+.5*clamp(loft/400.,0.,1.))*(loft>0.?smoothstep(frame.y,frame.y+46.,p.y):1.)*clamp((q.x-540.+max(loft,0.)*2.)/260.,0.,1.);
      }
    }
  }
  if(light.y>.001){
    c=mix(c,vec3(1.,.95,.78),texture2D(s_a,(n2-b_a.xy)/b_a.zw).r*light.y*(.8+.2*sin(time*2.+q.x*3.7+q.y*2.3))*mix(1.,.35,smoothstep(0.,70.,-q.y)));
    float f=mod(time-.74,9.)/1.3;
    if(f<1.&&alive>.01){
      vec2 z=q-vec2(1170.-337.*f,6.+124.*f), d=vec2(.938,-.346);float u=clamp(dot(z,d)/150.,0.,1.);
      c+=vec3(1.,.97,.86)*alive*sin(f*3.1416)*(1.-u)*(1.-smoothstep(.3,2.1-1.6*u,length(z-d*u*150.)));
    }
  }
  float d=distance(p+cam.xy*.03,sun.xy);
  c=mix(c,sunColor,.33*sun.w*(1.-smoothstep(sun.z*.9,sun.z*2.7,d)));
  c=mix(c,sunColor,clamp((sun.z-d)*res.x/frame.z+.5,0.,1.));
  c=mix(c,${cloud},min(1.,texture2D(s_a,(m+vec2(-time*1.6,0.)+cam.xy*.03-b_a.xy)/b_a.zw).${'rgb'[ci]})*mix(${f3(aDay)},${f3(aNight)},light.x)*min(mix(1.,smoothstep(-70.,40.,q.y),min(1.,abs(loft)/200.)),smoothstep(.07,.18,(p.y-frame.y)/frame.w))); // none behind the lettering of the header
  ${birds ? `c=mix(c,${birds},min(1.,texture2D(s_a,(q+vec2(time*3.,time*.6)-b_a.xy)/b_a.zw).b));` : ''}
  if(flock>.001){
    // Seven birds in loose formation, wings as two bent strokes.
    float lead=mod(60.*time,1060.);
    vec2 z=q-vec2(745.+lead,143.-lead*.096);
    if(z.x>-180.&&z.x<16.&&abs(z.y)<60.)for(int i=0;i<7;i++){
      float n=float(i), a=1.;
      vec2 b=z+vec2(26.*n,-11.*sin(time+n)-(mod(n,2.)>.5?6.:-6.)*n);
      float u=abs(b.x)/9.5, y=(6.*sin(time*5.+n)-2.)*u*u-5.*u*(1.-u);
      if(u<1.)c=mix(c,vec3(.08,.17,.25),(1.-smoothstep(.45,1.35,abs(b.y-y)))*.88*flock*clamp((q.x-690.)/90.,0.,1.));
    }
  }
  o+=(1.-w)*${print.fog ? 'air(c,mix(.8,3.6,light.x))' : 'c'};w=1.; // by day paper and sky are close: a long, soft edge
}
void view(vec2 p, inout vec3 o, inout float w){
  vec2 s=cam.xy-(p-eye)*cam.z;float a;
  ${front}${sea}
  far(p,o,w);
}
${print.snow ? `float flakes(vec2 p){
  float s=0.;
  for(int i=0;i<4;i++){
    float n=float(i), size=62.-n*11., near=1.-n*.26;
    vec2 q=(p+cam.xy*(1.2-n*.25)+vec2(time*(9.+26.*near)+sin(time*.9+n*2.)*(4.+9.*near),-time*(22.+62.*near))+n*137.)/size, i0=floor(q);
    vec2 at=vec2(hash(i0+n*7.),hash(i0+n*13.+3.7));
    s=max(s,(1.-smoothstep(.72,1.,distance(fract(q),.15+at*.7)*size/(.8+near*1.9*hash(i0+5.1))))*(.35+.5*near));
  }
  return s;
}` : ''}
void main(){
  vec2 v=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/res, p=frame.xy+v*frame.zw;
  vec3 c=vec3(0.);float w=0., cover=0.;
  if(veil.x>0.){
    // Mist as the old woodcuts have it between two scenes: long bars with round ends. They close around the sun and open from it,
    // so the sun is the last of the old landscape and the first of the next.
    float shut=veil.x>1.?2.-veil.x:veil.x, fine=frame.z/res.x, y=p.y+20.*sin(p.y*.018+beacon.y)+7.*sin(p.y*.041), row=floor(y/54.), up=(fract(y/54.)-.5)*54., dx=p.x-beacon.x, d=distance(p,beacon.xy);
    for(int i=0;i<2;i++){
      float side=float(i)*2.-1., n=hash(vec2(row,4.7+side)), go=clamp(shut*1.75-.75*mix(1.-min(1.,abs(p.y-up-beacon.y)/560.),n,.4),0.,1.);
      float gap=mix((i==0?beacon.x-frame.x:frame.x+frame.z-beacon.x)+60.,-30.-60.*n,go*go*(3.-2.*go)), cap=dx*side-gap-27., soft=fine*1.5+20.*go*(1.-go);
      cover=max(cover,cap>0.?1.:1.-smoothstep(-soft,soft,length(vec2(cap,up))-27.));
    }
    if(cover>0.){
      float words=mix(1.,smoothstep(380.,760.,p.x),fogged), halo=exp(-d/(beacon.z*2.4));
      vec3 pale=mix(paper,haze,.2+.4*halo);
      // Every bar is printed with a ramp: light where it begins, the colour of the sky where the next one follows
      c=mix(paper,mix(pale,haze,clamp((.45+.5*hash(vec2(row,5.1)))*smoothstep(-.5,.5,up/54.)+halo*.6,0.,1.)),words);
      c=mix(c,sunColor,max(1.-smoothstep(beacon.z-fine*2.,beacon.z+fine*2.,d),halo*halo*.5)*mix(1.,smoothstep(420.,700.,p.x),fogged));
      // Three rows of loose bars drift in front of it
      for(int i=0;i<3;i++){
        float k=float(i), tall=30.+k*15., z=p.y+k*41.+beacon.y, line=floor(z/(tall*2.6)), off=(fract(z/(tall*2.6))-.5)*tall*2.6, far=620.+k*190.;
        float x=p.x+veil.y*(veil.x*(150.+k*130.)+time*(14.+k*9.))+hash(vec2(line,k))*far, cell=floor(x/far), half_=(.16+.2*hash(vec2(cell,line+k)))*far;
        float bar=1.-smoothstep(-fine,fine*1.6,length(vec2(max(abs((fract(x/far)-.5)*far)-half_,0.),off))-tall*.5);
        c=mix(c,pale,bar*(.42+.14*k)*words);
      }
    }
  }
  if(cover<.997){
    vec3 l=vec3(0.);
    view(p,l,w);
    ${print.snow ? 'l=mix(l,vec3(1.,.99,.96),flakes(p)*mix(1.,smoothstep(520.,700.,p.x),fogged));' : ''}
    l=mix(paper,l,max(smoothstep(rise.x,rise.y,v.y),rise.z*min(1.,keep)));
    c=mix(l,c,cover);
  }
  gl_FragColor=vec4(c+(hash(floor(gl_FragCoord.xy)+.5)-.5)*grain,1.);
}`};
  }

  /* Painter: one worker for the page, one promise per request. */
  let worker, asked = 0;
  const waiting = new Map();
  function paint(view, scale) {
    if (!worker) {
      worker = new Worker(source.replace('alps.js', 'alps-paint.js'));
      worker.onmessage = ({data}) => { waiting.get(data.id)?.resolve(data.sheets); waiting.delete(data.id); };
      worker.onerror = event => { event.preventDefault(); for (const w of waiting.values()) w.reject(new Error('alps-paint')); waiting.clear(); };
    }
    return new Promise((resolve, reject) => {
      waiting.set(++asked, {resolve, reject});
      worker.postMessage({id: asked, view, scale});
    });
  }

  const query = new URLSearchParams(location.search).get('gl');
  const still = () => query === 'off' || (query !== 'alps' && (navigator.connection?.saveData || matchMedia('(prefers-reduced-motion: reduce)').matches))
    || matchMedia('(forced-colors: active)').matches || typeof OffscreenCanvas !== 'function' || typeof Worker !== 'function';

  /* A compositor owns one canvas and one context. It keeps the two latest landscapes. */
  function compositor() {
    if (still()) return null;
    const canvas = document.createElement('canvas');
    canvas.className = 'alps';
    const gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, powerPreference: 'high-performance'});
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (query !== 'alps' && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    const scenes = new Map();
    const pause = ms => new Promise(done => setTimeout(done, ms));
    let current, quad;

    async function make(view, scale) {
      const print = prints[view], {colors, source} = build(print);
      const painted = paint(view, scale);
      const program = gl.createProgram();
      if (!quad) {
        quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      }
      gl.bindAttribLocation(program, 0, 'at');
      for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 at;void main(){gl_Position=vec4(at,0.,1.);}'], [gl.FRAGMENT_SHADER, source]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      // Ask only once the driver is done; the question itself would block the page.
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const sheets = await painted;
      while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await pause(16);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('alps: ' + (gl.getAttachedShaders(program)?.map(shader => gl.getShaderInfoLog(shader)).join('') || gl.getProgramInfoLog(program) || 'context lost'));
      const u = name => gl.getUniformLocation(program, name), textures = [];
      gl.useProgram(program);
      for (const [i, s] of sheets.entries()) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, textures[i] = gl.createTexture());
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, s.bitmap);
        s.bitmap.close();
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        await pause(8); // one upload per task
        if (gl.isContextLost()) throw new Error('alps: context lost');
      }
      gl.useProgram(program);
      sheets.forEach((s, i) => { gl.uniform1i(u('s_' + s.name), i); gl.uniform4f(u('b_' + s.name), ...s.box); });
      gl.uniform1f(u('tiles'), view === 'pass' ? 8 : 4);
      gl.uniform2f(u('eye'), ...print.eye);
      const loc = Object.fromEntries(['res', 'cam', 'frame', 'paper', 'light', 'tint', 'sun', 'sunColor', 'beacon', 'haze', 'glow', 'veil', 'rise', 'time', 'fogged', 'bank', 'dew', 'brink', 'aurora', 'flock', 'alive', 'spark', 'grain', 'sharp', 'loft', 'hz', 'ebb', 'col'].map(n => [n, u(n)]));
      return {view, print, colors, loc, program, textures, scale};
    }
    function drop(scene) { scene.textures.forEach(t => gl.deleteTexture(t)); gl.deleteProgram(scene.program); }

    const api = {
      canvas,
      get view() { return current?.view; },
      get lost() { return gl.isContextLost(); },
      // Prepares a landscape in the background. The picture on screen stays until use().
      prepare(view, scale = 1) {
        const known = scenes.get(view);
        if (known && known.scale >= scale * .8) return known.promise;
        const promise = make(view, scale);
        const entry = {scale, promise};
        scenes.set(view, entry);
        promise.then(scene => { if (known) known.promise.then(drop, () => {}); entry.scene = scene; }, () => { if (scenes.get(view) === entry) scenes.delete(view); });
        return promise;
      },
      use(scene) {
        current = scene;
        const entry = scenes.get(scene.view);
        scenes.delete(scene.view);
        scenes.set(scene.view, entry);
        for (const [view, old] of scenes) if (scenes.size > 2 && old.scene) { scenes.delete(view); drop(old.scene); }
      },
      forget() { scenes.clear(); current = quad = null; },
      dispose() { scenes.clear(); current = quad = null; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
      /* t: 0 day, .5 sun just below the ridge, 1 night. */
      draw({t = 0, cam = [0, 0, 0], time = 0, fog = 1, bank = -1e4, dew = 1e4, brink, theme = t < .5 ? 'light' : 'dark', frame = [0, 0, W, H], rise: [low, high, crest = 0] = [-2, -1], veil = [0, 1], beacon = [0, 0, 1], haze = paper[theme], tone, alive = 0, loft = 0}) {
        const {print, colors, loc, program, textures, scale} = current;
        gl.useProgram(program);
        textures.forEach((texture, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture); });
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const [x, y, radius, drop, halo] = print.sun, down = 1 - Math.abs(1 - 2 * t);
        const set = 1 - Math.abs(clamp(t * 2, 0, 2) - 1); // 1 at dusk, 0 by day and by night
        const u = (name, ...v) => gl['uniform' + v.length + 'f'](loc[name], ...v);
        gl.viewport(0, 0, canvas.width, canvas.height);
        u('res', canvas.width, canvas.height);
        u('cam', ...cam);
        u('frame', ...frame);
        u('paper', ...paper[theme]);
        u('light', smooth(.18, .86, t), smooth(.52, .98, t) * .8, clamp((t - .27) / .55));
        u('tint', ...mix([1, 1, 1], [.84, .6, .7], smooth(0, 1, set)));
        u('sun', x, y + drop * down, radius, halo + (1 - halo) * down);
        u('sunColor', ...(tone ?? shine(current.view, t)));
        u('glow', smooth(.12, .3, t) * (1 - smooth(.47, .56, t)), 560 - 500 * smooth(.2, .52, t));
        u('ebb', smooth(0, 1, t < .5 ? t * 2 : 1), smooth(.5, 1, t));
        u('spark', 1 - smooth(.72, .98, down));
        u('time', time); u('fogged', fog); u('bank', bank); u('dew', dew); if (print.fog) u('brink', ...(brink ?? [print.fog[0] + 30, print.fog[1]])); u('rise', low, high, crest); u('veil', ...veil); u('beacon', ...beacon); u('haze', ...haze);
        u('aurora', smooth(.7, 1, t)); u('loft', loft); u('flock', alive * (1 - smooth(.15, .4, t))); u('alive', alive); u('grain', 6 / 255);
        u('sharp', Math.max(1, canvas.width / frame[2] / scale));
        if (print.sea) u('hz', horizon(print, cam));
        gl.uniform3fv(loc.col, new Float32Array(colors.flatMap(([day, dusk, night, via]) => t >= .5 ? mix(dusk, night, t * 2 - 1) : via ? curve(day, via, dusk, t * 2) : mix(day, dusk, t * 2))));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
    return api;
  }

  // Where a point of the print appears once the camera has moved. Vehicles and the sun use the same numbers as the shader.
  const horizon = ({sea: [y, d], eye}, cam) => (y - d * (cam[1] + eye[1] * cam[2])) / (1 - d * cam[2]);
  function project(view, depth, [x, y], cam) {
    const {eye} = prints[view], k = 1 / (1 - depth * cam[2]);
    return [(x - depth * (cam[0] + eye[0] * cam[2])) * k, (y - depth * (cam[1] + eye[1] * cam[2])) * k, k];
  }
  // Centre and radius of the sun or the moon at a time of day.
  const sunAt = (view, t) => { const [x, y, radius, drop] = prints[view].sun; return [x, y + drop * (1 - Math.abs(1 - 2 * t)), radius, drop]; };

  // Colour of the sky at its upper edge, for whatever continues above the picture.
  const shine = (view, t) => t < .5 ? mix(hex(prints[view].disc[0]), hex('#ff7a48'), smooth(.02, .34, t)) : mix(hex('#ffc27d'), hex(prints[view].disc[1]), smooth(.5, .9, t));
  const zenith = (view, t) => { const [day, dusk, night] = prints[view].sky[2].map(hex); return t < .5 ? curve(day, blush[0], dusk, t * 2) : mix(dusk, night, t * 2 - 1); };
  // The mist between two landscapes: by day the colour above the horizon, later that of the middle of the sky.
  const mist = (view, t) => { const [, , , middle, low] = prints[view].sky, [day, dusk, night] = [low[0], middle[1], middle[2]].map(hex); return t < .5 ? curve(day, blush[1], dusk, t * 2) : mix(dusk, night, t * 2 - 1); };

  const ease = {
    out: n => 1 - (1 - n) ** 3,
    inOut: n => n < .5 ? 4 * n ** 3 : 1 - (2 - 2 * n) ** 3 / 2,
    soft: n => .5 - .5 * Math.cos(Math.PI * n),
    line: n => n,
  };

  /* One live picture on the page. It owns canvas, clock, light and camera and draws only while something moves.
     layout() returns the canvas box in CSS pixels of its host and the part of the print it shows.
     step(dt) lets the owner move things along; onframe() places vehicles and controls on the new picture. */
  function stage({layout, step = () => false, onframe = () => {}, onlost = () => {}, onrestored = () => {}}) {
    const comp = compositor();
    if (!comp) return null;
    const {canvas} = comp;
    // t time of day, drawn towards sunset by dusk · x, y pointer · pan, lift, zoom owner's camera
    // fog, bank, dew: how much mist, its left edge, its lower edge · veil 0 clear, 1 covered, 2 cleared again
    // near: how close the next landscape is
    const at = {t: 0, dusk: 0, x: 0, y: 0, pan: 0, lift: 0, zoom: 0, fog: 1, bank: -400, dew: 1e4, veil: 0, near: 0};
    const glides = new Map(), goals = new Map();
    let raf = 0, last = 0, beat = 0, clock = 0, speed = 0, until = 0, loop = false, side = 1, rise, frame = [0, 0, W, H], quality = 1, slow = 0, host, active = true, gone = false;

    const cam = () => [at.x + at.pan, at.y + at.lift, at.zoom];
    const hour = () => at.t + (.5 - at.t) * at.dusk;
    let heading, held;
    // While the mist closes, the sun behind it travels to its place over the next landscape and takes on its colour. There it waits for the picture.
    const bound = of => heading ? mix(held.get(of), of(heading, hour()), smooth(.5, 1, at.near)) : of(comp.view, hour());
    function paint() {
      if (!comp.view || comp.lost) return;
      comp.draw({t: hour(), cam: cam(), time: clock, fog: at.fog, bank: at.bank, dew: at.dew, brink: at.brink, theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light', frame, rise, veil: [at.veil, side], beacon: bound(sunAt).slice(0, 3), tone: bound(shine), haze: at.veil ? bound(mist) : undefined, alive: clamp(speed * 1.6), loft: at.loft ?? 0});
      onframe(api);
    }
    function wake() {
      if (!raf && active && host && comp.view && !document.hidden) raf = requestAnimationFrame(tick);
    }
    function tick(now) {
      raf = 0;
      if (!active || !host || document.hidden || comp.lost) return void (last = 0);
      const gap = last ? (now - last) / 1000 : 1 / 60, dt = Math.min(.05, gap);
      let busy = false;
      // A picture that cannot keep up gets fewer pixels, then hands back to the still print. A 30 Hz display is fine.
      slow = last && gap > .046 && gap < .5 ? slow + 1 : Math.max(0, slow - .25);
      // The picture was held up for a moment: whatever is under way goes on from where it stood.
      if (gap > .1 && beat < .05) for (const g of glides.values()) if (g.start) g.start += 1000 * (gap - dt);
      last = now; beat = gap;
      if (slow > 14 && query !== 'alps') {
        slow = 0;
        quality *= .7;
        if (quality < .45) return api.lose();
        fit();
      }
      const run = loop || now < until;
      speed += ((run ? 1 : 0) - speed) * -Math.expm1(-dt * (run ? 7 : 2.6));
      if (!run && speed < .02) speed = 0;
      clock += dt * speed;
      if (run || speed) busy = true;
      for (const [key, g] of glides) {
        g.start ??= now - 1000 * dt;
        const n = clamp((now - g.start) / g.ms);
        at[key] = g.from + (g.to - g.from) * g.curve(n);
        if (n >= g.soon) g.done(true);
        if (n === 1) glides.delete(key);
        busy = true;
      }
      for (const [key, [goal, rate, eps]] of goals) {
        const left = goal - at[key];
        if (Math.abs(left) < eps) { at[key] = goal; goals.delete(key); }
        else { at[key] += left * -Math.expm1(-dt * rate); busy = true; }
      }
      if (step(dt, clock)) busy = true;
      paint();
      if (busy) { Motion.stir(); wake(); } else last = 0;
    }
    function fit() {
      if (!host) return;
      const l = layout(), [x, y, w, h] = l.box;
      if (!(w > 0 && h > 0)) return;
      const px = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.6e6 / (w * h))) * quality;
      canvas.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
      const cw = Math.max(1, Math.round(w * px)), ch = Math.max(1, Math.round(h * px));
      if (canvas.width !== cw) canvas.width = cw;
      if (canvas.height !== ch) canvas.height = ch;
      frame = l.frame;
      api.k = w / frame[2];
      paint();
    }
    const sizes = new ResizeObserver(fit);
    const visibility = () => { last = 0; wake(); };
    document.addEventListener('visibilitychange', visibility);
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); cancelAnimationFrame(raf); raf = 0; if (!gone) onlost(); });
    canvas.addEventListener('webglcontextrestored', () => { comp.forget(); onrestored(); });

    const api = {
      canvas, at, k: 1, paint, wake, fit,
      get view() { return comp.view; },
      get clock() { return clock; },
      get hour() { return hour(); },
      // The mist between two landscapes as it looks at the upper edge
      get mist() { return mix(paper[document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'], bound(mist), .45); },
      get moving() { return raf !== 0; },
      get lost() { return comp.lost; },
      get gone() { return gone; },
      // An inactive picture keeps its state and draws nothing.
      get active() { return active; },
      set active(value) { if (active !== value) { active = value; last = 0; wake(); } },
      get frame() { return frame; },
      set frame(value) { frame = value; api.k = canvas.clientWidth / value[2]; },
      set rise(value) { rise = value; },
      prepare: (view, scale) => comp.prepare(view, scale),
      use(scene) { comp.use(scene); paint(); },
      // Puts the picture into another part of the page and shows it there at once.
      mount(el) {
        if (host) sizes.unobserve(host);
        host = el;
        if (!el) return canvas.remove();
        if (canvas.parentNode !== el) el.prepend(canvas);
        sizes.observe(el);
        fit();
      },
      glide(key, to, ms, curve = ease.inOut, soon = 1) { // soon: the part of the way after which it counts as done
        glides.get(key)?.done(false);
        glides.delete(key);
        goals.delete(key);
        if (!(ms > 0)) { at[key] = to; wake(); return Promise.resolve(true); }
        return new Promise(done => { glides.set(key, {from: at[key], to, ms, curve, soon, done}); wake(); });
      },
      follow(key, goal, rate = 6, eps = .004) {
        glides.get(key)?.done(false);
        glides.delete(key);
        goals.set(key, [goal, rate, eps]);
        wake();
      },
      play(ms) { until = Math.max(until, performance.now() + ms); wake(); },
      set loop(value) { loop = value; until = 0; wake(); },
      set side(value) { side = value; },
      set heading(value) {
        held = value && new Map([sunAt, shine, mist].map(of => [of, bound(of)]));
        heading = value;
        at.near = 0;
      },
      // Where a point of the print is now, in CSS pixels from the canvas corner, and how much larger it is.
      where(point, depth) {
        const [x, y, scale] = project(comp.view, depth, point, cam());
        return [(x - frame[0]) * api.k, (y - frame[1]) * api.k, scale];
      },
      sun() {
        const [x, y, radius, drop] = sunAt(comp.view, hour());
        return {x: (x - cam()[0] * .03 - frame[0]) * api.k, y: (y - cam()[1] * .03 - frame[1]) * api.k, r: radius * api.k, drop: drop * api.k};
      },
      // For good: this machine is too slow for it.
      lose() { gone = true; cancelAnimationFrame(raf); raf = 0; onlost(); comp.dispose(); },
      dispose() {
        gone = true; // the loss that follows is no news
        cancelAnimationFrame(raf);
        raf = 0;
        host = null;
        sizes.disconnect();
        document.removeEventListener('visibilitychange', visibility);
        comp.dispose();
        canvas.remove();
      },
    };
    return api;
  }

  return Object.freeze({W, H, ease, clamp, smooth, mix, still, zenith, compositor, stage});
})();
