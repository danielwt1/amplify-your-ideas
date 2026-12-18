import { mountViewer } from './viewer.ts';
import { reliefVolume } from './composition.ts';
import { surfaceOf, roundSurface } from './mesh.ts';

export function createRelief(host: HTMLElement) {
  const viewer = mountViewer(host, () => {}, () => {});
  return {
    update(painting: HTMLCanvasElement, frame: boolean, rounded: boolean) {
      const sample = document.createElement('canvas');
      sample.width = sample.height = 56;
      const context = sample.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('El navegador no puede leer la pintura.');
      context.drawImage(painting, 0, 0, sample.width, sample.height);
      const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
      const lattice = surfaceOf(reliefVolume(pixels, sample.width, sample.height));
      const surface = rounded ? roundSurface(lattice) : lattice;
      const colors: number[] = [];
      const pitch = 3 / sample.width;
      for (let i = 0; i < surface.positions.length; i += 3) {
        const x = surface.positions[i];
        const y = surface.positions[i + 1];
        const z = surface.positions[i + 2];
        const px = Math.min(lattice.positions[i], sample.width - 1);
        const pz = Math.min(lattice.positions[i + 2], sample.height - 1);
        const pixel = (pz * sample.width + px) * 4;
        const alpha = lattice.positions[i + 1] > 2 ? pixels[pixel + 3] / 255 : 0;
        for (const [channel, base] of [222, 203, 177].entries()) {
          colors.push(Math.round(base * (1 - alpha) + pixels[pixel + channel] * alpha));
        }
        surface.positions[i] = (x - sample.width / 2) * pitch;
        surface.positions[i + 1] = y * pitch;
        surface.positions[i + 2] = (z - sample.height / 2) * pitch;
      }
      viewer.showSurface(surface, colors, rounded);
      if (frame) viewer.frame();
    },
  };
}
