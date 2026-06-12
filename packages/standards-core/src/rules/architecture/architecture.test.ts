import { describe, test, expect } from '@jest/globals';
import { cp, mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { ARCH001 } from './ARCH-001.js';
import { ARCH002 } from './ARCH-002.js';
import { ARCH003 } from './ARCH-003.js';
import { ARCH004 } from './ARCH-004.js';
import { ARCH005 } from './ARCH-005.js';
import { ARCH006 } from './ARCH-006.js';
import { ARCH007 } from './ARCH-007.js';
import { ARCH008 } from './ARCH-008.js';
import type { RuleContext, ResolvedRuleConfig } from '@genesis/engine';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(__dirname, '__fixtures__');

function ctx(fixtureName: string): RuleContext {
  return {
    projectRoot: join(FIXTURES, fixtureName),
    tsConfigPath: join(FIXTURES, fixtureName, 'tsconfig.json'),
    packageJson: {},
    projectType: 'service',
    genesisConfig: { version: '1.0' },
  };
}

const cfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: {} };

// ─── Shared: metadata invariants ──────────────────────────────────────────────

const ALL_RULES = [ARCH001, ARCH002, ARCH003, ARCH004, ARCH005, ARCH006, ARCH007, ARCH008];

describe('ARCH rules metadata invariants', () => {
  for (const rule of ALL_RULES) {
    test(`${rule.metadata.id} has configSchema and defaultConfig`, () => {
      expect(rule.configSchema).toBeDefined();
      expect(rule.configSchema!.type).toBe('object');
      expect(rule.defaultConfig).toBeDefined();
      expect(typeof rule.defaultConfig).toBe('object');
    });

    test(`${rule.metadata.id} explain() returns a non-empty string`, () => {
      expect(rule.explain()).toBeTruthy();
      expect(typeof rule.explain()).toBe('string');
    });

    test(`${rule.metadata.id} applies to at least one project type`, () => {
      expect(rule.metadata.appliesTo.length).toBeGreaterThan(0);
    });
  }
});

// ─── ARCH-001 ─────────────────────────────────────────────────────────────────

