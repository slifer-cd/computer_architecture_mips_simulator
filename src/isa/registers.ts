// The 32 general-purpose registers (MIPS_Green_Sheet.pdf, page 1, "Register name, number,
// use, call convention").

/** Register names, indexed by register number. */
export const REGISTER_NAMES: readonly string[] = [
  "$zero",
  "$at",
  "$v0",
  "$v1",
  "$a0",
  "$a1",
  "$a2",
  "$a3",
  "$t0",
  "$t1",
  "$t2",
  "$t3",
  "$t4",
  "$t5",
  "$t6",
  "$t7",
  "$s0",
  "$s1",
  "$s2",
  "$s3",
  "$s4",
  "$s5",
  "$s6",
  "$s7",
  "$t8",
  "$t9",
  "$k0",
  "$k1",
  "$gp",
  "$sp",
  "$fp",
  "$ra",
];

/** Numbers of the registers the assembler and simulators use by themselves. */
export const REG = {
  zero: 0,
  /** Assembler temporary: the pseudo-instructions use it. */
  at: 1,
  gp: 28,
  sp: 29,
  fp: 30,
  /** Return address: `jal` writes it. */
  ra: 31,
} as const;

const byName = new Map<string, number>();
REGISTER_NAMES.forEach((name, number) => {
  byName.set(name, number);
  byName.set(`$${number}`, number);
});

/** `$t0` or `$8` -> 8; undefined for an unknown name. Names are lowercase. */
export function registerNumber(name: string): number | undefined {
  return byName.get(name);
}
