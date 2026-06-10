import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { cp, mkdir, readFile, rm } from 'fs/promises';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import { loadConfig } from '@genesis/engine';
import {
  buildMigrateCommand,
  migrateProject,
  shouldPromptForApplyConfirmation,
} from './migrate.js';

function getTestingFixture(name: string): string {
  return resolve(
    process.cwd(),
    '../standards-core/src/rules/testing/__fixtures__',
    name,
  );
}

describe('buildMigrateCommand', () => {
  test('registers migrate command with expected options', () => {
    const command = buildMigrateCommand();
    expect(command.name()).toBe('migrate');
    expect(command.options.find((o: { long?: string }) => o.long === '--plan-only')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--apply')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--disable-rule')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--set-severity')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--yes')).toBeDefined();
  });
});

describe('shouldPromptForApplyConfirmation', () => {
  test('returns true for interactive apply runs without --yes', () => {
    expect(
      shouldPromptForApplyConfirmation({
        apply: true,
        planOnly: false,
        yes: false,
        isTTY: true,
      }),
    ).toBe(true);
  });

  test('returns false when apply flag is not enabled', () => {
    expect(
      shouldPromptForApplyConfirmation({
        apply: false,
        planOnly: false,
        yes: false,
        isTTY: true,
      }),
    ).toBe(false);
  });

  test('returns false when --yes bypass is enabled', () => {
    expect(
      shouldPromptForApplyConfirmation({
        apply: true,
        planOnly: false,
        yes: true,
        isTTY: true,
      }),
    ).toBe(false);
  });
});

describe('migrateProject', () => {
  let tempRoot: string;
  let projectRoot: string;

  beforeEach(async () => {
    tempRoot = join(tmpdir(), `genesis-migrate-test-${Date.now()}`);
    projectRoot = join(tempRoot, 'project');
    await mkdir(tempRoot, { recursive: true });
    await cp(getTestingFixture('test001-low-coverage'), projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true });
  });

  test('plan-only writes migration plan and does not mutate target file', async () => {
    await rm(join(projectRoot, '.gitignore'), { force: true });
    const before = await readFile(join(projectRoot, 'jest.config.js'), 'utf-8');
    const outcome = await migrateProject({
      projectRoot,
      planOnly: true,
      apply: false,
      yes: false,
    });
    const after = await readFile(join(projectRoot, 'jest.config.js'), 'utf-8');
    const gitignore = await readFile(join(projectRoot, '.gitignore'), 'utf-8');

    expect(existsSync(outcome.planPath)).toBe(true);
    expect(after).toBe(before);
    expect(gitignore).toContain('.genesis/');
    expect(outcome.fixesApplied).toBe(0);
    expect(outcome.score).toBeGreaterThanOrEqual(0);
    expect(outcome.score).toBeLessThanOrEqual(100);
  });

  test('apply mode runs autofixes and improves jest threshold values', async () => {
    const outcome = await migrateProject({
      projectRoot,
      planOnly: false,
      apply: true,
      yes: true,
    });
    const updated = await readFile(join(projectRoot, 'jest.config.js'), 'utf-8');

    expect(outcome.fixesApplied).toBeGreaterThan(0);
    expect(updated).toContain('lines: 80');
    expect(updated).toContain('branches: 70');
    expect(outcome.postApplyScore).toBeGreaterThanOrEqual(outcome.score);
  });

  test('bootstraps config and persists disable/severity rule overrides with reasons', async () => {
    const configPath = join(projectRoot, 'genesis.config.yml');
    await rm(configPath, { force: true });
    await rm(join(projectRoot, '.gitignore'), { force: true });

    const outcome = await migrateProject({
      projectRoot,
      planOnly: true,
      apply: false,
      yes: false,
      disableRules: ['FLOW-001:Legacy branch naming exempt during migration'],
      setSeverities: ['TEST-001:warning:Coverage threshold migration in progress'],
    });
    const configResult = await loadConfig(projectRoot);
    const gitignore = await readFile(join(projectRoot, '.gitignore'), 'utf-8');

    expect(existsSync(configPath)).toBe(true);
    expect(existsSync(outcome.planPath)).toBe(true);
    expect(gitignore).toContain('.genesis/');
    expect(configResult.errors).toHaveLength(0);
    expect(configResult.config.rules?.['FLOW-001']?.enabled).toBe(false);
    expect(configResult.config.rules?.['FLOW-001']?.reason).toBe(
      'Legacy branch naming exempt during migration',
    );
    expect(configResult.config.rules?.['TEST-001']?.severity).toBe('warning');
    expect(configResult.config.rules?.['TEST-001']?.reason).toBe(
      'Coverage threshold migration in progress',
    );
  });
});
