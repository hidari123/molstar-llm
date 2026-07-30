// Color command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { setStructureOverpaint, clearStructureOverpaint } from 'molstar/lib/mol-plugin-state/helpers/structure-overpaint';
import { Color } from 'molstar/lib/mol-util/color';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { parseColor } from '../color-utils';
import { getComponents } from './helpers';

export async function handleColor(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, color } = op;
  if (!selection) return { action: 'color', success: false, message: 'selection is required' };
  if (!color) return { action: 'color', success: false, message: 'color is required' };

  let colorValue: Color;
  try {
    colorValue = parseColor(color as string);
  } catch (e) {
    return { action: 'color', success: false, message: (e as Error).message };
  }

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'color', success: false, message: 'No structures loaded' };

  const lociGetter = makeLociGetter(selection);
  let applied = 0;

  try {
    await setStructureOverpaint(plugin, components, colorValue, async (structure) => {
      const loci = await lociGetter(structure);
      if (isLociEmpty(loci)) return loci;
      applied++;
      return loci;
    });
    if (applied === 0) {
      return { action: 'color', success: false, message: 'Selection matched no atoms' };
    }
    return { action: 'color', success: true, applied };
  } catch (e) {
    return { action: 'color', success: false, message: (e as Error).message, applied };
  }
}

export async function handleClearColor(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'clear_color', success: false, message: 'No structures loaded' };

  try {
    await clearStructureOverpaint(plugin, components);
    return { action: 'clear_color', success: true };
  } catch (e) {
    return { action: 'clear_color', success: false, message: (e as Error).message };
  }
}
