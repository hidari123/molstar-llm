// Remove command handler

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { Operation, OperationResult } from '../../shared/types';
import { getComponents, getStructures } from './helpers';

export async function handleRemove(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection } = op;
  if (!selection) return { action: 'remove', success: false, message: 'selection is required' };

  const structures = getStructures(plugin);
  if (structures.length === 0) return { action: 'remove', success: false, message: 'No structures loaded' };

  // Remove all components (simplified: removes entire structures)
  // For fine-grained removal, would need to create components from selection first
  let applied = 0;
  try {
    await plugin.managers.structure.hierarchy.remove(structures, true);
    applied = structures.length;
    return { action: 'remove', success: true, applied };
  } catch (e) {
    return { action: 'remove', success: false, message: (e as Error).message };
  }
}
