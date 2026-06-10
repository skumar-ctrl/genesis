export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: { $ref: '../schemas/health-response.json' },
  },
  {
    method: 'GET',
    path: '/warmup',
    handler: () => ({ status: 'warm' }),
    responseSchema: { $ref: '../schemas/health-response.json' },
  },
];
