import type { ExtendedRoute } from '@its/chassislibs';
import { getHealth } from '../handlers/getHealth.js';
import { getWarmup } from '../handlers/getWarmup.js';
import healthResponseSchema from '../schemas/health-response.json' with { type: 'json' };
export const routes: ExtendedRoute[] = [
  {
    method: 'GET',
    path: '/health',
    handler: getHealth,
    responseSchema: healthResponseSchema,
  },
  {
    method: 'GET',
    path: '/warmup',
    handler: getWarmup,
    responseSchema: healthResponseSchema,
  },
];
