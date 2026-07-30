// Animation command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { Operation, OperationResult } from '../../shared/types';
import { getComponents } from './helpers';

export async function handleSpin(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { enable } = op;
  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'spin', success: false, message: 'No structures loaded' };

  try {
    const { StateTransforms } = await import('molstar/lib/mol-plugin-state/transforms');
    const update = plugin.state.data.build();
    let applied = 0;
    for (const c of components) {
      for (const r of c.representations) {
        if (enable) {
          update.to(r.cell.transform.ref)
            .apply(StateTransforms.Representation.SpinStructureRepresentation3D, { t: 0 });
        }
        applied++;
      }
    }
    await update.commit();
    return { action: 'spin', success: true, applied };
  } catch (e) {
    return { action: 'spin', success: false, message: (e as Error).message };
  }
}

export async function handleExplode(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { value } = op;
  const t = Number(value);
  if (isNaN(t) || t < 0 || t > 1) return { action: 'explode', success: false, message: 'value (0-1) is required' };

  const components = getComponents(plugin);
  if (components.length === 0) return { action: 'explode', success: false, message: 'No structures loaded' };

  try {
    const { StateTransforms } = await import('molstar/lib/mol-plugin-state/transforms');
    const update = plugin.state.data.build();
    let applied = 0;
    for (const c of components) {
      for (const r of c.representations) {
        update.to(r.cell.transform.ref)
          .apply(StateTransforms.Representation.ExplodeStructureRepresentation3D, { t });
        applied++;
      }
    }
    await update.commit();
    return { action: 'explode', success: true, applied };
  } catch (e) {
    return { action: 'explode', success: false, message: (e as Error).message };
  }
}

export async function handleSetTrajectoryFrame(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { frame_index } = op;
  if (frame_index === undefined) return { action: 'set_trajectory_frame', success: false, message: 'frame_index is required' };

  try {
    const { ModelFromTrajectory } = await import('molstar/lib/mol-plugin-state/transforms/model');
    const update = plugin.state.data.build();
    const cells = plugin.state.data.cells;
    for (const [ref, cell] of cells) {
      if (cell.transform.transformer === ModelFromTrajectory) {
        update.to(ref).update({ modelIndex: frame_index as number });
      }
    }
    await update.commit();
    return { action: 'set_trajectory_frame', success: true, applied: 1 };
  } catch (e) {
    return { action: 'set_trajectory_frame', success: false, message: (e as Error).message };
  }
}
