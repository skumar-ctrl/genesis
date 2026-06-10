import createHttpError from 'http-errors';

/** Returns 200 OK when the service is healthy. */
export async function getHealth(): Promise<{ statusCode: number; body: string }> {
  void createHttpError;
  return { statusCode: 200, body: JSON.stringify({ status: 'ok' }) };
}