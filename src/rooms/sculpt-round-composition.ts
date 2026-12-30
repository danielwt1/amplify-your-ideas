import { defaultRoundPlacement, fusePlacedRound } from './manual-sculpt-placement.ts';
import type { RoundPlacement } from './manual-placement-pose.ts';
import { artisticFusion } from '../artistic-fusion.ts';
import { checkSurface, type Surface } from '../mesh.ts';
import { inspectPrint } from '../print-check.ts';
import { decodePieces, joinedPiece, pieceLimit, resolution, type Piece } from '../sculpture.ts';
import type { LobbyRoom, SculptureContribution } from './amplify-lobby.ts';

/** Bounded work before decoding compressed clay. Payload size alone is not
 * a sufficient bound on the expanded grids of a remote contribution. */
export const onlineSculptureByteLimit = 2_000_000;
export const onlineSculptureCellLimit = 128 ** 3;
export type Slot = LobbyRoom['me'];
type Original = { slot: Slot; name: string; project: string; pieces: Piece[] };
export type SculptRoundResult = {
  originals: Original[];
  surface?: Surface;
  error?: string;
  method?: 'organic'|'direct'|'pedestal';
  placementDefaults?: RoundPlacement[];
};

export function decodeOnlineSculpture(project: string): Piece[] {
  if (typeof project !== 'string' || project.length > onlineSculptureByteLimit ||
      new TextEncoder().encode(project).length > onlineSculptureByteLimit) {
    throw new Error('El aporte supera el límite online de 2 MB. Guarda una copia local y reduce el detalle o las piezas.');
  }
  const raw: unknown = JSON.parse(project);
  if (!raw || typeof raw !== 'object' || !('pieces' in raw) || !Array.isArray(raw.pieces) ||
      raw.pieces.length < 1 || raw.pieces.length > pieceLimit) {
    throw new Error('El aporte necesita al menos una pieza válida.');
  }
  let cells = 0;
  for (const piece of raw.pieces) {
    if (!piece || typeof piece !== 'object') throw new Error('Pieza inválida.');
    if (piece.grid !== undefined) {
      const d: unknown = piece.grid?.dimensions;
      if (!Array.isArray(d) || d.length !== 3 || d.some(n => !Number.isInteger(n) || n < 1 || n > 128))
        throw new Error('Rejilla de arcilla inválida.');
      cells += d[0] * d[1] * d[2];
    } else cells += resolution ** 3;
    if (cells > onlineSculptureCellLimit)
      throw new Error('El aporte supera el presupuesto online de celdas. Guarda una copia local y reduce el detalle o las piezas.');
  }
  return decodePieces(project);
}

/** The order is the sealed participant order, not request arrival order.
 * Each artistic fusion uses the existing two-source implicit-field engine.
 * No intermediate is exported as a successful result; if any contact fails,
 * all valid original contributions remain accessible independently. */
export function composeSculptureRound(contributions: readonly SculptureContribution[], expectedSlots: readonly Slot[], placement?: readonly RoundPlacement[]): SculptRoundResult {
  const expected = [...expectedSlots].sort();
  const ordered = [...contributions].sort((a,b) => a.slot.localeCompare(b.slot));
  if (expected.length < 2 || expected.length > 4 || new Set(expected).size !== expected.length ||
      ordered.length !== expected.length || ordered.some((value,i) => value.slot !== expected[i])) {
    throw new Error('La respuesta no contiene los aportes sellados de todos los participantes.');
  }
  const originals: Original[] = [];
  let invalid = false;
  for (const entry of ordered) {
    try {
      originals.push({ ...entry, pieces: decodeOnlineSculpture(entry.project) });
    } catch {
      invalid = true;
    }
  }
  if (invalid) return { originals, error: 'Uno o más aportes no cumplen los límites de geometría. No se exportará una obra incompleta.' };
  let placementDefaults: RoundPlacement[];
  try { placementDefaults=defaultRoundPlacement(originals); }
  catch { return { originals, error:'No se pueden preparar los límites de los aportes.' }; }
  try {
    if(placement)return { originals, placementDefaults, surface:fusePlacedRound(originals,placement),method:'direct' };
    let accumulated = originals[0].pieces;
    let surface: Surface | undefined;
    for (let i = 1; i < originals.length; i++) {
      // At balance=.5 no uniform scaling is applied. A local transition may
      // be generated. Existing bounds/connectedness checks still govern it.
      const joined = artisticFusion(accumulated, originals[i].pieces, 'organic', .5, .65);
      if (joined.components !== 1 || !checkSurface(joined.surface)) throw new Error('El encuentro no forma un solo cuerpo cerrado.');
      surface = {
        positions: joined.surface.positions.map((n,axis) => n * joined.pitch + joined.origin[axis % 3]),
        indices: joined.surface.indices,
      };
      if (i < originals.length - 1) {
        const piece = joinedPiece(joined.volume, joined.origin, joined.pitch, joined.reference, joined.referenceTags, joined.referenceRoots);
        // Geometry is deterministic; random ID from local piece factory is not needed in a derived intermediate.
        piece.id = 'online-intermediate-' + i;
        accumulated = [piece];
      }
    }
    if (!surface || !inspectPrint(surface,65).ok) throw new Error('La malla conjunta no pasa la comprobación STL de 65 mm.');
    if(surface.positions.length/3>100000||surface.indices.length/3>200000)throw Error('La unión excede el presupuesto del museo.');
    return { originals, surface, placementDefaults,method:'organic' };
  } catch (error) {
    if(!placement){
      try{
        const surface=fusePlacedRound(originals,placementDefaults);
        if(surface.positions.length/3<=100000&&surface.indices.length/3<=200000)return {originals,placementDefaults,surface,method:'direct'};
      }catch{/* try a shared support without inventing an organic transition */}
      try{
        const surface=fusePlacedRound(originals,placementDefaults,true);
        if(surface.positions.length/3<=100000&&surface.indices.length/3<=200000)return {originals,placementDefaults,surface,method:'pedestal'};
      }catch{/* retain all original contributions for a deliberate manual repair */}
    }
    return { originals, placementDefaults, error: error instanceof Error ? error.message : 'No se pudo producir una fusión válida.' };
  }
}
