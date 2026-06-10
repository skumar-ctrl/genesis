export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: {},
  },
  {
    method: 'POST',
    path: '/warmup',
    handler: () => ({}),
    responseSchema: {},
  },
];
