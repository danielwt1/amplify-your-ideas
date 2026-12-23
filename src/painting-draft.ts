import {validTilt} from './paint-tilt.ts';
import {validPaintResolution,type PaintResolution} from './paint-resolution.ts';
import type { Symmetry } from './paint-color.ts';
import type { BrushStyle, PaintOperation, Stroke } from './painting.ts';

import { validRegionEdit } from './paint-region.ts';
import { layerLimit, type LayerHistoryArchive, type PaintLayers } from './paint-layers.ts';

export type PaintPreferences = { style: BrushStyle; opacity: number; smoothing: number; tolerance: number; width: number; color: string; recent: string[]; secondary?:string;favorites?:string[];hardness?:number;flow?:number;texture?:number;symmetry?:Symmetry;gradient?:"linear"|"radial" };
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const inRange = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isStyle = (v: unknown): v is BrushStyle => typeof v==='string' && ['round','soft','pencil','marker','watercolor','oil','charcoal','airbrush','pastel','ink'].includes(v);
const validExtras=(p:Record<string,unknown>)=>(p.secondary===undefined||isColor(p.secondary))&&
  (p.hardness===undefined||inRange(p.hardness,0,1))&&(p.flow===undefined||inRange(p.flow,.1,1))&&(p.texture===undefined||inRange(p.texture,0,1))&&
  (p.symmetry===undefined||['none','horizontal','vertical','both','radial'].includes(String(p.symmetry)))&&(p.gradient===undefined||['linear','radial'].includes(String(p.gradient)));
function validPreferences(value: unknown): value is PaintPreferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return validExtras(p)&&(p.favorites===undefined||Array.isArray(p.favorites)&&p.favorites.length<=24&&p.favorites.every(isColor))&&isStyle(p.style) && inRange(p.opacity,.05,1) && inRange(p.smoothing,0,.85) && inRange(p.tolerance,0,100) &&
    inRange(p.width,1,100) && isColor(p.color) && Array.isArray(p.recent) && p.recent.length <= 8 && p.recent.every(isColor);
}
export type PaintingDraft = {
  version: 1 | 2;
  resolution?:PaintResolution;
  canvases: [PaintOperation[], PaintOperation[]];
  mixed: boolean;
  smooth: boolean;
  provenance?: boolean;
  preferences?: PaintPreferences;
  layerProjects?: [PaintLayers, PaintLayers];retouch?:PaintLayers;retouchHistory?:LayerHistoryArchive;
  histories?: [LayerHistoryArchive, LayerHistoryArchive];
  fusionMode?: 'creative' | 'original';balance?:number;blend?:'average'|'multiply'|'screen';reliefDepth?:number;reliefProfile?:"dark"|"light"|"flat";reliefSmooth?:boolean;
};

function validStroke(value: unknown): value is Stroke {
  if (!value || typeof value !== 'object') return false;
  const { color, width, eraser, points, tool, solid, style, opacity, smoothing, tolerance } = value as Record<string, unknown>;
  const diffuse=(value as Stroke).diffuse;
  return (diffuse===undefined||(diffuse===true&&tool==='smudge'))&&validExtras(value as Record<string,unknown>)&&typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) &&
    typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= 512 &&
    (style === undefined || isStyle(style)) && (opacity === undefined || inRange(opacity,.05,1)) &&
    (smoothing === undefined || inRange(smoothing,0,.85)) && (tolerance === undefined || inRange(tolerance,0,100)) &&
    typeof eraser === 'boolean' && (solid === undefined || typeof solid === 'boolean') &&
    (tool === undefined || ['brush', 'eraser', 'line', 'rectangle', 'ellipse', 'triangle', 'fill','gradient','smudge','blend','pen','clone'].includes(String(tool))) &&
    Array.isArray(points) && points.length > 0 && (tool!=='pen'||points.length===4) &&
    (tool!=='clone'||(()=>{const a=(value as Stroke).cloneAnchor;return !!a&&inRange(a.x,0,512)&&inRange(a.y,0,512);})()) &&
    points.every((point: unknown) => {
      if (!point || typeof point !== 'object') return false;
      const { x, y, pressure } = point as Record<string, unknown>;
      return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y) && (pressure === undefined || inRange(pressure,0,1)) && validTilt(point as Record<string,unknown>);
    });
}

function validOperation(value: unknown): value is PaintOperation { return validStroke(value)||validRegionEdit(value); }
const nativeBlock=(op:PaintOperation)=>op.tool==='region'&&op.pixels!==undefined&&op.pixels.width!==op.source.width;
const nativeLayer=(project:PaintLayers)=>project.layers.some(layer=>layer.strokes.some(nativeBlock));

