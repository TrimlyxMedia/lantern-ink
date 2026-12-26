import * as THREE from 'three';
import { mat, U, NOISE } from './engine.js';
const v3 = (...a) => new THREE.Vector3(...a);
const lerp = (a, b, k) => a + (b - a) * k;
// Make a repeatable stream of fractions in [0,1) from an integer seed.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const revolve = (pts, seg = 32) =>
  new THREE.LatheGeometry(
    pts.map((p) => new THREE.Vector2(...p)),
    seg,
  );
const makeMesh = (g, m, p, r, s) => {
  const o = new THREE.Mesh(g, m);
  if (p) o.position.set(...p);
  if (r) o.rotation.set(...r);
  if (s) Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s);
  o.frustumCulled = false;
  return o;
};
// ---------- sky ----------
// Build a night sky with moving storm clouds. Options are low, high, cloud and edge colours and drift, the speed of the clouds.
// Call userData.glow([x,y,z],strength) each frame to brighten the clouds around a bolt of lightning, strength 0 to 1.
export function sky({ low = '#334962', high = '#0b101f', cloud = '#101927', edge = '#61829b', drift = 0.165 } = {}) {
  const colour = (c) => ({ value: new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace) }),
    sun = { value: new THREE.Vector4(0, 1, 0, 0) };
  const m = mat({
    id: 148,
    col: low,
    col2: high,
    self: 1,
    side: THREE.BackSide,
    p: [drift, 0, 0, 0],
    uniforms: { uCl: colour(cloud), uEdge: colour(edge), uSun: sun },
    frag: /* glsl */ `
    vec3 dv=normalize(vW-cameraPosition); float el=clamp(dv.y,0.,1.); base=mix(uCol,uCol2,pow(el,.55));
    vec2 cp=dv.xz/max(.025,dv.y+.22); float dr=uTime*uP.x;
    float c1=fbm2(cp*1.1+vec2(dr,dr*.4)); float c2=fbm2(cp*2.7+vec2(-dr*1.4,3.)); float cl=smoothstep(.36,.62,c1*.72+c2*.34);
    vec3 cc=mix(uCl,uEdge,smoothstep(.52,.30,c1*.6+c2*.5)*.55);
    base=mix(base,cc,cl*smoothstep(0.,.12,dv.y+.03));
    float hot=pow(max(0.,dot(dv,normalize(uSun.xyz))),42.); base+=vec3(.52,.64,.76)*hot*uSun.w*(.5+.8*c2);
    float sg=pow(max(dot(dv,normalize(uSun.xyz)),0.),18.)*uSun.w; base+=uEdge*sg;
    base+=vec3(.42,.52,.66)*uFlash*(.35+cl*.8*smoothstep(.45,.75,c2));`,
  });
  // The painted sky keeps its own colour: no fog on the dome.
  m.fragmentShader = m.fragmentShader.replace('col=mix(col,uFogCol,', 'col=mix(col,col,');
  const dome = makeMesh(new THREE.SphereGeometry(180, 48, 32), m);
  dome.renderOrder = -10;
  dome.userData.glow = ([x, y, z], strength) => sun.value.set(x, y * 0.77, z, strength * 0.62);
  return dome;
}
// ---------- brass lantern (figure layer) ----------
// Build a brass lantern at its roll centre with optional uniform scale. Rotate userData.swing in radians.
export function lantern(scale = 1) {
  const s = scale;
  const G = new THREE.Group();
  const br = mat({ col: '#a8752c', ink: 1, id: 24, layer: 1, frag: `lift+=.05*sin(vO.y*90.); base*=.85+.3*vn3(vO*40.);` });
  const dk = mat({ col: '#5b3b1c', ink: 1, id: 25, layer: 1 });
  const gl = mat({
    col: '#ffd27a',
    col2: '#fff3c8',
    self: 1,
    glow: 1.5,
    ink: 0.8,
    id: 26,
    layer: 1,
    p: [1, 0, 0, 0],
    frag: /* glsl */ `
      float an=atan(vO.x,vO.z); float yy=(vO.y-.075)/.12; vec3 vd=normalize(cameraPosition-vW); vec3 rt=normalize(cross(vec3(0,1,0),vd));
      vec3 wc=vec3(modelC.x,vW.y,modelC.z); float xx=dot(vW-wc,rt)/.045; float fl=sin(uTime*11.+yy*5.)*.10*yy;
      float w=.62*(1.-yy)*smoothstep(-.05,.28,yy); float core=smoothstep(w+.12,w-.12,abs(xx-fl));
      base=mix(uCol*vec3(.95,.62,.30),uCol,.45+.3*smoothstep(1.,0.,abs(xx))); base=mix(base,uCol2,core); float off=1.-uP.x;
      base=mix(base,vec3(.12,.15,.17),off); glow=mix(uGlow*(.45+core*1.5),0.,off); selfLit=mix(1.,.2,off);`.replace(
      /modelC/g,
      'vCen',
    ),
  });
  gl.vertexShader = gl.vertexShader
    .replace('out vec3 vV;', 'out vec3 vV; out vec3 vCen;')
    .replace('vW=w.xyz;', 'vW=w.xyz; vCen=(mm*vec4(0.,0.,0.,1.)).xyz;');
  gl.fragmentShader = gl.fragmentShader.replace('in vec3 vV;', 'in vec3 vV; in vec3 vCen;');
  // origin = centre of the wooden grip roll (local X = roll axis, +Z = the way the fingers point); wire and body swing under it
  const SW = new THREE.Group();
  G.add(SW);
  const wd = mat({
    col: '#6d4427',
    col2: '#4a2c19',
    ink: 1,
    id: 27,
    layer: 1,
    frag: 'base=mix(uCol,uCol2,smoothstep(.45,.6,fbm3(vO*vec3(20.,130.,130.))));',
  });
  const RL = 0.104,
    RR = 0.0112;
  const rollG = new THREE.CylinderGeometry(RR, RR, RL, 26, 6);
  rollG.rotateZ(Math.PI / 2);
  const roll = makeMesh(rollG, wd);
  G.add(roll);
  const prox = new THREE.Mesh(new THREE.CylinderGeometry(RR + 0.0014, RR + 0.0014, RL, 16, 1).rotateZ(Math.PI / 2), wd);
  prox.visible = false;
  G.add(prox);
  /* light copy for the hand solver */ const wires = [];
  for (const q of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3(
      [
        [RL / 2 - 0.004, 0],
        [RL / 2 + 0.005, 0],
        [RL / 2 + 0.013, -0.006],
        [RL / 2 + 0.019, -0.025],
        [RL / 2 + 0.021, -0.06],
        [0.068, -0.1],
        [0.0635, -0.128],
      ].map(([x, y]) => v3(x * q, y, 0)),
      false,
      'centripetal',
    );
    const w = makeMesh(new THREE.TubeGeometry(c, 26, 0.003, 7), dk);
    SW.add(w);
    wires.push(w);
  }
  const B = new THREE.Group();
  B.position.y = -0.39;
  SW.add(B);
  B.add(
    makeMesh(
      revolve(
        [
          [0, 0],
          [0.066, 0],
          [0.07, 0.012],
          [0.066, 0.03],
          [0.05, 0.045],
          [0.052, 0.07],
          [0.044, 0.075],
          [0, 0.075],
        ],
        28,
      ),
      br,
    ),
  );
  B.add(
    makeMesh(
      revolve(
        [
          [0.04, 0.075],
          [0.052, 0.1],
          [0.055, 0.135],
          [0.05, 0.17],
          [0.04, 0.195],
        ],
        28,
      ),
      gl,
    ),
  );
  B.add(
    makeMesh(
      revolve(
        [
          [0.044, 0.195],
          [0.054, 0.2],
          [0.05, 0.215],
          [0.034, 0.235],
          [0.036, 0.25],
          [0.02, 0.268],
          [0, 0.27],
        ],
        28,
      ),
      br,
    ),
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.6;
    B.add(makeMesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.16, 5), dk, [Math.sin(a) * 0.06, 0.125, Math.cos(a) * 0.06]));
  }
  B.add(makeMesh(new THREE.TorusGeometry(0.0595, 0.003, 5, 28), dk, [0, 0.135, 0], [Math.PI / 2, 0, 0]));
  for (const q of [-1, 1]) {
    const e = makeMesh(new THREE.TorusGeometry(0.0095, 0.003, 6, 16), dk, [0.06 * q, 0.253, 0], [0, Math.PI / 2, 0]);
    B.add(e);
    const st = makeMesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.03, 6), dk, [0.046 * q, 0.243, 0], [0, 0, Math.PI / 2]);
    B.add(st);
  }
  G.scale.setScalar(s);
  G.userData = { glass: gl, swing: SW, roll, prox, wires, rr: RR, rl: RL, flame: v3(0, -0.39 + 0.13, 0) };
  return G;
}
const fxMat = (E, vs, fs, un = {}, blend = THREE.NormalBlending) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: blend,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: U.uTime,
      dB: { value: E.gb.textures[1] },
      dF: { value: E.gf.textures[1] },
      dF2: { value: E.gf.textures[2] },
      res: { value: new THREE.Vector2(E.comp.width, E.comp.height) },
      ...un,
    },
    vertexShader: vs,
    fragmentShader:
      /* glsl */ `
        precision highp float; out vec4 o; uniform sampler2D dB,dF,dF2; uniform vec2 res; uniform float uTime; float occ(float z,float soft){
        vec2 u=gl_FragCoord.xy/res; float b=texture(dB,u).z; if(b<=0.) b=1e4; float f=texture(dF,u).z; if(texture(dF2,u).w<.5||f<=0.) f=1e4;
        return smoothstep(0.,soft,min(b,f)-z);}\n` +
      NOISE +
      fs,
  });
