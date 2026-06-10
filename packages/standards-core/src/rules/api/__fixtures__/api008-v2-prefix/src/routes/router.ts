export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: {},
  },
  {
    method: 'GET',
    path: '/api/v2/user',
    handler: () => ({}),
    responseSchema: {},
  },
];
