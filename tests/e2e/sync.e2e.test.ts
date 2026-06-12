import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { scaffoldService } from '../../packages/cli/dist/commands/scaffold.js';
import { runSyncProject } from '../../packages/cli/dist/commands/sync.js';
import { validateProject } from '../../packages/cli/dist/commands/validate.js';
import { loadConfig, resolveSyncConfig } from '../../packages/engine/dist/index.js';

const repoRoot = process.cwd();

describe('sync e2e', () => {
  test('scaffold then sync reaches in-sync state and detects later route drift in validate and check modes', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-e2e-sync-'));
    const projectRoot = join(tempRoot, 'orders-service');

    try {
      await scaffoldService({
        serviceName: 'orders-service',
        targetDir: projectRoot,
        region: 'eu-west-1',
        dryRun: true,
        runSync: false,
      });
      await writeFixtureOpenApi(projectRoot);

      const loadedConfig = await loadConfig(projectRoot);
      const syncConfig = resolveSyncConfig(loadedConfig.config);

      const applyOutcome = await runSyncProject({
        projectRoot,
        mode: 'apply',
        force: true,
        emitSdk: true,
        config: syncConfig,
      });
      expect(applyOutcome.report.wrote.length).toBeGreaterThan(0);
      expect(applyOutcome.report.wrote.some((path) => path.startsWith('sdk/'))).toBe(true);

      const secondApplyOutcome = await runSyncProject({
        projectRoot,
        mode: 'apply',
        force: false,
        emitSdk: true,
        config: syncConfig,
      });
      expect(secondApplyOutcome.report.wrote).toHaveLength(0);
      expect(secondApplyOutcome.report.inSync).toBe(true);

      const checkOutcome = await runSyncProject({
        projectRoot,
        mode: 'check',
        force: false,
        emitSdk: true,
        config: syncConfig,
      });
      expect(checkOutcome.exitCode).toBe(0);
      expect(checkOutcome.report.inSync).toBe(true);

      const syncValidation = await validateProject({
        projectRoot,
        format: 'json',
        ruleIds: ['SYNC-001', 'SYNC-002', 'SYNC-003', 'SYNC-004', 'SYNC-005'],
      });
      expect(syncValidation.exitCode).toBe(0);
      expect(syncValidation.result.violations).toHaveLength(0);

      const routerPath = join(projectRoot, 'src', 'routes', 'router.ts');
      const routerContent = await readFile(routerPath, 'utf-8');
      const driftRoute = [
        '',
        'export const undocumentedRoutes = [',
        "  { method: 'GET', path: '/v1/undocumented', handler: getHealth, responseSchema: {} },",
        '];',
        '',
      ].join('\n');
      await writeFile(routerPath, `${routerContent}${driftRoute}`, 'utf-8');

      const driftValidation = await validateProject({
        projectRoot,
        format: 'json',
        ruleIds: ['SYNC-001'],
      });
      expect(driftValidation.exitCode).toBe(1);
      expect(driftValidation.result.violations.some((violation) => violation.ruleId === 'SYNC-001')).toBe(true);

      const driftCheckOutcome = await runSyncProject({
        projectRoot,
        mode: 'check',
        force: false,
        emitSdk: true,
        config: syncConfig,
      });
      expect(driftCheckOutcome.exitCode).toBe(1);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

async function writeFixtureOpenApi(projectRoot: string): Promise<void> {
  const fixturePath = resolve(repoRoot, 'packages/codegen/src/__fixtures__/orders.yaml');
  const fixtureContents = await readFile(fixturePath, 'utf-8');
  await writeFile(join(projectRoot, 'docs', 'openapi.yaml'), fixtureContents, 'utf-8');
}
