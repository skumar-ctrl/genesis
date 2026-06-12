import {
  loadConfig,
  resolveSyncConfig,
  loadPlugins,
  scoreValidationResult,
  buildMigrationPlanMarkdown,
  writeMigrationPlan,
  openCache,
  ensureGenesisGitignore,
  resolveRuleConfig,
  type RuleMetadata,
  type Severity,
} from '@genesis/engine';
import type { GenesisMcpTool } from './types.js';
import {
  readRequiredString,
  readOptionalString,
  readOptionalBoolean,
  readOptionalStringArray,
  resolveProjectRoot,
  runValidation,
  createValidationRuntime,
  isRuleEnabled,
} from './shared.js';

/** Build all 10 built-in Genesis MCP tools. */
export function createBuiltinTools(): GenesisMcpTool[] {
  return [
    scaffoldServiceTool(),
    validateRepositoryTool(),
    fixRepositoryTool(),
    migrateRepositoryTool(),
    explainRuleTool(),
    searchStandardsTool(),
    generateOpenapiTool(),
    addHealthEndpointTool(),
    getComplianceScoreTool(),
    listRulesTool(),
  ];
}

/** Create tool implementation for scaffold_service. */
function scaffoldServiceTool(): GenesisMcpTool {
  return {
    name: 'scaffold_service',
    description: 'Scaffold a new Genesis-compliant service',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Service name in kebab-case' },
        path: { type: 'string', description: 'Output directory' },
        configPath: { type: 'string', description: 'Path to genesis.config.yml' },
      },
      required: ['name'],
    },
    async execute(args): Promise<Record<string, unknown>> {
      const name = readRequiredString(args, 'name');
      const path = readOptionalString(args, 'path');
      const pathModule = await import('path');
      const baseDir = pathModule.resolve(path ?? process.cwd());
      const targetDir = pathModule.resolve(pathModule.join(baseDir, name));

      const { GenesisAwsLambdaProject } = await import('@genesis/projen-genesis');
      const project = new GenesisAwsLambdaProject({
        serviceName: name,
        defaultReleaseBranch: 'main',
        outdir: targetDir,
      });

      const originalDisablePost = process.env.PROJEN_DISABLE_POST;
      process.env.PROJEN_DISABLE_POST = '1';
      try {
        project.synth();
      } finally {
        if (originalDisablePost === undefined) {
          delete process.env.PROJEN_DISABLE_POST;
        } else {
          process.env.PROJEN_DISABLE_POST = originalDisablePost;
        }
      }
      const { sync } = await import('@genesis/codegen');
      const loadedConfig = await loadConfig(targetDir);
      const syncConfig = resolveSyncConfig(loadedConfig.config);
      await sync({
        projectRoot: targetDir,
        mode: 'apply',
        config: syncConfig,
      });

      const fs = await import('fs/promises');
      const entries = await fs.readdir(targetDir, { recursive: true });
      const validation = await runValidation(targetDir, { fallbackToCwd: false });

      return {
        projectPath: targetDir,
        fileCount: entries.length,
        violations: validation.result.violations,
      };
    },
  };
}

/** Create tool implementation for validate_repository. */
function validateRepositoryTool(): GenesisMcpTool {
  return {
    name: 'validate_repository',
    description: 'Validate a repository against Genesis standards rules',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Project path' },
        rules: { type: 'array', description: 'Specific rule IDs to run' },
        severity: { type: 'string', description: 'Filter by severity' },
        configPath: { type: 'string', description: 'Path to genesis.config.yml' },
      },
    },
    async execute(args): Promise<Record<string, unknown>> {
      const projectRoot = resolveProjectRoot(
        readOptionalString(args, 'path'),
        readOptionalString(args, 'configPath'),
      );
      const ruleIds = readOptionalStringArray(args, 'rules');
      const severityRaw = readOptionalString(args, 'severity');
      const severity = severityRaw as Severity | undefined;

      const { result } = await runValidation(projectRoot, {
        ruleIds: ruleIds ?? [],
        severity,
      });
      const score = scoreValidationResult(result);

      return {
        score: score.score,
        violations: result.violations,
        rulesSkipped: result.rulesSkipped,
      };
    },
  };
}

