import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import type { ResolvedRuleConfig, RuleContext } from '@genesis/engine';
import { SYNC001 } from './SYNC-001.js';
import { SYNC002 } from './SYNC-002.js';
import { SYNC003 } from './SYNC-003.js';
import { SYNC004 } from './SYNC-004.js';
import { SYNC005 } from './SYNC-005.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(__dirname, '__fixtures__');

const cfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: {} };

function ctx(name: string, options: { syncEnabled?: boolean } = {}): RuleContext {
  return {
    projectRoot: join(FIXTURES, name),
    tsConfigPath: join(FIXTURES, name, 'tsconfig.json'),
    packageJson: {},
    projectType: 'service',
    genesisConfig: {
      version: '1.0',
      sync: {
        enabled: options.syncEnabled ?? true,
      },
    },
  };
}

const allRules = [SYNC001, SYNC002, SYNC003, SYNC004, SYNC005];

describe('SYNC rules metadata invariants', () => {
  for (const rule of allRules) {
    test(`${rule.metadata.id} has configSchema and defaultConfig`, () => {
      expect(rule.configSchema).toBeDefined();
      expect(rule.defaultConfig).toBeDefined();
    });

    test(`${rule.metadata.id} explain() returns non-empty string`, () => {
      expect(rule.explain().length).toBeGreaterThan(0);
    });
  }
});

describe('SYNC-001: Routes must be documented in OpenAPI', () => {
  test('no violations when all routes are documented', async () => {
    const violations = await SYNC001.validate(ctx('sync-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('reports route missing from docs/openapi.yaml', async () => {
    const violations = await SYNC001.validate(ctx('sync001-undocumented-route'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('is not defined in docs/openapi.yaml');
  });

  test('no violations when sync is disabled', async () => {
    const violations = await SYNC001.validate(ctx('sync001-undocumented-route', { syncEnabled: false }), cfg);
    expect(violations).toHaveLength(0);
  });
});

describe('SYNC-002: Every operation has generated artifacts', () => {
  test('no violations when route, handler, DTO, and service artifacts exist', async () => {
    const violations = await SYNC002.validate(ctx('sync-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('reports missing route/handler/DTO/service artifacts', async () => {
    const violations = await SYNC002.validate(ctx('sync002-missing-artifacts'), cfg);
    expect(violations.length).toBeGreaterThanOrEqual(4);
    expect(violations.some((v) => v.message.includes('missing route registration'))).toBe(true);
    expect(violations.some((v) => v.message.includes('missing handler artifact'))).toBe(true);
    expect(violations.some((v) => v.message.includes('missing operation DTO artifact'))).toBe(true);
    expect(violations.some((v) => v.message.includes('Entity service for operation'))).toBe(true);
  });
});

describe('SYNC-003: Entity artifacts match entity schemas', () => {
  test('no violations when entity model/repository/table artifacts are present', async () => {
    const violations = await SYNC003.validate(ctx('sync-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('reports missing repository/table artifacts and mismatched model field signatures', async () => {
    const violations = await SYNC003.validate(ctx('sync003-missing-entity-artifacts'), cfg);
    expect(violations.length).toBeGreaterThanOrEqual(3);
    expect(violations.some((v) => v.message.includes('missing generated repository artifact'))).toBe(true);
    expect(violations.some((v) => v.message.includes('missing DynamoDB table resource'))).toBe(true);
    expect(
      violations.some((v) => v.message.includes('field total does not match expected generated model signature')),
    ).toBe(true);
  });
});

describe('SYNC-004: Managed generated files should not drift', () => {
  test('no violations when sync manifest is absent', async () => {
    const violations = await SYNC004.validate(ctx('sync-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('warning when managed artifact hash differs from manifest hash', async () => {
    const violations = await SYNC004.validate(ctx('sync004-manifest-drift'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.severity).toBe('warning');
    expect(violations[0]!.message).toContain('Managed artifact hash drift detected');
  });
});

describe('SYNC-005: Operation DTO artifacts match OpenAPI-derived contracts', () => {
  test('no violations when operation DTO artifacts align with contracts', async () => {
    const violations = await SYNC005.validate(ctx('sync-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('reports operation DTO type drift', async () => {
    const violations = await SYNC005.validate(ctx('sync005-type-drift'), cfg);
    expect(violations).toHaveLength(1);
    expect(
      violations.some((v) => v.message.includes('Type drift detected for CreateOrderRequest in operation createOrder')),
    ).toBe(true);
  });
});
