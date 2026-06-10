import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { transform } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'OBS-007';

const FORBIDDEN_CLIENTS = ['axios', 'node-fetch', 'got', 'superagent', 'request', 'undici'];
const FORBIDDEN_IMPORT_RE = new RegExp(`from ['"](?:${FORBIDDEN_CLIENTS.join('|')})['"]`);
// Native fetch: detect standalone fetch( calls without RESTClient in scope
const NATIVE_FETCH_RE = /(?<![.\w])fetch\s*\(/;
const REST_CLIENT_RE = /RESTClient|SOAPClient|XMLClient/;

export const OBS007: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'ChassisLibs HTTP clients only',
    category: 'observability',
    severity: 'error',
    description: 'HTTP calls must use RESTClient, SOAPClient, or XMLClient from ChassisLibs. axios, fetch, node-fetch, and similar are prohibited.',
    rationale: 'ChassisLibs HTTP clients automatically inject X-Ray trace headers, correlation IDs, and structured logging on every outbound request. Third-party clients bypass all of this.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['http', 'chassis', 'observability', 'tracing'],
    standardsSection: 'Rule 24',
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

      if (FORBIDDEN_IMPORT_RE.test(content)) {
        const found = FORBIDDEN_CLIENTS.find((c) => content.includes(`from '${c}'`) || content.includes(`from "${c}"`));
        violations.push(
          violation(
            RULE_ID, 'error', file,
            `Forbidden HTTP client "${found}" imported. Use RESTClient/SOAPClient/XMLClient from ChassisLibs.`,
            "Replace with: import { RESTClient } from '@its/chassislibs';",
            { autoFixAvailable: true },
          ),
        );
      } else if (NATIVE_FETCH_RE.test(content) && !REST_CLIENT_RE.test(content)) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            'Native fetch() call detected. Use RESTClient/SOAPClient/XMLClient from ChassisLibs.',
            "Replace fetch() with new RESTClient().get(...) from '@its/chassislibs'.",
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
      if (!FORBIDDEN_IMPORT_RE.test(content)) continue;

      const result = await transform(
        file,
        (sf) => {
          let text = sf.getFullText();
          // Remove forbidden import lines and add a TODO comment
          for (const client of FORBIDDEN_CLIENTS) {
            const importLine = new RegExp(`^import .+ from ['"]${client}['"];?\\n?`, 'm');
            text = text.replace(importLine, `// TODO: replace with RESTClient from '@its/chassislibs'\n`);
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
      `${RULE_ID}: Use ChassisLibs HTTP clients — axios/fetch/node-fetch are prohibited.`,
      '',
      'Allowed clients (from @its/chassislibs):',
      '  RESTClient   — for REST/JSON APIs',
      '  SOAPClient   — for SOAP/XML APIs',
      '  XMLClient    — for XML REST APIs',
      '',
      'These clients automatically:',
      '  - Inject X-Ray trace segment headers',
      '  - Add correlation IDs to every outbound request',
      '  - Log requests/responses in structured format',
    ].join('\n');
  },
};
