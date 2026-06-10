import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { hashFile } from './fingerprint.js';

// Inline schema so the module works from both compiled dist and ts-jest source.
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS runs (
  id            TEXT PRIMARY KEY,
  projectRoot   TEXT NOT NULL,
  timestamp     TEXT NOT NULL,
  score         INTEGER NOT NULL,
  violationCount INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS violations (
  id       TEXT PRIMARY KEY,
  runId    TEXT NOT NULL,
  ruleId   TEXT NOT NULL,
  severity TEXT NOT NULL,
  filePath TEXT NOT NULL,
  line     INTEGER NOT NULL,
  message  TEXT NOT NULL,
  FOREIGN KEY (runId) REFERENCES runs(id)
);

CREATE TABLE IF NOT EXISTS file_hashes (
  filePath    TEXT PRIMARY KEY,
  hash        TEXT NOT NULL,
  lastChecked TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS disabled_rules (
  ruleId     TEXT PRIMARY KEY,
  reason     TEXT NOT NULL,
  disabledAt TEXT NOT NULL
);
`;

export const CACHE_DB_PATH = '.genesis/cache.db';

// ─── Row types ────────────────────────────────────────────────────────────────

export interface RunRow {
  id: string;
  projectRoot: string;
  timestamp: string;
  score: number;
  violationCount: number;
}

export interface ViolationRow {
  id: string;
  runId: string;
  ruleId: string;
  severity: string;
  filePath: string;
  line: number;
  message: string;
}

export interface FileHashRow {
  filePath: string;
  hash: string;
  lastChecked: string;
}

export interface DisabledRuleRow {
  ruleId: string;
  reason: string;
  disabledAt: string;
}

// ─── GenesisCache class ───────────────────────────────────────────────────────

export class GenesisCache {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(SCHEMA_SQL);
  }

  close(): void {
    this.db.close();
  }

  // ── Runs ──────────────────────────────────────────────────────────────────

  saveRun(run: RunRow): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO runs (id, projectRoot, timestamp, score, violationCount)
         VALUES (@id, @projectRoot, @timestamp, @score, @violationCount)`,
      )
      .run(run);
  }

  getLastRun(projectRoot: string): RunRow | undefined {
    return this.db
      .prepare(
        `SELECT * FROM runs WHERE projectRoot = ? ORDER BY timestamp DESC LIMIT 1`,
      )
      .get(projectRoot) as RunRow | undefined;
  }

  // ── Violations ────────────────────────────────────────────────────────────

  saveViolations(violations: ViolationRow[]): void {
    const insert = this.db.prepare(
      `INSERT OR REPLACE INTO violations (id, runId, ruleId, severity, filePath, line, message)
       VALUES (@id, @runId, @ruleId, @severity, @filePath, @line, @message)`,
    );
    const insertMany = this.db.transaction((rows: ViolationRow[]) => {
      for (const row of rows) insert.run(row);
    });
    insertMany(violations);
  }

  getViolations(runId: string): ViolationRow[] {
    return this.db
      .prepare(`SELECT * FROM violations WHERE runId = ? ORDER BY filePath, line`)
      .all(runId) as ViolationRow[];
  }

  // ── File hashes ───────────────────────────────────────────────────────────

  upsertFileHash(filePath: string, hash: string): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO file_hashes (filePath, hash, lastChecked)
         VALUES (?, ?, ?)`,
      )
      .run(filePath, hash, new Date().toISOString());
  }

  getFileHash(filePath: string): FileHashRow | undefined {
    return this.db
      .prepare(`SELECT * FROM file_hashes WHERE filePath = ?`)
      .get(filePath) as FileHashRow | undefined;
  }

  /**
   * Returns true if the file's current SHA-256 differs from the stored hash,
   * or if no hash is stored yet. Always updates the stored hash after checking.
   */
  async isFileStale(filePath: string): Promise<boolean> {
    const currentHash = await hashFile(filePath);
    const stored = this.getFileHash(filePath);

    const stale = stored === undefined || stored.hash !== currentHash;
    this.upsertFileHash(filePath, currentHash);
    return stale;
  }

  // ── Disabled rules ────────────────────────────────────────────────────────

  /**
   * Persists all disabled rules from the config into the cache.
   * Replaces any existing entries for the same rule IDs.
   * Used by migration plan reporting to show which rules were skipped and why.
   */
  recordDisabledRules(
    rules: ReadonlyArray<{ ruleId: string; reason: string }>,
  ): void {
    const insert = this.db.prepare(
      `INSERT OR REPLACE INTO disabled_rules (ruleId, reason, disabledAt)
       VALUES (@ruleId, @reason, @disabledAt)`,
    );
    const insertMany = this.db.transaction(
      (rows: ReadonlyArray<{ ruleId: string; reason: string }>) => {
        const now = new Date().toISOString();
        for (const row of rows) insert.run({ ...row, disabledAt: now });
      },
    );
    insertMany(rules);
  }

  getDisabledRules(): DisabledRuleRow[] {
    return this.db
      .prepare(`SELECT * FROM disabled_rules ORDER BY ruleId`)
      .all() as DisabledRuleRow[];
  }
}

// ─── Factory ──────────────────────────────────────────────────────────────────

/**
 * Opens (or creates) the project cache at `.genesis/cache.db`.
 */
export function openCache(projectRoot: string): GenesisCache {
  const dbPath = join(projectRoot, CACHE_DB_PATH);
  return new GenesisCache(dbPath);
}
