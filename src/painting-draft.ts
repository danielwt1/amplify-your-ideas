import type { Stroke } from './painting.ts';

export type PaintingDraft = {
  version: 1;
  canvases: [Stroke[], Stroke[]];
  mixed: boolean;
  smooth: boolean;
  provenance?: boolean;
  fusionMode?: 'creative' | 'original';
};

function validStroke(value: unknown): value is Stroke {
  if (!value || typeof value !== 'object') return false;
  const { color, width, eraser, points, tool, solid } = value as Record<string, unknown>;
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) &&
    typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= 512 &&
    typeof eraser === 'boolean' && (solid === undefined || typeof solid === 'boolean') &&
    (tool === undefined || ['brush', 'eraser', 'line', 'rectangle', 'ellipse', 'triangle', 'fill'].includes(String(tool))) &&
    Array.isArray(points) && points.length > 0 &&
    points.every((point: unknown) => {
      if (!point || typeof point !== 'object') return false;
      const { x, y } = point as Record<string, unknown>;
      return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y);
    });
}

export function decodePaintingDraft(raw: string): PaintingDraft {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('Borrador de pintura inválido.');
  const { version, canvases, mixed, smooth, fusionMode, provenance } = value as Record<string, unknown>;
  if (version !== 1 || typeof mixed !== 'boolean' || typeof smooth !== 'boolean' ||
    (provenance !== undefined && typeof provenance !== 'boolean') ||
    (fusionMode !== undefined && fusionMode !== 'creative' && fusionMode !== 'original') ||
    !Array.isArray(canvases) || canvases.length !== 2 ||
    !canvases.every(canvas => Array.isArray(canvas) && canvas.every(validStroke))) {
    throw new Error('Borrador de pintura inválido.');
  }
  return { version, canvases: canvases as PaintingDraft['canvases'], mixed, smooth, ...(fusionMode ? {fusionMode} : {}), ...(typeof provenance === "boolean" ? {provenance} : {}) };
}
