import { resolve } from 'path';
import { validateProject } from '../../packages/cli/dist/commands/validate.js';
import { explainRule } from '../../packages/cli/dist/commands/explain.js';
import { searchRules } from '../../packages/cli/dist/commands/search.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
const compliantFixture = resolve(repoRoot, 'tests/e2e/fixture-compliant');
const legacyFixture = resolve(repoRoot, 'tests/e2e/fixture-legacy');
const minimalFixture = resolve(repoRoot, 'tests/e2e/fixture-minimal');
let previousCwd = process.cwd();

describe('t19 validate/explain/search e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('fixture-compliant scores 100', async () => {
    const result = await validateProject({
      projectRoot: compliantFixture,
      format: 'json',
      failOn: 'never',
      ruleIds: [],
    });

    expect(result.result.score).toBe(100);
    expect(result.result.violations).toHaveLength(0);
  });

  test('fixture-legacy scores below 50', async () => {
    const result = await validateProject({
      projectRoot: legacyFixture,
      format: 'json',
      failOn: 'never',
      ruleIds: [],
    });

    expect(result.result.score).toBeLessThan(50);
    expect(result.result.violations.length).toBeGreaterThan(0);
  });

  test('fixture-minimal has no production rule violations', async () => {
    const result = await validateProject({
      projectRoot: minimalFixture,
      format: 'json',
      failOn: 'never',
      ruleIds: [],
    });

    const prodViolations = result.result.violations.filter((violation) =>
      violation.ruleId.startsWith('PROD-'),
    );
    expect(prodViolations).toHaveLength(0);
  });

  test('explain and search commands return expected standards data', async () => {
    const explained = await explainRule({
      projectRoot: compliantFixture,
      ruleId: 'OBS-001',
    });
    const search = await searchRules({
      projectRoot: compliantFixture,
      query: 'structured logging',
    });

    expect(explained.output).toContain('Rule 23 — Structured Logging via ChassisLibs');
    expect(search.rules.some((rule) => rule.metadata.id === 'OBS-001')).toBe(true);
  });
});
