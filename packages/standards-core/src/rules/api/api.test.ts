import { describe, test, expect } from '@jest/globals';
import { cp, mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { API001 } from './API-001.js';
import { API002 } from './API-002.js';
import { API003 } from './API-003.js';
import { API004 } from './API-004.js';
import { API005 } from './API-005.js';
import { API006 } from './API-006.js';
import { API007 } from './API-007.js';
import { API008 } from './API-008.js';
import { API009 } from './API-009.js';
import { API010 } from './API-010.js';
import { API011 } from './API-011.js';
import { API012 } from './API-012.js';
import { API013 } from './API-013.js';
import { API014 } from './API-014.js';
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

const ALL_RULES = [API001, API002, API003, API004, API005, API006, API007, API008,
  API009, API010, API011, API012, API013, API014];

describe('API rules metadata invariants', () => {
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

// ─── API-001 ──────────────────────────────────────────────────────────────────

describe('API-001: docs/openapi.yaml present', () => {
  test('no violations when docs/openapi.yaml exists', async () => {
    const violations = await API001.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when docs/openapi.yaml is missing', async () => {
    const violations = await API001.validate(ctx('api001-missing'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('docs/openapi.yaml');
  });

  test('autoFixAvailable is true on violation', async () => {
    const violations = await API001.validate(ctx('api001-missing'), cfg);
    expect(violations[0]!.autoFixAvailable).toBe(true);
  });

  test('error when route is not documented in OpenAPI paths', async () => {
    const violations = await API001.validate(ctx('api001-drift'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toContain('missing from docs/openapi.yaml paths');
  });

  test('error when route method is missing from documented OpenAPI path', async () => {
    const violations = await API001.validate(ctx('api001-method-drift'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('missing method'))).toBe(true);
  });

  test('error when handler envelope response shape drifts from OpenAPI response schema', async () => {
    const violations = await API001.validate(ctx('api001-envelope-drift'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('handler returns envelope fields'))).toBe(true);
  });
});

// ─── API-002 ──────────────────────────────────────────────────────────────────

describe('API-002: docs scripts baseline', () => {
  test('no violations when scripts are present', async () => {
    const violations = await API002.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('errors for each missing script', async () => {
    const violations = await API002.validate(ctx('api002-missing'), cfg);
    expect(violations.length).toBeGreaterThanOrEqual(3);
    expect(violations.some((v) => v.message.includes('docs:validate'))).toBe(true);
    expect(violations.some((v) => v.message.includes('docs:serve'))).toBe(true);
    expect(violations.some((v) => v.message.includes('docs:bundle'))).toBe(true);
  });

  test('autoFixAvailable is true on violations', async () => {
    const violations = await API002.validate(ctx('api002-missing'), cfg);
    expect(violations.every((v) => v.autoFixAvailable)).toBe(true);
  });
});

// ─── API-003 ──────────────────────────────────────────────────────────────────

describe('API-003: pathParams required for parameterised routes', () => {
  test('no violations when pathParams declared', async () => {
    const violations = await API003.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when path params present but pathParams missing', async () => {
    const violations = await API003.validate(ctx('api003-no-params'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toContain('pathParams');
  });

  test('error when id-like path/query params are missing explicit format constraints', async () => {
    const violations = await API003.validate(ctx('api003-no-format'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('format constraint'))).toBe(true);
  });
});

// ─── API-004 ──────────────────────────────────────────────────────────────────

describe('API-004: src/schemas/ directory present', () => {
  test('no violations when src/schemas/ exists', async () => {
    const violations = await API004.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when src/schemas/ is missing', async () => {
    const violations = await API004.validate(ctx('api004-no-schemas'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('src/schemas/');
  });

  test('autoFixAvailable is true', async () => {
    const violations = await API004.validate(ctx('api004-no-schemas'), cfg);
    expect(violations[0]!.autoFixAvailable).toBe(true);
  });

  test('error when src/schemas/ only contains TypeScript schema files', async () => {
    const violations = await API004.validate(ctx('api004-ts-schema-files'), cfg);
    expect(violations.length).toBeGreaterThan(1);
    expect(violations.some((v) => v.message.includes('does not contain any JSON schema files'))).toBe(true);
    expect(violations.some((v) => v.message.includes('TypeScript schema source detected'))).toBe(true);
  });
});

// ─── API-005 ──────────────────────────────────────────────────────────────────

describe('API-005: requestSchema and responseSchema on routes', () => {
  test('no violations when schemas declared', async () => {
    const violations = await API005.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('errors when requestSchema/responseSchema missing', async () => {
    const violations = await API005.validate(ctx('api005-no-schema-refs'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('responseSchema') || v.message.includes('requestSchema'))).toBe(true);
  });

  test('errors when bodySchema aliases or inline schemas are used', async () => {
    const violations = await API005.validate(ctx('api005-schema-alias-inline'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('bodySchema') || v.message.includes('inline schema'))).toBe(true);
  });

  test('errors when routes use legacy Route typing from chassislibs/router.js', async () => {
    const violations = await API005.validate(ctx('api005-legacy-route-type'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('legacy Route typing'))).toBe(true);
  });

  test('auto-fix rewrites inline $ref schemas into JSON imports', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-api005-fix-'));
    const fixtureRoot = join(FIXTURES, 'api005-inline-ref');
    const projectRoot = join(tempRoot, 'api005-inline-ref');
    await cp(fixtureRoot, projectRoot, { recursive: true });

    try {
      const inlineRefCtx: RuleContext = {
        projectRoot,
        tsConfigPath: join(projectRoot, 'tsconfig.json'),
        packageJson: {},
        projectType: 'service',
        genesisConfig: { version: '1.0' },
      };

      const beforeFix = await API005.validate(inlineRefCtx, cfg);
      expect(beforeFix.length).toBeGreaterThan(0);
      expect(beforeFix.some((v) => v.autoFixAvailable)).toBe(true);

      const fixes = await API005.fix?.(inlineRefCtx, cfg);
      expect((fixes ?? []).length).toBeGreaterThan(0);

      const afterFix = await API005.validate(inlineRefCtx, cfg);
      expect(afterFix).toHaveLength(0);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('auto-fix rewrites legacy Route typing to ExtendedRoute imports', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-api005-route-fix-'));
    const fixtureRoot = join(FIXTURES, 'api005-legacy-route-type');
    const projectRoot = join(tempRoot, 'api005-legacy-route-type');
    await cp(fixtureRoot, projectRoot, { recursive: true });

    try {
      const routeTypingCtx: RuleContext = {
        projectRoot,
        tsConfigPath: join(projectRoot, 'tsconfig.json'),
        packageJson: {},
        projectType: 'service',
        genesisConfig: { version: '1.0' },
      };

      const beforeFix = await API005.validate(routeTypingCtx, cfg);
      expect(beforeFix.length).toBeGreaterThan(0);
      expect(beforeFix.some((v) => v.autoFixAvailable)).toBe(true);

      const fixes = await API005.fix?.(routeTypingCtx, cfg);
      expect((fixes ?? []).length).toBeGreaterThan(0);

      const afterFix = await API005.validate(routeTypingCtx, cfg);
      expect(afterFix).toHaveLength(0);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

// ─── API-006 ──────────────────────────────────────────────────────────────────

describe('API-006: GET /health endpoint present', () => {
  test('no violations when GET /health exists', async () => {
    const violations = await API006.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when health route is missing', async () => {
    const violations = await API006.validate(ctx('api006-no-health'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('/health');
  });

  test('autoFixAvailable is true', async () => {
    const violations = await API006.validate(ctx('api006-no-health'), cfg);
    expect(violations[0]!.autoFixAvailable).toBe(true);
  });

  test('no violations when /health exists in nested src/api/routes files', async () => {
    const violations = await API006.validate(ctx('api006-nested-routes'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('marks missing /health as not auto-fixable when no supported router file exists', async () => {
    const violations = await API006.validate(ctx('api006-no-health-no-router'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.autoFixAvailable).toBe(false);
  });
});

// ─── API-007 ──────────────────────────────────────────────────────────────────

describe('API-007: GET /warmup (not POST)', () => {
  test('no violations when GET /warmup exists', async () => {
    const violations = await API007.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when warmup is POST', async () => {
    const violations = await API007.validate(ctx('api007-post-warmup'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('POST');
  });

  test('autoFixAvailable is true', async () => {
    const violations = await API007.validate(ctx('api007-post-warmup'), cfg);
    expect(violations[0]!.autoFixAvailable).toBe(true);
  });

  test('no violations when /warmup exists in nested src/api/routes files', async () => {
    const violations = await API007.validate(ctx('api006-nested-routes'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('marks missing /warmup as not auto-fixable', async () => {
    const violations = await API007.validate(ctx('api007-no-warmup-no-router'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.autoFixAvailable).toBe(false);
  });

  test('marks POST /warmup in unsupported route file as not auto-fixable', async () => {
    const violations = await API007.validate(ctx('api007-post-warmup-no-router'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.autoFixAvailable).toBe(false);
  });
});

// ─── API-008 ──────────────────────────────────────────────────────────────────

describe('API-008: URL paths use version prefix', () => {
  test('no violations when paths use /v1/', async () => {
    const violations = await API008.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when path lacks /v1/ prefix', async () => {
    const violations = await API008.validate(ctx('api008-no-version'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('/v1/');
  });

  test('no violations when versionPrefix config matches path', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'error', config: { versionPrefix: '/api/v2/' } };
    const violations = await API008.validate(ctx('api008-v2-prefix'), customCfg);
    expect(violations).toHaveLength(0);
  });

  test('violation when default prefix used with v2 path', async () => {
    const violations = await API008.validate(ctx('api008-v2-prefix'), cfg);
    expect(violations.length).toBeGreaterThan(0);
  });
});

// ─── API-009 ──────────────────────────────────────────────────────────────────

describe('API-009: singular resource names', () => {
  test('no violations when path uses singular noun', async () => {
    const violations = await API009.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when path uses plural noun', async () => {
    const violations = await API009.validate(ctx('api009-plural'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('users');
  });
});

// ─── API-010 ──────────────────────────────────────────────────────────────────

describe('API-010: no offset pagination', () => {
  test('no violations for cursor-based routes', async () => {
    const violations = await API010.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when queryParams includes page or limit', async () => {
    const violations = await API010.validate(ctx('api010-offset'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toMatch(/page|limit/);
  });
});

// ─── API-011 ──────────────────────────────────────────────────────────────────

describe('API-011: list responses include cursor pagination', () => {
  test('no violations when cursor and hasMore present', async () => {
    const warnCfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: {} };
    const violations = await API011.validate(ctx('api-compliant'), warnCfg);
    expect(violations).toHaveLength(0);
  });

  test('warning when list schema lacks pagination', async () => {
    const warnCfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: {} };
    const violations = await API011.validate(ctx('api011-no-cursor'), warnCfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toContain('pagination');
  });
});

// ─── API-012 ──────────────────────────────────────────────────────────────────

describe('API-012: PII fields redacted', () => {
  test('no violations when response schema has no PII fields', async () => {
    const violations = await API012.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('warning when response schema exposes PII fields', async () => {
    const violations = await API012.validate(ctx('api012-pii'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((v) => v.message.includes('email') || v.message.includes('phone'))).toBe(true);
  });

  test('detects custom piiFields from config', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: { piiFields: ['taxId'] } };
    const violations = await API012.validate(ctx('api012-custom-pii'), customCfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('taxId');
  });
});

// ─── API-013 ──────────────────────────────────────────────────────────────────

describe('API-013: no response envelope wrappers', () => {
  test('no violations when response schema is flat', async () => {
    const violations = await API013.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('error when response schema has data wrapper', async () => {
    const violations = await API013.validate(ctx('api013-envelope'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('data');
  });

  test('error when handlers return success/data envelope payloads', async () => {
    const violations = await API013.validate(ctx('api013-handler-envelope'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toContain('envelope object');
  });

  test('error when controllers use successResponse wrappers', async () => {
    const violations = await API013.validate(ctx('api013-controller-envelope'), cfg);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]!.message).toContain('envelope object');
  });
});

// ─── API-014 ──────────────────────────────────────────────────────────────────

describe('API-014: POST/PUT/PATCH routes accept Idempotency-Key', () => {
  test('no violations when POST route declares Idempotency-Key', async () => {
    const violations = await API014.validate(ctx('api-compliant'), cfg);
    expect(violations).toHaveLength(0);
  });

  test('warning when POST route lacks Idempotency-Key', async () => {
    const violations = await API014.validate(ctx('api014-no-idempotency'), cfg);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.message).toContain('Idempotency-Key');
  });
});
