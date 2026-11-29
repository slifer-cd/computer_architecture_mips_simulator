// Expansion: between the parser and pass 1. Afterwards only real instructions are left (one
// machine word each), so pass 1, the encoder and the simulators never see a pseudo-instruction.
//
// - A pseudo-instruction becomes its real instructions (isa/pseudo.ts).
// - A nop (sll $zero, $zero, 0) goes after every jal, because jal saves PC + 8.
//
// The labels stay on the first new instruction; every new instruction keeps the source line it
// came from and gets `expandedFrom`. The parser has already checked the operands, so this stage
// can't fail.

import { findPseudo, type PseudoOperand } from "../isa/pseudo.ts";
import { REG } from "../isa/registers.ts";
import type { InstructionStatement, Operand, Statement } from "./types.ts";

export function expand(statements: Statement[]): Statement[] {
  const result: Statement[] = [];

  for (const statement of statements) {
    if (statement.kind !== "instruction") {
      result.push(statement);
      continue;
    }

    const pseudo = findPseudo(statement.mnemonic);
    if (pseudo) {
      // Pseudo operand name ("rs", "rt", "label") -> the operand the student wrote there
      const names = pseudo.operands.split(", ");
      const written = (name: PseudoOperand): Operand => {
        if (name === "$at") return { kind: "register", reg: REG.at };
        if (name === "$zero") return { kind: "register", reg: REG.zero };
        return statement.operands[names.indexOf(name)];
      };

      pseudo.expansion.forEach((real, k) => {
        result.push({
          kind: "instruction",
          line: statement.line,
          labels: k === 0 ? statement.labels : [],
          mnemonic: real.mnemonic,
          operands: real.operands.map(written),
          expandedFrom: statement.mnemonic,
        });
      });
      continue;
    }

    result.push(statement);
    if (statement.mnemonic === "jal") result.push(nopAfterJal(statement));
  }

  return result;
}

/** sll $zero, $zero, 0 (machine word 0x00000000), on the jal's line. */
function nopAfterJal(jal: InstructionStatement): InstructionStatement {
  return {
    kind: "instruction",
    line: jal.line,
    labels: [],
    mnemonic: "sll",
    operands: [
      { kind: "register", reg: REG.zero },
      { kind: "register", reg: REG.zero },
      { kind: "number", value: 0 },
    ],
    expandedFrom: "jal",
  };
}
