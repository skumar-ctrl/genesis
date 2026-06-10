export async function createUserHandler(): Promise<{ statusCode: number; body: string }> {
  return {
    statusCode: 201,
    body: JSON.stringify({
      success: true,
      data: { userId: '01ARZ3NDEKTSV4RRFFQ69G5FAV' },
    }),
  };
}
