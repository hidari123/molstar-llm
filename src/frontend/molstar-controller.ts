// MolStarController: the core bridge between spec JSON and Mol* API

import type { PluginContext } from 'molstar/lib/mol-plugin/context';

import { isMvsSpec, isCommandSpec, type Operation, type ExecResult, type OperationResult } from '../shared/types';
import { makeLociGetter } from './selectors';
import { parseColor } from './color-utils';
import { getMolStarState } from './state-query';
import { screenshot } from './screenshot';
import { handleColor, handleClearColor } from './commands/color';
import { handleHide, handleShow } from './commands/visibility';
import { handleSetRepresentation, handleSetColorTheme } from './commands/representation';
import { handleSetTransparency, handleClearTransparency } from './commands/transparency';
import { handleSetClipping, handleClearClipping } from './commands/clipping';
import { handleRemove } from './commands/remove';
import { handleFocus, handleCamera, handleResetCamera, handleAutoRotate } from './commands/camera';
import { handleSetBackground } from './commands/canvas';
import { handleLoadStructure, handleApplyPreset } from './commands/structure';
import { handleMeasureDistance, handleMeasureAngle, handleMeasureDihedral, handleClearMeasurements } from './commands/measurement';
import { handleAddLabel, handleRemoveLabel } from './commands/label';
import { handleSpin, handleExplode, handleSetTrajectoryFrame } from './commands/animation';

export class MolStarController {
  plugin: PluginContext;
  ready = false;

  constructor(plugin: PluginContext) {
    this.plugin = plugin;
    this.ready = true;
  }

  // Main entry point
  async exec(specJson: string | object): Promise<ExecResult> {
    let spec: unknown;
    try {
      if (typeof specJson === 'string') {
        spec = JSON.parse(specJson);
      } else {
        spec = specJson;
      }
    } catch (e) {
      return { success: false, results: [], error: `JSON parse error: ${(e as Error).message}` };
    }

    if (isMvsSpec(spec)) {
      return this.execMVS(spec);
    }
    if (isCommandSpec(spec)) {
      return this.execCommands((spec as any).operations);
    }
    return { success: false, results: [], error: 'Unknown spec format. Expected {root: ...} for MVS or {operations: [...]} for commands.' };
  }

  // MVS full scene load (lazy import to avoid circular deps)
  private async execMVS(spec: unknown): Promise<ExecResult> {
    try {
      const { MVSData } = await import('molstar/lib/extensions/mvs/mvs-data');
      const { loadMVS } = await import('molstar/lib/extensions/mvs/load');

      const mvsData = MVSData.fromMVSJ(JSON.stringify(spec));
      const issues = MVSData.validationIssues(mvsData);
      if (issues && issues.length > 0) {
        return { success: false, results: [], error: `MVS validation: ${issues.join('; ')}` };
      }
      await loadMVS(this.plugin, mvsData, { sanityChecks: true });
      return { success: true, results: [{ action: 'mvs_load', success: true }] };
    } catch (e) {
      return { success: false, results: [], error: `MVS load error: ${(e as Error).message}` };
    }
  }

  // Command operations
  private async execCommands(operations: Operation[]): Promise<ExecResult> {
    const results: OperationResult[] = [];

    // Auto-load a default structure if none is loaded and operations don't include load_structure
    const hasStructure = this.plugin.managers.structure.hierarchy.current.structures.length > 0;
    const hasLoadOp = operations.some(op => op.action === 'load_structure');
    if (!hasStructure && !hasLoadOp) {
      console.log('[MolStarController] No structure loaded, auto-loading 1cbs...');
      const loadResult = await handleLoadStructure(this.plugin, {
        action: 'load_structure',
        source: { type: 'pdb', id: '1cbs' },
        preset: 'polymer-and-ligand',
      });
      results.push(loadResult);
      if (!loadResult.success) {
        return { success: false, results, error: 'Auto-load failed: ' + loadResult.message };
      }
    }

    for (const op of operations) {
      const result = await this.executeOperation(op);
      results.push(result);
    }

    const success = results.every(r => r.success);
    return { success, results };
  }

