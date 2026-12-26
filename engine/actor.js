import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mat, U } from './engine.js';
import { fitOilskin, poseOilskin } from './cloth.js';
const V = THREE.Vector3,
  Q = THREE.Quaternion;
const v3 = (...a) => new V(...a);
const tl = new THREE.TextureLoader();
import { boneName } from './grip.js';
async function texture(url) {
  if (url?.isTexture) return url;
  const map = await tl.loadAsync(url);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.flipY = false;
  return map;
}

// A skinned figure in metres, facing +Z with +Y up. Add actor.fig to the ink scene.
export class Actor {
  // Load rig and clip URLs, {face,lips} map URLs or textures and the display hex palette from character.json.
  static async load(url, clipsUrl, textures, palette) {
    const [model, clips, face, lips] = await Promise.all([
      new GLTFLoader().loadAsync(url),
      fetch(clipsUrl).then((response) => {
        if (!response.ok) throw Error('Cannot load ' + clipsUrl);
        return response.json();
      }),
      texture(textures.face),
      texture(textures.lips),
    ]);
    return new Actor(model.scene, clips, { face, lips }, palette);
  }
  constructor(scene, clips, textures, palette) {
    this.g = scene;
    this.clips = clips;
    this.parts = {};
    this.bones = {};
    const P = palette;
    const { face, lips } = textures;
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o.isBone) this.bones[this.nm(o)] = o;
    });
    const CL = /* glsl */ `
      base*=.93+.14*fbm3(vO*5.5)+.05*(brush.x-.5); { float w0=fbm3(vO*vec3(2.6,1.7,2.6)+3.1);
      base=mix(base,base*vec3(.80,.77,.80),smoothstep(.485,.525,w0)*(.30+.35*(1.-smoothstep(.0,.035,abs(w0-.525)))));
      base=mix(base,base*vec3(1.10,1.07,.98),smoothstep(.445,.40,w0)*.55); }`; // watercolour: mottling plus large dried-edge washes
    const mats = {
      body: mat({
        id: 10,
        layer: 1,
        ink: 1,
        col: P.skin,
        map: face,
        map2: lips,
        defines: { SKIN: 1 },
        frag: /* glsl */ `
        vec4 ft=texture(map,vUv); lift-=ft.g*.30; base=mix(base,base*vec3(1.02,.70,.66),ft.b*.58); base*=.97+.06*fbm3(vO*14.);
        float lp=texture(map2,vUv).r; base=mix(base,base*vec3(.84,.60,.60),lp*uP.x); warm=1.; if(vO.y<uP.y&&abs(vO.x)>uP.z){ base*=vec3(1.,.955,.94);
        }`,
        p: [0.43, 0, 0.2, 0],
      }),
      eyes: mat({
        id: 11,
        layer: 1,
        ink: 0,
        col: P.eye,
        col2: P.iris,
        defines: { HAS_CENTER: 1 },
        frag: /* glsl */ `
        vec3 e=normalize(vO-vC); float an=acos(clamp(dot(e,normalize(uGaze)),-1.,1.)); float ir=smoothstep(uP.x+.02,uP.x-.02,an);
        vec3 iris=mix(uCol2*1.45,uCol2*.55,smoothstep(-.20,.16,e.y-uGaze.y)); iris*=.88+.24*vn2(vec2(atan(e.x-uGaze.x,e.y-uGaze.y)*7.,an*6.));
        base=mix(uCol,uCol*vec3(.60,.58,.62),smoothstep(.12,.30,e.y+.02));
        base=mix(base,uCol*vec3(.86,.74,.70),smoothstep(.55,.95,abs(e.x-uGaze.x*.0)));
        base=mix(base,iris,ir); base=mix(base,vec3(.045,.045,.06),smoothstep(.055,.0,abs(an-uP.x)-.010)*.95);
        base=mix(base,vec3(.02,.02,.03),smoothstep(uP.x*.44+.02,uP.x*.44-.02,an));
        vec3 hl=normalize(uGaze+vec3(uP.y,uP.z,0.)); float hi=smoothstep(.115,.090,acos(clamp(dot(e,hl),-1.,1.))); base=mix(base,vec3(1.),hi);
        float cls=smoothstep(.62,.88,uP.w); base=mix(base,vec3(.10,.055,.055),cls); selfLit=hi*(1.-cls); eyeLit=(1.-hi)*(1.-cls);`,
        p: [0.5, 0.17, 0.2, 0],
      }),
      hair: mat({
        id: 14,
        layer: 1,
        ink: 0.9,
        col: P.hair,
        col2: P.hair2,
        side: THREE.FrontSide,
        defines: { USE_UV1: 1 },
        sway: [1.45, 0.5, 0.5, 0],
        frag: /* glsl */ `
        id=14.+vUv1.x*.9; float ac=vUv.y*2.-1.,al=vUv.x; float rn=vUv1.y; base=mix(uCol*.86,mix(uCol,uCol2,.45),rn);
        float w1=(vn2(vec2(al*5.,rn*37.))-.5)*.5;
        float band=smoothstep(.16,.30,al+w1*.2)*smoothstep(.62,.44,al+w1*.3); 
        base=mix(base,uCol2*1.12,band*smoothstep(.62,.30,abs(ac+.18+w1*.6))*.85);
        { float sk=vn2(vec2(al*2.4+rn*9.,ac*6.5+rn*37.)),s2=vn2(vec2(al*3.5+rn*23.,ac*15.+rn*61.));
        base*=mix(.70,1.12,smoothstep(.28,.66,sk*.65+s2*.35)); }
        base*=1.-.42*smoothstep(.55,1.,abs(ac)); // brush streaks along the lock, darker gaps
        for(int q=0;q<3;q++){ float c0=(float(q)-1.)*.46+(rn-.5)*.3+w1*.35; float st=vn2(vec2(al*7.+float(q)*5.,rn*51.));
        line=max(line,smoothstep(.055,.018,abs(ac-c0))*smoothstep(.50,.58,st)*.72*smoothstep(1.,.86,al)); } { float c1=(rn-.5)*1.1+w1*.4;
        line=max(line,smoothstep(.05,.016,abs(ac-c1))*smoothstep(.34,.10,al+w1*.3)*.65); } lift+=(band-.4)*.07;`,
      }),
      scalp: mat({ id: 14, layer: 1, ink: 0, col: P.hair, frag: 'base*=.62;' }),
      neck: mat({
        id: 15.2,
        layer: 1,
        ink: 1,
        col: P.neck,
        frag: CL + `float rb=smoothstep(.70,.92,sin(atan(vO.x,vO.z)*64.)); base*=1.-.20*rb;`,
      }),
      neckband: mat({ id: 15.5, layer: 1, ink: 1, col: P.neck, frag: CL }),
      trousers: mat({ id: 13, layer: 1, ink: 1, col: P.trousers, frag: CL }),
      boots: mat({
        id: 16,
        layer: 1,
        ink: 1,
        col: P.boots,
        frag:
          CL +
          `
            id=16.+step(.2,vUv.y)*.4; base*=1.+.22*step(.2,vUv.y); float gl=smoothstep(.80,.86,dot(n,normalize(vec3(-.35,.55,.75)))); lift+=gl*.12;
            base=mix(base,base*1.5,gl*.5);`,
      }),
      jacket: mat({
        id: 18,
        layer: 1,
        ink: 1,
        col: P.coat,
        defines: { CLOTH: 1 },
        frag: CL + /* glsl */ `base=mix(base,base*vec3(.74,.70,.70),smoothstep(uP.x+.16,uP.x-.02,vO.y+.05*fbm3(vO*7.))*.45);`,
        p: [this.hemY || 0.73, 0, 0, 0],
      }),
      trim: mat({
        id: 18.3,
        layer: 1,
        ink: 1,
        col: P.coat,
        defines: { CLOTH: 1 },
        frag: CL + 'id=vUv.y>1.?20.:18.4; base*=vUv.y>1.?1.03:.97;',
      }),
      buttons: mat({ id: 19.4, layer: 1, ink: 0.8, col: P.buttons, defines: { CLOTH: 1 } }),
      ink: mat({ id: 21, layer: 1, ink: 0, col: P.ink, self: 1, defines: { RIBBON: 1, CLOTH: 1 }, frag: 'line=1.; id=-1.;' }),
      inkface: mat({
        id: 21,
        layer: 1,
        ink: 0,
        col: P.ink,
        self: 1,
        defines: { RIBBON: 1, USE_UV1: 1 },
        frag: `line=1.-vUv1.x; base=mix(uCol,uCol2,vUv1.x); id=-1.; selfLit=1.-vUv1.x*.8;`,
        col2: P.brow,
      }),
    };
    this.mats = mats;
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const k = o.name.replace(/[._]?\d+$/, '');
      if (o.geometry.attributes.uv1 == null) o.geometry.setAttribute('uv1', o.geometry.attributes.uv);
      this.parts[k] = o;
      o.material = mats[k];
      o.frustumCulled = false;
      if (k === 'eyes') this.fixEyes(o);
      if (!mats[k]) console.log('NO MAT', o.name);
    });
    this.fig = new THREE.Group();
    this.fig.add(scene);
    // rest pose (world, actor at origin)
    this.rest = {};
    this.order = [];
    const walk = (b) => {
      this.order.push(b);
      b.children.forEach((c) => c.isBone && walk(c));
    };
    walk(this.bones.Hips);
    for (const b of this.order) {
      const n = this.nm(b);
      this.rest[n] = {
        q: b.getWorldQuaternion(new Q()),
        p: b.getWorldPosition(v3()),
        lp: b.position.clone(),
        par: b.parent.isBone ? this.nm(b.parent) : null,
      };
    }
    this.parentQ = this.bones.Hips.parent.getWorldQuaternion(new Q());
    this.hipH = this.rest.Hips.p.y;
    this.align = this.buildAlign(clips.idleLantern ? 'idleLantern' : Object.keys(clips)[0]);
    this.W = {};
    this.expr = {};
    this.headTop = this.rest.Head.p.y;
    this.thR = this.thighFit();
    this.soles = this.measureSoles();
    this.bindCollar();
    this.clothInit();
    this.oilskin = fitOilskin(this);
  }
  nm(b) {
    return boneName(b.name);
  }
  comps(geo) {
    const n = geo.attributes.position.count,
      p = new Int32Array(n).map((_, i) => i);
    const f = (i) => {
      while (p[i] !== i) i = p[i] = p[p[i]];
      return i;
    };
    const key = new Map();
    const pos = geo.attributes.position;
    for (let i = 0; i < n; i++) {
      const k = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((x) => x.toFixed(5)).join();
      if (key.has(k)) p[f(i)] = f(key.get(k));
      else key.set(k, i);
    }
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      p[f(ix[i])] = f(ix[i + 1]);
      p[f(ix[i + 1])] = f(ix[i + 2]);
    }
    const C = new Map();
    for (let i = 0; i < n; i++) {
      const r = f(i);
      if (!C.has(r)) C.set(r, []);
      C.get(r).push(i);
    }
    return { list: [...C.values()], root: f };
  }
  fixEyes(o) {
    // drop the cornea shells (the two components that sit in front), store the ball centre
    const g = o.geometry,
      pos = g.attributes.position,
      { list, root } = this.comps(g);
    const info = list.map((c) => {
      const b = new THREE.Box3();
      c.forEach((i) => b.expandByPoint(v3().fromBufferAttribute(pos, i)));
      return { c, b, ctr: b.getCenter(v3()), s: b.getSize(v3()) };
    });
    const cen = new Float32Array(pos.count * 3);
    const drop = new Set();
    for (const side of [-1, 1]) {
      const a = info.filter((x) => Math.sign(x.ctr.x) === side).sort((p, q) => p.s.x - q.s.x);
      const ball = a[0],
        shell = a[a.length - 1];
      if (a.length > 1) drop.add(root(shell.c[0]));
      for (const x of a)
        for (const i of x.c) {
          cen[i * 3] = ball.ctr.x;
          cen[i * 3 + 1] = ball.ctr.y;
          cen[i * 3 + 2] = ball.ctr.z;
        }
      this['eye' + side] = ball.ctr.clone();
    }
    g.setAttribute('center', new THREE.BufferAttribute(cen, 3));
    const ix = [...g.index.array],
      out = [];
    for (let i = 0; i < ix.length; i += 3) if (!drop.has(root(ix[i]))) out.push(ix[i], ix[i + 1], ix[i + 2]);
    g.setIndex(out);
  }
  thighFit() {
    // radius of the trouser leg near the hip and near the knee (front half), plus room for the coat
    const g = this.parts.trousers.geometry.attributes.position,
      m = this.parts.trousers.bindMatrix,
      a = this.rest.LeftUpLeg.p,
      ax = this.rest.LeftLeg.p.clone().sub(a),
      L = ax.length(),
      v = v3();
    ax.divideScalar(L);
    const S = [[], []];
    for (let i = 0; i < g.count; i++) {
      v.fromBufferAttribute(g, i).applyMatrix4(m).sub(a);
      const s = v.dot(ax) / L;
      v.addScaledVector(ax, -s * L);
      if (v.z < 0 || v.x < -a.x * 0.7) continue;
      if (s > 0.18 && s < 0.38) S[0].push(v.length());
      if (s > 0.72 && s < 0.95) S[1].push(v.length());
    }
    const q = (x) => x.sort((p, r) => p - r)[Math.floor(x.length * 0.93)];
    const r0 = q(S[0]),
      r1 = q(S[1]);
    return [r0 + (r0 - r1) * 0.45 + 0.01, r1 + 0.01];
  }
  // The collar moves with the cloth below it, so a raised shoulder cannot push through it.
  bindCollar() {
    const { jacket, trim } = this.parts,
      a = trim.geometry.attributes,
      b = jacket.geometry.attributes;
    const at = (mesh, i) => v3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.bindMatrix);
    const collar = [];
    let low = Infinity;
    for (let i = 0; i < a.position.count; i++) {
      if (a.uv.getY(i) >= 0) continue;
      const point = at(trim, i);
      collar.push([i, point]);
      low = Math.min(low, point.y);
    }
    const cloth = [];
    for (let i = 0; i < b.position.count; i++) {
      const point = at(jacket, i);
      if (point.y > low - 0.04) cloth.push([i, point]);
    }
    const slot = Object.fromEntries(trim.skeleton.bones.map((bone, i) => [bone.name, i]));
    for (const [i, point] of collar) {
      const near = cloth.map(([j, p]) => [j, point.distanceToSquared(p)]);
      near.sort((x, y) => x[1] - y[1]);
      const sum = {};
      for (const [j, d] of near.slice(0, 24)) {
        for (let k = 0; k < 4; k++) {
          const bone = slot[jacket.skeleton.bones[b.skinIndex.getComponent(j, k)].name];
          sum[bone] = (sum[bone] ?? 0) + b.skinWeight.getComponent(j, k) / (d + 4e-4);
        }
      }
      const best = Object.entries(sum).sort((x, y) => y[1] - x[1]).slice(0, 4);
      const total = best.reduce((s, x) => s + x[1], 0);
      for (let k = 0; k < 4; k++) {
        a.skinIndex.setComponent(i, k, +(best[k]?.[0] ?? 0));
        a.skinWeight.setComponent(i, k, (best[k]?.[1] ?? 0) / total);
      }
      // 4 mm of air, so that the cloth of a raised shoulder does not come through the collar
      a.position.setXYZ(
        i,
        a.position.getX(i) + 0.004 * a.normal.getX(i),
        a.position.getY(i) + 0.004 * a.normal.getY(i),
        a.position.getZ(i) + 0.004 * a.normal.getZ(i),
      );
    }
  }
  clothInit() {
    // coat skirt: every frame it is lifted off the thighs by a small relaxation (pure function of the pose, no history)
    const J = this.parts.jacket,
      g = J.geometry,
      P = g.attributes.position,
      SI = g.attributes.skinIndex,
      SW = g.attributes.skinWeight,
      n = P.count,
      v = v3(),
      bn = J.skeleton.bones.map((b) => /Arm|Hand|Shoulder/.test(b.name));
    const y1 = this.rest.Spine.p.y + 0.03 * this.hipH,
      y0 = y1 - 0.1 * this.hipH;
    const X = new Float32Array(n * 3),
      key = new Map(),
      rep = new Int32Array(n),
      U = [];
    const armv = (SI, SW, i) => {
      let a = 0;
      for (let k = 0; k < 4; k++) if (bn[SI.getComponent(i, k)]) a += SW.getComponent(i, k);
      return a > 0.2;
    };
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(J.bindMatrix);
      v.toArray(X, i * 3);
      if (v.y > y1 || armv(SI, SW, i)) {
        rep[i] = -1;
        continue;
      }
      const k = [v.x, v.y, v.z].map((x) => x.toFixed(5)).join();
      if (!key.has(k)) {
        key.set(k, U.length);
        U.push(i);
      }
      rep[i] = key.get(k);
    }
    const m = U.length,
      nb = Array.from({ length: m }, () => new Set()),
      ix = g.index.array,
      F = [];
    for (let t = 0; t < ix.length; t += 3) {
      const a = rep[ix[t]],
        b = rep[ix[t + 1]],
        c = rep[ix[t + 2]];
      if (a < 0 || b < 0 || c < 0) continue;
      F.push(a, b, c);
      nb[a].add(b).add(c);
      nb[b].add(a).add(c);
      nb[c].add(a).add(b);
    }
    const off = new Int32Array(m + 1),
      adj = [];
    nb.forEach((s, i) => {
      adj.push(...s);
      off[i + 1] = adj.length;
    });
    const w = new Float32Array(m);
    U.forEach((i, k) => {
      const x = Math.min(1, Math.max(0, (y1 - X[i * 3 + 1]) / (y1 - y0)));
      w[k] = x * x * (3 - 2 * x);
    });
    const C = (this.C = {
      U,
      rep,
      m,
      off,
      adj: Int32Array.from(adj),
      F: Int32Array.from(F),
      w,
      p: new Float32Array(m * 3),
      n: new Float32Array(m * 3),
      d: new Float32Array(m * 3),
      e: new Float32Array(m * 3),
      h: new Float32Array(m * 3),
      hang: new Float32Array(m),
      nn: new Float32Array(m * 3),
      follow: {},
    });
    for (const k of ['jacket', 'trim', 'buttons', 'ink']) {
      const q = this.parts[k].geometry;
      q.setAttribute(
        'dlt',
        new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 4), 4).setUsage(THREE.DynamicDrawUsage),
      );
      q.setAttribute(
        'nw2',
        new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3), 3).setUsage(THREE.DynamicDrawUsage),
      );
    }
    let hem = 9;
    for (const i of U) hem = Math.min(hem, X[i * 3 + 1]);
    this.hemY0 = hem;
    const cell = 0.02,
      H = new Map(),
      hk = (x, y, z) => (x + 500) * 1000003 + (y + 500) * 1009 + z + 500;
    U.forEach((i, k) => {
      const h = hk(Math.floor(X[i * 3] / cell), Math.floor(X[i * 3 + 1] / cell), Math.floor(X[i * 3 + 2] / cell));
      if (!H.has(h)) H.set(h, []);
      H.get(h).push(k);
    });
    for (const k of ['trim', 'buttons', 'ink']) {
      const o = this.parts[k],
        q = o.geometry,
        Q0 = q.attributes.position,
        L = new Int32Array(Q0.count * 3).fill(-1),
        WW = new Float32Array(Q0.count * 3);
      for (let i = 0; i < Q0.count; i++) {
        v.fromBufferAttribute(Q0, i).applyMatrix4(o.bindMatrix);
        if (v.y > y1 || v.y < hem - 0.012 || armv(q.attributes.skinIndex, q.attributes.skinWeight, i)) continue;
        const cx = Math.floor(v.x / cell),
          cy = Math.floor(v.y / cell),
          cz = Math.floor(v.z / cell);
        const best = [];
        for (let a = -1; a < 2; a++)
          for (let b = -1; b < 2; b++)
            for (let c = -1; c < 2; c++)
              for (const z of H.get(hk(cx + a, cy + b, cz + c)) || []) {
                const u = U[z] * 3;
                best.push([Math.hypot(X[u] - v.x, X[u + 1] - v.y, X[u + 2] - v.z), z]);
              }
        if (!best.length) continue;
        best.sort((a, b) => a[0] - b[0]);
        let sw = 0;
        for (let c = 0; c < 3 && c < best.length; c++) {
          L[i * 3 + c] = best[c][1];
          WW[i * 3 + c] = 1 / (best[c][0] + 0.0008);
          sw += WW[i * 3 + c];
        }
        for (let c = 0; c < 3; c++) WW[i * 3 + c] /= sw;
      }
      C.follow[k] = { L, WW };
    }
  }
  cloth() {
    const C = this.C,
      { m, U, p, n, d, e, h, hang, w, off, adj } = C;
    const J = this.parts.jacket,
      g = J.geometry,
      P = g.attributes.position,
      N = g.attributes.normal,
      SI = g.attributes.skinIndex,
      SW = g.attributes.skinWeight,
      v = v3(),
      q = v3();
    J.skeleton.update();
    const B = J.skeleton.boneMatrices;
    const names = J.skeleton.bones.map((b) => this.nm(b)),
      hips = names.indexOf('Hips') * 16;
    const leg = names.map((name) => /UpLeg|Leg|Foot|Toe/.test(name));
    for (let i = 0; i < m; i++) {
      v.fromBufferAttribute(P, U[i]).applyMatrix4(J.bindMatrix);
      q.fromBufferAttribute(N, U[i]).transformDirection(J.bindMatrix);
      let x = 0,
        y = 0,
        z = 0,
        a = 0,
        b = 0,
        c = 0;
      let hx = 0,
        hy = 0,
        hz = 0; // how far the thighs carry this point away from the place where it would hang
      for (let k = 0; k < 4; k++) {
        const W = SW.getComponent(U[i], k);
        if (!W) continue;
        const bone = SI.getComponent(U[i], k),
          o = bone * 16;
        if (leg[bone]) {
          hx += W * ((B[hips] - B[o]) * v.x + (B[hips + 4] - B[o + 4]) * v.y + (B[hips + 8] - B[o + 8]) * v.z + B[hips + 12] - B[o + 12]);
          hy += W * ((B[hips + 1] - B[o + 1]) * v.x + (B[hips + 5] - B[o + 5]) * v.y + (B[hips + 9] - B[o + 9]) * v.z + B[hips + 13] - B[o + 13]);
          hz += W * ((B[hips + 2] - B[o + 2]) * v.x + (B[hips + 6] - B[o + 6]) * v.y + (B[hips + 10] - B[o + 10]) * v.z + B[hips + 14] - B[o + 14]);
        }
        x += W * (B[o] * v.x + B[o + 4] * v.y + B[o + 8] * v.z + B[o + 12]);
        y += W * (B[o + 1] * v.x + B[o + 5] * v.y + B[o + 9] * v.z + B[o + 13]);
        z += W * (B[o + 2] * v.x + B[o + 6] * v.y + B[o + 10] * v.z + B[o + 14]);
        a += W * (B[o] * q.x + B[o + 4] * q.y + B[o + 8] * q.z);
        b += W * (B[o + 1] * q.x + B[o + 5] * q.y + B[o + 9] * q.z);
        c += W * (B[o + 2] * q.x + B[o + 6] * q.y + B[o + 10] * q.z);
      }
      const l = Math.hypot(a, b, c) || 1;
      // The skirt hangs from the hips. A thigh may push it outwards, but it never pulls it inwards or along.
      const inwards = (hx * a + hy * b + hz * c) / l,
        free = Math.min(1, Math.max(0, 1 + inwards / 0.015));
      hang[i] = free * free * (3 - 2 * free);
      h[i * 3] = hx;
      h[i * 3 + 1] = hy;
      h[i * 3 + 2] = hz;
      p[i * 3] = x;
      p[i * 3 + 1] = y;
      p[i * 3 + 2] = z;
      n[i * 3] = a / l;
      n[i * 3 + 1] = b / l;
      n[i * 3 + 2] = c / l;
    }
    // Spread the hanging part over its neighbours, so that the cloth has no kink where it begins.
    for (let it = 0; it < 24; it++) {
      for (let i = 0; i < m; i++) {
        let sum = 0;
        for (let k = off[i]; k < off[i + 1]; k++) sum += hang[adj[k]];
        e[i] = sum / Math.max(1, off[i + 1] - off[i]);
      }
      for (let i = 0; i < m; i++) hang[i] = e[i];
    }
    for (let i = 0; i < 3 * m; i++) {
      const j = (i / 3) | 0;
      h[i] *= hang[j] * w[j];
      p[i] += h[i];
    }
    d.fill(0);
    const caps = ['Left', 'Right'].map((s) => {
      const a = this.W[s + 'UpLeg'].p,
        x = this.W[s + 'Leg'].p.clone().sub(a),
        L = x.length();
      return { a, x: x.divideScalar(L), L };
    });
    const R0 = this.thR[0],
      R1 = this.thR[1];
    const sm = (a, b, x) => {
      const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    const push = (first) => {
      for (let i = 0; i < m; i++) {
        const i3 = i * 3;
        for (const c of caps) {
          const X = p[i3] + d[i3] - c.a.x,
            Y = p[i3 + 1] + d[i3 + 1] - c.a.y,
            Z = p[i3 + 2] + d[i3 + 2] - c.a.z;
          const t = X * c.x.x + Y * c.x.y + Z * c.x.z;
          if (t < -0.02 || t > c.L + 0.03) continue;
          const R = R0 + (R1 - R0) * Math.min(1, Math.max(0, t / c.L));
          let x = X - c.x.x * t,
            y = Y - c.x.y * t,
            z = Z - c.x.z * t;
          const r2 = x * x + y * y + z * z;
          if (r2 >= R * R) continue;
          let mv, a, b, k;
          if (first) {
            a = n[i3];
            b = n[i3 + 1];
            k = n[i3 + 2];
            const s = a * c.x.x + b * c.x.y + k * c.x.z;
            const u = a - c.x.x * s,
              vv = b - c.x.y * s,
              ww = k - c.x.z * s,
              A = u * u + vv * vv + ww * ww;
            if (A < 0.08) continue;
            const Bq = x * u + y * vv + z * ww;
            mv = Math.min(0.12, (-Bq + Math.sqrt(Math.max(0, Bq * Bq - A * (r2 - R * R)))) / A);
          } else {
            const l = Math.sqrt(r2) || 1e-6;
            a = x / l;
            b = y / l;
            k = z / l;
            mv = R - l;
            if (a * n[i3] + b * n[i3 + 1] + k * n[i3 + 2] < -0.35) continue;
          }
          mv *= w[i] * sm(-0.02, 0.03, t);
          d[i3] += a * mv;
          d[i3 + 1] += b * mv;
          d[i3 + 2] += k * mv;
        }
      }
    };
    push(true);
    for (let it = 0; it < 34; it++) {
      for (let i = 0; i < m; i++) {
        let x = 0,
          y = 0,
          z = 0;
        const a = off[i],
          b = off[i + 1],
          c = 1 / Math.max(1, b - a);
        for (let k = a; k < b; k++) {
          const j = adj[k] * 3;
          x += d[j];
          y += d[j + 1];
          z += d[j + 2];
        }
        const l = 0.85 * w[i];
        e[i * 3] = (d[i * 3] * (1 - 0.85) + x * c * 0.85) * Math.min(1, w[i] * 8);
        e[i * 3 + 1] = (d[i * 3 + 1] * 0.15 + y * c * 0.85) * Math.min(1, w[i] * 8);
        e[i * 3 + 2] = (d[i * 3 + 2] * 0.15 + z * c * 0.85) * Math.min(1, w[i] * 8);
      }
      d.set(e);
      push(false);
    }
    for (let it = 0; it < 14; it++) {
      // iron the crease where the skirt folds over the leg
      for (let i = 0; i < m; i++) {
        const i3 = i * 3,
          l = 0.6 * w[i] * Math.min(1, Math.hypot(d[i3], d[i3 + 1], d[i3 + 2]) / 0.006),
          a = off[i],
          b = off[i + 1];
        let x = 0,
          y = 0,
          z = 0;
        for (let k = a; k < b; k++) {
          const j = adj[k] * 3;
          x += p[j] + d[j];
          y += p[j + 1] + d[j + 1];
          z += p[j + 2] + d[j + 2];
        }
        const c = 1 / Math.max(1, b - a),
          rim = b - a < 5 ? 0 : 1;
        e[i3] = d[i3] + (x * c - p[i3] - d[i3]) * l * rim;
        e[i3 + 1] = d[i3 + 1] + (y * c - p[i3 + 1] - d[i3 + 1]) * l * rim;
        e[i3 + 2] = d[i3 + 2] + (z * c - p[i3 + 2] - d[i3 + 2]) * l * rim;
      }
      d.set(e);
      if (it % 3 === 2) push(false);
    }
    // The graphics card knows only the skinned points, so the hanging part belongs to the offset.
    for (let i = 0; i < 3 * m; i++) {
      d[i] += h[i];
      p[i] -= h[i];
    }
    if (!this.deferCoat) this.writeCloth();
  }
  // Apply wind and folds after the final grip. Supply seconds and an optional lantern.
  finishCoat(time, lamp) {
    if (!this.noCloth && (poseOilskin(this, time, U.uWind.value, lamp) || this.deferCoat)) this.writeCloth();
  }
  writeCloth() {
    const C = this.C,
      { m, p, d, e, w, off, adj, F, nn } = C,
      g = this.parts.jacket.geometry;
    // new normals of the moved cloth, calmed
    nn.fill(0);
    const X = (i) => p[i] + d[i];
    for (let t = 0; t < F.length; t += 3) {
      const a = F[t] * 3,
        b = F[t + 1] * 3,
        c = F[t + 2] * 3;
      const ux = X(b) - X(a),
        uy = X(b + 1) - X(a + 1),
        uz = X(b + 2) - X(a + 2),
        vx = X(c) - X(a),
        vy = X(c + 1) - X(a + 1),
        vz = X(c + 2) - X(a + 2);
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) {
        nn[o] += nx;
        nn[o + 1] += ny;
        nn[o + 2] += nz;
      }
    }
    for (let it = 0; it < 7; it++) {
      for (let i = 0; i < m; i++) {
        let x = nn[i * 3],
          y = nn[i * 3 + 1],
          z = nn[i * 3 + 2];
        for (let k = off[i]; k < off[i + 1]; k++) {
          const j = adj[k] * 3;
          x += nn[j];
          y += nn[j + 1];
          z += nn[j + 2];
        }
        const l = Math.hypot(x, y, z) || 1;
        e[i * 3] = x / l;
        e[i * 3 + 1] = y / l;
        e[i * 3 + 2] = z / l;
      }
      nn.set(e);
    }
    {
      const D = g.attributes.dlt,
        M2 = g.attributes.nw2,
        a = D.array,
        b = M2.array,
        rep = C.rep;
      for (let i = 0; i < rep.length; i++) {
        const k = rep[i];
        if (k < 0) continue;
        const j = k * 3;
        a[i * 4] = d[j];
        a[i * 4 + 1] = d[j + 1];
        a[i * 4 + 2] = d[j + 2];
        a[i * 4 + 3] = w[k] * Math.min(1, Math.hypot(d[j], d[j + 1], d[j + 2]) / 0.004);
        b[i * 3] = nn[j];
        b[i * 3 + 1] = nn[j + 1];
        b[i * 3 + 2] = nn[j + 2];
      }
      D.needsUpdate = M2.needsUpdate = true;
    }
    for (const k in C.follow) {
      const { L, WW } = C.follow[k],
        D = this.parts[k].geometry.attributes.dlt,
        a = D.array;
      for (let i = 0; i < L.length / 3; i++) {
        if (L[i * 3] < 0) continue;
        let x = 0,
          y = 0,
          z = 0;
        for (let c = 0; c < 3; c++) {
          const j = L[i * 3 + c] * 3;
          if (j < 0) continue;
          const W = WW[i * 3 + c];
          x += d[j] * W;
          y += d[j + 1] * W;
          z += d[j + 2] * W;
        }
        a[i * 4] = x;
        a[i * 4 + 1] = y;
        a[i * 4 + 2] = z;
      }
      D.needsUpdate = true;
    }
  }
  // Visit world vertices in metres with callback(index,point,normal), optionally restricted to indices. Clone values to retain them.
  skinned(part, callback, indices) {
    const k = part,
      f = callback,
      only = indices; // f(i, position, normal): the real drawn vertices of one part, this frame
    const m = this.parts[k],
      g = m.geometry,
      P = g.attributes.position,
      N = g.attributes.normal,
      SI = g.attributes.skinIndex,
      SW = g.attributes.skinWeight;
    m.skeleton.update();
    const B = m.skeleton.boneMatrices,
      mt = g.morphAttributes.position,
      inf = m.morphTargetInfluences || [],
      v = v3(),
      nn = v3(),
      bm = m.bindMatrix,
      dl = g.attributes.dlt,
      o = v3(),
      on = v3();
    for (let z0 = 0, nq = only ? only.length : P.count; z0 < nq; z0++) {
      const q = only ? only[z0] : z0;
      v.fromBufferAttribute(P, q);
      if (mt)
        for (let z = 0; z < inf.length; z++)
          if (inf[z]) {
            v.x += mt[z].getX(q) * inf[z];
            v.y += mt[z].getY(q) * inf[z];
            v.z += mt[z].getZ(q) * inf[z];
          }
      v.applyMatrix4(bm);
      nn.fromBufferAttribute(N, q).transformDirection(bm);
      o.set(0, 0, 0);
      on.set(0, 0, 0);
      for (let c = 0; c < 4; c++) {
        const w = SW.getComponent(q, c);
        if (!w) continue;
        const b = SI.getComponent(q, c) * 16;
        o.x += w * (B[b] * v.x + B[b + 4] * v.y + B[b + 8] * v.z + B[b + 12]);
        o.y += w * (B[b + 1] * v.x + B[b + 5] * v.y + B[b + 9] * v.z + B[b + 13]);
        o.z += w * (B[b + 2] * v.x + B[b + 6] * v.y + B[b + 10] * v.z + B[b + 14]);
        on.x += w * (B[b] * nn.x + B[b + 4] * nn.y + B[b + 8] * nn.z);
        on.y += w * (B[b + 1] * nn.x + B[b + 5] * nn.y + B[b + 9] * nn.z);
        on.z += w * (B[b + 2] * nn.x + B[b + 6] * nn.y + B[b + 10] * nn.z);
      }
      on.normalize();
      if (dl) {
        o.x += dl.getX(q);
        o.y += dl.getY(q);
        o.z += dl.getZ(q);
      }
      f(q, o, on);
    }
  }
  wear(options) {
    const o = options;
    for (const k of ['jacket', 'trim', 'buttons', 'ink']) this.parts[k].visible = o.coat !== false;
    return this;
  }
  buildAlign(clip) {
    const c = this.clips[clip],
      idx = Object.fromEntries(c.bones.map((b, i) => [b, i])),
      sp = (n) => v3(...c.rest[idx[n]]);
    const nx = {
      LeftArm: 'LeftForeArm',
      LeftForeArm: 'LeftHand',
      LeftHand: 'LeftHandMiddle1',
      LeftUpLeg: 'LeftLeg',
      LeftLeg: 'LeftFoot',
      LeftShoulder: 'LeftArm',
    };
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'])
      for (const k of [1, 2]) nx['LeftHand' + f + k] = 'LeftHand' + f + (k + 1);
    for (const k of Object.keys(nx)) nx[k.replace('Left', 'Right')] = nx[k].replace('Left', 'Right');
    const A = {};
    for (const n in this.rest) {
      const m = nx[n];
      if (m && idx[n] != null && idx[m] != null && this.rest[m]) {
        const a = this.rest[m].p.clone().sub(this.rest[n].p).normalize(),
          b = sp(m).sub(sp(n)).normalize();
        A[n] = new Q().setFromUnitVectors(a, b);
      } else A[n] = /Hand(Index|Middle|Ring|Pinky|Thumb)3$/.test(n) ? A[n.replace('3', '2')] || new Q() : new Q();
    }
    return A;
  }
  sample(clip, time, loop) {
    const c = this.clips[clip],
      N = c.bones.length;
    let f = time * c.fps;
    if (loop) {
      const [a, b] = loop;
      f = a + (((f % (b - a)) + (b - a)) % (b - a));
    }
    f = Math.max(0, Math.min(c.n - 1.001, f));
    const i = Math.floor(f),
      k = f - i,
      D = {};
    const a = new Q(),
      b = new Q();
    for (let j = 0; j < N; j++) {
      a.fromArray(c.q, (i * N + j) * 4);
      b.fromArray(c.q, ((i + 1) * N + j) * 4);
      D[c.bones[j]] = a.clone().slerp(b, k);
    }
    const h = v3()
      .fromArray(c.hip, i * 3)
      .lerp(v3().fromArray(c.hip, (i + 1) * 3), k);
    return { D, h };
  }
  // Blend [{clip,time,weight,loop:[first,end]}] in seconds with root in metres, yaw/spine/head and gaze in radians, blink, expr, feet and armR/L.
  pose(tracks, options = {}) {
    const cl = tracks,
      o = options;
    this.coatClip = cl[0];
    let A = null;
    let wsum = 0;
    for (const c of cl) {
      const s = this.sample(c.clip, c.time, c.loop);
      const w = c.weight ?? 1;
      if (!w) continue;
      if (!A) {
        A = s;
        wsum = w;
      } else {
        wsum += w;
        const k = w / wsum;
        for (const n in A.D) if (s.D[n]) A.D[n].slerp(s.D[n], k);
        A.h.lerp(s.h, k);
      }
    }
    const yaw = new Q().setFromAxisAngle(v3(0, 1, 0), o.yaw || 0);
    const W = (this.W = {});
    const root = v3(...(o.root || [0, 0, 0]));
    const extra = (n, ax, a) => {
      X[n] = new Q().setFromAxisAngle(ax, a).multiply(X[n] || new Q());
    };
    const X = {};
    const hy = o.headYaw || 0,
      hp = o.headPitch || 0,
      hr = o.headRoll || 0;
    for (const [n, k] of [
      ['Neck', 0.4],
      ['Head', 1],
    ]) {
      X[n] = new Q().setFromEuler(new THREE.Euler(hp * k, hy * k, hr * k, 'YXZ'));
    }
    if (o.spine)
      for (const [n, k] of [
        ['Spine', 0.33],
        ['Spine1', 0.66],
        ['Spine2', 1],
        ['Neck', 1],
        ['Head', 1],
      ]) {
        const s = new Q().setFromEuler(new THREE.Euler(o.spine[0] * k, o.spine[1] * k, o.spine[2] * k, 'YXZ'));
        X[n] = X[n] ? s.multiply(X[n]) : s;
      }
    for (const [n, a] of [
      ['RightShoulder', -(o.shrugR || 0)],
      ['LeftShoulder', o.shrugL || 0],
    ])
      if (a) X[n] = new Q().setFromAxisAngle(v3(0, 0, 1), a);
    for (const [n, a] of [
      ['RightArm', -(o.abdR || 0)],
      ['LeftArm', o.abdL || 0],
    ])
      if (a)
        for (const m of [n, n.replace('Arm', 'ForeArm'), ...Object.keys(this.rest).filter((k) => k.startsWith(n.replace('Arm', 'Hand')))])
          X[m] = new Q().setFromAxisAngle(v3(0, 0, 1), a);
    if (o.breath) {
      const s = new Q().setFromAxisAngle(v3(1, 0, 0), -o.breath);
      X.Spine2 = X.Spine2 ? s.multiply(X.Spine2) : s;
    }
    for (const b of this.order) {
      const n = this.nm(b),
        r = this.rest[n];
      let d = A && A.D[n] ? A.D[n].clone().multiply(this.align[n]) : r.par ? W[r.par].d.clone() : new Q();
      const mk = n.startsWith('Left') ? 'Left' : 'Right',
        ot = mk === 'Left' ? 'Right' : 'Left';
      if (o.mirror === mk && /Shoulder|Arm|Hand/.test(n)) {
        const m = n.replace(mk, ot);
        if (A && A.D[m]) {
          d = A.D[m].clone().multiply(this.align[m]);
          d.y *= -1;
          d.z *= -1;
        }
      } // that arm copies the other one, mirrored
      if (X[n]) d = X[n].clone().multiply(d);
      const q = yaw.clone().multiply(d).multiply(r.q);
      let p;
      if (!r.par) {
        p = v3(0, 0, 0);
        p.y = A ? A.h.y * this.hipH : r.p.y;
        if (o.travel && A) {
          p.x = A.h.x * this.hipH;
          p.z = A.h.z * this.hipH;
        }
        p.applyQuaternion(yaw).add(root);
      } else {
        const pw = W[r.par];
        p = r.p.clone().sub(this.rest[r.par].p).applyQuaternion(this.rest[r.par].q.clone().invert()).applyQuaternion(pw.q).add(pw.p);
      }
      W[n] = { q, p, d, yaw };
    }
    for (const s of ['Right', 'Left']) {
      const a = o[s === 'Right' ? 'armR' : 'armL'];
      if (a) this.ik(s, a);
      const gr = o[s === 'Right' ? 'gripR' : 'gripL'];
      if (gr != null) this.grip(s, gr);
    }
    if (o.feet) plant(this, o.feet);
    this.commit();
    if (!this.noCloth && this.C) this.cloth();
    const e = { ...(o.expr || {}) };
    e.blinkL = e.blinkR = Math.max(o.blink || 0, 0.16 * (1 - (e.wide || 0)));
    this.express(e);
    this.mats.eyes.userData.own.uP.value.w = e.blinkL;
    const gz = o.gaze || [0, 0];
    this.mats.eyes.userData.own.uGaze.value.set(Math.sin(gz[0]) * Math.cos(gz[1]), Math.sin(gz[1]), Math.cos(gz[0]) * Math.cos(gz[1]));
    if (o.solve) o.solve(this);
    for (const k of ['hair']) if (this.mats[k].userData.own.uObjM) this.mats[k].userData.own.uObjM.value.makeTranslation(...root);
    return this;
  }
  setQ(n, q) {
    const w = this.W[n];
    w.q = q;
    const kids = (m) => {
      for (const b of this.bones[m].children)
        if (b.isBone) {
          const c = this.nm(b),
            pr = this.W[m],
            r = this.rest[c],
            rp = this.rest[m];
          const rel = this.relQ[c];
          this.W[c].q = pr.q.clone().multiply(rel);
          this.W[c].p = r.p.clone().sub(rp.p).applyQuaternion(rp.q.clone().invert()).applyQuaternion(pr.q).add(pr.p);
          kids(c);
        }
    };
    kids(n);
  }
  saveRel(root) {
    this.relQ = {};
    const go = (m) => {
      for (const b of this.bones[m].children)
        if (b.isBone) {
          const c = this.nm(b);
          this.relQ[c] = this.W[m].q.clone().invert().multiply(this.W[c].q);
          go(c);
        }
    };
    go(root);
  }
  // Reach in world metres using {to,pole,weight,hand,keepHand}. Commit after editing the pose.
  ik(side, options) {
    const s = side,
      a = options;
    const S = s + 'Arm',
      E = s + 'ForeArm',
      H = s + 'Hand';
    const w = a.weight ?? 1;
    if (w <= 0) return;
    this.saveRel(S);
    const ps = this.W[S].p,
      pe = this.W[E].p,
      ph = this.W[H].p;
    const to = ph.clone().lerp(v3(...a.to), w);
    const l1 = ps.distanceTo(pe),
      l2 = pe.distanceTo(ph);
    const dv = to.clone().sub(ps);
    const d = Math.min(dv.length(), (l1 + l2) * 0.995);
    const dir = dv.normalize();
    const pole = v3(...(a.pole || [0, -1, -0.3])).applyQuaternion(this.W[S].yaw);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    const el = ps
      .clone()
      .addScaledVector(dir, l1 * ca)
      .addScaledVector(pole, l1 * sa);
    const hq = this.W[H].q.clone();
    this.setQ(S, new Q().setFromUnitVectors(pe.clone().sub(ps).normalize(), el.clone().sub(ps).normalize()).multiply(this.W[S].q));
    const pe2 = this.W[E].p,
      ph2 = this.W[H].p;
    this.setQ(
      E,
      new Q()
        .setFromUnitVectors(ph2.clone().sub(pe2).normalize(), ps.clone().addScaledVector(dir, d).sub(pe2).normalize())
        .multiply(this.W[E].q),
    );
    if (a.hand) {
      const q = new Q().setFromEuler(new THREE.Euler(...a.hand, 'YXZ'));
      this.setQ(H, this.W[H].yaw.clone().multiply(q).multiply(this.align[H]).multiply(this.rest[H].q));
    } else if (a.keepHand) this.setQ(H, hq);
  }
  // Curl one free hand by a fraction from 0 to 1.
  grip(side, amount) {
    const s = side,
      g = amount;
    const H = s + 'Hand',
      sg = s === 'Right' ? 1 : -1;
    this.saveRel(H);
    const hr = this.rest[H],
      hq = this.W[H].q.clone().multiply(hr.q.clone().invert());
    const m1 = this.rest[s + 'HandMiddle1'].p,
      i1 = this.rest[s + 'HandIndex1'].p,
      p1 = this.rest[s + 'HandPinky1'].p;
    const fw = m1.clone().sub(hr.p).normalize(),
      sd = i1.clone().sub(p1).normalize();
    const ax = sd.clone().multiplyScalar(-sg * -1); // curl axis: across the knuckles
    const palm = fw.clone().cross(sd).multiplyScalar(sg).normalize();
    const axis = fw.clone().cross(palm).normalize();
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
      let acc = 0;
      for (const [k, a] of [
        [1, 1.15],
        [2, 1.45],
        [3, 0.9],
      ]) {
        acc += a * g;
        const n = s + 'Hand' + f + k;
        const q = hq.clone().multiply(new Q().setFromAxisAngle(axis, acc)).multiply(this.rest[n].q);
        this.W[n].q = q;
      }
    }
    let acc = 0;
    const ta = fw.clone().multiplyScalar(0.6).add(palm.clone().multiplyScalar(0.2)).normalize();
    for (const k of [1, 2, 3]) {
      acc += [0.35, 0.45, 0.5][k - 1] * g;
      const n = s + 'HandThumb' + k;
      const th = this.rest[s + 'HandThumb2'].p
        .clone()
        .sub(this.rest[s + 'HandThumb1'].p)
        .normalize();
      const axT = th
        .clone()
        .cross(palm.clone().add(sd.clone().multiplyScalar(-0.9)))
        .normalize();
      this.W[n].q = hq.clone().multiply(new Q().setFromAxisAngle(axT, acc)).multiply(this.rest[n].q);
    }
  }

  measureSoles() {
    const soles = {};
    for (const side of ['Right', 'Left']) {
      const ids = [],
        ankle = this.rest[side + 'Foot'].p;
      const boots = this.parts.boots,
        pos = boots.geometry.attributes.position;
      const at = (i) => v3().fromBufferAttribute(pos, i).applyMatrix4(boots.bindMatrix);
      let bottom = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const point = at(i);
        if (point.x * ankle.x > 0) {
          bottom = Math.min(bottom, point.y);
          ids.push(i);
        }
      }
      // The sole is everything within 12 mm of the lowest point; centre is its middle, seen from the ankle.
      const sole = ids.filter((i) => at(i).y < bottom + 0.012),
        centre = v3();
      for (const i of sole) centre.add(at(i));
      centre.divideScalar(sole.length).sub(ankle);
      soles[side] = { height: ankle.y - bottom, ids, bottom, sole, centre };
    }
    return soles;
  }
  // Measure the drawn sole against its print {point:[x,y,z],yaw}: {name,gap_mm,slip_mm}, the distance to the ground and to the print.
  footContact(side, { point, yaw = 0 }) {
    const { sole, centre } = this.soles[side],
      now = v3();
    let low = Infinity;
    this.skinned(
      'boots',
      (i, p) => {
        low = Math.min(low, p.y);
        now.add(p);
      },
      sole,
    );
    now.divideScalar(sole.length).sub(centre.clone().applyQuaternion(yawQ(yaw)));
    return { name: side, gap_mm: 1000 * (low - point[1]), slip_mm: 1000 * Math.hypot(now.x - point[0], now.z - point[2]) };
  }
  commit() {
    const inv = new Q();
    for (const b of this.order) {
      const n = this.nm(b),
        r = this.rest[n],
        w = this.W[n];
      if (!r.par) {
        b.quaternion.copy(this.parentQ).invert().multiply(w.q);
        b.position.copy(b.parent.worldToLocal(w.p.clone()));
      } else b.quaternion.copy(inv.copy(this.W[r.par].q).invert()).multiply(w.q);
    }
    this.fig.updateMatrixWorld(true);
  }
  express(expression) {
    const e = expression;
    for (const k of ['body', 'inkface']) {
      const o = this.parts[k];
      if (!o || !o.morphTargetDictionary) continue;
      o.morphTargetInfluences.fill(0);
      for (const n in e) if (o.morphTargetDictionary[n] != null) o.morphTargetInfluences[o.morphTargetDictionary[n]] = e[n];
    }
  }
  handPoint(side) {
    const s = side; // centre of the closed fist, world
    const a = this.W[s + 'Hand'],
      m = this.W[s + 'HandMiddle1'];
    const hr = this.rest[s + 'Hand'],
      sg = s === 'Right' ? 1 : -1;
    const fw = this.rest[s + 'HandMiddle1'].p.clone().sub(hr.p).normalize(),
      sd = this.rest[s + 'HandIndex1'].p
        .clone()
        .sub(this.rest[s + 'HandPinky1'].p)
        .normalize();
    const palm = fw.clone().cross(sd).multiplyScalar(sg).normalize().applyQuaternion(hr.q.clone().invert()).applyQuaternion(a.q);
    const L = this.hipH * 0.03;
    return m.p.clone().addScaledVector(palm, L * 1.0);
  }
}

