// The core instruction set from MIPS_Green_Sheet.pdf, page 1, left column (31 instructions).

export type Format = "R" | "I" | "J";

/** How the operands are written in assembly. */
export type OperandShape =
  | "rd, rs, rt" // add, sub, and, ...
  | "rd, rt, shamt" // sll, srl
  | "rs" // jr
  | "rt, rs, imm" // addi, andi, slti, ...
  | "rt, imm" // lui
  | "rs, rt, label" // beq, bne
  | "rt, imm(rs)" // loads and stores
  | "label"; // j, jal

/** How the 16-bit immediate is extended (green sheet notes 2 and 3). */
export type ImmKind = "sign" | "zero" | "none";

export interface InstructionDef {
  mnemonic: string;
  format: Format;
  /** Bits 31:26. */
  opcode: number;
  /** Bits 5:0, R-format only. */
  funct?: number;
  operands: OperandShape;
  imm: ImmKind;
}

export const INSTRUCTIONS: readonly InstructionDef[] = [
  // R-format: opcode 0, the funct field picks the operation
  { mnemonic: "add", format: "R", opcode: 0x00, funct: 0x20, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "addu", format: "R", opcode: 0x00, funct: 0x21, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "sub", format: "R", opcode: 0x00, funct: 0x22, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "subu", format: "R", opcode: 0x00, funct: 0x23, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "and", format: "R", opcode: 0x00, funct: 0x24, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "or", format: "R", opcode: 0x00, funct: 0x25, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "nor", format: "R", opcode: 0x00, funct: 0x27, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "slt", format: "R", opcode: 0x00, funct: 0x2a, operands: "rd, rs, rt", imm: "none" },
  { mnemonic: "sltu", format: "R", opcode: 0x00, funct: 0x2b, operands: "rd, rs, rt", imm: "none" },
  {
    mnemonic: "sll",
    format: "R",
    opcode: 0x00,
    funct: 0x00,
    operands: "rd, rt, shamt",
    imm: "none",
  },
  {
    mnemonic: "srl",
    format: "R",
    opcode: 0x00,
    funct: 0x02,
    operands: "rd, rt, shamt",
    imm: "none",
  },
  { mnemonic: "jr", format: "R", opcode: 0x00, funct: 0x08, operands: "rs", imm: "none" },

  // I-format: arithmetic / logic with an immediate
  { mnemonic: "addi", format: "I", opcode: 0x08, operands: "rt, rs, imm", imm: "sign" },
  { mnemonic: "addiu", format: "I", opcode: 0x09, operands: "rt, rs, imm", imm: "sign" },
  { mnemonic: "slti", format: "I", opcode: 0x0a, operands: "rt, rs, imm", imm: "sign" },
  // Sign-extended, then compared as unsigned (notes 2 and 6)
  { mnemonic: "sltiu", format: "I", opcode: 0x0b, operands: "rt, rs, imm", imm: "sign" },
  { mnemonic: "andi", format: "I", opcode: 0x0c, operands: "rt, rs, imm", imm: "zero" },
  { mnemonic: "ori", format: "I", opcode: 0x0d, operands: "rt, rs, imm", imm: "zero" },
  // The immediate goes to the upper 16 bits
  { mnemonic: "lui", format: "I", opcode: 0x0f, operands: "rt, imm", imm: "none" },

  // I-format: branches (the immediate is a word offset from PC + 4)
  { mnemonic: "beq", format: "I", opcode: 0x04, operands: "rs, rt, label", imm: "sign" },
  { mnemonic: "bne", format: "I", opcode: 0x05, operands: "rs, rt, label", imm: "sign" },

  // I-format: loads and stores (address = R[rs] + SignExtImm)
  { mnemonic: "lw", format: "I", opcode: 0x23, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "lbu", format: "I", opcode: 0x24, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "lhu", format: "I", opcode: 0x25, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "ll", format: "I", opcode: 0x30, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "sw", format: "I", opcode: 0x2b, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "sb", format: "I", opcode: 0x28, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "sh", format: "I", opcode: 0x29, operands: "rt, imm(rs)", imm: "sign" },
  { mnemonic: "sc", format: "I", opcode: 0x38, operands: "rt, imm(rs)", imm: "sign" },

  // J-format: 26-bit word address, the top 4 bits come from PC + 4
  { mnemonic: "j", format: "J", opcode: 0x02, operands: "label", imm: "none" },
  { mnemonic: "jal", format: "J", opcode: 0x03, operands: "label", imm: "none" },
];

const byMnemonic = new Map(INSTRUCTIONS.map((def) => [def.mnemonic, def]));

/** For the assembler: `mnemonic` must be lowercase. */
export function findByMnemonic(mnemonic: string): InstructionDef | undefined {
  return byMnemonic.get(mnemonic);
}

/** Key for decoding: the funct only matters when the opcode is 0 (R-format). */
function decodeKey(opcode: number, funct: number): number {
  return opcode === 0 ? funct : 0x40 + opcode;
}

const byCode = new Map(INSTRUCTIONS.map((def) => [decodeKey(def.opcode, def.funct ?? 0), def]));

/** For decoding a machine word; undefined for an invalid instruction. */
export function findByCode(opcode: number, funct: number): InstructionDef | undefined {
  return byCode.get(decodeKey(opcode, funct));
}
