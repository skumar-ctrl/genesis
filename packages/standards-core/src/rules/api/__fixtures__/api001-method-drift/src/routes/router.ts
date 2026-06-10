export const routes = [
  {
    method: 'POST',
    path: '/v1/user',
    handler: createUserHandler,
    bodySchema: {},
  },
];
