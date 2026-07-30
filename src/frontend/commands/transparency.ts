// Transparency command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { setStructureTransparency, clearStructureTransparency } from 'molstar/lib/mol-plugin-state/helpers/structure-transparency';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getComponents } from './helpers';

export async function handleSetTransparency(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, value } = op;
  if (!selection) return { action: 'set_transparency', success: false, message: 'selection is required' };
  if (value === undefined || value === null) return { action: 'set_transparency', success: false, message: 'value (0-1) is required' };

  const opacity = Number(value);
  if (isNaN(opacity) || opacity < 0 || opacity > 1) {
    return { action: 'set_transparency', success: false, message: 'value must be 0-1' };
  }

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'set_transparency', success: false, message: 'No structures loaded' };

  const lociGetter = makeLociGetter(selection);
  let applied = 0;

  try {
    await setStructureTransparency(plugin, components, opacity, async (structure) => {
      const loci = await lociGetter(structure);
      if (isLociEmpty(loci)) return loci;
      applied++;
      return loci;
    });
    return { action: 'set_transparency', success: true, applied };
  } catch (e) {
    return { action: 'set_transparency', success: false, message: (e as Error).message };
  }
}

export async function handleClearTransparency(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'clear_transparency', success: false, message: 'No structures loaded' };

  try {
    await clearStructureTransparency(plugin, components);
    return { action: 'clear_transparency', success: true };
  } catch (e) {
    return { action: 'clear_transparency', success: false, message: (e as Error).message };
  }
}
