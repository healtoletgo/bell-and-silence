import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const source = new URL('src/phylomorph-spike/', root);
const output = new URL('docs/phylomorph-lab/', root);

interface Block {
  off: number;
  type: string;
  shape: number[];
}

const binary = Buffer.from(await readFile(new URL('docs/human-form/body.b64.txt', root), 'utf8'), 'base64');
const headerSize = binary.readUInt32LE(0);
const dataStart = 4 + headerSize;
const header: {
  [key: string]: unknown;
  pos_lo: number[];
  pos_hi: number[];
  nbody: number;
  nbodytri: number;
  bones: string[];
  breath: { scale: number[] };
  vectors: string[];
  K: number;
  KC: number;
  face_delta_scale: number;
  clothes: { height_scale: number; garments: { v: [number, number]; t: [number, number] }[] };
} = JSON.parse(binary.toString('utf8', 4, dataStart));
const sizes: Record<string, number> = { uint16: 2, int16: 2, float16: 2, uint8: 1, float32: 4 };

function block(key: string): { bytes: Buffer; type: string; count: number } {
  const { off, shape, type } = header[key] as Block;
  const width = sizes[type] ?? 0;
  if (!width) throw new Error(`Unknown body block type ${type}`);
  const count = shape.reduce((a, b) => a * b, 1);
  return { bytes: binary.subarray(dataStart + off, dataStart + off + width * count), type, count };
}

function values(key: string): Float32Array {
  const { bytes, type, count } = block(key);
  return Float32Array.from({ length: count }, (_, i) => {
    if (type === 'float32') return bytes.readFloatLE(i * 4);
    if (type === 'int16') return bytes.readInt16LE(i * 2);
    const x = bytes.readUInt16LE(i * 2);
    if (type !== 'float16') return x;
    const magnitude = x & 1023;
    const exponent = (x >> 10) & 31;
    return (x & 32768 ? -1 : 1) * (exponent ? (1 + magnitude / 1024) * 2 ** (exponent - 15) : magnitude * 2 ** -24);
  });
}

const weight = (name: string): number => {
  if (!name.endsWith(':average:average')) return 0;
  const [, sex, age] = name.split(':');
  return (sex === 'female' ? 0.35 : 0.65) * (age === 'old' ? 5 / 65 : 60 / 65);
};
const weights = header.vectors.map(weight);
function mixRows(key: string, columns: number, amounts: readonly number[]): Float32Array {
  const sourceValues = values(key);
  const out = new Float32Array(columns);
  for (const [row, amount] of amounts.entries()) {
    if (!amount) continue;
    for (let col = 0; col < columns; col++)
      out[col] = (out[col] ?? 0) + amount * (sourceValues[row * columns + col] ?? 0);
  }
  return out;
}
const base = values('pos').map((q, i) => {
  const lo = header.pos_lo[i % 3] ?? 0;
  return lo + (q / 65535) * ((header.pos_hi[i % 3] ?? 0) - lo);
});
const half = values('half');
const mirror = values('mirror');
const valuesBasisScale = values('basis_scale');
const coefficients = mixRows('coef', header.K, weights).map((c, i) => c * (valuesBasisScale[i] ?? 0));
const displacement = mixRows('basis', half.length * 3, Array.from(coefficients));
function addPair(i: number, j: number, q: number, delta: Float32Array): void {
  for (let axis = 0; axis < 3; axis++) {
    const d = delta[q * 3 + axis] ?? 0;
    base[i * 3 + axis] = (base[i * 3 + axis] ?? 0) + d;
    if (i !== j) base[j * 3 + axis] = (base[j * 3 + axis] ?? 0) + (axis === 0 ? -d : d);
  }
}
for (const [i, v] of half.entries()) addPair(v, mirror[v] ?? v, i, displacement);
const faceVertices = values('face_v');
const faceHalf = values('face_half');
const faceMirror = values('face_mirror');
const faceScale = values('face_basis_scale');
const faceCoefficients = mixRows('face_coef', header.KC, weights).map((c, i) => c * (faceScale[i] ?? 0));
const faceDelta = values('face_delta');
const face = mixRows('face_basis', faceHalf.length * 3, Array.from(faceCoefficients)).map(
  (x, i) => x + (faceDelta[i] ?? 0) * header.face_delta_scale,
);
for (const [i, q] of faceHalf.entries()) {
  const v = faceVertices[q] ?? 0;
  addPair(v, faceVertices[faceMirror[q] ?? q] ?? v, i, face);
}
const joints = values('joints');
const jointDelta = mixRows('joint_deltas', joints.length, weights);
const rest = joints.map((joint, i) => joint + (jointDelta[i] ?? 0));
const encode = (data: Float32Array): string =>
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');
const asset: Record<string, unknown> = {
  pos: encode(base),
  joints: encode(rest),
  vertices: header.nbody,
  triangles: header.nbodytri,
  bones: header.bones,
  breathScale: header.breath.scale,
  clothScale: header.clothes.height_scale,
  garments: header.clothes.garments,
};
for (const key of ['tri', 'clothes_v', 'clothes_t', 'clothes_height', 'breath_i', 'breath_v']) {
  asset[key] = block(key).bytes.toString('base64');
}
const packedBones: {
  positions: string;
  indices: string;
  quant: { lo: number[]; hi: number[] };
  bones: { at: Record<string, { joint: string; v: [number, number]; t: [number, number] }> }[];
} = JSON.parse(await readFile(new URL('docs/human-form/bones.json', root), 'utf8'));
asset['skeleton'] = packedBones;

const result = await build({
  entryPoints: [fileURLToPath(new URL('explorer.ts', source))],
  define: { BODY_ASSET: JSON.stringify(asset) },
  bundle: true,
  format: 'iife',
  target: 'es2022',
  write: false,
  legalComments: 'none',
  minifyWhitespace: true,
});
const bundle = result.outputFiles[0]?.text;
if (!bundle) throw new Error('No explorer bundle was produced.');
const shell = await readFile(new URL('page.html', source), 'utf8');
const marker = '<!-- SPIKE SCRIPT -->';
if (!shell.includes(marker)) throw new Error('The explorer shell is missing its script marker.');
await mkdir(output, { recursive: true });
await writeFile(
  new URL('explorer.html', output),
  shell.replace(marker, () => `<script>${bundle.replaceAll('</script', '<\\/script')}</script>`),
);
process.stdout.write('Built docs/phylomorph-lab/explorer.html\n');
