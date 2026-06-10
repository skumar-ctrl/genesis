import { chmod, readFile, stat } from 'fs/promises';
import { Project, type SourceFile, IndentationText, NewLineKind } from 'ts-morph';
import { backupFiles } from './backup.js';

export type MutationFn = (sourceFile: SourceFile) => void;

export interface TransformOptions {
  /** Skip backup — use only for dry-run/diff scenarios. */
  skipBackup?: boolean;
  /** Root of the project (used for backup path). Defaults to cwd. */
  projectRoot?: string;
  /** Path to tsconfig.json for the ts-morph project. */
  tsConfigFilePath?: string;
}

export interface TransformResult {
  /** Absolute path to the file that was modified. */
  filePath: string;
  /** Backup directory created before the mutation. null when skipBackup=true. */
  backupDir: string | null;
  /** Unified diff of the change. */
  diff: string;
}

/**
 * Opens filePath in ts-morph, calls backup, applies mutationFn, saves.
 * Returns a TransformResult describing what changed.
 */
export async function transform(
  filePath: string,
  mutationFn: MutationFn,
  options: TransformOptions = {},
): Promise<TransformResult> {
  const projectRoot = options.projectRoot ?? process.cwd();

  const originalText = await readFile(filePath, 'utf-8');

  let backupDir: string | null = null;
  if (!options.skipBackup) {
    backupDir = await backupFiles([filePath], projectRoot);
  }

  const project = createProject(options.tsConfigFilePath);
  const sourceFile = project.addSourceFileAtPath(filePath);

  mutationFn(sourceFile);

  const newText = sourceFile.getFullText();
  const unifiedDiff = computeUnifiedDiff(originalText, newText, filePath);

  // ts-morph's save() ultimately calls fs.writeFile, which on Windows throws
  // EPERM if the file is marked read-only (the default for Projen-managed
  // files like tsconfig.json). Flip the owner-write bit first, then restore.
  const originalMode = await readMode(filePath);
  if (originalMode !== undefined) {
    const ownerWriteBit = 0o200;
    if ((originalMode & ownerWriteBit) === 0) {
      await chmod(filePath, originalMode | ownerWriteBit);
    }
  }
  try {
    await sourceFile.save();
  } finally {
    if (originalMode !== undefined) {
      try {
        await chmod(filePath, originalMode);
      } catch {
        /* Best-effort restore. */
      }
    }
  }

  return { filePath, backupDir, diff: unifiedDiff };
}

async function readMode(filePath: string): Promise<number | undefined> {
  try {
    return (await stat(filePath)).mode;
  } catch {
    return undefined;
  }
}

/**
 * Applies mutationFn in memory and returns the unified diff without writing
 * or creating a backup. Safe to call for --dry-run / --diff previews.
 */
export async function diff(filePath: string, mutationFn: MutationFn): Promise<string> {
  const originalText = await readFile(filePath, 'utf-8');

  const project = createProject();
  const sourceFile = project.addSourceFileAtPath(filePath);

  mutationFn(sourceFile);

  const newText = sourceFile.getFullText();
  return computeUnifiedDiff(originalText, newText, filePath);
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function createProject(tsConfigFilePath?: string): Project {
  return new Project({
    tsConfigFilePath,
    useInMemoryFileSystem: false,
    manipulationSettings: {
      indentationText: IndentationText.TwoSpaces,
      newLineKind: NewLineKind.LineFeed,
      useTrailingCommas: true,
      insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: true,
    },
    skipAddingFilesFromTsConfig: true,
  });
}

/**
 * Produces a minimal unified diff (--- a/file, +++ b/file, @@ hunks).
 * Uses a simple O(n) line comparison — sufficient for single-file edits.
 */
export function computeUnifiedDiff(
  originalText: string,
  newText: string,
  filePath: string,
): string {
  if (originalText === newText) return '';

  const origLines = originalText.split('\n');
  const newLines = newText.split('\n');

  const hunks = buildHunks(origLines, newLines);
  if (hunks.length === 0) return '';

  const header = `--- a/${filePath}\n+++ b/${filePath}\n`;
  return header + hunks.join('\n');
}

function buildHunks(origLines: string[], newLines: string[]): string[] {
  // Myers diff via LCS — simplified: find changed line ranges and emit hunks
  const CONTEXT = 3;

  // Build edit script: array of { type: 'eq'|'del'|'add', line }
  const edits = myersDiff(origLines, newLines);

  // Group into hunks with context lines
  const hunks: string[] = [];
  let i = 0;
  while (i < edits.length) {
    if (edits[i]!.type === 'eq') {
      i++;
      continue;
    }

    // Start of a changed region — walk back CONTEXT lines
    const hunkStart = Math.max(0, i - CONTEXT);
    const origLine = edits.slice(0, hunkStart).filter((e) => e.type !== 'add').length + 1;
    const newLine = edits.slice(0, hunkStart).filter((e) => e.type !== 'del').length + 1;

    // Walk forward to collect the hunk (changed + trailing context)
    let j = i;
    let lastChanged = i;
    while (j < edits.length) {
      if (edits[j]!.type !== 'eq') {
        lastChanged = j;
        j++;
      } else if (j - lastChanged <= CONTEXT) {
        j++;
      } else {
        break;
      }
    }
    const hunkEnd = Math.min(j, edits.length);

    const hunkEdits = edits.slice(hunkStart, hunkEnd);
    const origCount = hunkEdits.filter((e) => e.type !== 'add').length;
    const newCount = hunkEdits.filter((e) => e.type !== 'del').length;

    const hunkLines = hunkEdits.map((e) => {
      if (e.type === 'eq') return ` ${e.line}`;
      if (e.type === 'del') return `-${e.line}`;
      return `+${e.line}`;
    });

    hunks.push(
      `@@ -${origLine},${origCount} +${newLine},${newCount} @@\n${hunkLines.join('\n')}`,
    );

    i = hunkEnd;
  }

  return hunks;
}

interface Edit {
  type: 'eq' | 'del' | 'add';
  line: string;
}

/**
 * Simplified Myers diff: O(n+m) patience-style longest-common-subsequence.
 * Sufficient for single-file edits typical in auto-fix scenarios.
 */
function myersDiff(a: string[], b: string[]): Edit[] {
  const m = a.length;
  const n = b.length;

  // dp[i][j] = length of LCS of a[0..i-1] and b[0..j-1]
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i]![j] = dp[i - 1]![j - 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
      }
    }
  }

  // Backtrack to produce edit list
  const edits: Edit[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      edits.push({ type: 'eq', line: a[i - 1]! });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      edits.push({ type: 'add', line: b[j - 1]! });
      j--;
    } else {
      edits.push({ type: 'del', line: a[i - 1]! });
      i--;
    }
  }

  return edits.reverse();
}
