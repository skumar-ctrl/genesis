export const routes = [
  {
    method: 'GET',
    path: '/v1/user',
    handler: () => ({}),
    queryParams: { page: { type: 'number' }, limit: { type: 'number' } },
    responseSchema: {},
  },
];
