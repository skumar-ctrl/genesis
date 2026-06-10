import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { SETUP001 } from './SETUP-001.js';
import { SETUP002 } from './SETUP-002.js';
import { SETUP003 } from './SETUP-003.js';
import { SETUP004 } from './SETUP-004.js';
import { SETUP005 } from './SETUP-005.js';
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

const ALL_RULES = [SETUP001, SETUP002, SETUP003, SETUP004, SETUP005];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('SETUP rules metadata invariants', () => {
  for (const rule of ALL_RULES) {
    test(`${rule.metadata.id} has configSchema and defaultConfig`, () => {
      expect(rule.configSchema).toBeDefined();
      expect(rule.defaultConfig).toBeDefined();
    });

    test(`${rule.metadata.id} explain() returns non-empty string`, () => {
      expect(rule.explain().length).toBeGreaterThan(0);
    });
  }
});

// ─── SETUP-001 ────────────────────────────────────────────────────────────────

describe('SETUP-001: Setup script present', () => {
  test('no violations when scripts/setup.cjs exists', async () => {
    const v = await SETUP001.validate(ctx('setup-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when no setup script exists', async () => {
    const v = await SETUP001.validate(ctx('setup001-no-setup'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('SETUP-001');
  });
});

// ─── SETUP-002 ────────────────────────────────────────────────────────────────

describe('SETUP-002: Required developer scripts present', () => {
  test('no violations when all developer scripts exist', async () => {
    const v = await SETUP002.validate(ctx('setup-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violations when auth-azure.sh, check-docs.cjs, verify-setup.cjs are missing', async () => {
    const v = await SETUP002.validate(ctx('setup002-no-scripts'), cfg);
    expect(v.length).toBe(3);
    expect(v.every((x) => x.ruleId === 'SETUP-002')).toBe(true);
  });
});

// ─── SETUP-003 ────────────────────────────────────────────────────────────────

describe('SETUP-003: Developer documentation files', () => {
  test('no violations when DEV_SETUP.md, .env.example, .npmrc.example exist', async () => {
    const v = await SETUP003.validate(ctx('setup-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violations when documentation files are missing', async () => {
    const v = await SETUP003.validate(ctx('setup003-no-docs'), cfg);
    expect(v.length).toBe(3);
    expect(v.every((x) => x.ruleId === 'SETUP-003')).toBe(true);
  });
});

// ─── SETUP-004 ────────────────────────────────────────────────────────────────

describe('SETUP-004: All required npm scripts present', () => {
  test('no violations when all required scripts are present', async () => {
    const v = await SETUP004.validate(ctx('setup-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violations when npm scripts are missing', async () => {
    const v = await SETUP004.validate(ctx('setup004-no-npm-scripts'), cfg);
    expect(v.length).toBeGreaterThan(5);
    expect(v.every((x) => x.ruleId === 'SETUP-004')).toBe(true);
    expect(v.some((x) => x.message.includes('precommit'))).toBe(true);
  });

  test('no violation with custom requiredScripts matching available scripts', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: { requiredScripts: ['test'] } };
    const v = await SETUP004.validate(ctx('setup004-no-npm-scripts'), customCfg);
    expect(v).toHaveLength(0);
  });
});

// ─── SETUP-005 ────────────────────────────────────────────────────────────────

describe('SETUP-005: Build script includes lint and test', () => {
  test('no violations when build includes lint and test', async () => {
    const v = await SETUP005.validate(ctx('setup-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when build script is missing lint and test', async () => {
    const v = await SETUP005.validate(ctx('setup005-bad-build'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('SETUP-005');
    expect(v[0]!.message).toMatch(/lint.*test|test.*lint/i);
  });
});
