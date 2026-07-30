// Shared helpers for command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { StructureComponentRef } from 'molstar/lib/mol-plugin-state/manager/structure/hierarchy-state';
import type { StructureRef } from 'molstar/lib/mol-plugin-state/manager/structure/hierarchy-state';

export function getComponents(plugin: PluginContext): StructureComponentRef[] {
  // Use current.structures (all loaded) not selection.structures (UI-selected only)
  const structures = plugin.managers.structure.hierarchy.current.structures;
  const components: StructureComponentRef[] = [];
  for (const s of structures) {
    for (const c of s.components) {
      components.push(c);
    }
  }
  return components;
}

export function getStructures(plugin: PluginContext): StructureRef[] {
  return plugin.managers.structure.hierarchy.current.structures;
}
