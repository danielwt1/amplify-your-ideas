import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { countComponents, voxelIndex, type Volume } from './geometry.ts';
import { surfaceOf } from './mesh.ts';
import { clayFrom, clayVolume, standardGrid, type Piece, type XYZ } from './sculpture.ts';

export function assemble(parts: Array<{ piece: Piece; offset: number }>) {
  if (!parts.length) throw new Error('Añade piezas antes de descargar.');
  const bounds = new Box3();
  const sources = parts.map(({ piece, offset }) => {
    const pose = new Matrix4().compose(
      new Vector3(piece.position[0] + offset, piece.position[1], piece.position[2]),
      new Quaternion().setFromEuler(new Euler(...piece.rotation)),
      new Vector3(...piece.scale),
    );
    const grid = piece.grid ?? standardGrid;
    const source = clayVolume(piece.clay ?? clayFrom(piece.shape), grid);
    const min = new Vector3(-.8, -.8, -.8), max = new Vector3(.8, .8, .8);
    if (piece.clay && !piece.grid) { min.fromArray(grid.origin); max.setScalar(-grid.origin[0]); }
    if (piece.grid) {
      const trim = new Box3();
      for (let y = 0; y < source.height; y++) for (let z = 0; z < source.depth; z++) for (let x = 0; x < source.width; x++) {
        if (source.cells[voxelIndex(source, x, y, z)]) trim.expandByPoint(min.set(x, y, z));
      }
      min.copy(trim.min).multiplyScalar(grid.pitch).add(new Vector3(...grid.origin));
      max.copy(trim.max).addScalar(1).multiplyScalar(grid.pitch).add(new Vector3(...grid.origin));
    }
    const partBounds = new Box3(min, max).applyMatrix4(pose);
    bounds.union(partBounds);
    return { grid, source, inverse: pose.invert(), partBounds };
  });
  const span = bounds.getSize(new Vector3());
  const pitch = Math.max(.075, Math.max(span.x, span.y, span.z) / 100);
  const dimensions = span.divideScalar(pitch).ceil().addScalar(1);
  const volume: Volume = { width: dimensions.x, height: dimensions.y, depth: dimensions.z,
    cells: new Uint8Array(dimensions.x * dimensions.y * dimensions.z) };
  const local = new Vector3();

  for (const { grid, source, inverse, partBounds } of sources) {
    const from = partBounds.min.clone().sub(bounds.min).divideScalar(pitch).floor();
    const to = partBounds.max.clone().sub(bounds.min).divideScalar(pitch).ceil().min(dimensions.clone().addScalar(-1));
    for (let y = from.y; y <= to.y; y++) {
      for (let z = from.z; z <= to.z; z++) {
        for (let x = from.x; x <= to.x; x++) {
          const index = voxelIndex(volume, x, y, z);
          if (volume.cells[index]) continue;
          local.set(x + .5, y + .5, z + .5).multiplyScalar(pitch).add(bounds.min).applyMatrix4(inverse);
          local.x -= grid.origin[0]; local.y -= grid.origin[1]; local.z -= grid.origin[2];
          local.divideScalar(grid.pitch).floor();
          if (local.x < 0 || local.x >= source.width || local.y < 0 || local.y >= source.height ||
              local.z < 0 || local.z >= source.depth) continue;
          volume.cells[index] = source.cells[voxelIndex(source, local.x, local.y, local.z)];
        }
      }
    }
  }
  const components = countComponents(volume);
  if (components !== 1) throw new Error('Acerca las esculturas hasta que se toquen y formen un solo cuerpo.');
  return { volume, surface: surfaceOf(volume), pitch, origin: bounds.min.toArray() as XYZ };
}
