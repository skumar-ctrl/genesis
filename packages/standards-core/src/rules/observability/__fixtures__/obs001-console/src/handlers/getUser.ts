export async function handler(): Promise<{ statusCode: number }> {
  console.log('getUser handler invoked');
  console.error('something went wrong');
  return { statusCode: 200 };
}
