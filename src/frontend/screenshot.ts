// Screenshot: capture Mol* viewport as base64

import type { PluginContext } from 'molstar/lib/mol-plugin/context';

export async function screenshot(plugin: PluginContext): Promise<{ image: string; width: number; height: number }> {
  try {
    // Use Mol*'s built-in ViewportScreenshotHelper
    const helper = plugin.helpers.viewportScreenshot;
    if (helper) {
      const dataUri = await helper.getImageDataUri();
      // Get canvas dimensions from the canvas3d context
      const canvas = plugin.canvas3dContext?.canvas;
      const width = canvas?.width ?? 0;
      const height = canvas?.height ?? 0;
      return { image: dataUri, width, height };
    }
  } catch (e) {
    console.warn('ViewportScreenshotHelper failed, falling back to canvas capture:', e);
  }

  // Fallback: direct canvas capture
  const canvas = plugin.canvas3dContext?.canvas;
  if (!canvas) throw new Error('Canvas element not found');

  // Request a draw to ensure latest frame is rendered
  plugin.canvas3d?.requestDraw();

  const dataUrl = canvas.toDataURL('image/png');
  return {
    image: dataUrl,
    width: canvas.width,
    height: canvas.height,
  };
}