/** Create tool implementation for fix_repository. */
function fixRepositoryTool(): GenesisMcpTool {
  return {
    name: 'fix_repository',
    description: 'Apply available Genesis auto-fixes to a repository',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Project path' },
        rules: { type: 'array', description: 'Specific rule IDs to fix' },
        dryRun: { type: 'boolean', description: 'Show candidates only' },
      },
    },
    async execute(args): Promise<Record<string, unknown>> {
      const projectRoot = resolveProjectRoot(readOptionalString(args, 'path'), undefined);
      const ruleIds = readOptionalStringArray(args, 'rules') ?? [];
      const dryRun = readOptionalBoolean(args, 'dryRun') ?? false;

      const runtime = await createValidationRuntime(projectRoot, ruleIds);
      const { runRules } = await import('@genesis/engine');
      const validationResult = await runRules(runtime.registry, runtime.context, runtime.config, {
        parallel: runtime.config.validation?.parallel ?? true,
      });

      const autoFixViolations = validationResult.violations.filter((v) => v.autoFixAvailable);
      if (autoFixViolations.length === 0 || dryRun) {
        return { applied: [], failed: [] };
      }
      await ensureGenesisGitignore(projectRoot);

      const applied: unknown[] = [];
      const failed: unknown[] = [];
      const fixableRuleIds = Array.from(new Set(autoFixViolations.map((v) => v.ruleId)));

      for (const ruleId of fixableRuleIds) {
        const rule = runtime.registry.getRule(ruleId);
        if (!rule?.fix) continue;
        const resolved = resolveRuleConfig(rule, undefined, runtime.config);
        if (!resolved.enabled) continue;

        try {
          const fixes = await rule.fix(runtime.context, resolved);
          for (const fix of fixes) {
            (fix.applied ? applied : failed).push(fix);
          }
        } catch (error) {
          failed.push({ ruleId, error: String(error) });
        }
      }

      return { applied, failed };
    },
  };
}

/** Create tool implementation for migrate_repository. */
function migrateRepositoryTool(): GenesisMcpTool {
  return {
    name: 'migrate_repository',
    description: 'Generate migration plan and optionally apply auto-fixes',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Project path' },
        apply: { type: 'boolean', description: 'Apply available auto-fixes' },
      },
    },
    async execute(args): Promise<Record<string, unknown>> {
      const projectRoot = resolveProjectRoot(readOptionalString(args, 'path'), undefined);
      const applyFixes = readOptionalBoolean(args, 'apply') ?? false;

      const { result } = await runValidation(projectRoot);
      const score = scoreValidationResult(result);
      const { config } = await loadConfig(projectRoot);
      await ensureGenesisGitignore(projectRoot);
      const disabledRules = Object.entries(config.rules ?? {})
        .filter(([, override]) => override.enabled === false)
        .map(([ruleId, override]) => ({
          ruleId,
          reason: override.reason ?? 'No reason provided',
        }));

      const planMarkdown = buildMigrationPlanMarkdown({
        projectRoot,
        score,
        validation: result,
        disabledRules,
      });
      const planPath = await writeMigrationPlan(projectRoot, planMarkdown);

      let fixesApplied = 0;
      if (applyFixes) {
        const fixResult = await fixRepositoryTool().execute({ path: projectRoot });
        const applied = fixResult['applied'];
        fixesApplied = Array.isArray(applied) ? applied.length : 0;
      }

      return { score: score.score, planPath, fixesApplied };
    },
  };
}

/** Create tool implementation for explain_rule. */
function explainRuleTool(): GenesisMcpTool {
  return {
    name: 'explain_rule',
    description: 'Explain a Genesis rule in detail',
    inputSchema: {
      type: 'object',
      properties: {
        ruleId: { type: 'string', description: 'Rule ID (for example OBS-001)' },
      },
      required: ['ruleId'],
    },
    async execute(args): Promise<Record<string, unknown>> {
      const ruleId = readRequiredString(args, 'ruleId').toUpperCase();
      const plugins = await loadPlugins(process.cwd());
      const rule = plugins.rules.find((r) => r.metadata.id === ruleId);
      if (!rule) {
        throw new Error(`Rule not found: ${ruleId}`);
      }

      return {
        metadata: rule.metadata,
        configSchema: rule.configSchema ?? {},
        defaultConfig: rule.defaultConfig ?? {},
        explanation: rule.explain(),
      };
    },
  };
}

/** Create tool implementation for search_standards. */
function searchStandardsTool(): GenesisMcpTool {
  return {
    name: 'search_standards',
    description: 'Search Genesis rules by query text or tag',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query text' },
        tag: { type: 'string', description: 'Filter by tag' },
      },
    },
    async execute(args): Promise<Record<string, unknown>> {
      const query = readOptionalString(args, 'query')?.toLowerCase();
      const tag = readOptionalString(args, 'tag')?.toLowerCase();
      const plugins = await loadPlugins(process.cwd());

      let filtered = plugins.rules;
      if (tag) {
        filtered = filtered.filter((rule) =>
          rule.metadata.tags.some((ruleTag) => ruleTag.toLowerCase() === tag),
        );
      }
      if (query) {
        filtered = filtered.filter((rule) => {
          const haystack = [
            rule.metadata.description,
            rule.metadata.rationale,
            rule.metadata.standardsSection,
            rule.metadata.tags.join(' '),
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(query);
        });
      }

      const rules: RuleMetadata[] = filtered
        .map((rule) => rule.metadata)
        .sort((a, b) => a.id.localeCompare(b.id));
      return { rules };
    },
  };
}

