// Pass 1: give every statement and every label its address. Runs after expand.ts, so every
// instruction is one 4-byte word.
//
// - The program starts in .text. `.text` / `.data` switch segments; each keeps its own counter
//   (.text from TEXT_BASE, .data from DATA_BASE).
// - Instructions must be in .text; .word / .half / .byte must be in .data.
// - .word is aligned to 4 bytes and .half to 2 before it is placed (as MARS does), and its
//   labels get the aligned address.
// - Labels on `.text` / `.data` and the end labels mark the current address of the segment
//   they appear in (before the switch).
//
// Duplicate labels were already reported by the parser.

import { DATA_BASE, MEMORY_SIZE, TEXT_BASE } from "../isa/memoryMap.ts";
import type { AssemblerMessage, Segment, Statement, SymbolInfo } from "./types.ts";

export interface Pass1Result {
  symbols: Map<string, SymbolInfo>;
  /** Address of each statement (same index as `statements`); undefined for `.text` / `.data`
   *  and for statements in the wrong segment. */
  addresses: (number | undefined)[];
  messages: AssemblerMessage[];
}

/** Size in bytes of one value of each data directive (also its alignment). */
const DATA_SIZE: Record<string, number> = { ".word": 4, ".half": 2, ".byte": 1 };

export function pass1(statements: Statement[], endLabels: string[]): Pass1Result {
  const symbols = new Map<string, SymbolInfo>();
  const addresses: (number | undefined)[] = [];
  const messages: AssemblerMessage[] = [];

  let segment: Segment = "text";
  const counter: Record<Segment, number> = { text: TEXT_BASE, data: DATA_BASE };
  const limit: Record<Segment, number> = { text: DATA_BASE, data: MEMORY_SIZE };
  const tooLarge: Record<Segment, boolean> = { text: false, data: false };

  const error = (line: number, text: string) => {
    messages.push({ line, severity: "error", text });
  };

  const define = (names: string[], line: number) => {
    for (const name of names) symbols.set(name, { address: counter[segment], segment, line });
  };

  /** Moves the counter on by `size` bytes; reports once per segment if it runs out of room. */
  const advance = (size: number, line: number) => {
    counter[segment] += size;
    if (counter[segment] > limit[segment] && !tooLarge[segment]) {
      tooLarge[segment] = true;
      error(
        line,
        segment === "text"
          ? `The code doesn't fit: .text has room for ${(DATA_BASE - TEXT_BASE) / 4} instructions`
          : `The data doesn't fit: .data has room for ${MEMORY_SIZE - DATA_BASE} bytes (shared with the stack)`,
      );
    }
  };

  for (const statement of statements) {
    if (statement.kind === "instruction") {
      if (segment !== "text") {
        error(
          statement.line,
          `Instructions must be in .text ('${statement.mnemonic}' is in .data)`,
        );
        define(statement.labels, statement.line);
        addresses.push(undefined);
        continue;
      }
      define(statement.labels, statement.line);
      addresses.push(counter.text);
      advance(4, statement.line);
      continue;
    }

    // Directives
    if (statement.name === ".text" || statement.name === ".data") {
      define(statement.labels, statement.line);
      addresses.push(undefined);
      segment = statement.name === ".text" ? "text" : "data";
      continue;
    }

    const size = DATA_SIZE[statement.name];
    if (segment !== "data") {
      error(statement.line, `'${statement.name}' must be in .data`);
      define(statement.labels, statement.line);
      addresses.push(undefined);
      continue;
    }
    counter.data = alignUp(counter.data, size);
    define(statement.labels, statement.line);
    addresses.push(counter.data);
    advance(size * statement.args.length, statement.line);
  }

  const lastLine = statements.at(-1)?.line ?? 1;
  define(endLabels, lastLine);

  return { symbols, addresses, messages };
}

function alignUp(address: number, size: number): number {
  return Math.ceil(address / size) * size;
}
