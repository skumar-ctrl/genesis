import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { DATA001 } from './DATA-001.js';
import { DATA002 } from './DATA-002.js';
import { DATA003 } from './DATA-003.js';
import { DATA004 } from './DATA-004.js';
import { DATA005 } from './DATA-005.js';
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

const ALL_RULES = [DATA001, DATA002, DATA003, DATA004, DATA005];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('DATA rules metadata invariants', () => {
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

// ─── DATA-001 ──────────────────────────────────────────────────────────────────

describe('DATA-001: ULID for IDs', () => {
  test('no violations when ulid is used', async () => {
    const v = await DATA001.validate(ctx('data-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when uuid v4 is used', async () => {
    const v = await DATA001.validate(ctx('data001-uuid'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('UUID v4');
  });

  test('error when uuid format appears in route/schema/OpenAPI contracts', async () => {
    const v = await DATA001.validate(ctx('data001-uuid-format'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v.some((violation) => violation.message.includes('format'))).toBe(true);
  });
});

// ─── DATA-002 ──────────────────────────────────────────────────────────────────

describe('DATA-002: createdAt and updatedAt required', () => {
  test('no violations when timestamps present', async () => {
    const v = await DATA002.validate(ctx('data-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when DynamoDB write lacks timestamps', async () => {
    const v = await DATA002.validate(ctx('data002-no-timestamps'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toMatch(/createdAt|updatedAt/);
  });
});

// ─── DATA-003 ──────────────────────────────────────────────────────────────────

describe('DATA-003: one table per entity', () => {
  test('no violations when single entity per file', async () => {
    const v = await DATA003.validate(ctx('data-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when multiple entity prefix patterns in same file', async () => {
    const v = await DATA003.validate(ctx('data003-shared-table'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('shared-table');
  });
});

// ─── DATA-004 ──────────────────────────────────────────────────────────────────

describe('DATA-004: no ORM frameworks', () => {
  test('no violations when no ORM in package.json', async () => {
    const v = await DATA004.validate(ctx('data-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when ORM package declared', async () => {
    const v = await DATA004.validate(ctx('data004-orm'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('typeorm');
  });
});

// ─── DATA-005 ──────────────────────────────────────────────────────────────────

describe('DATA-005: conditional expressions on writes', () => {
  test('no violations when ConditionExpression present', async () => {
    const v = await DATA005.validate(ctx('data-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('error when DynamoDB write lacks ConditionExpression', async () => {
    const v = await DATA005.validate(ctx('data005-no-conditional'), cfg);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.message).toContain('ConditionExpression');
  });
});
