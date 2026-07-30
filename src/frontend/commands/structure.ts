// Structure loading command handlers

import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import { Asset } from 'molstar/lib/mol-util/assets';
import type { Operation, OperationResult } from '../../shared/types';

const PDB_PROVIDERS: Record<string, (id: string) => string> = {
  pdbe: (id: string) => `https://www.ebi.ac.uk/pdbe/entry-files/download/${id.toLowerCase()}_updated.cif`,
  rcsb: (id: string) => `https://files.rcsb.org/download/${id.toUpperCase()}.cif`,
  pdbj: (id: string) => `https://pdbj.org/rest/download/${id.toLowerCase()}.cif`,
};

const ALPHAFOLD_URL = (id: string) => {
  const cleanId = id.replace(/-v\d+$/i, '').toUpperCase();
  return `https://alphafold.ebi.ac.uk/files/AF-${cleanId}-F1-model_v4.cif`;
};

const SWISSMODEL_URL = (id: string) => `https://swissmodel.expasy.org/repository/uniprot/${id.toUpperCase()}.pdb`;

// Preset IDs (hardcoded to avoid circular dependency issues with dynamic imports)
const PRESET_IDS: Record<string, string> = {
  'auto': 'preset-structure-representation-auto',
  'polymer-and-ligand': 'preset-structure-representation-polymer-and-ligand',
  'protein-and-nucleic': 'preset-structure-representation-protein-and-nucleic',
  'atomic-detail': 'preset-structure-representation-atomic-detail',
  'coarse-surface': 'preset-structure-representation-coarse-surface',
  'empty': 'preset-structure-representation-empty',
};

export async function handleLoadStructure(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { source, preset } = op;
  if (!source) return { action: 'load_structure', success: false, message: 'source is required' };

  const src = source as { type: string; id?: string; url?: string; format?: string; provider?: string };
  let url: string;
  let format = 'mmcif';

  try {
    switch (src.type) {
      case 'pdb': {
        const provider = src.provider || 'pdbe';
        const providerFn = PDB_PROVIDERS[provider];
        if (!providerFn) throw new Error(`Unknown PDB provider: ${provider}`);
        url = providerFn(src.id!);
        format = provider === 'rcsb' ? 'cif' : 'mmcif';
        break;
      }
      case 'alphafold':
        url = ALPHAFOLD_URL(src.id!);
        format = 'mmcif';
        break;
      case 'swissmodel':
        url = SWISSMODEL_URL(src.id!);
        format = 'pdb';
        break;
      case 'url':
        url = src.url!;
        format = src.format || 'mmcif';
        break;
      case 'file':
        // File upload handled separately in App.tsx via loadFromFile
        // This case shouldn't be reached via LLM; it's for direct UI uploads
        throw new Error('File upload must be done through the UI upload button');
      default:
        throw new Error(`Unknown source type: ${src.type}`);
    }

    // Download and parse
    const data = await plugin.builders.data.download({ url: Asset.Url(url), isBinary: false }, { state: { isGhost: true } });
    const trajectory = await plugin.builders.structure.parseTrajectory(data, format as any);

    // Apply hierarchy preset (creates structure + components + representations)
    const presetId = PRESET_IDS[(preset as string) || 'auto'] || PRESET_IDS['auto'];

    await plugin.builders.structure.hierarchy.applyPreset(trajectory, 'default', {
      structure: undefined,
      showUnitcell: false,
      representationPreset: presetId as any,
      representationPresetParams: {},
    });

    return { action: 'load_structure', success: true, applied: 1 };
  } catch (e) {
    return { action: 'load_structure', success: false, message: (e as Error).message };
  }
}

export async function handleApplyPreset(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  const { preset } = op;
  if (!preset) return { action: 'apply_preset', success: false, message: 'preset is required' };

  const structures = plugin.managers.structure.hierarchy.selection.structures;
  if (structures.length === 0) return { action: 'apply_preset', success: false, message: 'No structures loaded' };

  const presetId = PRESET_IDS[preset as string] || PRESET_IDS['auto'];

  try {
    await plugin.managers.structure.component.applyPreset(structures, presetId as any);
    return { action: 'apply_preset', success: true, applied: structures.length };
  } catch (e) {
    return { action: 'apply_preset', success: false, message: (e as Error).message };
  }
}
