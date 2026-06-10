import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';

/**
 * Generates the OpenAPI 3.1 specification and schema files.
 * Satisfies: API-001, API-002 (docs:validate script added by NpmScriptsComponent).
 */
export class OpenApiComponent extends Component {
  constructor(project: NodeProject, serviceName: string) {
    super(project);

    const title = serviceName
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    new SampleFile(project, 'docs/openapi.yaml', {
      contents: [
        'openapi: 3.1.0',
        'info:',
        `  title: ${title} Service`,
        "  version: '1.0.0'",
        "  description: 'ITS-compliant AWS Lambda microservice'",
        'paths:',
        '  /health:',
        '    get:',
        '      operationId: getHealth',
        '      summary: Health check',
        '      tags: [health]',
        '      responses:',
        "        '200':",
        '          description: Service is healthy',
        '          content:',
        '            application/json:',
        '              schema:',
        "                $ref: '../src/schemas/health-response.json'",
        '  /warmup:',
        '    get:',
        '      operationId: getWarmup',
        '      summary: Lambda warmup endpoint',
        '      tags: [health]',
        '      responses:',
        "        '200':",
        '          description: Lambda warmed up',
        '          content:',
        '            application/json:',
        '              schema:',
        "                $ref: '../src/schemas/health-response.json'",
      ].join('\n'),
    });
  }
}
