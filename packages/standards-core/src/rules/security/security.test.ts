import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { SEC001 } from './SEC-001.js';
import { SEC002 } from './SEC-002.js';
import { SEC003 } from './SEC-003.js';
import type { RuleContext, ResolvedRuleConfig } from '@genesis/engine';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(__dirname, '__fixtures__');

function ctx(name: string, extra?: Partial<RuleContext>): RuleContext {
  return {
    projectRoot: join(FIXTURES, name),
    tsConfigPath: join(FIXTURES, name, 'tsconfig.json'),
    packageJson: {},
    projectType: 'service',
    genesisConfig: { version: '1.0' },
    ...extra,
  };
}

const cfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: {} };

const ALL_RULES = [SEC001, SEC002, SEC003];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('SEC rules metadata invariants', () => {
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

// ─── SEC-001 ──────────────────────────────────────────────────────────────────

describe('SEC-001: audit scripts present', () => {
  test('no violations when all audit scripts present', async () => {
    const v = await SEC001.validate(ctx('sec-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('errors when audit scripts missing', async () => {
    const v = await SEC001.validate(ctx('sec001-no-audit'), cfg);
    expect(v.length).toBeGreaterThanOrEqual(3);
    expect(v.some((x) => x.message.includes('audit:ci'))).toBe(true);
    expect(v.every((x) => x.autoFixAvailable)).toBe(true);
  });

  test('error when pipeline audit step uses continueOnError: true', async () => {
    const v = await SEC001.validate(ctx('sec001-audit-continue-on-error'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v.some((x) => x.message.includes('continueOnError: true'))).toBe(true);
  });
});

// ─── SEC-002 ──────────────────────────────────────────────────────────────────

describe('SEC-002: no ^ or ~ version ranges', () => {
  test('no violations when all deps pinned', async () => {
    const v = await SEC002.validate(ctx('sec-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('errors when ^ or ~ ranges in production deps', async () => {
    const v = await SEC002.validate(ctx('sec002-ranges'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toMatch(/\^|~/);
  });

  test('no violations when matching allowedPatterns', async () => {
    const customCfg: ResolvedRuleConfig = {
      enabled: true, severity: 'error', config: { allowedPatterns: ['^workspace:'] },
    };
    const v = await SEC002.validate(ctx('sec002-allowedpatterns'), customCfg);
    expect(v).toHaveLength(0);
  });
});

// ─── SEC-003 ──────────────────────────────────────────────────────────────────

describe('SEC-003: npm ci in pipeline', () => {
  test('no violations when npm ci used', async () => {
    const pipelinePath = join(FIXTURES, 'sec-compliant', 'azure-pipelines.yml');
    const v = await SEC003.validate(ctx('sec-compliant', { pipelinePath } as unknown as Partial<RuleContext>), cfg);
    expect(v).toHaveLength(0);
  });

  test('warning when npm install used in pipeline', async () => {
    const pipelinePath = join(FIXTURES, 'sec003-npm-install', 'azure-pipelines.yml');
    const v = await SEC003.validate(ctx('sec003-npm-install', { pipelinePath } as unknown as Partial<RuleContext>), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('npm install');
  });

  test('returns empty array when pipelinePath is undefined', async () => {
    const v = await SEC003.validate(ctx('sec-compliant'), cfg);
    expect(v).toHaveLength(0);
  });
});
