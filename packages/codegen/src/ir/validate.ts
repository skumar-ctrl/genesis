import type { Diagnostic, ServiceModel } from './model.js';

export function validateServiceModel(model: ServiceModel): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  addDuplicateOperationDiagnostics(model, diagnostics);
  addEntityTimestampDiagnostics(model, diagnostics);
  addEntityKeyDiagnostics(model, diagnostics);

  return diagnostics;
}

function addDuplicateOperationDiagnostics(model: ServiceModel, diagnostics: Diagnostic[]): void {
  const seen = new Set<string>();
  for (const endpoint of model.endpoints) {
    if (seen.has(endpoint.operationId)) {
      diagnostics.push({
        severity: 'error',
        message: `Duplicate operationId detected: ${endpoint.operationId}`,
        jsonPointer: endpoint.jsonPointer,
        fix: 'Ensure each operationId is unique across the document.',
      });
      continue;
    }
    seen.add(endpoint.operationId);
  }
}

function addEntityTimestampDiagnostics(model: ServiceModel, diagnostics: Diagnostic[]): void {
  for (const entity of model.entities) {
    const requiredFields = new Set(
      entity.fields.filter((field) => field.required).map((field) => field.name),
    );
    if (!requiredFields.has('createdAt') || !requiredFields.has('updatedAt')) {
      diagnostics.push({
        severity: 'error',
        message: `Entity ${entity.name} must include createdAt and updatedAt required fields.`,
        jsonPointer: entity.jsonPointer,
        fix: 'Add createdAt and updatedAt to required fields with timestamp generation.',
      });
    }
  }
}

function addEntityKeyDiagnostics(model: ServiceModel, diagnostics: Diagnostic[]): void {
  for (const entity of model.entities) {
    const fieldNames = new Set(entity.fields.map((field) => field.name));
    const requiredFields = new Set(
      entity.fields.filter((field) => field.required).map((field) => field.name),
    );

    if (!fieldNames.has(entity.keys.partition)) {
      diagnostics.push({
        severity: 'error',
        message: `Entity ${entity.name} partition key ${entity.keys.partition} is missing.`,
        jsonPointer: entity.jsonPointer,
        fix: 'Ensure x-its-keys.partition points to an existing field.',
      });
    } else if (!requiredFields.has(entity.keys.partition)) {
      diagnostics.push({
        severity: 'error',
        message: `Entity ${entity.name} partition key ${entity.keys.partition} must be required.`,
        jsonPointer: entity.jsonPointer,
        fix: 'Add the partition key field to the schema required array.',
      });
    }
  }
}
