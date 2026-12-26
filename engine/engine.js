// Ink-and-paint renderer: two G-buffers (background, figures) -> painterly background, toon figures, variable ink lines, grade.
// All colours are handled in display space (a painter's palette), no tone mapping. Deterministic: only uTime drives motion.
import * as THREE from 'three';

// The shared shader values. Set uTime and uWind before posing; frame() fills in the rest from the light.
export const U = {
  // shared uniforms (one light setup per shot)
  uClothKey: { value: new THREE.Vector4() },
  uClothShade: { value: new THREE.Vector4() },
  uForm: { value: new THREE.Vector4() },
  uPractical: { value: 0 },
  uHead: { value: new THREE.Vector4() },
  uPortrait: { value: 0 },
  uFaceDir: { value: new THREE.Vector3() },
  uFaceCol: { value: new THREE.Color() },
  uFillSkin: { value: new THREE.Color() },
  uFaceTerm: { value: 0.55 },
  uKick: { value: new THREE.Vector3() },
  uKickCol: { value: new THREE.Color() },
  uCatch: { value: new THREE.Vector2() },
  uCage: { value: new THREE.Matrix3() },
  uCast: { value: 0 },
  uGrip: { value: new Float32Array(28) },
  uTime: { value: 0 },
  uKeyPos: { value: new THREE.Vector3(3, 5, 4) },
  uKeyIsPoint: { value: 0 },
  uKeyCol: { value: new THREE.Color(1, 1, 1) },
  uAmb: { value: new THREE.Color(0.4, 0.45, 0.55) },
  uRimPos: { value: new THREE.Vector3(-3, 3, -4) },
  uRimCol: { value: new THREE.Color(0, 0, 0) },
  uLampPos: { value: new THREE.Vector3(0, -99, 0) },
  uLampCol: { value: new THREE.Color(0, 0, 0) },
  uLampR: { value: 3 },
  uFogCol: { value: new THREE.Color(0.1, 0.15, 0.2) },
  uFogD: { value: 0 },
  uFogH: { value: 0 },
  uFigFog: { value: 0.35 },
  uShadowMap: { value: null },
  uShadowVP: { value: new THREE.Matrix4() },
  uShadowV: { value: new THREE.Matrix4() },
  uShadowOn: { value: 0 },
  uShadowSz: { value: 4096 },
  uShadowBias: { value: 0.012 },
  uWind: { value: new THREE.Vector3(0, 0, 0) },
  uTerm: { value: 0.5 },
  uSoft: { value: 0.02 },
  uFlash: { value: 0 },
};

// GLSL noise for paint: h21 is one number per cell, vn2 and vn3 are smooth, fbm2 and fbm3 add finer layers.
export const NOISE = /* glsl */ `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float vn2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
float fbm2(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,1.7);a*=.5;}return s;}
`;

const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
uniform float uTime; uniform vec3 uWind; uniform vec4 uSway; uniform mat4 uObjM; uniform vec4 uP;
#ifdef CLOTH
in vec4 dlt; in vec3 nw2;
#endif
out vec3 vV; out vec3 vN; out vec2 vUv; out vec3 vW; out vec3 vO; out vec3 vON; out vec3 vC; out vec2 vUv1;
#ifdef HAS_CENTER
in vec3 center;
#endif
#ifdef HAS_COLOR
in vec3 vcol;
#endif
void main(){
 vUv1=vec2(0.);
 #ifdef USE_UV1
 vUv1=uv1;
 #endif
 vUv=uv; vO=position; vON=normal; vC=vec3(0.);
 #ifdef HAS_CENTER
 vC=center;
 #endif
 #ifdef HAS_COLOR
 vC=vcol;
 #endif
 #include <beginnormal_vertex>
 #include <morphnormal_vertex>
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 #include <morphtarget_vertex>
 VERT_HOOK
 #include <skinning_vertex>
 mat4 mm=modelMatrix; mat3 nm=mat3(modelMatrix);
 #ifdef USE_INSTANCING
 mm=modelMatrix*instanceMatrix; nm=mat3(mm);
 #endif
 vec4 w=mm*vec4(transformed,1.);
 #ifdef SWAY
 { // cloth sway: uSway = (y top, y bottom, amount, phase) in world metres above the actor's feet
   float k=clamp((uSway.x-w.y+uObjM[3][1])/max(uSway.x-uSway.y,.001),0.,1.); k*=k;
   float ph=uSway.w+w.x*2.1+w.z*1.7;
   vec3 d=uWind*(.55+.45*sin(uTime*5.3+ph))+vec3(sin(uTime*7.9+ph*2.3),0.,cos(uTime*6.7+ph*1.9))*length(uWind)*.28;
   w.xyz+=d*k*uSway.z;
 }
 #endif
 vec3 on2=nm*objectNormal;
 #ifdef CLOTH
 w.xyz+=dlt.xyz; on2=mix(normalize(on2),nw2,dlt.w);
 #endif
 vW=w.xyz; vec4 v=viewMatrix*w; vV=v.xyz; vN=normalize(mat3(viewMatrix)*on2);
 #ifdef RIBBON
 v.xyz*=1.-.0045/max(length(v.xyz),.08); // ink strokes sit just in front of the surface they lie on
 #endif
 gl_Position=projectionMatrix*v;
}`;

const FRAG = /* glsl */ `
precision highp float;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
in vec3 vV; in vec3 vN; in vec2 vUv; in vec3 vW; in vec3 vO; in vec3 vON; in vec3 vC; in vec2 vUv1;

