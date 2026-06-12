import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { tmpdir } from 'os';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { TEST001 } from './TEST-001.js';
import { TEST002 } from './TEST-002.js';
import { TEST003 } from './TEST-003.js';
import { TEST004 } from './TEST-004.js';
import { TEST005 } from './TEST-005.js';
import type { RuleContext, ResolvedRuleConfig } from '@genesis/engine';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(__dirname, '__fixtures__');

function ctx(name: string): RuleContext {
  return {
    projectRoot: join(FIXTURES, name),
    tsConfigPath: join(FIXTURES, name, 'tsconfig.json'),
    packageJson: {},
    projectType: 'service',
    genesisConfig: { version: '1.0' },
  };
}

const cfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: {} };

const ALL_RULES = [TEST001, TEST002, TEST003, TEST004, TEST005];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('TEST rules metadata invariants', () => {
  for (const rule of ALL_RULES) {
    test(`${rule.metadata.id} has configSchema and defaultConfig`, () => {
      expect(rule.configSchema).toBeDefined();
      expect(rule.configSchema!.type).toBe('object');
      expect(rule.defaultConfig).toBeDefined();
    });

    test(`${rule.metadata.id} explain() returns non-empty string`, () => {
      expect(typeof rule.explain()).toBe('string');
      expect(rule.explain().length).toBeGreaterThan(0);
    });
  }
});

// ─── TEST-001 ─────────────────────────────────────────────────────────────────

describe('TEST-001: Jest coverage thresholds', () => {
  test('no violations on compliant jest.config.js with 80/70 thresholds', async () => {
    const v = await TEST001.validate(ctx('test-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when coverage thresholds are below defaults', async () => {
    const v = await TEST001.validate(ctx('test001-low-coverage'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.ruleId).toBe('TEST-001');
  });

  test('violation when lines threshold below custom config', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: { lines: 90, branches: 70 } };
    const v = await TEST001.validate(ctx('test-compliant'), customCfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toMatch(/below required 90/);
  });

  test('violation when multiple Jest config sources are defined', async () => {
    const v = await TEST001.validate(ctx('test001-multiple-config'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v.some((violation) => violation.message.includes('Multiple Jest configuration sources found'))).toBe(true);
  });

  test('fix is a no-op when thresholds are already compliant', async () => {
    const fixes = await TEST001.fix!(ctx('test-compliant'), cfg);
    expect(fixes).toHaveLength(0);
  });

  test('fix updates low thresholds once and then becomes idempotent', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-test001-fix-'));
    const tempConfigPath = join(tempRoot, 'jest.config.cjs');
    try {
      await writeFile(
        tempConfigPath,
        `module.exports = {
  collectCoverage: true,
  coverageThreshold: {
    global: {
      lines: 50,
      branches: 40,
    },
  },
};
`,
        'utf-8',
      );

      const tempContext: RuleContext = {
        projectRoot: tempRoot,
        tsConfigPath: join(tempRoot, 'tsconfig.json'),
        packageJson: {},
        projectType: 'service',
        genesisConfig: { version: '1.0' },
      };

      const firstFixes = await TEST001.fix!(tempContext, cfg);
      expect(firstFixes).toHaveLength(1);

      const secondFixes = await TEST001.fix!(tempContext, cfg);
      expect(secondFixes).toHaveLength(0);

      const finalConfig = await readFile(tempConfigPath, 'utf-8');
      expect(finalConfig).toContain('lines: 80');
      expect(finalConfig).toContain('branches: 70');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

// ─── TEST-002 ─────────────────────────────────────────────────────────────────

describe('TEST-002: Test directories present', () => {
  test('no violations when all three test dirs exist', async () => {
    const v = await TEST002.validate(ctx('test-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violations when test directories are missing', async () => {
    const v = await TEST002.validate(ctx('test002-no-dirs'), cfg);
    expect(v.length).toBe(3);
    expect(v.every((x) => x.ruleId === 'TEST-002')).toBe(true);
  });
});

// ─── TEST-003 ─────────────────────────────────────────────────────────────────

describe('TEST-003: Integration test scripts', () => {
  test('no violations when all integration scripts are present', async () => {
    const v = await TEST003.validate(ctx('test-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violations when integration scripts are missing', async () => {
    const v = await TEST003.validate(ctx('test003-no-scripts'), cfg);
    expect(v.length).toBe(3);
    expect(v[0]!.ruleId).toBe('TEST-003');
  });

  test('no violation when custom requiredScripts match available scripts', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: { requiredScripts: ['test'] } };
    const v = await TEST003.validate(ctx('test003-no-scripts'), customCfg);
    expect(v).toHaveLength(0);
  });
});

// ─── TEST-004 ─────────────────────────────────────────────────────────────────

describe('TEST-004: Mock adapters have reset() and seed()', () => {
  test('no violations when mock adapter has reset() and seed()', async () => {
    const v = await TEST004.validate(ctx('test-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when mock adapter is missing reset() and seed()', async () => {
    const v = await TEST004.validate(ctx('test004-no-adapter'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.ruleId).toBe('TEST-004');
    expect(v[0]!.severity).toBe('warning');
  });
});

// ─── TEST-005 ─────────────────────────────────────────────────────────────────

describe('TEST-005: TSDoc on exported functions', () => {
  test('no violations when exported functions have JSDoc', async () => {
    const v = await TEST005.validate(ctx('test-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when exported function lacks JSDoc', async () => {
    const v = await TEST005.validate(ctx('test005-no-jsdoc'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.ruleId).toBe('TEST-005');
    expect(v[0]!.severity).toBe('warning');
  });
});
