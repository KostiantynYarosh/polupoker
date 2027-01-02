import { findEyes, type Eyes } from './face';

// Объёмная часть куша: чёрный лак трескается золотом и взрывается, встаёт литая надпись, сыплется лавина фишек, слитков и камней.
// Всё считается от времени сцены с постоянным шагом и своим генератором случайных чисел, поэтому у всех за столом картина одна и та же.
// Единица длины — сотая доля высоты экрана в плоскости надписи (z = 0), камера смотрит вдоль -z с расстояния EYE.

/** Моменты сцены, с. cut — пошли трещины, burst — взрыв, sum — сумма досчитана, exit — всё проваливается вниз */
export interface Beats { cut: number; burst: number; sum: number; exit: number; ms: number; quick: boolean }

type V2 = [number, number];
type V3 = [number, number, number];
type Quat = [number, number, number, number];

const EYE = 150, TAU = Math.PI * 2;
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const around = (axis: V3, angle: number): Quat => { const s = Math.sin(angle / 2), a = norm(axis); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2)]; };
const mul = (a: Quat, b: Quat): Quat => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
/** Поворот, который переводит ось z в направление to */
const face = (to: V3): Quat => { const t = norm(to), c = cross([0, 0, 1], t), q: Quat = [c[0], c[1], c[2], 1 + t[2]], l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const blend = (a: Quat, b: Quat, k: number): Quat => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((x, i) => x + (b[i] * s - x) * k) as Quat, l = Math.hypot(...q); return q.map((x) => x / l) as Quat; };

// ── формы: вершина — место, нормаль, две координаты рисунка и материал ──
const GOLD = 0, FACE = 1, EDGE = 2, GEM = 3, LACQUER = 4, CAST = 5, SEAM = 6, SPARK = 7;
const STRIDE = 9;
type Mesh = number[];
const tri = (m: Mesh, a: V3, b: V3, c: V3, kind: number, uv: V2[] = [[0, 0], [0, 0], [0, 0]], ns?: V3[]) => { const n = norm(cross(sub(b, a), sub(c, a))); [a, b, c].forEach((p, i) => m.push(...p, ...(ns?.[i] ?? n), ...uv[i], kind)); };
const quad = (m: Mesh, a: V3, b: V3, c: V3, d: V3, kind: number) => { tri(m, a, b, c, kind); tri(m, a, c, d, kind); };

/** Тело вращения вокруг z: профиль из точек [радиус, z], у каждого отрезка свой материал */
const lathe = (profile: [number, number, number][], turns: number): Mesh => {
  const m: Mesh = [];
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, z0, kind] = profile[k], [r1, z1] = profile[k + 1], nr = z0 - z1, nz = r1 - r0, l = Math.hypot(nr, nz) || 1;
    for (let i = 0; i < turns; i++) {
      const a = (i / turns) * TAU, b = ((i + 1) / turns) * TAU, at = (r: number, z: number, t: number): V3 => [Math.cos(t) * r, Math.sin(t) * r, z], n = (t: number): V3 => [(-Math.cos(t) * nr) / l, (-Math.sin(t) * nr) / l, -nz / l];
      const uv = (r: number, t: number, turn: number): V2 => (kind === EDGE ? [turn, 0] : [0.5 + Math.cos(t) * r * 0.5, 0.5 + Math.sin(t) * r * 0.5]), u0 = i / turns, u1 = (i + 1) / turns;
      tri(m, at(r0, z0, a), at(r1, z1, b), at(r1, z1, a), kind, [uv(r0, a, u0), uv(r1, b, u1), uv(r1, a, u0)], [n(a), n(b), n(a)]);
      tri(m, at(r0, z0, a), at(r0, z0, b), at(r1, z1, b), kind, [uv(r0, a, u0), uv(r0, b, u1), uv(r1, b, u1)], [n(a), n(b), n(b)]);
    }
  }
  return m;
};
/** Многоугольник, ужатый внутрь на b; обход против часовой стрелки */
const inset = (p: V2[], b: number): V2[] => p.map((c, i) => {
  const a = p[(i + p.length - 1) % p.length], d = p[(i + 1) % p.length], e = [c[0] - a[0], c[1] - a[1]], f = [d[0] - c[0], d[1] - c[1]], le = Math.hypot(...e) || 1, lf = Math.hypot(...f) || 1;
  const n = [-e[1] / le, e[0] / le], o = [-f[1] / lf, f[0] / lf], k = b / Math.max(0.3, 1 + n[0] * o[0] + n[1] * o[1]);
  return [c[0] + (n[0] + o[0]) * k, c[1] + (n[1] + o[1]) * k];
});
const area = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const fill = (p: V2[]): [V2, V2, V2][] => {
  const left = [...p], out: [V2, V2, V2][] = [];
  for (let guard = 0; left.length > 3 && guard < 400; guard++) for (let i = 0; i < left.length; i++) {
    const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
    if (area(a, b, c) <= 0 || left.some((q) => q !== a && q !== b && q !== c && area(a, b, q) >= 0 && area(b, c, q) >= 0 && area(c, a, q) >= 0)) continue;
    out.push([a, b, c]); left.splice(i, 1); break;
  }
  return left.length === 3 ? [...out, [left[0], left[1], left[2]]] : out;
};
/** Плита с фасками по контуру */
const slab = (p: V2[], deep: number, bevel: number, top: number, rim: number, shift: (v: V3) => V3 = (v) => v): Mesh => {
  const m: Mesh = [], h = deep / 2, q = inset(p, bevel), at = (c: V2, z: number) => shift([c[0], c[1], z]);
  for (const [a, b, c] of fill(q)) { tri(m, at(a, h), at(b, h), at(c, h), top, [a, b, c]); tri(m, at(a, -h), at(c, -h), at(b, -h), top, [a, c, b]); }
  p.forEach((c, i) => { const k = (i + 1) % p.length; quad(m, at(c, h - bevel), at(p[k], h - bevel), at(q[k], h), at(q[i], h), rim); quad(m, at(c, -h + bevel), at(p[k], -h + bevel), at(p[k], h - bevel), at(c, h - bevel), rim); quad(m, at(q[i], -h), at(q[k], -h), at(p[k], -h + bevel), at(c, -h + bevel), rim); });
  return m;
};

