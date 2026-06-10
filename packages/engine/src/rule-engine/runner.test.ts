import { describe, test, expect } from '@jest/globals';
import { runRules } from './runner.js';
import { RuleRegistry } from './registry.js';
import type {
  Rule,
  RuleContext,
  Violation,
  GenesisConfig,
  Formatter,
  ValidationResult,
} from './types.js';
import { FormatterRegistry } from '../output/formatter-registry.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeViolation(ruleId: string): Violation {
  return {
    ruleId,
    severity: 'error',
    filePath: 'src/index.ts',
    message: `Violation from ${ruleId}`,
    suggestedFix: 'Fix it',
    autoFixAvailable: false,
  };
}

function makeRule(
  id: string,
  appliesTo: Rule['metadata']['appliesTo'],
  violations: Violation[] = [],
): Rule {
  return {
    metadata: {
      id,
      name: `Test rule ${id}`,
      category: 'architecture',
      severity: 'error',
      description: `Test rule ${id}`,
      rationale: 'Testing',
      autoFixAvailable: false,
      appliesTo,
      tags: [],
      standardsSection: 'Test',
      sinceVersion: '1.0',
    },
    defaultConfig: {},
    validate: async () => violations,
    explain: () => `Explanation for ${id}`,
  };
}

function makeThrowingRule(id: string, appliesTo: Rule['metadata']['appliesTo']): Rule {
  return {
    ...makeRule(id, appliesTo),
    validate: async () => {
      throw new Error('Unexpected parse error');
    },
  };
}

function makeContext(projectType: RuleContext['projectType'] = 'service'): RuleContext {
  return {
    projectRoot: '/tmp/test-project',
    tsConfigPath: '/tmp/test-project/tsconfig.json',
    packageJson: { name: '@its/test-service', version: '1.0.0' },
    projectType,
    genesisConfig: { version: '1.0' },
  };
}

// ─── runRules tests ───────────────────────────────────────────────────────────

describe('runRules', () => {
  test('returns violations from enabled applicable rules', async () => {
    const violation = makeViolation('ARCH-001');
    const rule = makeRule('ARCH-001', ['service', 'production-service'], [violation]);
    const registry = new RuleRegistry();
    registry.register(rule);

    const result = await runRules(registry, makeContext('service'), { version: '1.0' });

    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]!.ruleId).toBe('ARCH-001');
    expect(result.rulesRun).toBe(1);
    expect(result.rulesSkipped).toBe(0);
    expect(result.rulesNotApplicable).toBe(0);
  });

  test('disabled rule is not invoked (rulesSkipped incremented)', async () => {
    let called = false;
    const rule: Rule = {
      ...makeRule('ARCH-001', ['service']),
      validate: async () => {
        called = true;
        return [];
      },
    };
    const registry = new RuleRegistry();
    registry.register(rule);

    const config: GenesisConfig = {
      version: '1.0',
      rules: { 'ARCH-001': { enabled: false } },
    };

    const result = await runRules(registry, makeContext('service'), config);

    expect(called).toBe(false);
    expect(result.rulesSkipped).toBe(1);
    expect(result.violations).toHaveLength(0);
  });

  test('rule not applicable for project type counts as rulesNotApplicable', async () => {
    let called = false;
    const rule: Rule = {
      ...makeRule('PROD-001', ['production-service']),
      validate: async () => {
        called = true;
        return [];
      },
    };
    const registry = new RuleRegistry();
    registry.register(rule);

    const result = await runRules(registry, makeContext('service'), { version: '1.0' });

    expect(called).toBe(false);
    expect(result.rulesNotApplicable).toBe(1);
    expect(result.rulesRun).toBe(0);
  });

  test('rule that throws yields one info-level violation and does not abort', async () => {
    const throwingRule = makeThrowingRule('ARCH-BAD', ['service']);
    const goodRule = makeRule('ARCH-GOOD', ['service'], []);

    const registry = new RuleRegistry();
    registry.register(throwingRule);
    registry.register(goodRule);

    const result = await runRules(registry, makeContext('service'), { version: '1.0' });

    expect(result.rulesRun).toBe(2);
    const infoViolation = result.violations.find((v) => v.ruleId === 'ARCH-BAD');
    expect(infoViolation).toBeDefined();
    expect(infoViolation!.severity).toBe('info');
    expect(infoViolation!.message).toContain('Unexpected parse error');
  });

  test('severity override applied to violations', async () => {
    const rule = makeRule('TEST-001', ['service'], [makeViolation('TEST-001')]);
    const registry = new RuleRegistry();
    registry.register(rule);

    const config: GenesisConfig = {
      version: '1.0',
      rules: { 'TEST-001': { severity: 'warning' } },
    };

    const result = await runRules(registry, makeContext('service'), config);

    expect(result.violations[0]!.severity).toBe('warning');
  });

  test('three applicable rules, one error → score 67', async () => {
    const r1 = makeRule('R1', ['service'], [makeViolation('R1')]);
    const r2 = makeRule('R2', ['service'], []);
    const r3 = makeRule('R3', ['service'], []);
    const registry = new RuleRegistry();
    registry.registerMany([r1, r2, r3]);

    const result = await runRules(registry, makeContext(), { version: '1.0' });
    // penalty = 3, maxPenalty = 9, score = round(100 * 6/9) = 67
    expect(result.score).toBe(67);
  });

  test('library projectType skips service/production rules', async () => {
    let serviceRuleCalled = false;
    const serviceRule: Rule = {
      ...makeRule('ARCH-001', ['service', 'production-service']),
      validate: async () => {
        serviceRuleCalled = true;
        return [];
      },
    };
    let libRuleCalled = false;
    const libRule: Rule = {
      ...makeRule('SEC-001', ['library', 'service', 'production-service']),
      validate: async () => {
        libRuleCalled = true;
        return [];
      },
    };
    const registry = new RuleRegistry();
    registry.registerMany([serviceRule, libRule]);

    const result = await runRules(registry, makeContext('library'), { version: '1.0' });

    expect(result.rulesNotApplicable).toBe(1);
    expect(result.rulesRun).toBe(1);
    expect(libRuleCalled).toBe(true);
    expect(serviceRuleCalled).toBe(false);
  });
});