function validLayerProject(value: unknown): value is PaintLayers {
  if (!value || typeof value !== 'object') return false;
  const {active,layers}=value as Record<string,unknown>;
  if (typeof active!=='string' || !Array.isArray(layers) || layers.length<1 || layers.length>layerLimit) return false;
  const ids=new Set<string>();
  for (const layer of layers) {
    if (!layer || typeof layer!=='object' || typeof layer.id!=='string' || !layer.id || ids.has(layer.id) ||
        typeof layer.name!=='string' || layer.name.length>64 || typeof layer.visible!=='boolean' ||
        typeof layer.locked!=='boolean' || !inRange(layer.opacity,0,1) ||
        (layer.blend!==undefined&&!['source-over','multiply','screen','overlay'].includes(layer.blend))||!Array.isArray(layer.strokes) || !layer.strokes.every(validOperation)) return false;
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
  const { version, resolution, canvases, mixed, smooth, fusionMode, provenance, preferences, layerProjects, histories,balance,blend,reliefDepth,reliefProfile,reliefSmooth,retouch,retouchHistory } = value as Record<string, unknown>;
  if ((reliefProfile!==undefined&&!["dark","light","flat"].includes(String(reliefProfile)))||(reliefSmooth!==undefined&&typeof reliefSmooth!=="boolean")||(balance!==undefined&&!inRange(balance,.1,.9))||(blend!==undefined&&!['average','multiply','screen'].includes(String(blend)))||(reliefDepth!==undefined&&!inRange(reliefDepth,.25,2))||(version!==1&&version!==2)||(version===2&&!validPaintResolution(resolution))||(version===1&&resolution!==undefined)|| typeof mixed !== 'boolean' || typeof smooth !== 'boolean' ||
    (provenance !== undefined && typeof provenance !== 'boolean') ||
    (fusionMode !== undefined && fusionMode !== 'creative' && fusionMode !== 'original') ||
    (preferences !== undefined && !validPreferences(preferences)) ||
    (retouch!==undefined&&!validLayerProject(retouch))||(retouchHistory!==undefined&&!validHistory(retouchHistory))||
    (histories !== undefined && (!Array.isArray(histories)||histories.length!==2||!histories.every(validHistory))) ||
    (layerProjects !== undefined && (!Array.isArray(layerProjects) || layerProjects.length!==2 || !layerProjects.every(validLayerProject))) ||
    !Array.isArray(canvases) || canvases.length !== 2 ||
    !canvases.every(canvas => Array.isArray(canvas) && canvas.every(validOperation))) {
    throw new Error('Borrador de pintura inválido.');
  }
  return { version,...(validPaintResolution(resolution)?{resolution}:{}),...(reliefProfile?{reliefProfile:reliefProfile as PaintingDraft["reliefProfile"]}:{}),...(typeof reliefSmooth==="boolean"?{reliefSmooth}:{}),...(retouch?{retouch:retouch as PaintLayers}:{}),...(retouchHistory?{retouchHistory:retouchHistory as LayerHistoryArchive}:{}), ...(typeof balance==="number"?{balance}:{}), ...(blend?{blend:blend as PaintingDraft["blend"]}:{}), ...(typeof reliefDepth==="number"?{reliefDepth}:{}), canvases: canvases as PaintingDraft['canvases'], mixed, smooth, ...(histories ? {histories: histories as PaintingDraft['histories']} : {}), ...(layerProjects ? {layerProjects: layerProjects as PaintingDraft['layerProjects']} : {}), ...(preferences ? {preferences: preferences as PaintPreferences} : {}), ...(fusionMode ? {fusionMode} : {}), ...(typeof provenance === "boolean" ? {provenance} : {}) };
}

/** A round has a single editable project. Older round drafts stored only strokes. */
export function decodeOnlinePaintingDraft(raw: string): { layers?: PaintLayers; history?: LayerHistoryArchive; strokes?: PaintOperation[] } {
  const value: unknown = JSON.parse(raw);
  if (value && typeof value === 'object' && 'layers' in value && validLayerProject(value.layers)) {
    if(nativeLayer(value.layers)||('history' in value&&validHistory(value.history)&&value.history.operations.some(nativeBlock)))throw Error('Resolución online no admitida.');
    return { layers: value.layers, ...('history' in value && validHistory(value.history) ? { history: value.history } : {}) };
  }
  const draft=decodePaintingDraft(raw);if(draft.version!==1||draft.canvases[0].some(nativeBlock))throw Error('Resolución online no admitida.');
  return { strokes: draft.canvases[0] };
}
