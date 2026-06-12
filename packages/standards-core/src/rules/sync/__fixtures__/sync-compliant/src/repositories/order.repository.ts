export interface OrderRepositoryPort {
  create(input: unknown): Promise<unknown>;
  getById(id: string): Promise<unknown>;
}

export class OrderRepository implements OrderRepositoryPort {
  public async create(input: unknown): Promise<unknown> {
    return input;
  }

  public async getById(id: string): Promise<unknown> {
    return id;
  }
}
