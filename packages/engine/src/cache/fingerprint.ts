import { createHash } from 'crypto';
import { readFile } from 'fs/promises';

/**
 * Computes the SHA-256 hex digest of a file's UTF-8 content.
 * Used by isFileStale to detect content changes between runs.
 */
export async function hashFile(filePath: string): Promise<string> {
  const content = await readFile(filePath);
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Computes SHA-256 of an arbitrary string (for in-memory content).
 */
export function hashContent(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex');
}
