// Shared helpers for command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { StructureComponentRef } from 'molstar/lib/mol-plugin-state/manager/structure/hierarchy-state';
import type { StructureRef } from 'molstar/lib/mol-plugin-state/manager/structure/hierarchy-state';
import { StructureSelectionQuery } from 'molstar/lib/mol-plugin-state/helpers/structure-selection-query';
import { MolScriptBuilder } from 'molstar/lib/mol-script/language/builder';
import type { Expression } from 'molstar/lib/mol-script/language/expression';
import { Script } from 'molstar/lib/mol-script/script';
import type { Structure } from 'molstar/lib/mol-model/structure';

const B = MolScriptBuilder;

export function getComponents(plugin: PluginContext): StructureComponentRef[] {
  // Use current.structures (all loaded) not selection.structures (UI-selected only)
  const structures = plugin.managers.structure.hierarchy.current.structures;
  const components: StructureComponentRef[] = [];
  for (const s of structures) {
    for (const c of s.components) {
      components.push(c);
    }
  }
  return components;
}

export function getStructures(plugin: PluginContext): StructureRef[] {
  return plugin.managers.structure.hierarchy.current.structures;
}

/**
 * Parse a selection string into a MolScript Expression.
 * Reuses the same shorthand logic as selectors.ts but returns Expression directly.
 */
function selectionToExpression(selection: string | Record<string, unknown>): Expression {
  if (typeof selection === 'object' && selection !== null) {
    return objectToExpression(selection as Record<string, unknown>);
  }
  return shorthandToExpression(selection as string);
}

function shorthandToExpression(expr: string): Expression {
  expr = expr.trim();
  const lower = expr.toLowerCase();

  // Presets
  const preset = presetExpression(lower);
  if (preset) return preset;

  // "chain A"
  let m = expr.match(/^chain\s+(\S+)$/i);
  if (m) {
    return B.struct.generator.atomGroups({
      'chain-test': B.core.rel.eq([B.ammp('auth_asym_id'), m[1]])
    });
  }

  // "chain A and residue 50-100"
  m = expr.match(/^chain\s+(\S+)\s+and\s+residue\s+(\d+)-(\d+)$/i);
  if (m) {
    return B.struct.generator.atomGroups({
      'chain-test': B.core.rel.eq([B.ammp('auth_asym_id'), m[1]]),
      'residue-test': B.core.rel.inRange([B.ammp('auth_seq_id'), parseInt(m[2]), parseInt(m[3])])
    });
  }

  // "chain A and residue 50"
  m = expr.match(/^chain\s+(\S+)\s+and\s+residue\s+(\d+)$/i);
  if (m) {
    return B.struct.generator.atomGroups({
      'chain-test': B.core.rel.eq([B.ammp('auth_asym_id'), m[1]]),
      'residue-test': B.core.rel.eq([B.ammp('auth_seq_id'), parseInt(m[2])])
    });
  }

  // "resname ALA"
  m = expr.match(/^resname\s+(\S+)$/i);
  if (m) {
    return B.struct.generator.atomGroups({
      'residue-test': B.core.rel.eq([B.ammp('label_comp_id'), m[1]])
    });
  }

  // "element C"
  m = expr.match(/^element\s+(\S+)$/i);
  if (m) {
    return B.struct.generator.atomGroups({
      'atom-test': B.core.rel.eq([B.acp('elementSymbol'), m[1]])
    });
  }

  // Fallback: all
  return B.struct.generator.all();
}

