// Representation command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { createStructureRepresentationParams } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params';
import type { Operation, OperationResult } from '../../shared/types';
import { getComponents, makeStructureSelectionQuery } from './helpers';
import type { StructureComponentRef } from 'molstar/lib/mol-plugin-state/manager/structure/hierarchy-state';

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

/**
 * Determine which components to target based on selection.
 * - Preset selections (all, polymer, water, etc.) → match by component label/type
 * - Chain/residue selections → need to create a new component for that selection
 */
function isPresetSelection(selection: string | Record<string, unknown> | undefined): boolean {
  if (typeof selection !== 'string') return false;
  const presets = ['all', 'polymer', 'protein', 'ligand', 'water', 'ion', 'nucleic', 'carbohydrate'];
  return presets.includes(selection.toLowerCase().trim());
}

function matchesPreset(component: StructureComponentRef, preset: string): boolean {
  const label = (component.cell.obj?.label || '').toLowerCase();
  const params = component.cell.transform.params as any;
  const presetLower = preset.toLowerCase().trim();

  // Check by static type param
  if (params?.type?.name === 'static' && params?.type?.params === presetLower) return true;

  // Check by label
  if (presetLower === 'all') return true;
  if (presetLower === 'water' && label.includes('water')) return true;
  if (presetLower === 'ligand' && label.includes('ligand')) return true;
  if (presetLower === 'polymer' && (label.includes('polymer') || label.includes('protein'))) return true;
  if (presetLower === 'protein' && (label.includes('polymer') || label.includes('protein'))) return true;
  if (presetLower === 'ion' && label.includes('ion')) return true;

  return false;
}

export async function handleSetRepresentation(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, type } = op;
  if (!type) return { action: 'set_representation', success: false, message: 'type is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'set_representation', success: false, message: 'No structures loaded' };

  const reprType = normalizeReprType(type as string);
  const hasSelection = selection !== undefined;
  const isPreset = hasSelection && typeof selection === 'string' && isPresetSelection(selection);

  // Case 1: No selection or preset "all" → apply to all components
  if (!hasSelection || (typeof selection === 'string' && selection.toLowerCase().trim() === 'all')) {
    return applyRepresentationToComponents(plugin, components, reprType);
  }

  // Case 2: Preset selection (polymer, water, ligand, etc.) → filter components
  if (isPreset && typeof selection === 'string') {
    const matching = components.filter(c => matchesPreset(c, selection));
    if (matching.length === 0) {
      return { action: 'set_representation', success: false, message: `No components matched "${selection}"` };
    }
    return applyRepresentationToComponents(plugin, matching, reprType);
  }

  // Case 3: Chain/residue/other selection → create a new component with that selection
  try {
    const selQuery = makeStructureSelectionQuery(selection as string | Record<string, unknown>);
    const structures = plugin.managers.structure.hierarchy.current.structures;

    // Use component.add to create a new component with the representation
    await plugin.managers.structure.component.add({
      selection: selQuery,
      representation: reprType,
      options: {
        checkExisting: true,
        label: typeof selection === 'string' ? selection : 'Custom Selection',
      },
    }, structures);

    return { action: 'set_representation', success: true, applied: structures.length };
  } catch (e) {
    return { action: 'set_representation', success: false, message: (e as Error).message };
  }
}

async function applyRepresentationToComponents(plugin: PluginContext, components: StructureComponentRef[], reprType: string): Promise<OperationResult> {
  const update = plugin.state.data.build();
  let applied = 0;

  for (const c of components) {
    const structureData = c.cell.obj?.data;
    if (!structureData) continue;

    for (const r of c.representations) {
      try {
        const currentParams = r.cell.transform.params as any;
        const newParams = createStructureRepresentationParams(plugin, structureData, {
          type: reprType as any,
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

  const hasSelection = selection !== undefined;
  const isPreset = hasSelection && typeof selection === 'string' && isPresetSelection(selection);

  // Case 1: No selection or "all" → apply to all
  if (!hasSelection || (typeof selection === 'string' && selection.toLowerCase().trim() === 'all')) {
    return applyColorThemeToComponents(plugin, components, theme as string);
  }

  // Case 2: Preset selection → filter components
  if (isPreset && typeof selection === 'string') {
    const matching = components.filter(c => matchesPreset(c, selection));
    if (matching.length === 0) {
      return { action: 'set_color_theme', success: false, message: `No components matched "${selection}"` };
    }
    return applyColorThemeToComponents(plugin, matching, theme as string);
  }

  // Case 3: Chain/residue selection → use applyTheme which handles custom selections via loci
  try {
    const { setStructureOverpaint } = await import('molstar/lib/mol-plugin-state/helpers/structure-overpaint');
    const { makeLociGetter } = await import('../selectors');
    const structures = plugin.managers.structure.hierarchy.current.structures;
    const lociGetter = makeLociGetter(selection as string | Record<string, unknown>);

    let applied = 0;
    for (const s of structures) {
      const comps = s.components;
      for (const c of comps) {
        const structureData = c.cell.obj?.data;
        if (!structureData) continue;
        try {
          const { Color } = await import('molstar/lib/mol-util/color/color');
          // For color theme, we update the representation's color theme
          const update = plugin.state.data.build();
          for (const r of c.representations) {
            const currentParams = r.cell.transform.params as any;
            const newParams = createStructureRepresentationParams(plugin, structureData, {
              type: currentParams?.type?.name,
              typeParams: currentParams?.type?.params,
              color: theme as any,
              size: currentParams?.sizeTheme?.name,
              sizeParams: currentParams?.sizeTheme?.params,
            });
            update.to(r.cell).update(newParams);
            applied++;
          }
          await update.commit({ canUndo: 'Set Color Theme' });
        } catch (e) {
          console.warn('set_color_theme error:', e);
        }
      }
    }

    if (applied === 0) {
      return { action: 'set_color_theme', success: false, message: 'No representations could be updated' };
    }
    return { action: 'set_color_theme', success: true, applied };
  } catch (e) {
    return { action: 'set_color_theme', success: false, message: (e as Error).message };
  }
}

async function applyColorThemeToComponents(plugin: PluginContext, components: StructureComponentRef[], theme: string): Promise<OperationResult> {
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
          color: theme as any,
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