uniform float uTime,uKeyIsPoint,uLampR,uFogD,uFogH,uShadowOn,uShadowSz,uShadowBias,uTerm,uSoft,uFigFog,uFlash;
uniform vec3 uKeyPos,uKeyCol,uAmb,uRimPos,uRimCol,uLampPos,uLampCol,uFogCol,uWind;
uniform vec4 uClothKey,uClothShade,uForm;
uniform vec4 uHead,uGrip[7]; uniform mat3 uCage; uniform float uCast,uPortrait,uFaceTerm,uPractical;
uniform vec3 uFaceDir,uFaceCol,uFillSkin,uKick,uKickCol; uniform vec2 uCatch;
uniform sampler2D uShadowMap; uniform mat4 uShadowVP,uShadowV;
uniform vec3 uCol,uCol2; uniform float uId,uInk,uGlow,uLayer,uNStr,uTex; uniform vec4 uP,uP2;
uniform sampler2D map,nmap,map2; uniform vec3 uGaze; uniform float uSelfLit;
${NOISE}
vec3 perturb(vec3 n,vec3 p,vec2 uv,vec3 tn){vec3 q0=dFdx(p),q1=dFdy(p);vec2 s0=dFdx(uv),s1=dFdy(uv);
 vec3 a=cross(q1,n),b=cross(n,q0);vec3 T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y;float d=max(dot(T,T),dot(B,B));float s=d==0.?0.:inversesqrt(d);
 return normalize(T*(tn.x*s)+B*(tn.y*s)+n*tn.z);}
// Four 7 mm uprights and the retaining hoop, relative to the glass centre.
float cageShadow(vec3 ray,float dist){
 vec3 localRay=uCage*ray;
 float t=.060/max(length(localRay.xz),1.e-5);
 vec3 hit=localRay*t;
 vec2 p=mat2(.8253356,.5646425,-.5646425,.8253356)*hit.xz;
 float bars=(1.-smoothstep(.0018,.006,min(abs(p.x),abs(p.y))))*(1.-smoothstep(.071,.083,abs(hit.y+.005)));
 float hoop=1.-smoothstep(.001,.0055,abs(hit.y-.005));
 float block=max(bars,hoop*.78)*(1.-smoothstep(.80,1.,t));
 vec3 dir=ray/dist;
 vec3 palm=uGrip[0].xyz-uLampPos;
 for(int j=0;j<7;j++){
   vec3 arm=uGrip[j].xyz-uGrip[0].xyz, across=arm-dir*dot(arm,dir);
   float k=clamp(-dot(palm,across)/max(dot(across,across),1.e-8),0.,1.);
   vec3 rel=palm+arm*k;
   float proj=dot(rel,dir),radius=uGrip[j].w;
   float w=.006+.03*max(proj,0.);
   float shade=1.-smoothstep(radius-w,radius+w,length(rel-dir*proj));
   block=max(block,shade*smoothstep(.001,.02,proj)*smoothstep(.0,.04,dist-proj)*step(.001,radius));
 }
 return 1.-block*uCast*smoothstep(.10,.20,dist);
}
float shadowAt(vec3 w,vec3 nw){ if(uShadowOn<.5) return 1.;
 vec4 p=uShadowVP*vec4(w+nw*.012,1.); vec3 q=p.xyz/p.w*.5+.5; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.||p.w<0.) return 1.;
 float z=-(uShadowV*vec4(w+nw*.012,1.)).z; float s=0.,wt=0.; for(int i=0;i<25;i++){ float a=float(i)*2.39996,rr=sqrt((float(i)+.5)/25.);
 vec2 d=vec2(cos(a),sin(a))*rr*4.2/uShadowSz; float zz=texture(uShadowMap,q.xy+d).z; float k=1.-rr*.45; s+=k*((zz<=0.||z<zz+uShadowBias)?1.:0.);
 wt+=k;}
 return s/wt; }
