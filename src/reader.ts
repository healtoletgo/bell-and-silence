// The small QR reader the website loads only when its camera is opened in a browser with none of its
// own (scan.ts): jsQR, by Cosmo Wolfe, under the Apache License 2.0 (LICENSES.md).
import jsQR from 'jsqr';

type Decode = (d: Uint8ClampedArray, w: number, h: number, o: object) => { data: string } | null;
// bundled for a page, the function is the default; in Node (the tests), it is one deeper
const decode = ((jsQR as unknown as { default?: Decode }).default ?? jsQR) as unknown as Decode;

/** A picture made coarser: every `step`th pixel, each the mean of those from `lo` to `hi` around it.
 * Our code's modules stand a little apart; coarser, they run together, which the reader takes far
 * better when the code is seen at a slant. */
function coarser(
  p: Uint8ClampedArray,
  w: number,
  h: number,
  [step, lo, hi]: readonly [number, number, number],
): [Uint8ClampedArray, number, number] {
  const [wide, high] = [Math.floor(w / step), Math.floor(h / step)];
  const out = new Uint8ClampedArray(wide * high * 4).fill(255);
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let n = 0;
        for (let v = Math.max(0, y * step + lo); v <= Math.min(h - 1, y * step + hi); v++)
          for (let u = Math.max(0, x * step + lo); u <= Math.min(w - 1, x * step + hi); u++) {
            sum += p[(v * w + u) * 4 + c] ?? 0;
            n++;
          }
        out[(y * wide + x) * 4 + c] = sum / n;
      }
  return [out, wide, high];
}
/** The ways tried, in turn: half the size, softened by a pixel and by two, a third of the size. */
const PASSES = [
  [2, 0, 1],
  [1, -1, 1],
  [1, -2, 2],
  [3, 0, 2],
] as const;

/** The text of the QR code in a picture (RGBA, as a canvas gives it), or null. */
export default (data: Uint8ClampedArray, width: number, height: number): string | null => {
  const read = (p: Uint8ClampedArray, w: number, h: number): string | null =>
    decode(p, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null;
  // as it is; then coarser, each only when the ones before find nothing
  let text = read(data, width, height);
  for (const pass of PASSES) text ??= read(...coarser(data, width, height, pass));
  return text;
};