// Draw rain with count, box in m, velocity in m/s, length and width in m, opacity, color, seed, yaw in radians and splash.
export function rain(engine, options = {}) {
  const E = engine,
    o = options;
  const n = o.count || 1400,
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = rng(o.seed || 5);
  // The two exterior volumes share the same yard coordinates.
  const box = v3(...(o.box || [9, 7, 9])),
    vel = v3(...(o.velocity || [2.2, -13, 1])),
    ctr = v3();
  const splashZone = o.splash;
  const pane = box.x < 1;
  const length = (o.length || 0.42) * (pane ? 0.32 : 1),
    width = (o.width || 0.0008) * (pane ? 1.9 : 7.8);
  const extra = splashZone ? Math.floor(n * 0.2) : 0;
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array((n + extra) * 8), 8, 1);
  data.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('tail', new THREE.InterleavedBufferAttribute(data, 4, 0));
  g.setAttribute('tip', new THREE.InterleavedBufferAttribute(data, 4, 4));
  g.instanceCount = n + extra;
  const m = fxMat(
    E,
    /* glsl */ `
    in vec4 tail; in vec4 tip;
    uniform vec2 res;
    out vec2 uvRain;
    out vec3 eye;
    out vec3 world;
    out vec4 stroke;
    void main(){
      vec4 a=modelViewMatrix*vec4(tail.xyz,1.);
      vec4 b=modelViewMatrix*vec4(tip.xyz,1.);
      float z=-(a.z+b.z)*.5;
      if(tip.w<=0. || max(a.z,b.z)>-.065){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      vec2 dir=normalize(b.xy*(-a.z)-a.xy*(-b.z)+vec2(.0000001));
      float closeUp=1.-smoothstep(1.9,3.06,z);
      float farAway=smoothstep(4.3,6.5,z);
      float px=2.*z/(res.y*projectionMatrix[1][1]);
      // Closer than 2.8 m a drop keeps its width in the picture, otherwise single streaks become bars.
      float diameter=tail.w*min(1.,z/2.8)*(1.+.13*closeUp-.13*farAway);
      float aa=max(px,diameter*mix(.15,.58,closeUp));
      float span=diameter+aa;
      vec4 c=mix(a,b,position.y);
      c.xy+=vec2(-dir.y,dir.x)*position.x*.5*span;
      uvRain=position.xy;
      eye=c.xyz;
      world=(modelMatrix*vec4(mix(tail.xyz,tip.xyz,position.y),1.)).xyz;
      float gain=(.92+.22*closeUp-.39*farAway)*(1.-smoothstep(7.,18.,z)*.74);
      stroke=vec4(diameter/span,aa/span,tip.w*gain*smoothstep(.4,2.6,z),diameter/z);
      gl_Position=projectionMatrix*c;
    }`,
    /* glsl */ `
    in vec2 uvRain;
    in vec3 eye;
    in vec3 world;
    in vec4 stroke;
    uniform vec3 col,uLampPos,uLampCol;
    uniform float uLampR,uFlash,op,uPortrait;
    uniform vec4 uHead;
    void main(){
      float y=uvRain.y;
      float width=stroke.x*(.68+.32*smoothstep(.0,.42,y)-.17*smoothstep(.84,1.,y));
      float edge=1.-smoothstep(max(0.,width-stroke.y),width+stroke.y,abs(uvRain.x));
      float brush=edge*smoothstep(0.,.29,y)*(1.-smoothstep(.82,1.,y));
      float cover=occ(length(eye),.026);
      float broad=smoothstep(.0011,.002,stroke.w);
      if(uPortrait>0.){
        vec3 h=(viewMatrix*vec4(uHead.xyz,1.)).xyz;
        float radius=length(cross(h,normalize(eye)));
        cover*=mix(.14*(1.-broad),1.,smoothstep(.157,.27,radius));
      }
      if(texture(dF2,gl_FragCoord.xy/res).w>1.5) cover*=.12*(1.-broad);
      float amber=(1.-smoothstep(.06,1.,distance(world,uLampPos)/max(.001,uLampR)))*min(1.,uLampCol.r*1.8);
      float flash=1.-exp(-10.*max(uFlash,0.));
      vec3 paint=mix(col*vec3(.85,.96,1.06),vec3(1.,.74,.39),amber);
      paint=mix(paint,vec3(.9,.965,1.),flash*.84);
      float alpha=op*stroke.z*min(1.,stroke.x*1.6)*brush*cover*(1.+.45*amber+.62*flash);
      o=vec4(paint,min(.78,alpha));
    }`,
    {
      uLampPos: U.uLampPos,
      uLampCol: U.uLampCol,
      uLampR: U.uLampR,
      uFlash: U.uFlash,
      uPortrait: U.uPortrait,
      uHead: U.uHead,
      col: { value: new THREE.Color().setStyle(o.color || '#b9cdd6', THREE.LinearSRGBColorSpace) },
      op: { value: o.opacity ?? 0.42 },
      ctr: { value: ctr },
      box: { value: box },
      vel: { value: vel },
    },
  );
  m.forceSinglePass = true;
  const s = makeMesh(g, m);
  s.userData.follow = (c) => ctr.copy(c);
  const { sin, cos, abs, sqrt, min, max, floor } = Math;
  const fract = (x) => x - floor(x),
    smooth = (x) => {
      const k = min(1, max(0, x));
      return k * k * (3 - 2 * k);
    };
  const speed = max(1, -vel.y);
  const drops = [];
  let next = n;
  for (let i = 0; i < n; i++) {
    const splash = splashZone && next + 2 <= n + extra;
    const d = {
      i,
      phase: r(),
      x: r(),
      z: r(),
      factor: 0.84 + 0.32 * r(),
      size: 0.75 + 0.5 * r(),
      light: 0.53 + 0.62 * r(),
      tilt: ((2 * r() - 1) * Math.PI) / 90,
      az: r() * 6.283,
    };
    if (splash) {
      d.side = next;
      d.count = next + 3 <= n + extra && r() < 0.42 ? 3 : 2;
      next += d.count;
      d.duration = r() < 0.5 ? 3 : 4;
      d.kind = true;
    }
    drops.push(d);
  }

  // End points in local metres. Each impact has its own spray slots.
  const A = data.array;
  function line(i, a, b, w, k) {
    let j = i * 8;
    A[j++] = a.x;
    A[j++] = a.y;
    A[j++] = a.z;
    A[j++] = w;
    A[j++] = b.x;
    A[j++] = b.y;
    A[j++] = b.z;
    A[j] = k;
  }
  const a = v3(),
    b = v3(),
    p = v3();
  function spray(d, age, amp) {
    const u = (age * 24) / d.duration;
    if (u < 0 || u >= 1) return;
    const life = d.duration / 24;
    for (let j = 0; j < d.count; j++) {
      const phi = d.az + j * 2.63,
        reach = 0.044 + 0.046 * fract(d.z * 6 + j * 0.61);
      const height = 4.905 * life * life * (0.92 + 0.25 * sin(phi));
      const point = (q, v) => q.set(p.x + reach * cos(phi) * v, p.y + height * v * (1 - v), p.z + reach * sin(phi) * v);
      point(a, max(0, u - 0.2));
      point(b, min(1, u + 0.3));
      line(d.side + j, a, b, 0.0048 * d.size, amp * (1 - 0.63 * u));
    }
  }
  function draw(t) {
    A.fill(0);
    const wind = U.uWind.value,
      yaw = o.yaw ?? 0;
    const vx = vel.x * cos(yaw) + vel.z * sin(yaw) + wind.x * 6,
      vz = vel.z * cos(yaw) - vel.x * sin(yaw) + wind.z * 6;
    const gust = (q) => -0.085 * cos(2.29 * q) - 0.014 * cos(4.95 * q);
    const wave = gust(t);
    for (const d of drops) {
      const vy = speed * d.factor,
        dx = (vx + d.tilt * speed * cos(d.az)) * d.factor,
        dz = (vz + d.tilt * speed * sin(d.az)) * d.factor;
      const span = (length * (0.68 + 0.64 * d.z)) / Math.hypot(dx, vy, dz);
      const hit = d.kind;
      const fall = box.y / vy,
        rest = (hit ? d.duration / 24 : span) + 0.0625;
      const period = fall + rest,
        cycle = floor(t / period + d.phase);
      const age = t - (cycle + 1 - d.phase) * period + rest;
      if (age > rest - 0.0625) continue;
      const rx = fract(d.x + cycle * 0.61803399),
        rz = fract(d.z + cycle * 0.41964338);
      let gain = d.light * smooth((fall + age) / min(0.092, 0.38 * fall));
      p.set(ctr.x + (rx - 0.5) * box.x, ctr.y - box.y * 0.5, ctr.z + (rz - 0.5) * box.z);
      if (hit) spray(d, age, 1.68 * d.light);
      if (age >= span) continue;
      // Integrate the common gust back from the impact, including the shutter interval.
      const drift = wave - gust(t - age);
      const head = min(0, age),
        tail = age - span;
      const offset = head === 0 ? 0 : age + drift,
        back = tail + drift + gust(t - span) - wave;
      b.set(p.x + dx * offset, p.y - vy * head, p.z + dz * offset);
      a.set(p.x + dx * back, p.y - vy * tail, p.z + dz * back);
      {
        gain *= smooth((box.x * 0.5 - abs(b.x - ctr.x)) / 0.18) * smooth((box.z * 0.5 - abs(b.z - ctr.z)) / 0.26);
      }
      const patch = 0.53 + 0.29 * sin(0.96 * b.x + 1.24 * b.z + 3.9 * t) + 0.18 * sin(2.73 * b.x - 0.76 * b.z + 2.4 * t);
      gain *= 0.24 + 0.83 * smooth((patch - 0.08) * 1.26);
      if (age > 0) gain *= 1 - smooth(age / span);
      line(d.i, a, b, width * d.size, gain);
    }
    data.needsUpdate = true;
  }
  // Three uploads instance attributes during scene traversal, before onBeforeRender.
  s.updateMatrixWorld = function (force) {
    THREE.Mesh.prototype.updateMatrixWorld.call(this, force);
    draw(U.uTime.value);
  };
  return s;
}
// Place dust with count, center and box in metres, velocity in m/s, size in metres, seed, color and opacity.
export function dust(engine, options = {}) {
  const E = engine,
    o = options;
  const n = o.count || 120,
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = rng(o.seed || 9),
    a = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) a[i] = r();
  g.setAttribute('rnd', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  const m = fxMat(
    E,
    /* glsl */ `
      in vec4 rnd; uniform float uTime,size; uniform vec3 vel,box,ctr; out vec2 q; out float vZ; out float k; void main(){
      vec3 p=rnd.xyz*box+vel*(.5+rnd.w)*uTime+vec3(sin(uTime*1.3+rnd.x*40.),sin(uTime*.9+rnd.y*40.),cos(uTime*1.1+rnd.z*40.))*.12;
      p=mod(p,box)-box*.5+ctr; vec4 c=viewMatrix*vec4(p,1.); q=position.xy; c.xy+=q*size*(.4+rnd.w); vZ=-c.z; k=.5+.5*sin(uTime*3.+rnd.y*30.);
      gl_Position=projectionMatrix*c; }`,
    /* glsl */ `
      in vec2 q; in float vZ; in float k; uniform vec3 col; uniform float op; void main(){ float d=smoothstep(1.,.2,length(q));
      o=vec4(col,d*op*(.4+.6*k)*occ(vZ,.05)); }`,
    {
      size: { value: o.size || 0.006 },
      vel: { value: v3(...(o.velocity || [0.05, 0.08, 0])) },
      box: { value: v3(...(o.box || [4, 3, 4])) },
      ctr: { value: v3(...(o.center || [0, 1.5, 0])) },
      col: { value: new THREE.Color().setStyle(o.color || '#ffd9a0', THREE.LinearSRGBColorSpace) },
      op: { value: o.opacity ?? 0.6 },
    },
  );
  return makeMesh(g, m);
}
// Add flame glow with position and size in metres, ray, color, opacity and occlusion weights.
export function halo(engine, options = {}) {
  const E = engine,
    o = options;
  const m = fxMat(
    E,
    /* glsl */ `
      uniform vec3 pos; uniform float size; out vec2 q; out float vZ; void main(){ vec4 c=viewMatrix*vec4(pos,1.); q=position.xy; c.xy+=q*size;
      vZ=-c.z; gl_Position=projectionMatrix*c; }`,
    /* glsl */ `
      in vec2 q; in float vZ; uniform vec3 col; uniform float op,ray,ob; void main(){ float r=length(q); float a=atan(q.y,q.x);
      float g=pow(max(1.-r,0.),2.6); float rr=.8+.2*vn2(vec2(a*6.,uTime*.7))+ray*pow(vn2(vec2(a*9.+uTime*.25,3.)),3.)*2.*(1.-r);
      o=vec4(col*g*rr*op*mix(1.,occ(vZ,.25),ob),1.); }`,
    {
      ob: { value: o.occlusion ?? 0 },
      pos: { value: v3(...(o.position || [0, 0, 0])) },
      size: { value: o.size || 1 },
      col: { value: new THREE.Color().setStyle(o.color || '#ffad52', THREE.LinearSRGBColorSpace) },
      op: { value: o.opacity ?? 0.5 },
      ray: { value: o.ray ?? 0 },
    },
    THREE.CustomBlending,
  );
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneFactor;
  m.blendEquation = THREE.AddEquation;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return makeMesh(new THREE.PlaneGeometry(2, 2), m);
}
const PI = Math.PI,
  V = (...p) => new THREE.Vector3(...p);
