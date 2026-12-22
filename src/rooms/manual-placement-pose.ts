import type { Piece, XYZ } from '../sculpture.ts';
import type { Slot } from './sculpt-round-composition.ts';

export type PlacementSource = { slot: Slot; pieces: Piece[] };
export type RoundPlacement = { slot: Slot; offset: XYZ };
export const placementLimit = 40;

export function placedRoundPieces(originals: readonly PlacementSource[], placements: readonly RoundPlacement[]) {
  if (placements.length!==originals.length || new Set(placements.map(p=>p.slot)).size!==originals.length ||
      placements.some(p=>!originals.some(o=>o.slot===p.slot)||!Array.isArray(p.offset)||p.offset.length!==3||
        p.offset.some(n=>!Number.isFinite(n)||Math.abs(n)>placementLimit))) throw new Error('Encaje fuera de los límites del taller.');
  return originals.map(original=>{
    const {offset}=placements.find(p=>p.slot===original.slot)!;
    return {slot:original.slot,pieces:original.pieces.map((piece,i):Piece=>({
      ...piece,id:original.slot+'-placement-'+i,position:piece.position.map((n,axis)=>n+offset[axis]) as XYZ,
    }))};
  });
}

