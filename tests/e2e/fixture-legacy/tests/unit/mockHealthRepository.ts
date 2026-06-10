/** In-memory health repository for testing. */
export class MockHealthRepository {
  private checks: Array<{ name: string; status: string }> = [];

  /** Resets all recorded health checks. */
  reset(): void {
    this.checks = [];
  }

  /** Seeds the repository with initial health check data. */
  seed(data: Array<{ name: string; status: string }>): void {
    this.checks = [...data];
  }

  /** Returns the current health check results. */
  findAll(): Array<{ name: string; status: string }> {
    return this.checks;
  }
}