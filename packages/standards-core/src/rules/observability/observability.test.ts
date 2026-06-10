import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { OBS001 } from './OBS-001.js';
import { OBS002 } from './OBS-002.js';
import { OBS003 } from './OBS-003.js';
import { OBS004 } from './OBS-004.js';
import { OBS005 } from './OBS-005.js';
import { OBS006 } from './OBS-006.js';
import { OBS007 } from './OBS-007.js';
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

const ALL_RULES = [OBS001, OBS002, OBS003, OBS004, OBS005, OBS006, OBS007];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('OBS rules metadata invariants', () => {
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

// ─── OBS-001 ──────────────────────────────────────────────────────────────────

describe('OBS-001: no console logging', () => {
  test('no violations when logger is used', async () => {
    const v = await OBS001.validate(ctx('obs-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when console.log detected', async () => {
    const v = await OBS001.validate(ctx('obs001-console'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.autoFixAvailable).toBe(true);
  });
});

// ─── OBS-002 ──────────────────────────────────────────────────────────────────

describe('OBS-002: X-Ray Tracing Active in template.yaml', () => {
  test('no violations when Tracing: Active is set', async () => {
    const v = await OBS002.validate(ctx('obs-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when Tracing is missing', async () => {
    const v = await OBS002.validate(ctx('obs002-no-tracing'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('Tracing');
    expect(v[0]!.autoFixAvailable).toBe(true);
  });

  test('no violations when template includes CloudFormation tags and Tracing is Active', async () => {
    const v = await OBS002.validate(ctx('obs002-cfn-tags'), cfg);
    expect(v).toHaveLength(0);
  });
});

// ─── OBS-003 ──────────────────────────────────────────────────────────────────

describe('OBS-003: subsegments in finally; no PII in annotations', () => {
  test('no violations when compliant', async () => {
    const warnCfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: {} };
    const v = await OBS003.validate(ctx('obs-compliant'), warnCfg);
    expect(v).toHaveLength(0);
  });

  test('warning when PII in annotation', async () => {
    const v = await OBS003.validate(ctx('obs003-pii-annotation'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message.toLowerCase()).toMatch(/pii|annotation/);
  });
});

// ─── OBS-004 ──────────────────────────────────────────────────────────────────

describe('OBS-004: no process.env for secrets', () => {
  test('no violations when compliant', async () => {
    const v = await OBS004.validate(ctx('obs-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when process.env used for secrets', async () => {
    const v = await OBS004.validate(ctx('obs004-process-env'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toMatch(/process\.env/);
  });
});

// ─── OBS-005 ──────────────────────────────────────────────────────────────────

describe('OBS-005: SSM naming convention', () => {
  test('no violations when compliant', async () => {
    const v = await OBS005.validate(ctx('obs-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when SSM path has insufficient segments', async () => {
    const v = await OBS005.validate(ctx('obs005-bad-ssm'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('/secrets/db-url');
  });
});

// ─── OBS-006 ──────────────────────────────────────────────────────────────────

describe('OBS-006: SSM params individually stored', () => {
  test('no violations when compliant', async () => {
    const v = await OBS006.validate(ctx('obs-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when JSON.parse used on SSM value', async () => {
    const v = await OBS006.validate(ctx('obs006-json-blob'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('JSON.parse');
  });
});

// ─── OBS-007 ──────────────────────────────────────────────────────────────────

describe('OBS-007: ChassisLibs HTTP clients only', () => {
  test('no violations when RESTClient used', async () => {
    const v = await OBS007.validate(ctx('obs-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when axios imported', async () => {
    const v = await OBS007.validate(ctx('obs007-axios'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('axios');
    expect(v[0]!.autoFixAvailable).toBe(true);
  });
});
