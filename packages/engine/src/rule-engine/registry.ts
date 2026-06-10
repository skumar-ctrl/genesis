import type {
  Rule,
  ResolvedRuleConfig,
  GenesisConfig,
  RuleConfigValue,
} from './types.js';

/**
 * Maintains the live rule registry.
 * Merges GenesisConfig overrides into each rule's defaultConfig to produce
 * ResolvedRuleConfig per rule. Updated on config reload.
 */
export class RuleRegistry {
  private readonly _rules: Map<string, Rule> = new Map();
  private _config: GenesisConfig = { version: '1.0' };

  /** Register a rule. Later registrations with the same ID override earlier ones. */
  register(rule: Rule): void {
    this._rules.set(rule.metadata.id, rule);
  }

  registerMany(rules: Rule[]): void {
    for (const rule of rules) {
      this.register(rule);
    }
  }

  /** Replace the active config. All subsequent resolve() calls use the new config. */
  setConfig(config: GenesisConfig): void {
    this._config = config;
  }

  get rules(): Rule[] {
    return Array.from(this._rules.values());
  }

  getRule(id: string): Rule | undefined {
    return this._rules.get(id);
  }

  /**
   * Resolve the effective config for a rule.
   * Merge order: rule defaultConfig → genesis.config.yml rules[id] → first matching pattern override.
   * Pattern overrides are resolved by the caller (resolver.ts) when a filePath is known;
   * here we only apply the global rules[id] layer.
   */
  resolve(ruleId: string): ResolvedRuleConfig {
    const rule = this._rules.get(ruleId);
    if (!rule) {
      return { enabled: false, severity: 'error', config: {} };
    }

    const defaultConfig: RuleConfigValue = rule.defaultConfig ?? {};
    const globalOverride = this._config.rules?.[ruleId];

    const mergedConfig: RuleConfigValue = {
      ...defaultConfig,
      ...(globalOverride?.config ?? {}),
    };

    const enabled = globalOverride?.enabled ?? true;
    const severity = globalOverride?.severity ?? rule.metadata.severity;

    return { enabled, severity, config: mergedConfig };
  }
}
