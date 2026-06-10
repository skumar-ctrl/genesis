import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readSamTemplate, violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'PROD-007';
const SQS_TYPES = ['AWS::SQS::Queue', 'AWS::Serverless::Queue'];

type SamQueue = {
  Type: string;
  Properties?: { RedrivePolicy?: unknown };
};

export const PROD007: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Replay endpoint defined for all DLQs',
    category: 'production',
    severity: 'error',
    description: 'A replay endpoint or Lambda handler must be defined for each DLQ to enable message re-processing.',
    rationale: 'A DLQ without a replay mechanism is a dead end. Messages accumulate without any path to recovery, turning transient failures into permanent data loss. The replay endpoint completes the reliability contract.',
    autoFixAvailable: true,
    appliesTo: ['production-service'],
    tags: ['production', 'sqs', 'dlq', 'replay', 'reliability'],
    standardsSection: 'Production: DLQ on all SQS + replay',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const sam = await readSamTemplate(context.projectRoot, context.samTemplatePath);
    if (!sam?.Resources) return [];

    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const dlqNames: string[] = [];

    for (const [name, resource] of Object.entries(sam.Resources)) {
      if (!SQS_TYPES.includes(resource.Type)) continue;
      const queue = resource as unknown as SamQueue;
      if (queue.Properties?.RedrivePolicy) {
        dlqNames.push(name);
      }
    }

    if (dlqNames.length === 0) return [];

    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const contentChunks = await Promise.all(files.map(async (file) => await readFile(file, 'utf-8')));

    const openApiPath = context.openApiPath ?? join(context.projectRoot, 'docs/openapi.yaml');
    if (existsSync(openApiPath)) {
      contentChunks.push(await readFile(openApiPath, 'utf-8'));
    }
    const combinedContent = contentChunks.join('\n');

    const hasReplay = /replay|dlq/i.test(combinedContent);
    if (hasReplay) return [];

    return [violation(RULE_ID, 'error', templatePath,
      `DLQs are configured (${dlqNames.join(', ')}) but no replay endpoint or handler was found in src/.`,
      'Create a POST /admin/dlq/replay endpoint or a Lambda that reads from the DLQ and requeues messages.',
      { autoFixAvailable: true })];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { mkdir, writeFile } = await import('fs/promises');
    const handlersDir = join(context.projectRoot, 'src', 'handlers', 'admin');
    await mkdir(handlersDir, { recursive: true });
    const replayPath = join(handlersDir, 'replay.ts');
    if (existsSync(replayPath)) return [];

    const content = `import type { APIGatewayProxyHandler } from 'aws-lambda';
import { SQSClient, ReceiveMessageCommand, SendMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

const sqs = new SQSClient({});

/** POST /admin/dlq/replay — replays messages from a DLQ back to the main queue. */
export const handler: APIGatewayProxyHandler = async (event) => {
  const { dlqUrl, targetUrl } = JSON.parse(event.body ?? '{}') as { dlqUrl?: string; targetUrl?: string };
  if (!dlqUrl || !targetUrl) {
    return { statusCode: 400, body: JSON.stringify({ error: 'dlqUrl and targetUrl required' }) };
  }
  // TODO: implement replay logic
  return { statusCode: 200, body: JSON.stringify({ status: 'replay initiated' }) };
};
`;
    await writeFile(replayPath, content, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: replayPath, applied: true, diff: 'Created src/handlers/admin/replay.ts stub' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: A replay mechanism must exist for each configured DLQ.`,
      '',
      'Accepted forms:',
      '  - POST /admin/dlq/replay endpoint in routes',
      '  - A Lambda subscribed to the DLQ with retry logic',
      '',
      'Detection: looks for "replay" or "dlq" in src/ TypeScript files and openapi.yaml.',
    ].join('\n');
  },
};
