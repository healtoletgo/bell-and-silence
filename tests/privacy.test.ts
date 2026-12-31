import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Apple's "required reason" APIs, by the name each has in a privacy manifest
const NAMED: [string, RegExp][] = [
  ['UserDefaults', /\bUserDefaults\b/],
  ['SystemBootTime', /\bsystemUptime\b|\bmach_absolute_time\b/],
  [
    'FileTimestamp',
    /\b(?:creationDate|modificationDate|contentModificationDate|fileModificationDate|attributesOfItem|f?stat)(?:Key)?\b/,
  ],
  ['DiskSpace', /\bvolumeAvailableCapacity|\bsystemFreeSize\b|\bstatv?fs\b/],
  ['ActiveKeyboards', /\bactiveInputModes\b/],
];
const swift = (dir: string): string =>
  readdirSync(`ios/App/${dir}`)
    .filter((f) => f.endsWith('.swift'))
    .map((f) => readFileSync(`ios/App/${dir}/${f}`, 'utf8'))
    .join('\n');

for (const part of ['App', 'Session'])
  test(`Apple is told of each API that ${part} must give a reason for, and of no other`, () => {
    const code = swift(part) + swift('Shared');
    const told = readFileSync(`ios/App/${part}/PrivacyInfo.xcprivacy`, 'utf8');
    for (const [name, use] of NAMED)
      assert.equal(told.includes(`NSPrivacyAccessedAPICategory${name}<`), use.test(code), `${part}: ${name}`);
  });
