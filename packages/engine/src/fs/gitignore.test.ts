import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ensureGenesisGitignore, GENESIS_GITIGNORE_PATTERN } from './gitignore.js';

describe('ensureGenesisGitignore', () => {
  let projectRoot = '';

  beforeEach(async () => {
    projectRoot = await mkdtemp(join(tmpdir(), 'genesis-gitignore-'));
  });

  afterEach(async () => {
    if (projectRoot) {
      await rm(projectRoot, { recursive: true, force: true });
    }
  });

  test('creates .gitignore when missing', async () => {
    const changed = await ensureGenesisGitignore(projectRoot);
    const gitignorePath = join(projectRoot, '.gitignore');
    const content = await readFile(gitignorePath, 'utf-8');

    expect(changed).toBe(true);
    expect(existsSync(gitignorePath)).toBe(true);
    expect(content).toBe(`${GENESIS_GITIGNORE_PATTERN}\n`);
  });

  test('appends pattern to existing file with trailing newline', async () => {
    const gitignorePath = join(projectRoot, '.gitignore');
    await writeFile(gitignorePath, 'node_modules/\n', 'utf-8');

    const changed = await ensureGenesisGitignore(projectRoot);
    const content = await readFile(gitignorePath, 'utf-8');

    expect(changed).toBe(true);
    expect(content).toBe(`node_modules/\n${GENESIS_GITIGNORE_PATTERN}\n`);
  });

  test('appends with separator when existing file has no trailing newline', async () => {
    const gitignorePath = join(projectRoot, '.gitignore');
    await writeFile(gitignorePath, 'node_modules/', 'utf-8');

    const changed = await ensureGenesisGitignore(projectRoot);
    const content = await readFile(gitignorePath, 'utf-8');

    expect(changed).toBe(true);
    expect(content).toBe(`node_modules/\n${GENESIS_GITIGNORE_PATTERN}\n`);
  });

  test('does not duplicate existing .genesis pattern', async () => {
    const gitignorePath = join(projectRoot, '.gitignore');
    await writeFile(
      gitignorePath,
      `node_modules/\n${GENESIS_GITIGNORE_PATTERN}\ncoverage/\n`,
      'utf-8',
    );

    const changed = await ensureGenesisGitignore(projectRoot);
    const content = await readFile(gitignorePath, 'utf-8');

    expect(changed).toBe(false);
    expect(content).toBe(`node_modules/\n${GENESIS_GITIGNORE_PATTERN}\ncoverage/\n`);
  });
});
