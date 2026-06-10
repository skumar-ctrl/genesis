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
