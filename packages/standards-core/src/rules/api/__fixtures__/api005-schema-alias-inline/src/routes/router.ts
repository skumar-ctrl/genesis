export const routes = [
  {
    method: 'POST',
    path: '/v1/user',
    handler: () => ({}),
    bodySchema: {
      type: 'object',
      properties: { name: { type: 'string' } },
    },
    responseBodySchema: {
      type: 'object',
      properties: { data: { type: 'object' } },
    },
  },
];