  private async executeOperation(op: Operation): Promise<OperationResult> {
    console.log(`[MolStarController] executing: ${op.action}`, op);
    try {
      switch (op.action) {
        case 'color': return await handleColor(this.plugin, op);
        case 'clear_color': return await handleClearColor(this.plugin, op);
        case 'hide': return await handleHide(this.plugin, op);
        case 'show': return await handleShow(this.plugin, op);
        case 'set_representation': return await handleSetRepresentation(this.plugin, op);
        case 'set_color_theme': return await handleSetColorTheme(this.plugin, op);
        case 'set_transparency': return await handleSetTransparency(this.plugin, op);
        case 'clear_transparency': return await handleClearTransparency(this.plugin, op);
        case 'set_clipping': return await handleSetClipping(this.plugin, op);
        case 'clear_clipping': return await handleClearClipping(this.plugin, op);
        case 'remove': return await handleRemove(this.plugin, op);
        case 'focus': return await handleFocus(this.plugin, op);
        case 'camera': return await handleCamera(this.plugin, op);
        case 'reset_camera': return await handleResetCamera(this.plugin, op);
        case 'auto_rotate': return await handleAutoRotate(this.plugin, op);
        case 'set_background': return await handleSetBackground(this.plugin, op);
        case 'load_structure': return await handleLoadStructure(this.plugin, op);
        case 'apply_preset': return await handleApplyPreset(this.plugin, op);
        case 'measure_distance': return await handleMeasureDistance(this.plugin, op);
        case 'measure_angle': return await handleMeasureAngle(this.plugin, op);
        case 'measure_dihedral': return await handleMeasureDihedral(this.plugin, op);
        case 'clear_measurements': return await handleClearMeasurements(this.plugin, op);
        case 'add_label': return await handleAddLabel(this.plugin, op);
        case 'remove_label': return await handleRemoveLabel(this.plugin, op);
        case 'spin': return await handleSpin(this.plugin, op);
        case 'explode': return await handleExplode(this.plugin, op);
        case 'set_trajectory_frame': return await handleSetTrajectoryFrame(this.plugin, op);
        default: return { action: op.action, success: false, message: `Unknown action: ${op.action}` };
      }
    } catch (e) {
      return { action: op.action, success: false, message: (e as Error).message };
    }
  }

  getState() {
    return getMolStarState(this.plugin);
  }

  async getScreenshot() {
    return screenshot(this.plugin);
  }

  // Load structure from a user-uploaded file
  async loadFromFile(file: File, preset: string = 'polymer-and-ligand'): Promise<ExecResult> {
    try {
      const ext = file.name.toLowerCase().split('.').pop() || '';
      let format = 'mmcif';
      if (ext === 'pdb') format = 'pdb';
      else if (ext === 'cif' || ext === 'mmcif') format = 'mmcif';
      else if (ext === 'bcif') format = 'bcif';
      else if (ext === 'gro') format = 'gro';
      else if (ext === 'mol2') format = 'mol2';
      else if (ext === 'sdf') format = 'sdf';

      const isBinary = ext === 'bcif';

      // Use Mol*'s readFile — needs Asset.File wrapper, returns { data, fileInfo }
      const { Asset } = await import('molstar/lib/mol-util/assets');
      const { data: dataRef } = await this.plugin.builders.data.readFile(
        { file: Asset.File(file), isBinary },
        { state: { isGhost: true } }
      );
      const trajectory = await this.plugin.builders.structure.parseTrajectory(dataRef, format as any);

      // Apply preset
      const PRESET_IDS: Record<string, string> = {
        'auto': 'preset-structure-representation-auto',
        'polymer-and-ligand': 'preset-structure-representation-polymer-and-ligand',
        'protein-and-nucleic': 'preset-structure-representation-protein-and-nucleic',
        'atomic-detail': 'preset-structure-representation-atomic-detail',
        'coarse-surface': 'preset-structure-representation-coarse-surface',
        'empty': 'preset-structure-representation-empty',
      };
      const presetId = PRESET_IDS[preset] || PRESET_IDS['polymer-and-ligand'];

      await this.plugin.builders.structure.hierarchy.applyPreset(trajectory, 'default', {
        structure: undefined,
        showUnitcell: false,
        representationPreset: presetId as any,
        representationPresetParams: {},
      });

      return { success: true, results: [{ action: 'load_structure', success: true, message: `Loaded ${file.name}` }] };
    } catch (e) {
      return { success: false, results: [], error: `File load error: ${(e as Error).message}` };
    }
  }
}
