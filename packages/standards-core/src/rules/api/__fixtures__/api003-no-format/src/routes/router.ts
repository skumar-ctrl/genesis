export const routes = [
  {
    method: 'GET',
    path: '/v1/user/{userId}',
    handler: () => ({}),
    pathParams: {
      userId: { type: 'string', required: true },
    },
    queryParams: {
      companyId: { type: 'string', required: true },
    },
    responseSchema: {},
  },
];
