import { source as sourceTag } from './provenance.ts';
import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { countComponents, voxelIndex, type Volume } from './geometry.ts';
import { claySurface } from './clay-surface.ts';
import { surfaceOf } from './mesh.ts';
import { clayFrom, clayVolume, standardGrid, type Piece, type XYZ, type Participant } from './sculpture.ts';

export type BooleanMode = 'union' | 'difference' | 'intersection';
type AssemblyOptions = { mode?: BooleanMode; allowDisconnected?: boolean; smooth?: boolean; trackProvenance?: boolean };

/** Bounds of occupied voxels, expressed as integer voxel coordinates. */
export function occupiedBounds(volume: Volume) {
  const min: XYZ = [volume.width, volume.height, volume.depth];
  const max: XYZ = [-1, -1, -1];
  for (let y = 0; y < volume.height; y++) {
    for (let z = 0; z < volume.depth; z++) {
      for (let x = 0; x < volume.width; x++) {
        if (!volume.cells[voxelIndex(volume, x, y, z)]) continue;
        if (x < min[0]) min[0] = x;
        if (y < min[1]) min[1] = y;
        if (z < min[2]) min[2] = z;
        if (x > max[0]) max[0] = x;
        if (y > max[1]) max[1] = y;
        if (z > max[2]) max[2] = z;
      }
    }
  }
  if (max[0] < 0) throw new Error('La pieza está vacía.');
  return { min, max };
}

export function assemble(parts: Array<{ piece: Piece; offset: number; participant?: Participant }>, options: AssemblyOptions = {}) {
  const { mode = 'union', allowDisconnected = false, smooth = false, trackProvenance = false } = options;
  if (!parts.length) throw new Error('Añade piezas antes de descargar.');
  if (mode !== 'union' && parts.length < 2) throw new Error('Selecciona una pieza y al menos otra para operar.');
  const bounds = new Box3();
  const sources = parts.map(({ piece, offset }) => {
    const pose = new Matrix4().compose(
      new Vector3(piece.position[0] + offset, piece.position[1], piece.position[2]),
      new Quaternion().setFromEuler(new Euler(...piece.rotation)),
      new Vector3(...piece.scale),
    );
    const grid = piece.grid ?? standardGrid;
    const source = clayVolume(piece.clay ?? clayFrom(piece.shape), grid);
    const trim = occupiedBounds(source);
    const min = new Vector3(...trim.min).multiplyScalar(grid.pitch).add(new Vector3(...grid.origin));
    const max = new Vector3(...trim.max).addScalar(1).multiplyScalar(grid.pitch).add(new Vector3(...grid.origin));
    const partBounds = new Box3(min, max).applyMatrix4(pose);
    bounds.union(partBounds);
    return { grid, source, inverse: pose.invert(), partBounds, effectivePitch: grid.pitch * Math.min(...piece.scale) };
  });

  // A subtraction cannot extend outside the first source. Restrict its grid to
  // that source rather than losing precision because of a distant cutter.
  if (mode === 'difference') bounds.copy(sources[0].partBounds);
  if (mode === 'intersection') {
    bounds.copy(sources[0].partBounds);
    for (const { partBounds } of sources.slice(1)) bounds.intersect(partBounds);
    if (bounds.isEmpty()) throw new Error('Las piezas no se intersectan.');
  }

  const span = bounds.getSize(new Vector3());
  // Keep fine sculpting detail whenever it fits in a bounded common grid.
  const pitch = Math.max(.05, Math.min(.075, ...sources.map(source => source.effectivePitch)),
    Math.max(span.x, span.y, span.z) / 100);
  const dimensions = span.divideScalar(pitch).ceil().addScalar(1);
  const volume: Volume = {
    width: dimensions.x, height: dimensions.y, depth: dimensions.z,
    cells: new Uint8Array(dimensions.x * dimensions.y * dimensions.z),
  };
  const provenance = trackProvenance && mode === "union" && parts.every(p => p.participant) ? new Uint8Array(volume.cells.length) : undefined;
  const local = new Vector3();

  for (const [sourceIndex, { grid, source, inverse, partBounds }] of sources.entries()) {
    const from = partBounds.min.clone().sub(bounds.min).divideScalar(pitch).floor().max(new Vector3());
    const to = partBounds.max.clone().sub(bounds.min).divideScalar(pitch).ceil().min(dimensions.clone().addScalar(-1));
    const subtract = mode === 'difference' && sourceIndex > 0;
    const intersect = mode === 'intersection' && sourceIndex > 0;
    const mask = intersect ? new Uint8Array(volume.cells.length) : volume.cells;
    for (let y = from.y; y <= to.y; y++) {
      for (let z = from.z; z <= to.z; z++) {
        for (let x = from.x; x <= to.x; x++) {
          const index = voxelIndex(volume, x, y, z);
          if (subtract || intersect ? !volume.cells[index] : volume.cells[index] && !provenance) continue;
          local.set(x + .5, y + .5, z + .5).multiplyScalar(pitch).add(bounds.min).applyMatrix4(inverse);
          local.x -= grid.origin[0]; local.y -= grid.origin[1]; local.z -= grid.origin[2];
          local.divideScalar(grid.pitch).floor();
          if (local.x < 0 || local.x >= source.width || local.y < 0 || local.y >= source.height ||
              local.z < 0 || local.z >= source.depth) continue;
          if (source.cells[voxelIndex(source, local.x, local.y, local.z)]) {
            mask[index] = Number(!subtract);
            if (provenance) provenance[index] |= parts[sourceIndex].participant === "A" ? sourceTag.A : sourceTag.B;
          }
        }
      }
    }
    if (intersect) volume.cells.set(mask);
  }
  const components = countComponents(volume);
  if (!components) throw new Error('La operación no deja arcilla. Ajusta las piezas y vuelve a intentarlo.');
  if (!allowDisconnected && components !== 1) throw new Error('Acerca las esculturas hasta que se toquen y formen un solo cuerpo.');
  return { volume, provenance, surface: smooth ? claySurface(volume) : surfaceOf(volume), pitch, origin: bounds.min.toArray() as XYZ, components };
}
