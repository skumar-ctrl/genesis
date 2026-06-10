import { writeFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation, readSamTemplateDetailed } from '../architecture/helpers.js';

const RULE_ID = 'OBS-002';

export const OBS002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'X-Ray tracing enabled in SAM template',
    category: 'observability',
    severity: 'error',
    description: 'template.yaml must have Globals.Function.Tracing set to "Active".',
    rationale: 'X-Ray tracing is required to correlate requests across Lambda, API Gateway, and downstream services. Without it, distributed debugging is impossible.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['xray', 'tracing', 'observability', 'sam'],
    standardsSection: 'Rule 22',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const samResult = await readSamTemplateDetailed(context.projectRoot, context.samTemplatePath);
    if (!samResult.exists) {
      return [
        violation(RULE_ID, 'error', templatePath, 'template.yaml not found.', 'Create template.yaml with Globals.Function.Tracing: Active.', { autoFixAvailable: true }),
      ];
    }
    if (!samResult.template) {
      return [
        violation(
          RULE_ID,
          'error',
          templatePath,
          `template.yaml could not be parsed (${samResult.parseError ?? 'invalid YAML'}).`,
          'Fix YAML syntax and CloudFormation tags so the template can be parsed before validation.',
          { autoFixAvailable: false },
        ),
      ];
    }

    const globals = samResult.template as unknown as { Globals?: { Function?: { Tracing?: string } } };
    if (globals.Globals?.Function?.Tracing === 'Active') return [];

    return [
      violation(
        RULE_ID, 'error', templatePath,
        `Globals.Function.Tracing is not set to "Active" (found: ${String(globals.Globals?.Function?.Tracing ?? 'missing')}).`,
        'Add Globals:\n  Function:\n    Tracing: Active\nto template.yaml.',
        { autoFixAvailable: true },
      ),
    ];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const templatePath = join(context.projectRoot, 'template.yaml');
    const { readFile } = await import('fs/promises');
    let content: string;
    try {
      content = await readFile(templatePath, 'utf-8');
    } catch {
      const stub = `AWSTemplateFormatVersion: '2010-09-09'\nTransform: AWS::Serverless-2016-10-31\n\nGlobals:\n  Function:\n    Tracing: Active\n`;
      await writeFile(templatePath, stub, 'utf-8');
      return [{ ruleId: RULE_ID, filePath: templatePath, applied: true, diff: `+Globals:\n+  Function:\n+    Tracing: Active` }];
    }

    if (content.includes('Tracing: Active')) {
      return [{ ruleId: RULE_ID, filePath: templatePath, applied: false, error: 'Tracing: Active already present' }];
    }

    const fixed = content.includes('Globals:')
      ? content.replace(/Globals:\s*\n(\s+Function:\s*\n)?/, `Globals:\n  Function:\n    Tracing: Active\n`)
      : content + `\nGlobals:\n  Function:\n    Tracing: Active\n`;

    await writeFile(templatePath, fixed, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: templatePath, applied: true, diff: '+    Tracing: Active' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: template.yaml must enable X-Ray tracing globally.`,
      '',
      'Add to template.yaml:',
      'Globals:',
      '  Function:',
      '    Tracing: Active',
      '',
      'This enables AWS X-Ray on every Lambda in the stack without per-function configuration.',
    ].join('\n');
  },
};
