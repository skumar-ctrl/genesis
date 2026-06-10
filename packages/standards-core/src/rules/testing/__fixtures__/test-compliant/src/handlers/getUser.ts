/** Retrieves a user by ID. */
export async function getUser(id: string): Promise<{ id: string }> {
  return { id };
}
