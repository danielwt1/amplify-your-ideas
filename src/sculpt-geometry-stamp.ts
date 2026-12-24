import type {Piece} from './sculpture.ts';

/** The model replaces clay/grid/reference on edits; old buffers are immutable.
 * Pose, name, selection and material do not participate in mesh extraction. */
export function sculptGeometryStamp(piece:Piece){
  return {shape:piece.shape,clay:piece.clay,reference:piece.surfaceReference,
    dimensions:JSON.stringify([piece.baseSize,piece.grid])};
}
export type SculptGeometryStamp=ReturnType<typeof sculptGeometryStamp>;
export function sameSculptGeometry(a:SculptGeometryStamp|undefined,b:SculptGeometryStamp){
  return !!a&&a.shape===b.shape&&a.clay===b.clay&&a.reference===b.reference&&a.dimensions===b.dimensions;
}
