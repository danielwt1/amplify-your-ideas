import { MASK_SIZE, type Mask } from './geometry.ts';

type Point = Readonly<{ x: number; y: number }>;
type Brush = Readonly<{ color: string; width: number; eraser: boolean }>;
export type Stroke = Brush & { points: Point[] };

const CANVAS_SIZE = 512;

export class Painting {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly strokes: Stroke[] = [];
  private active: { pointer: number; stroke: Stroke } | null = null;

  constructor(canvas: HTMLCanvasElement, brush: () => Brush, onChange: () => void) {
    this.canvas = canvas;
    canvas.width = canvas.height = CANVAS_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D no está disponible.');
    this.context = context;

    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.active) return;
      const point = this.toCanvas(event);
      const stroke: Stroke = { ...brush(), points: [point] };
      canvas.setPointerCapture(event.pointerId);
      this.active = { pointer: event.pointerId, stroke };
      this.mark(stroke, point, point);
    });
    canvas.addEventListener('pointermove', event => {
      if (this.active?.pointer !== event.pointerId) return;
      const { stroke } = this.active;
      const events = event.getCoalescedEvents?.() ?? [];
      for (const sample of events.length ? events : [event]) {
        const point = this.toCanvas(sample);
        this.mark(stroke, stroke.points[stroke.points.length - 1], point);
        stroke.points.push(point);
      }
    });
    const finish = (event: PointerEvent) => {
      if (this.active?.pointer !== event.pointerId) return;
      this.strokes.push(this.active.stroke);
      this.active = null;
      onChange();
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('lostpointercapture', finish);
  }

  addStroke(points: Point[], brush: Brush): void {
    const stroke = { ...brush, points: points.map(({ x, y }) => ({ x: x * CANVAS_SIZE, y: y * CANVAS_SIZE })) };
    this.strokes.push(stroke);
    this.drawStroke(stroke);
  }

  undo(): void {
    if (this.active || !this.strokes.pop()) return;
    this.redraw();
  }

  exportStrokes(): readonly Stroke[] {
    return this.strokes;
  }

  restore(strokes: Stroke[]): void {
    for (const stroke of strokes) this.strokes.push(stroke);
    this.redraw();
  }

  private redraw(): void {
    this.context.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    for (const stroke of this.strokes) this.drawStroke(stroke);
  }

  private drawStroke(stroke: Stroke): void {
    this.mark(stroke, stroke.points[0], stroke.points[0]);
    for (let i = 1; i < stroke.points.length; i++) this.mark(stroke, stroke.points[i - 1], stroke.points[i]);
  }

  snapshot(): Mask {
    const raster = document.createElement('canvas');
    raster.width = raster.height = MASK_SIZE;
    const context = raster.getContext('2d');
    if (!context) throw new Error('Canvas 2D no está disponible.');
    context.drawImage(this.canvas, 0, 0, MASK_SIZE, MASK_SIZE);
    const pixels = context.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
    const cells = Uint8Array.from({ length: MASK_SIZE * MASK_SIZE }, (_, i) => Number(pixels[i * 4 + 3] >= 96));
    return { width: MASK_SIZE, height: MASK_SIZE, cells };
  }

  private toCanvas(event: PointerEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - box.left) * CANVAS_SIZE / box.width,
      y: (event.clientY - box.top) * CANVAS_SIZE / box.height,
    };
  }

  private mark(brush: Brush, from: Point, to: Point): void {
    const ctx = this.context;
    ctx.globalCompositeOperation = brush.eraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = brush.color;
    ctx.lineWidth = brush.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (from.x === to.x && from.y === to.y) {
      ctx.arc(from.x, from.y, brush.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }
}
