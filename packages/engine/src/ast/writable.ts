import { chmod, stat, writeFile } from 'fs/promises';
import { dirname } from 'path';
import { mkdir } from 'fs/promises';

/**
 * Write a file even if it has the read-only attribute set.
 *
 * Projen marks managed files (`tsconfig.json`, `package.json` overrides,
 * eslint config, etc.) as read-only on Windows to discourage hand-editing.
 * That blocks Genesis auto-fixes with `EPERM: operation not permitted, open
 * '<path>'`. This helper checks the file mode first, clears the read-only bit
 * if present, writes, then restores the original mode so we don't silently
 * change file permissions across the rest of the codebase.
 *
 * Also `mkdir -p`s the parent dir so rules that scaffold new files don't have
 * to repeat that boilerplate.
 */
export async function writeFileForce(
  filePath: string,
  content: string | Uint8Array,
  encoding: BufferEncoding = 'utf-8',
): Promise<void> {
  // Ensure the parent directory exists.
  try {
    await mkdir(dirname(filePath), { recursive: true });
  } catch {
    /* If we can't mkdir, the write below will surface the real error. */
  }

  let originalMode: number | undefined;
  try {
    const info = await stat(filePath);
    originalMode = info.mode;
    // If the owner-write bit isn't set, the file is read-only — flip it so
    // the write below succeeds. We restore the original mode afterwards.
    const ownerWriteBit = 0o200;
    if ((info.mode & ownerWriteBit) === 0) {
      await chmod(filePath, info.mode | ownerWriteBit);
    }
  } catch {
    /* File doesn't exist yet — writeFile will create it. */
  }

  try {
    if (typeof content === 'string') {
      await writeFile(filePath, content, { encoding });
    } else {
      await writeFile(filePath, content);
    }
  } finally {
    // Best-effort restore of the original mode. If the file was previously
    // read-only the user almost certainly wants it to stay that way for the
    // next manual edit attempt — leaving it writable would silently change
    // their workspace state.
    if (originalMode !== undefined) {
      try {
        await chmod(filePath, originalMode);
      } catch {
        /* Restoration is a courtesy — don't fail the fix over it. */
      }
    }
  }
}
