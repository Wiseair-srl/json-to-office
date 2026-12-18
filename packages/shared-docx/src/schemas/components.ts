/**
 * TypeBox Component Schemas
 *
 * Complete component definitions with discriminated unions for perfect
 * JSON schema autocompletion and validation.
 *
 * IMPORTANT: Standard components are defined in component-registry.ts (SINGLE SOURCE OF TRUTH).
 * This file uses that registry to generate TypeBox schemas.
 */

import { Type, Static } from '@sinclair/typebox';
import {
  createAllComponentSchemas,
  createAllComponentSchemasNarrowed,
} from './component-registry';

// Re-export all schemas from individual component files
export * from './components/common';
export * from './components/revision';
export * from './components/comment';
export * from './components/note';
export * from './components/report';
export * from './components/section';
export * from './components/columns';
export * from './components/heading';
export * from './components/paragraph';
export * from './components/image';
export * from './components/highcharts';
export * from './components/chart';
export * from './components/visual';
export * from './components/statistic';
export * from './components/table';
export * from './components/list';
export * from './components/toc';
export * from './components/divider';
export * from './components/equation';
export * from './components/signature-line';
export * from './components/text-box';

// ============================================================================
// Component Definitions with Discriminated Union
// ============================================================================

// StandardComponentDefinitionSchema - Union of all standard component types
// Generated from the component registry (SINGLE SOURCE OF TRUTH)
export const StandardComponentDefinitionSchema = Type.Union(
  // Use Type.Any() for non-recursive standard components
  // Convert readonly array to mutable array for Type.Union
  [...createAllComponentSchemas(Type.Any())],
  {
    discriminator: { propertyName: 'name' },
    description: 'Standard component definition with discriminated union',
  }
);

export const ComponentDefinitionSchema = Type.Recursive((This) => {
  // Standard components from registry with per-container narrowed children.
  // The roots outside flow plus the flow definition itself: a check that
  // enters the flow union through the definition can resolve the `$id` the
  // flow branches point their children at, which a flat list of branches
  // could not.
  const { roots, flow } = createAllComponentSchemasNarrowed(This);
  return Type.Union([...roots, flow], {
    discriminator: { propertyName: 'name' },
    description: 'Component definition with discriminated union',
  });
});

// ============================================================================
// TypeScript Types
// ============================================================================

export type ComponentDefinition = Static<typeof ComponentDefinitionSchema>;

export * from './components/block';
