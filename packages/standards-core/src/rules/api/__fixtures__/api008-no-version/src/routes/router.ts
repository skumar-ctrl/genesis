export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: {},
  },
  {
    method: 'GET',
    path: '/user/:id',
    handler: () => ({}),
    pathParams: { id: { type: 'string' } },
    responseSchema: {},
  },
];
