// Parser: tokens -> statements. Checks that every mnemonic, directive and register exists, that
// each instruction has the operands its shape asks for, and that labels are valid and unique.
// Value ranges (immediates, shamt, .byte values) are checked later, by the encoder.
//
// A line with an error gives no statement. Its labels move on to the next statement, so later
// uses of them don't give extra "undefined label" errors.

import { findByMnemonic, type OperandShape } from "../isa/instructions.ts";
import { findPseudo } from "../isa/pseudo.ts";
import { registerNumber } from "../isa/registers.ts";
import { parseNumber } from "./lexer.ts";
import type { AssemblerMessage, LabelDef, Operand, Statement, Token } from "./types.ts";

export interface ParseResult {
  statements: Statement[];
  /** Labels after the last statement: they mark the end address of their segment. */
  endLabels: LabelDef[];
  messages: AssemblerMessage[];
}

/** The operand kinds each shape expects, in order. */
const SHAPE_KINDS: Record<OperandShape, Operand["kind"][]> = {
  "rd, rs, rt": ["register", "register", "register"],
  "rd, rt, shamt": ["register", "register", "number"],
  rs: ["register"],
  "rt, rs, imm": ["register", "register", "number"],
  "rt, imm": ["register", "number"],
  "rs, rt, label": ["register", "register", "label"],
  "rt, imm(rs)": ["register", "memory"],
  label: ["label"],
};

const KIND_NAMES: Record<Operand["kind"], string> = {
  register: "a register",
  number: "a number",
  label: "a label",
  memory: "an address like 8($sp)",
};

/** Directives and the argument kinds they take (`null` = no arguments). */
const DIRECTIVES: Record<string, Operand["kind"][] | null> = {
  ".text": null,
  ".data": null,
  ".word": ["number", "label"],
  ".half": ["number"],
  ".byte": ["number"],
};

export function parse(lines: Token[][]): ParseResult {
  const statements: Statement[] = [];
  const messages: AssemblerMessage[] = [];
  /** Label name -> line where it is defined. */
  const defined = new Map<string, number>();
  /** Labels waiting for the next statement. */
  let pending: LabelDef[] = [];

  const error = (line: number, text: string) => {
    messages.push({ line, severity: "error", text });
  };

  for (const lineTokens of lines) {
    const tokens = lineTokens.filter((t) => t.kind !== "comment");
    if (tokens.length === 0) continue;
    const line = tokens[0].line;

    // Labels at the start of the line
    let i = 0;
    for (; i < tokens.length && tokens[i].kind === "labelDef"; i++) {
      const name = tokens[i].text.slice(0, -1).trim(); // drop the colon and spaces
      if (findByMnemonic(name.toLowerCase()) || findPseudo(name.toLowerCase())) {
        error(line, `'${name}' is an instruction name and can't be a label`);
      } else if (defined.has(name)) {
        error(line, `Label '${name}' is already defined on line ${defined.get(name)}`);
      } else {
        defined.set(name, line);
        pending.push({ name, line });
      }
    }
    if (i === tokens.length) continue; // only labels: they belong to the next statement

    const rest = tokens.slice(i);
    const bad = rest.filter((t) => t.kind === "unknown");
    for (const t of bad) {
      error(line, /^[-+0-9]/.test(t.text) ? `Bad number '${t.text}'` : `Unexpected '${t.text}'`);
    }
    if (bad.length > 0) continue;

    const [head, ...args] = rest;
    let statement: Statement | undefined;
    if (head.kind === "mnemonic") {
      statement = parseInstruction(head, args, error);
    } else if (head.kind === "directive") {
      statement = parseDirective(head, args, error);
    } else {
      error(line, `Expected an instruction or a directive, found '${head.text}'`);
    }

    if (statement) {
      statement.labels = pending;
      pending = [];
      statements.push(statement);
    }
  }

  return { statements, endLabels: pending, messages };
}

type ErrorFn = (line: number, text: string) => void;

