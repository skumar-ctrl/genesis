import { copyFile, mkdir, readdir } from 'fs/promises';
import { join, relative, dirname } from 'path';

export const BACKUP_ROOT = '.genesis/backup';

/**
 * Copies each file in filePaths into `.genesis/backup/<ISO-timestamp>/`
 * preserving relative directory structure.
 * Returns the backup directory path.
 */
export async function backupFiles(filePaths: string[], projectRoot: string): Promise<string> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = join(projectRoot, BACKUP_ROOT, timestamp);

  for (const filePath of filePaths) {
    const relPath = relative(projectRoot, filePath);
    const destPath = join(backupDir, relPath);
    await mkdir(dirname(destPath), { recursive: true });
    await copyFile(filePath, destPath);
  }

  return backupDir;
}

/**
 * Returns backup snapshot directories sorted newest-first.
 */
export async function listBackups(projectRoot: string): Promise<string[]> {
  const backupRoot = join(projectRoot, BACKUP_ROOT);
  try {
    const entries = await readdir(backupRoot);
    return entries
      .map((e) => join(backupRoot, e))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}