const chip = () => lathe([[0, 0.1, FACE], [0.955, 0.1, GOLD], [1, 0.06, EDGE], [1, -0.06, GOLD], [0.955, -0.1, FACE], [0, -0.1, FACE]], 44);
const bar = () => slab([[-1.5, -0.62], [1.5, -0.62], [1.5, 0.62], [-1.5, 0.62]], 0.72, 0.07, GOLD, GOLD, ([x, y, z]) => [x * (1 - (z + 0.36) * 0.2), y * (1 - (z + 0.36) * 0.42), z]);
/** Огранка бриллианта: площадка, корона и павильон по восемь граней в ряд */
const gem = () => {
  const m: Mesh = [], ring = (r: number, z: number, turn: number) => Array.from({ length: 8 }, (_, i): V3 => { const a = ((i + turn) / 8) * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
  const top = ring(0.56, 0.36, 0), mid = ring(0.84, 0.2, 0.5), belt = ring(1, 0.03, 0), low = ring(1, -0.03, 0), tip: V3 = [0, 0, -0.84], half = ring(0.52, -0.42, 0.5);
  for (let i = 0; i < 8; i++) {
    const k = (i + 1) % 8, j = (i + 7) % 8;
    if (i > 0 && i < 7) tri(m, top[0], top[i], top[k], GEM);
    tri(m, top[i], mid[i], top[k], GEM); tri(m, top[i], belt[i], mid[i], GEM); tri(m, top[i], mid[j], belt[i], GEM); tri(m, belt[i], belt[k], mid[i], GEM);
    quad(m, low[i], low[k], belt[k], belt[i], GEM);
    tri(m, half[i], low[k], low[i], GEM); tri(m, half[i], half[k], low[k], GEM); tri(m, tip, half[k], half[i], GEM);
  }
  return m;
};
/** Лепесток сусального золота: мятый, с неровным краем */
const foil = () => {
  const m: Mesh = [], p: V3[] = [[-1, -0.3, 0.1], [-0.3, -0.75, -0.12], [0.5, -0.5, 0.16], [1, 0.1, -0.1], [0.45, 0.65, 0.14], [-0.5, 0.6, -0.14]], c: V3 = [0.05, 0, 0.2];
  p.forEach((a, i) => tri(m, c, a, p[(i + 1) % 6], GOLD));
  return m;
};

const spark = () => { const m: Mesh = []; for (const [y, z] of [[1, 0], [0, 1]]) { const a: V3 = [-9, 0, 0], b: V3 = [0.8, 0, 0], u: V3 = [-0.6, y * 0.2, z * 0.2], d: V3 = [-0.6, -y * 0.2, -z * 0.2]; tri(m, a, d, b, SPARK, [[0, 0], [1, 0], [1, 0]]); tri(m, a, b, u, SPARK, [[0, 0], [1, 0], [1, 0]]); } return m; };
/** Круг на месте лица: сам не виден, но закрывает всё, что летит позади медальона */
const disc = () => lathe([[0, 0, GOLD], [1.005, 0, GOLD]], 64);
/** Оправа медальона: два валика и желобок между ними */
const ring = () => { const p: [number, number, number][] = []; for (const [r, w] of [[1.005, 0.02], [1.06, 0.045], [1.115, 0.02]]) for (let i = 0; i <= 8; i++) { const a = Math.PI - (i / 8) * Math.PI; p.push([r + Math.cos(a) * w, Math.sin(a) * w * 1.3, GOLD]); } return lathe(p.reverse().map(([r, z, k]) => [r, z, k]), 128); };

/** Буквы высотой 1, обход против часовой стрелки */
const LETTERS: [V2[], number][] = [
  [[[0, 0], [0.26, 0], [0.26, 0.3], [0.36, 0.42], [0.6, 0], [0.91, 0], [0.545, 0.605], [0.88, 1], [0.565, 1], [0.26, 0.625], [0.26, 1], [0, 1]], 0.91],
  [[[0.11, 0], [0.42, 0], [0.56, 0.11], [0.94, 1], [0.66, 1], [0.48, 0.55], [0.3, 1], [0, 1], [0.335, 0.31], [0.295, 0.235], [0.11, 0.235]], 0.94],
  [[[0, 0], [1.25, 0], [1.25, 1], [0.99, 1], [0.99, 0.225], [0.755, 0.225], [0.755, 1], [0.495, 1], [0.495, 0.225], [0.26, 0.225], [0.26, 1], [0, 1]], 1.25],
];
const GAP = 0.085, WORD = LETTERS.reduce((w, [, l]) => w + l, 0) + GAP * 2;

// ── лак: ячейки вокруг случайных точек, у линии, откуда идут трещины, они мельче. Общие края неровные, но у соседей одинаковые ──
interface Cell { mesh: Mesh; at: V3; reach: number; from: number; count: number; axis: V3; rate: number; push: V3 }
const crackle = (aspect: number, slope: number) => {
  const rnd = seeded(4711), w = aspect * 50 + 14, h = 64, far = (p: V2) => Math.abs(p[1] - p[0] * slope) / Math.hypot(1, slope), sites: V2[] = [];
  const count = aspect > 1 ? 92 : 64;
  for (let i = 0; i < 4000 && sites.length < count; i++) { const p: V2 = [(rnd() * 2 - 1) * w, (rnd() * 2 - 1) * h], room = 5.5 + far(p) * 0.16; if (sites.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) > room)) sites.push(p); }
  const seams: Mesh = [], cells: Cell[] = [], bends = new Map<string, V2[]>();
  const bend = (a: V2, b: V2): V2[] => { // изломы одного края: обе соседние ячейки получают одни и те же точки
    const id = (p: V2) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`, flip = id(a) > id(b), [s, e] = flip ? [b, a] : [a, b], key = `${id(s)} ${id(e)}`, l = Math.hypot(e[0] - s[0], e[1] - s[1]);
    if (!bends.has(key)) {
      const line = l < 3 ? [] : [0.33, 0.67].map((k): V2 => { const o = (rnd() - 0.5) * l * 0.13; return [s[0] + (e[0] - s[0]) * (k + (rnd() - 0.5) * 0.14) - ((e[1] - s[1]) / l) * o, s[1] + (e[1] - s[1]) * k + ((e[0] - s[0]) / l) * o]; });
      bends.set(key, line);
      const all = [s, ...line, e], wide = 0.1 + rnd() ** 2 * 0.34;
      for (let i = 0; i + 1 < all.length; i++) { const [p, q] = [all[i], all[i + 1]], g = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [(-(q[1] - p[1]) / g) * wide * 3, ((q[0] - p[0]) / g) * wide * 3], dp = far(p) + Math.abs(p[0]) * 0.12, dq = far(q) + Math.abs(q[0]) * 0.12; tri(seams, [p[0] - n[0], p[1] - n[1], 0.1], [q[0] - n[0], q[1] - n[1], 0.1], [q[0] + n[0], q[1] + n[1], 0.1], SEAM, [[dp, -1], [dq, -1], [dq, 1]]); tri(seams, [p[0] - n[0], p[1] - n[1], 0.1], [q[0] + n[0], q[1] + n[1], 0.1], [p[0] + n[0], p[1] + n[1], 0.1], SEAM, [[dp, -1], [dq, 1], [dp, 1]]); }
    }
    const line = bends.get(key)!;
    return flip ? [...line].reverse() : line;
  };
  for (const s of sites) {
    let poly: V2[] = [[-w, -h], [w, -h], [w, h], [-w, h]];
    for (const o of sites) {
      if (o === s) continue;
      const mx = (s[0] + o[0]) / 2, my = (s[1] + o[1]) / 2, nx = s[0] - o[0], ny = s[1] - o[1], side = (p: V2) => (p[0] - mx) * nx + (p[1] - my) * ny;
      poly = poly.flatMap((p, i) => { const q = poly[(i + 1) % poly.length], d = side(p), e = side(q), k = d / (d - e); return [...(d >= 0 ? [p] : []), ...(d * e < 0 ? [[p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k] as V2] : [])]; });
    }
    poly = poly.filter((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
    const edge = poly.flatMap((p, i) => [p, ...bend(p, poly[(i + 1) % poly.length])]), local = edge.map((p): V2 => [p[0] - s[0], p[1] - s[1]]), out = Math.hypot(s[0], s[1]) || 1, near = 1 / (1 + out * 0.03), speed = 34 + rnd() * 46;
    cells.push({ mesh: slab(local, 1.5, 0.22, LACQUER, GOLD), at: [s[0], s[1], 0], reach: far(s), from: 0, count: 0, axis: norm([rnd() - 0.5, rnd() - 0.5, (rnd() - 0.5) * 0.5]), rate: (rnd() < 0.5 ? -1 : 1) * (1.2 + rnd() * 3.4), push: [(s[0] / out) * speed + s[0] * 0.5, (s[1] / out) * speed + s[1] * 0.5 + 12, 30 + near * 120 * rnd() + rnd() * 30] });
  }
  return { cells, seams };
};

// ── шейдеры ──
const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in float aKind;
layout(location=4) in vec3 iPos; layout(location=5) in vec4 iRot; layout(location=6) in vec2 iMix;
uniform vec3 uCam; uniform vec2 uView;
out vec3 vPos, vNor, vTan, vBit, vLoc; out vec2 vUv; flat out float vKind; flat out float vShade; flat out float vSeed;
vec3 spin(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 p = spin(iRot, aPos * iMix.x) + iPos; vPos = p; vLoc = aPos; vNor = spin(iRot, aNor); vTan = spin(iRot, vec3(1,0,0)); vBit = spin(iRot, vec3(0,1,0)); vUv = aUv; vKind = aKind; vShade = iMix.y; vSeed = fract(iPos.x * .137 + iMix.x * 7.3);
  vec3 c = p - uCam; float w = -c.z;
  gl_Position = vec4(c.xy * uCam.z / uView, w * 1.01 - 8., w);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec3 vPos, vNor, vTan, vBit, vLoc; in vec2 vUv; flat in float vKind; flat in float vShade; flat in float vSeed;
uniform vec3 uCam; uniform float uFire, uFront, uHeat, uSheen, uTime; uniform sampler2D uMask;
out vec4 o;
float lamp(vec3 d, vec3 c, vec3 u, vec2 s, float soft) { vec3 n = normalize(c), v = normalize(cross(n, u)); u = cross(v, n); float k = dot(d, n); if (k < .02) return 0.; vec2 p = vec2(dot(d, v), dot(d, u)) / k; vec2 e = 1. - smoothstep(s - soft * .6, s + soft, abs(p)); return e.x * e.y; }
// студия: чёрная комната, большой софтбокс сверху, два узких по бокам, слабый свет спереди и тёплый жар из середины сцены
vec3 studio(vec3 d, float r) {
  float s = .06 + r;
  vec3 c = mix(vec3(.006, .004, .003), vec3(.05, .036, .024), smoothstep(-.4, 1., d.y));
  c += vec3(1., .9, .76) * 2.6 * lamp(d, vec3(.1, 1., .30), vec3(0, 0, 1), vec2(1., .26), s);
  c += vec3(1., .84, .62) * .62 * lamp(d, vec3(-.2, .34, 1.), vec3(0, 1, 0), vec2(1.1, .10), s * 1.5);
  c += vec3(1., .8, .56) * 1.9 * lamp(d, vec3(-1., .1, .30), vec3(0, 1, 0), vec2(.12, .9), s);
  c += vec3(.95, .93, .9) * 2.4 * lamp(d, vec3(1., .2, .45), vec3(0, 1, 0), vec2(.05, .8), s);
  c += vec3(1., .6, .28) * .16 * lamp(d, vec3(.2, -.75, .8), vec3(0, 1, 0), vec2(1.3, .3), s * 1.6);
  c += vec3(1., .46, .13) * (.22 + uFire * .9) * pow(max(0., -d.z), 3.) * (1. - smoothstep(.1, 1., abs(d.y)));
  return c;
}
vec3 metal(vec3 n, vec3 v, float r) { float f = pow(1. - max(0., dot(n, v)), 5.); return mix(vec3(1., .62, .21), vec3(1., .9, .72), f) * studio(reflect(-v, n), r); }
void main() {
  vec3 n = normalize(vNor), v = normalize(uCam - vPos); if (!gl_FrontFacing) n = -n;
  if (vKind > 6.5) { o = vec4(mix(vec3(1., .42, .1), vec3(1., .86, .6), vUv.x) * vShade * 2.6 * vUv.x, 0.); return; }
  if (vKind > 5.5) { // золото в трещинах: яркая жила и тёплый ореол
    float a = abs(vUv.y), on = 1. - smoothstep(uFront - 5., uFront, vUv.x), tip = 1. - smoothstep(0., 9., abs(uFront - 4. - vUv.x));
    o = vec4((vec3(1., .6, .2) * (1. - smoothstep(.14, .34, a)) * (.55 + tip * 1.8 + uHeat * 1.5) + vec3(1., .33, .06) * pow(1. - a, 2.) * (.05 + tip * .2 + uHeat * .4)) * on, 0.); return;
  }
  vec3 c; vec3 toFire = vec3(0., 4., -26.) - vPos; float glow = uFire * 420. / (600. + dot(toFire, toFire)), lit = max(0., dot(n, normalize(toFire)));
  vec3 gold = vec3(1., .5, .14);
  if (vKind < .5) c = metal(n, v, .1) + gold * lit * glow * 1.6;
  else if (vKind < 2.5) { // фишка: чёрная глазурь с золотой инкрустацией
    float m; vec3 b = n;
    if (vKind < 1.5) { vec2 e = vec2(.004, 0); m = texture(uMask, vUv).r; vec2 g = vec2(texture(uMask, vUv + e.xy).r - texture(uMask, vUv - e.xy).r, texture(uMask, vUv + e.yx).r - texture(uMask, vUv - e.yx).r); b = normalize(n - (vTan * g.x + vBit * g.y) * .35); }
    else { float k = abs(fract(vUv.x * 8.) - .5); m = smoothstep(.30, .285, k) * (1. - smoothstep(.07, .055, k)) + smoothstep(.035, .025, k); }
    float f = .05 + .95 * pow(1. - max(0., dot(n, v)), 5.);
    vec3 black = vec3(.014, .012, .012) * (1. + lit * glow * 8.) + f * studio(reflect(-v, n), .16) * .85;
    c = mix(black, metal(b, v, .14) + gold * lit * glow * 1.6, m);
  } else if (vKind < 3.5) { // камень: отражение и два внутренних отражения со слабой радугой
    vec3 r = refract(-v, n, .42), h = normalize(fract(sin(n.yzx * 91.7 + vSeed) * 437.) - .5);
    float f = .14 + .86 * pow(1. - max(0., dot(n, v)), 5.); vec3 a = reflect(r, h);
    c = f * studio(reflect(-v, n), .03) * 1.1 + vec3(studio(normalize(a + h * .05), .02).r, studio(a, .02).g, studio(normalize(a - h * .06), .02).b) * .7 + vec3(.01, .011, .013) + vec3(1., .8, .55) * glow * .12;
  } else if (vKind < 4.5) { // лак: почти чёрный, живёт только бликом
    n = normalize(n + (vTan * vLoc.x + vBit * vLoc.y) * .03); float f = .045 + .95 * pow(1. - max(0., dot(n, v)), 5.);
    c = (vec3(.004) + f * studio(reflect(-v, n), .05)) * uSheen + vec3(.05, .02, .006) * lit * glow * uSheen;
  } else { // литая надпись: лицо чуть выпуклое, поэтому отражение по нему течёт
    vec3 b = normalize(n + vTan * (vLoc.x - .5) * .22 + vBit * (vLoc.y - .5) * .42);
    c = metal(b, v, .16) * 1.15 + gold * .035;
  }
  // дальнее тонет в темноте, нижнее в куче закрыто верхним
  c *= vShade * mix(.12, 1., smoothstep(-130., -10., vPos.z));
  o = vec4(min(c, vec3(9.)), 1.);
}`;
const FULL = `#version 300 es
out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
const DOWN = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut; out vec4 o;
void main() { vec3 c = vec3(0); for (int i = 0; i < 4; i++) { vec2 k = vec2(i & 1, i >> 1) * 2. - 1.; c += min(texture(uTex, uv + k * uStep).rgb, vec3(7.)); } c *= .25; if (uCut > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uCut, uCut * 3., l); } o = vec4(c, 1.); }`;
const UP = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uStep; out vec4 o;
void main() { vec3 c = texture(uTex, uv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 k = vec2(i & 1, i >> 1) * 2. - 1.; c += texture(uTex, uv + k * uStep).rgb * 2.; } c += texture(uTex, uv + vec2(uStep.x, 0) * 2.).rgb + texture(uTex, uv - vec2(uStep.x, 0) * 2.).rgb + texture(uTex, uv + vec2(0, uStep.y) * 2.).rgb + texture(uTex, uv - vec2(0, uStep.y) * 2.).rgb; o = vec4(c / 16., 1.); }`;
const SHOW = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex, uGlow; uniform float uFade; out vec4 o;
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() { vec4 t = texture(uTex, uv); vec3 g = texture(uGlow, uv).rgb; vec3 c = film(t.rgb * .95 + g * .16); c = pow(c, vec3(1. / 2.2)); o = vec4(c * uFade, max(t.a, 0.) * uFade); }`;

/** Рисунок фишки: белое станет золотом */
const mask = () => {
  const el = document.createElement('canvas'), c = el.getContext('2d')!; el.width = el.height = 512;
  c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512); c.translate(256, 256); c.strokeStyle = c.fillStyle = '#fff';
  const circle = (r: number, w: number) => { c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); };
  for (let i = 0; i < 8; i++) { c.save(); c.rotate((i / 8) * TAU); for (const [a, w] of [[0, 0.034], [-0.125, 0.02], [0.125, 0.02]]) { c.beginPath(); c.arc(0, 0, 243, (a - w) * 1, (a + w) * 1); c.arc(0, 0, 196, a + w, a - w, true); c.fill(); } c.restore(); }
  circle(188, 5); circle(176, 2); circle(122, 2); circle(112, 6);
  c.lineWidth = 2.4; for (let i = 0; i < 96; i++) { const a = (i / 96) * TAU, r = i % 4 ? 158 : 168; c.beginPath(); c.moveTo(Math.cos(a) * 130, Math.sin(a) * 130); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.stroke(); }
  // пика в середине
  c.beginPath(); c.moveTo(0, -78); c.bezierCurveTo(12, -46, 66, -20, 66, 18); c.bezierCurveTo(66, 52, 24, 58, 8, 30); c.quadraticCurveTo(10, 58, 28, 70); c.lineTo(-28, 70); c.quadraticCurveTo(-10, 58, -8, 30); c.bezierCurveTo(-24, 58, -66, 52, -66, 18); c.bezierCurveTo(-66, -20, -12, -46, 0, -78); c.fill();
  return el;
};

