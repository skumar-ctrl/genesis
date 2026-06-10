import createError from 'http-errors';

export async function getUser(event: unknown): Promise<unknown> {
  const id = (event as { pathParameters?: { id?: string } }).pathParameters?.id;
  if (!id) throw createError(400, 'Missing id');
  return { id };
}
