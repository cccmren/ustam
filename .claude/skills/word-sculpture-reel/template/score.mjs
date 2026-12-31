// Original soundtrack, synthesized from the beats in config.json: node score.mjs -> score.wav
// swell while the words assemble -> impact on `assembled` -> plucks in the close-up -> whoosh back -> resolve
import fs from 'fs';
const C = JSON.parse(fs.readFileSync('config.json')), B = C.beats, SR = 48000, N = Math.round(C.duration * SR), L = new Float32Array(N), R = new Float32Array(N), SL = new Float32Array(N), SR_ = new Float32Array(N);
let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, hz = m => 440 * 2 ** ((m - 69) / 12);
const put = (t, x, i, pan, send) => { const k = Math.round(t * SR) + i; if (k < 0 || k >= N) return; const l = x * Math.cos((pan + 1) * Math.PI / 4), r = x * Math.sin((pan + 1) * Math.PI / 4); L[k] += l; R[k] += r; SL[k] += l * send; SR_[k] += r * send; };
function pad(t0, t1, notes, g, att, rel) { const n = Math.round((t1 - t0 + rel) * SR); for (const m of notes) for (const d of [-.07, 0, .07]) { const f = hz(m + d), p = rnd() * 6.28; for (let i = 0; i < n; i++) { const t = i / SR, e = Math.min(1, t / att) ** 1.6 * Math.min(1, Math.max(0, (t1 - t0 + rel - t) / rel)); const w = 6.28318 * f * t + p; put(t0, (Math.sin(w) + .35 * Math.sin(2 * w) + .12 * Math.sin(3 * w)) * e * g / notes.length, i, d * 9, .5); } } }
function pluck(t0, m, g, pan) { const f = hz(m), len = Math.round(SR / f), b = Float32Array.from({ length: len }, () => rnd() * 2 - 1); let y = 0; for (let k = 0; k < 3; k++) for (let i = 0; i < len; i++) b[i] = y = .5 * b[i] + .5 * y; const n = 1.9 * SR; for (let i = 0; i < n; i++) { const j = i % len, k = (j + 1) % len, x = b[j]; b[j] = .4982 * (b[j] + b[k]); put(t0, x * g, i, pan, .55); } }
function bell(t0, m, g, pan) { const f = hz(m); for (let i = 0; i < 1.6 * SR; i++) { const t = i / SR; put(t0, (Math.sin(6.28318 * f * t) * Math.exp(-t * 3) + .4 * Math.sin(6.28318 * f * 2.76 * t) * Math.exp(-t * 7)) * g, i, pan, .8); } }
function whoosh(t0, d, f0, f1, g, shape) { let lo = 0, bd = 0; for (let i = 0; i < d * SR; i++) { const p = i / (d * SR), f = f0 * (f1 / f0) ** p, k = 2 * Math.sin(Math.PI * f / SR); lo += k * bd; const h = rnd() * 2 - 1 - lo - .9 * bd; bd += k * h; put(t0, bd * g * shape(p), i, Math.sin(p * 3) * .4, .3); } }
function impact(t0, g) { let ph = 0; for (let i = 0; i < 1.4 * SR; i++) { const t = i / SR; ph += 6.28318 * (38 + 90 * Math.exp(-t * 18)) / SR; put(t0, Math.sin(ph) * Math.exp(-t * 3.2) * g, i, 0, .15); } }
const D = B.assembled, E = C.duration, chords = [[57, 64, 69, 72], [53, 60, 69, 72], [48, 64, 67, 76], [55, 62, 67, 71]], step = (B.macroOut + .3 - D) / 16;
pad(0, D, chords[0], .3, D, .3); whoosh(.1, D - .1, 250, 6500, .16, p => p * p * .9); 
for (let i = 0; i < 26; i++) bell(D * Math.sqrt((i + 1) / 27), 81 + [0, 3, 7, 10, 12][i % 5], .012 + .001 * i, rnd() * 1.6 - .8);
impact(D, .75);
for (let c = 0; c < 4; c++) pad(D + c * step * 4, D + (c + 1) * step * 4, chords[c], .3, .05, .5);
for (let i = 0; i < 16; i++) { const c = chords[i >> 2]; pluck(D + i * step, c[[0, 2, 3, 1][i % 4]] + (i % 4 === 2 ? 12 : 0), .34, i % 2 ? .35 : -.35); if (i % 2 === 0) impact(D + i * step, i ? .2 : 0); }
whoosh(B.macroOut, B.wide - B.macroOut, 5000, 350, .16, p => Math.sin(p * Math.PI)); impact(B.wide, .45);
const W = D + 16 * step; pad(W, E - 1.1, [45, 57, 64, 71, 72], .36, .4, 1.1); [69, 72, 76, 83].forEach((m, i) => { pluck(B.wide + i * .28, m, .3, i * .3 - .45); bell(B.wide + i * .28, m + 12, .035, .45 - i * .3); });
for (const [src, dst, sp] of [[SL, L, 0], [SR_, R, 23]]) { const wet = new Float32Array(N);   // small Freeverb-style reverb
  for (const d0 of [1557, 1617, 1491, 1422, 1277, 1356]) { const d = d0 + sp, b = new Float32Array(d); let lp = 0; for (let i = 0; i < N; i++) { const o = b[i % d]; lp = o * .75 + lp * .25; b[i % d] = src[i] * .12 + lp * .86; wet[i] += o; } }
  for (const d of [225 + sp, 556 + sp]) { const b = new Float32Array(d); for (let i = 0; i < N; i++) { const o = b[i % d], x = wet[i]; b[i % d] = x + o * .5; wet[i] = o - x; } } for (let i = 0; i < N; i++) dst[i] += wet[i] * .5; }
let pk = 0; for (const a of [L, R]) for (let i = 0; i < N; i++) { a[i] = Math.tanh(a[i] * 1.2) * Math.min(1, (N - i) / (SR * .25)); if (!Number.isFinite(a[i])) throw Error('NaN in score'); pk = Math.max(pk, Math.abs(a[i])); }
if (pk < .05) throw Error('score is silent');
const o = Buffer.alloc(44 + N * 4); o.write('RIFF', 0); o.writeUInt32LE(36 + N * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22); o.writeUInt32LE(SR, 24); o.writeUInt32LE(SR * 4, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { o.writeInt16LE(L[i] / pk * 29000 | 0, 44 + i * 4); o.writeInt16LE(R[i] / pk * 29000 | 0, 46 + i * 4); } fs.writeFileSync('score.wav', o); console.log('score.wav', (N / SR).toFixed(2) + 's');
