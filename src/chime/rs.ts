// Reed–Solomon codes over GF(2^m), with errors-and-erasures decoding: a chime's strikes are its
// symbols, so a strike heard wrong is an error and one heard doubtfully is an erasure, and n - k
// parity symbols mend any e errors and f erasures with 2e + f <= n - k. Polynomials are arrays,
// highest degree first. After the method in "Reed–Solomon codes for coders" (Wikiversity).

const PRIMITIVE: Record<number, number> = {
  4: 0x13,
  5: 0x25,
  6: 0x43,
  7: 0x89,
  8: 0x11d,
  9: 0x211,
  10: 0x409,
  11: 0x805,
  12: 0x1053,
  13: 0x201b,
  14: 0x4443,
};

export class Field {
  readonly size: number;
  private readonly exp: Int32Array;
  private readonly log: Int32Array;
  readonly m: number;
  constructor(m: number) {
    this.m = m;
    const prim = PRIMITIVE[m];
    if (prim === undefined) throw new Error(`rs: no field of 2^${m}`);
    this.size = 1 << m;
    this.exp = new Int32Array(2 * this.size);
    this.log = new Int32Array(this.size);
    let x = 1;
    for (let i = 0; i < this.size - 1; i++) {
      this.exp[i] = x;
      this.log[x] = i;
      x <<= 1;
      if (x & this.size) x ^= prim;
      if (x === 1 && i < this.size - 2) throw new Error(`rs: 0x${prim.toString(16)} is not primitive`);
    }
    if (x !== 1) throw new Error(`rs: 0x${prim.toString(16)} is not primitive`);
    for (let i = this.size - 1; i < 2 * this.size; i++) this.exp[i] = this.exp[i - (this.size - 1)] ?? 0;
  }
  mul(a: number, b: number): number {
    return a === 0 || b === 0 ? 0 : (this.exp[(this.log[a] ?? 0) + (this.log[b] ?? 0)] ?? 0);
  }
  div(a: number, b: number): number {
    if (b === 0) throw new Error('rs: division by zero');
    return a === 0 ? 0 : (this.exp[((this.log[a] ?? 0) + (this.size - 1) - (this.log[b] ?? 0)) % (this.size - 1)] ?? 0);
  }
  pow(a: number, n: number): number {
    if (a === 0) return 0;
    const e = ((((this.log[a] ?? 0) * n) % (this.size - 1)) + (this.size - 1)) % (this.size - 1);
    return this.exp[e] ?? 0;
  }
  inv(a: number): number {
    return this.div(1, a);
  }
  alpha(n: number): number {
    return this.pow(2, n);
  }
  // polynomials
  scale(p: number[], x: number): number[] {
    return p.map((c) => this.mul(c, x));
  }
  add(p: number[], q: number[]): number[] {
    const r = new Array<number>(Math.max(p.length, q.length)).fill(0);
    for (let i = 0; i < p.length; i++) r[i + r.length - p.length] = p[i] ?? 0;
    for (let i = 0; i < q.length; i++) r[i + r.length - q.length] = (r[i + r.length - q.length] ?? 0) ^ (q[i] ?? 0);
    return r;
  }
  times(p: number[], q: number[]): number[] {
    const r = new Array<number>(p.length + q.length - 1).fill(0);
    for (let j = 0; j < q.length; j++)
      for (let i = 0; i < p.length; i++) r[i + j] = (r[i + j] ?? 0) ^ this.mul(p[i] ?? 0, q[j] ?? 0);
    return r;
  }
  evaluate(p: number[], x: number): number {
    let y = p[0] ?? 0;
    for (let i = 1; i < p.length; i++) y = this.mul(y, x) ^ (p[i] ?? 0);
    return y;
  }
}

function generator(gf: Field, nsym: number): number[] {
  let g = [1];
  for (let i = 0; i < nsym; i++) g = gf.times(g, [1, gf.alpha(i)]);
  return g;
}

/** `data` followed by `nsym` parity symbols */
export function rsEncode(gf: Field, data: number[], nsym: number): number[] {
  if (data.length + nsym > gf.size - 1) throw new Error('rs: too long for the field');
  const g = generator(gf, nsym);
  const out = [...data, ...new Array<number>(nsym).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const c = out[i] ?? 0;
    if (c !== 0) for (let j = 1; j < g.length; j++) out[i + j] = (out[i + j] ?? 0) ^ gf.mul(g[j] ?? 0, c);
  }
  return [...data, ...out.slice(data.length)];
}

