/* The instruments of the laboratory: graduated glass tubes, traced ray by ray in front of the page. The result printed on the
   page bends in them, a lamp throws their shadow and the light they gather onto it. Zero rAF when idle. */
(()=>{
  'use strict';
  const hv=document.querySelector('.hero-visual[data-glass]'),cv=hv?.querySelector('.glass-canvas');
  if (!cv) return;
  const doc=document,root=doc.documentElement,stage=hv.querySelector('.glass-stage');
  const bench=doc.querySelector('[data-workbench]'),lab=hv.closest('.lab');
  const mq=(q)=>matchMedia(q),RM=mq('(prefers-reduced-motion: reduce)'),BAND=mq('(max-width: 680px)');
  const COARSE=mq('(pointer: coarse)'),flag=new URLSearchParams(location.search).get('gl');
  const FORMS=['grade','sleep','code'],POSE=[[-.35,.18],[.3,-.12],[.62,-.55]],TURN=2*Math.PI,RAD=Math.PI/180;
  // Radius and half thickness of each form: rays start at this lens, not at the camera. Then its distance to the page
  const SIZE=[[1,.23],[1.02,.45],[1.46,1.46]],LIFT=[.24,.26,.3],SCALE=[1,1,.84];
  // Where the object stands in the picture and how much of the scene the picture shows, in heights of the stage
  const view=[0,.03,.56];
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
  const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a)); return t*t*(3-2*t);};
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const now=()=>performance.now();
  // Colours in linear light, [night, paper]. tint: what the glass swallows per unit of thickness; shade and gather: the page in
  // the shadow of the glass and in the light it collects
  const lin=(list)=>list.split(' ').map((h)=>[1,3,5].map((i)=>(parseInt(h.slice(i,i+2),16)/255)**2.2));
  const PAL=[{bg:'#101E31',ink:'#E9E2D0',print:'#FAF6EB',sheen:'#FFD9C8',emit:'#FF6A42 #8E78FF #2FD9C2',tint:[[.42,.36,.3],[.42,.46,.24],[.9,.32,.36]],shade:[.72,.7,.64],gather:[.15,.155,.165],glow:[1.7,.4],body:.3},
    {bg:'#FAF6EB',ink:'#14283A',print:'#102633',sheen:'#FFF1E4',emit:'#D2401F #5B40C8 #0B8A7B',tint:[[.5,.62,.66],[.7,.8,.34],[1.4,.42,.5]],shade:[.5,.44,.36],gather:[.1,.1,.1],glow:[1.15,.3],body:0}]
    .map((p)=>({...p,bg:lin(p.bg)[0],ink:lin(p.ink)[0],print:lin(p.print)[0],sheen:lin(p.sheen)[0],emit:lin(p.emit)}));
  // body: what the glass gives back of the light it swallowed, uneven like tint, so that their product has the colour of the film;
  // glaze: the same colours on the matt material, [night, paper]
  const FILM=[{tint:[1.7,.22,.75],body:[.135,3.7,.74],sheen:lin('#8CF5CF')[0],glaze:[[.55,1.75,1.4],[.5,.93,.76]]},{tint:[.75,1.5,.2],body:[.61,.2,4.1],sheen:lin('#C6A6FF')[0],glaze:[[1.35,1,2.2],[.74,.6,.98]]}];
  const SCENE=`precision highp float;
uniform mat3 uRot;
uniform float uFormA,uFormB,uMorph,uWob,uTime,uBead;
uniform vec4 uArc,uNight,uEnds;
uniform vec2 uTip;
uniform vec3 uOrbit;
// Distances to the three materials: glass, enamel, ink. map() returns the nearest.
float gG,gE,gK;
vec3 nG,nE,nK;
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
// Piece of a tube around z. c: cos, sin of its middle; s: sin, cos of half its opening
float arc(vec3 p,vec2 c,vec2 s,float R,float r){
  p.xy=vec2(c.x*p.x-c.y*p.y,c.y*p.x+c.x*p.y);p.x=abs(p.x);
  float k=s.y*p.x>s.x*p.y?dot(p.xy,s):length(p.xy);
  return sqrt(max(dot(p,p)+R*R-2.*R*k,0.))-r;
}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
// Graduation: hair lines around a tube of radius r, every second or sixth one stronger, one of them a mark
float lines(vec3 p,float gap,float last,float major,float mark,float R,float r){
  float rim=length(vec2(length(p.xy)-R,p.z))-r;
  if(abs(rim)>.06)return abs(rim)-.02;
  float i=clamp(floor(atan(p.x,p.y)/gap+.5),-last,last),a=i*gap;
  return length(vec2(rim,cos(a)*p.x-sin(a)*p.y))-(abs(i-mark)<.5?.014:mod(i+last,major)<.5?.007:.0038);
}
// A ball of glass on the tube. No line runs through it.
void ball(vec3 p,vec2 at,float R,float r){
  float d=length(p-vec3(at*R,0.))-r;
  gG=smin(gG,d,.045);gK=max(gK,-d);
}
void gauge(vec3 p){
  vec3 foot=p-vec3(-.5233,-.5233,0.);
  gG=smin(arc(p,vec2(1.,0.),vec2(.70711,-.70711),.74,.118),length(foot)-.13,.06);
  gE=min(arc(p,uArc.xy,uArc.zw,.74,.025),length(foot)-.062);
  gK=lines(p,.4712389,5.,2.,1.,.74,.118); // the mark is the pass grade, 4
  ball(p,uTip,.74,.185+.025*uBead);
}
void ring(vec3 p){
  gG=length(vec2(length(p.xy)-.84,p.z))-.104;
  gE=arc(p,uNight.xy,uNight.zw,.84,.025);
  gK=lines(p,.2617994,12.,6.,99.,.84,.104);
  ball(p,uEnds.xy,.84,.15);
  ball(p,uEnds.zw,.84,.165+.025*uBead);
  vec3 n=vec3(p.xy-vec2(.194,.122),p.z*.42);
  gG=min(gG,smax(length(p)-.44,.398-length(n),.042));
}
void cube(vec3 p){
  // Stagger the corners as the blocks separate, then reseat them together
  float s=.19*uWob+.14*sin(3.14159*uMorph);
  s*=1.+.23*dot(clamp(p*8.,-1.,1.),vec3(.66,.35,.34));
  vec3 b=abs(p)-vec3(.33+s);
  float c=cos(s*2.),n=sin(s*2.);b.xy=vec2(c*b.x-n*b.y,n*b.x+c*b.y);
  gG=box(b,vec3(.265),.055);
  gE=box(p-vec3(.86,.74,.3),vec3(.14),.03);
  gK=9.;
}
float map(vec3 p){
  float id=uMorph<.5?uFormA:uFormB,wet=abs(2.*uMorph-1.),t=1.-wet,k=1.;
  t=uMorph>0.?t*t*(3.-2.*t):0.;
  k+=.9*t;
  if(id<.5)gauge(p*k);else if(id<1.5)ring(p*k);else cube(p*k);
  if(t>0.){
    // The instrument is drawn into a drop with a coloured heart, the next one flows out of it
    vec3 a=uOrbit*(1.-wet);
    float drop=smin(length(p)-.5,min(length(p-a)-.155,length(p+a)-.098),.28);
    gG=smin(gG/k+.3*t*t,drop+.8*wet*wet,.16+.16*t);
    gE=smin(gE/k+.12*t,length(p-a*.25)-.2+.5*wet,.14);
    gK=gK/k+.22*t;
  }
  if(uWob>.001)gG+=uWob*.032*sin(7.*p.x+uTime*5.)*sin(7.*p.y+uTime*4.)*sin(7.*p.z+uTime*6.);
  return min(gG,min(gE,gK));
}
// All three normals from one set of four samples. A loop, because software renderers inline map() at every call
void normals(vec3 p){
  nG=nE=nK=vec3(1e-9);
  for(int i=0;i<4;i++){
    vec3 e=i<1?vec3(1.,-1.,-1.):i<2?vec3(-1.,-1.,1.):i<3?vec3(-1.,1.,-1.):vec3(1.);
    map(p+e*.0011);nG+=e*gG;nE+=e*gE;nK+=e*gK;
  }
  nG=normalize(nG);nE=normalize(nE);nK=normalize(nK);
}
`;
  const LIGHT_VS=`// Every point is a photon from the lamp. z = 1: where it lands on the page behind the glass, z = 0: where it is missing.
attribute vec3 a;
uniform vec3 uL,uLx,uLy,uN,uNx,uNy,uGlow,uTint;
uniform vec2 uWall,uShift;
uniform float uExtent,uGain,uPoint,uBeam,uSatin;
varying vec4 vC;
// A weak lens on purpose: the real index would scatter the light long before the page. This one gathers it there.
const float LENS=1.085;
void main(){
  vec3 o=uL*1.8+(uLx*a.x+uLy*a.y)*uBeam,p=o,d=-uL,w=vec3(1.);
  float s=0.;bool hit=false,lost=false;
  for(int i=0;i<40;i++){
    float h=map(p);
    if(h<.002){hit=true;break;}
    p+=d*h;s+=h;
    if(s>3.8)break;
  }
  if(!hit)lost=true;
  else if(a.z<.5){p=o;w=vec3(0.);}
  else for(int b=0;b<2;b++){
    if(gE<=min(gG,gK)){w*=uGlow;break;}
    if(gK<=gG){lost=true;break;}
    normals(p);
    w*=smoothstep(.12,.55,-dot(d,nG)); // what grazes the glass goes elsewhere
    d=refract(d,nG,1./LENS);p-=nG*.006;
    float len=0.;bool inside=true,opaque=false;
    for(int r=0;r<3;r++){
      for(int i=0;i<24;i++){
        map(p);
        float o=min(gE,gK);
        if(o<.003){opaque=true;break;}
        if(-gG<.0015)break;
        o=max(min(-gG,o),.004);p+=d*o;len+=o;
      }
      if(opaque)break;
      normals(p);
      vec3 q=refract(d,-nG,LENS);
      if(dot(q,q)>.5){d=q;p+=nG*.006;inside=false;break;}
      d=reflect(d,nG);p-=nG*.006;
    }
    w*=exp(-uTint*len*.6)*(1.-uSatin);
    if(opaque&&gE<gK){w*=uGlow;break;}
    if(opaque||inside){lost=true;break;}
    hit=false;s=0.;
    for(int i=0;i<24;i++){
      float h=map(p);
      if(h<.002){hit=true;break;}
      p+=d*h;s+=h;
      if(s>2.6)break;
    }
    if(!hit)break;
  }
  float dn=dot(d,uN);
  p-=d*(uWall.x+dot(p,uN))/dn;
  gl_Position=lost||dn>-.12?vec4(3.,3.,0.,1.):vec4((vec2(dot(p,uNx),dot(p,uNy))-uShift)/uExtent,0.,1.);
  // The further a photon is thrown off its way, the thinner the light around it is spread
  float off=length(d+uL)*uWall.x,wide=1.+4.*smoothstep(.05,.2,off);
  gl_PointSize=uPoint*wide;
  vC=vec4(w*(1.-smoothstep(.09,.2,off)),1.-a.z)*uGain/(wide*wide);
}`;
  const LIGHT_FS=`precision mediump float;
varying vec4 vC;
void main(){vec2 p=gl_PointCoord*2.-1.;gl_FragColor=vC*exp(-dot(p,p)*3.6);}`;
  // One drum of the figure. uPair: places of its two glyphs on the sheet, uLine: the line the first one stands on
  const PRINT_FS=`precision highp float;
uniform sampler2D uSheet;
uniform vec4 uSpot,uPair;
uniform float uLine;
void main(){
  vec2 v=(gl_FragCoord.xy-uSpot.xy)/uSpot.zw-.5;
  float line=v.y+uLine,next=step(line,-.5);
  line+=next;
  float a=texture2D(uSheet,(mix(uPair.xy,uPair.zw,next)+vec2(v.x+.5,.5-line))/vec2(6.,3.)).a;
  gl_FragColor=vec4(a*step(abs(line),.5)*step(abs(v.x),.5)*(1.-smoothstep(.41,.5,abs(v.y))));
}`;
  const FS=`uniform vec2 uRes,uJit,uLamp,uWall,uShift,uPaper;
uniform vec3 uView,uEye,uBg,uTint,uBody,uEmit,uInk,uSheen,uBound,uPrint,uGather,uShade,uGlaze;
uniform float uTheme,uSatin,uClear,uFine,uSteps,uSweep,uEdge,uExtent,uSplit;
uniform sampler2D uLight,uFigure;
const float IOR=1.46;
float slot(float x,float w,float s){return 1.-smoothstep(w-s,w+s,abs(x));}
float fresnel(float c,float f){float k=1.-clamp(c,0.,1.),q=k*k;return f+(1.-f)*q*q*k;}
vec3 cam(vec3 v){return v*uRot;}
vec3 screen(vec3 c){return pow(max(c,0.),vec3(1./2.2));}
// Share of the lamp that reaches a place on the page: 1 undisturbed, 0 shadow, above 1 where the glass gathers it.
// q: place on the page in stage heights, seen from the middle of the object
vec3 beam(vec2 q){
  vec2 f=(q/uWall.y-uShift)/uExtent;
  vec4 s=texture2D(uLight,f*.5+.5);
  return (s.rgb-s.a)*4.*(1.-smoothstep(.8,.98,max(abs(f.x),abs(f.y))));
}
vec3 gather(vec3 l){l=max(l,0.);return uGather*mix(l,vec3(max(l.r,max(l.g,l.b))),.25);}
vec3 page(vec2 q){
  vec3 c=mix(uBg,uPrint,texture2D(uFigure,(q+uView.xy)/uPaper+.5).a),l=beam(q);
  return c*(1.+uShade*min(l,0.))+gather(l);
}
// The studio: a window, a strip, a zenith light and black flags. o: start of the ray, d: direction, seen by the camera
vec3 room(vec3 o,vec3 d){
  vec3 l=normalize(d+o*.3); // the lamps stand near, so flat faces catch only a part of them
  l=vec3(uLamp.x*l.x-uLamp.y*l.z,l.y,uLamp.y*l.x+uLamp.x*l.z);
  float up=l.y*.5+.5;
  vec3 c=mix(mix(vec3(.005,.011,.024),vec3(.035,.062,.105),up),mix(vec3(.6,.57,.52),vec3(1.,.985,.96),smoothstep(.05,.75,up)),uTheme);
  if(d.z<-.02){
    vec2 q=(o.xy-d.xy*max(uWall.x+o.z,.1)/d.z)*uWall.y;
    c=mix(c,page(q),1.-smoothstep(.55,1.3,length(q)));
  }
  c+=slot(l.x+.5,.3,.035)*slot(l.y-.52,.26,.035)*(1.-slot(l.x+.5,.012,.008))*mix(2.7,1.1,uTheme)*vec3(1.,.985,.96);
  c+=slot(l.x-.78-.1*l.y,.075,.02)*slot(l.y-.05,.62,.05)*mix(1.9,.5,uTheme)*uSheen;
  c+=smoothstep(.86,.95,l.y)*mix(1.3,.6,uTheme);
  c+=slot(l.x-uSweep,.09,.06)*slot(l.y-.1,.7,.2)*1.6;
  // On paper, glass is drawn by its dark edges
  float flag=slot(l.x+.88,.1,.05)+slot(l.x-.6,.06,.04)+slot(l.y+.74,.14,.08);
  return c*(1.-uTheme*.86*clamp(flag,0.,1.));
}
vec3 key(){return normalize(vec3(-.42*uLamp.x+.55*uLamp.y,.78,.55*uLamp.x+.42*uLamp.y));}
// Fired enamel and lacquer. lit: glows at night, air: 1 where no glass lies on top. A satin coat mirrors the lamp without an edge
vec3 paint(vec3 n,vec3 rd,vec3 tint,float lit,float air){
  vec3 v=cam(rd),m=cam(n),k=key();
  float nv=max(-dot(v,m),0.),wrap=clamp((dot(m,k)+.45)/1.45,0.,1.),lamp=dot(reflect(v,m),k);
  vec3 c=tint*(mix(.24+.9*wrap*wrap,.46+.78*wrap*wrap,uTheme)+.14*(1.-nv)+lit*(1.-uTheme)*(.12+.62*nv*nv*nv));
  return c+pow(max(lamp,0.),26.)*.41+air*fresnel(nv,.05)*smoothstep(-.3,1.,lamp)*1.5;
}
vec3 porcelain(vec3 p,vec3 n,vec3 rd,float core){
  vec3 v=cam(rd),m=cam(n),k=key();
  float nv=max(-dot(v,m),0.),wrap=clamp((dot(m,k)+.5)/1.5,0.,1.);
  vec3 body=mix(mix(vec3(.17,.2,.235),vec3(.86,.85,.82),uTheme)*uGlaze,uEmit*mix(1.15,1.,uTheme),smoothstep(.098,.089,core));
  return body*(.24+.86*wrap)+uSheen*pow(1.-nv,3.)*mix(.18,.1,uTheme)+pow(max(dot(reflect(v,m),k),0.),9.)*.1;
}
// Follows one ray through the glass. uFine: 0 one wall in, one wall out; 1 adds colour split and mirrors; 2 adds more
vec3 trace(vec3 p,vec3 rd){
  vec3 thr=vec3(1.),acc=vec3(0.),r;
  float dye=uClear;
  for(int b=0;b<3;b++){
    float g=gG,e=gE,k=gK;
    normals(p);
    if(e<=min(g,k))return acc+thr*paint(nE,rd,uEmit,1.,1.);
    if(k<=g)return acc+thr*paint(nK,rd,uInk,0.,1.);
    vec3 n=nG;
    if(uSatin>0.){
      acc+=thr*uSatin*porcelain(p,n,rd,e);thr*=1.-uSatin;
      if(uSatin>.99)return acc;
    }
    float F=fresnel(-dot(rd,n),.05);
    acc+=thr*F*room(cam(p),cam(reflect(rd,n)))*mix(vec3(1.),uSheen,.35);
    thr*=1.-F;
    rd=refract(rd,n,1./IOR);p-=n*.004;
    bool free=false;
    for(int s=0;s<3;s++){
      if(float(s)>uFine)break;
      float len=0.;bool stop=false;
      for(int i=0;i<36;i++){
        if(float(i)>10.+13.*uFine)break;
        map(p);
        float o=dye<0.?gK:min(gE,gK);
        if(o<.0025){stop=true;break;}
        if(-gG<.001)break;
        o=max(min(-gG,o),.0035);p+=rd*o;len+=o;
      }
      // What thick glass swallows it gives back in part as its own colour
      vec3 through=exp(-uTint*len);
      acc+=thr*(1.-through)*uBody;thr*=through;
      bool enamel=gE<gK;
      normals(p);
      if(stop){
        if(!enamel)return acc+thr*paint(nK,rd,uInk,0.,0.);
        acc+=thr*(1.-dye)*paint(nE,rd,uEmit,1.,0.);
        if(dye<=0.)return acc;
        // Clear look: the enamel turns into dyed glass and the ray goes on behind it
        acc+=thr*dye*uEmit*mix(.2,.06,uTheme);
        thr*=dye*pow(uEmit*1.1+.02,vec3(.7));dye=-1.;
        continue;
      }
      r=refract(rd,-nG,IOR);
      if(dot(r,r)>.5){free=true;break;}
      rd=reflect(rd,nG);p-=nG*.004;
    }
    if(!free)return acc+thr*room(cam(p),cam(rd));
    if(uFine<.5)return acc+thr*room(cam(p),cam(r));
    // Every sample splits the colours a little differently: together they are a spectrum, not three ghosts
    vec3 red=refract(rd,-nG,IOR*(1.-uSplit)),blue=refract(rd,-nG,IOR*(1.+uSplit));
    if(dot(red,red)<.5)red=r;
    if(dot(blue,blue)<.5)blue=r;
    thr*=1.-.6*fresnel(dot(rd,nG),.04);
    p+=nG*.004;
    bool again=false;vec3 q=p;
    if(float(b)<uFine)for(int i=0;i<28;i++){
      float d=map(q);
      if(d<.0014){again=true;break;}
      q+=r*d;
      if(dot(q,q)>uBound.x*uBound.x&&dot(q,r)>0.)break;
    }
    if(!again){vec3 o=cam(p);return acc+thr*vec3(room(o,cam(red)).r,room(o,cam(r)).g,room(o,cam(blue)).b);}
    p=q;rd=r;map(p);
  }
  return acc+thr*room(cam(p),cam(rd));
}
void main(){
  vec2 at=gl_FragCoord.xy+uJit,uv=(at-.5*uRes)/uRes.y-uView.xy,rim=min(at,uRes-at)/uRes.y;
  // The light on the page first: texture reads stay outside every branch
  vec3 l=beam(uv)*smoothstep(0.,.09,min(rim.x,rim.y)),rc=normalize(vec3(uv*uView.z,-1.)),rd=uRot*rc,ro=uEye;
  float b=dot(ro,rd),h=b*b-dot(ro,ro)+uBound.x*uBound.x;
  vec4 o=vec4(0.);
  if(h>0.){
    h=sqrt(h);
    vec2 z=(vec2(-uBound.y,uBound.y)-ro.z)/rd.z;
    float t=max(-b-h,min(z.x,z.y)),end=min(-b+h,max(z.x,z.y)),dm=9.,tm=t;
    bool hit=false;vec3 p;
    for(int i=0;i<80;i++){
      if(t>end||float(i)>=uSteps)break;
      p=ro+rd*t;
      float d=map(p);
      if(d<dm){dm=d;tm=t;}
      if(d<.0006*t){hit=true;break;}
      t+=d*uBound.z;
    }
    float cov=hit?1.:1.-smoothstep(0.,uEdge*uView.z/uRes.y*tm,dm);
    if(cov>0.){
      if(!hit){p=ro+rd*tm;map(p);}
      // Highlights roll off at night; paper white stays paper white
      vec3 v=max(trace(p,rd),0.);
      v=mix(mix(v,1.-exp(-(v-.5)/.5)*.5,step(.5,v)),min(v,vec3(1.)),uTheme);
      o=vec4(min(screen(v),vec3(1.)),1.)*cov;
    }
  }
  // Shadow takes light from the page as the screen counts it, gathered light lies on top
  vec3 day=screen(1.+uShade*min(l,0.)),g=gather(l);
  float dark=1.-min(day.r,min(day.g,day.b)),k=max(g.r,max(g.g,g.b)),lit=min(pow(k,1./2.2),1.);
  vec4 under=vec4((day-1.+dark)*screen(uBg),dark)*(1.-lit)+vec4(screen(g/max(k,1e-4)),1.)*lit;
  gl_FragColor=o+(1.-o.a)*under;
}`;

  let gl,glass,light,press,built,ready=false,started=false,soft=false,canLive=false,photons=0;
  let tier='',state='',raf=0,last=0,lastIn=-1e9,visible=true,near=!window.IntersectionObserver,seen=near,closed=false,dirty=false;
  let W=0,H=0,band=BAND.matches,rect=null,middle=0,rT=0,rest=0,places=[],printed='';
  let A=0,B=0,m=0,tw=null,sweepT=-1,wob=0,shown=-1,pass=0,fling=null,rested=null;
  let dragV=0,drag=null,swipe=null,suppress=false;
  let qAdj=0,stepAdj=0,ema=0,slow=0,fast=0,rolling=false;
  try {[qAdj,stepAdj]=JSON.parse(sessionStorage.getItem('mp-glq'))||[0,0];} catch {/* optional */}
  const stats={tier:'',renderer:'',frames:0,lastFrameMs:0,backing:[0,0],qMove:0};
  const V={}; // uniform values by name

  const S=(k,c,x=0)=>({k,c,x,v:0,t:x});
  const yaw=S(120,22),pit=S(120,22),px=S(170,26),py=S(170,26),free=S(80,14.5);
  const grip=S(260,26); // the bead swells under the hand
  const twist=S(132,18),kick=S(90,9.5),knock=S(400,9),base=S(120,16,1),scr=S(140,24),th=S(110,21);
  // The filled tube follows the slider within two frames and swings a little past it, like a liquid
  const grade=S(1100,54,.88),onset=S(1100,60,345),length=S(1100,60,120),wakeAt=S(1100,60,105),bed=S(1100,60,342.5);
  const clear=S(160,25),satin=S(160,25),lamp=S(420,40),mint=S(160,25),violet=S(160,25);
  const DEMO=[grade,onset,length,wakeAt,bed,clear,satin,lamp,mint,violet];
  const SPR=[twist,free,yaw,pit,px,py,grip,kick,knock,base,scr,th,...DEMO];
  const moving=(s)=>Math.abs(s.x-s.t)>1e-3||Math.abs(s.v)>1e-3;
  const snap=(s)=>{s.x=s.t; s.v=0;};
  const bump=(a)=>{kick.v+=a*17;};
  const touch=()=>band||COARSE.matches;
  const qMove=()=>clamp(.75+qAdj,touch()?.35:.5,touch()?1:.85);
  const paper=()=>(root.dataset.theme==='light'?1:0);
  const selected=()=>Math.max(0,FORMS.indexOf(bench?.dataset.selection));
  const live=()=>tier==='live';
  const canRender=()=>live()&&started&&!closed&&visible&&!doc.hidden;
  const setState=(s)=>{if (s!==state) hv.dataset.glassState=state=s;};
  const setTier=(t)=>{hv.dataset.glassTier=stats.tier=tier=t;};
  // Samples per pixel once the object rests; a dense screen needs fewer
  const samples=()=>soft?1:touch()?3:(devicePixelRatio||1)>1.5?6:9;
  function setForm(id) {if (id!==shown) hv.dataset.glassForm=FORMS[shown=id];}
  function pose(id,hard) {[yaw.t,pit.t]=POSE[id]; if (hard) {snap(yaw); snap(pit);}}
  function show(id) {tw=null; A=B=id; m=closed?.5:0; pose(id,true); setForm(id);}
  const pair=(a)=>[Math.cos(a*RAD),Math.sin(a*RAD)],rev=(a)=>pair(a).reverse(); // cosine and sine: the shader never needs an angle

  // Everything the programs need to know about this moment
  function describe(fine,w,h,sample) {
    const T=clamp(th.x),[N,P]=PAL,tc=touch(),still=!live(),turn=m*(1-m)*4,zoom=view[2];
    const Y=yaw.x+.45*px.x+free.x+.9*scr.x+twist.x+turn*.98;
    const X=pit.x+.3*py.x+.3*scr.x-.48*turn;
    const cy=Math.cos(Y),sy=Math.sin(Y),cp=Math.cos(X),sp=Math.sin(X);
    const R=[cy,sp*sy,-cp*sy,0,cp,sp,sy,-sp*cy,cp*cy];
    const obj=(a,b,c)=>[0,1,2].map((i)=>R[i]*a+R[i+3]*b+R[i+6]*c);
    const k=still||band?0:.5*ss(.42,.86,scr.x),mm=m<.5?Math.max(m,k):Math.min(m,1-k); // leaving a desk screen it melts
    const of=(a)=>mm>0?mix([a[A]].flat(),[a[B]].flat(),mm):[a[A]].flat();
    const at=(key)=>of([0,1,2].map((i)=>mix(N[key][i],P[key][i],T)));
    const sc=base.x*(1+kick.x)*of(SCALE)[0],E=4.2/sc,orbit=mm*Math.PI*2.32-3;
    let [radius,thick]=mm>0?SIZE[2]:SIZE[A];
    if (wob) {const room=A===2?.3:.04; radius+=room; thick+=room;}
    const swing=16*knock.x,va=clamp(-135+270*grade.x-swing,-138,138),half=clamp(length.x,0,360)/2;
    const angle=clamp(lamp.x,-1,1)*.8+turn*.8+twist.x*.32,lx=Math.cos(angle),ly=Math.sin(angle);
    // The page lies behind: the more an instrument turns its edge to it, the further it is lifted off
    const D=of(LIFT)[0]+(A===2?1:Math.sqrt(1-Math.min(1,(cy*cp)**2)))*.98+.3*turn;
    // At rest every sample takes its light from another place of the lamp: soft edges, and no grain
    const soften=fine?.03*Math.sqrt(sample/samples()):0,L=[-.3+.85*Math.sin(clamp(lamp.x,-1,1)*.8)+soften*Math.cos(sample*2.4),.42+soften*Math.sin(sample*2.4),.86],n=Math.hypot(...L),e=Math.hypot(L[0],L[1]);
    for (const i in L) L[i]/=n;
    const beam=radius+.06,extent=(radius+.36)*1.12;
    const green=clamp(mint.x),purple=clamp(violet.x),all=green+purple,weight=Math.max(1,all);
    const look=(own,key,of=(film)=>film[key])=>own.map((v,j)=>v*(1-all/weight)+(of(FILM[0])[j]*green+of(FILM[1])[j]*purple)/weight);
    const gapT=beam/photons/extent*MAP,point=clamp(gapT*5.3,8,16),emit=at('emit'),glow=mix(N.glow,P.glow,T);
    Object.assign(V,{
      uRot:R,uFormA:A,uFormB:B,uMorph:mm,uWob:wob,uBead:clamp(grip.x,0,1.2),uTime:now()/670%TURN,
      uOrbit:obj(Math.cos(orbit),.94*Math.sin(orbit),.32*Math.cos(orbit*2)),
      uArc:[...pair((va-135)/2),...rev((va+135)/2)],uTip:rev(va),
      uNight:[...pair(onset.x+half),...rev(Math.max(0,half-swing/2))],uEnds:[...rev(wakeAt.x-swing/2),...rev(bed.x+swing/2)],
      uL:obj(...L),uLx:obj(L[1]/e*n,-L[0]/e*n,0),uLy:obj(-L[0]*L[2]/e*n,-L[1]*L[2]/e*n,e/n),uBeam:beam,uPoint:point,
      uN:obj(0,0,1),uNx:obj(1,0,0),uNy:obj(0,1,0),uWall:[D,1/(zoom*(E+D))],uShift:[-L[0]/L[2]*D,-L[1]/L[2]*D],uExtent:extent,
      // One undisturbed field of photons adds up to a quarter of the channel: room for light four times as bright
      uGain:.25*gapT*gapT/L[2]/(.86*(point/2)**2),uSplit:.013,uPaper:[SPAN,1],
      uRes:[w,h],uView:view,uEye:obj(0,0,E),uBg:mix(N.bg,P.bg,T),uPrint:mix(N.print,P.print,T),uInk:mix(N.ink,P.ink,T),
      uShade:mix(N.shade,P.shade,T),uGather:mix(N.gather,P.gather,T),
      uSheen:look(mix(N.sheen,P.sheen,T),'sheen'),uTint:look(at('tint'),'tint'),uGlaze:look([1,1,1],'glaze',(film)=>mix(...film.glaze,T)),uEmit:emit,uBody:look(emit,'body').map((v)=>v*(N.body+(P.body-N.body)*T)),uGlow:emit.map((v)=>v*glow[0]+glow[1]),
      uLamp:[lx,ly],uTheme:T,uSatin:clamp(satin.x),uClear:clamp(clear.x),
      uSweep:sweepT>=0?-1.35+2.7*clamp((now()-sweepT)/700):-9,
      uFine:fine&&soft?0:tc?(qAdj<-.25?0:qAdj<0?1:2):fine?2:qAdj<0?0:1,uSteps:fine?(soft?56:80):clamp((tc?48:64)+stepAdj,40,64),
      uEdge:fine&&!soft?.7:1.4,uBound:[radius,thick,mm>0||wob?.82:1],
    });
  }

  /* The print the glass bends: the drums of the page, set from a sheet of glyphs whenever one of them has turned */
  const MAP=256,GLYPHS='0123456789:.csvjon',EM=[.86,1.4],SPAN=1.6;
  function setPrint() {
    const lines=globalThis.LabFigure?.lines||[],state=(globalThis.LabFigure?.version||0)+':'+W+':'+H;
    if (state===printed) return;
    printed=state;
    const {width,height}=press;
    gl.bindFramebuffer(gl.FRAMEBUFFER,press.target); gl.viewport(0,0,width,height);
    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    lines.forEach((line,n)=>line.cells.forEach((cell,i)=>{
      if (Math.abs(cell.y)>=1||!places[n]) return;
      const {size,at}=places[n],w=size*EM[0]/SPAN*width,h=size*EM[1]*height,x=(at[i][0]/SPAN+.5)*width-w/2,y=(at[i][1]+.5)*height-h/2;
      const spot=(g)=>{const k=g?GLYPHS.indexOf(g):99; return [k%6,k/6|0];}; // off the sheet there is nothing
      gl.viewport(Math.floor(x),Math.floor(y),Math.ceil(w)+1,Math.ceil(h)+1);
      Object.assign(V,{uSpot:[x,y,w,h],uPair:[...spot(cell.a),...spot(cell.b)],uLine:cell.y});
      use(press); fill();
    }));
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  // The font of the page is known only after its first layout
  function castGlyphs() {
    const line=globalThis.LabFigure?.lines[0].el;
    if (!line) return;
    const em=touch()?230:420,c=doc.createElement('canvas'),x=c.getContext('2d'),font=getComputedStyle(line),w=em*EM[0],h=em*EM[1];
    c.width=6*w; c.height=3*h;
    x.font=`${font.fontWeight} ${em}px ${font.fontFamily}`; x.textAlign='center';
    const {fontBoundingBoxAscent:up,fontBoundingBoxDescent:down}=x.measureText('0');
    [...GLYPHS].forEach((glyph,i)=>x.fillText(glyph,(i%6+.5)*w,((i/6|0)+.5)*h+(up-down)/2));
    texture(2); gl.texImage2D(gl.TEXTURE_2D,0,gl.ALPHA,gl.ALPHA,gl.UNSIGNED_BYTE,c);
  }

  /* One picture. At rest pass > 1 averages a shifted sample into the picture on the canvas. In motion every
     picture is shifted and mixed into the last one: smooth edges at a small size, and a trace of motion blur. */
  function draw(fine,n=1) {
    if (!ready||!W||!H) return;
    const t0=now(),still=!live(),tc=touch();
    // Moving frames keep a small budget. At rest a desk screen gets its own pixels, a phone twice the CSS size.
    const maxDpr=!fine?(tc?2:1.5):tc?(band&&!soft?2:1.25):still||soft?1.5:2,budget=fine&&!tc&&!still&&!soft?2.4e6:1.1e6;
    const q=fine?(still&&soft?.75:1):qMove(),dpr=Math.min(devicePixelRatio||1,maxDpr)*q;
    const f=Math.min(1,Math.sqrt(budget/(W*H*dpr*dpr)))*dpr;
    const w=Math.max(1,Math.floor(W*f)),h=Math.max(1,Math.floor(H*f));
    const over=cv.width===w&&cv.height===h&&(fine?n>1:rolling),shift=fine?n-1:stats.frames%8;
    if (cv.width!==w) cv.width=w;
    if (cv.height!==h) cv.height=h;
    describe(fine,w,h,n-1); setPrint();
    if (fine||!tc||stats.frames%2) { // while a phone moves, the light on the page may be one frame old
      gl.bindFramebuffer(gl.FRAMEBUFFER,light.target); gl.viewport(0,0,MAP,MAP);
      gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
      use(light); gl.bindBuffer(gl.ARRAY_BUFFER,light.grid); gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0); gl.drawArrays(gl.POINTS,0,photons*photons*2);
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    if (over) {
      gl.enable(gl.BLEND); gl.blendColor(0,0,0,fine?1/n:.5); gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA);
    }
    V.uJit=[shift*.7549%1,shift*.5698%1].map((v)=>shift?v-.5:0);
    if (fine) V.uSplit=.006+.026*((n-1)*.618%1);
    use(glass); gl.viewport(0,0,w,h); fill();
    gl.disable(gl.BLEND);
    Object.assign(stats,{frames:stats.frames+1,lastFrameMs:now()-t0,backing:[w,h],qMove:qMove()});
  }
  function fill() {gl.bindBuffer(gl.ARRAY_BUFFER,glass.triangle); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0); gl.drawArrays(gl.TRIANGLES,0,3);}
  function use(p) {
    gl.useProgram(p.id);
    for (const [name,set] of p.uniforms) set(V[name]);
  }
  // A sharp picture at once, for everything that is not a running animation; the smoothing samples follow
  function refresh() {
    clearTimeout(rest);
    if (!ready) return;
    dirty=!visible||doc.hidden;
    if (dirty) return;
    draw(true);
    if (canRender()) {pass=1; wake(false);} else rest=setTimeout(()=>{for (let n=2; n<=samples(); n++) draw(true,n);},60);
  }

  function settle() {
    fling=tw=null; SPR.forEach(snap);
    A=B; m=0;
    sweepT=-1; wob=dragV=0; free.x=free.t=0;
  }
  function halt() {if (raf) cancelAnimationFrame(raf); raf=0; rolling=false;}
  function wake(input=true) {
    if (input) {lastIn=now(); rested=null;}
    if (!raf&&canRender()) {last=now(); rolling=false; raf=requestAnimationFrame(frame);}
  }
  // The instrument falls into the drop faster than the next one grows out of it; same speed where both meet
  const curve=(k)=>k<.4?.5*(k/.4)**1.25:1-.5*((1-k)/.6)**1.9,uncurve=(v)=>.4*(2*v)**.8;
  function step(dt,t) {
    if (fling) {
      const k=clamp((t-fling.t0)/850);
      free.x=free.t=k<1?fling.at(k):0; free.v=0;
      if (k>=1) fling=null;
    }
    // Small integration steps keep spring damping consistent across refresh rates.
    const steps=Math.max(1,Math.ceil(dt*240)),h=dt/steps;
    for (const s of SPR) {
      for (let i=0;i<steps;i++) {
        s.v+=(-s.k*(s.x-s.t)-s.c*s.v)*h;
        s.x+=s.v*h;
      }
    }
    if (tw) {
      const k=clamp(tw.u0+(t-tw.t0)/tw.dur);
      m=tw.intro?.5+.5*(1-(1-k)**3):curve(k);
      if (k>=1) {A=B; m=0; tw=null;}
    }
    if (sweepT>=0&&t-sweepT>=700) sweepT=-1;
    if (wob&&(wob*=Math.exp(-4*dt))<.02) wob=0;
  }
  const busy=()=>tw||fling||sweepT>=0||wob||drag?.on||SPR.some(moving);
  function adapt(d) {
    ema=ema?ema*.9+d*.1:d;
    slow=ema>22?slow+1:0; fast=ema<12?fast+1:0;
    if (slow<30&&fast<90) return;
    if (!slow) qAdj+=qMove()<.85?.05:0; else if (qMove()>(touch()?.35:.5)) qAdj-=.1; else stepAdj=Math.max(stepAdj-8,-24);
    slow=fast=0;
    try {sessionStorage.setItem('mp-glq',JSON.stringify([qAdj,stepAdj]));} catch {/* optional */}
  }
  function frame(t) {
    raf=0;
    if (!canRender()) return;
    Motion.stir(); // no other engine starts while this one moves
    const d=t-last,counting=globalThis.LabFigure?.step(t);
    last=t;
    if (rolling) adapt(d);
    step(clamp(d/1000,0,.064),now());
    if (counting||(busy()&&now()-lastIn<=900)||(rolling&&touch()&&now()-lastIn<=300)) {draw(false); pass=0; rolling=true; setState('live');}
    else {
      // Rest: one sharp picture, then a few shifted samples smooth every edge, then zero rAF
      if (!pass) settle();
      draw(true,++pass); rolling=false;
      if (pass>=samples()) {pass=0; setState(rested?'live':'idle'); rested?.(); rested=null; return;}
    }
    raf=requestAnimationFrame(frame);
  }

  // A -> drop -> B; a retarget mirrors through the drop
  function select(id) {
    if (id<0) return;
    if (!canRender()) {show(id); refresh(); return;}
    if ((tw&&id===B)||(!tw&&m===0&&id===A)) return;
    let u0=0;
    if (m>0) {if (m>=.5) {A=B; m=1-m;} u0=uncurve(m);}
    B=id; tw={t0:now(),dur:560,u0};
    setForm(id); pose(id); bump(-.06); sweepT=now();
    wake();
  }

  function redrawDemo() {
    if (canRender()) wake();
    else {DEMO.forEach(snap); refresh();}
  }
  const minute=(n)=>((n%1440)+1440)%1440;
  function clockTarget(s,n) {
    const angle=minute(n)/4;
    s.t=s.x+((angle-s.x+180)%360+360)%360-180;
  }
  function onDemo({detail={}}) {
    const {average,length:minutes,wake:at,bed:toBed,onset:asleep}=detail;
    if (Number.isFinite(average)) {
      const value=clamp(average,1,6); grade.t=(value-1)/5; hv.dataset.demoAverage=String(value);
    }
    if (Number.isFinite(minutes)) {const value=clamp(minutes,0,1440); length.t=value/4; hv.dataset.demoLength=String(value);}
    for (const [name,s,value] of [['Wake',wakeAt,at],['Bed',bed,toBed],['Onset',onset,asleep]]) {
      if (Number.isFinite(value)) {clockTarget(s,value); hv.dataset['demo'+name]=String(minute(value));}
    }
    redrawDemo();
  }
  function onLook({detail={}}) {
    const {material,light:value,palette}=detail;
    if (['default','clear','satin'].includes(material)) {
      clear.t=material==='clear'?1:0; satin.t=material==='satin'?1:0; hv.dataset.lookMaterial=material;
    }
    if (Number.isFinite(value)) {lamp.t=clamp(value,-1,1); hv.dataset.lookLight=String(lamp.t);}
    if (['original','mint','violet'].includes(palette)) {
      mint.t=palette==='mint'?1:0; violet.t=palette==='violet'?1:0; hv.dataset.lookPalette=palette;
    }
    redrawDemo();
  }

  const box=()=>(rect||=stage.getBoundingClientRect());
  // The pointer in the picture, from the middle of the object, one unit as large as in the scene
  function spot(e) {
    const r=box(),[x,y,zoom]=view;
    return [(e.clientX-r.left-r.width/2)/r.height-x,(r.top+r.height/2-e.clientY)/r.height-y].map((v)=>v*4.2*zoom);
  }
  // Where the line of sight meets the plane of the dial
  function aim(e) {
    const [x,y]=spot(e).map((v)=>v/4.2),R=V.uRot,eye=V.uEye,d=[0,1,2].map((i)=>R[i]*x+R[i+3]*y-R[i+6]),t=-eye[2]/d[2];
    return [eye[0]+d[0]*t,eye[1]+d[1]*t];
  }
  const ui=(e)=>e.target.closest('a,button,input,select,label,summary,details,[data-hero-demo]');
  const hit=(e)=>Math.hypot(...spot(e))<1.06&&!ui(e);
  const angle=([x,y])=>Math.atan2(x,y)/RAD,bead=()=>(A?V.uEnds.slice(2).map((v)=>v*.84):V.uTip.map((v)=>v*.74));
  function onBead(e) {
    if (A===2||tw||!V.uRot) return false;
    const p=aim(e),q=bead();
    return Math.hypot(p[0]-q[0],p[1]-q[1])<.27;
  }
  function pull(e) {
    bench.dispatchEvent(new CustomEvent('benchturn',{detail:{form:FORMS[A],degrees:(angle(aim(e))+drag.off+540)%360-180}}));
  }
  function onMove(e) {
    if (drag&&!(e.buttons&1)) onUp(e); // let go outside the picture
    if (swipe?.id===e.pointerId) {
      swipe.x=e.clientX; swipe.y=e.clientY;
      if (canRender()) {
        twist.t=clamp((swipe.x-swipe.x0)*4.2/H,-2.7,2.7);
        py.t=clamp((swipe.y-swipe.y0)*3/H,-1,1);
        wake();
      }
    }
    if (e.pointerType==='touch') return;
    const ready=live()&&started,held=ready&&!!(drag?.bead||(!drag&&!ui(e)&&onBead(e)));
    hv.classList.toggle('is-over-object',ready&&hit(e)); hv.classList.toggle('is-over-bead',held);
    if (!ready) return;
    grip.t=held?1:0;
    if (drag?.bead) pull(e);
    else if (drag) {
      if (!drag.on&&Math.abs(e.clientX-drag.x0)>6) {drag.on=true; fling=null; try {hv.setPointerCapture(drag.id);} catch {/* ignore */}}
      if (drag.on) {
        const dx=e.clientX-drag.x,dts=Math.max(.008,(e.timeStamp-drag.ts)/1000);
        free.x+=dx*.008; free.t=free.x; free.v=0; dragV=clamp((dragV+dx*.008/dts)/2,-40,40);
        drag.x=e.clientX; drag.ts=e.timeStamp;
      }
    }
    // While the bead is pulled the instrument holds still, otherwise its scale would run away from the hand
    const r=box();
    if (!drag?.bead) {px.t=clamp((e.clientX-r.left)/r.width*2-1,-1,1); py.t=clamp((e.clientY-r.top)/r.height*2-1,-1,1);}
    wake();
  }
  // A throw takes as many turns as its speed is worth and lands face-on; a slow release springs back
  function letGo(v) {
    const to=TURN*Math.round((free.x+v*.28)/TURN),way=to-free.x,n=v*.85/way;
    if (n>1.4) fling={t0:now(),at:(k)=>to-way*(1-k)**Math.min(n,6)}; else {free.t=to; free.v=v;}
    dragV=0;
  }
  const onLeave=()=>{if (drag) return; hv.classList.remove('is-over-object','is-over-bead'); px.t=py.t=grip.t=0; if (live()) wake();};
  // A sideways swipe belongs to the instrument, whatever the finger drifts to afterwards; any other one scrolls. Browsers ask only once.
  function onDrag(e) {
    if (!swipe||!e.cancelable) return;
    const {clientX,clientY}=e.touches[0];
    swipe.own??=e.touches.length===1&&Math.abs(clientX-swipe.x0)>Math.abs(clientY-swipe.y0);
    if (swipe.own) {e.preventDefault(); hv.dataset.turned='';} // whoever has turned it needs no hint
  }
  function onDown(e) {
    suppress=false;
    if (!live()||ui(e)) return;
    if (e.pointerType==='touch') {if (e.isPrimary) swipe={id:e.pointerId,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,t0:e.timeStamp};}
    else if (!e.button&&onBead(e)) {
      drag={id:e.pointerId,bead:true,off:angle(bead())-angle(aim(e))}; hv.setPointerCapture(e.pointerId);
    } else if (!e.button&&hit(e)) drag={id:e.pointerId,x0:e.clientX,x:e.clientX,ts:e.timeStamp};
  }
  function onUp(e) {
    if (swipe?.id===e.pointerId) {
      const dx=swipe.x-swipe.x0,dy=swipe.y-swipe.y0;
      // A flick brings the next instrument, a slow turn swings back
      if (e.type!=='pointercancel'&&e.timeStamp-swipe.t0<450&&Math.abs(dx)>=45&&(swipe.own||Math.abs(dx)>Math.abs(dy)*1.25)) {
        const id=(selected()+(dx<0?1:FORMS.length-1))%FORMS.length;
        bench?.querySelector('[data-select="'+FORMS[id]+'"]')?.click();
      }
      suppress=Math.abs(dx)>10;
      twist.t=py.t=0;
      if (canRender()) wake();
      swipe=null;
    }
    if (drag?.bead) {suppress=true; grip.t=0;} else if (drag?.on) {suppress=true; letGo(e.timeStamp-drag.ts>60?0:dragV);}
    if (drag) {drag=null; wake();}
  }
  function onClick(e) {
    if (suppress) {suppress=false; return;}
    if (live()&&started&&hit(e)) {wob=1; sweepT=now(); twist.v+=13; knock.v+=18; bump(-.08); wake();}
  }

  function measure() {
    const r=rect=stage.getBoundingClientRect();
    middle=r.top+scrollY+r.height/2;
    printed='';
    places=(globalThis.LabFigure?.lines||[]).map(({el,cells})=>({size:parseFloat(getComputedStyle(el).fontSize)/stage.offsetHeight,at:cells.map((cell)=>{
      const b=cell.el.getBoundingClientRect();
      return [(b.left+b.width/2-r.left-r.width/2)/r.height,(r.top+r.height/2-b.top-b.height/2)/r.height];
    })}));
    // Number and object keep their proportion on every screen: the tube runs between the outer digits and the inner ones
    if (places[0]) view[2]=1/(4.2*.79*places[0].size);
  }
  // The object turns with the page: it comes in from one side, stands face-on in the middle and leaves to the other
  const travel=()=>clamp((scrollY+innerHeight/2-middle)/innerHeight,-1,1);
  function onScroll() {
    rect=null;
    if (!live()) return;
    scr.t=travel();
    wake();
  }
  function onTheme() {
    const t=paper();
    if (t===th.t) return;
    th.t=t;
    // Theme circle or still: draw now for the new snapshot
    if (canRender()&&!root.classList.contains('theme-vt')) wake(); else {snap(th); refresh();}
  }
  function pickTier() {
    if (tier==='fallback') return;
    const t=canLive&&!RM.matches?'live':'still';
    if (t===tier) return;
    setTier(t);
    if (!started) return;
    release(); halt(); scr.t=0; settle(); refresh();
    setState(live()?'idle':'still');
  }
  function fallback(msg) {
    if (msg) console.warn('HeroGL fallback:',msg);
    release(); halt(); ready=started=false; setTier('fallback'); setState('fallback'); setForm(selected()); built?.();
  }

  function buffer(data) {
    const b=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
    return b;
  }
  // Every picture keeps its own unit: 0 light on the page, 1 print, 2 glyphs
  function texture(unit,width,height) {
    const t=gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(t,gl.createTexture());
    for (const side of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(t,side,gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(t,side,gl.CLAMP_TO_EDGE);
    if (!width) return null;
    gl.texImage2D(t,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    const target=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,target); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,t,gl.getParameter(gl.TEXTURE_BINDING_2D),0);
    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
    return target;
  }
  // Setters for exactly the uniforms the compiler kept
  function reflect(p) {
    p.uniforms=Array.from({length:gl.getProgramParameter(p.id,gl.ACTIVE_UNIFORMS)},(_,i)=>{
      const {name,type}=gl.getActiveUniform(p.id,i),at=gl.getUniformLocation(p.id,name);
      const size={[gl.FLOAT_VEC2]:2,[gl.FLOAT_VEC3]:3,[gl.FLOAT_VEC4]:4}[type],unit=['uLight','uFigure','uSheet'].indexOf(name);
      return [name,type===gl.FLOAT_MAT3?(v)=>gl.uniformMatrix3fv(at,false,v):unit>=0?()=>gl.uniform1i(at,unit):size?(v)=>gl['uniform'+size+'fv'](at,v):(v)=>gl.uniform1f(at,v)];
    });
  }
  function setup() {
    [glass,light,press].forEach(reflect);
    gl.enableVertexAttribArray(0);
    glass.triangle=buffer([-1,-1,3,-1,-1,3]);
    photons=soft?48:touch()?72:128;
    const grid=[];
    for (let z=0;z<2;z++) for (let i=.5;i<photons;i++) for (let j=.5;j<photons;j++) grid.push(i/photons*2-1,j/photons*2-1,z);
    light.grid=buffer(grid);
    light.target=texture(0,MAP,MAP);
    Object.assign(press,touch()?{width:1024,height:512}:{width:2048,height:1024});
    press.target=texture(1,press.width,press.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    castGlyphs();
    ready=true;
    if (!W) {W=stage.offsetWidth; H=stage.offsetHeight;}
    measure();
    th.x=th.t=paper();
    if (live()) scr.x=scr.t=travel();
    closed=live(); base.x=closed?.6:1;
    show(selected());
    const begin=()=>{
      if (!ready) return;
      started=true;
      if (closed&&seen) Motion.stir();
      built?.();
      if (closed&&seen) {wakeUp(); return;}
      if (closed) globalThis.LabFigure?.hold();
      setState(live()?'idle':'still');
      refresh();
    };
    draw(true);
    // Averaging is a program of its own to the graphics card: better now than while the page scrolls. A software renderer takes 750 ms for each.
    Motion.settled(gl,soft?begin:()=>{if (ready) draw(true,2); Motion.settled(gl,begin);});
  }
  // The entrance waits until the object is really on screen: the drop unfolds into the instrument while the drums count
  function open() {
    release();
    if (!canRender()) {settle(); refresh(); return;}
    tw={t0:now(),dur:900,intro:true,u0:0};
    setState('live'); wake();
  }
  function release() {closed=false; globalThis.LabFigure?.enter();}
  // Whoever stands before its photograph already sees that come to life: finished in the same pose, the picture takes its place (hero-demo.css),
  // then the instrument turns to the light and back, and to where the page stands
  function wakeUp() {
    closed=false; settle(); scr.x=scr.t=0; refresh();
    if (!live()) {setState('still'); return;} // reduced motion has been switched on meanwhile
    rested=()=>setTimeout(()=>{
      scr.t=travel();
      if (!canRender()||drag||fling||moving(free)) return; // the visitor has already turned it
      sweepT=now(); fling={t0:now(),at:(k)=>.22*Math.sin(Math.PI*k)**2}; wake();
    },200);
  }
  function compile() {
    const t0=now(),ext=gl.getExtension('KHR_parallel_shader_compile'),flat='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    const program=(vs,fs)=>{
      const id=gl.createProgram(),shaders=[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]].map(([type,src])=>{
        const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); gl.attachShader(id,s); return s;
      });
      gl.bindAttribLocation(id,0,'a'); gl.linkProgram(id);
      return {id,log:()=>[...shaders.map((s)=>gl.getShaderInfoLog(s)),gl.getProgramInfoLog(id)].filter(Boolean).join('\n')};
    };
    glass=program(flat,SCENE+FS); light=program(SCENE+LIGHT_VS,LIGHT_FS); press=program(flat,PRINT_FS);
    const all=[glass,light,press];
    const check=()=>{ // setTimeout, never rAF. Photograph or drawing stand in until the programs are ready.
      if (ext&&!all.every((p)=>gl.getProgramParameter(p.id,ext.COMPLETION_STATUS_KHR))) return now()-t0>8000?fallback('Compile timeout'):void setTimeout(check,16);
      const broken=all.find((p)=>!gl.getProgramParameter(p.id,gl.LINK_STATUS));
      if (broken) fallback(broken.log()||'Link failed'); else setup();
    };
    check();
  }
  const idle=(fn,timeout)=>(window.requestIdleCallback?requestIdleCallback(fn,{timeout}):setTimeout(fn,60));
  function probe() {
    // The resting picture is averaged in place, so the canvas has to keep it between frames
    const opts={antialias:false,depth:false,preserveDrawingBuffer:true,powerPreference:'default'};
    try {gl=cv.getContext('webgl2',opts)||cv.getContext('webgl',opts);} catch {gl=null;}
    if (!gl) return fallback('No WebGL');
    const dbg=gl.getExtension('WEBGL_debug_renderer_info');
    stats.renderer=String(gl.getParameter(dbg?dbg.UNMASKED_RENDERER_WEBGL:gl.RENDERER)||'');
    soft=/SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic/i.test(stats.renderer);
    canLive=flag==='force'||(flag!=='still'&&!soft&&!navigator.connection?.saveData&&(navigator.hardwareConcurrency||8)>2);
    pickTier();
    if (!live()&&soft&&doc.readyState!=='complete') addEventListener('load',()=>idle(compile,1200),{once:true});
    else setTimeout(()=>idle(compile,600),RM.matches?0:1200-now()); // after the load choreography: a cold first draw blocks
  }

  globalThis.HeroGL=Object.freeze({
    get state() {return state;},
    get tier() {return tier;},
    stats,
    render: refresh,
  });
  bench?.addEventListener('benchselect',(e)=>select(FORMS.indexOf(e.detail?.name)));
  bench?.addEventListener('benchdemo',onDemo);
  bench?.addEventListener('benchlook',onLook);
  bench?.addEventListener('benchfigure',()=>{if (!canRender()) refresh();});
  if (flag==='off'||!cv.getContext||mq('(forced-colors: active)').matches) return fallback();
  setState('compiling');
  const on=(el,type,fn,o={passive:true})=>el.addEventListener(type,fn,o);
  on(cv,'webglcontextlost',(e)=>{e.preventDefault(); fallback();},false);
  on(cv,'webglcontextrestored',()=>{tier=''; printed=''; pickTier(); setState('compiling'); compile();});
  const vis=()=>{
    if (!started) return;
    if (closed) {if (dirty) refresh();}
    else if (!visible||doc.hidden) {halt(); settle(); dirty=true; setState(live()?'idle':'still');}
    else if (live()) wake(); else if (dirty) refresh();
  };
  if (window.IntersectionObserver) new IntersectionObserver((list)=>{
    const en=list.at(-1); // a busy page hears of several changes at once
    visible=en.isIntersecting; near=en.intersectionRatio>=.35; seen=en.intersectionRatio>=.12; // above that there is only air
    if (closed&&started&&near) open(); else vis();
  },{threshold:[0,.12,.35]}).observe(hv);
  if (window.ResizeObserver) new ResizeObserver(([en])=>{
    const {width,height}=en.contentRect;
    if (width===W&&height===H) return;
    W=width; H=height;
    clearTimeout(rT); rT=setTimeout(()=>{measure(); refresh();},120);
  }).observe(stage);
  on(doc,'visibilitychange',vis);
  on(window,'pagehide',halt);
  on(window,'pageshow',(e)=>{if (e.persisted&&started) {measure(); refresh();}});
  on(window,'scroll',onScroll);
  on(window,'resize',()=>{rect=null;});
  on(window,'load',measure,{once:true});
  on(hv,'pointermove',onMove); on(hv,'pointerleave',onLeave); on(hv,'pointerdown',onDown);
  on(hv,'pointerup',onUp); on(hv,'pointercancel',onUp); on(hv,'click',onClick,false); on(hv,'touchmove',onDrag,{passive:false});
  on(doc,'pointerdown',(e)=>{ // anticipation
    if (live()&&e.target.closest?.('a[href*="sechserrechner"],a[href*="sleepcalculator"]')) {bump(-.05); wake();}
  },{capture:true,passive:true});
  on(doc,'themechange',onTheme);
  const assets=doc.currentScript.src;
  on(doc,'themeprepare',({detail})=>{ // the circle must not open onto a photograph that is still on its way
    if (started||!visible) return;
    const photo=new Image();
    photo.src=new URL(`glas-${detail.theme==='light'?'tag':'nacht'}${band?'-m':''}.avif?v=flug-2`,assets);
    detail.wait(photo.decode().catch(()=>{}));
  });
  new MutationObserver(onTheme).observe(root,{attributes:true,attributeFilter:['data-theme']});
  RM.addEventListener?.('change',pickTier);
  BAND.addEventListener?.('change',()=>{
    band=BAND.matches; halt(); drag=swipe=null; twist.t=px.t=py.t=grip.t=0;
    if (!closed) settle();
    measure(); refresh();
  });
  th.x=th.t=paper();
  // It waits for its turn among the engines of the page
  if (!flag && window.IntersectionObserver) {
    setState('waiting'); setForm(selected());
    const needed=Motion.engine((done)=>{built=done; nearby.disconnect(); setState('compiling'); idle(probe,200);},hv);
    const nearby=new IntersectionObserver((list)=>{if (list.at(-1).isIntersecting) needed();},{rootMargin:'800px'});
    nearby.observe(hv);
  } else idle(probe,200);
})();
