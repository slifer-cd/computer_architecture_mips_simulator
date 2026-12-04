// The assembler: machine words for every instruction, pseudo-instructions, data directives,
// labels, and error reporting. The expected words were worked out by hand from the green sheet
// formats (MIPS_Green_Sheet.pdf), not taken from the assembler's own output:
//   R: opcode(6) rs(5) rt(5) rd(5) shamt(5) funct(6)
//   I: opcode(6) rs(5) rt(5) immediate(16)
//   J: opcode(6) address(26)
// Registers used: $at = 1, $t0 = 8, $t1 = 9, $t2 = 10, $sp = 29, $ra = 31.

import { describe, expect, it } from "vite-plus/test";
import { assemble } from "./assembler.ts";

/** Assembles `source`, expects no errors, returns the text words. */
function words(source: string): number[] {
  const result = assemble(source);
  expect(result.messages.filter((m) => m.severity === "error")).toEqual([]);
  return [...result.text];
}

/** One instruction at address 0 → its word. */
const encode = (line: string) => words(line)[0];

/** Lines that have an error, in order. */
const errorLines = (source: string) =>
  assemble(source)
    .messages.filter((m) => m.severity === "error")
    .map((m) => m.line);

describe("encoding", () => {
  it.each([
    // R-format: rs = $t1, rt = $t2, rd = $t0
    ["add  $t0, $t1, $t2", 0x012a4020],
    ["addu $t0, $t1, $t2", 0x012a4021],
    ["sub  $t0, $t1, $t2", 0x012a4022],
    ["subu $t0, $t1, $t2", 0x012a4023],
    ["and  $t0, $t1, $t2", 0x012a4024],
    ["or   $t0, $t1, $t2", 0x012a4025],
    ["nor  $t0, $t1, $t2", 0x012a4027],
    ["slt  $t0, $t1, $t2", 0x012a402a],
    ["sltu $t0, $t1, $t2", 0x012a402b],
    // Shifts: rt = $t1, rd = $t0, shamt = 4
    ["sll $t0, $t1, 4", 0x00094100],
    ["srl $t0, $t1, 4", 0x00094102],
    ["jr  $ra", 0x03e00008],
    // I-format arithmetic: rs = $t1, rt = $t0
    ["addi  $t0, $t1, -1", 0x2128ffff],
    ["addiu $t0, $t1, -1", 0x2528ffff],
    ["slti  $t0, $t1, -1", 0x2928ffff],
    ["sltiu $t0, $t1, -1", 0x2d28ffff],
    ["andi  $t0, $t1, 0xff00", 0x3128ff00],
    ["ori   $t0, $t1, 0xff00", 0x3528ff00],
    ["lui   $t0, 0x1234", 0x3c081234],
    // Loads / stores: base = $sp, rt = $t0, offset 4
    ["lw  $t0, 4($sp)", 0x8fa80004],
    ["lbu $t0, 4($sp)", 0x93a80004],
    ["lhu $t0, 4($sp)", 0x97a80004],
    ["ll  $t0, 4($sp)", 0xc3a80004],
    ["sw  $t0, 4($sp)", 0xafa80004],
    ["sb  $t0, 4($sp)", 0xa3a80004],
    ["sh  $t0, 4($sp)", 0xa7a80004],
    ["sc  $t0, 4($sp)", 0xe3a80004],
    ["lw  $t0, -4($sp)", 0x8fa8fffc],
    ["lw  $t0, ($sp)", 0x8fa80000],
    // Branches to themselves: offset (0 - (0 + 4)) / 4 = -1
    ["x: beq $t0, $t1, x", 0x1109ffff],
    ["x: bne $t0, $t1, x", 0x1509ffff],
    // Jumps to address 0
    ["x: j x", 0x08000000],
  ])("%s", (line, expected) => {
    expect(encode(line)).toBe(expected);
  });

  it("branch forward: offset in words from PC + 4", () => {
    expect(words("beq $t0, $t1, y\nadd $t0, $t1, $t2\ny: add $t0, $t1, $t2")[0]).toBe(0x11090001);
  });

  it("j: the word address of the target", () => {
    expect(words("j y\nadd $t0, $t1, $t2\ny: add $t0, $t1, $t2")[0]).toBe(0x08000002);
  });

  it("jal is followed by a nop, which moves the labels after it", () => {
    expect(words("jal f\nf: add $t0, $t1, $t2")).toEqual([0x0c000002, 0x00000000, 0x012a4020]);
  });

  it("mnemonics and registers are case-insensitive; $8 = $t0", () => {
    expect(encode("ADD $T0, $t1, $10")).toBe(0x012a4020);
    expect(encode("add $8, $9, $10")).toBe(0x012a4020);
  });

  it("numbers: hex, binary, sign; a leading 0 is decimal", () => {
    expect(encode("addi $t0, $t1, 0x10")).toBe(0x21280010);
    expect(encode("addi $t0, $t1, 0b101")).toBe(0x21280005);
    expect(encode("addi $t0, $t1, 010")).toBe(0x2128000a);
    expect(encode("addi $t0, $t1, -0x8000")).toBe(0x21288000);
  });
});

