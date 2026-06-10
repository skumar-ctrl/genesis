export class MockUserRepository {
  private users: Array<{ id: string }> = [];
  reset(): void { this.users = []; }
  seed(data: Array<{ id: string }>): void { this.users = [...data]; }
  async findById(id: string) { return this.users.find((u) => u.id === id) ?? null; }
}
