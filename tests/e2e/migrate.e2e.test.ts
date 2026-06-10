import { chmod, cp, mkdtemp, readFile, readdir, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { migrateProject } from '../../packages/cli/dist/commands/migrate.js';
import { loadConfig } from '../../packages/engine/dist/index.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
const legacyFixture = resolve(repoRoot, 'tests/e2e/fixture-legacy');
let previousCwd = process.cwd();

describe('t19 migrate e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('fixture-legacy migrates from <50 score to >=90 and reports disabled reasons', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-e2e-migrate-'));
    const projectRoot = join(tempRoot, 'fixture-legacy');
    await cp(legacyFixture, projectRoot, { recursive: true });
    await chmodRecursive(projectRoot);

    try {
      const result = await migrateProject({
        projectRoot,
        planOnly: false,
        apply: true,
        yes: true,
      });
      const plan = await readFile(result.planPath, 'utf-8');

      expect(result.score).toBeLessThan(50);
      expect(result.postApplyScore).toBeGreaterThanOrEqual(90);
      expect(result.fixesApplied).toBeGreaterThan(0);
      expect(plan).toContain('FLOW-001: Legacy branch history predates enforced work-item naming.');
      expect(plan).toContain(
        'FLOW-002: Legacy repo intentionally skips PR template enforcement during migration.',
      );
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('migrate bootstraps config and writes provided rule overrides when config is missing', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-e2e-migrate-overrides-'));
    const projectRoot = join(tempRoot, 'fixture-legacy');
    await cp(legacyFixture, projectRoot, { recursive: true });
    await rm(join(projectRoot, 'genesis.config.yml'), { force: true });
    await rm(join(projectRoot, 'genesis.config.yaml'), { force: true });
    await chmodRecursive(projectRoot);

    try {
      const result = await migrateProject({
        projectRoot,
        planOnly: true,
        apply: false,
        yes: true,
        disableRules: ['FLOW-001:Legacy branch naming exempt during migration'],
        setSeverities: ['TEST-001:warning:Coverage threshold migration in progress'],
      });
      const configResult = await loadConfig(projectRoot);

      expect(result.fixesApplied).toBe(0);
      expect(configResult.errors).toHaveLength(0);
      expect(configResult.config.rules?.['FLOW-001']?.enabled).toBe(false);
      expect(configResult.config.rules?.['FLOW-001']?.reason).toBe(
        'Legacy branch naming exempt during migration',
      );
      expect(configResult.config.rules?.['TEST-001']?.severity).toBe('warning');
      expect(configResult.config.rules?.['TEST-001']?.reason).toBe(
        'Coverage threshold migration in progress',
      );
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

async function chmodRecursive(path: string): Promise<void> {
  const entries = await readdir(path, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(path, entry.name);
    if (entry.isDirectory()) {
      await chmodRecursive(fullPath);
      await chmod(fullPath, 0o777);
    } else if (entry.isFile()) {
      await chmod(fullPath, 0o666);
    }
  }
}
