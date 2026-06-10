import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdir, rm, writeFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { GenesisCache, openCache } from './db.js';
import type { RunRow, ViolationRow } from './db.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

let tmpDir: string;
let cache: GenesisCache;

beforeEach(async () => {
  tmpDir = join(tmpdir(), `genesis-cache-test-${Date.now()}`);
  await mkdir(tmpDir, { recursive: true });
  cache = openCache(tmpDir);
});

afterEach(async () => {
  cache.close();
  await rm(tmpDir, { recursive: true, force: true });
});

function makeRun(id: string, score: number = 100): RunRow {
  return {
    id,
    projectRoot: tmpDir,
    timestamp: new Date().toISOString(),
    score,
    violationCount: 0,
  };
}

function makeViolation(id: string, runId: string, filePath = 'src/index.ts'): ViolationRow {
  return {
    id,
    runId,
    ruleId: 'ARCH-001',
    severity: 'error',
    filePath,
    line: 10,
    message: 'Missing chassislibs dependency',
  };
}

// ─── Runs ─────────────────────────────────────────────────────────────────────

describe('saveRun / getLastRun', () => {
  test('getLastRun returns undefined when no runs exist', () => {
    const result = cache.getLastRun(tmpDir);
    expect(result).toBeUndefined();
  });

  test('saves and retrieves a run', () => {
    const run = makeRun('run-1', 85);
    cache.saveRun(run);

    const result = cache.getLastRun(tmpDir);
    expect(result).toBeDefined();
    expect(result!.id).toBe('run-1');
    expect(result!.score).toBe(85);
  });

  test('getLastRun returns the most recent run by timestamp', async () => {
    const run1: RunRow = { ...makeRun('run-1', 70), timestamp: '2026-01-01T10:00:00.000Z' };
    const run2: RunRow = { ...makeRun('run-2', 90), timestamp: '2026-01-02T10:00:00.000Z' };

    cache.saveRun(run1);
    cache.saveRun(run2);

    const result = cache.getLastRun(tmpDir);
    expect(result!.id).toBe('run-2');
    expect(result!.score).toBe(90);
  });

  test('saveRun is idempotent (INSERT OR REPLACE)', () => {
    const run = makeRun('run-1', 50);
    cache.saveRun(run);
    cache.saveRun({ ...run, score: 95 });

    const result = cache.getLastRun(tmpDir);
    expect(result!.score).toBe(95);
  });

  test('getLastRun scopes to projectRoot', () => {
    cache.saveRun({ ...makeRun('run-1'), projectRoot: '/other/project' });
    const result = cache.getLastRun(tmpDir);
    expect(result).toBeUndefined();
  });
});

// ─── Violations ───────────────────────────────────────────────────────────────

describe('saveViolations / getViolations', () => {
  test('returns empty array for unknown runId', () => {
    const result = cache.getViolations('nonexistent');
    expect(result).toEqual([]);
  });

  test('saves and retrieves violations for a run', () => {
    cache.saveRun(makeRun('run-1'));
    const v1 = makeViolation('v-1', 'run-1', 'src/a.ts');
    const v2 = makeViolation('v-2', 'run-1', 'src/b.ts');
    cache.saveViolations([v1, v2]);

    const result = cache.getViolations('run-1');
    expect(result).toHaveLength(2);
    expect(result.map((v) => v.id).sort()).toEqual(['v-1', 'v-2']);
  });

  test('violations are scoped to their runId', () => {
    cache.saveRun(makeRun('run-1'));
    cache.saveRun(makeRun('run-2'));
    cache.saveViolations([makeViolation('v-1', 'run-1')]);
    cache.saveViolations([makeViolation('v-2', 'run-2')]);

    expect(cache.getViolations('run-1')).toHaveLength(1);
    expect(cache.getViolations('run-2')).toHaveLength(1);
  });

  test('saveViolations with empty array is a no-op', () => {
    cache.saveRun(makeRun('run-1'));
    cache.saveViolations([]);
    expect(cache.getViolations('run-1')).toHaveLength(0);
  });
});

// ─── File hashes / isFileStale ────────────────────────────────────────────────

