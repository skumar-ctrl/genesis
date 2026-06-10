import { SSMService } from '@its/chassislibs';

export async function loadConfig(): Promise<{ dbUrl: string; apiKey: string }> {
  // Violation: storing multiple values as a JSON blob in a single SSM parameter
  const blob = await SSMService.get('/prod/user-service/Config');
  const config = JSON.parse(blob);
  return config;
}
