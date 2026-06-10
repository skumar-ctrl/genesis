export const createGroup = async () => {
  try {
    return { statusCode: 201 };
  } catch {
    return errorResponse('failed', 500);
  }
};
