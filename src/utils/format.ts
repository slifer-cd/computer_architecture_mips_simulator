// Number formatting for the UI and the simulator's messages (plain TS, no React). Values are
// unsigned 32-bit numbers (as in the simulator).

/** `0x0000abcd`; `digits` hex digits after the prefix (8 for a word, 4 for a half, 2 for a
 *  byte). */
export function hex(value: number, digits = 8): string {
  return "0x" + (value >>> 0).toString(16).padStart(digits, "0");
}

/** The signed view of a 32-bit value: 0xffffffff -> "-1". */
export function signed(value: number): string {
  return String(value | 0);
}

/** The unsigned view: 0xffffffff -> "4294967295". */
export function unsigned(value: number): string {
  return String(value >>> 0);
}

/** `bits` binary digits, in groups of `group` separated by a space (0 = no groups):
 *  binary(5, 8, 4) -> "0000 0101". */
export function binary(value: number, bits = 32, group = 4): string {
  const digits = (value >>> 0).toString(2).padStart(bits, "0").slice(-bits);
  if (group <= 0) return digits;
  const parts: string[] = [];
  for (let i = 0; i < digits.length; i += group) parts.push(digits.slice(i, i + group));
  return parts.join(" ");
}
