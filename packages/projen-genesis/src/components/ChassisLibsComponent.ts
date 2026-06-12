import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';
import { createHash } from 'crypto';

/**
 * Scaffolds the ChassisLibs entry point, router, handlers, and src directory structure.
 * Satisfies: ARCH-001, ARCH-002, ARCH-004, ARCH-005, ARCH-006, API-004,
 *             API-005, API-006, API-007, OBS-001, INFRA-005, TEST-005.
 */
export class ChassisLibsComponent extends Component {
  constructor(project: NodeProject) {
    super(project);
    const healthPointer = '#/paths/~1health/get';
    const warmupPointer = '#/paths/~1warmup/get';
    const routerBody = [
      "import { getHealth } from '../handlers/getHealth.js';",
      "import { getWarmup } from '../handlers/getWarmup.js';",
      "import healthResponseSchema from '../schemas/health-response.json' with { type: 'json' };",
      '',
      "import type { ExtendedRoute } from '@its/chassislibs';",
      '',
      'export const routes: ExtendedRoute[] = [',
      '  {',
      "    method: 'GET',",
      "    path: '/health',",
      '    handler: getHealth,',
      '    responseSchema: healthResponseSchema,',
      '  },',
      '  {',
      "    method: 'GET',",
      "    path: '/warmup',",
      '    handler: getWarmup,',
      '    responseSchema: healthResponseSchema,',
      '  },',
      '];',
      '',
      'export default routes;',
    ].join('\n');
    const getHealthHandlerBody = [
      "import createHttpError from 'http-errors';",
      '',
      '/** Returns 200 OK when the service is healthy. */',
      'export async function getHealth(): Promise<{ statusCode: number; body: string }> {',
      '  void createHttpError;',
      "  return { statusCode: 200, body: JSON.stringify({ status: 'ok' }) };",
      '}',
    ].join('\n');
    const getWarmupHandlerBody = [
      "import createHttpError from 'http-errors';",
      '',
      '/** Returns 200 OK to keep the Lambda warm. */',
      'export async function getWarmup(): Promise<{ statusCode: number; body: string }> {',
      '  void createHttpError;',
      "  return { statusCode: 200, body: JSON.stringify({ status: 'warm' }) };",
      '}',
    ].join('\n');
    const getHealthDtoBody = [
      'export type HealthResponse = Record<string, unknown>;',
      'export type GetHealthRequest = void;',
      'export type GetHealthResponse = HealthResponse;',
    ].join('\n');
    const getWarmupDtoBody = [
      'export type HealthResponse = Record<string, unknown>;',
      'export type GetWarmupRequest = void;',
      'export type GetWarmupResponse = HealthResponse;',
    ].join('\n');

    new SampleFile(project, 'src/index.ts', {
      contents: [
        "import { composeRoutes, buildRouter } from '@its/chassislibs';",
        "import { routes } from './routes/router.js';",
        '',
        'const router = buildRouter(composeRoutes([routes]));',
        'export const handler = router;',
      ].join('\n'),
    });
    new SampleFile(project, 'src/routes/router.ts', {
      contents: buildManagedSampleContents('#/paths', routerBody),
    });

    new SampleFile(project, 'src/handlers/getHealth.ts', {
      contents: buildManagedSampleContents(healthPointer, getHealthHandlerBody),
    });

    new SampleFile(project, 'src/handlers/getWarmup.ts', {
      contents: buildManagedSampleContents(warmupPointer, getWarmupHandlerBody),
    });
    new SampleFile(project, 'src/dtos/get-health.dto.ts', {
      contents: buildManagedSampleContents(healthPointer, getHealthDtoBody),
    });
    new SampleFile(project, 'src/dtos/get-warmup.dto.ts', {
      contents: buildManagedSampleContents(warmupPointer, getWarmupDtoBody),
    });

    new SampleFile(project, 'src/adapters/.gitkeep', { contents: '# directory placeholder' });
    new SampleFile(project, 'src/lib/.gitkeep', { contents: '# directory placeholder' });

    new SampleFile(project, 'src/schemas/health-response.json', {
      contents: JSON.stringify(
        {
          $schema: 'http://json-schema.org/draft-07/schema#',
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['ok', 'warm'] },
          },
          required: ['status'],
          additionalProperties: false,
        },
        null,
        2,
      ),
    });
  }
}

function buildManagedSampleContents(sourcePointer: string, content: string): string {
  return `${buildManagedHeader(sourcePointer, content)}\n\n${content}\n`;
}

function buildManagedHeader(sourcePointer: string, content: string): string {
  const hash = contentHash(content);
  return [
    '// ╭──────────────────────────────────────────────────────────────╮',
    '// │ GENESIS-MANAGED — DO NOT EDIT BY HAND                         │',
    `// │ Source : ${sourcePointer}`,
    '// │ Regen  : genesis sync',
    `// │ Hash   : genesis:managed ${hash}`,
    '// ╰──────────────────────────────────────────────────────────────╯',
  ].join('\n');
}

function contentHash(content: string): string {
  const normalized = content.replaceAll('\r\n', '\n');
  const hash = createHash('sha256');
  hash.update(normalized);
  return `sha256:${hash.digest('hex')}`;
}