const yawQ = (a) => new Q().setFromAxisAngle(v3(0, 1, 0), a);
const vec = (a, b) => b.clone().sub(a);
function direct(M, n, child, goal) {
  const { W } = M;
  const q = new Q().setFromUnitVectors(vec(W[n].p, W[child].p).normalize(), vec(W[n].p, goal).normalize());
  M.setQ(n, q.multiply(W[n].q));
}
function plant(M, feet) {
  const { W } = M;
  // Lower the pelvis until both ankle targets are reachable.
  const spec = Object.entries(feet).map(([side, { point, yaw = 0 }]) => {
    const n = side + 'UpLeg',
      k = side + 'Leg',
      a = side + 'Foot';
    const hip = W[n].p,
      len = hip.distanceTo(W[k].p),
      shin = W[k].p.distanceTo(W[a].p);
    const foot = v3(...point);
    foot.y += M.soles[side].height + 0.00055;
    return { n, k, a, hip, len, shin, foot, yaw };
  });
  let down = 0;
  for (const { hip, len, shin, foot } of spec) {
    const d = Math.hypot(hip.x - foot.x, hip.z - foot.z);
    down = Math.max(down, hip.y - foot.y - Math.sqrt(Math.max(0.01, (len + shin - 0.005) ** 2 - d * d)));
  }
  if (down) for (const w of Object.values(W)) w.p.y -= down;
  for (const { n, k, a, hip, len, shin, foot, yaw } of spec) {
    const z = vec(hip, foot),
      d = z.length();
    z.normalize();
    const pole = v3(0, 0, 1).applyQuaternion(yawQ(yaw));
    pole.addScaledVector(z, -pole.dot(z)).normalize();
    const x = (len ** 2 - shin ** 2 + d * d) / (2 * d);
    const knee = hip
      .clone()
      .addScaledVector(z, x)
      .addScaledVector(pole, Math.sqrt(Math.max(0, len * len - x * x)));
    M.saveRel(n);
    direct(M, n, k, knee);
    direct(M, k, a, foot);
    const q = yawQ(yaw);
    M.setQ(a, q.clone().multiply(M.rest[a].q));
    const toe = a.replace('Foot', 'ToeBase');
    M.setQ(toe, q.multiply(M.rest[toe].q));
  }
}
