import { mountViewer } from './viewer.ts';
import { paintingRelief } from './relief-mesh.ts';

export function createRelief(host: HTMLElement) {
  const viewer = mountViewer(host, () => {}, () => {});
  return {
    frame: viewer.frame,
    zoom: viewer.zoom,
    update(painting: HTMLCanvasElement, frame: boolean, rounded: boolean) {
      const sample = document.createElement('canvas');
      sample.width = sample.height = rounded ? 164 : 128;
      const context = sample.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('El navegador no puede leer la pintura.');
      context.imageSmoothingQuality = 'high';
      context.drawImage(painting, 0, 0, sample.width, sample.height);
      const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
      const surface = paintingRelief(pixels, sample.width, sample.height);
      viewer.showSurface(surface, surface.colors, true);
      if (frame) viewer.frame();
    },
  };
}
