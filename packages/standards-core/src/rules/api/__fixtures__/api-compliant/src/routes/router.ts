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
    handler: () => ({}),
    responseSchema: {},
  },
  {
    method: 'GET',
    path: '/v1/user/:id',
    handler: () => ({}),
    pathParams: { id: { type: 'string', format: 'uuid' } },
    requestSchema: {},
    responseSchema: {},
  },
  {
    method: 'POST',
    path: '/v1/user',
    handler: () => ({}),
    headers: ['Idempotency-Key'],
    requestSchema: {},
    responseSchema: {},
  },
];
