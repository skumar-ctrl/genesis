export function getCorrelationId(headers: Record<string, string | undefined>): string {
  return headers['X-Correlation-ID'] ?? 'no-correlation-id';
}
