import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdir, rm, writeFile, cp, readFile } from 'fs/promises';
import { join, relative, resolve, sep } from 'path';
import { tmpdir } from 'os';
import { loadPlugins } from './loader.js';
import { FormatterRegistry } from '../output/formatter-registry.js';
import type { RuleContext, ValidationResult } from './types.js';

let tempRoot: string;

beforeEach(async () => {
  tempRoot = join(tmpdir(), `genesis-engine-loader-test-${Date.now()}`);
  await mkdir(join(tempRoot, 'node_modules'), { recursive: true });
});

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true });
});

describe('loadPlugins', () => {
  test('loads plugin rules/formatters/commands/configDefaults from installed plugin package', async () => {
    await installFixturePlugin(tempRoot, 'genesis-plugin-example');
    await writeProjectPackageJson(tempRoot, {
      dependencies: { 'genesis-plugin-example': '0.1.0' },
    });

    const loaded = await loadPlugins(tempRoot);
    expect(loaded.rules.some((rule) => rule.metadata.id === 'EXAMPLE-001')).toBe(true);
    expect(loaded.formatters.some((formatter) => formatter.name === 'summary')).toBe(true);
    expect(loaded.commands.some((command) => command.name === 'report')).toBe(true);
    expect(loaded.configDefaults.length).toBe(1);
    expect(loaded.warnings).toHaveLength(0);

    const formatterRegistry = new FormatterRegistry();
    formatterRegistry.registerPluginFormatters(loaded.formatters);
    const formatted = formatterRegistry.format('summary', mockResult());
    expect(formatted).toContain('summary score=88');

    const command = loaded.commands.find((entry) => entry.name === 'report');
    expect(command).toBeDefined();
    if (!command) {
      throw new Error('Expected report command from example plugin');
    }
    await command.handler({ source: 'loader-test' }, mockRuleContext(tempRoot));

    const reportFile = await readFile(join(tempRoot, 'plugin-report.json'), 'utf-8');
    expect(reportFile).toContain('genesis-plugin-example');
  });

  test('incompatible plugin peer dependency warns but plugin still loads', async () => {
    await installFixturePlugin(tempRoot, 'genesis-plugin-example');
    await installIncompatiblePlugin(tempRoot);
    await writeProjectPackageJson(tempRoot, {
      dependencies: {
        'genesis-plugin-example': '0.1.0',
        'genesis-plugin-incompatible': '0.1.0',
      },
    });

    const loaded = await loadPlugins(tempRoot);
    expect(loaded.rules.some((rule) => rule.metadata.id === 'BAD-001')).toBe(true);
    expect(
      loaded.warnings.some((warning) => warning.includes('genesis-plugin-incompatible')),
    ).toBe(true);
  });

  test('accepts relative project root paths', async () => {
    await installFixturePlugin(tempRoot, 'genesis-plugin-example');
    await writeProjectPackageJson(tempRoot, {
      dependencies: { 'genesis-plugin-example': '0.1.0' },
    });

    const relativeRoot = relative(process.cwd(), tempRoot) || '.';
    const loaded = await loadPlugins(relativeRoot);
    expect(loaded.rules.some((rule) => rule.metadata.id === 'EXAMPLE-001')).toBe(true);
  });
});

async function installFixturePlugin(projectRoot: string, packageName: string): Promise<void> {
  const fixturePath = resolve(
    process.cwd(),
    '../../tests/fixtures/genesis-plugin-example',
  );
  const destination = join(projectRoot, 'node_modules', packageName);
  // Skip node_modules when copying the fixture: a workspace install symlinks
  // @genesis/engine there, and recreating that symlink fails on Windows (EPERM).
  // The plugin imports @genesis/engine as types only, so it is not needed at runtime.
  await cp(fixturePath, destination, {
    recursive: true,
    filter: (source) => !source.split(sep).includes('node_modules'),
  });
}

async function installIncompatiblePlugin(projectRoot: string): Promise<void> {
  const pluginRoot = join(projectRoot, 'node_modules', 'genesis-plugin-incompatible');
  await mkdir(pluginRoot, { recursive: true });
  await writeFile(
    join(pluginRoot, 'package.json'),
    JSON.stringify(
      {
        name: 'genesis-plugin-incompatible',
        version: '0.1.0',
        type: 'module',
        main: './index.js',
        peerDependencies: {
          '@genesis/engine': '^999.0.0',
        },
      },
      null,
      2,
    ),
    'utf-8',
  );
  await writeFile(
    join(pluginRoot, 'index.js'),
    [
      'export const plugin = {',
      '  rules: [{',
      "    metadata: {",
      "      id: 'BAD-001',",
      "      name: 'Incompatible peer example',",
      "      category: 'setup',",
      "      severity: 'warning',",
      "      description: 'Compatibility warning test rule.',",
      "      rationale: 'Ensures warnings do not block loading.',",
      '      autoFixAvailable: false,',
      "      appliesTo: ['library', 'service', 'production-service'],",
      "      tags: ['compatibility'],",
      "      standardsSection: 'Example',",
      "      sinceVersion: '1.0'",
      '    },',
      '    validate: async () => [],',
      "    explain: () => 'BAD-001'",
      '  }]',
      '};',
      'export default plugin;',
    ].join('\n'),
    'utf-8',
  );
}

async function writeProjectPackageJson(
  projectRoot: string,
  pkg: Record<string, unknown>,
): Promise<void> {
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify(pkg, null, 2), 'utf-8');
}

function mockResult(): ValidationResult {
  return {
    violations: [],
    score: 88,
    rulesRun: 1,
    rulesSkipped: 0,
    rulesNotApplicable: 0,
    projectType: 'service',
    durationMs: 10,
  };
}

function mockRuleContext(projectRoot: string): RuleContext {
  return {
    projectRoot,
    tsConfigPath: join(projectRoot, 'tsconfig.json'),
    packageJson: {},
    projectType: 'service',
    samTemplatePath: join(projectRoot, 'template.yaml'),
    openApiPath: join(projectRoot, 'docs/openapi.yaml'),
    pipelinePath: join(projectRoot, 'azure-pipelines.yml'),
    genesisConfig: { version: '1.0' },
  };
}
