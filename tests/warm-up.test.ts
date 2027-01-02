import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { WARM_UPS } from '../src/studio/warm-up.ts';

test('the longest warm-up is one both phones take', () => {
  const most = Math.max(...WARM_UPS);
  const read = (f: string): string => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  for (const f of ['ios/App/App/Sit.swift', 'android/app/src/main/java/com/healtoletgo/bellsilence/Sit.java']) {
    const cap = Number(/"lead", 0, (\d+)\)/.exec(read(f))?.[1]);
    assert.ok(cap > most, `${f} takes a lead up to ${cap} s, and a warm-up can be ${most} s`);
  }
});
