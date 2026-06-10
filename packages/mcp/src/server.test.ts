import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import { cp, mkdir, readFile, rm } from 'fs/promises';
import {
  RuleRegistry,
  loadConfig,
  loadPlugins,
  runRules,
  type ProjectType,
  type RuleContext,
} from '@genesis/engine';
import { createGenesisMcpServer } from './server.js';

function getArchitectureFixture(name: string): string {
  return resolve(
    process.cwd(),
    '../standards-core/src/rules/architecture/__fixtures__',
    name,
  );
}

function getTestingFixture(name: string): string {
  return resolve(
    process.cwd(),
    '../standards-core/src/rules/testing/__fixtures__',
    name,
  );
}

describe('createGenesisMcpServer', () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = join(tmpdir(), `genesis-mcp-test-${Date.now()}`);
    await mkdir(tempRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true });
  });

  test('validate_repository output matches direct engine validation', async () => {
    const fixturePath = getArchitectureFixture('arch001-missing');
    const mcp = await createGenesisMcpServer({ projectRoot: process.cwd() });
    const toolOutput = await mcp.invokeTool('validate_repository', { path: fixturePath });
    const direct = await runDirectValidation(fixturePath);

    expect(toolOutput['rulesSkipped']).toBe(direct.rulesSkipped);
    const mcpViolations = toolOutput['violations'] as Array<{ ruleId: string }>;
    const directIds = direct.violations.map((violation) => violation.ruleId).sort();
    const mcpIds = mcpViolations.map((violation) => violation.ruleId).sort();
    expect(mcpIds).toEqual(directIds);
  });

  test('scaffold_service creates project that validates with zero violations', async () => {
    const mcp = await createGenesisMcpServer({ projectRoot: process.cwd() });
    const output = await mcp.invokeTool('scaffold_service', {
      name: 'mcp-demo-service',
      path: tempRoot,
    });

    const violations = output['violations'] as unknown[];
    expect((output['projectPath'] as string).includes('mcp-demo-service')).toBe(true);
    expect(output['fileCount']).toBeDefined();
    expect(violations.length).toBe(0);
  }, 15000);

  test('explain_rule(TEST-001) returns config schema with lines and branches keys', async () => {
    const mcp = await createGenesisMcpServer({ projectRoot: process.cwd() });
    const output = await mcp.invokeTool('explain_rule', { ruleId: 'TEST-001' });
    const configSchema = output['configSchema'] as Record<string, unknown>;
    const properties = configSchema['properties'] as Record<string, unknown>;

    expect(properties['lines']).toBeDefined();
    expect(properties['branches']).toBeDefined();
  });

  test('plugin command is registered as MCP tool and callable', async () => {
    const pluginCommandInvocations: Array<Record<string, unknown>> = [];
    const mcp = await createGenesisMcpServer({
      projectRoot: process.cwd(),
      pluginCommandsOverride: [
        {
          name: 'plugin_report',
          description: 'Example plugin command',
          async handler(args) {
            pluginCommandInvocations.push(args);
          },
        },
      ],
    });

    const toolNames = mcp.listTools().map((tool) => tool.name);
    expect(toolNames).toContain('plugin_report');

    const output = await mcp.invokeTool('plugin_report', { value: 'x' });
    expect(output['ok']).toBe(true);
    expect(pluginCommandInvocations.length).toBe(1);
  });

  test('fix_repository ensures project .gitignore contains .genesis/', async () => {
    const projectRoot = join(tempRoot, 'fix-project');
    await cp(getTestingFixture('test001-low-coverage'), projectRoot, { recursive: true });
    await rm(join(projectRoot, '.gitignore'), { force: true });

    const mcp = await createGenesisMcpServer({ projectRoot: process.cwd() });
    const output = await mcp.invokeTool('fix_repository', { path: projectRoot });
    const gitignore = await readFile(join(projectRoot, '.gitignore'), 'utf-8');

    expect(Array.isArray(output['applied'])).toBe(true);
    expect((output['applied'] as unknown[]).length).toBeGreaterThan(0);
    expect(gitignore).toContain('.genesis/');
  });

  test('migrate_repository ensures project .gitignore contains .genesis/', async () => {
    const projectRoot = join(tempRoot, 'migrate-project');
    await cp(getTestingFixture('test001-low-coverage'), projectRoot, { recursive: true });
    await rm(join(projectRoot, '.gitignore'), { force: true });

    const mcp = await createGenesisMcpServer({ projectRoot: process.cwd() });
    const output = await mcp.invokeTool('migrate_repository', { path: projectRoot, apply: false });
    const gitignore = await readFile(join(projectRoot, '.gitignore'), 'utf-8');

    expect(typeof output['planPath']).toBe('string');
    expect(gitignore).toContain('.genesis/');
  });

  test('get_compliance_score ensures project .gitignore contains .genesis/', async () => {
    const projectRoot = join(tempRoot, 'score-project');
    await cp(getTestingFixture('test001-low-coverage'), projectRoot, { recursive: true });
    await rm(join(projectRoot, '.gitignore'), { force: true });

    const mcp = await createGenesisMcpServer({ projectRoot: process.cwd() });
    const output = await mcp.invokeTool('get_compliance_score', { path: projectRoot });
    const gitignore = await readFile(join(projectRoot, '.gitignore'), 'utf-8');

    expect(typeof output['score']).toBe('number');
    expect(gitignore).toContain('.genesis/');
  });
});

async function runDirectValidation(projectRoot: string) {
  const { config } = await loadConfig(projectRoot);
  let plugins = await loadPlugins(projectRoot);
  if (plugins.rules.length === 0 && projectRoot !== process.cwd()) {
    plugins = await loadPlugins(process.cwd());
  }
  const registry = new RuleRegistry();
  registry.registerMany(plugins.rules);
  registry.setConfig(config);

  const context: RuleContext = {
    projectRoot,
    tsConfigPath: join(projectRoot, 'tsconfig.json'),
    packageJson: {},
    projectType: (config.projectType ?? 'service') as ProjectType,
    samTemplatePath: join(projectRoot, 'template.yaml'),
    openApiPath: join(projectRoot, 'docs/openapi.yaml'),
    pipelinePath: join(projectRoot, 'azure-pipelines.yml'),
    genesisConfig: config,
  };

  return await runRules(registry, context, config, {
    parallel: config.validation?.parallel ?? true,
  });
}
