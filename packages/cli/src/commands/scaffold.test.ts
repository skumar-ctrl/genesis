import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { access, mkdir, readFile, rm } from 'fs/promises';
import { constants } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  buildScaffoldCommand,
  scaffoldService,
  shouldPromptForScaffoldConfirmation,
  validateServiceName,
} from './scaffold.js';

describe('validateServiceName', () => {
  test('accepts lowercase kebab-case service names', () => {
    expect(validateServiceName('payments-service')).toBe(true);
    expect(validateServiceName('order-api')).toBe(true);
  });

  test('rejects invalid service names', () => {
    expect(validateServiceName('Invalid_Name')).toBe(false);
    expect(validateServiceName('ab')).toBe(false);
    expect(validateServiceName('this-name-is-way-too-long-to-be-considered-valid')).toBe(false);
  });
});

describe('shouldPromptForScaffoldConfirmation', () => {
  test('returns true for tty runs without --yes', () => {
    expect(shouldPromptForScaffoldConfirmation({ yes: false, isTTY: true })).toBe(true);
  });

  test('returns false when --yes is supplied', () => {
    expect(shouldPromptForScaffoldConfirmation({ yes: true, isTTY: true })).toBe(false);
  });

  test('returns false for non-tty runs', () => {
    expect(shouldPromptForScaffoldConfirmation({ yes: false, isTTY: false })).toBe(false);
  });
});

describe('buildScaffoldCommand', () => {
  test('registers scaffold command with expected options', () => {
    const cmd = buildScaffoldCommand();
    expect(cmd.name()).toBe('scaffold');
    expect(cmd.options.find((o: { long?: string }) => o.long === '--region')).toBeDefined();
    expect(cmd.options.find((o: { long?: string }) => o.long === '--dir')).toBeDefined();
    expect(cmd.options.find((o: { long?: string }) => o.long === '--dry-run')).toBeDefined();
    expect(cmd.options.find((o: { long?: string }) => o.long === '--no-sync')).toBeDefined();
    expect(cmd.options.find((o: { long?: string }) => o.long === '--yes')).toBeDefined();
  });
});

describe('scaffoldService', () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = join(tmpdir(), `genesis-scaffold-test-${Date.now()}`);
    await mkdir(tempRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true });
  });

  test('synthesizes project in dry-run mode without installing dependencies', async () => {
    const targetDir = join(tempRoot, 'generated');
    const result = await scaffoldService({
      serviceName: 'payments-service',
      targetDir,
      region: 'eu-west-1',
      dryRun: true,
    });

    expect(result.fileCount).toBeGreaterThan(0);
    expect(result.syncApplied).toBe(false);
    await expect(access(join(targetDir, 'package.json'), constants.F_OK)).resolves.toBeUndefined();
    await expect(access(join(targetDir, 'template.yaml'), constants.F_OK)).resolves.toBeUndefined();
    const gitignore = await readFile(join(targetDir, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('.genesis/');
  });

  test('runs sync after synth by default when not in dry-run mode', async () => {
    const targetDir = join(tempRoot, 'generated-with-sync');
    const result = await scaffoldService({
      serviceName: 'payments-service',
      targetDir,
      region: 'eu-west-1',
      dryRun: false,
      runSync: true,
    });

    expect(result.syncApplied).toBe(true);
    await expect(access(join(targetDir, '.genesis', 'sync-manifest.json'), constants.F_OK)).resolves.toBeUndefined();
  });
});
