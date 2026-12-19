import type { Surface } from './mesh.ts';

export function paintingRelief(pixels: Uint8ClampedArray, width: number, depth: number, heightScale=1,profile:"dark"|"light"|"flat"="dark"): Surface & { colors: number[] } {
  const positions: number[] = [], indices: number[] = [], colors: number[] = [];
  const base = [222,203,177];
  const size = 3 / Math.max(width - 1, depth - 1);
  for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++) {
    const i = (z * width + x) * 4;
    const alpha = pixels[i + 3] / 255;
    const brightness = (pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722) / 255;
    positions.push((x - (width - 1) / 2) * size, .12 + alpha * (.075 + (profile==="flat"?1:profile==="light"?brightness:1-brightness) * .245)*heightScale, (z - (depth - 1) / 2) * size);
    colors.push(...base.map((color, channel) => Math.round(color * (1 - alpha) + pixels[i + channel] * alpha)));
    if (x < width - 1 && z < depth - 1) {
      const a = z * width + x, b = a + 1, c = a + width, d = c + 1;
      indices.push(a,c,b,b,c,d);
    }
  }
  const rim = [
    ...Array.from({ length: width }, (_, x) => x),
    ...Array.from({ length: depth - 1 }, (_, z) => (z + 1) * width + width - 1),
    ...Array.from({ length: width - 1 }, (_, x) => (depth - 1) * width + width - 2 - x),
    ...Array.from({ length: depth - 2 }, (_, z) => (depth - 2 - z) * width),
  ];
  const bottom = positions.length / 3;
  for (const id of rim) {
    positions.push(positions[id * 3], 0, positions[id * 3 + 2]);
    colors.push(...base);
  }
  const center = positions.length / 3;
  positions.push(0,0,0);
  colors.push(...base);
  for (let i = 0; i < rim.length; i++) {
    const next = (i + 1) % rim.length;
    indices.push(rim[i], rim[next], bottom + i, rim[next], bottom + next, bottom + i, center, bottom + i, bottom + next);
  }
  return { positions, indices, colors };
}

