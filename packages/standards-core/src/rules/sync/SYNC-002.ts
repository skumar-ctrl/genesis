import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import type { ResolvedRuleConfig, Rule, RuleContext, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { normalizeRoutePath, readRouteSources } from '../api/helpers.js';
import { isSyncEnabled, loadServiceModel, toCamelCase, toKebabCase } from './helpers.js';

const RULE_ID = 'SYNC-002';

export const SYNC002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Every OpenAPI operation must have generated artifacts',
    category: 'sync',
    severity: 'error',
    description: 'Each documented operation must map to generated route, handler, DTO, and service artifacts.',
    rationale: 'Keeps implementation coverage aligned with the OpenAPI operation set.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['sync', 'openapi', 'artifacts'],
    standardsSection: 'SYNC Rule 2',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    if (!isSyncEnabled(context)) {
      return [];
    }

    const model = await loadServiceModel(context);
    if (!model) {
      return [];
    }

    const routeSources = await readRouteSources(context.projectRoot);
    const availableRoutes = new Set<string>();
    for (const source of routeSources) {
      for (const route of source.routes) {
        availableRoutes.add(`${route.method}:${normalizeRoutePath(route.path)}`);
      }
    }

    const violations: Violation[] = [];
    for (const endpoint of model.endpoints) {
      const routeKey = `${endpoint.method}:${normalizeRoutePath(endpoint.path)}`;
      if (!availableRoutes.has(routeKey)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            join(context.projectRoot, 'src', 'routes', 'router.ts'),
            `Operation ${endpoint.operationId} is missing route registration for ${endpoint.method} ${endpoint.path}.`,
            'Run `genesis sync` to regenerate route mappings from docs/openapi.yaml.',
            { autoFixAvailable: false },
          ),
        );
      }

      const handlerPath = join(context.projectRoot, 'src', 'handlers', `${toCamelCase(endpoint.operationId)}.ts`);
      if (!existsSync(handlerPath)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            handlerPath,
            `Operation ${endpoint.operationId} is missing handler artifact.`,
            'Run `genesis sync` to regenerate missing handler files.',
            { autoFixAvailable: false },
          ),
        );
      }

      const dtoPath = join(context.projectRoot, 'src', 'dtos', `${toKebabCase(endpoint.operationId)}.dto.ts`);
      if (!existsSync(dtoPath)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            dtoPath,
            `Operation ${endpoint.operationId} is missing operation DTO artifact.`,
            'Run `genesis sync` to regenerate per-operation DTO files.',
            { autoFixAvailable: false },
          ),
        );
      }

      if (!endpoint.entity) {
        continue;
      }

      const servicePath = join(context.projectRoot, 'src', 'services', `${toKebabCase(endpoint.entity)}.service.ts`);
      if (!existsSync(servicePath)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            servicePath,
            `Entity service for operation ${endpoint.operationId} is missing.`,
            'Run `genesis sync` to regenerate entity service artifacts.',
            { autoFixAvailable: false },
          ),
        );
        continue;
      }

      const serviceContents = await readFile(servicePath, 'utf-8');
      if (!serviceHasMethod(serviceContents, endpoint.operationId)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            servicePath,
            `Entity service is missing method ${toCamelCase(endpoint.operationId)} for operation ${endpoint.operationId}.`,
            'Run `genesis sync` to regenerate service operation methods from docs/openapi.yaml.',
            { autoFixAvailable: false },
          ),
        );
      }
    }

    return violations;
  },

  explain(): string {
    return [
      'SYNC-002 verifies operation-to-artifact coverage.',
      'Every documented endpoint must have route, handler, DTO, and service method coverage in source.',
    ].join('\n');
  },
};

function serviceHasMethod(contents: string, operationId: string): boolean {
  const methodName = toCamelCase(operationId);
  const methodPattern = new RegExp(`\\b${methodName}\\s*\\(`);
  return methodPattern.test(contents);
}
