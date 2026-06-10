import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

export const MIGRATION_PLAN_RELATIVE_PATH = '.genesis/migration-plan.md';

/** Write migration plan markdown and return absolute plan path. */
export async function writeMigrationPlan(
  projectRoot: string,
  markdownContent: string,
): Promise<string> {
  const genesisDir = join(projectRoot, '.genesis');
  await mkdir(genesisDir, { recursive: true });
  const planPath = join(projectRoot, MIGRATION_PLAN_RELATIVE_PATH);
  await writeFile(planPath, markdownContent, 'utf-8');
  return planPath;
}
