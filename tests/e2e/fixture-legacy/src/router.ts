import type { Route } from '@its/chassislibs/router.js';
import { getHealth } from './handlers/getHealth.js';
import { getWarmup } from './handlers/getWarmup.js';

export const routes: Route[] = [
  {
    method: 'GET',
    path: '/health',
    handler: getHealth,
    responseSchema: { $ref: '../schemas/health-response.json' },
  },
  {
    method: 'GET',
    path: '/warmup',
    handler: getWarmup,
    responseSchema: { $ref: '../schemas/health-response.json' },
  },
];