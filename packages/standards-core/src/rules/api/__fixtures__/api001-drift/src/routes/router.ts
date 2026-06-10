export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: {},
  },
  {
    method: 'GET',
    path: '/v1/user/:id',
    handler: () => ({}),
    responseSchema: {},
  },
];
