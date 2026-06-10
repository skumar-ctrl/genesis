export const routes = [
  {
    method: 'GET',
    path: '/v1/user/{userId}',
    pathParams: {
      userId: { type: 'string', format: 'uuid' },
    },
    responseSchema: {},
  },
];
