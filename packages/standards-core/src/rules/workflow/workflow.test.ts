import { describe, test, expect } from '@jest/globals';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { FLOW001 } from './FLOW-001.js';
import { FLOW002 } from './FLOW-002.js';
import { FLOW003 } from './FLOW-003.js';
import type { RuleContext, ResolvedRuleConfig } from '@genesis/engine';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(__dirname, '__fixtures__');

function ctx(name: string, git?: RuleContext['git']): RuleContext {
  return {
    projectRoot: join(FIXTURES, name),
    tsConfigPath: join(FIXTURES, name, 'tsconfig.json'),
    packageJson: {},
    projectType: 'service',
    genesisConfig: { version: '1.0' },
    git,
  };
}

const cfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: {} };

const ALL_RULES = [FLOW001, FLOW002, FLOW003];

// ─── Metadata invariants ───────────────────────────────────────────────────────

describe('FLOW rules metadata invariants', () => {
  for (const rule of ALL_RULES) {
    test(`${rule.metadata.id} has configSchema and defaultConfig`, () => {
      expect(rule.configSchema).toBeDefined();
      expect(rule.defaultConfig).toBeDefined();
    });

    test(`${rule.metadata.id} explain() returns non-empty string`, () => {
      expect(rule.explain().length).toBeGreaterThan(0);
    });

    test(`${rule.metadata.id} returns [] when git context is missing`, async () => {
      const v = await rule.validate(ctx('flow-compliant'), cfg);
      expect(v).toHaveLength(0);
    });
  }
});

// ─── FLOW-001 ─────────────────────────────────────────────────────────────────

describe('FLOW-001: Branch naming convention', () => {
  test('no violation for workitem/ branch', async () => {
    const v = await FLOW001.validate(ctx('flow-compliant', { branch: 'workitem/12345-add-user' }), cfg);
    expect(v).toHaveLength(0);
  });

  test('no violation for story/ branch', async () => {
    const v = await FLOW001.validate(ctx('flow-compliant', { branch: 'story/PROJ-678-refactor-auth' }), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation for non-conforming branch name', async () => {
    const v = await FLOW001.validate(ctx('flow-compliant', { branch: 'feature/my-feature' }), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('FLOW-001');
    expect(v[0]!.severity).toBe('warning');
  });

  test('no violation when custom pattern matches branch', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: { patterns: ['feature/.*'] } };
    const v = await FLOW001.validate(ctx('flow-compliant', { branch: 'feature/my-feature' }), customCfg);
    expect(v).toHaveLength(0);
  });

  test('violation when custom pattern does not match branch', async () => {
    const customCfg: ResolvedRuleConfig = { enabled: true, severity: 'warning', config: { patterns: ['feature/.*'] } };
    const v = await FLOW001.validate(ctx('flow-compliant', { branch: 'workitem/12345-foo' }), customCfg);
    expect(v.length).toBe(1);
  });
});

// ─── FLOW-002 ─────────────────────────────────────────────────────────────────

describe('FLOW-002: PR title format', () => {
  test('no violation when prTitle is undefined', async () => {
    const v = await FLOW002.validate(ctx('flow-compliant', {}), cfg);
    expect(v).toHaveLength(0);
  });

  test('no violation for ADO work item PR title', async () => {
    const v = await FLOW002.validate(ctx('flow-compliant', { prTitle: '[WorkItem #12345] Add endpoint' }), cfg);
    expect(v).toHaveLength(0);
  });

  test('no violation for Jira PR title', async () => {
    const v = await FLOW002.validate(ctx('flow-compliant', { prTitle: '[PROJ-678] Refactor auth' }), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation for PR title without work item reference', async () => {
    const v = await FLOW002.validate(ctx('flow-compliant', { prTitle: 'Add some feature' }), cfg);
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('FLOW-002');
  });
});

// ─── FLOW-003 ─────────────────────────────────────────────────────────────────

describe('FLOW-003: Commit messages reference work item', () => {
  test('no violation when recentCommitMessages is undefined', async () => {
    const v = await FLOW003.validate(ctx('flow-compliant', {}), cfg);
    expect(v).toHaveLength(0);
  });

  test('no violation when commits contain Fixes #N', async () => {
    const v = await FLOW003.validate(ctx('flow-compliant', { recentCommitMessages: ['Add endpoint. Fixes #123'] }), cfg);
    expect(v).toHaveLength(0);
  });

  test('no violation when commits contain Jira key', async () => {
    const v = await FLOW003.validate(ctx('flow-compliant', { recentCommitMessages: ['PROJ-678 refactor auth'] }), cfg);
    expect(v).toHaveLength(0);
  });

  test('violation when commits have no work item references', async () => {
    const v = await FLOW003.validate(
      ctx('flow-compliant', { recentCommitMessages: ['Add feature', 'Fix bug', 'Cleanup'] }),
      cfg,
    );
    expect(v.length).toBe(1);
    expect(v[0]!.ruleId).toBe('FLOW-003');
    expect(v[0]!.message).toMatch(/3 commit/);
  });
});