describe("pseudo-instructions", () => {
  // Each is slt into $at, then bne / beq $at, $zero to itself: the branch is at 4, so the offset
  // is (0 - 8) / 4 = -2
  it.each([
    ["blt", 0x0109082a, 0x1420fffe], // slt $at, $t0, $t1 ; bne
    ["bgt", 0x0128082a, 0x1420fffe], // slt $at, $t1, $t0 ; bne
    ["ble", 0x0128082a, 0x1020fffe], // slt $at, $t1, $t0 ; beq
    ["bge", 0x0109082a, 0x1020fffe], // slt $at, $t0, $t1 ; beq
  ])("%s", (mnemonic, slt, branch) => {
    expect(words(`x: ${mnemonic} $t0, $t1, x`)).toEqual([slt, branch]);
  });

  it("a pseudo-instruction takes 2 words, so labels after it move by 8", () => {
    const result = assemble("blt $t0, $t1, y\ny: add $t0, $t1, $t2");
    expect(result.symbols.get("y")?.address).toBe(8);
    expect(result.text[1]).toBe(0x14200000); // bne $at, $zero, y: offset (8 - 8) / 4 = 0
  });
});

describe("data", () => {
  it(".word / .half / .byte: big-endian, aligned, labels as values", () => {
    const result = assemble(
      [".data", "a: .word 1, -1", "b: .byte 1", "c: .half 0x1234", "d: .word a"].join("\n"),
    );
    expect(result.ok).toBe(true);
    const a = [0, 0, 0, 1, 0xff, 0xff, 0xff, 0xff];
    const b = [1, 0]; // then 1 byte of padding, to align the .half
    const c = [0x12, 0x34];
    const d = [0, 0, 0x20, 0x00]; // the address of a
    expect([...result.data]).toEqual([...a, ...b, ...c, ...d]);
    const address = (name: string) => result.symbols.get(name)?.address;
    expect([address("a"), address("b"), address("c"), address("d")]).toEqual([
      0x2000, 0x2008, 0x200a, 0x200c,
    ]);
  });

  it(".text and .data keep their own address counters", () => {
    const result = assemble(".data\nv: .word 7\n.text\nm: lw $t0, 0($gp)\n.data\nw: .word 8");
    expect(result.ok).toBe(true);
    expect(result.symbols.get("m")?.address).toBe(0);
    expect(result.symbols.get("v")?.address).toBe(0x2000);
    expect(result.symbols.get("w")?.address).toBe(0x2004);
  });
});

describe("labels", () => {
  it("a label alone on its line belongs to the next statement; `loop :` works", () => {
    const result = assemble("add $t0, $t1, $t2\nalone:\n\nloop : add $t0, $t1, $t2\nend:");
    expect(result.ok).toBe(true);
    expect(result.symbols.get("alone")).toMatchObject({ address: 4, line: 2 });
    expect(result.symbols.get("loop")).toMatchObject({ address: 4, line: 4 });
    expect(result.symbols.get("end")).toMatchObject({ address: 8, line: 5 });
  });

  it("several labels on one line", () => {
    const result = assemble("a: b: add $t0, $t1, $t2");
    expect(result.symbols.get("a")?.address).toBe(0);
    expect(result.symbols.get("b")?.address).toBe(0);
  });

  it("lineOf maps each word to its source line (both words of a pseudo-instruction)", () => {
    const result = assemble("# comment\nadd $t0, $t1, $t2\nx: blt $t0, $t1, x");
    expect([...result.lineOf.entries()]).toEqual([
      [0, 2],
      [4, 3],
      [8, 3],
    ]);
  });
});

describe("errors", () => {
  it("every bad line is reported, in line order", () => {
    const source = [
      "add $t0, $t1", // 1: missing operand
      "addi $t0, $t1, 40000", // 2: immediate out of range
      "foo $t0", // 3: unknown mnemonic
      "beq $t0, $t1, nowhere", // 4: undefined label
      "add $t0, $t1, $t2", // 5: fine
      "x: add $t0, $t1, $t2", // 6: fine
      "x: add $t0, $t1, $t2", // 7: x defined twice
      "add $t0, $t1, $t99", // 8: unknown register
    ].join("\n");
    expect(errorLines(source)).toEqual([1, 2, 3, 4, 7, 8]);
    expect(assemble(source).ok).toBe(false);
  });

  it.each([
    ["addi $t0, $t1, 32767", true],
    ["addi $t0, $t1, 32768", false],
    ["addi $t0, $t1, -32768", true],
    ["addi $t0, $t1, -32769", false],
    ["andi $t0, $t1, 65535", true],
    ["andi $t0, $t1, -1", false],
    ["ori  $t0, $t1, 65536", false],
    ["lui  $t0, 65535", true],
    ["sll  $t0, $t1, 31", true],
    ["sll  $t0, $t1, 32", false],
  ])("range: %s → ok %s", (line, ok) => {
    expect(assemble(line).ok).toBe(ok);
  });

  it("no `nop`, `li` or `move` for the user; labels can't be instruction names", () => {
    expect(assemble("nop").ok).toBe(false);
    expect(assemble("li $t0, 1").ok).toBe(false);
    expect(assemble("move $t0, $t1").ok).toBe(false);
    expect(assemble("add: add $t0, $t1, $t2").ok).toBe(false);
  });

  it("labels are case-sensitive", () => {
    expect(assemble("Loop: j loop").ok).toBe(false);
    expect(assemble("Loop: j Loop").ok).toBe(true);
  });
});
