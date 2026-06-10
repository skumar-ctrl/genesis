import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';

const GITIGNORE_FILE_NAME = '.gitignore';
export const GENESIS_GITIGNORE_PATTERN = '.genesis/';

/** Ensure project .gitignore contains `.genesis/` exactly once. */
export async function ensureGenesisGitignore(projectRoot: string): Promise<boolean> {
  const gitignorePath = join(projectRoot, GITIGNORE_FILE_NAME);
  let currentContent = '';

  try {
    currentContent = await readFile(gitignorePath, 'utf-8');
  } catch (error) {
    const ioError = error as NodeJS.ErrnoException;
    if (ioError.code !== 'ENOENT') {
      throw error;
    }
  }

  const hasPattern = currentContent
    .split(/\r?\n/)
    .some((line) => line.trim() === GENESIS_GITIGNORE_PATTERN);
  if (hasPattern) {
    return false;
  }

  const lineEnding = detectLineEnding(currentContent);
  const separator =
    currentContent.length === 0 || currentContent.endsWith('\n') || currentContent.endsWith('\r')
      ? ''
      : lineEnding;
  const nextContent = `${currentContent}${separator}${GENESIS_GITIGNORE_PATTERN}${lineEnding}`;
  await writeFile(gitignorePath, nextContent, 'utf-8');
  return true;
}

/** Detect the dominant line-ending style for appended content. */
function detectLineEnding(content: string): '\n' | '\r\n' {
  return content.includes('\r\n') ? '\r\n' : '\n';
}
