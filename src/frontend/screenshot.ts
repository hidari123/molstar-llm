// Screenshot: capture Mol* viewport as base64

import type { PluginContext } from 'molstar/lib/mol-plugin/context';

export async function screenshot(plugin: PluginContext): Promise<{ image: string; width: number; height: number }> {
  const canvas = plugin.canvas3dContext?.canvas;
  if (!canvas) throw new Error('Canvas element not found');

  // Force a render before capture to ensure the latest frame is drawn
  plugin.canvas3d?.draw();

  // Direct canvas capture — simplest and most reliable
  const dataUrl = canvas.toDataURL('image/png');
  return {
    image: dataUrl,
    width: canvas.width,
    height: canvas.height,
  };
}
