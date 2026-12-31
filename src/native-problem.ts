// A failure the shell could not give a call, as both plugins send it (`problem`).
import { Said } from './errors.ts';

/** A failure no call waits for: what was being done, its words, the native stack, whether the app itself broke, and what the person can do. */
export interface Problem {
  doing: string;
  error: string;
  trace?: string;
  internal?: boolean;
  say?: string;
  /** nothing the person was doing: a note in the messages log, with no card */
  quiet?: boolean;
}
/** A problem from the shell as the error a card is made of. */
export const problemError = ({ error, trace, internal, say }: Problem): Error => {
  const e = new Error(error);
  Object.assign(e, { data: { trace }, ...(internal ? { code: 'internal' } : {}) });
  return say ? new Said(say, { cause: e }) : e;
};
