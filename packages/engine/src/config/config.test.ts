import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { writeFile, mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { loadConfig } from './loader.js';
import { resolveRuleConfig, resolveSyncConfig } from './resolver.js';
import type { Rule, GenesisConfig } from '../rule-engine/types.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeRule(id: string, severity: Rule['metadata']['severity'] = 'error'): Rule {
  return {
    metadata: {
      id,
      name: `Rule ${id}`,
      category: 'architecture',
      severity,
      description: `Rule ${id}`,
      rationale: 'Testing',
      autoFixAvailable: false,
      appliesTo: ['service', 'production-service', 'library'],
      tags: [],
      standardsSection: '1.1',
      sinceVersion: '1.0',
    },
    defaultConfig: { maxComplexity: 10 },
    validate: async () => [],
    explain: () => `Explanation for ${id}`,
  };
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = join(tmpdir(), `genesis-config-test-${Date.now()}`);
  await mkdir(tmpDir, { recursive: true });
});

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

async function writeConfig(content: string): Promise<void> {
  await writeFile(join(tmpDir, 'genesis.config.yml'), content, 'utf-8');
}

async function writeYamlConfig(content: string): Promise<void> {
  await writeFile(join(tmpDir, 'genesis.config.yaml'), content, 'utf-8');
}

// ─── loadConfig tests ─────────────────────────────────────────────────────────

describe('loadConfig', () => {
  test('absent genesis.config.yml returns default config with no errors or warnings', async () => {
    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.config.version).toBe('1.0');
    expect(result.config.rules).toBeUndefined();
  });

  test('valid minimal config loads correctly', async () => {
    await writeConfig(`
version: "1.0"
projectType: service
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.config.version).toBe('1.0');
    expect(result.config.projectType).toBe('service');
  });

  test('loads genesis.config.yaml when genesis.config.yml is absent', async () => {
    await writeYamlConfig(`
version: "1.0"
projectType: library
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.config.version).toBe('1.0');
    expect(result.config.projectType).toBe('library');
  });

  test('prefers genesis.config.yml when both yaml extensions exist', async () => {
    await writeConfig(`
version: "1.0"
projectType: service
`);
    await writeYamlConfig(`
version: "1.0"
projectType: library
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.config.projectType).toBe('service');
    expect(
      result.warnings.some((warning) =>
        warning.includes('Both genesis.config.yml and genesis.config.yaml'),
      ),
    ).toBe(true);
  });

  test('unknown top-level key emits a warning without error', async () => {
    await writeConfig(`
version: "1.0"
unknownKey: someValue
anotherUnknown: 42
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toContain('"unknownKey"');
    expect(result.warnings[1]).toContain('"anotherUnknown"');
    expect(result.config.version).toBe('1.0');
  });

  test('invalid severity value in rules emits an error and returns default config', async () => {
    await writeConfig(`
version: "1.0"
rules:
  ARCH-001:
    severity: blocker
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('"blocker"');
    expect(result.errors[0]).toContain('ARCH-001');
    expect(result.config.rules).toBeUndefined();
  });

  test('valid severity values pass without errors', async () => {
    await writeConfig(`
version: "1.0"
rules:
  ARCH-001:
    severity: error
  ARCH-002:
    severity: warning
  ARCH-003:
    severity: info
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.config.rules?.['ARCH-001']?.severity).toBe('error');
    expect(result.config.rules?.['ARCH-002']?.severity).toBe('warning');
    expect(result.config.rules?.['ARCH-003']?.severity).toBe('info');
  });

  test('full config with overrides loads correctly', async () => {
    await writeConfig(`
version: "1.0"
projectType: service
rules:
  ARCH-001:
    enabled: false
overrides:
  - patterns: ["tests/**"]
    rules:
      TEST-001:
        severity: info
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.config.rules?.['ARCH-001']?.enabled).toBe(false);
    expect(result.config.overrides).toHaveLength(1);
    expect(result.config.overrides?.[0]?.patterns).toContain('tests/**');
  });

  test('sync block loads without unknown-key warnings', async () => {
    await writeConfig(`
version: "1.0"
sync:
  enabled: true
  persistence: dynamodb
  generateSdk: true
  drift: warning
  managedDirs:
    - src/models
    - src/repositories
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.config.sync).toEqual({
      enabled: true,
      persistence: 'dynamodb',
      generateSdk: true,
      drift: 'warning',
      managedDirs: ['src/models', 'src/repositories'],
    });
  });

  test('local extends chain merges correctly — child wins over parent', async () => {
    const parentPath = join(tmpDir, 'genesis.base.yml');
    await writeFile(
      parentPath,
      `
version: "1.0"
rules:
  ARCH-001:
    severity: warning
  ARCH-002:
    enabled: false
`,
      'utf-8',
    );

    await writeConfig(`
version: "1.0"
extends:
  - ./genesis.base.yml
rules:
  ARCH-001:
    severity: error
`);

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(0);
    // Child's ARCH-001 wins
    expect(result.config.rules?.['ARCH-001']?.severity).toBe('error');
    // Parent's ARCH-002 is inherited
    expect(result.config.rules?.['ARCH-002']?.enabled).toBe(false);
  });

  test('non-existent extends file emits a warning and an error, returns partial config', async () => {
    await writeConfig(`
version: "1.0"
extends:
  - ./nonexistent.yml
`);

    const result = await loadConfig(tmpDir);

    // loadConfigFile pushes both a warning and an error for unreadable extends files
    expect(result.warnings.some((w) => w.includes('nonexistent.yml'))).toBe(true);
    expect(result.errors.some((e) => e.includes('nonexistent.yml'))).toBe(true);
    // Config still loads (version from child)
    expect(result.config.version).toBe('1.0');
  });

  test('malformed YAML emits an error and returns default config', async () => {
    await writeFile(join(tmpDir, 'genesis.config.yml'), 'rules: [invalid: yaml: {', 'utf-8');

    const result = await loadConfig(tmpDir);

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('Failed to parse');
    expect(result.config.rules).toBeUndefined();
  });
});

