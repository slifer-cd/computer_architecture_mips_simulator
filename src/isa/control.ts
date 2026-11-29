// The control unit: the signals each instruction sets. Both simulators and the schematics read
// this table, so the drawing and the behaviour always agree.
//
// The textbook datapath (Patterson & Hennessy) has a 2-bit ALUOp plus a separate ALU control
// unit. That is not enough for this instruction set (andi, ori, slti, sll, lui, ...), so the
// control unit names the ALU operation directly.

/** The operation the ALU performs. A = R[rs], B = R[rt] or the extended immediate. */
export type AluOp =
  | "add" // A + B (also the address of loads and stores)
  | "sub" // A - B (beq / bne compare with it)
  | "and"
  | "or"
  | "nor"
  | "slt" // signed A < B ? 1 : 0
  | "sltu" // unsigned A < B ? 1 : 0
  | "sll" // B << shamt
  | "srl" // B >>> shamt
  | "lui"; // B << 16

export interface ControlSignals {
  /** Which register is written: rt (I-format), rd (R-format) or $ra (jal). */
  regDst: "rt" | "rd" | "ra";
  /** ALU input B: R[rt] or the extended immediate. */
  aluSrc: "reg" | "imm";
  /** How the 16-bit immediate is extended. */
  extOp: "sign" | "zero";
  aluOp: AluOp;
  memRead: boolean;
  memWrite: boolean;
  /** Size of the memory access; byte and half loads are zero-extended (lbu, lhu). */
  memSize: "word" | "half" | "byte";
  /** What is written to the register: ALU result, memory data, PC + 8 (jal) or sc's 1 / 0. */
  memToReg: "alu" | "mem" | "pc+8" | "sc";
  regWrite: boolean;
  /** Conditional branch: taken when the ALU result is zero (eq) or not zero (ne). */
  branch: "none" | "eq" | "ne";
  /** Jump: to the 26-bit target (j, jal) or to R[rs] (jr). */
  jump: "none" | "target" | "register";
  /** Load linked / store conditional (green sheet note 7). */
  atomic: "none" | "ll" | "sc";
}

/** Everything off: an instruction that changes nothing (sll $zero, $zero, 0 is nop anyway). */
const OFF: ControlSignals = {
  regDst: "rt",
  aluSrc: "reg",
  extOp: "sign",
  aluOp: "add",
  memRead: false,
  memWrite: false,
  memSize: "word",
  memToReg: "alu",
  regWrite: false,
  branch: "none",
  jump: "none",
  atomic: "none",
};

/** R-format ALU instruction: rd = rs op rt. */
const rType = (aluOp: AluOp): ControlSignals => ({ ...OFF, regDst: "rd", aluOp, regWrite: true });

/** I-format ALU instruction: rt = rs op imm. */
const iType = (aluOp: AluOp, extOp: "sign" | "zero"): ControlSignals => ({
  ...OFF,
  aluSrc: "imm",
  extOp,
  aluOp,
  regWrite: true,
});

/** Load: rt = M[rs + imm]. */
const load = (memSize: "word" | "half" | "byte"): ControlSignals => ({
  ...OFF,
  aluSrc: "imm",
  memRead: true,
  memSize,
  memToReg: "mem",
  regWrite: true,
});

/** Store: M[rs + imm] = rt. */
const store = (memSize: "word" | "half" | "byte"): ControlSignals => ({
  ...OFF,
  aluSrc: "imm",
  memWrite: true,
  memSize,
});

const CONTROL: Readonly<Record<string, ControlSignals>> = {
  add: rType("add"),
  addu: rType("add"),
  sub: rType("sub"),
  subu: rType("sub"),
  and: rType("and"),
  or: rType("or"),
  nor: rType("nor"),
  slt: rType("slt"),
  sltu: rType("sltu"),
  sll: rType("sll"),
  srl: rType("srl"),
  jr: { ...OFF, jump: "register" },

  addi: iType("add", "sign"),
  addiu: iType("add", "sign"),
  slti: iType("slt", "sign"),
  sltiu: iType("sltu", "sign"),
  andi: iType("and", "zero"),
  ori: iType("or", "zero"),
  lui: iType("lui", "zero"),

  beq: { ...OFF, aluOp: "sub", branch: "eq" },
  bne: { ...OFF, aluOp: "sub", branch: "ne" },

  lw: load("word"),
  lbu: load("byte"),
  lhu: load("half"),
  ll: { ...load("word"), atomic: "ll" },
  sw: store("word"),
  sb: store("byte"),
  sh: store("half"),
  sc: { ...store("word"), memToReg: "sc", regWrite: true, atomic: "sc" },

  j: { ...OFF, jump: "target" },
  jal: { ...OFF, regDst: "ra", memToReg: "pc+8", regWrite: true, jump: "target" },
};

/** The control signals of an instruction; `mnemonic` must be lowercase. */
export function controlFor(mnemonic: string): ControlSignals | undefined {
  return CONTROL[mnemonic];
}
