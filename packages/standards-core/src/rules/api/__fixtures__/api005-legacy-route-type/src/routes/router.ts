import type { Route } from '@its/chassislibs/router.js';
import healthResponseSchema from '../schemas/health-response.json' with { type: 'json' };

export const routes: Route[] = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: healthResponseSchema,
  },
  {
    method: 'GET',
    path: '/warmup',
    handler: () => ({ status: 'warm' }),
    responseSchema: healthResponseSchema,
  },
];
