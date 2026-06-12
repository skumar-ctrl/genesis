import { describe, test, expect } from '@jest/globals';
import { cp, mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { INFRA001 } from './INFRA-001.js';
import { INFRA002 } from './INFRA-002.js';
import { INFRA003 } from './INFRA-003.js';
import { INFRA004 } from './INFRA-004.js';
import { INFRA005 } from './INFRA-005.js';
import { INFRA006 } from './INFRA-006.js';
import { INFRA007 } from './INFRA-007.js';
import { INFRA008 } from './INFRA-008.js';
import { INFRA009 } from './INFRA-009.js';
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

const ALL_RULES = [INFRA001, INFRA002, INFRA003, INFRA004, INFRA005, INFRA006, INFRA007, INFRA008, INFRA009];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('INFRA rules metadata invariants', () => {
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

    test(`${rule.metadata.id} applies to at least one project type`, () => {
      expect(rule.metadata.appliesTo.length).toBeGreaterThan(0);
    });
  }
});

// ─── INFRA-001 ────────────────────────────────────────────────────────────────

describe('INFRA-001: no CDK imports', () => {
  test('no violations when no CDK in compliant fixture', async () => {
    const v = await INFRA001.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when CDK package imported', async () => {
    const v = await INFRA001.validate(ctx('infra001-cdk'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('aws-cdk-lib');
  });
});

// ─── INFRA-002 ────────────────────────────────────────────────────────────────

describe('INFRA-002: no aws-sdk v2', () => {
  test('no violations when using @aws-sdk/* v3', async () => {
    const v = await INFRA002.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when aws-sdk v2 imported', async () => {
    const v = await INFRA002.validate(ctx('infra002-awssdkv2'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('aws-sdk');
    expect(v[0]!.autoFixAvailable).toBe(true);
  });
});

// ─── INFRA-003 ────────────────────────────────────────────────────────────────

describe('INFRA-003: tsconfig required flags', () => {
  test('no violations when all flags present', async () => {
    const v = await INFRA003.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when required flags missing', async () => {
    const v = await INFRA003.validate(ctx('infra003-bad-tsconfig'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('strict');
    expect(v.some((violation) => violation.message.includes('noFallthroughCasesInSwitch'))).toBe(true);
    expect(v.some((violation) => violation.message.includes('skipLibCheck'))).toBe(true);
  });

  test('validates extra flag added via config', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: { requiredFlags: ['strict', 'myCustomFlag'] } };
    const v = await INFRA003.validate(ctx('infra-compliant'), customCfg);
    expect(v.some((x) => x.message.includes('myCustomFlag'))).toBe(true);
  });
});

// ─── INFRA-004 ────────────────────────────────────────────────────────────────

describe('INFRA-004: "type": "module" required', () => {
  test('no violations when type is module', async () => {
    const v = await INFRA004.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when type is missing', async () => {
    const v = await INFRA004.validate(ctx('infra004-no-module'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('"type"');
    expect(v[0]!.autoFixAvailable).toBe(true);
  });
});

// ─── INFRA-005 ────────────────────────────────────────────────────────────────

describe('INFRA-005: .js extension on imports', () => {
  test('no violations when .js extension used', async () => {
    const v = await INFRA005.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when .js extension missing', async () => {
    const v = await INFRA005.validate(ctx('infra005-no-js-ext'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.autoFixAvailable).toBe(true);
  });
});

// ─── INFRA-006 ────────────────────────────────────────────────────────────────

describe('INFRA-006: ESLint config with required rules', () => {
  test('no violations when ESLint config has all rules', async () => {
    const v = await INFRA006.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when ESLint config is missing', async () => {
    const v = await INFRA006.validate(ctx('infra006-no-eslint'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.autoFixAvailable).toBe(true);
  });

  test('error when required rules are downgraded to warning', async () => {
    const v = await INFRA006.validate(ctx('infra006-warn-downgrade'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v.some((violation) => violation.message.includes('downgraded to warning'))).toBe(true);
  });
});

// ─── INFRA-007 ────────────────────────────────────────────────────────────────

describe('INFRA-007: .prettierrc present', () => {
  test('no violations when .prettierrc exists', async () => {
    const v = await INFRA007.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when .prettierrc missing', async () => {
    const v = await INFRA007.validate(ctx('infra007-no-prettier'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.autoFixAvailable).toBe(true);
  });
});

// ─── INFRA-008 ────────────────────────────────────────────────────────────────

describe('INFRA-008: package name is scoped', () => {
  test('no violations when name is @its/ scoped', async () => {
    const v = await INFRA008.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when name is not scoped', async () => {
    const v = await INFRA008.validate(ctx('infra008-bad-scope'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('@its');
  });

  test('no violations with custom scope config', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: { packageScope: '@myorg' } };
    // infra008-bad-scope has name "user-service" — also violates @myorg scope
    const v = await INFRA008.validate(ctx('infra008-bad-scope'), customCfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('@myorg');
  });
});

// ─── INFRA-009 ────────────────────────────────────────────────────────────────

describe('INFRA-009: @middy/* consistent major version', () => {
  test('no violations when all middy packages same major', async () => {
    const v = await INFRA009.validate(ctx('infra-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when middy packages have mixed major versions', async () => {
    const v = await INFRA009.validate(ctx('infra009-middy-mismatch'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toMatch(/@middy\//);
    expect(v[0]!.autoFixAvailable).toBe(true);
  });

  test('fix pins corrected middy versions exactly', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-infra009-fix-'));
    const projectRoot = join(tempRoot, 'project');
    await cp(join(FIXTURES, 'infra009-middy-mismatch'), projectRoot, { recursive: true });

    try {
      expect(INFRA009.fix).toBeDefined();
      const fixResults = await INFRA009.fix!(
        {
          ...ctx('infra009-middy-mismatch'),
          projectRoot,
        },
        cfg,
      );
      const packageJson = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf-8')) as {
        dependencies?: Record<string, string>;
      };

      expect(fixResults.length).toBeGreaterThan(0);
      expect(packageJson.dependencies?.['@middy/validator']).toBe('6.0.0');
      expect(packageJson.dependencies?.['@middy/http-json-body-parser']).toBe('6.0.0');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
