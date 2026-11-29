// Step Back: a ring buffer of copies of the state. The UI calls `record(state)` before every
// step; `back()` returns the state before the last recorded step. When the buffer is full the
// oldest copy is dropped, so memory use stays bounded.
//
// Works for both simulators, since the pipeline's state extends MachineState.

import { copyState, type MachineState } from "./state.ts";

export class History<T extends MachineState> {
  private slots: (T | undefined)[];
  /** Index of the oldest entry. */
  private start: number;
  private count: number;

  /** `capacity`: how many steps back are possible. */
  constructor(capacity = 1000) {
    this.slots = new Array<T | undefined>(capacity);
    this.start = 0;
    this.count = 0;
  }

  /** How many steps back are possible now. */
  get size(): number {
    return this.count;
  }

  /** Saves a copy of `state` (call it before a step). */
  record(state: T) {
    const capacity = this.slots.length;
    const index = (this.start + this.count) % capacity;
    this.slots[index] = copyState(state);
    if (this.count < capacity) this.count++;
    else this.start = (this.start + 1) % capacity; // full: the oldest entry was overwritten
  }

  /** Removes the last `steps` entries and returns the oldest of them: the state `steps` steps
   *  ago. Undefined if there is nothing to go back to. Goes back as far as it can. */
  back(steps = 1): T | undefined {
    if (this.count === 0) return undefined;
    const n = Math.min(steps, this.count);
    this.count -= n;
    const index = (this.start + this.count) % this.slots.length;
    const state = this.slots[index];
    // Free the removed slots
    for (let k = 0; k < n; k++) this.slots[(index + k) % this.slots.length] = undefined;
    return state;
  }

  /** Forgets everything (after Reset or a new Assemble). */
  clear() {
    this.slots.fill(undefined);
    this.start = 0;
    this.count = 0;
  }
}
