import { voxelIndex, type Volume } from './geometry.ts';

export function mixPaint(a: Uint8ClampedArray, b: Uint8ClampedArray): Uint8ClampedArray {
  if (a.length !== b.length || a.length % 4) throw new RangeError('Los lienzos deben tener el mismo tamaño.');
  const result = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i += 4) {
    const alphaA = a[i + 3] / 255;
    const alphaB = b[i + 3] / 255;
    const weight = alphaA + alphaB;
    if (!weight) continue;
    for (let channel = 0; channel < 3; channel++) {
      result[i + channel] = (a[i + channel] * alphaA + b[i + channel] * alphaB) / weight;
    }
    result[i + 3] = (alphaA + alphaB - alphaA * alphaB) * 255;
  }
  return result;
}

export function reliefVolume(pixels: Uint8ClampedArray, width: number, depth: number): Volume {
  const height = 13;
  const volume: Volume = { width, height, depth, cells: new Uint8Array(width * height * depth) };
  for (let z = 0; z < depth; z++) {
    for (let x = 0; x < width; x++) {
      const i = (z * width + x) * 4;
      const alpha = pixels[i + 3] / 255;
      const lightness = (pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722) / 255;
      const elevation = 2 + Math.round(alpha * (3 + 8 * (1 - lightness)));
      for (let y = 0; y < elevation; y++) volume.cells[voxelIndex(volume, x, y, z)] = 1;
    }
  }
  return volume;
}