const syndromes = (gf: Field, msg: number[], nsym: number): number[] => [
  0,
  ...Array.from({ length: nsym }, (_, i) => gf.evaluate(msg, gf.alpha(i))),
];

function errataLocator(gf: Field, positions: number[]): number[] {
  let loc = [1];
  for (const p of positions) loc = gf.times(loc, gf.add([1], [gf.alpha(p), 0]));
  return loc;
}

function errorEvaluator(gf: Field, synd: number[], loc: number[], nsym: number): number[] {
  const prod = gf.times(synd, loc);
  return prod.slice(prod.length - (nsym + 1));
}

function correctErrata(gf: Field, msg: number[], synd: number[], pos: number[]): number[] {
  const coefPos = pos.map((p) => msg.length - 1 - p);
  const loc = errataLocator(gf, coefPos);
  const ev = errorEvaluator(gf, [...synd].reverse(), loc, loc.length - 1).reverse();
  const X = coefPos.map((p) => gf.alpha(p));
  const E = new Array<number>(msg.length).fill(0);
  for (const [i, Xi] of X.entries()) {
    const XiInv = gf.inv(Xi);
    let prime = 1;
    for (const [j, Xj] of X.entries()) if (j !== i) prime = gf.mul(prime, 1 ^ gf.mul(XiInv, Xj));
    if (prime === 0) throw new Error('rs: cannot mend');
    const y = gf.mul(Xi, gf.evaluate([...ev].reverse(), XiInv));
    E[pos[i] ?? 0] = gf.div(y, prime);
  }
  return gf.add(msg, E);
}

function errorLocator(gf: Field, synd: number[], nsym: number, eraseCount: number): number[] {
  let errLoc = [1];
  let oldLoc = [1];
  const shift = synd.length > nsym ? synd.length - nsym : 0;
  for (let i = 0; i < nsym - eraseCount; i++) {
    const K = i + shift;
    let delta = synd[K] ?? 0;
    for (let j = 1; j < errLoc.length; j++) delta ^= gf.mul(errLoc[errLoc.length - 1 - j] ?? 0, synd[K - j] ?? 0);
    oldLoc = [...oldLoc, 0];
    if (delta !== 0) {
      if (oldLoc.length > errLoc.length) {
        const newLoc = gf.scale(oldLoc, delta);
        oldLoc = gf.scale(errLoc, gf.inv(delta));
        errLoc = newLoc;
      }
      errLoc = gf.add(errLoc, gf.scale(oldLoc, delta));
    }
  }
  while (errLoc.length && errLoc[0] === 0) errLoc.shift();
  const errs = errLoc.length - 1;
  if (errs * 2 + eraseCount > nsym) throw new Error('rs: too many errors');
  return errLoc;
}

function findErrors(gf: Field, errLoc: number[], n: number): number[] {
  const errs = errLoc.length - 1;
  const pos: number[] = [];
  for (let i = 0; i < n; i++) if (gf.evaluate(errLoc, gf.alpha(i)) === 0) pos.push(n - 1 - i);
  if (pos.length !== errs) throw new Error('rs: could not find the errors');
  return pos;
}

function forneySyndromes(gf: Field, synd: number[], pos: number[], n: number): number[] {
  const out = synd.slice(1);
  for (const p of pos.map((q) => n - 1 - q)) {
    const x = gf.alpha(p);
    for (let j = 0; j < out.length - 1; j++) out[j] = gf.mul(out[j] ?? 0, x) ^ (out[j + 1] ?? 0);
  }
  return out;
}

/** The data of a received word, mended, or null when it cannot be: `erasures` are known-doubtful positions. */
export function rsDecode(gf: Field, word: number[], nsym: number, erasures: number[] = []): number[] | null {
  try {
    if (erasures.length > nsym) return null;
    let msg = word.map((c, i) => (erasures.includes(i) ? 0 : c));
    let synd = syndromes(gf, msg, nsym);
    if (Math.max(...synd) === 0) return msg.slice(0, msg.length - nsym);
    const fsynd = forneySyndromes(gf, synd, erasures, msg.length);
    const errLoc = errorLocator(gf, fsynd, nsym, erasures.length);
    const errPos = findErrors(gf, [...errLoc].reverse(), msg.length);
    msg = correctErrata(gf, msg, synd, [...erasures, ...errPos]);
    synd = syndromes(gf, msg, nsym);
    if (Math.max(...synd) > 0) return null;
    return msg.slice(0, msg.length - nsym);
  } catch {
    // quiet: a word with more errors than the code can mend is not one; the caller hears nothing
    return null;
  }
}
