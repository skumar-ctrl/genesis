import { describe, expect, test } from '@jest/globals';
import {
  deriveEntityNames,
  safeVariableName,
  toCamelCase,
  toKebabCase,
  toPascalCase,
  toPluralKebabCase,
  toScreamingSnakeCase,
} from './names.js';

describe('names', () => {
  test('applies case transforms', () => {
    expect(toKebabCase('Orders Service')).toBe('orders-service');
    expect(toPascalCase('order_item')).toBe('OrderItem');
    expect(toCamelCase('OrderItem')).toBe('orderItem');
    expect(toScreamingSnakeCase('Order')).toBe('ORDER');
    expect(toPluralKebabCase('category')).toBe('categories');
  });

  test('derives entity artifact names', () => {
    const names = deriveEntityNames('Order', 'orders-service');

    expect(names.modelFile).toBe('src/models/order.model.ts');
    expect(names.repositoryFile).toBe('src/repositories/order.repository.ts');
    expect(names.tableLogicalId).toBe('OrdersTable');
    expect(names.tableNameEnvVar).toBe('ORDERS_TABLE_NAME');
    expect(names.tablePhysicalName).toBe('orders-service-Orders');
  });

  test('protects reserved variable names', () => {
    expect(safeVariableName('default')).toBe('defaultValue');
    expect(safeVariableName('class')).toBe('classValue');
    expect(safeVariableName('orderId')).toBe('orderId');
  });
});
