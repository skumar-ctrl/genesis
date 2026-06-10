import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { transform } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'OBS-001';
const CONSOLE_RE = /\bconsole\.(log|info|warn|error|debug)\s*\(/g;

export const OBS001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No bare console logging',
    category: 'observability',
    severity: 'error',
    description: 'console.log/info/warn/error calls are prohibited. Use tracer.getLogger() from ChassisLibs.',
    rationale: 'Bare console calls produce unstructured output with no correlation IDs, log levels, or CloudWatch metadata. Structured logging via ChassisLibs ensures all logs are correlated to the request.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['logging', 'observability', 'chassis'],
    standardsSection: 'Rule 23',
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
      const matches = [...content.matchAll(CONSOLE_RE)];
      if (matches.length > 0) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            `${matches.length} bare console call(s) detected.`,
            "Replace console.* with `const logger = tracer.getLogger(); logger.info(...)`.",
            { autoFixAvailable: true },
          ),
        );
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const results: FixResult[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      if (!CONSOLE_RE.test(content)) continue;
      CONSOLE_RE.lastIndex = 0;

      const result = await transform(
        file,
        (sf) => {
          let text = sf.getFullText();
          text = text
            .replace(/\bconsole\.log\s*\(/g, 'logger.info(')
            .replace(/\bconsole\.info\s*\(/g, 'logger.info(')
            .replace(/\bconsole\.warn\s*\(/g, 'logger.warn(')
            .replace(/\bconsole\.error\s*\(/g, 'logger.error(')
            .replace(/\bconsole\.debug\s*\(/g, 'logger.debug(');

          if (!text.includes('tracer.getLogger()') && !text.includes('const logger')) {
            text = `const logger = tracer.getLogger();\n${text}`;
          }
          sf.replaceWithText(text);
        },
        { projectRoot: context.projectRoot },
      );
      results.push({ ruleId: RULE_ID, filePath: file, applied: true, diff: result.diff });
    }
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: Use tracer.getLogger() — no bare console calls.`,
      '',
      'All log output must go through the ChassisLibs structured logger:',
      "  import { tracer } from '@its/chassislibs';",
      '  const logger = tracer.getLogger();',
      '  logger.info({ userId }, "user fetched");',
      '',
      'Benefits: correlation IDs, structured JSON, X-Ray integration, CloudWatch Insights queries.',
    ].join('\n');
  },
};
