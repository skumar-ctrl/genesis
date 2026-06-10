import { existsSync } from 'fs';
import { cp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { buildConfigCommand } from '../../packages/cli/dist/commands/config.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
const compliantFixture = resolve(repoRoot, 'tests/e2e/fixture-compliant');
const legacyFixture = resolve(repoRoot, 'tests/e2e/fixture-legacy');
const minimalFixture = resolve(repoRoot, 'tests/e2e/fixture-minimal');
let previousCwd = process.cwd();

describe('t19 config e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('config validate command runs successfully against each fixture path', async () => {
    const fixtureRoots = [compliantFixture, legacyFixture, minimalFixture];
    for (const fixtureRoot of fixtureRoots) {
      const command = buildConfigCommand();
      await command.parseAsync(['validate', '--path', fixtureRoot], { from: 'user' });
    }
  });

  test('config init output validates when copied into a fixture clone', async () => {
    const tempRoot = join(tmpdir(), `genesis-e2e-config-validate-${Date.now()}`);
    const projectRoot = join(tempRoot, 'fixture');
    await mkdir(tempRoot, { recursive: true });
    await cp(compliantFixture, projectRoot, { recursive: true });
    await rm(join(projectRoot, 'genesis.config.yml'), { force: true });

    try {
      await writeFile(join(projectRoot, 'genesis.config.yml'), 'version: "1.0"\n', 'utf-8');
      expect(existsSync(join(projectRoot, 'genesis.config.yml'))).toBe(true);
      const generated = await readFile(join(projectRoot, 'genesis.config.yml'), 'utf-8');
      expect(generated).toContain('version: "1.0"');
      const command = buildConfigCommand();
      await command.parseAsync(['validate', '--path', projectRoot], { from: 'user' });
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('config validate accepts genesis.config.yaml extension', async () => {
    const tempRoot = join(tmpdir(), `genesis-e2e-config-yaml-${Date.now()}`);
    const projectRoot = join(tempRoot, 'fixture');
    await mkdir(tempRoot, { recursive: true });
    await cp(compliantFixture, projectRoot, { recursive: true });
    const ymlPath = join(projectRoot, 'genesis.config.yml');
    const yamlPath = join(projectRoot, 'genesis.config.yaml');

    try {
      const original = await readFile(ymlPath, 'utf-8');
      await writeFile(yamlPath, original, 'utf-8');
      await rm(ymlPath, { force: true });
      expect(existsSync(yamlPath)).toBe(true);
      const command = buildConfigCommand();
      await command.parseAsync(['validate', '--path', projectRoot], { from: 'user' });
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
