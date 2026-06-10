import { copyFile, readdir, stat } from 'fs/promises';
import { join, relative } from 'path';
import { listBackups } from './backup.js';

/**
 * Restores all files from the most recent backup snapshot.
 * Returns the backup directory that was used, or null if no backups exist.
 */
export async function rollback(projectRoot: string): Promise<string | null> {
  const backups = await listBackups(projectRoot);
  if (backups.length === 0) return null;

  const latestBackup = backups[0]!;
  await restoreDirectory(latestBackup, latestBackup, projectRoot);
  return latestBackup;
}

/**
 * Restores files from a specific backup directory into projectRoot.
 */
export async function rollbackFrom(backupDir: string, projectRoot: string): Promise<void> {
  await restoreDirectory(backupDir, backupDir, projectRoot);
}

async function restoreDirectory(
  currentDir: string,
  backupRoot: string,
  projectRoot: string,
): Promise<void> {
  const entries = await readdir(currentDir);
  for (const entry of entries) {
    const srcPath = join(currentDir, entry);
    const entryStat = await stat(srcPath);
    if (entryStat.isDirectory()) {
      await restoreDirectory(srcPath, backupRoot, projectRoot);
    } else {
      const relPath = relative(backupRoot, srcPath);
      const destPath = join(projectRoot, relPath);
      await copyFile(srcPath, destPath);
    }
  }
}