// ── тела ──
interface Body { form: number; born: number; p: V3; v: V3; q: Quat; w: V3; s: number; lie: Quat; down: number; shade: number; life: number }
const CHIP = 0, BAR = 1, STONE = 2, LEAF = 3, FLY = 4;
const FALL = 118;

/** Как бежит время внутри взрыва: рывок, почти остановка, пока встаёт надпись, и снова обычный ход */
const pace = (t: number, b: Beats) => { const k = t - b.burst; if (k < 0) return 1; const hold = b.quick ? 0.42 : 0.86; return k < 0.09 ? 2.3 : 2.3 + (0.17 - 2.3) * smooth(0.09, b.quick ? 0.26 : 0.34, k) + (1.05 - 0.17) * smooth(hold, hold + 0.3, k); };

function cast(aspect: number, b: Beats): Body[] {
  const rnd = seeded(90210), wide = aspect * 50, out: Body[] = [], tall = aspect < 1, much = tall ? 0.55 : 1, any = (k: number) => (rnd() - 0.5) * 2 * k;
  const size = (form: number) => (form === CHIP ? 4.3 : form === BAR ? 3.5 : form === STONE ? 1.5 + rnd() * 1.7 : form === LEAF ? 0.5 + rnd() ** 2 * 1.3 : 0.16 + rnd() * 0.26) * (tall ? 0.72 : 1);
  const add = (form: number, born: number, p: V3, v: V3, life = 99) => out.push({ form, born, p, v, q: around([any(1), any(1), any(1)], rnd() * TAU), w: [any(form === BAR ? 5 : 8), any(form === BAR ? 5 : 8), any(4)], s: size(form), lie: mul(face([any(0.7), 0.85, 0.35 + rnd() * 0.75]), around([0, 0, 1], rnd() * TAU)), down: 0, shade: 1, life });
  const kind = (r: number) => (r < 0.6 ? CHIP : r < 0.8 ? BAR : STONE), full = (b.quick ? 0.7 : 1) * much;
  // взрыв: из середины во все стороны, часть прямо в зрителя
  for (let i = 0; i < 190 * full; i++) { const a = rnd() * TAU, near = rnd() < 0.55, r = (near ? 62 : 34) + rnd() * 90; add(kind(rnd()), b.burst, [any(7), any(7), -34 + any(14)], [Math.cos(a) * r * (tall ? 0.55 : 1.3), Math.sin(a) * r * 0.9 + 26, near ? 40 + rnd() ** 2 * 170 : any(26) - 14]); }
  for (let i = 0; i < 230 * full; i++) { const a = rnd() * TAU, r = 20 + rnd() * 130; add(LEAF, b.burst, [any(6), any(6), -24 + any(12)], [Math.cos(a) * r * (tall ? 0.6 : 1.3), Math.sin(a) * r + 18, rnd() * 130]); }
  for (let i = 0; i < 170 * full; i++) { const a = rnd() * TAU, r = 90 + rnd() * 210; add(FLY, b.burst + rnd() * 0.05, [Math.cos(a) * 5, Math.sin(a) * 5, -20], [Math.cos(a) * r, Math.sin(a) * r, 10 + rnd() * 120], 0.34 + rnd() * 0.5); }
  // лавина сверху: до самого конца, но самая густая в начале
  const from = b.burst + (b.quick ? 0.5 : 0.95), till = b.exit - 0.75;
  // посередине падает только позади медальона и букв: лицо и надпись остаются открыты
  for (let i = 0; i < 520 * full * (b.quick ? 0.75 : 1); i++) { const k = rnd() ** 1.5, side = rnd() < 0.68 ? Math.sign(any(1)) * (0.46 + rnd() * 0.6) : any(1), x = side * wide * 1.06, inner = Math.abs(side) < 0.5; add(kind(rnd()), from + k * (till - from), [x, 76 + rnd() * 30, inner ? -18 - rnd() * 40 : any(1) * 30 - 18], [any(9), -34 - rnd() * 46, inner ? -any(3) : any(7)]); }
  for (let i = 0; i < 120 * full; i++) add(LEAF, from + rnd() * (till - from), [any(wide), 62 + rnd() * 20, any(50) - 10], [any(8), -14 - rnd() * 12, any(6)]);
  // сумма досчитана: из кучи с двух сторон бьют фонтаны
  for (let i = 0; i < 210 * full; i++) { const left = i % 2 ? 1 : -1, late = rnd() ** 1.4 * 0.6; add(rnd() < 0.25 ? LEAF : kind(rnd()), b.sum + late, [left * wide * (0.74 + rnd() * 0.3), -56, any(22) - 6], [-left * (rnd() - 0.25) * wide * 0.7, 92 + rnd() * 74, any(30) + 12]); }
  for (let i = 0; i < 170 * full; i++) { const left = i % 2 ? 1 : -1, a = rnd() * 0.9 + 0.3; add(FLY, b.sum + rnd() * 0.12, [left * wide * 0.85, -48, 0], [-left * Math.cos(a) * (60 + rnd() * 120), Math.sin(a) * (90 + rnd() * 130), any(30)], 0.4 + rnd() * 0.5); }
  return out.sort((x, y) => x.born - y.born);
}

