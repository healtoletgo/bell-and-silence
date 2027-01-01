// The small QR reader the website loads only when its camera is opened in a browser with none of its
// own (scan.ts): jsQR, by Cosmo Wolfe, under the Apache License 2.0 (LICENSES.md).
import jsQR from 'jsqr';

type Decode = (d: Uint8ClampedArray, w: number, h: number, o: object) => { data: string } | null;
// bundled for a page, the function is the default; in Node (the tests), it is one deeper
const decode = ((jsQR as unknown as { default?: Decode }).default ?? jsQR) as unknown as Decode;

/** A picture at half the size, or softened by a pixel. Our code's modules stand a little apart;
 * made coarser they run together, which the reader takes far better when the code is seen at a slant. */
function coarser(p: Uint8ClampedArray, w: number, h: number, half: boolean): [Uint8ClampedArray, number, number] {
  const step = half ? 2 : 1;
  const [wide, high] = [Math.floor(w / step), Math.floor(h / step)];
  const out = new Uint8ClampedArray(wide * high * 4).fill(255);
  const from = half ? 0 : -1;
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let n = 0;
        for (let j = from; j < 2; j++)
          for (let i = from; i < 2; i++) {
            const [u, v] = [x * step + i, y * step + j];
            if (u < 0 || v < 0 || u >= w || v >= h) continue;
            sum += p[(v * w + u) * 4 + c] ?? 0;
            n++;
          }
        out[(y * wide + x) * 4 + c] = sum / n;
      }
  return [out, wide, high];
}

/** The text of the QR code in a picture (RGBA, as a canvas gives it), or null. */
export default (data: Uint8ClampedArray, width: number, height: number): string | null => {
  const read = (p: Uint8ClampedArray, w: number, h: number): string | null =>
    decode(p, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null;
  // as it is; then coarser, each only when the one before finds nothing
  return (
    read(data, width, height) ??
    read(...coarser(data, width, height, true)) ??
    read(...coarser(data, width, height, false))
  );
};
