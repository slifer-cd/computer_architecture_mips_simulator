// The ALU, shared by both simulators. Inputs and result are unsigned 32-bit numbers.
//
//   A = R[rs]
//   B = R[rt] or the extended immediate (ALUSrc)
//
// `overflow` is signed overflow of add / sub. It does not stop the run (add, addi and sub wrap
// around like addu); the UI can show it.

import type { AluOp } from "../isa/control.ts";

export interface AluResult {
  result: number;
  /** result == 0: beq / bne use it. */
  zero: boolean;
  /** Signed overflow (add and sub only). */
  overflow: boolean;
}

export function alu(op: AluOp, a: number, b: number, shamt: number): AluResult {
  let result: number;
  let overflow = false;

  switch (op) {
    case "add": {
      const sum = (a | 0) + (b | 0);
      overflow = sum > 0x7fff_ffff || sum < -0x8000_0000;
      result = sum >>> 0;
      break;
    }
    case "sub": {
      const difference = (a | 0) - (b | 0);
      overflow = difference > 0x7fff_ffff || difference < -0x8000_0000;
      result = difference >>> 0;
      break;
    }
    case "and":
      result = (a & b) >>> 0;
      break;
    case "or":
      result = (a | b) >>> 0;
      break;
    case "nor":
      result = ~(a | b) >>> 0;
      break;
    case "slt":
      result = (a | 0) < (b | 0) ? 1 : 0;
      break;
    case "sltu":
      result = a >>> 0 < b >>> 0 ? 1 : 0;
      break;
    case "sll":
      result = (b << shamt) >>> 0;
      break;
    case "srl":
      result = b >>> shamt;
      break;
    case "lui":
      result = (b << 16) >>> 0;
      break;
  }

  return { result, zero: result === 0, overflow };
}