/** Запускает сцену в host. clock отдаёт время сцены в секундах. Возвращает null, если 3D недоступно */
const open = (el: HTMLCanvasElement) => el.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
const link = (gl: WebGL2RenderingContext, vs: string, fs: string) => {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p);
  return p;
};

/** Самая первая сборка шейдеров занимает до трети секунды. Здесь она проходит заранее, на крошечном невидимом холсте, и потом браузер берёт готовое */
export async function rehearse(beats: Beats, slope: number) {
  const el = document.createElement('canvas'), gl = open(el), sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
  if (!gl) return;
  const side = gl.getExtension('KHR_parallel_shader_compile'), ready = [[VERT, FRAG], [FULL, DOWN], [FULL, UP], [FULL, SHOW]].map(([vs, fs]) => link(gl, vs, fs));
  for (let i = 0; i < 100 && side && ready.some((p) => !gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR)); i++) await sleep(100);
  const host = document.createElement('div'), times = [beats.burst - 0.1, beats.burst + 0.6];
  host.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:36px;opacity:0;pointer-events:none;z-index:-1';
  document.body.append(host);
  const fire = ignite(host, beats, () => (times.length > 1 ? times.shift()! : times[0]), slope);
  await sleep(500);
  fire?.stop(); host.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext();
}

