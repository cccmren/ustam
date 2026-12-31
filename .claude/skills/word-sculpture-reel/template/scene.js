// Word sculpture: a 3D object whose surface is made of glowing phrases.
// render(f) is a pure function of the frame number, so frames can be rendered in any order.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SHAPES } from './shapes.js';

const C = await (await fetch('/config.json')).json();
const { W, H, fps } = C, B = C.beats, NF = Math.round(C.duration * fps);
Object.assign(window, { W, H, FPS: fps, NF });
THREE.ColorManagement.enabled = false;              // work directly in display space
const col = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z);
let s0 = C.seed >>> 0;
const rnd = () => { s0 = s0 + 0x6D2B79F5 | 0; let t = Math.imul(s0 ^ s0 >>> 15, 1 | s0); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const pickW = list => { let r = rnd() * list.reduce((a, c) => a + c[1], 0); for (const c of list) if ((r -= c[1]) <= 0) return c[0]; return list[0][0]; };

// ---------- fonts ----------
const FAM = ['noto-serif', 'noto-serif-jp', 'noto-serif-kr', 'noto-serif-sc', 'noto-naskh-arabic', 'noto-serif-hebrew', 'noto-serif-georgian', 'noto-serif-armenian', 'noto-serif-devanagari', 'noto-serif-thai'];
const css = [...FAM.map(f => `${f}/700.css`), 'playfair-display/400.css', 'playfair-display/400-italic.css'];
await Promise.all(css.map(c => new Promise((ok, no) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/node_modules/@fontsource/' + c; l.onload = ok; l.onerror = () => no(Error('font css missing: ' + c)); document.head.append(l); })));
const WORDFONT = '"Noto Serif","Noto Serif JP","Noto Serif KR","Noto Serif SC","Noto Naskh Arabic","Noto Serif Hebrew","Noto Serif Georgian","Noto Serif Armenian","Noto Serif Devanagari","Noto Serif Thai",serif';
const allText = C.phrases.join(' '), overlayText = C.texts.flatMap(t => t.lines.map(l => l.text)).join(' ') + '0123456789';
await Promise.all([...WORDFONT.split(',').slice(0, -1).map(f => document.fonts.load(`700 64px ${f}`, allText)),
  document.fonts.load('400 64px "Playfair Display"', overlayText), document.fonts.load('italic 400 64px "Playfair Display"', overlayText)]);

// ---------- phrase atlas ----------
const AT = 4096, CW = 1024, CH = 128, atlas = document.createElement('canvas'); atlas.width = atlas.height = AT;
const ax = atlas.getContext('2d'); ax.fillStyle = '#fff'; ax.textBaseline = 'middle'; ax.textAlign = 'center';
if (C.phrases.length > (AT / CW) * (AT / CH)) throw Error('too many phrases for the atlas (max 128)');
const words = C.phrases.map((p, i) => {
  let fs = 84; const font = () => ax.font = `700 ${fs}px ${WORDFONT}`; font();
  while (ax.measureText(p).width > CW - 40) { fs -= 2; font(); }
  const w = ax.measureText(p).width + 16, cx = (i % 4) * CW + CW / 2, cy = (i >> 2) * CH + CH / 2;
  ax.fillText(p, cx, cy + 4);
  return { asp: w / 116, u0: (cx - w / 2) / AT, u1: (cx + w / 2) / AT, v0: 1 - (cy + 58) / AT, v1: 1 - (cy - 58) / AT };
});
window.ATLAS = atlas;
const tex = new THREE.CanvasTexture(atlas); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 8;

// ---------- surfaces: P(u,v) with u in [-1,1], v in [0,1] ----------
const NP = 20;
function petal(i, jit) {                             // one rose petal, rose radius ~1, axis +Y
  const t = i / (NP - 1), th0 = i * 2.39996 + jit * 6, half = 2.3 - 1.5 * Math.pow(t, .5);
  const R = .07 + .93 * Math.pow(t, .9), r0 = .01 + .2 * t, H = .92 - .5 * Math.pow(t, 1.3), ph = jit * 40 + i;
  return Object.assign((u, v) => {
    const ve = v * (1 - .3 * Math.pow(Math.abs(u), 2.5)), th = th0 + u * half, c = clamp((ve - .7) / .3), curl = c * c * t;
    const r = r0 + (R - r0) * Math.pow(ve, .75) + .05 * u * (1 - .3 * t) + .13 * curl + .03 * t * Math.sin(u * 5 + ph) * ve;
    return V(Math.cos(th) * r, H * Math.pow(ve, .85) - .24 * curl + .03 * Math.sin(u * 4 + ph * 2) * ve * t, Math.sin(th) * r);
  }, { t, side: n => n.y > 0 });
}
const leaf = bend => (u, v) => V(u * .42 * Math.sin(Math.PI * Math.pow(v, .8)) , -bend * v * v + .12 * Math.abs(u), -v * 1.3);
const E = 1e-3;
function frame(P, u, v) {
  const du = P(u + E, v).sub(P(u - E, v)).divideScalar(2 * E), dv = P(u, v + E).sub(P(u, v - E)).divideScalar(2 * E);
  return { p: P(u, v), du, dv, n: dv.clone().cross(du).normalize() };
}
function bodyGeo(surfs, nu, nv) {
  const pos = [], nor = [], idx = [], ao = [];
  for (const S of surfs) { const b = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = .02 + .97 * j / nv, f = frame(S.P, -1 + 2 * i / nu, v); pos.push(...f.p); nor.push(...f.n); ao.push(S.ao ? S.ao(v) : 1); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aAO', new THREE.Float32BufferAttribute(ao, 1)); g.setIndex(idx); return g;
}
// Lay phrases in rows along u. Each phrase bends with the surface. `up` keeps the text upright on screen.
function wordGeo(surfs, SEG = 4) {
  const A = { position: [], uv: [], aC: [], aCol: [], aR: [], aAO: [], aN: [] }, idx = [];
  for (const S of surfs) for (const sgn of S.sides || [1]) {
    let v = S.v0 ?? .2;
    while (v < .97) {
      const h = S.h * (.7 + .6 * rnd()); let u = -.97 + rnd() * .15, stepV = .01;
      while (u < .95) {
        const f = frame(S.P, u, v), lu = Math.max(f.du.length(), .02), lv = Math.max(f.dv.length(), .05); stepV = Math.max(stepV, h * 1.12 / lv);
        const w = words[Math.floor(rnd() * words.length)], du = h * w.asp / lu;
        if (u + du > .98) { u += .1; if (rnd() < .5) continue; else break; }
        const m = frame(S.P, u + du / 2, v), n = m.n.clone(); let flipN = S.face ? (S.face(n) ? 1 : -1) : 1; n.multiplyScalar(flipN * sgn);
        const upv = m.dv.clone().normalize(), ups = upv.dot(S.up) >= 0 ? 1 : -1; upv.multiplyScalar(ups);
        const right = upv.clone().cross(n), dir = m.du.dot(right) >= 0 ? 1 : -1;
        const k = col(pickW(S.cols)), r = [rnd(), rnd(), rnd()], ao = (S.ao ? S.ao(v) : 1) * (.75 + .4 * rnd()), b = A.position.length / 3;
        for (let q = 0; q <= SEG; q++) for (const e of [0, 1]) {
          const uu = u + du / 2 + dir * (q / SEG - .5) * du, vv = clamp(v + ups * (e - .5) * h / lv, 0, 1);
          A.position.push(...S.P(uu, vv).addScaledVector(n, S.lift ?? .012)); A.uv.push(w.u0 + (w.u1 - w.u0) * q / SEG, e ? w.v1 : w.v0);
          A.aC.push(...m.p); A.aCol.push(k.r, k.g, k.b); A.aR.push(...r); A.aAO.push(ao); A.aN.push(...n);
        }
        for (let q = 0; q < SEG; q++) { const a = b + q * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        u += du + (.35 + rnd() * .9) * h / lu;
      }
      v += stepV;
    }
  }
  const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, new THREE.Float32BufferAttribute(A[k], k === 'uv' ? 2 : k === 'aAO' ? 1 : 3)); g.setIndex(idx); return g;
}

// ---------- materials ----------
const U = { uFront: { value: 0 }, uTime: { value: 0 }, uGain: { value: 1 }, uTex: { value: tex }, uHot: { value: col(C.palette.hot) } };
const wordMat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `attribute vec3 aC,aCol,aR,aN; attribute float aAO; varying vec2 vUv; varying vec3 vCol; varying float vA; uniform float uFront,uTime,uGain; uniform vec3 uHot;
  void main(){ mat4 M=modelMatrix; mat4 I=mat4(1.);
    #ifdef USE_INSTANCING
    I=instanceMatrix;
    #endif
    vec4 lc=I*vec4(aC,1.), lp=I*vec4(position,1.); vec3 wc=(M*lc).xyz, wp=(M*lp).xyz;
    float seed=fract(sin(dot(lc.xyz,vec3(12.98,78.23,37.7)))*4375.5);
    float a=clamp((uFront+(seed-.5)*.7-wc.y)/1.3,0.,1.); float k=1.-a; k=k*k;       // k: 1 = loose particle, 0 = in place
    vec3 d=normalize(vec3(aR.x-.5,aR.y-.5,seed-.5)+1e-3)*(.5+1.6*aR.z);
    d+=normalize(vec3(wc.x,.3,wc.z)+1e-3)*.5*seed; d+=.25*vec3(sin(uTime*1.7+seed*40.),cos(uTime*1.3+aR.x*30.),sin(uTime*1.1+aR.y*30.));
    float heat=smoothstep(.05,.6,a)*(1.-smoothstep(0.,1.,(uFront-1.3-wc.y)/1.6));
    vec4 mv=viewMatrix*vec4(wp+d*k,1.); vec3 n=normalize(mat3(viewMatrix)*mat3(M)*mat3(I)*aN);
    float f=clamp(dot(n,normalize(-mv.xyz)),0.,1.); float lit=mix(.28,1.,smoothstep(.0,.7,f))*aAO;
    vCol=mix(aCol*mix(uGain*lit,.62,k),uHot*.95,heat*.7); vA=mix(1.,.44,k); vUv=uv; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform sampler2D uTex; varying vec2 vUv; varying vec3 vCol; varying float vA; void main(){ float a=texture2D(uTex,vUv).a; a=smoothstep(.12,.62,a)*vA; if(a<.02) discard; gl_FragColor=vec4(vCol,a);} ` });
const bodyMat = (base, rim, k = 1) => new THREE.ShaderMaterial({ uniforms: { ...U, uBase: { value: col(base) }, uRim: { value: col(rim) }, uK: { value: k } }, side: THREE.DoubleSide,
  vertexShader: `attribute float aAO; varying vec3 vN,vP; varying float vY,vAO; void main(){ mat4 I=mat4(1.);
    #ifdef USE_INSTANCING
    I=instanceMatrix;
    #endif
    vec4 w=modelMatrix*I*vec4(position,1.); vY=w.y; vAO=aAO; vec4 mv=viewMatrix*w; vP=mv.xyz; vN=mat3(viewMatrix)*mat3(modelMatrix)*mat3(I)*normal; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uBase,uRim; uniform float uFront,uK; varying vec3 vN,vP; varying float vY,vAO; void main(){ if(vY>uFront-1.0) discard;
    float f=abs(dot(normalize(vN),normalize(-vP))); float rim=pow(1.-f,3.2); float soft=.05*pow(f,2.)*vAO; gl_FragColor=vec4(uBase+uRim*uK*(rim*.8+soft)*mix(.35,1.,vAO),1.);} ` });

// ---------- build the sculpture ----------
const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
const shape = SHAPES[C.shape]; if (!shape) throw Error('unknown shape ' + C.shape);
const SCREEN_UP = V(0, 0, -1), P0 = C.palette;
const spots = (() => {                               // farthest-point sampling: even cover for any shape
  const cand = Array.from({ length: 5000 }, () => shape.sample(rnd)), d = new Float32Array(5000).fill(1e9), out = []; let k = 0;
  for (let i = 0; i < C.roses; i++) { const c = cand[k]; out.push(c); let best = -1; for (let j = 0; j < 5000; j++) { d[j] = Math.min(d[j], cand[j].p.distanceToSquared(c.p)); if (d[j] > best) { best = d[j]; k = j; } } }
  return out;
})();
const orient = (n, spin) => {                        // local +Y -> n, local -Z -> up on screen
  const y = n.clone().normalize(), up = Math.abs(y.y) > .97 ? V(0, 0, -1) : V(0, 1, 0), x = up.clone().cross(y).normalize(), z = x.clone().cross(y);
  return new THREE.Matrix4().makeBasis(x, y, z).multiply(new THREE.Matrix4().makeRotationY(spin));
};
const inst = (geo, mat, mats) => { const m = new THREE.InstancedMesh(geo, mat, mats.length); mats.forEach((x, i) => m.setMatrixAt(i, x)); m.frustumCulled = false; root.add(m); return m; };
const VAR = 4, roseSize = shape.roseSize;
for (let k = 0; k < VAR; k++) {
  const jit = rnd(), surfs = Array.from({ length: NP }, (_, i) => { const P = petal(i, jit); return { P, ao: v => (.25 + .75 * sm(.25, .95, v)) * (.68 + .32 * P.t), face: P.side, up: SCREEN_UP, h: .05 + .04 * P.t, v0: P.t < .4 ? .4 : .3, sides: [1, -1], cols: P0.words }; });
  const mats = spots.filter((_, i) => i % VAR === k).map(s => orient(s.n, (rnd() - .5) * .7).setPosition(s.p).scale(V(1, 1, 1).multiplyScalar(roseSize * (.92 + .16 * rnd()))));
  const b = inst(bodyGeo(surfs, 12, 7), bodyMat(P0.body, P0.rim), mats), w = inst(wordGeo(surfs), wordMat, mats); w.renderOrder = 2;
}
if (shape.leaves) {
  const surfs = [-.9, 0, .9].map(a => { const L = leaf(.35), ax = V(0, 1, 0); return { P: (u, v) => L(u, v).applyAxisAngle(ax, a), ao: () => .9, face: n => n.y > 0, up: SCREEN_UP, h: .085, v0: .1, cols: P0.leaf.map(c => [c, 1]) }; });
  const mats = Array.from({ length: shape.leaves }, () => { const s = shape.leafSpot(rnd); return orient(s.n, rnd() * 6.3).setPosition(s.p).scale(V(1, 1, 1).multiplyScalar(roseSize * .95)); });
  inst(bodyGeo(surfs, 6, 6), bodyMat(P0.leafBody, P0.leaf[1], .16), mats); inst(wordGeo(surfs), wordMat, mats).renderOrder = 2;
}
if (shape.core) {                                    // dark core: hides what is behind the gaps between roses
  const [rx, ry, lo] = shape.core, P = (u, v) => { const y = lo + (1 - lo) * v, q = Math.sqrt(Math.max(0, 1 - y * y)); return V(Math.cos(u * Math.PI) * q * rx, y * ry, Math.sin(u * Math.PI) * q * rx); };
  inst(bodyGeo([{ P, ao: () => 0 }], 40, 14), bodyMat(P0.body, P0.body, 0), [new THREE.Matrix4()]);
}
if (shape.vase) {
  const z = shape.vase, P = (u, v) => { const r = z.r * (1 - .05 * Math.sin(v * Math.PI)); return V(Math.sin(u * Math.PI) * r, z.y0 + (z.y1 - z.y0) * v, Math.cos(u * Math.PI) * r); };
  const out = n => true, S = [{ P, ao: () => .42, up: V(0, 1, 0), h: .085, v0: .01, sides: [1], cols: P0.vase.map(c => [c, 1]), lift: .02 }];
  S[0].face = null; const t = frame(P, 0, .5); if (t.n.z < 0) S[0].sides = [-1];
  const I = [new THREE.Matrix4()]; inst(bodyGeo(S, 60, 6), bodyMat(P0.vaseBody, P0.vase[1], .45), I); inst(wordGeo(S), wordMat, I).renderOrder = 2;
}
// backdrop + stars
const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { a: { value: col(P0.bg) }, b: { value: col(P0.glow) }, k: { value: 1 } },
  vertexShader: 'varying vec2 q; void main(){q=position.xy;gl_Position=vec4(position.xy,1.,1.);}', fragmentShader: 'varying vec2 q; uniform vec3 a,b; uniform float k; void main(){float d=length(q*vec2(.95,.8)+vec2(0.,.05));gl_FragColor=vec4(mix(a,b,k*.8*exp(-d*d*2.6)),1.);}' }));
