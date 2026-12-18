import { MASK_SIZE, type Mask } from './geometry.ts';
import { colorAt, fillRegion } from './paint-fill.ts';

type Point = Readonly<{ x: number; y: number }>;
const shapeTools = ['line', 'rectangle', 'ellipse', 'triangle'] as const;
export type PaintTool = 'brush' | 'eraser' | 'fill' | 'sample' | (typeof shapeTools)[number];
type Brush = Readonly<{ color: string; width: number; eraser: boolean; tool?: Exclude<PaintTool, 'sample'>; solid?: boolean }>;
type PaintControls = Omit<Brush, 'tool'> & { tool: PaintTool };
export type Stroke = Brush & { points: Point[] };

const CANVAS_SIZE = 512;

export class Painting {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly strokes: Stroke[] = [];
  private readonly undone: Stroke[] = [];
  private active: { pointer: number; stroke: Stroke; before?: ImageData } | null = null;

  constructor(canvas: HTMLCanvasElement, brush: () => PaintControls, onChange: () => void, onSample: (color: string) => void) {
    this.canvas = canvas;
    canvas.width = canvas.height = CANVAS_SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas 2D no está disponible.');
    this.context = context;

    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.active) return;
      const point = this.toCanvas(event);
      const settings = brush();
      if (settings.tool === 'sample') {
        const pixel = this.context.getImageData(this.pixel(point.x), this.pixel(point.y), 1, 1);
        const color = colorAt(pixel.data, 1, 0, 0);
        if (color) onSample(color);
        return;
      }
      const stroke: Stroke = { ...settings, tool: settings.tool, points: [point] };
      if (stroke.tool === 'fill') {
        if (this.fill(stroke)) {
          this.commit(stroke);
          onChange();
        }
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      const before = this.isShape(stroke) ? this.context.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE) : undefined;
      this.active = { pointer: event.pointerId, stroke, before };
      if (!before) this.mark(stroke, point, point);
    });
    canvas.addEventListener('pointermove', event => {
      if (this.active?.pointer !== event.pointerId) return;
      const { stroke, before } = this.active;
      if (before) {
        stroke.points[1] = this.toCanvas(event, event.shiftKey ? stroke.points[0] : undefined, stroke.tool);
        this.context.putImageData(before, 0, 0);
        this.drawStroke(stroke);
        return;
      }
      const events = event.getCoalescedEvents?.() ?? [];
      for (const sample of events.length ? events : [event]) {
        const point = this.toCanvas(sample);
        this.mark(stroke, stroke.points[stroke.points.length - 1], point);
        stroke.points.push(point);
      }
    });
    const finish = (event: PointerEvent) => {
      if (this.active?.pointer !== event.pointerId) return;
      const { stroke, before } = this.active;
      this.active = null;
      if (before) {
        this.context.putImageData(before, 0, 0);
        if (event.type !== 'pointerup') return;
        stroke.points[1] = this.toCanvas(event, event.shiftKey ? stroke.points[0] : undefined, stroke.tool);
        this.drawStroke(stroke);
      }
      this.commit(stroke);
      onChange();
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('lostpointercapture', finish);
  }

  addStroke(points: Point[], brush: Brush): void {
    const stroke = { ...brush, points: points.map(({ x, y }) => ({ x: x * CANVAS_SIZE, y: y * CANVAS_SIZE })) };
    this.commit(stroke);
    this.drawStroke(stroke);
  }

  undo(): void {
    if (this.active) return;
    const stroke = this.strokes.pop();
    if (!stroke) return;
    this.undone.push(stroke);
    this.redraw();
  }

  redo(): void {
    if (this.active) return;
    const stroke = this.undone.pop();
    if (!stroke) return;
    this.strokes.push(stroke);
    this.drawStroke(stroke);
  }

  private commit(stroke: Stroke): void {
    this.strokes.push(stroke);
    this.undone.length = 0;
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
    if (stroke.tool === 'fill') { this.fill(stroke); return; }
    if (this.isShape(stroke)) { this.drawShape(stroke); return; }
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

  private pixel(value: number): number {
    return Math.min(CANVAS_SIZE - 1, Math.max(0, Math.floor(value)));
  }

  private fill(stroke: Stroke): boolean {
    const image = this.context.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    const { x, y } = stroke.points[0];
    const changed = fillRegion(image.data, CANVAS_SIZE, CANVAS_SIZE, this.pixel(x), this.pixel(y), stroke.color);
    if (changed) this.context.putImageData(image, 0, 0);
    return changed;
  }

  private isShape(stroke: Stroke): boolean {
    return shapeTools.some(tool => stroke.tool === tool);
  }

  private drawShape(stroke: Stroke): void {
    const [start, end] = stroke.points;
    if (!end) return;
    const { x, y } = start;
    const dx = end.x - x, dy = end.y - y;
    if (Math.hypot(dx, dy) < 1) return;
    const ctx = this.context;
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    switch (stroke.tool) {
      case 'line':
        ctx.moveTo(x, y);
        ctx.lineTo(end.x, end.y);
        break;
      case 'rectangle': ctx.rect(x, y, dx, dy); break;
      case 'ellipse':
        ctx.ellipse(x + dx / 2, y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, Math.PI * 2);
        break;
      case 'triangle':
        ctx.moveTo(x + dx / 2, y);
        ctx.lineTo(end.x, end.y);
        ctx.lineTo(x, end.y);
        ctx.closePath();
        break;
    }
    if (stroke.solid && stroke.tool !== 'line') ctx.fill();
    else ctx.stroke();
  }

  private toCanvas(event: PointerEvent, from?: Point, tool?: Brush['tool']): Point {
    const box = this.canvas.getBoundingClientRect();
    const point = { x: (event.clientX - box.left) * CANVAS_SIZE / box.width,
      y: (event.clientY - box.top) * CANVAS_SIZE / box.height };
    if (!from) return point;
    const dx = point.x - from.x, dy = point.y - from.y;
    if (tool === 'line') {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const distance = Math.hypot(dx, dy);
      return { x: from.x + distance * Math.cos(angle), y: from.y + distance * Math.sin(angle) };
    }
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: from.x + size * (dx < 0 ? -1 : 1), y: from.y + size * (dy < 0 ? -1 : 1) };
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
