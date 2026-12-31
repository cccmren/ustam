// A shape says where roses sit. sample(rnd) returns a surface point p and its outward normal n.
// y0/y1 = lowest/highest point (drives the bottom-to-top assembly).
// core = [radiusX, radiusY, lowest cos] of an optional dark ellipsoid that blocks the view between roses. Add your own shape here.
import { Vector3 } from 'three';
const V = (x, y, z) => new Vector3(x, y, z);

const dome = (rnd, lo, R) => {                       // even points on an ellipsoid cap
  const c = lo + (1 - lo) * rnd(), a = rnd() * Math.PI * 2, s = Math.sqrt(1 - c * c), n = V(s * Math.cos(a), c, s * Math.sin(a));
  return { p: V(n.x * R[0], n.y * R[1], n.z * R[0]), n };
};
const heart2 = a => [Math.pow(Math.sin(a), 3) * 16, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)];

export const SHAPES = {
  bouquet: {
    roseSize: .66, y0: -3.6, y1: 3.4, leaves: 85, core: [3.0, 2.4, -.2], vase: { r: 1.45, y0: -5.2, y1: -.5 },
    sample: r => dome(r, -.12, [3.5, 2.9]),
    leafSpot: r => { const s = dome(r, -.25, [3.3, 2.7]); return s; }
  },
  heart: {                                           // a floating puffed heart, use ~140 roses
    roseSize: .62, y0: -4.2, y1: 3.4, leaves: 60,
    sample: r => {
      const a = r() * Math.PI * 2, q = Math.sqrt(r()), [x, y] = heart2(a), k = .235, front = r() < .62 ? 1 : -1, z = 1.5 * Math.sqrt(1 - q * q * .98) * front;
      return { p: V(x * k * q, (y * q + 2.5 * (1 - q)) * k, z), n: V(x * k * q * .35, y * k * q * .35, z * .9).normalize() };
    },
    leafSpot(r) { const s = this.sample(r); s.p.multiplyScalar(.97); return s; }
  }
};