// ─── resolveRuleConfig tests ──────────────────────────────────────────────────

describe('resolveRuleConfig', () => {
  test('no config: returns rule defaults (enabled, rule severity)', () => {
    const rule = makeRule('ARCH-001', 'error');
    const config: GenesisConfig = { version: '1.0' };

    const resolved = resolveRuleConfig(rule, undefined, config);

    expect(resolved.enabled).toBe(true);
    expect(resolved.severity).toBe('error');
    expect(resolved.config).toEqual({ maxComplexity: 10 });
  });

  test('global rules[id] override wins over rule defaults', () => {
    const rule = makeRule('ARCH-001', 'error');
    const config: GenesisConfig = {
      version: '1.0',
      rules: {
        'ARCH-001': { enabled: false, severity: 'warning' },
      },
    };

    const resolved = resolveRuleConfig(rule, undefined, config);

    expect(resolved.enabled).toBe(false);
    expect(resolved.severity).toBe('warning');
  });

  test('pattern override beats global rule override for matching file', () => {
    const rule = makeRule('TEST-001', 'error');
    const config: GenesisConfig = {
      version: '1.0',
      rules: {
        'TEST-001': { severity: 'error' },
      },
      overrides: [
        {
          patterns: ['tests/**'],
          rules: { 'TEST-001': { severity: 'info' } },
        },
      ],
    };

    const resolved = resolveRuleConfig(rule, 'tests/unit/foo.test.ts', config);

    expect(resolved.severity).toBe('info');
  });

  test('pattern override does NOT apply to non-matching file', () => {
    const rule = makeRule('TEST-001', 'error');
    const config: GenesisConfig = {
      version: '1.0',
      rules: {
        'TEST-001': { severity: 'warning' },
      },
      overrides: [
        {
          patterns: ['tests/**'],
          rules: { 'TEST-001': { severity: 'info' } },
        },
      ],
    };

    const resolved = resolveRuleConfig(rule, 'src/index.ts', config);

    // Global override applies; pattern does not match
    expect(resolved.severity).toBe('warning');
  });

  test('first matching pattern wins (not last)', () => {
    const rule = makeRule('ARCH-001', 'error');
    const config: GenesisConfig = {
      version: '1.0',
      overrides: [
        {
          patterns: ['src/**'],
          rules: { 'ARCH-001': { severity: 'warning' } },
        },
        {
          patterns: ['src/**'],
          rules: { 'ARCH-001': { severity: 'info' } },
        },
      ],
    };

    const resolved = resolveRuleConfig(rule, 'src/foo.ts', config);

    expect(resolved.severity).toBe('warning');
  });

  test('pattern override without rule entry for this rule does not override', () => {
    const rule = makeRule('ARCH-001', 'error');
    const config: GenesisConfig = {
      version: '1.0',
      overrides: [
        {
          patterns: ['src/**'],
          rules: { 'OTHER-001': { severity: 'info' } },
        },
      ],
    };

    const resolved = resolveRuleConfig(rule, 'src/foo.ts', config);

    // No override for ARCH-001, falls back to default
    expect(resolved.severity).toBe('error');
    expect(resolved.enabled).toBe(true);
  });

  test('config override merges with defaultConfig', () => {
    const rule = makeRule('ARCH-001');
    const config: GenesisConfig = {
      version: '1.0',
      rules: {
        'ARCH-001': { config: { threshold: 5 } },
      },
    };

    const resolved = resolveRuleConfig(rule, undefined, config);

    // defaultConfig + override config merged
    expect(resolved.config).toEqual({ maxComplexity: 10, threshold: 5 });
  });

  test('filePath undefined skips pattern matching entirely', () => {
    const rule = makeRule('ARCH-001', 'error');
    const config: GenesisConfig = {
      version: '1.0',
      overrides: [
        {
          patterns: ['**'],
          rules: { 'ARCH-001': { severity: 'info' } },
        },
      ],
    };

    // No filePath — pattern layer is skipped
    const resolved = resolveRuleConfig(rule, undefined, config);

    expect(resolved.severity).toBe('error');
  });
});

