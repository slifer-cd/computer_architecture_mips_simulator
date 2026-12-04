// The data passed between the assembler stages:
//
//   lexer -> Token[] -> parser -> Statement[] -> expand -> symbols (pass 1) -> encoder (pass 2)
//         -> AssemblyResult
//
// Line numbers are 1-based, like the editor's gutter.

// ── Lexer ────────────────────────────────────────────────────────────────────────────────────

export type TokenKind =
  | "labelDef" // loop:
  | "mnemonic" // add, blt
  | "directive" // .word
  | "register" // $t0, $8
  | "number" // 42, -3, 0x1f
  | "identifier" // a label used as an operand
  | "comma"
  | "lparen"
  | "rparen"
  | "comment" // # ...
  | "unknown"; // anything else, reported as an error

export interface Token {
  kind: TokenKind;
  text: string;
  line: number;
  /** Column of the first character (0-based). */
  start: number;
  /** Column after the last character. */
  end: number;
}

// ── Messages ─────────────────────────────────────────────────────────────────────────────────

export interface AssemblerMessage {
  line: number;
  severity: "error" | "warning";
  text: string;
}

// ── Parser ───────────────────────────────────────────────────────────────────────────────────

export type Operand =
  | { kind: "register"; reg: number }
  | { kind: "number"; value: number }
  | { kind: "label"; name: string }
  /** imm(rs), e.g. 8($sp). */
  | { kind: "memory"; offset: number; base: number };

/** A label definition and the line it is written on (which may be an earlier line than its
 *  statement's, when the label stands alone on its line). */
export interface LabelDef {
  name: string;
  line: number;
}

export interface InstructionStatement {
  kind: "instruction";
  line: number;
  /** Labels defined on this statement (a line may hold several, or only labels). */
  labels: LabelDef[];
  /** Lowercase. */
  mnemonic: string;
  operands: Operand[];
  /** Set by expand.ts on the real instructions made from a pseudo-instruction (e.g. "blt"), or
   *  "jal" on the nop added after a jal. */
  expandedFrom?: string;
}

export interface DirectiveStatement {
  kind: "directive";
  line: number;
  labels: LabelDef[];
  /** Lowercase, with the dot: ".word". */
  name: string;
  args: Operand[];
}

export type Statement = InstructionStatement | DirectiveStatement;

// ── Pass 1 ───────────────────────────────────────────────────────────────────────────────────

export type Segment = "text" | "data";

export interface SymbolInfo {
  address: number;
  segment: Segment;
  /** Line where the label is defined. */
  line: number;
}

// ── Result ───────────────────────────────────────────────────────────────────────────────────

export interface AssemblyResult {
  /** Tokens per source line (index 0 = line 1), for syntax highlighting. */
  tokens: Token[][];
  /** All statements after expansion. */
  statements: Statement[];
  symbols: Map<string, SymbolInfo>;
  /** Machine words, starting at TEXT_BASE. */
  text: Uint32Array;
  /** Data bytes, starting at DATA_BASE. */
  data: Uint8Array;
  /** Address of each text word -> its source line (for the current-line marker). */
  lineOf: Map<number, number>;
  /** Sorted by line. */
  messages: AssemblerMessage[];
  /** True when there are no errors (warnings allowed). */
  ok: boolean;
}
