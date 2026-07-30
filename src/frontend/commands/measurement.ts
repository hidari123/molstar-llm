// Measurement command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { StructureElement } from 'molstar/lib/mol-model/structure';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra/3d/vec3';
import type { Operation, OperationResult } from '../../shared/types';
import { makeLociGetter, isLociEmpty } from '../selectors';
import { getStructures } from './helpers';

async function getLociFromSelection(plugin: PluginContext, selection: string | Record<string, unknown>): Promise<StructureElement.Loci | null> {
  const structures = getStructures(plugin);
  const lociGetter = makeLociGetter(selection);
  for (const s of structures) {
    const structure = s.cell.obj?.data;
    if (!structure) continue;
    try {
      const loci = await lociGetter(structure);
      if (!isLociEmpty(loci)) return loci as StructureElement.Loci;
    } catch (e) {
      console.warn('getLoci error:', e);
    }
  }
  return null;
}

// Get the center (centroid) of a Loci
function getLociCenter(loci: StructureElement.Loci): [number, number, number] | null {
  try {
    const elements = loci.elements;
    let sum = Vec3.zero();
    let count = 0;
    for (const e of elements) {
      const unit = e.unit;
      const indices = e.indices;
      const conformation = unit.conformation;
      // Iterate over indices using OrderedSet
      const { OrderedSet } = require('molstar/lib/mol-data/int');
      for (let i = 0; i < OrderedSet.size(indices); i++) {
        const idx = OrderedSet.getAt(indices, i);
        const x = conformation.x(idx);
        const y = conformation.y(idx);
        const z = conformation.z(idx);
        sum[0] += x; sum[1] += y; sum[2] += z;
        count++;
      }
    }
    if (count === 0) return null;
    return [sum[0] / count, sum[1] / count, sum[2] / count];
  } catch (e) {
    return null;
  }
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export async function handleMeasureDistance(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const selection = op.selection as string | Record<string, unknown>;
  const selection2 = op.selection2 as string | Record<string, unknown>;
  if (!selection || !selection2) return { action: 'measure_distance', success: false, message: 'selection and selection2 are required' };

  const loci1 = await getLociFromSelection(plugin, selection);
  const loci2 = await getLociFromSelection(plugin, selection2);

  if (!loci1) return { action: 'measure_distance', success: false, message: `Selection 1 "${selection}" matched no atoms` };
  if (!loci2) return { action: 'measure_distance', success: false, message: `Selection 2 "${selection2}" matched no atoms` };

  // Calculate distance between centroids
  const center1 = getLociCenter(loci1);
  const center2 = getLociCenter(loci2);
  let distStr = '';
  if (center1 && center2) {
    const d = distance(center1, center2);
    distStr = ` Distance: ${d.toFixed(2)} Å`;
  }

  try {
    await plugin.managers.structure.measurement.addDistance(loci1, loci2);
    return { action: 'measure_distance', success: true, applied: 1, message: `Distance measured${distStr}` };
  } catch (e) {
    return { action: 'measure_distance', success: false, message: (e as Error).message };
  }
}

export async function handleMeasureAngle(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const selection = op.selection as string | Record<string, unknown>;
  const selection2 = op.selection2 as string | Record<string, unknown>;
  const selection3 = op.selection3 as string | Record<string, unknown>;
  if (!selection || !selection2 || !selection3) return { action: 'measure_angle', success: false, message: 'selection, selection2, selection3 are required' };

  const loci1 = await getLociFromSelection(plugin, selection);
  const loci2 = await getLociFromSelection(plugin, selection2);
  const loci3 = await getLociFromSelection(plugin, selection3);
  if (!loci1 || !loci2 || !loci3) return { action: 'measure_angle', success: false, message: 'Could not find atoms for all selections' };

  // Calculate angle
  const c1 = getLociCenter(loci1);
  const c2 = getLociCenter(loci2);
  const c3 = getLociCenter(loci3);
  let angleStr = '';
  if (c1 && c2 && c3) {
    const v1 = Vec3.sub(Vec3.zero(), Vec3.create(c1[0], c1[1], c1[2]), Vec3.create(c2[0], c2[1], c2[2]));
    const v2 = Vec3.sub(Vec3.zero(), Vec3.create(c3[0], c3[1], c3[2]), Vec3.create(c2[0], c2[1], c2[2]));
    const dot = Vec3.dot(v1, v2);
    const mag = Vec3.magnitude(v1) * Vec3.magnitude(v2);
    if (mag > 0) {
      const angle = Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180 / Math.PI;
      angleStr = ` Angle: ${angle.toFixed(1)}°`;
    }
  }

  try {
    await plugin.managers.structure.measurement.addAngle(loci1, loci2, loci3);
    return { action: 'measure_angle', success: true, applied: 1, message: `Angle measured${angleStr}` };
  } catch (e) {
    return { action: 'measure_angle', success: false, message: (e as Error).message };
  }
}

export async function handleMeasureDihedral(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const selection = op.selection as string | Record<string, unknown>;
  const selection2 = op.selection2 as string | Record<string, unknown>;
  const selection3 = op.selection3 as string | Record<string, unknown>;
  const selection4 = op.selection4 as string | Record<string, unknown>;
  if (!selection || !selection2 || !selection3 || !selection4) return { action: 'measure_dihedral', success: false, message: 'selection, selection2, selection3, selection4 are required' };

  const loci1 = await getLociFromSelection(plugin, selection);
  const loci2 = await getLociFromSelection(plugin, selection2);
  const loci3 = await getLociFromSelection(plugin, selection3);
  const loci4 = await getLociFromSelection(plugin, selection4);
  if (!loci1 || !loci2 || !loci3 || !loci4) return { action: 'measure_dihedral', success: false, message: 'Could not find atoms for all selections' };

  try {
    await plugin.managers.structure.measurement.addDihedral(loci1, loci2, loci3, loci4);
    return { action: 'measure_dihedral', success: true, applied: 1 };
  } catch (e) {
    return { action: 'measure_dihedral', success: false, message: (e as Error).message };
  }
}

export async function handleClearMeasurements(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  try {
    // No clear() method on StructureMeasurementManager; remove the measurement group node
    const { StateSelection } = await import('molstar/lib/mol-state');
    const update = plugin.state.data.build();
    const cells = plugin.state.data.select(StateSelection.Generators.ofTransformer(
      (await import('molstar/lib/mol-plugin-state/transforms')).StateTransforms.Representation.StructureSelectionsDistance3D
    ));
    // Also try to remove labels, angles, dihedrals — they all live under the measurement group
    const groupCells = plugin.state.data.select(StateSelection.Generators.ofTransformer(
      (await import('molstar/lib/mol-plugin-state/transforms')).StateTransforms.Representation.StructureSelectionsLabel3D
    ));
    let removed = 0;
    for (const cell of [...cells, ...groupCells]) {
      update.delete(cell.transform.ref);
      removed++;
    }
    if (removed > 0) await update.commit();
    return { action: 'clear_measurements', success: true, applied: removed };
  } catch (e) {
    return { action: 'clear_measurements', success: false, message: (e as Error).message };
  }
}
