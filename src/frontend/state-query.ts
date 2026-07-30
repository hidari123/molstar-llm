// State query: serialize current Mol* state to JSON

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { Color } from 'molstar/lib/mol-util/color/color';
import { colorToString } from './color-utils';
import type { MolStarState, StructureState, ComponentState, RepresentationState } from '../shared/types';

export function getMolStarState(plugin: PluginContext): MolStarState {
  // Use current.structures (all loaded) not selection.structures (UI-selected only)
  const structures = plugin.managers.structure.hierarchy.current.structures;

  const structureStates: StructureState[] = structures.map(s => {
    const components: ComponentState[] = s.components.map(c => {
      const reprs: RepresentationState[] = c.representations.map(r => {
        const params = r.cell.transform.params as any;
        return {
          type: params?.type?.name ?? 'unknown',
          colorTheme: params?.colorTheme?.name ?? 'unknown',
          sizeTheme: params?.sizeTheme?.name ?? 'unknown',
          isHidden: r.cell.state.isHidden ?? false,
        };
      });

      // StructureComponent params have `type` (not `selector`), which is a mapped param
      const componentParams = c.cell.transform.params as any;
      const selectorStr = componentParams?.type?.name
        ? (componentParams.type.name === 'static'
            ? componentParams.type.params as string
            : componentParams.type.name)
        : 'all';

      return {
        label: c.cell.obj?.label ?? 'unknown',
        selector: selectorStr,
        isHidden: c.cell.state.isHidden ?? false,
        representations: reprs,
      };
    });

    return {
      label: s.cell.obj?.label ?? 'unknown',
      components,
    };
  });

  const camera = plugin.canvas3d?.camera;
  const bgColor = plugin.canvas3d?.props.renderer.backgroundColor;

  return {
    structures: structureStates,
    camera: {
      position: camera ? Array.from(camera.position) as unknown as number[] : [0, 0, 100],
      target: camera ? Array.from(camera.target) as unknown as number[] : [0, 0, 0],
      up: camera ? Array.from(camera.up) as unknown as number[] : [0, 1, 0],
      mode: 'perspective', // Camera.Snapshot has mode, but Camera object doesn't expose it directly
    },
    canvas: {
      backgroundColor: bgColor !== undefined ? colorToString(bgColor as Color) : '#FCFBF9',
    },
  };
}
