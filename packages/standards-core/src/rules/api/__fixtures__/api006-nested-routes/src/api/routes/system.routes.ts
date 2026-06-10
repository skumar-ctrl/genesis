export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: {},
  },
  {
    method: 'GET',
    path: '/warmup',
    handler: () => ({ warmed: true }),
    responseSchema: {},
  },
];
