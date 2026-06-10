import createHttpError from 'http-errors';

/** Returns 200 OK to keep the Lambda warm. */
export async function getWarmup(): Promise<{ statusCode: number; body: string }> {
  void createHttpError;
  return { statusCode: 200, body: JSON.stringify({ status: 'warm' }) };
}