/** lost — видеокарта отобрала холст посреди сцены. Без WebGL или при ошибке возвращает null */
export function ignite(host: HTMLElement, beats: Beats, clock: () => number, slope: number, lost?: () => void): { stop: () => void } | null {
  try { return stage(host, beats, clock, slope, lost); } catch (e) { console.warn('куш без объёма:', e); host.replaceChildren(); return null; }
}

function stage(host: HTMLElement, beats: Beats, clock: () => number, slope: number, lost?: () => void): { stop: () => void } | null {
  const el = document.createElement('canvas'), gl = open(el);
  if (!gl) return null;
  const W = host.clientWidth, H = host.clientHeight, aspect = W / H, tall = aspect < 1, ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.7e6 / (W * H)));
  const w = (el.width = Math.round(W * ratio)), h = (el.height = Math.round(H * ratio));
  host.append(el);

  const program = (vs: string, fs: string) => {
    const p = link(gl, vs, fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join());
    const at = new Map<string, WebGLUniformLocation | null>();
    return { use: () => gl.useProgram(p), u: (name: string) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(p, name)); return at.get(name)!; } };
  };
  const main = program(VERT, FRAG), down = program(FULL, DOWN), up = program(FULL, UP), show = program(FULL, SHOW);

  // сетки лежат в одном буфере друг за другом
  const all: number[] = [], put = (m: Mesh) => { const from = all.length / STRIDE; for (const x of m) all.push(x); return { from, count: m.length / STRIDE }; };
  const forms = [chip(), bar(), gem(), foil(), spark()].map(put), frame = put(ring()), cover = put(disc()), letters = LETTERS.map(([p]) => put(slab(p, 0.3, 0.05, CAST, GOLD)));
  const { cells, seams } = crackle(aspect, slope), veins = put(seams);
  for (const c of cells) Object.assign(c, put(c.mesh));
  const vao = gl.createVertexArray(), bare = gl.createVertexArray(), verts = gl.createBuffer(), insts = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, verts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(all), gl.STATIC_DRAW);
  ([[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 1, 8]] as const).forEach(([at, n, off]) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, n, gl.FLOAT, false, STRIDE * 4, off * 4); });
  const ROW = 9, bodies = cast(aspect, beats), rows = new Float32Array(bodies.length * ROW);
  gl.bindBuffer(gl.ARRAY_BUFFER, insts); gl.bufferData(gl.ARRAY_BUFFER, rows.byteLength, gl.DYNAMIC_DRAW);
  for (const at of [4, 5, 6]) gl.vertexAttribDivisor(at, 1);

  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask()); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic'); if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);

  const wideRange = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'), format = wideRange ? gl.RGBA16F : gl.RGBA8, type = wideRange ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const target = (tw: number, th: number) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, format, tw, th, 0, gl.RGBA, type, null); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w: tw, h: th }; };
  const multi = gl.createFramebuffer(), samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  gl.bindFramebuffer(gl.FRAMEBUFFER, multi);
  for (const [kind, spot] of [[format, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, spot, gl.RENDERBUFFER, r); }
  const flat = target(w, h), steps = [4, 8, 16, 32, 64].map((k) => target(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k))));

  // ── камера победителя ──
  let seen: Eyes | null = null, asked = 0;
  /** Что стоит в медальоне */
  const winner = () => {
    const from = host.parentElement?.querySelector<HTMLImageElement | HTMLVideoElement | HTMLCanvasElement>('.k-coin :is(img, video, canvas)');
    const [fw, fh] = !from ? [0, 0] : from instanceof HTMLImageElement ? [from.complete ? from.naturalWidth : 0, from.naturalHeight] : from instanceof HTMLVideoElement ? [from.readyState > 1 ? from.videoWidth : 0, from.videoHeight] : [from.width, from.height];
    return from && fw && fh ? { from, fw, fh, live: !(from instanceof HTMLImageElement) } : null;
  };
  /** Ищет глаза в камере. Пока сцена ждёт показа, несколько раз, дальше только если ещё не нашлись */
  const scout = ({ from, fw, fh }: { from: HTMLElement & CanvasImageSource; fw: number; fh: number }) => {
    if (performance.now() - asked < 60) return;
    asked = performance.now(); seen = findEyes(from, fw, fh) ?? seen;
    if (seen) frameFace(from, fw, fh, seen);
  };
  /** Камера в медальоне: лицо крупно и по центру, как бы далеко человек ни сидел */
  const frameFace = (v: HTMLElement, fw: number, fh: number, e: Eyes) => {
    const k = Math.max(58 / e.size, 100 / fw, 100 / fh), w = fw * k, h = fh * k, x = (v.classList.contains('is-mirror') ? fw - e.x : e.x) * k, put = (p: number, s: number) => clamp(p, 100 - s, 0);
    Object.assign(v.style, { position: 'absolute', maxWidth: 'none', width: `${w}%`, height: `${h}%`, left: `${put(50 - x, w)}%`, top: `${put(37 - e.y * k, h)}%`, filter: `brightness(${clamp(0.5 / e.light, 1, 2.8).toFixed(2)})` }); // тёмную камеру подсвечиваем
  };

  // ── движение ──
  const STEP = 1 / 120, wide = aspect * 50, GRID = 4, FLOOR = -55, nx = Math.ceil((wide * 2 + 60) / GRID), nz = 24;
  let heap = new Float32Array(nx * nz).fill(FLOOR), at = 0, live = structuredClone(bodies), state = { p: cells.map((c) => [...c.at] as V3), turn: cells.map(() => 0) };
  const reset = () => { heap = new Float32Array(nx * nz).fill(FLOOR); at = 0; live = structuredClone(bodies); state = { p: cells.map((c) => [...c.at] as V3), turn: cells.map(() => 0) }; };
  const spot = (x: number, z: number) => clamp(Math.round((z + 62) / GRID), 0, nz - 1) * nx + clamp(Math.round((x + wide + 30) / GRID), 0, nx - 1);
  /** Выше этого куча не растёт: по краям горой, в середине низко, там сумма и имя */
  const roof = (x: number, z: number) => FLOOR + (tall ? 5 : 6) + (tall ? 15 : 25) * clamp(Math.abs(x) / wide - 0.16) ** 1.5 * 1.3 + Math.max(0, -z) * 0.1;
  const step = () => {
    at += STEP;
    const gone = at > beats.exit, dt = STEP * pace(at, beats), pull = FALL * (gone ? 2.1 : 1);
    for (const o of live) {
      if (o.born > at) break;
      if (o.life <= 0) continue;
      if (o.form === FLY) { o.life -= dt; o.v[1] -= 60 * dt; for (let i = 0; i < 3; i++) { o.v[i] *= 1 - 1.9 * dt; o.p[i] += o.v[i] * dt; } continue; }
      if (gone && o.down === 2) { o.down = 0; o.v = [0, -20 - (o.p[1] - FLOOR) * 0.4, 6]; o.w = [3 * Math.sin(o.p[0]), 2 * Math.cos(o.p[0]), 1]; }
      if (o.down === 2) { o.q = blend(o.q, o.lie, 0.09); continue; }
      if (o.form === LEAF) { const s = Math.sin(at * 3 + o.s * 40); o.v[1] += (-13 - o.v[1]) * 1.5 * dt - (gone ? 90 * dt : 0); o.v[0] += (s * 9 - o.v[0]) * 1.3 * dt; o.v[2] += (4 - o.v[2]) * 1.1 * dt; }
      else o.v[1] -= pull * dt;
      for (let i = 0; i < 3; i++) o.p[i] += o.v[i] * dt;
      const turn = Math.hypot(...o.w) * dt; if (turn) o.q = mul(around(o.w, turn), o.q);
      if (o.p[1] < -110 || o.p[2] > EYE - 12) { o.life = 0; continue; }
      if (gone || o.v[1] > 0 || o.p[2] > 34 || (o.p[2] < -8 && Math.abs(o.p[0]) < wide * 0.36)) continue; // под именем и суммой куча не растёт
      const k = spot(o.p[0], o.p[2]), top = heap[k] + o.s * 0.35;
      if (o.p[1] > top) continue;
      if (o.form === LEAF) { o.down = 2; o.p[1] = top; continue; }
      if (!o.down) { o.down = 1; o.p[1] = top; o.v = [o.v[0] * 0.45 - Math.sign(o.p[0]) * -3, -o.v[1] * 0.26, o.v[2] * 0.4]; o.w = [o.w[1], o.w[2], o.w[0]]; continue; }
      o.down = 2; o.p[1] = top;
      const lim = roof(o.p[0], o.p[2]);
      for (const [d, f] of [[0, 0.62], [1, 0.34], [-1, 0.34], [nx, 0.34], [-nx, 0.34]]) { const j = k + d; if (j >= 0 && j < heap.length) heap[j] = Math.min(lim, heap[j] + o.s * f); }
    }
    if (at > beats.burst) cells.forEach((c, i) => { const p = state.p[i]; const t = at - beats.burst - c.reach * 0.0012; if (t < 0) return; for (let k = 0; k < 3; k++) p[k] += c.push[k] * dt * 1.15; p[1] -= fallen[i] * dt; fallen[i] += FALL * 0.75 * dt; state.turn[i] += c.rate * dt; });
  };
  let fallen = new Float32Array(cells.length);

  const SLAM = beats.burst + (beats.quick ? 0.14 : 0.2), size = tall ? (aspect * 100 * 0.87) / WORD : 29, base = tall ? -4.5 : -19.5, kick = [[beats.cut, 0.7], [beats.burst, 2.6], [SLAM + 0.16, 1.1], [SLAM + 0.27, 1.1], [SLAM + 0.38, 1.6], [beats.sum, 1]];
  /** Сквозная тряска: каждый удар толкает камеру, и она быстро успокаивается */
  const shake = (t: number): V2 => kick.reduce<V2>((s, [when, k], i) => { const d = t - when; if (d < 0 || d > 0.7) return s; const f = k * Math.exp(-d * 8); return [s[0] + Math.sin(d * 61 + i * 2) * f * 0.7, s[1] + Math.cos(d * 53 + i) * f]; }, [0, 0]);

  const setBody = (p: V3, q: Quat, s: number, shade: number) => { gl.vertexAttrib3f(4, ...p); gl.vertexAttrib4f(5, ...q); gl.vertexAttrib2f(6, s, shade); };
  const draw = (t: number) => {
    if (t < at - STEP * 2) { reset(); fallen = new Float32Array(cells.length); }
    while (at + STEP <= t) step();
    gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, multi); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    main.use();
    const [sx, sy] = shake(t), b = t - beats.burst;
    gl.uniform3f(main.u('uCam'), sx, sy, EYE); gl.uniform2f(main.u('uView'), wide, 50);
    gl.uniform1f(main.u('uFire'), (1 - 0.8 * smooth(beats.exit, beats.exit + 0.35, t)) * (b < 0 ? smooth(beats.cut, beats.burst, t) * 0.5 : 2.6 * Math.exp(-b * 2.1) + 0.42 + 0.8 * Math.exp(-Math.max(0, t - beats.sum) * 3) * (t > beats.sum ? 1 : 0)));
    const front = smooth(beats.cut, beats.burst - 0.04, t) ** 1.1 * 80; gl.uniform1f(main.u('uFront'), front); gl.uniform1f(main.u('uHeat'), smooth(beats.cut + 0.2, beats.burst, t) ** 2); gl.uniform1f(main.u('uSheen'), smooth(beats.cut, beats.burst, t) * 0.35 + (b > 0 ? 0.65 : 0)); gl.uniform1f(main.u('uTime'), t);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(main.u('uMask'), 0);

    // поштучно: лак, оправа, буквы
    for (const k of [4, 5, 6]) gl.disableVertexAttribArray(k);
    if (t >= beats.cut) cells.forEach((c, i) => { const p = state.p[i]; if (p[2] > EYE - 8 || p[1] < -140) return; setBody(p, around(c.axis, state.turn[i]), 1, b < 0 ? clamp((front - c.reach - 8) / 16) * 0.6 : 1); gl.drawArrays(gl.TRIANGLES, c.from, c.count); });
    const sink = Math.max(0, t - beats.exit), drop = (k: number) => -(sink > k ? (sink - k) ** 2 * 330 : 0);
    if (b > 0) {
      const r = tall ? aspect * 100 * 0.33 : 21.5, grow = 1 + 0.5 * (1 - smooth(0, 0.3, b)) ** 2;
      setBody([0, (tall ? 20 : 19.5) + drop(0.05), -3], mul(around([1, 0, 0], Math.sin(t * 0.9) * 0.05), around([0, 1, 0], Math.sin(t * 0.7) * 0.09)), r * grow, smooth(0, 0.22, b)); gl.drawArrays(gl.TRIANGLES, frame.from, frame.count);
      setBody([0, (tall ? 20 : 19.5) + drop(0.05), -4], [0, 0, 0, 1], r, 1); gl.colorMask(false, false, false, false); gl.drawArrays(gl.TRIANGLES, cover.from, cover.count); gl.colorMask(true, true, true, true);
    }
    let x = (-WORD / 2) * size;
    letters.forEach((l, i) => {
      const from = SLAM + i * 0.11, k = clamp((t - from) / 0.17), far = 1 - k * k * (3 - 2 * k) * k, wide1 = LETTERS[i][1] * size, back = Math.exp(-Math.max(0, t - from - 0.17) * 9) * Math.sin(Math.max(0, t - from - 0.17) * 30) * 0.09, tip = Math.max(0, sink - 0.03 * i);
      if (t >= from && drop(0.03 * i) > -130) {
        // якорь сетки в её левом нижнем углу, а поворачиваем вокруг середины буквы
        const q = mul(around([0, 1, 0], Math.sin(t * 1.05 + i * 0.7) * 0.085 + far * 0.9 * (i - 1)), around([1, 0, 0], -far * 1.1 + back + Math.sin(t * 0.8 + i) * 0.04 - tip * 1.6)), mid: V3 = [LETTERS[i][1] / 2, 0.5, 0], [qx, qy, qz, qw] = q, c = cross([qx, qy, qz], [mid[0] + 0, mid[1], 0]), u: V3 = [c[0] + qw * mid[0], c[1] + qw * mid[1], c[2]], d = cross([qx, qy, qz], u), m: V3 = [mid[0] + 2 * d[0], mid[1] + 2 * d[1], 2 * d[2]];
        setBody([x + wide1 / 2 - m[0] * size, base + size / 2 - m[1] * size + drop(0.03 * i), 6 + far * 74 - m[2] * size], q, size, (0.34 + 0.66 * smooth(0.1, 0.5, t - from)) * (1 - 0.72 * smooth(0, 0.26, tip))); // на повороте золото ловит весь свет разом: гасим, чтобы не вспыхивало
        gl.drawArrays(gl.TRIANGLES, l.from, l.count);
      }
      x += wide1 + GAP * size;
    });

    // сериями: всё, что летит и лежит
    const counts = forms.map(() => 0), starts: number[] = [];
    for (let f = 0, n = 0; f < forms.length; f++) {
      starts.push(n);
      for (const o of live) {
        if (o.born > t) break;
        if (o.form !== f || o.life <= 0) continue;
        const under = o.down === 2 ? clamp(1.12 - (heap[spot(o.p[0], o.p[2])] - o.p[1]) * 0.16, 0.06, 1) : 1, flying = f === FLY;
        rows.set([...o.p, ...(flying ? mul(face(o.v), [0, -Math.SQRT1_2, 0, Math.SQRT1_2]) : o.q), o.s * (flying ? 1 + Math.hypot(...o.v) * 0.004 : 1), flying ? clamp(o.life * 4) : under], n * ROW);
        n++; counts[f]++;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, insts); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rows, 0, (starts[4] + counts[4]) * ROW);
    for (const k of [4, 5, 6]) gl.enableVertexAttribArray(k);
    forms.forEach((m, f) => {
      if (!counts[f]) return;
      if (f === FLY) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); }
      const off = starts[f] * ROW * 4; gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ROW * 4, off); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, ROW * 4, off + 12); gl.vertexAttribPointer(6, 2, gl.FLOAT, false, ROW * 4, off + 28);
      gl.drawArraysInstanced(gl.TRIANGLES, m.from, m.count, counts[f]);
    });
    if (t >= beats.cut && b < 0) { for (const k of [4, 5, 6]) gl.disableVertexAttribArray(k); setBody([0, 0, 0.8], [0, 0, 0, 1], 1, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, veins.from, veins.count); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // свечение: яркое размывается лесенкой уменьшенных копий и складывается обратно
    gl.bindVertexArray(bare); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multi); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const pass = (from: { t: WebGLTexture | null; w: number; h: number }, to: { f: WebGLFramebuffer | null; w: number; h: number }) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    down.use(); steps.forEach((s, i) => { const src = i ? steps[i - 1] : flat; gl.uniform2f(down.u('uStep'), 1 / src.w, 1 / src.h); gl.uniform1f(down.u('uCut'), i ? 0 : 1.1); pass(src, s); });
    up.use(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = steps.length - 1; i > 0; i--) { gl.uniform2f(up.u('uStep'), 1 / steps[i].w, 1 / steps[i].h); pass(steps[i], steps[i - 1]); }
    gl.disable(gl.BLEND); show.use(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, steps[0].t); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(show.u('uTex'), 0); gl.uniform1i(show.u('uGlow'), 1); gl.uniform1f(show.u('uFade'), 1);
    pass(flat, { f: null, w, h });
  };

  let loop = 0, last = -1;
  const tick = () => { loop = requestAnimationFrame(tick); const t = clock(); if (t !== last) draw((last = t)); if (host.parentElement?.classList.contains('is-waiting') || (!seen && t < beats.burst)) try { const now = winner(); if (now?.live) scout(now); } catch { /* камеру читать нельзя */ } };
  loop = requestAnimationFrame(tick);
  const fail = () => { cancelAnimationFrame(loop); el.remove(); lost?.(); };
  el.addEventListener('webglcontextlost', fail);
  return { stop: () => { cancelAnimationFrame(loop); el.removeEventListener('webglcontextlost', fail); gl.getExtension('WEBGL_lose_context')?.loseContext(); el.remove(); } };
}
