export const routes = [
  {
    method: 'GET',
    path: '/health',
    handler: () => ({ status: 'ok' }),
    responseSchema: {},
  },
  {
    method: 'POST',
    path: '/v1/user',
    handler: () => ({}),
    requestSchema: {},
    responseSchema: {},
  },
];