describe('ARCH-001: chassis deps', () => {
  test('no violations for package.json with all required deps', async () => {
    const violations = await ARCH001.validate(ctx('arch001-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('detects missing @its/chassislibs and transitive deps', async () => {
    const violations = await ARCH001.validate(ctx('arch001-missing'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('@its/chassislibs'))).toBe(true);
  });

  test('autoFixAvailable is true on violation', async () => {
    const violations = await ARCH001.validate(ctx('arch001-missing'), cfg);
    expect(violations.every((v) => v.autoFixAvailable)).toBe(true);
  });
});

// ─── ARCH-002 ─────────────────────────────────────────────────────────────────

describe('ARCH-002: entry point pattern', () => {
  test('no violations when composeRoutes and buildRouter are imported and called', async () => {
    const violations = await ARCH002.validate(ctx('arch002-valid'), cfg);
    expect(violations).toHaveLength(0);
  });
  test('no violations when composeRoutes and buildRouter are imported with aliases', async () => {
    const violations = await ARCH002.validate(ctx('arch002-aliased'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('detects missing chassis imports in src/index.ts', async () => {
    const violations = await ARCH002.validate(ctx('arch002-missing'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('composeRoutes'))).toBe(true);
  });

  test('detects composeRoutes called with a flat routes array', async () => {
    const violations = await ARCH002.validate(ctx('arch002-flat-routes'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('flat routes array'))).toBe(true);
  });

  test('auto-fix uses ./router.js when only src/router.ts exists', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-arch002-fix-'));
    const fixtureRoot = join(FIXTURES, 'arch002-fix-root-router');
    const projectRoot = join(tempRoot, 'arch002-fix-root-router');
    await cp(fixtureRoot, projectRoot, { recursive: true });

    try {
      const fixCtx: RuleContext = {
        projectRoot,
        tsConfigPath: join(projectRoot, 'tsconfig.json'),
        packageJson: {},
        projectType: 'service',
        genesisConfig: { version: '1.0' },
      };

      const fixes = await ARCH002.fix?.(fixCtx, cfg);
      expect((fixes ?? []).length).toBeGreaterThan(0);

      const updatedIndex = await readFile(join(projectRoot, 'src', 'index.ts'), 'utf-8');
      expect(updatedIndex).toContain("import { routes } from './router.js';");
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

// ─── ARCH-003 ─────────────────────────────────────────────────────────────────

describe('ARCH-003: no AWS SDK in lib/core', () => {
  test('no violations when lib files have no @aws-sdk imports', async () => {
    const violations = await ARCH003.validate(ctx('arch003-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('warning when lib file imports @aws-sdk/*', async () => {
    const violations = await ARCH003.validate(ctx('arch003-violation'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.severity).toBe('warning');
    expect(violations[0]!.message).toContain('@aws-sdk/client-dynamodb');
  });
});

// ─── ARCH-004 ─────────────────────────────────────────────────────────────────

describe('ARCH-004: typed error strategy', () => {
  test('no violations when handler uses http-errors', async () => {
    const violations = await ARCH004.validate(ctx('arch004-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when handler does not import http-errors', async () => {
    const violations = await ARCH004.validate(ctx('arch004-handler-violation'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('http-errors');
  });

  test('error when lib file imports http-errors', async () => {
    const violations = await ARCH004.validate(ctx('arch004-lib-violation'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('http-errors');
  });

  test('error when controller uses errorResponse wrapper', async () => {
    const violations = await ARCH004.validate(ctx('arch004-controller-error-response'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('errorResponse'))).toBe(true);
  });
});

// ─── ARCH-005 ─────────────────────────────────────────────────────────────────

describe('ARCH-005: router-only', () => {
  test('no violations when router.ts has only route definitions', async () => {
    const violations = await ARCH005.validate(ctx('arch005-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when router.ts contains function declarations', async () => {
    const violations = await ARCH005.validate(ctx('arch005-violation'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toContain('handler function');
  });

  test('error when src/api/routes file contains local handler implementation', async () => {
    const violations = await ARCH005.validate(ctx('arch005-routes-inline-handler'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('Route file declares handler function'))).toBe(true);
  });

  test('returns no violations when template.yaml does not exist (graceful)', async () => {
    // No router.ts in arch001-valid, should return empty
    const violations = await ARCH005.validate(ctx('arch001-valid'), cfg);
    expect(violations).toHaveLength(0);
  });
});

// ─── ARCH-006 ─────────────────────────────────────────────────────────────────

describe('ARCH-006: one handler per file, name matches', () => {
  test('no violations when handler name matches filename', async () => {
    const violations = await ARCH006.validate(ctx('arch006-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when exported name does not match filename', async () => {
    const violations = await ARCH006.validate(ctx('arch006-violation'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('handleCreate');
    expect(violations[0]!.message).toContain('createUser');
  });

  test('violation has autoFixAvailable: true', async () => {
    const violations = await ARCH006.validate(ctx('arch006-violation'), cfg);
    expect(violations[0]!.autoFixAvailable).toBe(true);
  });
});

// ─── ARCH-007 ─────────────────────────────────────────────────────────────────

describe('ARCH-007: one Lambda per bounded context', () => {
  test('no violations when template.yaml has one function', async () => {
    const violations = await ARCH007.validate(ctx('arch007-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('warning when template.yaml declares multiple functions', async () => {
    const violations = await ARCH007.validate(ctx('arch007-violation'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.severity).toBe('warning');
    expect(violations[0]!.message).toContain('2 Lambda functions');
  });

  test('no violations when template.yaml is absent', async () => {
    const violations = await ARCH007.validate(ctx('arch001-valid'), cfg);
    expect(violations).toHaveLength(0);
  });
});

// ─── ARCH-008 ─────────────────────────────────────────────────────────────────

describe('ARCH-008: no Lambda-to-Lambda; ApiKeyRequired', () => {
  test('no violations for compliant template', async () => {
    const violations = await ARCH008.validate(ctx('arch008-valid'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when API event lacks ApiKeyRequired: true', async () => {
    const violations = await ARCH008.validate(ctx('arch008-no-api-key'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('ApiKeyRequired');
  });

  test('no violations when public /health and /warmup probes omit the API key', async () => {
    const violations = await ARCH008.validate(ctx('arch008-public-health'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when IAM policy grants lambda:InvokeFunction', async () => {
    const violations = await ARCH008.validate(ctx('arch008-lambda-invoke'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('lambda:InvokeFunction');
  });
});