function objectToExpression(expr: Record<string, unknown>): Expression {
  if (expr.selector) {
    const preset = presetExpression(expr.selector as string);
    if (preset) return preset;
  }

  const chainTest: Expression[] = [];
  const residueTest: Expression[] = [];
  const atomTest: Expression[] = [];

  if (expr.auth_asym_id) {
    chainTest.push(B.core.rel.eq([B.ammp('auth_asym_id'), expr.auth_asym_id as string]));
  }
  if (expr.label_asym_id) {
    chainTest.push(B.core.rel.eq([B.ammp('label_asym_id'), expr.label_asym_id as string]));
  }
  if (expr.auth_seq_id !== undefined) {
    residueTest.push(B.core.rel.eq([B.ammp('auth_seq_id'), expr.auth_seq_id as number]));
  }
  if (expr.beg_auth_seq_id !== undefined && expr.end_auth_seq_id !== undefined) {
    residueTest.push(B.core.rel.inRange([B.ammp('auth_seq_id'), expr.beg_auth_seq_id as number, expr.end_auth_seq_id as number]));
  }
  if (expr.label_comp_id) {
    residueTest.push(B.core.rel.eq([B.ammp('label_comp_id'), expr.label_comp_id as string]));
  }
  if (expr.type_symbol) {
    atomTest.push(B.core.rel.eq([B.acp('elementSymbol'), expr.type_symbol as string]));
  }

  const params: Record<string, Expression> = {};
  if (chainTest.length > 0) params['chain-test'] = chainTest.length === 1 ? chainTest[0] : B.core.logic.and(chainTest);
  if (residueTest.length > 0) params['residue-test'] = residueTest.length === 1 ? residueTest[0] : B.core.logic.and(residueTest);
  if (atomTest.length > 0) params['atom-test'] = atomTest.length === 1 ? atomTest[0] : B.core.logic.and(atomTest);

  return B.struct.generator.atomGroups(params);
}

function presetExpression(name: string): Expression | null {
  switch (name.toLowerCase()) {
    case 'all':
      return B.struct.generator.all();
    case 'polymer':
      return B.struct.modifier.union([
        B.struct.generator.atomGroups({ 'entity-test': B.core.rel.eq([B.ammp('entityType'), 'polymer']) })
      ]);
    case 'protein':
      return B.struct.modifier.union([
        B.struct.generator.atomGroups({ 'entity-test': B.core.rel.eq([B.ammp('entityType'), 'protein']) })
      ]);
    case 'ligand':
      return B.struct.modifier.union([
        B.struct.generator.atomGroups({ 'entity-test': B.core.rel.eq([B.ammp('entitySubtype'), 'ligand']) })
      ]);
    case 'water':
      return B.struct.modifier.union([
        B.struct.generator.atomGroups({ 'entity-test': B.core.rel.eq([B.ammp('entitySubtype'), 'water']) })
      ]);
    case 'ion':
      return B.struct.modifier.union([
        B.struct.generator.atomGroups({ 'entity-test': B.core.rel.eq([B.ammp('entitySubtype'), 'ion']) })
      ]);
    default:
      return null;
  }
}

/**
 * Create a StructureSelectionQuery from a selection string or object.
 * This is needed for plugin.managers.structure.component.add().
 */
export function makeStructureSelectionQuery(selection: string | Record<string, unknown>, label?: string): import('molstar/lib/mol-plugin-state/helpers/structure-selection-query').StructureSelectionQuery {
  const expression = selectionToExpression(selection);
  const labelStr = label || (typeof selection === 'string' ? selection : 'Custom Selection');
  return StructureSelectionQuery(labelStr, expression);
}

/**
 * Find components whose label matches a selection string.
 * Returns matching components or empty array.
 */
export function findComponentsByLabel(plugin: PluginContext, selection: string): StructureComponentRef[] {
  const components = getComponents(plugin);
  const selLower = selection.toLowerCase().trim();

  // Check if any component label matches the selection
  return components.filter(c => {
    const label = (c.cell.obj?.label || '').toLowerCase();
    const params = c.cell.transform.params as any;

    // Match by label
    if (label.includes(selLower)) return true;

    // Match by static type (e.g. "water", "polymer", "ligand")
    if (params?.type?.name === 'static' && params?.type?.params === selLower) return true;

    // Match "chain X" against component label like "Chain A"
    const chainMatch = selLower.match(/^chain\s+(\S+)$/);
    if (chainMatch) {
      const chainId = chainMatch[1].toUpperCase();
      if (label.toUpperCase().includes(`CHAIN ${chainId}`)) return true;
    }

    return false;
  });
}