void main(){
 vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
 vec3 base=uCol; float ink=uInk,glow=uGlow,line=0.,id=uId,selfLit=uSelfLit,deep=1.,warm=0.,eyeLit=0.; float lift=0.;
 vec3 brush=vec3(vn3(vO*vec3(26.,9.,26.)),vn3(vO*vec3(60.,22.,60.)+7.),0.);
 FRAG_HOOK
 mat3 iv=transpose(mat3(viewMatrix)); vec3 nw=iv*n;
 float wob=uLayer>.5?(brush.x-.5)*.022:(brush.x-.5)*.10+(brush.y-.5)*.06;
 bool actorSurface=uId>=10. && uId<21.;
 
 float fr=1.-max(dot(nw,normalize(cameraPosition-vW)),0.);
 float lit=0.,la=0.,sh=1.;
 vec3 light=vec3(0.);
 vec3 tl=uLampPos-vW; float dl=length(tl); float nl2=dot(nw,tl/dl)*.5+.5+wob+lift;
 // Skip the set lights where the figure light completely replaces them.
 if(!(uPractical>0. && uPortrait>=1. && uLayer>.5 && (actorSurface))){
 vec3 toKey=uKeyIsPoint>.5?uKeyPos-vW:uKeyPos; vec3 L=normalize(toKey);
 float nl=dot(nw,L)*.5+.5+wob+lift; sh=shadowAt(vW,nw);
 lit=smoothstep(uTerm-uSoft,uTerm+uSoft,nl)*smoothstep(.35,.65,sh);
 float att=uKeyIsPoint>.5?clamp(1.6/(1.+dot(toKey,toKey)*.35),0.,1.25):1.;
 float half2=smoothstep(uTerm+.26-uSoft,uTerm+.26+uSoft,nl)*lit; // third, brighter step
 light=uAmb*(1.-.22*smoothstep(.62,.30,nl)*deep)+uKeyCol*att*(lit*.86+half2*.14);
 la=clamp(1.-dl/uLampR,0.,1.); la=la*la*(1.+2.*la); if(uId>23.5&&uId<25.5) la*=.42;
 if(uCast>0. && dl>.10 && la>0. && uLayer<.5) la*=cageShadow(-tl,dl);
 vec3 lc=mix(vec3(dot(uLampCol,vec3(.4,.4,.2))),uLampCol,uLayer>.5?.62:.9);
 light+=lc*la*(smoothstep(.52-uSoft,.52+uSoft,nl2)*.8+smoothstep(.78-uSoft,.78+uSoft,nl2)*.2+.12);
 vec3 Rl=normalize(uRimPos);
 float rim=smoothstep(.66,.72,fr+wob*.6)*smoothstep(.05,.22,dot(nw,Rl));
 light+=uRimCol*rim*(uLayer>.5?1.:.35);
 light+=vec3(.55,.68,.9)*uFlash*smoothstep(.45,.6,nl);
 { float mx=max(light.r,max(light.g,light.b)); float lim=uLayer>.5?.96:1.08; if(mx>lim) light*=(lim+(mx-lim)*.10)/mx; }
 }
 float kicker=0., skinMask=0.;
 if(uPortrait>0. && uLayer>.5 && (actorSurface)){
   float w=uPortrait;
   // One signed field. The broad head volume calms small changes in the normals.
   if(uPractical>0.){
     vec3 rel=vW-uHead.xyz;
     float plane=dot(rel,uFaceDir);
     float facing=dot(nw,uFaceDir);
     bool skin=uId==10.;
     bool head=skin && vO.y>1.395;
     bool locks=uId==14.;
     float field=facing-.16+wob;
     if(head){
       float nose=smoothstep(.156,.170,vO.z)*(1.-smoothstep(.007,.017,abs(vO.x)));
       field=(9.12*plane+.24*facing+.5*lift)
           +nose*(facing-.12)*.16-(2.*uFaceTerm-1.);
       float rise=uForm.w*2.38;
       field-=rise*(1.-rise)*clamp(rel.y*6.,-.5,.5);
     }else if(uForm.z>.2 && uForm.z<.3 && actorSurface && !skin){
       // Cloth behind the body axis stays in shade, so no lit island opens at the back.
       field-=.7*smoothstep(.02,.07,-plane);
     }else if(locks){
       field=10.*plane-.09;
     }
     float stepLight=smoothstep(-.024,.024,field);
     if(uForm.x>.5){
       // Only the silhouette turned toward the lamp catches its light.
       vec3 edgeDir=normalize(cross(vec3(0.,1.,0.),cameraPosition-uHead.xyz));
       stepLight=smoothstep(.525,.605,fr)*smoothstep(.22,.36,facing)*smoothstep(.01,.06,dot(edgeDir,rel));
     }
     vec3 paint=mix(uClothShade.rgb,uClothKey.rgb,stepLight);
     if(skin){
       paint=mix(uFillSkin,uFaceCol,stepLight);
       if(head) selfLit=0.;
       else if(uForm.z>.5) paint*=.52;
     }else if(locks){
       paint=mix(uClothShade.w*vec3(.88,.94,1.11),uClothKey.w*vec3(1.05,1.,.953),stepLight);
     }else if(uId==61.) paint=vec3(1.);
     else if(uId==11.) paint=vec3(.73+.15*stepLight);
     
     else if(uId==19. || uId==19.4) paint*=.68;
     if(uId==13. || uId==16.) paint*=1.-uForm.y;
     if(uForm.z>.5 && actorSurface && !skin) paint*=.86;
     
     light=mix(light,paint,w);
     lit=mix(lit,stepLight,w); la*=1.-w;
   }
   if(uId==11.) light=mix(light,max(light,vec3(.78,.75,.73)),w);
   if(uId==10.) skinMask=1.;
   if(uId==14. || (uId>=18. && uId<19.)){
     kicker=w*smoothstep(.58,.78,fr+.48*wob)*smoothstep(.015,.19,dot(nw,uKick));
   }
 }
 if(eyeLit>.5) light=mix(light,vec3(dot(light,vec3(.34))),.45)*.92+.06; vec3 col=mix(base*light,base,selfLit); { float sd=1.-clamp(lit+la*.6,0.,1.);
 if(uPractical>0. && skinMask>.5) sd=0.; col*=mix(vec3(1.),mix(vec3(.97,.97,1.02),vec3(1.05,.88,.86),warm),sd); }
 if(uPractical>0. && uId==26.) {
   float flame=smoothstep(.2,.93,uP.x);
   glow*=1.+flame*.44;
   col+=vec3(.028,.064,.065)*flame;
 }
 float d=length(vV); float fg=1.-exp(-pow(d*uFogD,1.4)); fg=max(fg,uFogH*smoothstep(3.,-4.,vW.y)*smoothstep(10.,60.,d));
 col=mix(col,uFogCol,clamp(fg,0.,1.)*(uLayer>.5?uFigFog:1.)*(1.-min(glow,1.)));
 float shade=1.-clamp(lit+la*.5,0.,1.);
 o0=vec4(col,glow); o1=vec4(n.xy,d,ink); o2=vec4(id,line,shade,uLayer); if(skinMask>.5 && actorSurface) o2.w=2.; else if(kicker>0.) o2.w=3.+kicker;
}`;

let nextId = 300;
// Build paint from col/col2, id, layer (0 set, 1 ink), ink/glow/self weights, maps, GLSL vert/frag, uniforms, defines, side and sway in metres.
export function mat(options = {}) {
  const u = { ...U };
  const own = {
    uCol: { value: new THREE.Color().setStyle(options.col || '#888', THREE.LinearSRGBColorSpace) },
    uCol2: { value: new THREE.Color().setStyle(options.col2 || '#444', THREE.LinearSRGBColorSpace) },
    uId: { value: options.id ?? nextId++ },
    uInk: { value: options.ink ?? 0 },
    uGlow: { value: options.glow ?? 0 },
    uLayer: { value: options.layer ?? 0 },
    uNStr: { value: options.nstr ?? 1 },
    uTex: { value: options.texAmt ?? 1 },
    uP: { value: new THREE.Vector4(...(options.p || [0, 0, 0, 0])) },
    uP2: { value: new THREE.Vector4(...(options.p2 || [0, 0, 0, 0])) },
    map: { value: options.map || null },
    map2: { value: options.map2 || null },
    nmap: { value: options.nmap || null },
    uGaze: { value: new THREE.Vector3(0, 0, 1) },
    uSelfLit: { value: options.self ?? 0 },
    uSway: { value: new THREE.Vector4(...(options.sway || [0, 0, 0, 0])) },
    uObjM: { value: new THREE.Matrix4() },
    ...(options.uniforms || {}),
  };
  // `new Color(style)` with LinearSRGB working space keeps the hex values as they are (display space maths)
  const gt = (v) => (v.isColor || v.isVector3 ? 'vec3' : v.isVector4 ? 'vec4' : v.isVector2 ? 'vec2' : 'float');
  const decl = Object.entries(options.uniforms || {})
    .map(([k, x]) => `uniform ${gt(x.value)} ${k};`)
    .join(' ');
  const defines = { ...(options.defines || {}) };
  if (options.sway) defines.SWAY = 1;
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...u, ...own },
    defines,
    side: options.side ?? THREE.DoubleSide,
    vertexShader: VERT.replace('VERT_HOOK', () => options.vert || ''),
    fragmentShader: FRAG.replace('FRAG_HOOK', () => options.frag || '').replace(
      'uniform float uSelfLit;',
      () => 'uniform float uSelfLit; ' + decl,
    ),
  });
  // Move the existing catchlight without changing the iris, pupil or blink.
  if (options.id === 11 && options.defines?.HAS_CENTER)
    m.fragmentShader = m.fragmentShader.replace(
      'vec3(uP.y,uP.z,0.)',
      '(uPortrait>0.?mix(vec3(uP.y,uP.z,0.),vec3(uCatch,0.),uPortrait):vec3(uP.y,uP.z,0.))',
    );
  m.userData.own = own;
  m.extensions = {};
  return m;
}

// ---------- post ----------
const FSV = /* glsl */ `out vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}`;
const pass = (frag, uniforms, extra = {}) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: FSV,
    fragmentShader: 'precision highp float; in vec2 v; out vec4 o;\n' + NOISE + frag,
    depthTest: false,
    depthWrite: false,
    ...extra,
  });

// Allocate the renderer for a WebGLRenderer, width and height in pixels and supersampling factor.
export class Engine {
  constructor(renderer, width, height, supersampling = 2) {
    const W = width,
      H = height,
      ss = supersampling;
    this.r = renderer;
    this.W = W;
    this.H = H;
    this.ss = ss;
    const w = W * ss,
      h = H * ss;
    const mk = (w, h, n = 1, type = THREE.HalfFloatType, filt = THREE.LinearFilter, depth = false) => {
      const t = new THREE.WebGLRenderTarget(w, h, {
        count: n,
        type,
        format: THREE.RGBAFormat,
        minFilter: filt,
        magFilter: filt,
        depthBuffer: depth,
        generateMipmaps: false,
      });
      return t;
    };
    this.gb = mk(W * Math.min(ss, 1.5), H * Math.min(ss, 1.5), 3, THREE.HalfFloatType, THREE.LinearFilter, true);
    this.gf = mk(w, h, 3, THREE.HalfFloatType, THREE.NearestFilter, true);
    this.sm = mk(4096, 4096, 3, THREE.HalfFloatType, THREE.NearestFilter, true);
    this.dummy = mk(4, 4, 1);
    this.k1 = mk(W, H);
    this.k2 = mk(W, H);
    this.comp = mk(w, h, 1, THREE.HalfFloatType, THREE.LinearFilter, false);
    this.b1 = mk(W / 4, H / 4);
    this.b2 = mk(W / 4, H / 4);
    this.b3 = mk(W / 16, H / 16);
    this.b4 = mk(W / 16, H / 16);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.q.frustumCulled = false;
    this.qs = new THREE.Scene();
    this.qs.add(this.q);
    this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const T = (v) => ({ value: v }),
      res = new THREE.Vector2(W, H);
    this.kuw = pass(
      /* glsl */ `uniform sampler2D t; uniform vec2 res; uniform float rad;
      void main(){ vec2 px=1./res; vec3 m[4]; vec3 s[4]; for(int k=0;k<4;k++){m[k]=vec3(0.);s[k]=vec3(0.);} float gl=0.;
       float a=fbm2(v*vec2(7.,5.))*6.28; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); mat2 S=mat2(1.35,0.,0.,.72);
       const int N=5; float nn=float((N+1)*(N+1));
       for(int j=0;j<=N;j++) for(int i=0;i<=N;i++){ vec2 d=vec2(float(i),float(j))*rad/float(N);
        vec2 q[4]=vec2[4](vec2(-d.x,-d.y),vec2(d.x,-d.y),vec2(-d.x,d.y),vec2(d.x,d.y));
        for(int k=0;k<4;k++){vec3 c=texture(t,v+R*(S*q[k])*px).rgb; m[k]+=c; s[k]+=c*c;} }
       float best=1e9; vec3 c=vec3(0.); vec3 acc=vec3(0.); float wa=0.;
       for(int k=0;k<4;k++){vec3 mm=m[k]/nn; vec3 vv=abs(s[k]/nn-mm*mm); float vs=vv.r+vv.g+vv.b; float w=1./(1e-5+pow(vs*400.,4.)); acc+=mm*w; wa+=w;
       }
       o=vec4(acc/wa,texture(t,v).a); }`,
      { t: T(null), res: T(res), rad: T(6) },
    );
    this.blur = pass(
      /* glsl */ `
        uniform sampler2D t; uniform vec2 d; void main(){vec4 s=vec4(0.);float w=0.;for(int i=-8;i<=8;i++){float g=exp(-float(i*i)/28.);
        s+=texture(t,v+d*float(i))*g;w+=g;} o=s/w;}`,
      { t: T(null), d: T(new THREE.Vector2()) },
    );
    // Use the bloom scratch targets before the bright extraction.
    this.mask = pass(
      /* glsl */ `uniform sampler2D fg,ids,bg; uniform vec2 px;
      void main(){float w=0.;
       for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
         vec2 uv=v+vec2(float(i),float(j))*px;
         float a=texture(fg,uv).z, b=texture(bg,uv).z;
         if(texture(ids,uv).w>.5 && a>0. && (b<=0. || a<b+.02)) w+=1./9.;
       } o=vec4(w); }`,
      { fg: T(this.gf.textures[1]), ids: T(this.gf.textures[2]), bg: T(this.gb.textures[1]), px: T(new THREE.Vector2(1.32 / W, 1.32 / H)) },
    );
    this.main = pass(
      /* glsl */ `
        uniform sampler2D bgS,bgB,bg1,c0,c1,c2,bgr1,maskTex; uniform float separation; uniform vec2 res; uniform float ss,uDof,uFocus,inkW,uTime,uPx;
        uniform vec3 inkC,uKickCol;
      vec4 G1(vec2 u){return texture(c1,u);} vec4 G2(vec2 u){return texture(c2,u);}
      void main(){ vec2 px=1./res;
        vec4 a0=texture(c0,v),a1=G1(v),a2=G2(v); float zb=texture(bg1,v).z; if(zb<=0.) zb=1e4;
        float bl=clamp(abs(zb-uFocus)/uFocus*uDof,0.,1.); vec3 bg=mix(texture(bgS,v).rgb,texture(bgB,v).rgb,smoothstep(0.,1.,bl));
        float bgGlow=texture(bgS,v).a;
        bool fig=a2.w>.5&&a1.z>0.&&a1.z<zb+.02; vec3 col=fig?a0.rgb:bg; float glow=fig?a0.a:bgGlow; float z=fig?a1.z:zb;
        if(!fig && separation!=0.) col*=1.+separation*smoothstep(0.,.55,texture(maskTex,v).r);
        // --- ink on figures ---
        float ink=0.,outer=0.; float n0=vn2(v*res*.016),n1=vn2(v*res*.045+9.);
        for(int r=0;r<5;r++){ float di=.6+float(r)*.85; for(int k=0;k<12;k++){ float an=(float(k)+.5*float(r&1))*.5236;
        vec2 u=v+vec2(cos(an),sin(an))*di*px; vec4 b1=G1(u),b2=G2(u);
          if(b2.w<.5||b1.z<=0.){outer=max(outer,1.-smoothstep(1.,3.9,di)); continue;} float zbn=zb; if(b1.z>zbn+.02) continue;
          float own=0.; float cz=clamp(sqrt(max(0.,1.-dot(a1.xy,a1.xy))),.10,1.); float zt=.0022+.0022*b1.z+di*uPx*b1.z*1.7*sqrt(1.-cz*cz)/cz;
          if(!fig) own=1.; else if(a2.x<-.5||b2.x<-.5) own=0.; else if(a1.z-b1.z>zt) own=min(1.,.62+(a1.z-b1.z)*9.);
          else if(abs(a2.x-b2.x)>.1&&b2.x>a2.x) own=floor(a2.x)==floor(b2.x)?.5:.72;
          if(own>0.){ float w=b1.w*inkW*(.86+.55*b2.z)*(.70+.6*n0)*own; w*=clamp(3.2/max(b1.z,.6),.32,1.25); ink=max(ink,smoothstep(w+.55,w-.45,di));
          } } }
        if(fig){ // creases inside one surface
          float e=max(1.15*clamp(2.6/a1.z,.5,1.5)*res.y/1080.,.5); vec2 X=vec2(e,0.)*px,Y=vec2(0.,e)*px;
          vec3 nx1=G1(v+X).xyz,nx2=G1(v-X).xyz,ny1=G1(v+Y).xyz,ny2=G1(v-Y).xyz;
          float idk=step(abs(G2(v+X).x-a2.x)+abs(G2(v-X).x-a2.x)+abs(G2(v+Y).x-a2.x)+abs(G2(v-Y).x-a2.x),.1);
          float cr=length(nx1.xy-nx2.xy)+length(ny1.xy-ny2.xy); float dz=abs(nx1.z+nx2.z-2.*a1.z)+abs(ny1.z+ny2.z-2.*a1.z);
          float c=smoothstep(.62,1.05,cr*(.8+.5*n1))*idk; ink=max(ink,c*a1.w*smoothstep(.25,.45,n1+.25)); ink=max(ink,a2.y); }
        // --- light ink on background objects that ask for it ---
        { vec4 g=texture(bg1,v); float ib=0.; for(int k=0;k<8;k++){ float an=float(k)*.785; vec2 u=v+vec2(cos(an),sin(an))*1.1*px;
        vec4 b=texture(bg1,u); if(b.w>.01&&(zb-b.z)>.02*b.z+.02) ib=max(ib,b.w);
        else if(b.w>.01&&abs(zb-b.z)<.05*b.z) ib=max(ib,b.w*smoothstep(.55,.95,length(g.xy-b.xy))); }
          if(!fig) ink=max(ink,ib*.75*(1.-bl)*(.5+.7*n0)); }
        if(fig && a2.w>3.) col+=outer*(a2.w-3.)*uKickCol*.49*(1.-clamp(col,0.,1.));
        col=mix(col,inkC*(.35+.65*min(col*1.2+.02,vec3(1.))),clamp(ink,0.,1.)*.94);
        o=vec4(col,clamp(glow,0.,4.)); }`,
      {
        bgS: T(null),
        bgB: T(null),
        bg1: T(null),
        c0: T(null),
        c1: T(null),
        c2: T(null),
        bgr1: T(null),
        res: T(res),
        ss: T(ss),
        uDof: T(0),
        uFocus: T(3),
        inkW: T(1),
        uTime: U.uTime,
        uPx: T(0.0005),
        inkC: T(new THREE.Color(0.05, 0.035, 0.04)),
      },
    );
    this.main.uniforms.uKickCol = U.uKickCol;
    this.main.uniforms.maskTex = T(this.b1.texture);
    this.main.uniforms.separation = T(0);
    this.bright = pass(
      /* glsl */ `
        uniform sampler2D t; void main(){vec4 c=texture(t,v); float l=max(c.r,max(c.g,c.b));
        o=vec4(c.rgb*(clamp(c.a,0.,3.)+smoothstep(.82,1.25,l)*.5),1.);}`,
      { t: T(null) },
    );
    this.final = pass(
      /* glsl */ `
        uniform sampler2D t,b1,b2,c2,fgDepth,bgDepth; uniform float uPortrait; uniform vec2 res;
        uniform float ss,vig,sat,con,bloom,uTime,fade,expo,grain,figB; uniform vec3 lift,gain; uniform vec2 vigC;
      void main(){ vec3 c=vec3(0.); vec2 px=1./(res*ss); int n=int(ss*2.+.5)/1; float k=0.; for(int j=0;j<4;j++)for(int i=0;i<4;i++){
      vec2 d=(vec2(float(i),float(j))-1.5)*.25*ss; c+=texture(t,v+d*px).rgb; k+=1.;} c/=k;
        c+=(texture(b1,v).rgb*.55+texture(b2,v).rgb*.75)*bloom
          *(1.-figB*smoothstep(.2,.8,.25*(texture(c2,v+px*vec2(.5,.5)).w+texture(c2,v+px*vec2(-.5,.5)).w
            +texture(c2,v+px*vec2(.5,-.5)).w+texture(c2,v-px*.5).w)));
          c*=expo;
        c=c/(1.+max(max(c.r,max(c.g,c.b))-.92,0.));
        c=c*gain+lift*(1.-c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,sat); c=mix(c,smoothstep(0.,1.,c),con);
        vec2 q=(v-vigC)*vec2(1.,.82); float r=dot(q,q)*2.; c*=mix(1.,1.-vig,smoothstep(.10,.86,r));
        float g=vn2(v*res*.55+floor(uTime*12.)*17.3)-.5; float p=fbm2(v*res*.09)-.5; c*=1.+(g*.05+p*.05)*grain;
        if(uPortrait>0.){
          vec4 tag=texture(c2,v);
          float zf=texture(fgDepth,v).z,zb=texture(bgDepth,v).z;
          if(tag.w>.5 && zf>0. && (zb<=0. || zf<zb+.02)){
            // Preserve the graded hue. Roll off the lift near paper white.
            float top=max(c.r,max(c.g,c.b));
            float boost=tag.w==2. ? .16-.135*smoothstep(.80,.94,top)
              : ((tag.x>=14. && tag.x<15.) || (tag.x>=18. && tag.x<19.) || tag.x==20. ? .018 : 0.);
            c*=1.+min(boost*uPortrait,max(0.,.985/max(.001,top)-1.));
          }
        }
        o=vec4(clamp(c*fade,0.,1.),1.); }`,
      {
        t: T(null),
        b1: T(null),
        b2: T(null),
        c2: T(null),
        figB: T(0.35),
        res: T(res),
        ss: T(ss),
        vig: T(0.45),
        sat: T(1.05),
        con: T(0.25),
        bloom: T(0.8),
        uTime: U.uTime,
        fade: T(1),
        expo: T(1),
        grain: T(1),
        lift: T(new THREE.Color(0, 0, 0)),
        gain: T(new THREE.Color(1, 1, 1)),
        vigC: T(new THREE.Vector2(0.5, 0.5)),
      },
    );
    Object.assign(this.final.uniforms, { uPortrait: U.uPortrait, fgDepth: T(this.gf.textures[1]), bgDepth: T(this.gb.textures[1]) });
    this.sc = new THREE.PerspectiveCamera(50, 1, 0.05, 60);
    this.so = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 60);
  }
  quad(m, rt) {
    this.q.material = m;
    this.r.setRenderTarget(rt);
    this.r.render(this.qs, this.qc);
  }
  // Draw set, ink and optional FX scenes with a camera and rig result. Override focus in metres, blur in pixels and grade as RGB gains.
  frame(bgScene, figScene, fxScene, camera, look) {
    const cam = camera,
      L = look;
    const r = this.r;
    r.autoClear = true;
    r.setClearColor(0x000000, 0);
    cam.updateMatrixWorld(true);
    if (L.light) {
      const l = L.light;
      U.uKeyPos.value.set(...l.key);
      U.uKeyIsPoint.value = +l.point;
      U.uKeyCol.value.setRGB(...l.keyCol);
      U.uAmb.value.setRGB(...l.amb);
      U.uRimPos.value.set(...l.rim);
      U.uRimCol.value.setRGB(...l.rimCol);
      if (l.lamp) U.uLampPos.value.copy(l.lamp);
      else U.uLampPos.value.set(0, -99, 0);
      U.uLampCol.value.setRGB(...l.lampCol);
      U.uLampR.value = l.lampR;
      U.uFogCol.value.setRGB(...l.fog);
      U.uFogD.value = l.fogD;
      U.uFogH.value = l.fogH;
      U.uFigFog.value = l.figFog;
      U.uFlash.value = l.flash;
      U.uWind.value.set(...l.wind);
      U.uTerm.value = l.term;
      U.uSoft.value = l.soft;
    }
    const P = L.portrait,
      C = L.caster;
    U.uPractical.value = L.light && P ? 1 : 0;
    U.uPortrait.value = P?.strength ?? 0;
    U.uCast.value = C?.amount ?? 0;
    U.uClothKey.value.fromArray(P?.cloth ?? [1, 0.98, 0.94, 0.84]);
    U.uClothShade.value.fromArray(P?.shade ?? [0.51, 0.51, 0.54, 0.32]);
    U.uForm.value.fromArray(P?.form ?? [0, 0, 0, 0]);
    if (P) {
      U.uHead.value.set(...P.head, P.extent);
      U.uFaceDir.value.set(...P.key);
      U.uFaceTerm.value = P.term;
      U.uFaceCol.value.setRGB(...P.colour);
      U.uFillSkin.value.setRGB(...P.fill);
      U.uCatch.value.set(...P.catch);
      U.uKick.value.set(...P.rim);
      U.uKickCol.value.setRGB(...P.rimCol);
    } else if (L.light) {
      U.uHead.value.set(0, 0, 0, 0);
      U.uFaceDir.value.set(0, 0, 0);
      U.uFaceTerm.value = 0.55;
      U.uFaceCol.value.setRGB(1, 1, 1);
      U.uFillSkin.value.setRGB(1, 1, 1);
      U.uCatch.value.set(0, 0);
      U.uKick.value.set(0, 0, 0);
      U.uKickCol.value.setRGB(0, 0, 0);
    }
    if (!C && L.light) {
      U.uCage.value.identity();
      U.uGrip.value.fill(0);
    }
    if (C) {
      U.uCage.value.copy(C.axis);
      C.fingers.forEach((p, i) => U.uGrip.value.set(p, 4 * i));
    }
    // shadow map from the key light
    U.uShadowOn.value = 0;
    U.uShadowMap.value = this.dummy.texture;
    if (L.shadow) {
      const at = new THREE.Vector3(...L.shadow.at),
        s = L.shadow.size;
      let lc;
      if (U.uKeyIsPoint.value > 0.5) {
        lc = this.sc;
        lc.position.copy(U.uKeyPos.value);
        lc.fov = L.shadow.fov || 70;
        lc.near = 0.06;
        lc.far = 40;
      } else {
        lc = this.so;
        lc.left = -s;
        lc.right = s;
        lc.top = s;
        lc.bottom = -s;
        lc.position.copy(at).addScaledVector(U.uKeyPos.value.clone().normalize(), 14);
        lc.near = 0.1;
        lc.far = 40;
      }
      lc.up.set(0, 1, 0.001);
      lc.lookAt(at);
      lc.updateProjectionMatrix();
      lc.updateMatrixWorld(true);
      r.setRenderTarget(this.sm);
      r.clear();
      r.render(figScene, lc);
      if (L.shadow.bg) {
        r.autoClear = false;
        r.render(bgScene, lc);
        r.autoClear = true;
      }
      U.uShadowV.value.copy(lc.matrixWorldInverse);
      U.uShadowVP.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
      U.uShadowMap.value = this.sm.textures[0 + 1];
      U.uShadowOn.value = 1;
      U.uShadowBias.value = L.shadow.bias ?? 0.012;
    }
    r.setRenderTarget(this.gb);
    r.clear();
    r.render(bgScene, cam);
    r.setRenderTarget(this.gf);
    r.clear();
    r.render(figScene, cam);
    this.kuw.uniforms.t.value = this.gb.textures[0];
    this.kuw.uniforms.rad.value = L.kuw ?? 6;
    this.quad(this.kuw, this.k1);
    const bb = L.bgBlur ?? 3;
    this.blur.uniforms.t.value = this.k1.texture;
    this.blur.uniforms.d.value.set(bb / this.W / 3, 0);
    this.quad(this.blur, this.k2); // separable blur, second half below
    this.blur.uniforms.t.value = this.k2.texture;
    this.blur.uniforms.d.value.set(0, bb / this.H / 3);
    const tmp = this.kb || (this.kb = this.k2.clone());
    this.quad(this.blur, tmp);
    const split = THREE.MathUtils.clamp(L.separation ?? 0, -0.25, 0.25);
    this.main.uniforms.separation.value = split;
    if (split) {
      this.quad(this.mask, this.b1);
      const blur = this.blur.uniforms;
      blur.t.value = this.b1.texture;
      blur.d.value.set(0.0056, 0);
      this.quad(this.blur, this.b2);
      blur.t.value = this.b2.texture;
      blur.d.value.set(0, (0.0056 * this.W) / this.H);
      this.quad(this.blur, this.b1);
    }
    const m = this.main.uniforms;
    m.bgS.value = this.k1.texture;
    m.bgB.value = tmp.texture;
    m.bg1.value = this.gb.textures[1];
    m.c0.value = this.gf.textures[0];
    m.c1.value = this.gf.textures[1];
    m.c2.value = this.gf.textures[2];
    m.uDof.value = L.dof ?? 1;
    m.uFocus.value = L.focus ?? 3;
    m.inkW.value = L.inkW ?? 1.5;
    m.uPx.value = (2 * Math.tan(((cam.fov || 30) * Math.PI) / 360)) / this.H;
    this.quad(this.main, this.comp);
    if (fxScene) {
      r.autoClear = false;
      r.setRenderTarget(this.comp);
      r.render(fxScene, cam);
      r.autoClear = true;
    }
    this.bright.uniforms.t.value = this.comp.texture;
    this.quad(this.bright, this.b1);
    const B = (a, b, d) => {
      this.blur.uniforms.t.value = a.texture;
      this.blur.uniforms.d.value.set(d / a.width, 0);
      this.quad(this.blur, b);
      this.blur.uniforms.t.value = b.texture;
      this.blur.uniforms.d.value.set(0, d / a.height);
      this.quad(this.blur, a);
    };
    B(this.b1, this.b2, 1);
    this.blur.uniforms.t.value = this.b1.texture;
    this.blur.uniforms.d.value.set(0, 0);
    this.quad(this.blur, this.b3);
    B(this.b3, this.b4, 1);
    const f = this.final.uniforms;
    f.t.value = this.comp.texture;
    f.b1.value = this.b1.texture;
    f.b2.value = this.b3.texture;
    f.c2.value = this.gf.textures[2];
    f.figB.value = L.figB ?? 0.35;
    f.vig.value = L.vig ?? 0.42;
    f.sat.value = L.sat ?? 1.05;
    f.con.value = L.con ?? 0.25;
    f.bloom.value = L.bloom ?? 0.8;
    f.fade.value = L.fade ?? 1;
    f.expo.value = L.expo ?? 1;
    f.grain.value = L.grain ?? 1;
    f.lift.value.setRGB(...(L.lift || [0, 0, 0]));
    f.gain.value.setRGB(...(L.gain || [1, 1, 1]));
    f.vigC.value.set(...(L.vigC || [0.5, 0.5]));
    this.quad(this.final, null);
  }
}