// ─── FormatterRegistry tests ──────────────────────────────────────────────────

describe('FormatterRegistry', () => {
  const mockResult: ValidationResult = {
    violations: [],
    score: 100,
    rulesRun: 5,
    rulesSkipped: 0,
    rulesNotApplicable: 0,
    projectType: 'service',
    durationMs: 42,
  };

  test('registers and invokes a mock formatter plugin', () => {
    let calledWith: ValidationResult | undefined;
    const formatter: Formatter = {
      name: 'summary',
      format: (r) => {
        calledWith = r;
        return 'Summary output';
      },
    };

    const registry = new FormatterRegistry();
    registry.registerFormatter(formatter);

    const output = registry.format('summary', mockResult);
    expect(output).toBe('Summary output');
    expect(calledWith).toBe(mockResult);
  });

  test('throws for unknown formatter', () => {
    const registry = new FormatterRegistry();
    expect(() => registry.format('nonexistent', mockResult)).toThrow('Unknown formatter');
  });

  test('registerMany adds multiple formatters', () => {
    const f1: Formatter = { name: 'f1', format: () => 'f1' };
    const f2: Formatter = { name: 'f2', format: () => 'f2' };
    const registry = new FormatterRegistry();
    registry.registerMany([f1, f2]);
    expect(registry.names).toContain('f1');
    expect(registry.names).toContain('f2');
  });
});

// ─── RuleRegistry tests ───────────────────────────────────────────────────────

describe('RuleRegistry', () => {
  test('resolve returns built-in defaults for unconfigured rule', () => {
    const registry = new RuleRegistry();
    const rule = makeRule('ARCH-001', ['service']);
    registry.register(rule);

    const resolved = registry.resolve('ARCH-001');
    expect(resolved.enabled).toBe(true);
    expect(resolved.severity).toBe('error');
  });

  test('resolve respects config override', () => {
    const registry = new RuleRegistry();
    const rule = makeRule('ARCH-001', ['service']);
    registry.register(rule);
    registry.setConfig({
      version: '1.0',
      rules: { 'ARCH-001': { enabled: false, severity: 'warning' } },
    });

    const resolved = registry.resolve('ARCH-001');
    expect(resolved.enabled).toBe(false);
    expect(resolved.severity).toBe('warning');
  });
});
