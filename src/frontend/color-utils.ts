// Color name → Color value mapping
// Mol* uses numeric Color type (0xRRGGBB)

import { Color, ColorNames } from 'molstar/lib/mol-util/color';
import { ColorNames as MolColorNames } from 'molstar/lib/mol-util/color/names';

export function parseColor(input: string): Color {
  if (!input) throw new Error('Color is required');

  const lower = input.toLowerCase().trim();

  // Hex format: #FF0000 or #FF0
  if (lower.startsWith('#')) {
    const hex = lower.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return Color(r * 0x10000 + g * 0x100 + b);
    }
    if (hex.length === 6) {
      return Color(parseInt(hex, 16));
    }
    throw new Error(`Invalid hex color: ${input}`);
  }

  // Named color
  const named = (MolColorNames as Record<string, Color>)[lower];
  if (named !== undefined) return named;

  throw new Error(`Unknown color: ${input}. Use hex (#FF0000) or named color (red, blue, ...)`);
}

export function colorToString(color: Color): string {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function listColorNames(): string[] {
  return Object.keys(MolColorNames);
}
