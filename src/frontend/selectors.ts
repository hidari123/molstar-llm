// Selection: selection string or structured expression → Loci

import { Script } from 'molstar/lib/mol-script/script';
import { Structure, StructureElement, StructureSelection } from 'molstar/lib/mol-model/structure';
import { MolScriptBuilder } from 'molstar/lib/mol-script/language/builder';
import { EmptyLoci, isEmptyLoci } from 'molstar/lib/mol-model/loci';
import type { Expression } from 'molstar/lib/mol-script/language/expression';

const B = MolScriptBuilder;

export type LociGetter = (structure: Structure) => Promise<StructureElement.Loci | EmptyLoci>;

export function makeLociGetter(selection: string | Record<string, unknown>): LociGetter {
  if (typeof selection === 'object' && selection !== null) {
    return makeLociGetterFromExpression(selection as Record<string, unknown>);
  }
  return makeLociGetterFromString(selection);
}

function makeLociGetterFromString(expr: string): LociGetter {
  const expression = parseShorthand(expr);
  if (!expression) {
    // Try raw mol-script: Script is a function, not a class
    return async (structure) => {
      const script = Script(expr, 'mol-script');
      return Script.toLoci(script, structure);
    };
  }
  return makeLociGetterFromExpressionInternal(expression);
}

function makeLociGetterFromExpression(expr: Record<string, unknown>): LociGetter {
  // Handle predefined selector
  if (expr.selector) {
    const sel = expr.selector as string;
    const presetExpr = presetExpression(sel);
    if (presetExpr) return makeLociGetterFromExpressionInternal(presetExpr);
  }

  // Build from fields
  const expression = buildExpressionFromFields(expr);
  return makeLociGetterFromExpressionInternal(expression);
}

function makeLociGetterFromExpressionInternal(expression: Expression): LociGetter {
  return async (structure: Structure) => {
    // Use Script.getStructureSelection — the official way per Mol* docs
    const sel = Script.getStructureSelection(Q => expression, structure);
    return StructureSelection.toLociWithSourceUnits(sel);
  };
}

// Wait — Script.getStructureSelection takes a builder callback, not an expression directly.
// Let me re-check the API from the docs:
// Script.getStructureSelection(Q => Q.struct.generator.atomGroups({...}), structure)
// So the callback receives the builder (B) and returns an Expression.

function makeLociGetterFromBuilder(builderFn: (B: typeof MolScriptBuilder) => Expression): LociGetter {
  return async (structure: Structure) => {
    const sel = Script.getStructureSelection(builderFn, structure);
    return StructureSelection.toLociWithSourceUnits(sel);
  };
}

function buildExpressionFromFields(expr: Record<string, unknown>): Expression {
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

function parseShorthand(expr: string): Expression | null {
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

  return null;
}

export function isLociEmpty(loci: StructureElement.Loci | EmptyLoci): boolean {
  return isEmptyLoci(loci) || StructureElement.Loci.isEmpty(loci as StructureElement.Loci);
}
