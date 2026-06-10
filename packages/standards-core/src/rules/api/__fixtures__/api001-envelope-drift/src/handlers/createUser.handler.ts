export const createUserHandler = async () => ({
  statusCode: 201,
  body: JSON.stringify({
    success: true,
    data: { userId: 'u-1' },
  }),
});
