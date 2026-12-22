export type WorkshopSnapshot = { encoded: string; selected: string[] };

/** History frames own immutable serialized geometry. Selection is UI state attached to a frame. */
export class WorkshopHistory {
  private frames: WorkshopSnapshot[];
  private index = 0;
  private readonly maxFrames:number;
  private readonly maxCharacters:number;
  constructor(initial: WorkshopSnapshot, maxFrames = 31, maxCharacters = 16_000_000) {
    this.maxFrames=maxFrames;
    this.maxCharacters=maxCharacters;
    this.frames = [{ encoded: initial.encoded, selected: [...initial.selected] }];
  }
  get current(): WorkshopSnapshot { return this.frames[this.index]; }
  get canUndo(): boolean { return this.index > 0; }
  get canRedo(): boolean { return this.index < this.frames.length - 1; }
  setSelection(selected: string[]) { this.current.selected = [...selected]; }
  record(snapshot: WorkshopSnapshot): boolean {
    if (this.current.encoded === snapshot.encoded) {
      this.setSelection(snapshot.selected);
      return false;
    }
    this.frames.splice(this.index + 1);
    this.frames.push({ encoded: snapshot.encoded, selected: [...snapshot.selected] });
    this.index = this.frames.length - 1;
    let characters = this.frames.reduce((total, frame) => total + frame.encoded.length, 0);
    while (this.frames.length > 2 && (this.frames.length > this.maxFrames || characters > this.maxCharacters)) {
      characters -= this.frames.shift()!.encoded.length;
      this.index--;
    }
    return true;
  }
  undo(): WorkshopSnapshot | undefined { if (this.canUndo) { this.index--; return this.current; } }
  redo(): WorkshopSnapshot | undefined { if (this.canRedo) { this.index++; return this.current; } }
}

