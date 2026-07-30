// LLM tool definition for function calling

export const TOOL_DEFINITION = {
  type: 'function',
  function: {
    name: 'exec_molstar_operation',
    description: 'Execute operations on the Mol* molecular viewer. Supports coloring, visibility, representation changes, camera control, structure loading, measurements, labels, and more.',
    parameters: {
      type: 'object',
      properties: {
        spec: {
          type: 'object',
          description: 'JSON object specifying operations. Example: {"operations":[{"action":"color","selection":"chain A","color":"red"}]}. Actions: color, clear_color, set_transparency, clear_transparency, set_representation, set_color_theme, hide, show, remove, focus, camera, reset_camera, auto_rotate, set_background, load_structure, apply_preset, measure_distance, measure_angle, measure_dihedral, clear_measurements, add_label, remove_label, spin, explode, set_trajectory_frame. Selection uses shorthand: "chain A", "chain A and residue 50-100", "polymer", "ligand", "water", etc. Colors: named (red, blue) or hex (#FF0000).',
        },
      },
      required: ['spec'],
    },
  },
};

export const GET_STATE_TOOL = {
  type: 'function',
  function: {
    name: 'get_molstar_state',
    description: 'Get the current state of the Mol* viewer: loaded structures, components, representations, camera position, canvas settings.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
};

export const SCREENSHOT_TOOL = {
  type: 'function',
  function: {
    name: 'screenshot_molstar',
    description: 'Take a screenshot of the current Mol* viewport. Returns a base64 PNG image.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
};

export const ALL_TOOLS = [TOOL_DEFINITION, GET_STATE_TOOL, SCREENSHOT_TOOL];