bg.frustumCulled = false; bg.renderOrder = -5; scene.add(bg);
{ const p = [], r = []; for (let i = 0; i < 170; i++) { p.push((rnd() - .5) * 46, (rnd() - .5) * 60, -14 - rnd() * 20); r.push(rnd()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('r', new THREE.Float32BufferAttribute(r, 1));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute float r; varying float a; uniform float uTime; void main(){ vec3 p=position; p.y+=uTime*.12*(r+.3); a=.35+.65*pow(.5+.5*sin(uTime*(1.+2.*r)+r*50.),3.); gl_PointSize=${(H / 1920).toFixed(3)}*(r>.93?11.:3.+3.*r); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: 'varying float a; void main(){vec2 q=abs(gl_PointCoord-.5)*2.; float d=1.-smoothstep(.5,1.,q.x+q.y); gl_FragColor=vec4(vec3(.9,.85,1.)*a*d,1.);}' }))); }

// ---------- camera ----------
const cam = new THREE.PerspectiveCamera(30, W / H, .3, 200), K = C.camera;
function pchip(xs, ys) {                             // smooth keyframes without overshoot
  const n = xs.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  for (let i = 0; i < n; i++) m.push(i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  return x => { x = clamp(x, xs[0], xs[n - 1]); let i = 0; while (i < n - 2 && x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, a = t * t, b = a * t; return (2 * b - 3 * a + 1) * ys[i] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * ys[i + 1] + (b - a) * h * m[i + 1]; };
}
const lnD = pchip([0, B.assembled - .1, B.macroIn, B.macroOut, B.wide, C.duration], [K.wide * 1.03, K.wide, K.macroStart, K.macroEnd, K.wide * .99, K.wide * .95].map(Math.log));
const rot = t => -.35 + .06 * t + .12 * Math.sin(t * .5);
const hero = (() => { const a = rot((B.macroIn + B.macroOut) / 2), want = V(0, .62, 1).normalize(); let b = null, s = -9; for (const x of spots) { const q = x.n.clone().normalize().applyAxisAngle(V(0, 1, 0), a).dot(want); if (q > s) { s = q; b = x; } } return b; })();
const wideT = V(0, K.targetY, 0);

// ---------- post ----------
const gl = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
gl.setSize(W, H, false); gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.toneMapping = THREE.NoToneMapping;
const comp = new EffectComposer(gl, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
comp.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), .5, .55, .22); comp.addPass(bloom);
const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, s: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float s; varying vec2 v; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+s*17.3)*43758.5);} void main(){ vec2 q=v-.5; vec2 o=q*dot(q,q)*.006;
  vec3 c=vec3(texture2D(tDiffuse,v+o).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-o).b); c=1.-exp(-c*1.35); c*=1.-.75*dot(q,q); c+=(h(gl_FragCoord.xy)-.5)*.035; gl_FragColor=vec4(c,1.);} ` });
comp.addPass(fin);

// ---------- overlay text ----------
const cv = document.getElementById('out'); cv.width = W; cv.height = H; const X = cv.getContext('2d', { willReadFrequently: true });
const ST = { kicker: { f: `700 26px "Noto Serif"`, c: '#ff9db0', ls: 14, lh: 52 }, serif: { f: `400 50px "Playfair Display"`, c: '#fff8f6', ls: 0, lh: 70 }, script: { f: `italic 400 68px "Playfair Display"`, c: '#ffc9d2', ls: 0, lh: 84 } };
function overlay(t) {
  const S = W / 1080;
  for (const b of C.texts) {
    const a = (b.from <= 0 ? 1 : sm(b.from, b.from + .45, t)) * (1 - sm(b.to - .35, b.to, t)); if (a <= 0) continue;
    let y = b.y * H; X.save(); X.textAlign = 'center'; X.textBaseline = 'middle'; X.globalAlpha = a; X.shadowColor = 'rgba(0,0,0,.8)'; X.shadowBlur = 18 * S;
    b.lines.forEach((l, i) => { const s = ST[l.style]; X.font = s.f.replace(/(\d+)px/, (_, n) => n * S + 'px'); X.letterSpacing = s.ls * S + 'px'; X.fillStyle = s.c; const txt = l.text.replace('{n}', C.phrases.length);
      if (X.measureText(txt).width > W - 120 * S) throw Error('overlay line too wide: ' + txt);
      X.fillText(txt, W / 2 + s.ls * S / 2, y + (b.from > 0 ? (1 - sm(b.from + i * .12, b.from + .6 + i * .12, t)) * 26 * S : 0)); y += s.lh * S; });
    X.restore();
  }
}

// ---------- render ----------
function render(f) {
  const t = f / fps, d = Math.exp(lnD(t)), w = clamp(1 - (d - K.macroEnd) / (K.wide - K.macroEnd));
  root.rotation.y = rot(t); root.updateMatrixWorld(true);
  const h = hero.p.clone().addScaledVector(hero.n.clone().normalize(), roseSize * .6).applyMatrix4(root.matrixWorld), hn = hero.n.clone().normalize().transformDirection(root.matrixWorld);
  const T = wideT.clone().lerp(h, w), dir = V(.05 * Math.sin(t * .6), .1, 1).lerp(hn, w * w * .8).normalize();
  cam.position.copy(T).addScaledVector(dir, d); cam.lookAt(T); cam.updateMatrixWorld();
  U.uTime.value = t; U.uGain.value = 1.45 + .9 * (1 - w); U.uFront.value = shape.y0 + (shape.y1 + 3.4 - shape.y0) * Math.pow(clamp(t / B.assembled), .9);
  bg.material.uniforms.k.value = 1 - .7 * w * w; bloom.strength = .5 + .35 * (1 - sm(0, B.assembled + .3, t)); fin.uniforms.s.value = f % 97;
  comp.render(); X.globalAlpha = 1; X.drawImage(gl.domElement, 0, 0); overlay(t);
}
window.render = render; window.READY = true;
if (!location.search.includes('render')) { const s = performance.now(); (function l() { render(Math.floor((performance.now() - s) / 1000 * fps) % NF); requestAnimationFrame(l); })(); }
