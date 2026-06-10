import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdir, rm, writeFile, readFile } from 'fs/promises';
import { createHash } from 'crypto';
import { join } from 'path';
import { tmpdir } from 'os';
import { transform, diff, computeUnifiedDiff } from './transformer.js';
import { backupFiles, listBackups } from './backup.js';
import { rollback } from './rollback.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

let tmpDir: string;

beforeEach(async () => {
  tmpDir = join(tmpdir(), `genesis-ast-test-${Date.now()}`);
  await mkdir(tmpDir, { recursive: true });
});

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

async function writeTs(name: string, content: string): Promise<string> {
  const filePath = join(tmpDir, name);
  await mkdir(join(tmpDir, 'src'), { recursive: true });
  const fullPath = name.startsWith('src/') ? join(tmpDir, name) : filePath;
  await mkdir(join(fullPath, '..'), { recursive: true });
  await writeFile(fullPath, content, 'utf-8');
  return fullPath;
}

const ORIGINAL_TS = `import { foo } from './foo.js';

export function greet(name: string): string {
  console.log('hello', name);
  return \`Hello, \${name}\`;
}
`;

const AFTER_TS = `import { foo } from './foo.js';

export function greet(name: string): string {
  return \`Hello, \${name}\`;
}
`;

// ─── computeUnifiedDiff ───────────────────────────────────────────────────────

describe('computeUnifiedDiff', () => {
  test('returns empty string for identical content', () => {
    const result = computeUnifiedDiff('hello\nworld\n', 'hello\nworld\n', 'test.ts');
    expect(result).toBe('');
  });

  test('includes --- and +++ headers', () => {
    const result = computeUnifiedDiff('line1\n', 'line2\n', 'src/foo.ts');
    expect(result).toContain('--- a/src/foo.ts');
    expect(result).toContain('+++ b/src/foo.ts');
  });

  test('marks removed lines with - and added with +', () => {
    const result = computeUnifiedDiff('old\n', 'new\n', 'foo.ts');
    expect(result).toContain('-old');
    expect(result).toContain('+new');
  });

  test('includes @@ hunk header', () => {
    const result = computeUnifiedDiff('a\nb\n', 'a\nc\n', 'foo.ts');
    expect(result).toContain('@@');
  });

  test('context lines appear with leading space', () => {
    const orig = 'a\nb\nc\nd\ne\n';
    const next = 'a\nb\nX\nd\ne\n';
    const result = computeUnifiedDiff(orig, next, 'foo.ts');
    expect(result).toContain(' a');
    expect(result).toContain('-c');
    expect(result).toContain('+X');
  });
});

// ─── backupFiles ─────────────────────────────────────────────────────────────

describe('backupFiles', () => {
  test('creates backup directory under .genesis/backup/<timestamp>/', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const backupDir = await backupFiles([filePath], tmpDir);

    expect(backupDir).toContain('.genesis');
    expect(backupDir).toContain('backup');
    const content = await readFile(join(backupDir, 'src/index.ts'), 'utf-8');
    expect(content).toBe(ORIGINAL_TS);
  });

  test('preserves relative directory structure in backup', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const backupDir = await backupFiles([filePath], tmpDir);

    const backupFile = join(backupDir, 'src/index.ts');
    const content = await readFile(backupFile, 'utf-8');
    expect(sha256(content)).toBe(sha256(ORIGINAL_TS));
  });

  test('backup content is byte-for-byte identical to original', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);
    const origHash = sha256(ORIGINAL_TS);

    const backupDir = await backupFiles([filePath], tmpDir);

    const backed = await readFile(join(backupDir, 'src/index.ts'), 'utf-8');
    expect(sha256(backed)).toBe(origHash);
  });

  test('listBackups returns newest-first order', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const b1 = await backupFiles([filePath], tmpDir);
    await new Promise((r) => setTimeout(r, 10)); // ensure distinct timestamps
    const b2 = await backupFiles([filePath], tmpDir);

    const list = await listBackups(tmpDir);
    expect(list[0]).toBe(b2);
    expect(list[1]).toBe(b1);
  });

  test('listBackups returns empty array when no backups exist', async () => {
    const list = await listBackups(tmpDir);
    expect(list).toEqual([]);
  });
});

