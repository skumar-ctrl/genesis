import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { buildSyncCommand, runSyncProject } from './sync.js';

describe('buildSyncCommand', () => {
  test('registers sync command with expected options', () => {
    const command = buildSyncCommand();
    expect(command.name()).toBe('sync');
    expect(command.options.find((option: { long?: string }) => option.long === '--check')).toBeDefined();
    expect(command.options.find((option: { long?: string }) => option.long === '--dry-run')).toBeDefined();
    expect(command.options.find((option: { long?: string }) => option.long === '--force')).toBeDefined();
    expect(command.options.find((option: { long?: string }) => option.long === '--sdk')).toBeDefined();
    expect(command.options.find((option: { long?: string }) => option.long === '--yes')).toBeDefined();
  });
});

describe('runSyncProject', () => {
  test('returns exit code 1 in check mode when drift exists', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'cli-sync-'));
    try {
      await seedOpenApiFixture(tempDir);
      const outcome = await runSyncProject({
        projectRoot: tempDir,
        mode: 'check',
        force: false,
        emitSdk: false,
        config: {
          enabled: true,
          persistence: 'dynamodb',
          generateSdk: false,
          drift: 'error',
          managedDirs: ['src/models', 'src/dtos', 'src/services', 'src/handlers', 'src/routes'],
        },
      });

      expect(outcome.exitCode).toBe(1);
      expect(outcome.report.plan.create.length).toBeGreaterThan(0);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('returns exit code 0 when sync config is disabled', async () => {
    const outcome = await runSyncProject({
      projectRoot: process.cwd(),
      mode: 'check',
      force: false,
      emitSdk: false,
      config: {
        enabled: false,
        persistence: 'dynamodb',
        generateSdk: false,
        drift: 'error',
        managedDirs: ['src/models'],
      },
    });

    expect(outcome.exitCode).toBe(0);
    expect(outcome.report.inSync).toBe(true);
  });

  test('includes sdk artifacts when emitSdk is true', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'cli-sync-'));
    try {
      await seedOpenApiFixture(tempDir);
      const outcome = await runSyncProject({
        projectRoot: tempDir,
        mode: 'check',
        force: false,
        emitSdk: true,
        config: {
          enabled: true,
          persistence: 'dynamodb',
          generateSdk: false,
          drift: 'error',
          managedDirs: ['src/models', 'src/dtos', 'src/services', 'src/handlers', 'src/routes', 'sdk'],
        },
      });

      expect(outcome.report.plan.create.some((path) => path.startsWith('sdk/'))).toBe(true);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

async function seedOpenApiFixture(projectRoot: string): Promise<void> {
  const source = join(process.cwd(), '..', 'codegen', 'src', '__fixtures__', 'orders.yaml');
  const target = join(projectRoot, 'docs', 'openapi.yaml');
  const fixtureContents = await readFile(source, 'utf-8');
  await mkdir(join(projectRoot, 'docs'), { recursive: true });
  await writeFile(target, fixtureContents, 'utf-8');
}
