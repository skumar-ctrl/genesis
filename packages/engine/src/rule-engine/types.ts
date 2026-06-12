/** Severity levels for rules and violations. */
export type Severity = 'error' | 'warning' | 'info';

/** Project type — controls which rule categories are applicable. */
export type ProjectType = 'library' | 'service' | 'production-service';

/** Rule categories matching the standards document sections. */
export type RuleCategory =
  | 'architecture'
  | 'api'
  | 'data'
  | 'observability'
  | 'infrastructure'
  | 'testing'
  | 'workflow'
  | 'setup'
  | 'security'
  | 'production'
  | 'sync';

// ─── Config types ─────────────────────────────────────────────────────────────

export type RuleConfigValue = Record<string, unknown>;

/** JSON Schema (draft-07 subset) describing accepted config keys for a rule. */
export interface RuleConfigSchema {
  type: 'object';
  properties: Record<
    string,
    {
      type: string;
      description: string;
      default?: unknown;
      enum?: unknown[];
    }
  >;
  required?: string[];
  additionalProperties?: boolean;
}

/** Resolved per-file config passed into validate() and fix(). */
export interface ResolvedRuleConfig {
  enabled: boolean;
  severity: Severity;
  config: RuleConfigValue;
}

// ─── Rule metadata ─────────────────────────────────────────────────────────────

export interface RuleMetadata {
  id: string;
  name: string;
  category: RuleCategory;
  severity: Severity;
  description: string;
  rationale: string;
  autoFixAvailable: boolean;
  /**
   * Which project types this rule runs against. The runner skips rules where
   * projectType is not in this list (counts as rulesNotApplicable, not a violation).
   */
  appliesTo: ProjectType[];
  tags: string[];
  standardsSection: string;
  sinceVersion: string;
  deprecatedIn?: string;
}

// ─── Runtime types ─────────────────────────────────────────────────────────────

export interface Violation {
  ruleId: string;
  severity: Severity;
  filePath: string;
  line?: number;
  column?: number;
  message: string;
  suggestedFix: string;
  autoFixAvailable: boolean;
  codeSnippet?: string;
  expectedSnippet?: string;
}

export interface FixResult {
  ruleId: string;
  filePath: string;
  applied: boolean;
  diff?: string;
  error?: string;
}

export interface ValidationResult {
  violations: Violation[];
  score: number;
  rulesRun: number;
  rulesSkipped: number;
  rulesNotApplicable: number;
  projectType: ProjectType;
  durationMs: number;
}

/** Git/CI metadata populated by the CLI before rules run. */
export interface GitContext {
  branch?: string;
  recentCommitMessages?: string[];
  prTitle?: string;
}

export interface RuleContext {
  projectRoot: string;
  tsConfigPath: string;
  packageJson: Record<string, unknown>;
  projectType: ProjectType;
  samTemplatePath?: string;
  openApiPath?: string;
  pipelinePath?: string;
  git?: GitContext;
  genesisConfig: GenesisConfig;
}

// ─── Rule interface ────────────────────────────────────────────────────────────

export interface Rule {
  metadata: RuleMetadata;
  configSchema?: RuleConfigSchema;
  defaultConfig?: RuleConfigValue;

  validate(context: RuleContext, resolvedConfig: ResolvedRuleConfig): Promise<Violation[]>;

  fix?(context: RuleContext, resolvedConfig: ResolvedRuleConfig): Promise<FixResult[]>;

  explain(): string;
}

// ─── Plugin contract ──────────────────────────────────────────────────────────

export interface Formatter {
  name: string;
  format(result: ValidationResult): string;
}

export interface CommandPlugin {
  name: string;
  description: string;
  options?: Array<{ flag: string; description: string; default?: unknown }>;
  handler(args: Record<string, unknown>, context: RuleContext): Promise<void>;
}

export interface GenesisPlugin {
  rules?: Rule[];
  formatters?: Formatter[];
  commands?: CommandPlugin[];
  configDefaults?: Partial<GenesisConfig>;
}

// ─── GenesisConfig ────────────────────────────────────────────────────────────

export interface RuleOverride {
  enabled?: boolean;
  severity?: Severity;
  config?: RuleConfigValue;
  reason?: string;
}

export interface PatternOverride {
  patterns: string[];
  rules: Record<string, RuleOverride>;
}

export type SyncPersistence = 'dynamodb';
export type SyncDriftSeverity = 'error' | 'warning';

export interface SyncConfig {
  enabled: boolean;
  persistence: SyncPersistence;
  generateSdk: boolean;
  drift: SyncDriftSeverity;
  managedDirs: string[];
}

export interface GenesisConfig {
  version: string;
  standards?: string;
  projectType?: ProjectType;
  extends?: string[];
  rules?: Record<string, RuleOverride>;
  overrides?: PatternOverride[];
  validation?: {
    failOn?: Severity | 'never';
    parallel?: boolean;
    cache?: boolean;
  };
  output?: {
    format?: string;
    color?: boolean;
  };
  scaffold?: {
    template?: string;
    region?: string;
  };
  mcp?: {
    host?: string;
    port?: number;
    endpointPath?: string;
    enabledTools?: string[];
  };
  hooks?: {
    afterValidate?: string;
    afterFix?: string;
    afterScaffold?: string;
  };
  sync?: Partial<SyncConfig>;
}
