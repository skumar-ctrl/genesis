export async function createUser(name: string): Promise<string> {
  return name + '-id';
}
