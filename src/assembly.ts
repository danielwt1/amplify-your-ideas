import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { countComponents, voxelIndex, type Volume } from './geometry.ts';
import { checkSurface, stlOf, surfaceOf } from './mesh.ts';
import { clayFrom, claySize, resolution, type Piece } from './sculpture.ts';

const half = claySize / 2;
const size = claySize / resolution;

export function exportAssembly(parts: Array<{ piece: Piece; offset: number }>, mm: number): ArrayBuffer {
  if (!parts.length) throw new Error('Añade piezas antes de descargar.');
  const bounds = new Box3();
  const sources = parts.map(({ piece, offset }) => {
    const pose = new Matrix4().compose(
      new Vector3(piece.position[0] + offset, piece.position[1], piece.position[2]),
      new Quaternion().setFromEuler(new Euler(...piece.rotation)),
      new Vector3(...piece.scale),
    );
    const outer = piece.clay ? half : .8;
    const partBounds = new Box3(new Vector3(-outer, -outer, -outer), new Vector3(outer, outer, outer)).applyMatrix4(pose);
    bounds.union(partBounds);
    return { cells: piece.clay ?? clayFrom(piece.shape), inverse: pose.invert(), partBounds };
  });
  const span = bounds.getSize(new Vector3());
  const pitch = Math.max(.075, Math.max(span.x, span.y, span.z) / 100);
  const dimensions = span.divideScalar(pitch).ceil().addScalar(1);
  const volume: Volume = { width: dimensions.x, height: dimensions.y, depth: dimensions.z,
    cells: new Uint8Array(dimensions.x * dimensions.y * dimensions.z) };
  const local = new Vector3();

  for (const { cells, inverse, partBounds } of sources) {
    const from = partBounds.min.clone().sub(bounds.min).divideScalar(pitch).floor();
    const to = partBounds.max.clone().sub(bounds.min).divideScalar(pitch).ceil().min(dimensions.clone().addScalar(-1));
    for (let y = from.y; y <= to.y; y++) {
      for (let z = from.z; z <= to.z; z++) {
        for (let x = from.x; x <= to.x; x++) {
          const index = voxelIndex(volume, x, y, z);
          if (volume.cells[index]) continue;
          local.set(x + .5, y + .5, z + .5).multiplyScalar(pitch).add(bounds.min).applyMatrix4(inverse);
          local.addScalar(half).divideScalar(size).floor();
          if (local.x < 0 || local.x >= resolution || local.y < 0 || local.y >= resolution || local.z < 0 || local.z >= resolution) continue;
          volume.cells[index] = cells[(local.y * resolution + local.z) * resolution + local.x];
        }
      }
    }
  }
  if (countComponents(volume) !== 1) throw new Error('Las piezas deben encajar formando un solo cuerpo. Acércalas o vuelve al taller para ajustar su posición.');
  const surface = surfaceOf(volume);
  if (!checkSurface(surface)) throw new Error('El encaje deja una unión demasiado estrecha para exportar. Haz que las piezas se solapen más.');
  return stlOf(surface, mm);
}
