import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'OBS-004';

// Safe env vars that are not secrets
const SAFE_ENV_VARS = new Set([
  'NODE_ENV', 'PORT', 'HOST', 'LOG_LEVEL', 'AWS_REGION', 'AWS_DEFAULT_REGION',
  'AWS_EXECUTION_ENV', 'LAMBDA_TASK_ROOT', 'LAMBDA_RUNTIME_DIR', 'AWS_LAMBDA_FUNCTION_NAME',
  'AWS_LAMBDA_FUNCTION_MEMORY_SIZE', 'AWS_LAMBDA_FUNCTION_VERSION', 'TZ',
]);

const PROCESS_ENV_RE = /process\.env\.([A-Z_][A-Z0-9_]*)/g;

export const OBS004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Config via SSMService — no process.env for secrets',
    category: 'observability',
    severity: 'error',
    description: 'Secrets and configuration must be loaded via SSMService from ChassisLibs. process.env is prohibited for secret values.',
    rationale: 'process.env variables are visible in Lambda configuration, CloudFormation templates, and CI logs. SSM Parameter Store provides encryption, access logging, and rotation.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['ssm', 'config', 'secrets', 'observability'],
    standardsSection: 'Rule 21',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const violations: Violation[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      const matches = [...content.matchAll(PROCESS_ENV_RE)];

      for (const match of matches) {
        const varName = match[1]!;
        if (!SAFE_ENV_VARS.has(varName)) {
          violations.push(
            violation(
              RULE_ID, 'error', file,
              `process.env.${varName} used for configuration — use SSMService instead.`,
              "Replace process.env access with SSMService.get('/{Environment}/{ServiceName}/{Param}') from @its/chassislibs.",
            ),
          );
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Use SSMService for all config/secrets — no process.env.`,
      '',
      "Allowed: process.env.NODE_ENV, PORT, AWS_REGION (runtime-provided, not secrets).",
      '',
      'Use SSMService:',
      "  import { SSMService } from '@its/chassislibs';",
      "  const dbUrl = await SSMService.get('/prod/user-service/DbUrl');",
    ].join('\n');
  },
};
