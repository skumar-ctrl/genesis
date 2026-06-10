export const routes = [
  {
    method: 'GET',
    path: '/v1/user/:id',
    handler: () => ({}),
    pathParams: { id: { type: 'string' } },
  },
  {
    method: 'POST',
    path: '/v1/user',
    handler: () => ({}),
    headers: ['Idempotency-Key'],
  },
];
