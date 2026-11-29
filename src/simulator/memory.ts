// Memory: one byte array for the whole address space (0 .. MEMORY_SIZE - 1), holding .text,
// .data and the stack. It is a plain Uint8Array so the simulator state stays easy to copy (Step
// Back); these functions only read and write it.
//
// - Big-endian: the most significant byte is at the lowest address (green sheet).
// - Accesses must be aligned to their size (word 4, half 2) and lie inside memory.
// - .text is read-only: writing below DATA_BASE is an error.
// - Values are returned unsigned (0 .. 2^32 - 1); half and byte loads are zero-extended (lhu,
//   lbu).
//
// A bad access throws a MemoryError; the simulator turns it into a runtime error that stops the
// run and names the instruction.

import { DATA_BASE, MEMORY_SIZE, TEXT_BASE } from "../isa/memoryMap.ts";

export type AccessSize = 1 | 2 | 4;

export class MemoryError extends Error {
  /** The address that was accessed. */
  address: number;

  constructor(message: string, address: number) {
    super(message);
    this.name = "MemoryError";
    this.address = address;
  }
}

/** A new memory with the assembled program loaded: `text` words at TEXT_BASE, `data` bytes at
 *  DATA_BASE; the rest is 0. */
export function createMemory(text: Uint32Array, data: Uint8Array): Uint8Array {
  const memory = new Uint8Array(MEMORY_SIZE);
  text.forEach((word, i) => writeBytes(memory, TEXT_BASE + i * 4, 4, word));
  memory.set(data, DATA_BASE);
  return memory;
}

/** Reads `size` bytes at `address` (lw / lhu / lbu). */
export function load(memory: Uint8Array, address: number, size: AccessSize): number {
  const at = check(address, size, false);
  return readBytes(memory, at, size);
}

/** Writes the low `size` bytes of `value` at `address` (sw / sh / sb). */
export function store(memory: Uint8Array, address: number, size: AccessSize, value: number) {
  const at = check(address, size, true);
  writeBytes(memory, at, size, value);
}

/** Reads the instruction word at `pc` (instruction fetch). */
export function fetch(memory: Uint8Array, pc: number): number {
  return load(memory, pc, 4);
}

/** Checks an access and returns the address as an unsigned 32-bit number. */
function check(address: number, size: AccessSize, write: boolean): number {
  const at = address >>> 0;
  const what = size === 4 ? "word" : size === 2 ? "halfword" : "byte";
  if (at % size !== 0) {
    throw new MemoryError(
      `Unaligned ${what} access at ${hex(at)} (the address must be a multiple of ${size})`,
      at,
    );
  }
  if (at + size > MEMORY_SIZE) {
    throw new MemoryError(
      `Address ${hex(at)} is outside memory (${hex(0)} to ${hex(MEMORY_SIZE - 1)})`,
      at,
    );
  }
  if (write && at < DATA_BASE) {
    throw new MemoryError(`Can't write to .text (address ${hex(at)}): the code is read-only`, at);
  }
  return at;
}

function readBytes(memory: Uint8Array, at: number, size: AccessSize): number {
  let value = 0;
  for (let b = 0; b < size; b++) value = value * 256 + memory[at + b];
  return value;
}

function writeBytes(memory: Uint8Array, at: number, size: AccessSize, value: number) {
  for (let b = 0; b < size; b++) {
    memory[at + b] = (value >>> (8 * (size - 1 - b))) & 0xff;
  }
}

function hex(value: number): string {
  return "0x" + value.toString(16).padStart(8, "0");
}
