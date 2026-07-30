// Canvas command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { Operation, OperationResult } from '../../shared/types';
import { parseColor } from '../color-utils';

export async function handleSetBackground(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { color } = op;
  if (!color) return { action: 'set_background', success: false, message: 'color is required' };

  try {
    const colorValue = parseColor(color as string);
    plugin.canvas3d?.setProps({ renderer: { backgroundColor: colorValue } });
    return { action: 'set_background', success: true };
  } catch (e) {
    return { action: 'set_background', success: false, message: (e as Error).message };
  }
}
