import createError from 'http-errors';

export function getUser(id: string): unknown {
  if (!id) throw createError(400, 'Bad id');
  return { id };
}
