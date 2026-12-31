// The lock screen's scene: the practice's first. A person's own picture is never sent there (lock
// screens are seen by others): hills instead. Darkness stays dark.
import type { Choice, Layout } from '../score/index.ts';
import { type SceneSpec, sceneOf } from './scene.ts';

/** `before`: what shows in a practice that names no scene. */
export function lockScene(L: Layout, before: Choice | undefined): SceneSpec {
  const first = L.events.find((e) => e.kind === 'image')?.choice ?? before;
  const spec = first && typeof first === 'object' ? sceneOf(first) : null;
  if (!spec) return { draw: 'drawn', name: 'hills' };
  return spec.draw === 'picture' ? { draw: 'drawn', name: 'hills' } : spec;
}
