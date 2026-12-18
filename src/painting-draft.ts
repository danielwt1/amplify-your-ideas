import type { BrushStyle, PaintOperation, Stroke } from './painting.ts';

import { validRegionEdit } from './paint-region.ts';
import { layerLimit, type LayerHistoryArchive, type PaintLayers } from './paint-layers.ts';

export type PaintPreferences = { style: BrushStyle; opacity: number; smoothing: number; tolerance: number; width: number; color: string; recent: string[] };
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const inRange = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isStyle = (v: unknown): v is BrushStyle => typeof v==='string' && ['round','soft','pencil','marker'].includes(v);
function validPreferences(value: unknown): value is PaintPreferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return isStyle(p.style) && inRange(p.opacity,.05,1) && inRange(p.smoothing,0,.85) && inRange(p.tolerance,0,100) &&
    inRange(p.width,1,100) && isColor(p.color) && Array.isArray(p.recent) && p.recent.length <= 8 && p.recent.every(isColor);
}
export type PaintingDraft = {
  version: 1;
  canvases: [PaintOperation[], PaintOperation[]];
  mixed: boolean;
  smooth: boolean;
  provenance?: boolean;
  preferences?: PaintPreferences;
  layerProjects?: [PaintLayers, PaintLayers];
  histories?: [LayerHistoryArchive, LayerHistoryArchive];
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

function validOperation(value: unknown): value is PaintOperation { return validStroke(value)||validRegionEdit(value); }

function validLayerProject(value: unknown): value is PaintLayers {
  if (!value || typeof value !== 'object') return false;
  const {active,layers}=value as Record<string,unknown>;
  if (typeof active!=='string' || !Array.isArray(layers) || layers.length<1 || layers.length>layerLimit) return false;
  const ids=new Set<string>();
  for (const layer of layers) {
    if (!layer || typeof layer!=='object' || typeof layer.id!=='string' || !layer.id || ids.has(layer.id) ||
        typeof layer.name!=='string' || layer.name.length>64 || typeof layer.visible!=='boolean' ||
        typeof layer.locked!=='boolean' || !inRange(layer.opacity,0,1) ||
        !Array.isArray(layer.strokes) || !layer.strokes.every(validOperation)) return false;
    ids.add(layer.id);
  }
  return ids.has(active);
}

function validHistory(value:unknown): value is LayerHistoryArchive {
  if(!value||typeof value!=='object')return false;
  const archive=value as LayerHistoryArchive;
  if(!Array.isArray(archive.operations)||!archive.operations.every(validOperation)||
    !Array.isArray(archive.past)||!Array.isArray(archive.future)||archive.past.length+archive.future.length>30)return false;
  return [...archive.past,...archive.future].every(state=>{
    if(!state||!Array.isArray(state.layers)||state.layers.length>layerLimit)return false;
    if(!state.layers.every(layer=>layer&&Array.isArray(layer.strokes)&&layer.strokes.every(index=>Number.isInteger(index)&&index>=0&&index<archive.operations.length)))return false;
    return validLayerProject({...state,layers:state.layers.map(layer=>({...layer,strokes:layer.strokes.map(i=>archive.operations[i])}))});
  });
}

export function decodePaintingDraft(raw: string): PaintingDraft {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('Borrador de pintura inválido.');
  const { version, canvases, mixed, smooth, fusionMode, provenance, preferences, layerProjects, histories } = value as Record<string, unknown>;
  if (version !== 1 || typeof mixed !== 'boolean' || typeof smooth !== 'boolean' ||
    (provenance !== undefined && typeof provenance !== 'boolean') ||
    (fusionMode !== undefined && fusionMode !== 'creative' && fusionMode !== 'original') ||
    (preferences !== undefined && !validPreferences(preferences)) ||
    (histories !== undefined && (!Array.isArray(histories)||histories.length!==2||!histories.every(validHistory))) ||
    (layerProjects !== undefined && (!Array.isArray(layerProjects) || layerProjects.length!==2 || !layerProjects.every(validLayerProject))) ||
    !Array.isArray(canvases) || canvases.length !== 2 ||
    !canvases.every(canvas => Array.isArray(canvas) && canvas.every(validOperation))) {
    throw new Error('Borrador de pintura inválido.');
  }
  return { version, canvases: canvases as PaintingDraft['canvases'], mixed, smooth, ...(histories ? {histories: histories as PaintingDraft['histories']} : {}), ...(layerProjects ? {layerProjects: layerProjects as PaintingDraft['layerProjects']} : {}), ...(preferences ? {preferences: preferences as PaintPreferences} : {}), ...(fusionMode ? {fusionMode} : {}), ...(typeof provenance === "boolean" ? {provenance} : {}) };
}
