// WAV (spec 24): encoding with TPDF dither, and parsing for round-trip tests.
import { at, rng } from './math.ts';

export type Bits = 16 | 24 | 32;

export function encodeWav(
  channels: readonly ArrayLike<number>[],
  sampleRate: number,
  bits: Bits,
  opts: { dither?: boolean } = {},
): { buffer: ArrayBuffer; clipped: number } {
  const count = channels.length;
  const frames = at(channels, 0).length;
  const float = bits === 32;
  const bytes = bits / 8;
  const block = count * bytes;
  const buf = new ArrayBuffer(44 + frames * block);
  const v = new DataView(buf);
  const str = (pos: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(pos + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + frames * block, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, float ? 3 : 1, true);
  v.setUint16(22, count, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * block, true);
  v.setUint16(32, block, true);
  v.setUint16(34, bits, true);
  str(36, 'data');
  v.setUint32(40, frames * block, true);
  let clipped = 0;
  const max = 2 ** (bits - 1) - 1;
  const rnd = rng('dither');
  const dither = opts.dither !== false && !float;
  let o = 44;
  for (let n = 0; n < frames; n++) {
    for (const ch of channels) {
      const x = ch[n] ?? 0;
      if (float) {
        v.setFloat32(o, x, true);
        o += 4;
        continue;
      }
      let q = Math.round(x * max + (dither ? rnd() - rnd() : 0));
      if (q > max) {
        q = max;
        clipped++;
      } else if (q < -max - 1) {
        q = -max - 1;
        clipped++;
      }
      if (bits === 16) v.setInt16(o, q, true);
      else {
        v.setUint8(o, q & 255);
        v.setUint8(o + 1, (q >> 8) & 255);
        v.setUint8(o + 2, (q >> 16) & 255);
      }
      o += bytes;
    }
  }
  return { buffer: buf, clipped };
}

export interface WavFormat {
  format: number;
  channels: number;
  sampleRate: number;
  byteRate: number;
  blockAlign: number;
  bits: number;
}

export interface ParsedWav extends WavFormat {
  frames: number;
  channelData: Float64Array[];
  riffSize: number;
  dataSize: number;
}

export function parseWav(buffer: ArrayBuffer): ParsedWav {
  const v = new DataView(buffer);
  const str = (pos: number, n: number): string => String.fromCharCode(...new Uint8Array(buffer, pos, n));
  if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') throw new Error('not a WAV file');
  let o = 12;
  let fmt: WavFormat | null = null;
  let data: { offset: number; size: number } | null = null;
  while (o + 8 <= buffer.byteLength) {
    const id = str(o, 4);
    const size = v.getUint32(o + 4, true);
    if (id === 'fmt ')
      fmt = {
        format: v.getUint16(o + 8, true),
        channels: v.getUint16(o + 10, true),
        sampleRate: v.getUint32(o + 12, true),
        byteRate: v.getUint32(o + 16, true),
        blockAlign: v.getUint16(o + 20, true),
        bits: v.getUint16(o + 22, true),
      };
    if (id === 'data') data = { offset: o + 8, size };
    o += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('WAV file has no fmt or data chunk');
  const f = fmt;
  const frames = data.size / f.blockAlign;
  const channelData = Array.from({ length: f.channels }, () => new Float64Array(frames));
  const bytes = f.bits / 8;
  const max = 2 ** (f.bits - 1);
  for (let n = 0; n < frames; n++)
    channelData.forEach((ch, c) => {
      const p = (data?.offset ?? 0) + n * f.blockAlign + c * bytes;
      if (f.format === 3) ch[n] = v.getFloat32(p, true);
      else if (f.bits === 16) ch[n] = v.getInt16(p, true) / (max - 1);
      else {
        let q = v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getUint8(p + 2) << 16);
        if (q & 0x800000) q -= 0x1000000;
        ch[n] = q / (max - 1);
      }
    });
  return { ...f, frames, channelData, riffSize: v.getUint32(4, true), dataSize: data.size };
}
