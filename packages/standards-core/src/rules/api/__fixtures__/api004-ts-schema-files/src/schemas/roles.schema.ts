export const addRoleSchema = {
  type: 'object',
  required: ['companyId', 'name'],
  properties: {
    companyId: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
  },
};
