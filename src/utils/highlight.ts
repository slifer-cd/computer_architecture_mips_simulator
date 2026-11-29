// Syntax highlighting: one source line -> coloured pieces, using the assembler's lexer, so the
// colours always match how the assembler reads the code.
//
// The pieces cover the whole line (spaces included), so joining their text gives the line back
// exactly: the editor draws them behind a transparent textarea and they must line up.

import { lexLine } from "../assembler/lexer.ts";
import type { TokenKind } from "../assembler/types.ts";

export interface Segment {
  text: string;
  /** Tailwind classes; "" for plain text. */
  className: string;
}

/** Classes per token kind. Written out in full so Tailwind finds them. */
const CLASS_OF: Record<TokenKind, string> = {
  labelDef: "text-syntax-label",
  mnemonic: "text-syntax-mnemonic",
  directive: "text-syntax-directive",
  register: "text-syntax-register",
  number: "text-syntax-number",
  identifier: "text-syntax-label",
  comma: "",
  lparen: "",
  rparen: "",
  comment: "text-syntax-comment italic",
  unknown: "text-error underline decoration-wavy",
};

/** The coloured pieces of one line. */
export function highlightLine(text: string): Segment[] {
  const segments: Segment[] = [];
  let at = 0;
  for (const token of lexLine(text, 0)) {
    if (token.start > at) segments.push({ text: text.slice(at, token.start), className: "" });
    segments.push({ text: token.text, className: CLASS_OF[token.kind] });
    at = token.end;
  }
  if (at < text.length) segments.push({ text: text.slice(at), className: "" });
  return segments;
}

/** The coloured pieces of every line; index 0 is line 1. */
export function highlight(source: string): Segment[][] {
  return source.split(/\r?\n/).map(highlightLine);
}
