// Representation command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { createStructureRepresentationParams } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params';
import type { Operation, OperationResult } from '../../shared/types';
import { getComponents } from './helpers';

// Map common aliases to Mol* canonical representation type names
const REPR_ALIASES: Record<string, string> = {
  'surface': 'molecular-surface',
  'ball_and_stick': 'ball-and-stick',
  'ball-stick': 'ball-and-stick',
  'stick': 'ball-and-stick',
  'space-fill': 'spacefill',
  'space_fill': 'spacefill',
  'cpk': 'spacefill',
  'gaussian': 'gaussian-surface',
  'mol-surface': 'molecular-surface',
};

function normalizeReprType(type: string): string {
  return REPR_ALIASES[type.toLowerCase()] || type;
}

export async function handleSetRepresentation(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, type } = op;
  if (!type) return { action: 'set_representation', success: false, message: 'type is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'set_representation', success: false, message: 'No structures loaded' };

  const update = plugin.state.data.build();
  let applied = 0;

  for (const c of components) {
    const structureData = c.cell.obj?.data;
    if (!structureData) continue;

    for (const r of c.representations) {
      try {
        const currentParams = r.cell.transform.params as any;
        const newParams = createStructureRepresentationParams(plugin, structureData, {
          type: normalizeReprType(type as string),
          color: currentParams?.colorTheme?.name,
          colorParams: currentParams?.colorTheme?.params,
          size: currentParams?.sizeTheme?.name,
          sizeParams: currentParams?.sizeTheme?.params,
        });
        update.to(r.cell).update(newParams);
        applied++;
      } catch (e) {
        console.warn('set_representation error for component:', e);
      }
    }
  }

  if (applied === 0) {
    return { action: 'set_representation', success: false, message: 'No representations could be updated' };
  }

  try {
    await update.commit({ canUndo: 'Set Representation' });
    return { action: 'set_representation', success: true, applied };
  } catch (e) {
    return { action: 'set_representation', success: false, message: (e as Error).message };
  }
}

export async function handleSetColorTheme(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, theme } = op;
  if (!theme) return { action: 'set_color_theme', success: false, message: 'theme is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'set_color_theme', success: false, message: 'No structures loaded' };

  const update = plugin.state.data.build();
  let applied = 0;

  for (const c of components) {
    const structureData = c.cell.obj?.data;
    if (!structureData) continue;

    for (const r of c.representations) {
      try {
        const currentParams = r.cell.transform.params as any;
        const newParams = createStructureRepresentationParams(plugin, structureData, {
          type: currentParams?.type?.name,
          typeParams: currentParams?.type?.params,
          color: theme as string,
          size: currentParams?.sizeTheme?.name,
          sizeParams: currentParams?.sizeTheme?.params,
        });
        update.to(r.cell).update(newParams);
        applied++;
      } catch (e) {
        console.warn('set_color_theme error:', e);
      }
    }
  }

  if (applied === 0) {
    return { action: 'set_color_theme', success: false, message: 'No representations could be updated' };
  }

  try {
    await update.commit({ canUndo: 'Set Color Theme' });
    return { action: 'set_color_theme', success: true, applied };
  } catch (e) {
    return { action: 'set_color_theme', success: false, message: (e as Error).message };
  }
}
