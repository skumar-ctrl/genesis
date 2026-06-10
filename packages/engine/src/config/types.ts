export type { GenesisConfig, RuleOverride, PatternOverride, Severity } from '../rule-engine/types.js';

export interface ConfigLoadResult {
  config: import('../rule-engine/types.js').GenesisConfig;
  warnings: string[];
  errors: string[];
}
