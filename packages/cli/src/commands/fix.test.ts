import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { cp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import {
  buildFixCommand,
  fixProject,
  shouldPromptForMutationConfirmation,
} from './fix.js';

function getTestingFixture(name: string): string {
  return resolve(
    process.cwd(),
    '../standards-core/src/rules/testing/__fixtures__',
    name,
  );
}

function getApiFixture(name: string): string {
  return resolve(
    process.cwd(),
    '../standards-core/src/rules/api/__fixtures__',
    name,
  );
}

describe('buildFixCommand', () => {
  test('registers fix command with expected options', () => {
    const command = buildFixCommand();
    expect(command.name()).toBe('fix');
    expect(command.options.find((o: { long?: string }) => o.long === '--rule')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--dry-run')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--no-backup')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--yes')).toBeDefined();
  });
});

describe('shouldPromptForMutationConfirmation', () => {
  test('returns true for mutating TTY runs without --yes', () => {
    expect(
      shouldPromptForMutationConfirmation({ dryRun: false, yes: false, isTTY: true }),
    ).toBe(true);
  });

  test('returns false for dry-run operations', () => {
    expect(
      shouldPromptForMutationConfirmation({ dryRun: true, yes: false, isTTY: true }),
    ).toBe(false);
  });

  test('returns false when --yes bypass is enabled', () => {
    expect(
      shouldPromptForMutationConfirmation({ dryRun: false, yes: true, isTTY: true }),
    ).toBe(false);
  });
});

describe('fixProject', () => {
  let tempRoot: string;
  let projectRoot: string;

  beforeEach(async () => {
    tempRoot = join(tmpdir(), `genesis-fix-test-${Date.now()}`);
    projectRoot = join(tempRoot, 'project');
    await mkdir(tempRoot, { recursive: true });
    await cp(getTestingFixture('test001-low-coverage'), projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true });
  });

  test('applies TEST-001 autofix and updates jest thresholds', async () => {
    await rm(join(projectRoot, '.gitignore'), { force: true });
    const outcome = await fixProject({
      projectRoot,
      ruleIds: ['TEST-001'],
      dryRun: false,
      noBackup: false,
    });

    const jestConfig = await readFile(join(projectRoot, 'jest.config.js'), 'utf-8');
    const gitignore = await readFile(join(projectRoot, '.gitignore'), 'utf-8');
    expect(jestConfig).toContain('lines: 80');
    expect(jestConfig).toContain('branches: 70');
    expect(gitignore).toContain('.genesis/');
    expect(outcome.fixesApplied.length).toBeGreaterThan(0);
    expect(outcome.exitCode).toBe(0);
    expect(existsSync(join(projectRoot, '.genesis', 'backup'))).toBe(true);
  });

  test('dry-run does not modify files', async () => {
    await rm(join(projectRoot, '.gitignore'), { force: true });
    const before = await readFile(join(projectRoot, 'jest.config.js'), 'utf-8');

    const outcome = await fixProject({
      projectRoot,
      ruleIds: ['TEST-001'],
      dryRun: true,
      noBackup: false,
    });

    const after = await readFile(join(projectRoot, 'jest.config.js'), 'utf-8');
    expect(after).toBe(before);
    expect(outcome.fixesApplied).toHaveLength(0);
    expect(existsSync(join(projectRoot, '.gitignore'))).toBe(false);
    expect(existsSync(join(projectRoot, '.genesis', 'backup'))).toBe(false);
  });

  test('does not attempt fixes for violations marked non-auto-fixable', async () => {
    const apiProjectRoot = join(tempRoot, 'api-project');
    await cp(getApiFixture('api007-no-warmup-no-router'), apiProjectRoot, { recursive: true });
    await rm(join(apiProjectRoot, '.gitignore'), { force: true });

    const outcome = await fixProject({
      projectRoot: apiProjectRoot,
      ruleIds: ['API-007'],
      dryRun: false,
      noBackup: false,
    });

    expect(outcome.fixesApplied).toHaveLength(0);
    expect(outcome.remainingViolations).toHaveLength(1);
    expect(outcome.remainingViolations[0]!.ruleId).toBe('API-007');
    expect(outcome.remainingViolations[0]!.autoFixAvailable).toBe(false);
    expect(outcome.backupDir).toBeNull();
    expect(existsSync(join(apiProjectRoot, '.gitignore'))).toBe(false);
    expect(existsSync(join(apiProjectRoot, '.genesis', 'backup'))).toBe(false);
    expect(outcome.exitCode).toBe(1);
  });

  test('applies cascading autofixes in one run when a fix introduces a new fixable violation', async () => {
    const cascadeProjectRoot = join(tempRoot, 'cascade-project');
    await mkdir(cascadeProjectRoot, { recursive: true });
    await writeFile(
      join(cascadeProjectRoot, 'package.json'),
      JSON.stringify(
        {
          name: '@its/cascade-project',
          version: '0.1.0',
          type: 'module',
          dependencies: {},
        },
        null,
        2,
      ) + '\n',
      'utf-8',
    );
    await rm(join(cascadeProjectRoot, '.gitignore'), { force: true });

    const outcome = await fixProject({
      projectRoot: cascadeProjectRoot,
      ruleIds: ['ARCH-001', 'INFRA-009'],
      dryRun: false,
      noBackup: true,
    });

    const packageJson = JSON.parse(
      await readFile(join(cascadeProjectRoot, 'package.json'), 'utf-8'),
    ) as { dependencies?: Record<string, string> };
    const gitignore = await readFile(join(cascadeProjectRoot, '.gitignore'), 'utf-8');
    const dependencies = packageJson.dependencies ?? {};

    expect(dependencies['@its/chassislibs']).toBe('TODO: pin version');
    expect(dependencies['aws-xray-sdk-core']).toBe('TODO: pin version');
    expect(dependencies['@middy/core']).toBe('6.0.0');
    expect(dependencies['@middy/http-router']).toBe('6.0.0');
    expect(dependencies['@middy/http-json-body-parser']).toBe('6.0.0');
    expect(gitignore).toContain('.genesis/');

    expect(outcome.fixesApplied.some((fix) => fix.ruleId === 'ARCH-001')).toBe(true);
    expect(outcome.fixesApplied.some((fix) => fix.ruleId === 'INFRA-009')).toBe(true);
    expect(outcome.remainingViolations).toHaveLength(0);
    expect(outcome.exitCode).toBe(0);
  });
});
