// Lexer: source text -> tokens, line by line. It only splits and classifies; whether a mnemonic,
// register or label exists is checked by the parser. Syntax highlighting reuses it.
//
// For every token, `text` is exactly `lineText.slice(start, end)` (a labelDef keeps its colon
// and any spaces before it: "loop :").

import type { Token, TokenKind } from "./types.ts";

/** Decimal (42, -3), hex (0x1f) or binary (0b101), with an optional sign. No octal. */
const NUMBER = /^[-+]?(?:0x[0-9a-f]+|0b[01]+|[0-9]+)$/i;

const IDENTIFIER_START = /[A-Za-z_]/;
const IDENTIFIER_PART = /[A-Za-z0-9_.]/;
/** Characters of a "word": used to read numbers and register names in one piece. */
const WORD_PART = /[A-Za-z0-9_]/;

/** The tokens of every line; index 0 is line 1. */
export function lex(source: string): Token[][] {
  return source.split(/\r?\n/).map((text, i) => lexLine(text, i + 1));
}

/** The tokens of one line. Whitespace is skipped; a comment runs to the end of the line. */
export function lexLine(text: string, line: number): Token[] {
  const tokens: Token[] = [];
  /** The first identifier after the labels is the mnemonic (unless a directive came first). */
  let sawStatement = false;
  let i = 0;

  const push = (kind: TokenKind, start: number, end: number) => {
    tokens.push({ kind, text: text.slice(start, end), line, start, end });
  };

  /** End of a run of characters matching `part`, starting at `from`. */
  const runEnd = (from: number, part: RegExp) => {
    let end = from;
    while (end < text.length && part.test(text[end])) end++;
    return end;
  };

  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1] ?? "";

    if (c === " " || c === "\t") {
      i++;
    } else if (c === "#") {
      push("comment", i, text.length);
      i = text.length;
    } else if (c === ",") {
      push("comma", i, i + 1);
      i++;
    } else if (c === "(") {
      push("lparen", i, i + 1);
      i++;
    } else if (c === ")") {
      push("rparen", i, i + 1);
      i++;
    } else if (c === "$") {
      // $t0, $8, $zero. A bare "$" is still a register token; the parser reports it.
      const end = runEnd(i + 1, WORD_PART);
      push("register", i, end);
      i = end;
    } else if (/[0-9]/.test(c) || ((c === "-" || c === "+") && /[0-9]/.test(next))) {
      // Read the whole word so that "0x" or "12ab" become one bad token, not two.
      const end = runEnd(i + 1, WORD_PART);
      push(NUMBER.test(text.slice(i, end)) ? "number" : "unknown", i, end);
      i = end;
    } else if (c === "." && IDENTIFIER_START.test(next)) {
      const end = runEnd(i + 1, IDENTIFIER_PART);
      push("directive", i, end);
      sawStatement = true;
      i = end;
    } else if (IDENTIFIER_START.test(c)) {
      const end = runEnd(i + 1, IDENTIFIER_PART);
      // A label definition: the name, optional spaces, then a colon ("loop:" or "loop :").
      const colon = runEnd(end, /[ \t]/);
      if (text[colon] === ":" && !sawStatement) {
        push("labelDef", i, colon + 1);
        i = colon + 1;
      } else {
        push(sawStatement ? "identifier" : "mnemonic", i, end);
        sawStatement = true;
        i = end;
      }
    } else {
      // Anything else: one bad character at a time.
      push("unknown", i, i + 1);
      i++;
    }
  }

  return tokens;
}

/** The value of a "number" token's text; undefined if it is not a valid number. */
export function parseNumber(text: string): number | undefined {
  if (!NUMBER.test(text)) return undefined;
  const negative = text.startsWith("-");
  const digits = text.replace(/^[-+]/, "").toLowerCase();
  let value: number;
  if (digits.startsWith("0x")) value = parseInt(digits.slice(2), 16);
  else if (digits.startsWith("0b")) value = parseInt(digits.slice(2), 2);
  else value = parseInt(digits, 10);
  return negative ? -value : value;
}
