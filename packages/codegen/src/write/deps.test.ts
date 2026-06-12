import { describe, expect, test } from '@jest/globals';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { ensureGeneratedProjectDependencies } from './deps.js';

describe('ensureGeneratedProjectDependencies', () => {
  test('adds missing generated runtime dependencies with pinned versions', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-deps-'));
    try {
      await writePackageJson(tempDir, {
        name: '@its/generated-service',
        version: '0.0.0',
      });

      const result = await ensureGeneratedProjectDependencies(tempDir);
      const packageJson = await readPackageJson(tempDir);

      expect(result.added).toEqual(['@aws-sdk/client-dynamodb', '@aws-sdk/lib-dynamodb']);
      expect(packageJson.dependencies?.['@aws-sdk/client-dynamodb']).toBe('3.957.0');
      expect(packageJson.dependencies?.['@aws-sdk/lib-dynamodb']).toBe('3.957.0');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('keeps existing dependency versions untouched and remains idempotent', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-deps-'));
    try {
      await writePackageJson(tempDir, {
        name: '@its/generated-service',
        version: '0.0.0',
        dependencies: {
          '@aws-sdk/client-dynamodb': '3.500.0',
          zod: '3.23.8',
        },
      });

      const first = await ensureGeneratedProjectDependencies(tempDir);
      const second = await ensureGeneratedProjectDependencies(tempDir);
      const packageJson = await readPackageJson(tempDir);

      expect(first.added).toEqual(['@aws-sdk/lib-dynamodb']);
      expect(second.added).toHaveLength(0);
      expect(packageJson.dependencies?.['@aws-sdk/client-dynamodb']).toBe('3.500.0');
      expect(packageJson.dependencies?.['@aws-sdk/lib-dynamodb']).toBe('3.957.0');
      expect(packageJson.dependencies?.zod).toBe('3.23.8');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('returns no additions when package.json is missing', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-deps-'));
    try {
      const result = await ensureGeneratedProjectDependencies(tempDir);
      expect(result.added).toHaveLength(0);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

async function writePackageJson(
  projectRoot: string,
  contents: Record<string, unknown>,
): Promise<void> {
  await mkdir(projectRoot, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), `${JSON.stringify(contents, null, 2)}\n`, 'utf-8');
}

async function readPackageJson(projectRoot: string): Promise<{
  dependencies?: Record<string, string>;
}> {
  const contents = await readFile(join(projectRoot, 'package.json'), 'utf-8');
  return JSON.parse(contents) as { dependencies?: Record<string, string> };
}
