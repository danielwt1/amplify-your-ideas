export function colorAt(pixels: Uint8ClampedArray, width: number, x: number, y: number): string | null {
  const index = (y * width + x) * 4;
  if (!pixels[index + 3]) return null;
  return '#' + Array.from(pixels.subarray(index, index + 3), channel => channel.toString(16).padStart(2, '0')).join('');
}

export function fillRegion(pixels: Uint8ClampedArray, width: number, height: number, x: number, y: number, color: string, tolerance = 32, opacity = 1): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const start = y * width + x;
  const target = pixels.slice(start * 4, start * 4 + 4);
  const ink = [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16));
  ink.push(255);
  if (opacity <= 0 || target.every((channel, i) => channel === ink[i])) return false;

  const queue = new Uint32Array(width * height);
  const visited = new Uint8Array(queue.length);
  let count = 0;
  function visit(index: number) {
    if (visited[index]) return;
    visited[index] = 1;
    const offset = index * 4;
    if (target.some((channel, i) => Math.abs(channel - pixels[offset + i]) > tolerance)) return;
    queue[count++] = index;
  }
  visit(start);
  for (let cursor = 0; cursor < count; cursor++) {
    const index = queue[cursor];
    const column = index % width;
    const offset = index * 4;
    const alpha = opacity + pixels[offset + 3] / 255 * (1 - opacity);
    if (alpha > 0) {
      for (let c = 0; c < 3; c++) pixels[offset + c] = (ink[c] * opacity + pixels[offset + c] * pixels[offset + 3] / 255 * (1 - opacity)) / alpha;
      pixels[offset + 3] = alpha * 255;
    }
    if (column) visit(index - 1);
    if (column < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < width * (height - 1)) visit(index + width);
  }
  return count > 0;
}