describe('upsertFileHash / isFileStale', () => {
  test('isFileStale returns true on first call (no stored hash)', async () => {
    const filePath = join(tmpDir, 'src/index.ts');
    await mkdir(join(tmpDir, 'src'), { recursive: true });
    await writeFile(filePath, 'export const x = 1;\n', 'utf-8');

    const stale = await cache.isFileStale(filePath);
    expect(stale).toBe(true);
  });

  test('isFileStale returns false on second call with unchanged file', async () => {
    const filePath = join(tmpDir, 'src/index.ts');
    await mkdir(join(tmpDir, 'src'), { recursive: true });
    await writeFile(filePath, 'export const x = 1;\n', 'utf-8');

    await cache.isFileStale(filePath); // first call — stores hash
    const stale = await cache.isFileStale(filePath); // second call — unchanged
    expect(stale).toBe(false);
  });

  test('isFileStale returns true after file content changes', async () => {
    const filePath = join(tmpDir, 'src/index.ts');
    await mkdir(join(tmpDir, 'src'), { recursive: true });
    await writeFile(filePath, 'export const x = 1;\n', 'utf-8');

    await cache.isFileStale(filePath); // stores initial hash

    await writeFile(filePath, 'export const x = 2;\n', 'utf-8'); // mutate
    const stale = await cache.isFileStale(filePath);
    expect(stale).toBe(true);
  });

  test('upsertFileHash stores and getFileHash retrieves', () => {
    const filePath = join(tmpDir, 'src/foo.ts');
    const hash = 'abc123def456';
    cache.upsertFileHash(filePath, hash);

    const row = cache.getFileHash(filePath);
    expect(row).toBeDefined();
    expect(row!.hash).toBe(hash);
    expect(row!.filePath).toBe(filePath);
  });

  test('upsertFileHash replaces existing entry', () => {
    const filePath = join(tmpDir, 'src/foo.ts');
    cache.upsertFileHash(filePath, 'hash-v1');
    cache.upsertFileHash(filePath, 'hash-v2');

    const row = cache.getFileHash(filePath);
    expect(row!.hash).toBe('hash-v2');
  });
});

// ─── Disabled rules ───────────────────────────────────────────────────────────

describe('recordDisabledRules / getDisabledRules', () => {
  test('getDisabledRules returns empty array initially', () => {
    const result = cache.getDisabledRules();
    expect(result).toEqual([]);
  });

  test('records and retrieves disabled rules', () => {
    cache.recordDisabledRules([
      { ruleId: 'ARCH-001', reason: 'Disabled pending migration' },
      { ruleId: 'SEC-001', reason: 'Not applicable to library projects' },
    ]);

    const result = cache.getDisabledRules();
    expect(result).toHaveLength(2);
    const ids = result.map((r) => r.ruleId);
    expect(ids).toContain('ARCH-001');
    expect(ids).toContain('SEC-001');
  });

  test('recordDisabledRules replaces existing entry for same ruleId', () => {
    cache.recordDisabledRules([{ ruleId: 'ARCH-001', reason: 'old reason' }]);
    cache.recordDisabledRules([{ ruleId: 'ARCH-001', reason: 'new reason' }]);

    const result = cache.getDisabledRules();
    expect(result).toHaveLength(1);
    expect(result[0]!.reason).toBe('new reason');
  });

  test('each disabled rule row has a disabledAt timestamp', () => {
    cache.recordDisabledRules([{ ruleId: 'ARCH-001', reason: 'test' }]);
    const result = cache.getDisabledRules();
    expect(result[0]!.disabledAt).toBeTruthy();
    expect(() => new Date(result[0]!.disabledAt)).not.toThrow();
  });

  test('recordDisabledRules with empty array is a no-op', () => {
    cache.recordDisabledRules([]);
    expect(cache.getDisabledRules()).toHaveLength(0);
  });
});

// ─── openCache factory ────────────────────────────────────────────────────────

describe('openCache', () => {
  test('creates .genesis/cache.db directory automatically', async () => {
    const freshDir = join(tmpdir(), `genesis-open-cache-${Date.now()}`);
    try {
      await mkdir(freshDir, { recursive: true });
      const c = openCache(freshDir);
      c.close();

      const { existsSync } = await import('fs');
      expect(existsSync(join(freshDir, '.genesis', 'cache.db'))).toBe(true);
    } finally {
      await rm(freshDir, { recursive: true, force: true });
    }
  });

  test('opening the same db twice does not corrupt data', () => {
    const run = makeRun('run-persist');
    cache.saveRun(run);
    cache.close();

    const cache2 = openCache(tmpDir);
    const result = cache2.getLastRun(tmpDir);
    cache2.close();
    cache = openCache(tmpDir); // restore for afterEach

    expect(result!.id).toBe('run-persist');
  });
});
