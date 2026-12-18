import type { BrushStyle, Stroke } from './painting.ts';

import { layerLimit, type PaintLayers } from './paint-layers.ts';

export type PaintPreferences = { style: BrushStyle; opacity: number; smoothing: number; tolerance: number; width: number; color: string; recent: string[] };
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const inRange = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isStyle = (v: unknown): v is BrushStyle => ['round','soft','pencil','marker'].includes(String(v));
function validPreferences(value: unknown): value is PaintPreferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return isStyle(p.style) && inRange(p.opacity,.05,1) && inRange(p.smoothing,0,.85) && inRange(p.tolerance,0,100) &&
    inRange(p.width,1,100) && isColor(p.color) && Array.isArray(p.recent) && p.recent.length <= 8 && p.recent.every(isColor);
}
export type PaintingDraft = {
  version: 1;
  canvases: [Stroke[], Stroke[]];
  mixed: boolean;
  smooth: boolean;
  provenance?: boolean;
  preferences?: PaintPreferences;
  layerProjects?: [PaintLayers, PaintLayers];
  fusionMode?: 'creative' | 'original';
};

function validStroke(value: unknown): value is Stroke {
  if (!value || typeof value !== 'object') return false;
  const { color, width, eraser, points, tool, solid, style, opacity, smoothing, tolerance } = value as Record<string, unknown>;
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) &&
    typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= 512 &&
    (style === undefined || isStyle(style)) && (opacity === undefined || inRange(opacity,.05,1)) &&
    (smoothing === undefined || inRange(smoothing,0,.85)) && (tolerance === undefined || inRange(tolerance,0,100)) &&
    typeof eraser === 'boolean' && (solid === undefined || typeof solid === 'boolean') &&
    (tool === undefined || ['brush', 'eraser', 'line', 'rectangle', 'ellipse', 'triangle', 'fill'].includes(String(tool))) &&
    Array.isArray(points) && points.length > 0 &&
    points.every((point: unknown) => {
      if (!point || typeof point !== 'object') return false;
      const { x, y, pressure } = point as Record<string, unknown>;
      return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y) && (pressure === undefined || inRange(pressure,0,1));
    });
}

function validLayerProject(value: unknown): value is PaintLayers {
  if (!value || typeof value !== 'object') return false;
  const {active,layers}=value as Record<string,unknown>;
  if (typeof active!=='string' || !Array.isArray(layers) || layers.length<1 || layers.length>layerLimit) return false;
  const ids=new Set<string>();
  for (const layer of layers) {
    if (!layer || typeof layer!=='object' || typeof layer.id!=='string' || !layer.id || ids.has(layer.id) ||
        typeof layer.name!=='string' || layer.name.length>64 || typeof layer.visible!=='boolean' ||
        typeof layer.locked!=='boolean' || !inRange(layer.opacity,0,1) ||
        !Array.isArray(layer.strokes) || !layer.strokes.every(validStroke)) return false;
    ids.add(layer.id);
  }
  return ids.has(active);
}

export function decodePaintingDraft(raw: string): PaintingDraft {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('Borrador de pintura inválido.');
  const { version, canvases, mixed, smooth, fusionMode, provenance, preferences, layerProjects } = value as Record<string, unknown>;
  if (version !== 1 || typeof mixed !== 'boolean' || typeof smooth !== 'boolean' ||
    (provenance !== undefined && typeof provenance !== 'boolean') ||
    (fusionMode !== undefined && fusionMode !== 'creative' && fusionMode !== 'original') ||
    (preferences !== undefined && !validPreferences(preferences)) ||
    (layerProjects !== undefined && (!Array.isArray(layerProjects) || layerProjects.length!==2 || !layerProjects.every(validLayerProject))) ||
    !Array.isArray(canvases) || canvases.length !== 2 ||
    !canvases.every(canvas => Array.isArray(canvas) && canvas.every(validStroke))) {
    throw new Error('Borrador de pintura inválido.');
  }
  return { version, canvases: canvases as PaintingDraft['canvases'], mixed, smooth, ...(layerProjects ? {layerProjects: layerProjects as PaintingDraft['layerProjects']} : {}), ...(preferences ? {preferences: preferences as PaintPreferences} : {}), ...(fusionMode ? {fusionMode} : {}), ...(typeof provenance === "boolean" ? {provenance} : {}) };
}
