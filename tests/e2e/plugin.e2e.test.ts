import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve, sep } from 'path';
import { validateProject } from '../../packages/cli/dist/commands/validate.js';
import { createGenesisMcpServer } from '../../packages/mcp/dist/server.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
const compliantFixture = resolve(repoRoot, 'tests/e2e/fixture-compliant');
const pluginFixture = resolve(repoRoot, 'tests/fixtures/genesis-plugin-example');
let previousCwd = process.cwd();

describe('t19 plugin e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('plugin formatter is callable from CLI validate', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-e2e-plugin-formatter-'));
    const projectRoot = join(tempRoot, 'project');
    await cp(compliantFixture, projectRoot, { recursive: true });
    await installFixturePlugin(projectRoot);

    try {
      const result = await validateProject({
        projectRoot,
        format: 'summary',
        failOn: 'never',
        ruleIds: [],
      });

      expect(result.output).toContain('summary score=');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('plugin command is callable from MCP tool registry', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'genesis-e2e-plugin-command-'));
    const projectRoot = join(tempRoot, 'project');
    await cp(compliantFixture, projectRoot, { recursive: true });
    await installFixturePlugin(projectRoot);

    try {
      const mcp = await createGenesisMcpServer({ projectRoot });
      const toolNames = mcp.listTools().map((tool) => tool.name);
      expect(toolNames).toContain('report');

      await mcp.invokeTool('report', {
        path: projectRoot,
        source: 'plugin-e2e',
      });
      const output = await readFile(join(projectRoot, 'plugin-report.json'), 'utf-8');

      expect(output).toContain('genesis-plugin-example');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

async function installFixturePlugin(projectRoot: string): Promise<void> {
  const installedPluginPath = join(projectRoot, 'node_modules', 'genesis-plugin-example');
  await mkdir(join(projectRoot, 'node_modules'), { recursive: true });
  // Skip node_modules when copying the fixture: a workspace install symlinks
  // @genesis/engine there, and recreating that symlink fails on Windows (EPERM).
  // The plugin imports @genesis/engine as types only, so it is not needed at runtime.
  await cp(pluginFixture, installedPluginPath, {
    recursive: true,
    filter: (source) => !source.split(sep).includes('node_modules'),
  });

  const packagePath = join(projectRoot, 'package.json');
  const packageRaw = await readFile(packagePath, 'utf-8');
  const packageJson = JSON.parse(packageRaw) as {
    dependencies?: Record<string, string>;
  };
  const nextPackageJson = {
    ...packageJson,
    dependencies: {
      ...packageJson.dependencies,
      'genesis-plugin-example': '0.1.0',
    },
  };
  await writeFile(packagePath, JSON.stringify(nextPackageJson, null, 2), 'utf-8');
}
