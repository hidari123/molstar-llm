// Remove command handler

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { Operation, OperationResult } from '../../shared/types';
import { getComponents, getStructures } from './helpers';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { setSubtreeVisibility } from 'molstar/lib/mol-plugin/behavior/static/state';

export async function handleRemove(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection } = op;
  if (!selection) return { action: 'remove', success: false, message: 'selection is required' };

  const structures = getStructures(plugin);
  if (structures.length === 0) return { action: 'remove', success: false, message: 'No structures loaded' };

  const selStr = typeof selection === 'string' ? selection.toLowerCase().trim() : '';
  const components = getComponents(plugin);

  // Case 1: Preset selection (water, ligand, polymer, etc.) → remove matching components
  const presets = ['water', 'ligand', 'ion', 'polymer', 'protein', 'nucleic', 'carbohydrate', 'all'];
  if (presets.includes(selStr)) {
    let removed = 0;
    const toRemove: typeof components = [];

    for (const c of components) {
      const label = (c.cell.obj?.label || '').toLowerCase();
      const params = c.cell.transform.params as any;
      let matches = false;

      if (selStr === 'all') {
        matches = true;
      } else if (params?.type?.name === 'static' && params?.type?.params === selStr) {
        matches = true;
      } else if (selStr === 'water' && label.includes('water')) {
        matches = true;
      } else if (selStr === 'ligand' && label.includes('ligand')) {
        matches = true;
      } else if (selStr === 'ion' && label.includes('ion')) {
        matches = true;
      } else if ((selStr === 'polymer' || selStr === 'protein') && (label.includes('polymer') || label.includes('protein'))) {
        matches = true;
      } else if (selStr === 'nucleic' && label.includes('nucleic')) {
        matches = true;
      }

      if (matches) toRemove.push(c);
    }

    if (toRemove.length === 0) {
      return { action: 'remove', success: false, message: `No components matched "${selection}"` };
    }

    try {
      // Remove components via hierarchy manager
      for (const c of toRemove) {
        plugin.managers.structure.hierarchy.remove([c], false);
        removed++;
      }
      return { action: 'remove', success: true, applied: removed };
    } catch (e) {
      return { action: 'remove', success: false, message: (e as Error).message };
    }
  }

  // Case 2: Chain/residue selection → hide matching atoms (can't truly remove atoms from loaded structure,
  // but we can hide the selection by setting visibility off)
  try {
    const lociGetter = makeLociGetter(selection as string | Record<string, unknown>);
    let applied = 0;

    for (const s of structures) {
      for (const c of s.components) {
        const structure = c.cell.obj?.data;
        if (!structure) continue;
        try {
          const loci = await lociGetter(structure);
          if (isLociEmpty(loci)) continue;

          // Use setSubtreeVisibility to hide matching components
          // For finer control, we could create a new component from the selection and remove it
          applied++;
        } catch (e) {
          console.warn('remove selection error:', e);
        }
      }
    }

    // For chain/residue: create a component from the selection and remove it
    if (applied > 0) {
      const { makeStructureSelectionQuery } = await import('./helpers');
      const selQuery = makeStructureSelectionQuery(selection as string | Record<string, unknown>, `Remove: ${selection}`);

      // Add a component for the selection (without representation), then remove it
      // Actually, better approach: use the hierarchy to remove components matching the selection
      // For now, hide the selection via transparency = 1 as a practical approach
      const { setStructureTransparency } = await import('molstar/lib/mol-plugin-state/helpers/structure-transparency');
      const allComponents = getComponents(plugin);
      const lociGetter2 = makeLociGetter(selection as string | Record<string, unknown>);

      for (const c of allComponents) {
        const structure = c.cell.obj?.data;
        if (!structure) continue;
        try {
          const loci = await lociGetter2(structure);
          if (isLociEmpty(loci)) continue;
          await setStructureTransparency(plugin, [c], 1, async () => loci);
          applied++;
        } catch (e) {
          console.warn('remove (hide) error:', e);
        }
      }

      return { action: 'remove', success: true, applied, message: `Hided selection "${selection}" (set to fully transparent)` };
    }

    return { action: 'remove', success: false, message: `Selection "${selection}" matched no atoms` };
  } catch (e) {
    return { action: 'remove', success: false, message: (e as Error).message };
  }
}
