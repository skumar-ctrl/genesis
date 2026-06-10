import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { PROD001 } from './PROD-001.js';
import { PROD002 } from './PROD-002.js';
import { PROD003 } from './PROD-003.js';
import { PROD004 } from './PROD-004.js';
import { PROD005 } from './PROD-005.js';
import { PROD006 } from './PROD-006.js';
import { PROD007 } from './PROD-007.js';
import { PROD008 } from './PROD-008.js';
import { PROD009 } from './PROD-009.js';
import type { RuleContext, ResolvedRuleConfig } from '@genesis/engine';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(__dirname, '__fixtures__');

function ctx(name: string, overrides: Partial<RuleContext> = {}): RuleContext {
  return {
    projectRoot: join(FIXTURES, name),
    tsConfigPath: join(FIXTURES, name, 'tsconfig.json'),
    packageJson: {},
    projectType: 'production-service',
    genesisConfig: { version: '1.0' },
    ...overrides,
  };
}

const cfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: {} };

const ALL_RULES = [PROD001, PROD002, PROD003, PROD004, PROD005, PROD006, PROD007, PROD008, PROD009];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('PROD rules metadata invariants', () => {
  for (const rule of ALL_RULES) {
    test(`${rule.metadata.id} has configSchema and defaultConfig`, () => {
      expect(rule.configSchema).toBeDefined();
      expect(rule.defaultConfig).toBeDefined();
    });

    test(`${rule.metadata.id} explain() returns non-empty string`, () => {
      expect(rule.explain().length).toBeGreaterThan(0);
    });

    test(`${rule.metadata.id} applies to production-service`, () => {
      expect(rule.metadata.appliesTo).toContain('production-service');
    });
  }
});

// ─── PROD-001 ─────────────────────────────────────────────────────────────────

describe('PROD-001: Correlation ID propagated', () => {
  test('no violations when X-Correlation-ID is present in src', async () => {
    const v = await PROD001.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when no correlation ID usage found', async () => {
    const v = await PROD001.validate(ctx('prod001-no-correlation'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-001');
  });
});

// ─── PROD-002 ─────────────────────────────────────────────────────────────────

describe('PROD-002: GET /metrics endpoint present', () => {
  test('no violations when /metrics handler exists', async () => {
    const v = await PROD002.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when no /metrics endpoint found', async () => {
    const v = await PROD002.validate(ctx('prod002-no-metrics'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-002');
  });
});

// ─── PROD-003 ─────────────────────────────────────────────────────────────────

describe('PROD-003: Enhanced /health checks', () => {
  test('no violations when health handler checks DynamoDB', async () => {
    const v = await PROD003.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when health handler is static', async () => {
    const v = await PROD003.validate(ctx('prod003-shallow-health'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-003');
  });
});

// ─── PROD-004 ─────────────────────────────────────────────────────────────────

describe('PROD-004: DynamoDB KMS encryption', () => {
  test('no violations when DynamoDB table has KMS encryption', async () => {
    const v = await PROD004.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when DynamoDB table lacks SSESpecification', async () => {
    const v = await PROD004.validate(ctx('prod004-no-kms'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-004');
  });

  test('no violations when template has no DynamoDB tables', async () => {
    const v = await PROD004.validate(ctx('prod006-no-dlq'), cfg);
    expect(v).toHaveLength(0);
  });
});

// ─── PROD-005 ─────────────────────────────────────────────────────────────────

describe('PROD-005: GDPR endpoints present', () => {
  test('no violations when GDPR endpoints exist in src', async () => {
    const v = await PROD005.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violations when GDPR endpoints are missing', async () => {
    const v = await PROD005.validate(ctx('prod005-no-gdpr'), cfg);
    expect(v.length).toBe(2);
    expect(v.every((x) => x.ruleId === 'PROD-005')).toBe(true);
    expect(v.some((x) => x.message.includes('/admin/gdpr/anonymize'))).toBe(true);
    expect(v.some((x) => x.message.includes('/admin/gdpr/user-data'))).toBe(true);
  });
});

// ─── PROD-006 ─────────────────────────────────────────────────────────────────

describe('PROD-006: DLQ on all SQS queues', () => {
  test('no violations when all queues have RedrivePolicy', async () => {
    const v = await PROD006.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when SQS queue has no RedrivePolicy', async () => {
    const v = await PROD006.validate(ctx('prod006-no-dlq'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-006');
    expect(v[0]!.message).toContain('OrderQueue');
  });
});

// ─── PROD-007 ─────────────────────────────────────────────────────────────────

describe('PROD-007: Replay endpoint for DLQs', () => {
  test('no violations when replay handler exists', async () => {
    const v = await PROD007.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when DLQ exists but no replay handler', async () => {
    const v = await PROD007.validate(ctx('prod007-no-replay'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-007');
  });

  test('no violations when template has no DLQs', async () => {
    const v = await PROD007.validate(ctx('prod004-no-kms'), cfg);
    expect(v).toHaveLength(0);
  });
});

// ─── PROD-008 ─────────────────────────────────────────────────────────────────

describe('PROD-008: DynamoDB PITR enabled', () => {
  test('no violations when PITR is enabled', async () => {
    const v = await PROD008.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when DynamoDB table has no PITR', async () => {
    const v = await PROD008.validate(ctx('prod008-no-pitr'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-008');
    expect(v[0]!.message).toContain('UserTable');
  });
});

// ─── PROD-009 ─────────────────────────────────────────────────────────────────

describe('PROD-009: README documents RTO and RPO', () => {
  test('no violations when README has RTO and RPO', async () => {
    const v = await PROD009.validate(ctx('prod-compliant'), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when README lacks RTO/RPO', async () => {
    const v = await PROD009.validate(ctx('prod009-no-rto'), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('PROD-009');
    expect(v[0]!.severity).toBe('warning');
  });
});
