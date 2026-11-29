// The assembler: runs every stage in order and collects the result.
//
//   lex -> parse -> expand -> pass1 (symbols) -> pass2 (encoder)
//
// Every stage runs even after errors, so all problems show at once.

import { pass2 } from "./encoder.ts";
import { expand } from "./expand.ts";
import { lex } from "./lexer.ts";
import { parse } from "./parser.ts";
import { pass1 } from "./symbols.ts";
import type { AssemblyResult } from "./types.ts";

export function assemble(source: string): AssemblyResult {
  const tokens = lex(source);
  const parsed = parse(tokens);
  const statements = expand(parsed.statements);
  const placed = pass1(statements, parsed.endLabels);
  const encoded = pass2(statements, placed.addresses, placed.symbols);

  // Sorted by line; messages on the same line keep the order of the stages
  const messages = [...parsed.messages, ...placed.messages, ...encoded.messages].sort(
    (a, b) => a.line - b.line,
  );

  return {
    tokens,
    statements,
    symbols: placed.symbols,
    text: encoded.text,
    data: encoded.data,
    lineOf: encoded.lineOf,
    messages,
    ok: !messages.some((m) => m.severity === "error"),
  };
}