/** Create tool implementation for generate_openapi. */
function generateOpenapiTool(): GenesisMcpTool {
  return {
    name: 'generate_openapi',
    description: 'Generate an OpenAPI spec stub for a resource',
    inputSchema: {
      type: 'object',
      properties: {
        resource: { type: 'string', description: 'Resource name (for example orders)' },
        operations: { type: 'array', description: 'HTTP operations (for example GET POST)' },
      },
      required: ['resource', 'operations'],
    },
    execute(args): Promise<Record<string, unknown>> {
      const resource = readRequiredString(args, 'resource');
      const operations = readOptionalStringArray(args, 'operations') ?? ['GET'];
      const pathLines: string[] = [];

      for (const op of operations) {
        const method = op.toLowerCase();
        pathLines.push(`  /${resource}:`);
        pathLines.push(`    ${method}:`);
        pathLines.push(`      summary: "${op} ${resource}"`);
        pathLines.push('      responses:');
        pathLines.push('        "200":');
        pathLines.push('          description: Success');
      }

      const yamlDoc = [
        'openapi: "3.0.3"',
        'info:',
        `  title: ${resource} API`,
        '  version: "1.0.0"',
        'paths:',
        ...pathLines,
      ].join('\n');

      return Promise.resolve({ yaml: yamlDoc });
    },
  };
}

/** Create tool implementation for add_health_endpoint. */
function addHealthEndpointTool(): GenesisMcpTool {
  return {
    name: 'add_health_endpoint',
    description: 'Generate a health endpoint handler for a service',
    inputSchema: {
      type: 'object',
      properties: {
        routerPath: { type: 'string', description: 'Router file path' },
      },
      required: ['routerPath'],
    },
    execute(args): Promise<Record<string, unknown>> {
      const routerPath = readRequiredString(args, 'routerPath');
      const healthHandler = [
        'export const healthHandler = async (): Promise<{ statusCode: number; body: string }> => {',
        '  return {',
        '    statusCode: 200,',
        "    body: JSON.stringify({ status: 'healthy', timestamp: new Date().toISOString() }),",
        '  };',
        '};',
      ].join('\n');

      return Promise.resolve({
        diff: healthHandler,
        applied: false,
        routerPath,
      });
    },
  };
}

/** Create tool implementation for get_compliance_score. */
function getComplianceScoreTool(): GenesisMcpTool {
  return {
    name: 'get_compliance_score',
    description: 'Get the compliance score for a project',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Project path' },
      },
    },
    async execute(args): Promise<Record<string, unknown>> {
      const projectRoot = resolveProjectRoot(readOptionalString(args, 'path'), undefined);
      const { result } = await runValidation(projectRoot);
      const score = scoreValidationResult(result);

      let lastRun: string | null = null;
      try {
        await ensureGenesisGitignore(projectRoot);
        const cache = openCache(projectRoot);
        const lastRunRow = cache.getLastRun(projectRoot);
        if (lastRunRow) {
          lastRun = lastRunRow.timestamp;
        }
        cache.close();
      } catch {
        // cache may not exist yet
      }

      return {
        score: score.score,
        lastRun,
        violationCount: result.violations.length,
        rulesSkipped: result.rulesSkipped,
      };
    },
  };
}

/** Create tool implementation for list_rules. */
function listRulesTool(): GenesisMcpTool {
  return {
    name: 'list_rules',
    description: 'List available Genesis rules with optional filters',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Filter by rule category' },
        severity: { type: 'string', description: 'Filter by severity' },
        enabled: { type: 'boolean', description: 'Filter by enabled state' },
      },
    },
    async execute(args): Promise<Record<string, unknown>> {
      const category = readOptionalString(args, 'category')?.toLowerCase();
      const severityRaw = readOptionalString(args, 'severity');
      const severity = severityRaw as Severity | undefined;
      const enabled = readOptionalBoolean(args, 'enabled');
      const plugins = await loadPlugins(process.cwd());
      const { config } = await loadConfig(process.cwd());

      let filtered = plugins.rules;
      if (category) {
        filtered = filtered.filter((rule) => rule.metadata.category === category);
      }
      if (severity) {
        filtered = filtered.filter((rule) => rule.metadata.severity === severity);
      }
      if (enabled !== undefined) {
        filtered = filtered.filter((rule) =>
          enabled ? isRuleEnabled(rule, config) : !isRuleEnabled(rule, config),
        );
      }

      const rules: RuleMetadata[] = filtered
        .map((rule) => rule.metadata)
        .sort((a, b) => a.id.localeCompare(b.id));
      return { rules };
    },
  };
}