function group(parent, name, support, p = [0, 0, 0], yaw = 0) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...p);
  g.rotation.y = yaw;
  if (support) g.userData.support = support;
  parent?.add(g);
  return g;
}
function mesh(g, geo, m, p = [0, 0, 0], r = [0, 0, 0]) {
  const v = new THREE.Mesh(geo, m);
  v.position.set(...p);
  v.rotation.set(...r);
  v.name = g.name + '/' + (g.children.length + 1);
  g.add(v);
  return v;
}
function pole(g, m, a, b, r, s = r, n = 8) {
  const d = V(...b).sub(V(...a)),
    v = mesh(
      g,
      new THREE.CylinderGeometry(s, r, d.length(), n),
      m,
      V(...a)
        .lerp(V(...b), 0.5)
        .toArray(),
    );
  v.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return v;
}
function geo(P, I) {
  const v = new THREE.BufferGeometry();
  v.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  v.setIndex(I);
  v.computeVertexNormals();
  return v;
}
// The adze varies the bevel, leaving the bearing faces true.
// Add a hewn +X plank at a centre in metres with optional Z, Y and X rotations in radians.
export function plank(parent, material, position, length, height, depth, angle = 0, yaw = 0, roll = 0) {
  const g = parent,
    m = material,
    p = position,
    l = length,
    h = height,
    d = depth;
  const P = [],
    I = [],
    b = Math.min(0.018, h * 0.14, d * 0.19),
    n = Math.max(2, Math.ceil(l / 0.54));
  const seed = p[0] * 23 + p[1] * 31 + p[2] * 13;
  for (let i = 0; i <= n; i++) {
    const x = l * (i / n - 0.5);
    for (let k = 0; k < 4; k++) {
      const y = k === 0 || k === 3 ? 1 : -1,
        z = k < 2 ? 1 : -1,
        e = b * (0.76 + 0.3 * Math.sin(seed + 2 * i + k * 7));
      for (const a of k % 2 ? [1, 0] : [0, 1]) P.push(x, y * (h * 0.5 - e * a), z * (d * 0.5 - e * (1 - a)));
    }
    if (i)
      for (let j = 0; j < 8; j++) {
        const a = (i - 1) * 8 + j,
          c = (i - 1) * 8 + ((j + 1) % 8);
        I.push(a, c, a + 8, c, c + 8, a + 8);
      }
  }
  for (let i = 1; i < 7; i++) I.push(0, i + 1, i, n * 8, n * 8 + i, n * 8 + i + 1);
  const q = mesh(g, geo(P, I).toNonIndexed(), m, p, [roll, yaw, angle, 'YXZ']);
  q.geometry.computeVertexNormals();
  return q;
}
// Join two metre points with a rectangular timber of the given height and depth in metres.
export function post(parent, material, start, end, height, depth) {
  const g = parent,
    m = material,
    a = start,
    b = end,
    h = height,
    d = depth;
  const v = V(...b).sub(V(...a)),
    q = plank(
      g,
      m,
      V(...a)
        .lerp(V(...b), 0.5)
        .toArray(),
      v.length(),
      h,
      d,
    );
  q.quaternion.setFromUnitVectors(V(1, 0, 0), v.normalize());
  return q;
}
// Mix two display colours with a dried edge wash, id, ink weight, optional fragment code and layer 0 or 1.
export function paint(col, col2, id, ink = 0.65, frag = '', layer = 0) {
  return mat({
    col,
    col2,
    id,
    ink,
    layer,
    frag:
      `{
    float pool=fbm3(vO*vec3(5.,3.,5.)+1.7);
    base=mix(base,uCol2,smoothstep(.475,.52,pool)*.64+.26*(1.-smoothstep(.0,.042,abs(pool-.51))));
    base*=.94+.14*brush.x;
  }` + frag,
  });
}
// Paint wood along local X with two display colours, material id, optional wet sheen and layer 0 or 1.
export function wood(col, col2, id, wet = false, layer = 0) {
  return mat({
    col,
    col2,
    id,
    ink: layer ? 0.72 : 0.42,
    layer,
    p: [wet ? 1 : 0, 0, 0, 0],
    frag: `{
    vec2 q=vec2(vO.x,vO.y+vO.z*.86);
    bool logWall=uId>=162. && uId<164.;
    if(logWall)q.x*=.59;
    float h=h21(vec2(uId,1.));
    float tide=vn2(q*vec2(2.2,8.)+h*9.);
    q.y+=.022*(tide-.5)+.005*sin(q.x*6.+h*29.);
    float kr=length((q-vec2(.38*sin(42.*h),.03))*vec2(7.,25.));
    float fl=vn2(q*vec2(2.8,39.)+h*15.+exp(-kr)*2.);
    float cut=vn2(q*vec2(4.,112.)+7.5);
    float pool=fl*.49+tide*.36+cut*.15;
    base=mix(uCol,uCol2,.13+.56*smoothstep(.42,.57,pool)+.23*(1.-smoothstep(.0,.05,abs(pool-.556))));
    base*=.92+.17*vn2(q*vec2(3.,14.)+2.)-.24*smoothstep(.7,.78,cut)*smoothstep(.4,.52,tide);
    base*=1.-.36*(1.-smoothstep(.28,.41,kr))-.20*(1.-smoothstep(.04,.13,abs(kr-.93)));
    base*=1.+.16*smoothstep(.72,.80,fl);
    if(logWall)base=mix(mix(uCol,uCol2,.44),base,.67);
    if(uP.x>.5){
      float wick=vn2(vec2(vO.x*1.9,q.y*23.)+8.);
      base*=.72+.27*smoothstep(.3,.55,wick);
      vec3 up=transpose(mat3(viewMatrix))*n;
      base+=vec3(.048,.09,.13)*smoothstep(.58,.65,wick)*(.38+max(up.y,0.));
    }
  }`,
  });
}
const bright = (t, starts) =>
  starts.some((x) => {
    const f = t * 24 - x + 1e-5;
    return f >= 0 && (f < 3 || (f >= 4 && f < 6));
  });
