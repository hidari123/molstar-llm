// Label command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { StructureElement } from 'molstar/lib/mol-model/structure';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getStructures } from './helpers';

export async function handleAddLabel(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, text, size, color, background } = op;
  if (!selection) return { action: 'add_label', success: false, message: 'selection is required' };
  if (!text) return { action: 'add_label', success: false, message: 'text is required' };

  const structures = getStructures(plugin);
  if (structures.length === 0) return { action: 'add_label', success: false, message: 'No structures loaded' };

  const lociGetter = makeLociGetter(selection as string | Record<string, unknown>);

  for (const s of structures) {
    const structure = s.cell.obj?.data;
    if (!structure) continue;
    try {
      const loci = await lociGetter(structure);
      if (isLociEmpty(loci)) continue;

      // addLabel accepts options with visualParams; text is passed via customText option or visualParams
      const options: any = {
        customText: text as string,
      };
      if (color || background || size) {
        const { Color } = await import('molstar/lib/mol-util/color/color');
        const { parseColor } = await import('../color-utils');
        options.visualParams = {};
        if (color) options.visualParams.textColor = parseColor(color as string);
        if (background) {
          options.visualParams.background = true;
          options.visualParams.backgroundColor = parseColor(background as string);
        }
        if (size) options.visualParams.textSize = size as number;
      }

      await plugin.managers.structure.measurement.addLabel(loci as StructureElement.Loci, options);
      return { action: 'add_label', success: true, applied: 1 };
    } catch (e) {
      return { action: 'add_label', success: false, message: (e as Error).message };
    }
  }

  return { action: 'add_label', success: false, message: 'Selection matched no atoms' };
}

export async function handleRemoveLabel(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  try {
    // No clear() method; remove label nodes via state tree
    const { StateSelection } = await import('molstar/lib/mol-state');
    const { StateTransforms } = await import('molstar/lib/mol-plugin-state/transforms');
    const update = plugin.state.data.build();
    const cells = plugin.state.data.select(
      StateSelection.Generators.ofTransformer(StateTransforms.Representation.StructureSelectionsLabel3D)
    );
    let removed = 0;
    for (const cell of cells) {
      update.delete(cell.transform.ref);
      removed++;
    }
    if (removed > 0) await update.commit();
    return { action: 'remove_label', success: true, applied: removed };
  } catch (e) {
    return { action: 'remove_label', success: false, message: (e as Error).message };
  }
}
