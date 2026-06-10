import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';

/**
 * Scaffolds the ChassisLibs entry point, router, handlers, and src directory structure.
 * Satisfies: ARCH-001, ARCH-002, ARCH-004, ARCH-005, ARCH-006, API-004,
 *             API-005, API-006, API-007, OBS-001, INFRA-005, TEST-005.
 */
export class ChassisLibsComponent extends Component {
  constructor(project: NodeProject) {
    super(project);

    new SampleFile(project, 'src/index.ts', {
      contents: [
        "import { composeRoutes, buildRouter } from '@its/chassislibs';",
        "import { routes } from './routes/router.js';",
        '',
        'const composedRoutes = composeRoutes([routes]);',
        'const router = buildRouter(composedRoutes);',
        'export const handler = router;',
      ].join('\n'),
    });
    new SampleFile(project, 'src/routes/router.ts', {
      contents: [
        "import type { ExtendedRoute } from '@its/chassislibs';",
        "import { getHealth } from '../handlers/getHealth.js';",
        "import { getWarmup } from '../handlers/getWarmup.js';",
        "import healthResponseSchema from '../schemas/health-response.json' with { type: 'json' };",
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
      ].join('\n'),
    });

    new SampleFile(project, 'src/handlers/getHealth.ts', {
      contents: [
        "import createHttpError from 'http-errors';",
        '',
        '/** Returns 200 OK when the service is healthy. */',
        'export async function getHealth(): Promise<{ statusCode: number; body: string }> {',
        '  void createHttpError;',
        "  return { statusCode: 200, body: JSON.stringify({ status: 'ok' }) };",
        '}',
      ].join('\n'),
    });

    new SampleFile(project, 'src/handlers/getWarmup.ts', {
      contents: [
        "import createHttpError from 'http-errors';",
        '',
        '/** Returns 200 OK to keep the Lambda warm. */',
        'export async function getWarmup(): Promise<{ statusCode: number; body: string }> {',
        '  void createHttpError;',
        "  return { statusCode: 200, body: JSON.stringify({ status: 'warm' }) };",
        '}',
      ].join('\n'),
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
