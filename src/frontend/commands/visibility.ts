// Visibility command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { setSubtreeVisibility } from 'molstar/lib/mol-plugin/behavior/static/state';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getComponents } from './helpers';

export async function handleHide(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection } = op;
  if (!selection) return { action: 'hide', success: false, message: 'selection is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'hide', success: false, message: 'No structures loaded' };

  const selStr = typeof selection === 'string' ? selection.trim().toLowerCase() : '';
  let applied = 0;

  const isPreset = ['all', 'polymer', 'protein', 'ligand', 'water', 'ion', 'nucleic', 'carbohydrate'].includes(selStr);

  if (isPreset) {
    // Hide whole components matching the preset label
    for (const c of components) {
      const label = (c.cell.obj?.label || '').toLowerCase();
      const matches =
        selStr === 'all' ||
        (selStr === 'water' && label.includes('water')) ||
        (selStr === 'ligand' && label.includes('ligand')) ||
        (selStr === 'polymer' && label.includes('polymer')) ||
        (selStr === 'protein' && label.includes('polymer')) ||
        (selStr === 'ion' && label.includes('ion'));
      if (matches && !c.cell.state.isHidden) {
        setSubtreeVisibility(plugin.state.data, c.cell.transform.ref, true);
        applied++;
      }
    }
  } else {
    // For chain/residue: set transparency to 1 (fully transparent) on selected atoms
    const { setStructureTransparency } = await import('molstar/lib/mol-plugin-state/helpers/structure-transparency');
    const lociGetter = makeLociGetter(selection);

    for (const c of components) {
      const structure = c.structure.cell.obj?.data;
      if (!structure) continue;
      try {
        const loci = await lociGetter(structure);
        if (isLociEmpty(loci)) continue;
        // value=1 means fully transparent (hidden)
        await setStructureTransparency(plugin, [c], 1, async (s) => loci);
        applied++;
      } catch (e) {
        console.warn('hide error for component:', e);
      }
    }
  }

  if (applied === 0) {
    return { action: 'hide', success: false, message: `No components matched selection "${selection}"` };
  }

  return { action: 'hide', success: true, applied };
}

export async function handleShow(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection } = op;
  if (!selection) return { action: 'show', success: false, message: 'selection is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'show', success: false, message: 'No structures loaded' };

  const selStr = typeof selection === 'string' ? selection.trim().toLowerCase() : '';
  let applied = 0;

  // Show: first un-hide any hidden components (setSubtreeVisibility)
  for (const c of components) {
    if (!c.cell.state.isHidden) continue;
    const label = (c.cell.obj?.label || '').toLowerCase();
    const matches =
      selStr === 'all' ||
      (selStr === 'water' && label.includes('water')) ||
      (selStr === 'ligand' && label.includes('ligand')) ||
      (selStr === 'polymer' && label.includes('polymer')) ||
      (selStr === 'protein' && label.includes('polymer')) ||
      (selStr === 'ion' && label.includes('ion'));
    if (matches) {
      setSubtreeVisibility(plugin.state.data, c.cell.transform.ref, false);
      applied++;
    }
  }

  // For chain/residue: clear transparency (un-hide transparent atoms)
  if (applied === 0) {
    const isPreset = ['all', 'water', 'ligand', 'polymer', 'protein', 'ion'].includes(selStr);
    if (!isPreset) {
      try {
        const { clearStructureTransparency } = await import('molstar/lib/mol-plugin-state/helpers/structure-transparency');
        for (const c of components) {
          clearStructureTransparency(plugin, [c]);
          applied++;
        }
      } catch (e) {
        console.warn('show/clear transparency error:', e);
      }
    }
  }

  // If still nothing and "all", show everything
  if (applied === 0 && selStr === 'all') {
    for (const c of components) {
      if (c.cell.state.isHidden) {
        setSubtreeVisibility(plugin.state.data, c.cell.transform.ref, false);
        applied++;
      }
    }
    try {
      const { clearStructureTransparency } = await import('molstar/lib/mol-plugin-state/helpers/structure-transparency');
      for (const c of components) {
        clearStructureTransparency(plugin, [c]);
        applied++;
      }
    } catch {}
  }

  if (applied === 0) {
    return { action: 'show', success: false, message: `No hidden components matched "${selection}"` };
  }

  return { action: 'show', success: true, applied };
}
