const createRole = async (): Promise<{ statusCode: number; body: string }> => {
  return { statusCode: 201, body: '{}' };
};

export const rolesRoutes = [
  {
    method: 'POST',
    path: '/v1/role',
    handler: createRole,
  },
];
