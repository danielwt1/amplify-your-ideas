import {RoomError, type Room} from './room.ts';

/** Atomic persistence port. Implement with conditional write on room.revision
 * and a strongly consistent read in the backend. Never grant clients write
 * access to the raw aggregate. */
export interface RoomRepository {
  read(roomId: string): Promise<Room | undefined>;
  compareAndSwap(roomId: string, expectedRevision: number, next: Room): Promise<boolean>;
}

/** Re-evaluate against the latest state after a concurrent write. Transitions
 * are pure and must not perform uploads or publish events inside the callback. */
export async function mutateRoom(repository: RoomRepository, roomId: string,
  transition: (current: Room) => Room, maxAttempts = 8): Promise<Room> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const current = await repository.read(roomId);
    if (!current) throw new RoomError('forbidden','Sala inexistente o inaccesible.');
    const next = transition(current);
    if (next === current) return current;
    if (next.id !== current.id || next.revision !== current.revision + 1)
      throw new RoomError('invalid','Transición de sala inválida.');
    if (await repository.compareAndSwap(roomId,current.revision,next)) return next;
  }
  throw new RoomError('conflict','La sala cambió. Vuelve a intentar.');
}
