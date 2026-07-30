// Clipping command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { setStructureClipping } from 'molstar/lib/mol-plugin-state/helpers/structure-clipping';
import { Clipping } from 'molstar/lib/mol-theme/clipping';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getComponents } from './helpers';

export async function handleSetClipping(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, clip_type, normal, point, center, radius, size, invert, variant } = op;
  if (!selection) return { action: 'set_clipping', success: false, message: 'selection is required' };
  if (!clip_type) return { action: 'set_clipping', success: false, message: 'clip_type (plane/sphere/box) is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'set_clipping', success: false, message: 'No structures loaded' };

  const groups: Clipping.Groups = {
    type: clip_type as 'plane' | 'sphere' | 'box',
    normal: normal as [number, number, number] || [0, 0, 1],
    point: point as [number, number, number] || [0, 0, 0],
    center: center as [number, number, number] || [0, 0, 0],
    radius: radius as number || 5,
    size: size as [number, number, number] || [1, 1, 1],
    invert: invert as boolean || false,
    variant: variant as 'object' | 'pixel' || 'pixel',
  } as unknown as Clipping.Groups;

  const lociGetter = makeLociGetter(selection);
  let applied = 0;

  try {
    await setStructureClipping(plugin, components, groups, async (structure) => {
      const loci = await lociGetter(structure);
      if (isLociEmpty(loci)) return loci;
      applied++;
      return loci;
    });
    return { action: 'set_clipping', success: true, applied };
  } catch (e) {
    return { action: 'set_clipping', success: false, message: (e as Error).message };
  }
}

export async function handleClearClipping(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  // No clearStructureClipping helper available; delete clipping nodes directly
  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'clear_clipping', success: false, message: 'No structures loaded' };

  try {
    const { StateSelection } = await import('molstar/lib/mol-state');
    const { StateTransforms } = await import('molstar/lib/mol-plugin-state/transforms');
    const update = plugin.state.data.build();
    let removed = 0;
    for (const c of components) {
      for (const r of c.representations) {
        const clippingCells = plugin.state.data.select(
          StateSelection.Generators.ofTransformer(StateTransforms.Representation.ClippingStructureRepresentation3DFromBundle, r.cell.transform.ref)
        );
        for (const cell of clippingCells) {
          update.delete(cell.transform.ref);
          removed++;
        }
      }
    }
    if (removed > 0) await update.commit();
    return { action: 'clear_clipping', success: true, applied: removed };
  } catch (e) {
    return { action: 'clear_clipping', success: false, message: (e as Error).message };
  }
}