describe('resolveSyncConfig', () => {
  test('returns safe defaults when sync block is absent', () => {
    const config: GenesisConfig = { version: '1.0' };

    const resolved = resolveSyncConfig(config);

    expect(resolved).toEqual({
      enabled: false,
      persistence: 'dynamodb',
      generateSdk: false,
      drift: 'error',
      managedDirs: [
        'src/models',
        'src/repositories',
        'src/services',
        'src/handlers',
        'src/dtos',
        'src/schemas',
      ],
    });
  });

  test('merges partial sync config with defaults', () => {
    const config: GenesisConfig = {
      version: '1.0',
      sync: {
        enabled: true,
        managedDirs: ['src/models'],
      },
    };

    const resolved = resolveSyncConfig(config);

    expect(resolved).toEqual({
      enabled: true,
      persistence: 'dynamodb',
      generateSdk: false,
      drift: 'error',
      managedDirs: ['src/models'],
    });
  });

  test('accepts explicit sync options without mutation', () => {
    const config: GenesisConfig = {
      version: '1.0',
      sync: {
        enabled: true,
        persistence: 'dynamodb',
        generateSdk: true,
        drift: 'warning',
        managedDirs: ['src/custom'],
      },
    };

    const resolved = resolveSyncConfig(config);

    expect(resolved).toEqual({
      enabled: true,
      persistence: 'dynamodb',
      generateSdk: true,
      drift: 'warning',
      managedDirs: ['src/custom'],
    });
  });
});