// Fork lightning from position in metres. Set height, width (1 = 1 percent of the height), seed, yaw in radians and strike frames at 24 fps.
// Call at(seconds). The paint filter swallows thin lines: a bolt that is far away needs a width of about 5.
export function bolt(options = {}) {
  const o = options;
  const r = rng(o.seed ?? 51),
    frames = o.frames ?? [0];
  const g = group(null, 'lightning', 'clouds', o.position ?? [12, 11, 27], o.yaw ?? 0);
  const P = [],
    I = [],
    n = 35,
    h = o.height ?? 10.4,
    width = o.width ?? 1,
    branches = 4 + Math.floor(4 * r());
  function stroke(points, w) {
    for (let i = 0; i < points.length; i++) {
      const k = i / (points.length - 1),
        [x, y] = points[i],
        j = P.length / 3;
      const d = w * (1 - 0.95 * k) * (0.55 + 0.73 * r());
      P.push(x - d, y, 0, x + d, y, 0);
      if (i) I.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
  }
  const path = [[0, 0]];
  for (let i = 1; i <= n; i++) path.push([path[i - 1][0] + (0.48 - r()) * h * 0.083, (-h * (i - 0.55 * r())) / n]);
  stroke(path, h * 0.0049 * width);
  for (let i = 0; i < branches; i++) {
    const k = Math.floor(3 + ((i + r()) * 24) / branches),
      pts = [path[k]],
      s = i % 2 ? 1 : -1;
    for (let j = 1; j <= 10; j++) pts.push([pts[j - 1][0] + s * (r() - 0.19) * h * 0.048, pts[j - 1][1] - r() * h * 0.045]);
    stroke(pts, h * 0.0028 * width);
  }
  mesh(g, geo(P, I), mat({ id: 147, ink: 0, col: '#e4f6ff', self: 1, glow: 2.7 }));
  g.userData.branches = branches;
  g.at = g.userData.at = (t) => {
    g.visible = bright(t, frames);
  };
  g.at(0);
  return g;
}

// Add a log wall centred at its base. Width, height and log diameter in metres, optional yaw in radians.
export function logWall(parent, position, width, height, diameter = 0.19, yaw = 0) {
  const wall = group(parent, 'logs', null, position, yaw);
  const count = Math.ceil(height / diameter),
    pitch = height / count;
  for (let i = 0; i < count; i++) {
    const surface = wood('#967154', '#48372f', 162 + (i % 5) * 0.3);
    const log = plank(wall, surface, [0, pitch * (i + 0.5), 0], width, pitch, pitch);
    const attr = log.geometry.attributes.position;
    for (let j = 0; j < attr.count; j++) {
      const z = attr.getZ(j);
      attr.setZ(j, z * (1.06 - 0.17 * (attr.getY(j) / pitch) ** 2) + 0.005 * Math.sin(attr.getX(j) * 1.5 + i));
    }
    log.geometry.computeVertexNormals();
  }
  return wall;
}
// Lay rope through metre points. Optional radius in metres, closed loop, ink layer and number of segments.
export function rope(parent, points, radius = 0.014, { closed = false, layer = 0, segments = points.length * 3 } = {}) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((point) => V(...point)),
    closed,
  );
  const turns = Math.round(curve.getLength() / (radius * 1.5));
  const fibre = mat({
    id: 135,
    col: '#cf9b5f',
    ink: 0.76,
    layer,
    p: [turns, 0, 0, 0],
    frag: `{
   float strand=fract(vUv.x*uP.x+vUv.y*3.);
   base*=.56+.49*smoothstep(.14,.46,strand);
   base*=.89+.20*brush.y;
   line=max(line,.75*(1.-smoothstep(.0,.095,strand)));
 }`,
  });
  return mesh(parent, new THREE.TubeGeometry(curve, segments, radius, 7, closed), fibre);
}
// Place an open slatted crate on its base in metres with optional size multiplier and yaw in radians.
export function crate(parent, position, scale = 1, yaw = 0) {
  const box = group(parent, 'crate', null, position, yaw);
  box.scale.setScalar(scale);
  const pine = wood('#af8257', '#603e29', 172),
    oak = wood('#76533c', '#322726', 173);
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      plank(box, pine, [0, 0.065 + j * 0.106, sign * 0.21], 0.61, 0.096, 0.022);
      plank(box, oak, [sign * 0.29, 0.065 + j * 0.106, 0], 0.394, 0.096, 0.024, 0, PI / 2);
    }
    for (const end of [-1, 1]) plank(box, oak, [sign * 0.255, 0.172, end * 0.174], 0.344, 0.045, 0.045, PI / 2);
  }
  plank(box, pine, [0, 0.009, 0], 0.58, 0.018, 0.4);
  return box;
}
// Scatter a seeded handful of tapered straw at a ground point in metres. Options are count, spread in metres and seed.
export function straw(parent, position, { count = 65, spread = 0.3, seed = 12 } = {}) {
  const random = rng(seed),
    points = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    const x = (random() - 0.5) * spread,
      z = (random() - 0.5) * spread,
      a = random() * 6.28;
    const dx = Math.cos(a),
      dz = Math.sin(a),
      len = 0.055 + 0.14 * random(),
      lift = 0.004 + random() * 0.026;
    const start = points.length / 3;
    for (let j = 0; j <= 2; j++)
      for (const sign of [-1, 1]) {
        const width = [0.002, 0.004, 0.0001][j] * sign;
        points.push(x + (dx * len * j) / 2 + dz * width, j === 1 ? lift : 0.001, z + (dz * len * j) / 2 - dx * width);
      }
    for (let k = start; k <= start + 2; k += 2) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  return mesh(parent, geo(points, indices), paint('#dfb86b', '#77503a', 137, 0.16), position);
}
// Add lamp reflections and staggered rain rings to a material. Scale is the spacing in metres. Use on a horizontal surface.
export function puddles(material, scale = 0.58) {
  material.uniforms.uP2.value.x = scale;
  material.fragmentShader = material.fragmentShader.replace(
    ' mat3 iv=',
    `{
  vec2 pond=vW.xz/uP2.x;
  float water=fbm2(pond*vec2(.87,2.1));
  float wetPatch=smoothstep(.46,.54,water);
  vec2 rippleId=floor(pond);
  float cycle=fract(uTime*1.72+h21(rippleId));
  float slope=length(fract(pond)-.5);
  float ringlet=(1.-smoothstep(.0,.036,abs(slope-.45*cycle)))*sin(cycle*3.14159);
  vec2 lampRay=vW.xz-uLampPos.xz;
  float fall=1.-smoothstep(.35,1.72,length(lampRay));
  float streak=1.-smoothstep(.055,.34,abs(lampRay.y+.08*lampRay.x+.16*(water-.5)));
  base+=vec3(.34,.18,.066)*fall*(.6+.6*water);
  base=mix(base,base*vec3(.67,.78,.94)+vec3(.058,.094,.18),wetPatch);
  base+=(vec3(.22,.32,.42)*ringlet+vec3(.83,.5,.17)*streak*fall)*wetPatch;
 } mat3 iv=`,
  );
  return material;
}
// Make a camera-facing smoke wisp in the FX layer. Optional width, height in metres and opacity.
export function smoke(engine, { width = 0.27, height = 0.6, opacity = 0.32 } = {}) {
  const material = fxMat(
    engine,
    `out vec2 q;out float z;
 void main(){q=uv;vec4 c=modelViewMatrix*vec4(position,1.);z=length(c.xyz);gl_Position=projectionMatrix*c;}`,
    `
 in vec2 q;in float z;uniform float amount;
 void main(){
   float t=uTime*2.6;
   float x=q.x-.5+.10*sin(q.y*8.-t)+.08*sin(q.y*13.+t*.8);
   float w=.059+q.y*.30;
   float a=(1.-smoothstep(.0,w,abs(x)))*sin(q.y*3.14159);
   o=vec4(.76,.84,.96,a*amount*occ(z,.024)*(.57+.64*vn2(q*6.-t)));
 }`,
    { amount: { value: opacity } },
  );
  material.forceSinglePass = true;
  return makeMesh(new THREE.PlaneGeometry(width, height), material);
}
// Return a small breath plume for the FX scene. Optional width, height in metres and opacity override the defaults.
export function breath(engine, options = {}) {
  return smoke(engine, { width: 0.18, height: 0.22, opacity: 0.29, ...options });
}
// Lay wet earth with a muddy track along Z. The puddles mirror the lamp and carry rain rings.
// Options are track, the half width of the mud, and size, both in metres.
export function ground(parent, { track = 1.15, size = 110 } = {}) {
  const earth = mat({
    id: 153,
    col: '#604c44',
    col2: '#302e32',
    ink: 0.08,
    p: [1.15 / track, 0, 0, 0],
    frag: `{
    vec2 p=vO.xz;
    float r=vn2(p*vec2(1.7,.84)),w=fbm2(p*vec2(3.7,2.7));
    float x=(p.x+.12*sin(p.y*1.38)+.06*(r-.5))*uP.x;
    float path=1.-smoothstep(1.03,1.25,abs(x)+.53*(w-.5));
    float rut=abs(abs(x)-.65+.065*(w-.5))/uP.x;
    float groove=1.-smoothstep(.057,.092,rut);
    base=mix(vec3(.195,.237,.216),mix(uCol,uCol2,.28+.5*smoothstep(.41,.56,r*.35+w*.65)),path);
    base*=.76+.34*r-.32*groove+.18*(1.-smoothstep(.0,.022,abs(rut-.105)));
    float pool=.5*vn2(p*vec2(2.4,1.1)+6.)+.34*w+.31*groove+.11*path;
    float wet=smoothstep(.708,.737,pool)*path;
    base*=1.-.40*(1.-smoothstep(.0,.044,abs(pool-.702)))*path;
    // Stagger the impacts and let both rims die before the next drop.
    vec2 tile=p*2.78;
    tile.x+=.48*mod(floor(tile.y),2.);
    vec2 cp=floor(tile);
    float seed=h21(cp+3.);
    float phase=uTime*(1.12+.91*seed)+seed*9.;
    float age=fract(phase);
    vec2 spot=cp+floor(phase)*vec2(3.,11.);
    vec2 delta=fract(tile)-.5+.16*(vec2(h21(spot),h21(spot+7.))-.5);
    float rim0=length(delta)-(.045+.355*age);
    float lip=1.-smoothstep(.009,.041,abs(rim0));
    float echo=1.-smoothstep(.0,.028,abs(rim0+.086));
    float activePool=smoothstep(.05,.23,seed-.58*smoothstep(3.,12.,length(vV)));
    float ring=(lip+.40*echo)*smoothstep(.0,.10,age)*(1.-smoothstep(.32,1.,age));
    ring*=activePool*(.54+.46*smoothstep(.25,.61,vn2(p*24.)));
    vec3 dir=normalize(vW-cameraPosition);
    vec3 ray=reflect(dir,vec3(0.,1.,0.));
    vec2 broken=vec2(w-.5,vn2(p*vec2(12.,36.))-.5)+ring*.24;
    vec3 Lp=uLampPos-vW;
    // A warm pool of light goes with the lantern and glints in the puddles it passes.
    float poolMud=1.-smoothstep(.45,1.62,length(Lp.xz));
    float brushMud=vn2(p*vec2(9.,35.))+.41*ring;
    float shineMud=1.-smoothstep(.067,.316,abs(Lp.z+.19*Lp.x+.083*(w-.5)));
    float glint=shineMud*poolMud*(.31+.69*smoothstep(.39,.59,brushMud));
    base+=poolMud*vec3(.275,.146,.054)*(.71+.39*w);
    float skyLight=.09+.08*smoothstep(.38,.55,w)+.18*ring;
    vec2 uvR=normalize(ray.xz+.0001);
    float stripe=1.-smoothstep(.008,.13,abs(uvR.x-.44+broken.y*.29));
    vec3 water=vec3(.57,.73,.95)*(skyLight+uFlash*(.27+.46*stripe));
    water+=uLampCol*(.42+.9*step(.39,w))*glint;
    base=mix(base,water,wet); selfLit=.87*wet;glow=wet*(.16*uFlash+.25*glint);
  }`,
  });
  return mesh(parent, new THREE.PlaneGeometry(size, size).rotateX(-PI / 2), earth);
}
// Paint two dark bands of trees around a centre [x,z] in metres, 27 and 39 metres away.
export function treeline(parent, [cx, cz] = [0, 0], seed = 391) {
  const random = rng(seed),
    wood = group(parent, 'far wood', null);
  for (const [radius, scale, col] of [
    [39, 1.3, '#253548'],
    [27, 1, '#162632'],
  ]) {
    const points = [],
      indices = [];
    for (let j = 0; j <= 360; j++) {
      const a = (j * PI) / 180,
        h = scale * (2.35 + 0.76 * Math.sin(6 * a) + 0.52 * Math.sin(17 * a) + random() * 0.61);
      for (const y of [0, h]) points.push(cx + radius * Math.cos(a), y, cz + radius * Math.sin(a));
      const k = j * 2;
      if (j) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
    mesh(wood, geo(points, indices), mat({ id: 154, col, self: 0.55, frag: 'base*=.76+.24*vn3(vO*vec3(1.4,.38,1.4));' }));
  }
  return wood;
}
// Plant tufts of rushes in a field [x0,x1,z0,z1] in metres. Options are count and seed.
export function grass(parent, [x0, x1, z0, z1], { count = 110, seed = 208 } = {}) {
  const random = rng(seed),
    points = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    const x = lerp(x0, x1, random()),
      z = lerp(z0, z1, random());
    for (let j = 0; j < 8; j++) {
      const a = x + (random() - 0.5) * 0.34,
        b = z + random() * 0.25,
        k = points.length / 3;
      points.push(a - 0.022, 0, b, a + 0.022, 0, b, a + random() * 0.28 - 0.21, 0.06 + random() * 0.24, b + 0.07);
      indices.push(k, k + 1, k + 2);
    }
  }
  return mesh(parent, geo(points, indices), paint('#545641', '#37382c', 156, 0.18));
}
