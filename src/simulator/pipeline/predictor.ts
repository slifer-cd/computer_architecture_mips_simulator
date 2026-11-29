// Branch prediction for beq / bne, with the branch target buffer (BTB). Jumps don't use it:
// they are always resolved in ID.
//
// In IF the instruction isn't decoded yet, so IF can only know "this is a branch, and it goes
// there" from the BTB:
// - none / not-taken: the BTB isn't used; IF always fetches PC + 4.
// - taken:            BTB hit -> fetch the stored target.
// - 1-bit:            BTB hit -> taken if the bit is 1 (what the branch did last time).
// - 2-bit:            BTB hit -> taken if the counter is 2 or 3 (needs two misses in a row to
//                     change its mind).
// A BTB miss always means: fetch PC + 4.
//
// When the branch is resolved, `updateBtb` writes its entry (target and outcome). A branch whose
// slot holds another branch replaces it (direct-mapped).

import type { BtbEntry, PredictionKind } from "./types.ts";
import { BTB_SIZE } from "./types.ts";

export interface Prediction {
  /** The BTB had an entry for this PC (always false when the BTB isn't used). */
  hit: boolean;
  taken: boolean;
  /** The predicted target when `taken`. */
  target: number | null;
}

/** An empty BTB. */
export function createBtb(): BtbEntry[] {
  return Array.from({ length: BTB_SIZE }, () => ({ valid: false, pc: 0, target: 0, counter: 0 }));
}

/** The BTB entry a PC maps to. */
export function btbIndex(pc: number): number {
  return (pc >>> 2) % BTB_SIZE;
}

/** True when the prediction kind uses the BTB. */
export function usesBtb(kind: PredictionKind): boolean {
  return kind === "taken" || kind === "1-bit" || kind === "2-bit";
}

/** The prediction in IF for the instruction at `pc`. */
export function predict(btb: BtbEntry[], pc: number, kind: PredictionKind): Prediction {
  if (!usesBtb(kind)) return { hit: false, taken: false, target: null };

  const entry = btb[btbIndex(pc)];
  if (!entry.valid || entry.pc !== pc) return { hit: false, taken: false, target: null };

  const taken = kind === "taken" || (kind === "1-bit" ? entry.counter === 1 : entry.counter >= 2);
  return { hit: true, taken, target: taken ? entry.target : null };
}

/** Records the outcome of the branch at `pc` (call when it is resolved). */
export function updateBtb(
  btb: BtbEntry[],
  pc: number,
  target: number,
  taken: boolean,
  kind: PredictionKind,
) {
  if (!usesBtb(kind)) return;

  const entry = btb[btbIndex(pc)];
  const isNew = !entry.valid || entry.pc !== pc;

  let counter = 0; // static taken: no history
  if (kind === "1-bit") {
    counter = taken ? 1 : 0;
  } else if (kind === "2-bit" && isNew) {
    counter = taken ? 2 : 1; // a new entry starts weakly in the direction just seen
  } else if (kind === "2-bit") {
    counter = taken ? Math.min(3, entry.counter + 1) : Math.max(0, entry.counter - 1);
  }

  btb[btbIndex(pc)] = { valid: true, pc, target, counter };
}

/** Text for the UI: what an entry's counter means. */
export function counterMeaning(counter: number, kind: PredictionKind): string {
  if (kind === "1-bit") return counter === 1 ? "taken" : "not taken";
  if (kind === "2-bit") {
    return (
      ["strongly not taken", "weakly not taken", "weakly taken", "strongly taken"][counter] ?? ""
    );
  }
  return kind === "taken" ? "taken" : "";
}
