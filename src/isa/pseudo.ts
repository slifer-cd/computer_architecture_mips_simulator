// Pseudo-instructions (MIPS_Green_Sheet.pdf, page 1, "Pseudoinstruction set"): blt, bgt, ble,
// bge. Each one expands to real instructions from instructions.ts and uses $at.

import type { OperandShape } from "./instructions.ts";

/** Where an operand of an expanded instruction comes from: a pseudo operand or a fixed register. */
export type PseudoOperand = "rs" | "rt" | "label" | "$at" | "$zero";

export interface PseudoDef {
  mnemonic: string;
  /** How the pseudo-instruction is written, with the same shapes as instructions.ts. */
  operands: OperandShape;
  /** The real instructions, in order. Pass 1 takes the size from its length. */
  expansion: readonly { mnemonic: string; operands: readonly PseudoOperand[] }[];
}

export const PSEUDO_INSTRUCTIONS: readonly PseudoDef[] = [
  // if (R[rs] < R[rt]) goto label
  {
    mnemonic: "blt",
    operands: "rs, rt, label",
    expansion: [
      { mnemonic: "slt", operands: ["$at", "rs", "rt"] },
      { mnemonic: "bne", operands: ["$at", "$zero", "label"] },
    ],
  },
  // if (R[rs] > R[rt]) goto label, i.e. R[rt] < R[rs]
  {
    mnemonic: "bgt",
    operands: "rs, rt, label",
    expansion: [
      { mnemonic: "slt", operands: ["$at", "rt", "rs"] },
      { mnemonic: "bne", operands: ["$at", "$zero", "label"] },
    ],
  },
  // if (R[rs] <= R[rt]) goto label, i.e. not (R[rt] < R[rs])
  {
    mnemonic: "ble",
    operands: "rs, rt, label",
    expansion: [
      { mnemonic: "slt", operands: ["$at", "rt", "rs"] },
      { mnemonic: "beq", operands: ["$at", "$zero", "label"] },
    ],
  },
  // if (R[rs] >= R[rt]) goto label, i.e. not (R[rs] < R[rt])
  {
    mnemonic: "bge",
    operands: "rs, rt, label",
    expansion: [
      { mnemonic: "slt", operands: ["$at", "rs", "rt"] },
      { mnemonic: "beq", operands: ["$at", "$zero", "label"] },
    ],
  },
];

const byMnemonic = new Map(PSEUDO_INSTRUCTIONS.map((def) => [def.mnemonic, def]));

/** For the assembler: `mnemonic` must be lowercase. */
export function findPseudo(mnemonic: string): PseudoDef | undefined {
  return byMnemonic.get(mnemonic);
}
