import { chmod, cp, mkdtemp, readFile, readdir, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { fixProject } from '../../packages/cli/dist/commands/fix.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
const legacyFixture = resolve(repoRoot, 'tests/e2e/fixture-legacy');
let previousCwd = process.cwd();

describe('t19 fix e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('fix applies autofixes and clears remaining violations for fixture-legacy clone', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-e2e-fix-'));
    const projectRoot = join(tempRoot, 'fixture-legacy');
    await cp(legacyFixture, projectRoot, { recursive: true });
    await chmodRecursive(projectRoot);

    try {
      const result = await fixProject({
        projectRoot,
        ruleIds: [],
        dryRun: false,
        noBackup: false,
      });
      const packageJson = JSON.parse(
        await readFile(join(projectRoot, 'package.json'), 'utf-8'),
      ) as { dependencies?: Record<string, string> };
      const middyDependencies = Object.entries(packageJson.dependencies ?? {}).filter(([name]) =>
        name.startsWith('@middy/'),
      );

      expect(result.fixesApplied.length).toBeGreaterThan(0);
      expect(result.remainingViolations).toHaveLength(0);
      expect(result.exitCode).toBe(0);
      expect(middyDependencies.length).toBeGreaterThan(0);
      for (const [, version] of middyDependencies) {
        expect(version.startsWith('^') || version.startsWith('~')).toBe(false);
      }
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