function parseInstruction(head: Token, args: Token[], error: ErrorFn): Statement | undefined {
  const line = head.line;
  const mnemonic = head.text.toLowerCase();
  const shape = findByMnemonic(mnemonic)?.operands ?? findPseudo(mnemonic)?.operands;
  if (!shape) {
    error(line, `Unknown instruction '${head.text}'`);
    return undefined;
  }

  const operands = parseOperands(args, line, error);
  if (!operands) return undefined;

  const expected = SHAPE_KINDS[shape];
  const names = shape.split(", ");
  if (operands.length !== expected.length) {
    const count = expected.length === 1 ? "1 operand" : `${expected.length} operands`;
    error(line, `'${mnemonic}' needs ${count} (${shape}), found ${operands.length}`);
    return undefined;
  }
  for (let k = 0; k < expected.length; k++) {
    if (operands[k].kind !== expected[k]) {
      error(
        line,
        `Operand ${k + 1} of '${mnemonic}' (${names[k]}) must be ${KIND_NAMES[expected[k]]}`,
      );
      return undefined;
    }
  }

  return { kind: "instruction", line, labels: [], mnemonic, operands };
}

function parseDirective(head: Token, args: Token[], error: ErrorFn): Statement | undefined {
  const line = head.line;
  const name = head.text.toLowerCase();
  if (!(name in DIRECTIVES)) {
    error(line, `Unknown directive '${head.text}'`);
    return undefined;
  }
  const allowed = DIRECTIVES[name];

  if (allowed === null) {
    if (args.length > 0) {
      error(line, `'${name}' takes no arguments`);
      return undefined;
    }
    return { kind: "directive", line, labels: [], name, args: [] };
  }

  const values = parseOperands(args, line, error);
  if (!values) return undefined;
  if (values.length === 0) {
    error(line, `'${name}' needs at least one value`);
    return undefined;
  }
  for (const value of values) {
    if (!allowed.includes(value.kind)) {
      const what = allowed.length === 1 ? "numbers" : "numbers or labels";
      error(line, `'${name}' takes ${what}`);
      return undefined;
    }
  }
  return { kind: "directive", line, labels: [], name, args: values };
}

/** Comma-separated operands; undefined (after reporting) if one of them is malformed. */
function parseOperands(tokens: Token[], line: number, error: ErrorFn): Operand[] | undefined {
  if (tokens.length === 0) return [];

  const groups: Token[][] = [[]];
  for (const t of tokens) {
    if (t.kind === "comma") groups.push([]);
    else groups[groups.length - 1].push(t);
  }

  const operands: Operand[] = [];
  for (const group of groups) {
    if (group.length === 0) {
      error(line, "Missing operand (two commas in a row, or a comma at the start or end)");
      return undefined;
    }
    const operand = parseOperand(group, line, error);
    if (!operand) return undefined;
    operands.push(operand);
  }
  return operands;
}

/** One operand: $t0, 42, label, 8($sp) or ($sp). */
function parseOperand(group: Token[], line: number, error: ErrorFn): Operand | undefined {
  const kinds = group.map((t) => t.kind).join(" ");

  switch (kinds) {
    case "register": {
      const reg = register(group[0], error);
      return reg === undefined ? undefined : { kind: "register", reg };
    }
    case "number":
      return { kind: "number", value: parseNumber(group[0].text) ?? 0 };
    case "identifier":
      return { kind: "label", name: group[0].text };
    case "lparen register rparen": {
      const base = register(group[1], error);
      return base === undefined ? undefined : { kind: "memory", offset: 0, base };
    }
    case "number lparen register rparen": {
      const base = register(group[2], error);
      const offset = parseNumber(group[0].text) ?? 0;
      return base === undefined ? undefined : { kind: "memory", offset, base };
    }
    default:
      error(line, `Bad operand '${group.map((t) => t.text).join("")}'`);
      return undefined;
  }
}

function register(token: Token, error: ErrorFn): number | undefined {
  const reg = registerNumber(token.text.toLowerCase());
  if (reg === undefined) error(token.line, `Unknown register '${token.text}'`);
  return reg;
}
