import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, statSync, chmodSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { writeFileForce } from './writable.js';

describe('writeFileForce', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'genesis-writable-test-'));
  });

  afterEach(() => {
    // Ensure files are writable before cleanup (some tests leave them read-only).
    try {
      chmodSync(join(dir, 'target.txt'), 0o644);
    } catch {
      /* might not exist */
    }
    rmSync(dir, { recursive: true, force: true });
  });

  test('creates a new file and parent directories', async () => {
    const target = join(dir, 'nested', 'deep', 'target.txt');
    await writeFileForce(target, 'hello');
    expect(readFileSync(target, 'utf-8')).toBe('hello');
  });

  test('writes Uint8Array content', async () => {
    const target = join(dir, 'target.bin');
    const bytes = new Uint8Array([0, 1, 2, 255]);

    await writeFileForce(target, bytes);

    expect(readFileSync(target)).toEqual(Buffer.from(bytes));
  });

  test('overwrites an existing read-only file (the EPERM repro)', async () => {
    const target = join(dir, 'target.txt');
    writeFileSync(target, 'original');
    chmodSync(target, 0o444); // read-only — same as what Projen does
    expect(statSync(target).mode & 0o200).toBe(0); // sanity: owner-write bit clear

    await writeFileForce(target, 'replaced');

    expect(readFileSync(target, 'utf-8')).toBe('replaced');
  });

  test('restores the original mode after writing', async () => {
    const target = join(dir, 'target.txt');
    writeFileSync(target, 'original');
    chmodSync(target, 0o444);
    const originalMode = statSync(target).mode;

    await writeFileForce(target, 'replaced');

    // On Windows the chmod call might be a no-op (NTFS only tracks the read-
    // only attribute), but on POSIX systems we should see the mode restored.
    const restoredMode = statSync(target).mode;
    expect(restoredMode).toBe(originalMode);
  });

  test('preserves owner-write bit when file was already writable', async () => {
    const target = join(dir, 'target.txt');
    writeFileSync(target, 'original');
    chmodSync(target, 0o644);

    await writeFileForce(target, 'replaced');

    expect(statSync(target).mode & 0o200).not.toBe(0);
    expect(readFileSync(target, 'utf-8')).toBe('replaced');
  });
});
