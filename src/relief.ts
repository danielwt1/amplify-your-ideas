import { stlOf,type Surface } from './mesh.ts';
import { inspectPrint } from './print-check.ts';
import { mountViewer } from './viewer.ts';
import { paintingRelief } from './relief-mesh.ts';

export function createRelief(host: HTMLElement) {
  const viewer = mountViewer(host, () => {}, () => {});
  let last:Surface|undefined;
  return {
    exportSTL(){if(!last)throw Error('El relieve está vacío.');let top=0;for(let i=1;i<last.positions.length;i+=3)top=Math.max(top,last.positions[i]);const h=top*80/3;
      const report=inspectPrint(last,h);if(!report.ok)throw Error(report.errors.join(' '));return {bytes:stlOf(last,h),report};
    },
    frame: viewer.frame,
    zoom: viewer.zoom,
    update(painting: HTMLCanvasElement, frame: boolean, rounded: boolean,depth=1,profile:"dark"|"light"|"flat"="dark") {
      const sample = document.createElement('canvas');
      sample.width = sample.height = rounded ? 164 : 128;
      const context = sample.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('El navegador no puede leer la pintura.');
      context.imageSmoothingQuality = 'high';
      context.drawImage(painting, 0, 0, sample.width, sample.height);
      const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
      const surface = paintingRelief(pixels, sample.width, sample.height,depth,profile);
      last=surface;viewer.showSurface(surface, surface.colors, true);
      if (frame) viewer.frame();
    },
  };
}

