// Invariant: every release-please version annotation under src/ holds the
// version in package.json, and every other file release-please bumps agrees
// and is registered in its extra-files.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkReleaseFiles, versionSyncTest } from '@chrischall/mcp-utils/test';
import { VERSION } from '../src/version.js';

const ROOT = join(import.meta.dirname, '..');

describe('version sync', () => {
  it('every annotated src line matches package.json', () => {
    const mismatches = versionSyncTest({ srcDir: join(ROOT, 'src'), pkgPath: join(ROOT, 'package.json') });
    expect(mismatches, mismatches.join('\n')).toEqual([]);
  });

  it('the version the server reports is the package version', () => {
    expect(VERSION).toBe(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
  });

  it('every release-please extra-file carries the package version and is registered', () => {
    expect(checkReleaseFiles({ root: ROOT, versionFiles: ['src/version.ts'] })).toEqual([]);
  });
});
