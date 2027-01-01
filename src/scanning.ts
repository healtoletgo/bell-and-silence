// scanning: the website's reading of a code, as states; the camera, the reader and the clock are given
// to it (studio/scan.ts), so that it can be tried with none. The camera is let go however it ends.

/** 'looking'; 'not-ours' (a code that is not another device's: still looking); 'read'; 'refused' (the
 * camera was not allowed); 'no-camera'; 'failed' (why is in the messages log). */
export type Scan = 'looking' | 'not-ours' | 'read' | 'refused' | 'no-camera' | 'failed';

export interface Camera<S extends { getTracks(): { stop(): void }[] }> {
  open(): Promise<S>;
  /** show the stream, and answer what reads a code from it */
  show(stream: S): Promise<() => Promise<string | null>>;
  hide(): void;
  /** whether the text is another device's code, which is then taken */
  take(text: string): boolean;
  /** call `f` soon; answers what stops that */
  wait(f: () => void): () => void;
  note(doing: string, err: unknown): void;
}

const NAMES: Record<string, Scan> = {
  NotAllowedError: 'refused',
  SecurityError: 'refused',
  NotFoundError: 'no-camera',
  OverconstrainedError: 'no-camera',
};
/** Frames unreadable in a row before it is given up. */
const FAILS = 25;

export function looking<S extends { getTracks(): { stop(): void }[] }>(
  camera: Camera<S>,
  say: (s: Scan, why?: unknown) => void,
): () => void {
  let over = false;
  let stream: S | null = null;
  let stopWaiting: () => void = () => undefined;
  const end = (): void => {
    over = true;
    stopWaiting();
    for (const t of stream?.getTracks() ?? []) t.stop();
    stream = null;
    camera.hide();
  };
  const failed = (err: unknown): void => {
    camera.note('read a code with the camera', err);
    if (over) return;
    end();
    say(NAMES[(err as { name?: string }).name ?? ''] ?? 'failed', err);
  };
  const run = async (): Promise<void> => {
    const opened = await camera.open();
    // stopped while the person was being asked: let go at once
    if (over) {
      for (const t of opened.getTracks()) t.stop();
      return;
    }
    stream = opened;
    const read = await camera.show(opened);
    let fails = 0;
    let told: Scan = 'looking';
    const frame = async (): Promise<void> => {
      if (over) return;
      let text: string | null = null;
      try {
        text = await read();
        fails = 0;
      } catch (err) {
        // one frame that cannot be read (the video not yet ready) is not the end
        if (++fails >= FAILS) return failed(err);
        camera.note('read a picture from the camera', err);
      }
      if (over) return;
      if (text !== null) {
        if (camera.take(text)) {
          end();
          say('read');
          return;
        }
        if (told !== 'not-ours') {
          told = 'not-ours';
          say(told);
        }
      }
      stopWaiting = camera.wait(() => {
        frame().catch(failed);
      });
    };
    await frame();
  };
  say('looking');
  run().catch(failed);
  return end;
}
