// filename is createUser.ts but handler is named handleCreate — mismatch
export async function handleCreate(event: unknown): Promise<unknown> {
  return { message: 'created', event };
}
