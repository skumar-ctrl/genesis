import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { readSamTemplate, findTsFiles, openSourceFile, violation } from './helpers.js';

const RULE_ID = 'ARCH-008';

type ApiEvent = {
  Type?: string;
  Properties?: { ApiKeyRequired?: boolean; Method?: string; Path?: string };
};

type PolicyStatement = {
  Effect?: string;
  Action?: string | string[];
  Resource?: unknown;
};

type IamPolicy = {
  Statement?: PolicyStatement[];
};

function hasLambdaInvokeAction(policy: IamPolicy): boolean {
  const stmts = policy.Statement ?? [];
  return stmts.some((s) => {
    const actions = Array.isArray(s.Action) ? s.Action : [s.Action ?? ''];
    return actions.some((a) => typeof a === 'string' && a.toLowerCase().includes('lambda:invokefunction'));
  });
}

export const ARCH008: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No Lambda-to-Lambda invocation; API Gateway must require API keys',
    category: 'architecture',
    severity: 'error',
    description:
      'Services must not invoke other Lambdas directly. All API Gateway methods must have ApiKeyRequired: true.',
    rationale:
      'Lambda-to-Lambda coupling creates tight dependencies and bypasses API Gateway auth. API keys enforce access control at the gateway layer.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['architecture', 'api-gateway', 'security', 'sam'],
    standardsSection: 'ARCH Rule 5',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const violations: Violation[] = [];

    const template = await readSamTemplate(context.projectRoot, context.samTemplatePath);
    if (template) {
      for (const [resourceName, resource] of Object.entries(template.Resources ?? {})) {
        if (resource.Type !== 'AWS::Serverless::Function') continue;

        const props = resource.Properties ?? {};

        // Check IAM policies for lambda:InvokeFunction
        const policies = (props['Policies'] as IamPolicy[] | undefined) ?? [];
        for (const policy of policies) {
          if (hasLambdaInvokeAction(policy)) {
            violations.push(
              violation(
                RULE_ID,
                'error',
                templatePath,
                `Resource "${resourceName}" has an IAM policy granting lambda:InvokeFunction. Services must not invoke other Lambdas directly.`,
                'Remove the lambda:InvokeFunction permission and use API Gateway to call other services instead.',
              ),
            );
          }
        }

        // Check API Gateway events for ApiKeyRequired
        const events = (props['Events'] as Record<string, ApiEvent> | undefined) ?? {};
        for (const [eventName, event] of Object.entries(events)) {
          if (event.Type !== 'Api' && event.Type !== 'HttpApi') continue;
          // Public liveness/warmup probes (x-its-auth: none) are intentionally keyless.
          if (event.Properties?.Path === '/health' || event.Properties?.Path === '/warmup') continue;
          if (event.Properties?.ApiKeyRequired !== true) {
            violations.push(
              violation(
                RULE_ID,
                'error',
                templatePath,
                `API event "${eventName}" on resource "${resourceName}" does not have ApiKeyRequired: true.`,
                'Set ApiKeyRequired: true on all API Gateway event definitions.',
              ),
            );
          }
        }
      }
    }

    // Also check TypeScript source for direct Lambda SDK calls
    const srcDir = join(context.projectRoot, 'src');
    const tsFiles = await findTsFiles(srcDir);
    for (const filePath of tsFiles) {
      const sf = openSourceFile(filePath);
      if (!sf) continue;
      const text = sf.getFullText();
      // Detect LambdaClient + InvokeCommand / send(new InvokeCommand
      if (
        (text.includes('InvokeCommand') || text.includes("'lambda:InvokeFunction'")) &&
        text.includes('@aws-sdk/client-lambda')
      ) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            filePath,
            'File uses @aws-sdk/client-lambda InvokeCommand — direct Lambda-to-Lambda invocation is not allowed.',
            'Call the target service through its API Gateway endpoint instead.',
          ),
        );
      }
    }

    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: No Lambda-to-Lambda invocation; API Gateway must require API keys.`,
      '',
      'Services must:',
      '  1. NOT grant lambda:InvokeFunction in IAM policies',
      '  2. NOT use @aws-sdk/client-lambda InvokeCommand',
      '  3. Set ApiKeyRequired: true on all API Gateway events except the public /health and /warmup probes',
      '',
      'Use API Gateway as the integration point between services.',
      'This ensures auth, rate limiting, and observability at the gateway layer.',
    ].join('\n');
  },
};
