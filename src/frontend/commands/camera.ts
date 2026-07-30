// Camera command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra/3d/vec3';
import { StructureElement } from 'molstar/lib/mol-model/structure';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getStructures } from './helpers';

export async function handleFocus(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { selection, radius } = op;
  if (!selection) return { action: 'focus', success: false, message: 'selection is required' };

  const structures = getStructures(plugin);
  if (structures.length === 0) return { action: 'focus', success: false, message: 'No structures loaded' };

  const lociGetter = makeLociGetter(selection);

  for (const s of structures) {
    const structure = s.cell.obj?.data;
    if (!structure) continue;
    try {
      const loci = await lociGetter(structure);
      if (!isLociEmpty(loci)) {
        plugin.managers.structure.focus.setFromLoci(loci as StructureElement.Loci);
        plugin.managers.camera.focusLoci(loci as StructureElement.Loci);
        return { action: 'focus', success: true, applied: 1 };
      }
    } catch (e) {
      // try next structure
    }
  }

  // Return helpful error with available chains
  const availableChains: string[] = [];
  for (const s of structures) {
    const structure = s.cell.obj?.data;
    if (!structure?.units) continue;
    const seen = new Set<string>();
    for (const unit of structure.units) {
      try {
        // chainIndex only exists on Atomic units
        if (unit.kind !== 0) continue; // 0 = Kind.Atomic
        const ci = unit.chainIndex[0];
        const chainId = unit.model.atomicHierarchy.chains.auth_asym_id.value(ci);
        if (!seen.has(chainId)) { seen.add(chainId); availableChains.push(chainId); }
      } catch {}
    }
  }
  const chainInfo = availableChains.length > 0 ? ` Available chains: ${availableChains.join(', ')}` : '';
  return { action: 'focus', success: false, message: `Selection "${selection}" matched no atoms.${chainInfo}` };
}

export async function handleCamera(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { position, target, up, fov, mode } = op;

  if (!plugin.canvas3d) return { action: 'camera', success: false, message: 'Canvas3D not available' };

  const camera = plugin.canvas3d.camera;
  const update: any = {};

  if (position && Array.isArray(position) && position.length === 3) {
    update.position = Vec3.create(position[0], position[1], position[2]);
  }
  if (target && Array.isArray(target) && target.length === 3) {
    update.target = Vec3.create(target[0], target[1], target[2]);
  }
  if (up && Array.isArray(up) && up.length === 3) {
    update.up = Vec3.create(up[0], up[1], up[2]);
  }
  if (fov !== undefined) update.fov = (fov as number) * Math.PI / 180;
  if (mode) update.mode = mode;

  try {
    camera.setState(update);
    return { action: 'camera', success: true };
  } catch (e) {
    return { action: 'camera', success: false, message: (e as Error).message };
  }
}

export async function handleResetCamera(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  try {
    plugin.canvas3d?.requestCameraReset();
    return { action: 'reset_camera', success: true };
  } catch (e) {
    // Fallback: reset camera via manager
    try {
      plugin.managers.camera.reset();
      return { action: 'reset_camera', success: true };
    } catch (e2) {
      return { action: 'reset_camera', success: false, message: (e as Error).message };
    }
  }
}

export async function handleAutoRotate(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { enable } = op;
  try {
    if (enable) {
      plugin.canvas3d?.setProps({
        trackball: {
          animate: { name: 'spin', params: { speed: 0.1, axis: [0, -1, 0] } }
        }
      });
    } else {
      plugin.canvas3d?.setProps({
        trackball: {
          animate: { name: 'off', params: {} }
        }
      });
    }
    return { action: 'auto_rotate', success: true };
  } catch (e) {
    return { action: 'auto_rotate', success: false, message: (e as Error).message };
  }
}
