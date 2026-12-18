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

export function softenPaintEdges(pixels: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const smoothed = new Uint8ClampedArray(pixels);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = (y * width + x) * 4;
      const alpha = pixels[index + 3];
      const left = index - 4;
      const right = index + 4;
      const above = index - width * 4;
      const below = index + width * 4;
      const neighbors = [left, right, above, below];
      if (neighbors.every(offset => pixels[offset + 3] === alpha)) continue;
      let coverage = alpha * 12;
      const color = [0, 1, 2].map(channel => pixels[index + channel] * coverage);
      for (const offset of neighbors) {
        const weight = pixels[offset + 3];
        coverage += weight;
        for (let channel = 0; channel < 3; channel++) color[channel] += pixels[offset + channel] * weight;
      }
      if (!coverage) continue;
      smoothed[index + 3] = coverage / 16;
      for (let channel = 0; channel < 3; channel++) smoothed[index + channel] = color[channel] / coverage;
    }
  }
  return smoothed;
}