// ─── transform ────────────────────────────────────────────────────────────────

describe('transform', () => {
  test('mutates the file on disk', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    await transform(
      filePath,
      (sf) => {
        for (const stmt of sf.getStatements()) {
          if (stmt.getText().includes("console.log('hello'")) {
            stmt.remove();
          }
        }
      },
      { skipBackup: true, projectRoot: tmpDir },
    );

    const result = await readFile(filePath, 'utf-8');
    expect(result).not.toContain('console.log');
  });

  test('creates a backup directory when skipBackup is not set', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const result = await transform(
      filePath,
      (sf) => {
        sf.getStatements()
          .filter((s) => s.getText().includes('console.log'))
          .forEach((s) => s.remove());
      },
      { projectRoot: tmpDir },
    );

    expect(result.backupDir).not.toBeNull();
    expect(result.backupDir).toContain('.genesis');
    expect(result.backupDir).toContain('backup');
    const backed = await readFile(join(result.backupDir!, 'src/index.ts'), 'utf-8');
    expect(sha256(backed)).toBe(sha256(ORIGINAL_TS));
  });

  test('returns a non-empty diff when content changes', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const result = await transform(
      filePath,
      (sf) => {
        sf.getStatements()
          .filter((s) => s.getText().includes('console.log'))
          .forEach((s) => s.remove());
      },
      { skipBackup: true, projectRoot: tmpDir },
    );

    expect(result.diff).toContain('--- a/');
    expect(result.diff).toContain('+++ b/');
  });

  test('returns empty diff when mutation is a no-op', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const result = await transform(filePath, () => {}, {
      skipBackup: true,
      projectRoot: tmpDir,
    });

    expect(result.diff).toBe('');
  });
});

// ─── diff (dry-run, no write) ─────────────────────────────────────────────────

describe('diff', () => {
  test('returns diff string without modifying the file', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);
    const origHash = sha256(ORIGINAL_TS);

    const diffStr = await diff(filePath, (sf) => {
      sf.getStatements()
        .filter((s) => s.getText().includes('console.log'))
        .forEach((s) => s.remove());
    });

    // File unchanged
    const afterContent = await readFile(filePath, 'utf-8');
    expect(sha256(afterContent)).toBe(origHash);

    // But diff shows the change
    expect(diffStr).toContain('-');
    expect(diffStr).toContain('@@');
  });

  test('returns empty string when mutation is no-op', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    const diffStr = await diff(filePath, () => {});

    expect(diffStr).toBe('');
  });
});

// ─── rollback ────────────────────────────────────────────────────────────────

describe('rollback', () => {
  test('restores original file bytes from most recent backup (hash match)', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);
    const origHash = sha256(ORIGINAL_TS);

    // Create backup then mutate
    await backupFiles([filePath], tmpDir);
    await writeFile(filePath, AFTER_TS, 'utf-8');
    expect(sha256(await readFile(filePath, 'utf-8'))).not.toBe(origHash);

    // Rollback
    const usedBackup = await rollback(tmpDir);
    expect(usedBackup).not.toBeNull();

    const restoredContent = await readFile(filePath, 'utf-8');
    expect(sha256(restoredContent)).toBe(origHash);
  });

  test('returns null when no backups exist', async () => {
    const result = await rollback(tmpDir);
    expect(result).toBeNull();
  });

  test('uses the most recent backup when multiple exist', async () => {
    const filePath = await writeTs('src/index.ts', ORIGINAL_TS);

    // First backup — original content
    await backupFiles([filePath], tmpDir);
    await new Promise((r) => setTimeout(r, 15));

    // Mutate and backup again
    const mutated = '// mutated\n' + ORIGINAL_TS;
    await writeFile(filePath, mutated, 'utf-8');
    await backupFiles([filePath], tmpDir);

    // Write something different
    await writeFile(filePath, '// broken\n', 'utf-8');

    // Rollback should restore the mutated version (most recent backup)
    await rollback(tmpDir);
    const content = await readFile(filePath, 'utf-8');
    expect(content).toBe(mutated);
  });
});
