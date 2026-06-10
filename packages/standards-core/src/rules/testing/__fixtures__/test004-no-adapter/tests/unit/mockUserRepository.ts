export class MockUserRepository {
  private users: Array<{ id: string }> = [];
  // adapter methods are missing — no state management implemented
  async findById(id: string) { return this.users.find((u) => u.id === id) ?? null; }
}
