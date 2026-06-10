export async function getUser(event: unknown): Promise<unknown> {
  const id = (event as { pathParameters?: { id?: string } }).pathParameters?.id;
  if (!id) throw new Error('Missing id');
  return { id };
}
