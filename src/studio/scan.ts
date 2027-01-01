// The website's reading of a code (DESIGN.md, "Devices", "Joining"): the camera opened in the page (the
// back one where there is one), read by the browser's BarcodeDetector where it has one, else by a
// small reader (reader.ts) loaded only now. Told as states: looking, not ours (still looking), read,
// refused, no camera, failed. The camera is always let go: on reading, on failing and on stop.
import { noteError } from '../dom.ts';
import { Said } from '../errors.ts';
import { looking, type Scan } from '../scanning.ts';
import { codeRead } from './devices.ts';

export type { Scan };

/** Where the website keeps the small reader. */
const READER = '/join/reader.js';
type Read = (video: HTMLVideoElement) => Promise<string | null>;
interface Detector {
  detect(from: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorClass = {
  new (o: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

async function reader(): Promise<Read> {
  const Own = (window as Window & { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Own) {
    try {
      if ((await Own.getSupportedFormats()).includes('qr_code')) {
        const d = new Own({ formats: ['qr_code'] });
        return async (video) => (await d.detect(video))[0]?.rawValue ?? null;
      }
    } catch (err) {
      noteError('use this browser’s own code reader (the app’s is used)', err);
    }
  }
  const small = ((await import(READER)) as { default: typeof import('../reader.ts').default }).default;
  const canvas = document.createElement('canvas');
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  if (!paint) throw new Error('this browser gives no canvas to read the camera’s picture with');
  return (video) => {
    // no larger than the reader needs, so that a frame costs little
    const k = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * k);
    canvas.height = Math.round(video.videoHeight * k);
    if (!canvas.width || !canvas.height) return Promise.resolve(null);
    paint.drawImage(video, 0, 0, canvas.width, canvas.height);
    const p = paint.getImageData(0, 0, canvas.width, canvas.height);
    return Promise.resolve(small(p.data, p.width, p.height));
  };
}

/** Open the camera and read another device's code. `video` is the picture the screen shows (put where
 * it likes); `say` hears each state. 'read' comes after codeRead() has taken the code, so joinNow()
 * is already asking. Answers what stops it (Cancel, leaving): the camera is let go. */
export function scanHere(video: HTMLVideoElement, say: (s: Scan, why?: unknown) => void): () => void {
  video.muted = true;
  video.playsInline = true;
  const camera = (): (() => void) =>
    looking(
      {
        open: () => {
          if (!navigator.mediaDevices?.getUserMedia)
            return Promise.reject(new Said('this browser cannot open a camera'));
          return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        },
        show: async (stream) => {
          video.srcObject = stream;
          await video.play();
          const read = await reader();
          return () => read(video);
        },
        hide: () => {
          video.srcObject = null;
        },
        take: codeRead,
        wait: (f) => {
          const t = setTimeout(f, 200);
          return () => clearTimeout(t);
        },
        note: noteError,
      },
      (state, why) => {
        if (state !== 'looking' && state !== 'not-ours') document.removeEventListener('visibilitychange', seen);
        say(state, why);
      },
    );
  // the camera is let go while the page is out of sight, and opened again when it is back
  let stop: (() => void) | null = null;
  const seen = (): void => {
    if (document.visibilityState === 'hidden') {
      stop?.();
      stop = null;
    } else stop ??= camera();
  };
  document.addEventListener('visibilitychange', seen);
  stop = camera();
  return () => {
    document.removeEventListener('visibilitychange', seen);
    stop?.();
    stop = null;
  };
}
