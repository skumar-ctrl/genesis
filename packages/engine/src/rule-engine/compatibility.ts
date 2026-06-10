import semver from 'semver';

export interface CompatibilityResult {
  compatible: boolean;
  warnings: string[];
}

/**
 * Validates plugin peerDependencies semver range against the engine version.
 * Incompatible plugins warn but do not block loading.
 */
export function checkPluginCompatibility(
  pluginName: string,
  pluginPeerDeps: Record<string, string> | undefined,
  engineVersion: string,
): CompatibilityResult {
  const warnings: string[] = [];

  if (!pluginPeerDeps) {
    return { compatible: true, warnings };
  }

  const enginePeerRange = pluginPeerDeps['@genesis/engine'];
  if (!enginePeerRange) {
    return { compatible: true, warnings };
  }

  const compatible = semver.satisfies(engineVersion, enginePeerRange);
  if (!compatible) {
    warnings.push(
      `Plugin "${pluginName}" requires @genesis/engine@${enginePeerRange} but installed version is ${engineVersion}. The plugin may behave unexpectedly.`,
    );
  }

  return { compatible, warnings };
}
