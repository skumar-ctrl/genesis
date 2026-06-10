import { SSMService } from '@its/chassislibs';

export async function loadConfig(): Promise<{ dbUrl: string }> {
  // Violation: only 2 path segments, should be /{Environment}/{ServiceName}/{param}
  const dbUrl = await SSMService.get('/secrets/db-url');
  return { dbUrl };
}
