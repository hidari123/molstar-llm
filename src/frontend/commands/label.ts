// Label command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { StructureElement } from 'molstar/lib/mol-model/structure';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getStructures } from './helpers';
import { Color } from 'molstar/lib/mol-util/color';
import { parseColor } from '../color-utils';

export async function handleAddLabel(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, text, size, color, background } = op;
  if (!selection) return { action: 'add_label', success: false, message: 'selection is required' };
  if (!text) return { action: 'add_label', success: false, message: 'text is required' };

  const structures = getStructures(plugin);
  if (structures.length === 0) return { action: 'add_label', success: false, message: 'No structures loaded' };

  const lociGetter = makeLociGetter(selection);

  for (const s of structures) {
    const structure = s.cell.obj?.data;
    if (!structure) continue;
    try {
      const loci = await lociGetter(structure);
      if (isLociEmpty(loci)) continue;

      // Use the measurement manager to add a label (simplified approach)
      // Mol* has CustomLabelRepresentationProvider for more advanced labels
      const labelParams = {
        text: text as string,
        size: (size as number) || 1,
        color: color ? parseColor(color as string) : Color(0x000000),
        background: background ? parseColor(background as string) : undefined,
      };

      await plugin.managers.structure.measurement.addLabel(loci as StructureElement.Loci, labelParams);
      return { action: 'add_label', success: true, applied: 1 };
    } catch (e) {
      return { action: 'add_label', success: false, message: (e as Error).message };
    }
  }

  return { action: 'add_label', success: false, message: 'Selection matched no atoms' };
}

export async function handleRemoveLabel(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  try {
    plugin.managers.structure.measurement.clear();
    return { action: 'remove_label', success: true };
  } catch (e) {
    return { action: 'remove_label', success: false, message: (e as Error).message };
  }
}
