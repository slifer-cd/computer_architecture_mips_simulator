// The single-cycle datapath, drawn like Patterson & Hennessy's "Datapath With Jumps Added"
// (figure 4.24), from the values of the last executed instruction (singleCycle.step()).
//
//   PC → instruction memory → instruction fields → Control / registers / sign-extend → ALU
//      → data memory → MemtoReg mux → back to the registers;
//   PC + 4, branch adder + AND gate (Branch · Zero) → branch mux → jump mux → PC
//
// Additions to the book's figure, for this instruction set:
// - the jump mux has a third input, R[rs] (jr);
// - RegDst has a third input, 31 (jal); MemtoReg has PC + 8 (jal) and sc's 1 / 0;
// - ExtOp chooses sign or zero extension (andi, ori, lui);
// - bne inverts Zero at the AND gate (drawn as a bubble).
// The control unit names the ALU operation directly (isa/control.ts); the drawing keeps the
// book's ALUOp → ALU control → ALU path and shows "funct" as ALUOp for R-format instructions.
//
// The parts the instruction used are drawn in the accent colour; the main values are always
// shown, the others when hovering a wire.

import { REGISTER_NAMES } from "../../isa/registers.ts";
import { disassemble } from "../../simulator/decode.ts";
import type { DatapathValues } from "../../simulator/singleCycle.ts";
import { hex } from "../../utils/format.ts";
import {
  muxBottom,
  muxInput,
  muxOutput,
  muxSelect,
  ovalEdge,
  type MuxBox,
  type Oval,
  type Point,
} from "./geometry.ts";
import {
  Alu,
  AndGate,
  BusWidth,
  Dot,
  FONT,
  Mux,
  OvalUnit,
  PortLabel,
  SchematicDefs,
  Unit,
  ValueTag,
  Wire,
  WireLabel,
  type Look,
} from "./parts.tsx";

interface Props {
  /** The values of the last executed instruction; null before the first step. */
  values: DatapathValues | null;
}

// ── Layout (SVG units) ───────────────────────────────────────────────────────────────────────

const WIDTH = 1270;
const HEIGHT = 780;

const PC = { x: 30, y: 400, width: 36, height: 100 };
const PC_Y = 450;
const IMEM = { x: 100, y: 425, width: 125, height: 140 };
const ADD4 = { x: 160, y: 60, width: 50, height: 110 };
const SPINE_X = 250; // the instruction's bits fan out from here
const PC4_Y = 115; // the PC + 4 wire along the top

/** Instruction fields: where each leaves the spine. */
const FIELD = { target: 60, op: 290, rs: 470, rt: 515, rd: 590, imm: 700, funct: 745 };

const JUMP_SHIFT: Oval = { cx: 462, cy: 60, rx: 32, ry: 24 };
const CONTROL: Oval = { cx: 470, cy: 290, rx: 44, ry: 115 };
const REG_DST: MuxBox = { x: 510, y: 540, height: 100, inputs: 3 };
const REGS = { x: 580, y: 445, width: 140, height: 205 };
const EXTEND: Oval = { cx: 660, cy: 700, rx: 40, ry: 24 };
const ALU_SRC: MuxBox = { x: 800, y: 540, height: 80, inputs: 2 };
const ALU = { x: 850, y: 445, width: 70, height: 180 };
const ALU_CONTROL: Oval = { cx: 900, cy: 705, rx: 44, ry: 26 };
const BRANCH_SHIFT: Oval = { cx: 840, cy: 195, rx: 28, ry: 22 };
const ADD_BRANCH = { x: 900, y: 105, width: 60, height: 120 };
const AND = { x: 985, y: 200, width: 40, height: 40 };
const DMEM = { x: 1000, y: 455, width: 110, height: 180 };
const BRANCH_MUX: MuxBox = { x: 1060, y: 85, height: 90, inputs: 2 };
const JUMP_MUX: MuxBox = { x: 1140, y: 60, height: 140, inputs: 3 };
const MEM_TO_REG: MuxBox = { x: 1180, y: 440, height: 150, inputs: 4 };

/** Register file ports. */
const RR1: Point = [REGS.x, FIELD.rs];
const RR2: Point = [REGS.x, FIELD.rt];
const WR: Point = [REGS.x, 575];
const WD: Point = [REGS.x, 625];
const RD1: Point = [REGS.x + REGS.width, 490];
const RD2: Point = [REGS.x + REGS.width, muxInput(ALU_SRC, 0)[1]];

/** ALU inputs (upper and lower quarter) and outputs. */
const ALU_A: Point = [ALU.x, ALU.y + ALU.height / 4];
const ALU_B: Point = [ALU.x, ALU.y + (ALU.height * 3) / 4];
const ALU_OUT: Point = [ALU.x + ALU.width, ALU.y + ALU.height / 2];
const ALU_ZERO: Point = [ALU.x + ALU.width, ALU.y + 60];

/** Data memory ports. */
const ADDRESS: Point = [DMEM.x, ALU_OUT[1]];
const MEM_WD: Point = [DMEM.x, 605];
const MEM_RD: Point = [DMEM.x + DMEM.width, muxInput(MEM_TO_REG, 2)[1]];

/** Mux inputs, top to bottom, as the book numbers them. */
const PC_TARGET_INPUT = { target: 0, none: 1, register: 2 } as const; // jump mux: 1, 0, 2
const MEM_TO_REG_INPUT = { "pc+8": 0, sc: 1, mem: 2, alu: 3 } as const; // 2, 3, 1, 0
const REG_DST_INPUT = { rt: 0, rd: 1, ra: 2 } as const;

/** Control signals, top to bottom along the right side of the control unit. */
const SIGNAL_Y = {
  regDst: 200,
  jump: 220,
  branch: 240,
  memRead: 260,
  memToReg: 280,
  aluOp: 300,
  memWrite: 320,
  aluSrc: 340,
  regWrite: 360,
  extOp: 380,
};

const look = (on: boolean): Look => (on ? "active" : "idle");
const reg = (n: number) => REGISTER_NAMES[n];

/** Unit titles (class names written out in full: Tailwind only generates classes it finds
 *  in the source). */
const TEXT: Record<Look, string> = {
  idle: "fill-muted",
  active: "fill-text",
  forward: "fill-forward",
};

// ── Control signals ──────────────────────────────────────────────────────────────────────────

/** A control signal leaving the control unit: its name and value next to the unit, then a
 *  wire to where it is used. */
function Signal(props: {
  name: string;
  value: string | null;
  route: Point[];
  look: Look;
  title: string;
}) {
  const y = props.route[0][1];
  const start = ovalEdge(CONTROL, y);
  return (
    <g>
      <Wire points={[start, ...props.route.slice(1)]} look={props.look} title={props.title} />
      <text x={start[0] + 4} y={y - 4} fontSize={FONT} className="fill-accent font-sans">
        {props.name}
        {props.value !== null && (
          <tspan
            className={`font-mono font-semibold ${props.look === "idle" ? "fill-muted" : "fill-text"}`}
          >
            {` ${props.value}`}
          </tspan>
        )}
      </text>
    </g>
  );
}

// ── The schematic ────────────────────────────────────────────────────────────────────────────

export function SingleCycleDatapath({ values: v }: Props) {
  const c = v?.control;
  const shape = v?.decoded.def?.operands;
  const on = v !== null;

  // Which parts the instruction uses
  const readsRs = shape !== undefined && shape.includes("rs");
  const readsRt =
    shape === "rd, rs, rt" ||
    shape === "rd, rt, shamt" ||
    shape === "rs, rt, label" ||
    c?.memWrite === true;
  const usesImm = c !== undefined && (c.aluSrc === "imm" || c.branch !== "none");
  const usesAlu = c !== undefined && c.jump === "none";
  const usesMem = c !== undefined && (c.memRead || c.memWrite);
  const writes = c?.regWrite === true;
  const branch = c !== undefined && c.branch !== "none";
  const jump = c?.jump === "target";
  const jr = c?.jump === "register";
  const rFormat = v?.decoded.def?.format === "R";

  const bit = (b: boolean | undefined) => (c ? (b ? "1" : "0") : null);

  const add4Out: Point = [ADD4.x + ADD4.width, PC4_Y];
  const branchA: Point = [ADD_BRANCH.x, ADD_BRANCH.y + ADD_BRANCH.height / 4];
  const branchB: Point = [ADD_BRANCH.x, ADD_BRANCH.y + (ADD_BRANCH.height * 3) / 4];
  const branchOut: Point = [ADD_BRANCH.x + ADD_BRANCH.width, ADD_BRANCH.y + ADD_BRANCH.height / 2];
  const andTop: Point = [AND.x, AND.y + AND.height / 4];
  const andBottom: Point = [
    AND.x - (branch && c?.branch === "ne" ? 8 : 0),
    AND.y + (AND.height * 3) / 4,
  ];
  const andOut: Point = [AND.x + AND.width, AND.y + AND.height / 2];
  const extendOut: Point = [EXTEND.cx + EXTEND.rx, EXTEND.cy];
  const aluControlX = 885; // ALU control → ALU operation, into the ALU's lower edge
  const aluControlTop =
    ALU_CONTROL.cy -
    ALU_CONTROL.ry * Math.sqrt(1 - ((aluControlX - ALU_CONTROL.cx) / ALU_CONTROL.rx) ** 2);

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Single-cycle datapath"
    >
      <SchematicDefs />

      {/* ── PC, PC + 4, instruction memory ─────────────────────────────────────────────── */}
      <Wire
        points={[
          muxOutput(JUMP_MUX),
          [1255, muxOutput(JUMP_MUX)[1]],
          [1255, 12],
          [14, 12],
          [14, PC_Y],
          [PC.x, PC_Y],
        ]}
        look={look(on)}
        bus
        title={v ? `next PC = ${hex(v.nextPc)}` : "next PC"}
      />
      <Unit {...PC} label="PC" look={look(on)} />
      <Wire
        points={[
          [PC.x + PC.width, PC_Y],
          [IMEM.x, PC_Y],
        ]}
        look={look(on)}
        bus
      />
      <Wire
        points={[
          [82, PC_Y],
          [82, ADD4.y + ADD4.height / 4],
          [ADD4.x, ADD4.y + ADD4.height / 4],
        ]}
        look={look(on)}
        bus
      />
      <Dot at={[82, PC_Y]} look={look(on)} />
      <Wire
        points={[
          [130, ADD4.y + (ADD4.height * 3) / 4],
          [ADD4.x, ADD4.y + (ADD4.height * 3) / 4],
        ]}
      />
      <ValueTag at={[126, ADD4.y + (ADD4.height * 3) / 4 + 4]} text="4" anchor="end" />
      <Alu {...ADD4} label="Add" look={look(on)} title="PC + 4" />

      <Unit {...IMEM} label="" look={look(on)} title="Instruction memory" />
      <PortLabel at={[IMEM.x, PC_Y]} lines={["Read", "address"]} anchor="start" look={look(on)} />
      <PortLabel
        at={[IMEM.x + IMEM.width, 490]}
        lines={["Instruction", "[31–0]"]}
        anchor="end"
        look={look(on)}
      />
      <text
        x={IMEM.x + IMEM.width / 2}
        y={IMEM.y + IMEM.height - 26}
        textAnchor="middle"
        fontSize={FONT}
        className={`font-sans font-semibold ${TEXT[look(on)]}`}
      >
        <tspan x={IMEM.x + IMEM.width / 2}>Instruction</tspan>
        <tspan x={IMEM.x + IMEM.width / 2} dy={FONT * 1.15}>
          memory
        </tspan>
      </text>

      {/* PC + 4 → branch mux input 0, the branch adder and the jump address (along the top) */}
      <Wire
        points={[
          add4Out,
          [1040, PC4_Y],
          [1040, muxInput(BRANCH_MUX, 0)[1]],
          muxInput(BRANCH_MUX, 0),
        ]}
        look={look(on && !jr)}
        bus
        title={v ? `PC + 4 = ${hex(v.pcPlus4)}` : "PC + 4"}
      />
      <Wire
        points={[[880, PC4_Y], [880, branchA[1]], branchA]}
        look={look(branch)}
        bus
        title={v ? `PC + 4 = ${hex(v.pcPlus4)}` : "PC + 4"}
      />
      <Dot at={[880, PC4_Y]} look={look(branch)} />
      <Wire
        points={[
          [522, PC4_Y],
          [522, FIELD.target + 6],
        ]}
        look={look(jump)}
        title={v ? `PC + 4 [31:28] = ${hex(v.pcPlus4 >>> 28, 1)}` : "PC + 4 [31:28]"}
      />
      <Dot at={[522, PC4_Y]} look={look(jump)} />
      <WireLabel at={[528, PC4_Y - 12]} text="PC + 4 [31–28]" />

      {/* ── Instruction bits fan out ───────────────────────────────────────────────────── */}
      <Wire
        points={[
          [IMEM.x + IMEM.width, 490],
          [SPINE_X, 490],
        ]}
        look={look(on)}
        bus
        arrow={false}
      />
      <Wire
        points={[
          [SPINE_X, FIELD.target],
          [SPINE_X, FIELD.imm],
        ]}
        look={look(on)}
        bus
        arrow={false}
      />
      {[490, FIELD.op, FIELD.rs, FIELD.rt, FIELD.rd].map((y) => (
        <Dot key={y} at={[SPINE_X, y]} look={look(on)} />
      ))}

      {/* [25–0] → shift left 2 → jump address */}
      <Wire
        points={[[SPINE_X, FIELD.target], ovalEdge(JUMP_SHIFT, FIELD.target, "left")]}
        look={look(jump)}
        title={v ? `address [25:0] = ${hex(v.decoded.target, 7)}` : "address [25:0]"}
      />
      <WireLabel at={[SPINE_X + 6, FIELD.target]} text="Instruction [25–0]" />
      <BusWidth at={[412, FIELD.target]} bits={26} />
      <OvalUnit {...JUMP_SHIFT} lines={["Shift", "left 2"]} look={look(jump)} />
      <Wire
        points={[
          [JUMP_SHIFT.cx + JUMP_SHIFT.rx, FIELD.target],
          [1125, FIELD.target],
          [1125, muxInput(JUMP_MUX, 0)[1]],
          muxInput(JUMP_MUX, 0),
        ]}
        look={look(jump)}
        bus
        title={
          v
            ? `jump address = ${hex(((v.pcPlus4 & 0xf000_0000) | (v.decoded.target << 2)) >>> 0)}`
            : "Jump address"
        }
      />
      <BusWidth at={[508, FIELD.target]} bits={28} />
      <WireLabel at={[640, FIELD.target]} text="Jump address [31–0]" />

      {/* [31–26] → Control */}
      <Wire
        points={[[SPINE_X, FIELD.op], ovalEdge(CONTROL, FIELD.op, "left")]}
        look={look(on)}
        title={v ? `opcode = ${v.decoded.opcode}` : "opcode [31:26]"}
      />
      <WireLabel at={[SPINE_X + 6, FIELD.op]} text="Instruction [31–26]" />

      {/* [25–21], [20–16], [15–11] → registers and the RegDst mux */}
      <Wire
        points={[[SPINE_X, FIELD.rs], RR1]}
        look={look(readsRs)}
        title={v ? `rs [25:21] = ${reg(v.decoded.rs)}` : "rs [25:21]"}
      />
      <WireLabel at={[SPINE_X + 6, FIELD.rs]} text="Instruction [25–21]" />
      <Wire
        points={[[SPINE_X, FIELD.rt], RR2]}
        look={look(readsRt || (writes && c?.regDst === "rt"))}
        title={v ? `rt [20:16] = ${reg(v.decoded.rt)}` : "rt [20:16]"}
      />
      <WireLabel at={[SPINE_X + 6, FIELD.rt]} text="Instruction [20–16]" />
      <Wire
        points={[[480, FIELD.rt], [480, muxInput(REG_DST, 0)[1]], muxInput(REG_DST, 0)]}
        look={look(writes && c?.regDst === "rt")}
      />
      <Dot at={[480, FIELD.rt]} look={look(writes && c?.regDst === "rt")} />
      <Wire
        points={[[SPINE_X, FIELD.rd], muxInput(REG_DST, 1)]}
        look={look(writes && c?.regDst === "rd")}
        title={v ? `rd [15:11] = ${reg(v.decoded.rd)}` : "rd [15:11]"}
      />
      <WireLabel at={[SPINE_X + 6, FIELD.rd]} text="Instruction [15–11]" />
      <Wire
        points={[[488, muxInput(REG_DST, 2)[1]], muxInput(REG_DST, 2)]}
        look={look(writes && c?.regDst === "ra")}
        title="31 ($ra, jal)"
      />
      <ValueTag at={[485, muxInput(REG_DST, 2)[1] + 4]} text="31" anchor="end" />

      {/* [15–0] → sign-extend; [5–0] → ALU control */}
      <Wire
        points={[[SPINE_X, FIELD.imm], ovalEdge(EXTEND, FIELD.imm, "left")]}
        look={look(usesImm)}
        title={v ? `immediate [15:0] = ${hex(v.decoded.imm, 4)}` : "immediate [15:0]"}
      />
      <WireLabel at={[SPINE_X + 6, FIELD.imm]} text="Instruction [15–0]" />
      <BusWidth at={[606, FIELD.imm]} bits={16} />
      <Wire
        points={[
          [590, FIELD.imm],
          [590, FIELD.funct],
          [ALU_CONTROL.cx, FIELD.funct],
          [ALU_CONTROL.cx, ALU_CONTROL.cy + ALU_CONTROL.ry],
        ]}
        look={look(rFormat && usesAlu)}
        title={v ? `funct [5:0] = ${v.decoded.funct}` : "funct [5:0]"}
      />
      <Dot at={[590, FIELD.imm]} look={look(rFormat && usesAlu)} />
      <WireLabel at={[596, FIELD.funct]} text="Instruction [5–0]" />

      {v && (
        <>
          {readsRs && <ValueTag at={[548, FIELD.rs - 6]} text={reg(v.decoded.rs)} />}
          {(readsRt || (writes && c?.regDst === "rt")) && (
            <ValueTag at={[548, FIELD.rt - 6]} text={reg(v.decoded.rt)} />
          )}
        </>
      )}

      {/* ── Control unit and its signals ───────────────────────────────────────────────── */}
      <OvalUnit {...CONTROL} lines={["Control"]} look={look(on)} />
      <Signal
        name="RegDst"
        value={c ? String(REG_DST_INPUT[c.regDst]) : null}
        route={[
          [0, SIGNAL_Y.regDst],
          [600, SIGNAL_Y.regDst],
          [600, 165],
          [395, 165],
          [395, 660],
          [muxBottom(REG_DST)[0], 660],
          muxBottom(REG_DST),
        ]}
        look={look(writes)}
        title="RegDst: rt (0), rd (1) or $ra (2)"
      />
      <Signal
        name="Jump"
        value={c ? String({ none: 0, target: 1, register: 2 }[c.jump]) : null}
        route={[
          [0, SIGNAL_Y.jump],
          [620, SIGNAL_Y.jump],
          [620, 30],
          [muxSelect(JUMP_MUX)[0], 30],
          muxSelect(JUMP_MUX),
        ]}
        look={look(jump || jr)}
        title="Jump: PC + 4 / branch (0), jump address (1) or R[rs] (2)"
      />
      <Signal
        name="Branch"
        value={bit(branch)}
        route={[[0, SIGNAL_Y.branch], [970, SIGNAL_Y.branch], [970, andTop[1]], andTop]}
        look={look(branch)}
        title="Branch (beq / bne)"
      />
      <Signal
        name="MemRead"
        value={bit(c?.memRead)}
        route={[
          [0, SIGNAL_Y.memRead],
          [1210, SIGNAL_Y.memRead],
          [1210, 665],
          [DMEM.x + DMEM.width / 2, 665],
          [DMEM.x + DMEM.width / 2, DMEM.y + DMEM.height],
        ]}
        look={look(c?.memRead === true)}
        title="MemRead"
      />
      <Signal
        name="MemtoReg"
        value={c ? String({ alu: 0, mem: 1, "pc+8": 2, sc: 3 }[c.memToReg]) : null}
        route={[
          [0, SIGNAL_Y.memToReg],
          [muxSelect(MEM_TO_REG)[0], SIGNAL_Y.memToReg],
          muxSelect(MEM_TO_REG),
        ]}
        look={look(writes)}
        title="MemtoReg: ALU result (0), memory (1), PC + 8 (2) or sc's 1 / 0 (3)"
      />
      <Signal
        name="ALUOp"
        value={c ? (rFormat ? "funct" : c.aluOp) : null}
        route={[
          [0, SIGNAL_Y.aluOp],
          [834, SIGNAL_Y.aluOp],
          [834, ALU_CONTROL.cy],
          ovalEdge(ALU_CONTROL, ALU_CONTROL.cy, "left"),
        ]}
        look={look(usesAlu)}
        title="ALUOp: the ALU operation, or 'funct' (R-format: the ALU control decodes funct)"
      />
      <Signal
        name="MemWrite"
        value={bit(c?.memWrite)}
        route={[
          [0, SIGNAL_Y.memWrite],
          [DMEM.x + DMEM.width / 2, SIGNAL_Y.memWrite],
          [DMEM.x + DMEM.width / 2, DMEM.y],
        ]}
        look={look(c?.memWrite === true)}
        title="MemWrite"
      />
      <Signal
        name="ALUSrc"
        value={c ? (c.aluSrc === "imm" ? "1" : "0") : null}
        route={[[0, SIGNAL_Y.aluSrc], [muxSelect(ALU_SRC)[0], SIGNAL_Y.aluSrc], muxSelect(ALU_SRC)]}
        look={look(usesAlu)}
        title="ALUSrc: R[rt] (0) or the extended immediate (1)"
      />
      <Signal
        name="RegWrite"
        value={bit(c?.regWrite)}
        route={[
          [0, SIGNAL_Y.regWrite],
          [660, SIGNAL_Y.regWrite],
          [660, REGS.y],
        ]}
        look={look(writes)}
        title="RegWrite"
      />
      <Signal
        name="ExtOp"
        value={c ? c.extOp : null}
        route={[
          [0, SIGNAL_Y.extOp],
          [750, SIGNAL_Y.extOp],
          [750, 668],
          [EXTEND.cx, 668],
          [EXTEND.cx, EXTEND.cy - EXTEND.ry],
        ]}
        look={look(usesImm)}
        title="ExtOp: sign or zero extension (andi, ori, lui)"
      />

      {/* ── RegDst mux, register file, sign-extend ─────────────────────────────────────── */}
      <Mux
        {...REG_DST}
        selected={writes && c ? REG_DST_INPUT[c.regDst] : null}
        inputLabels={["0", "1", "2"]}
        look={look(writes)}
        title="RegDst: which register is written"
      />
      <Wire
        points={[muxOutput(REG_DST), [550, muxOutput(REG_DST)[1]], [550, WR[1]], WR]}
        look={look(writes)}
        title={
          v?.writeRegister != null ? `write register = ${reg(v.writeRegister)}` : "Write register"
        }
      />
      <Unit {...REGS} label="" look={look(readsRs || readsRt || writes)} title="Register file" />
      {(() => {
        const l = look(readsRs || readsRt || writes);
        return (
          <>
            <PortLabel at={RR1} lines={["Read", "register 1"]} anchor="start" look={l} />
            <PortLabel at={RR2} lines={["Read", "register 2"]} anchor="start" look={l} />
            <PortLabel at={WR} lines={["Write", "register"]} anchor="start" look={l} />
            <PortLabel at={WD} lines={["Write", "data"]} anchor="start" look={l} />
            <PortLabel at={RD1} lines={["Read", "data 1"]} anchor="end" look={l} />
            <PortLabel at={RD2} lines={["Read", "data 2"]} anchor="end" look={l} />
            <text
              x={REGS.x + REGS.width - 6}
              y={REGS.y + REGS.height - 8}
              textAnchor="end"
              fontSize={FONT}
              className={`font-sans font-semibold ${TEXT[l]}`}
            >
              Registers
            </text>
          </>
        );
      })()}
      <OvalUnit
        {...EXTEND}
        lines={c?.extOp === "zero" ? ["Zero-", "extend"] : ["Sign-", "extend"]}
        look={look(usesImm)}
      />

      {/* Read data 1 → ALU A (and jr → jump mux input 2) */}
      <Wire
        points={[RD1, ALU_A]}
        look={look(readsRs && usesAlu)}
        bus
        title={v ? `R[rs] = ${hex(v.readData1)}` : "Read data 1"}
      />
      <Wire
        points={[
          [770, RD1[1]],
          [770, 410],
          [1120, 410],
          [1120, muxInput(JUMP_MUX, 2)[1]],
          muxInput(JUMP_MUX, 2),
        ]}
        look={look(jr)}
        bus
        title={v ? `R[rs] = ${hex(v.readData1)} (jr)` : "jr target"}
      />
      <Dot at={[770, RD1[1]]} look={look(jr)} />

      {/* Read data 2 → ALUSrc mux and data memory write data */}
      <Wire
        points={[RD2, muxInput(ALU_SRC, 0)]}
        look={look(readsRt && c?.aluSrc === "reg")}
        bus
        title={v ? `R[rt] = ${hex(v.readData2)}` : "Read data 2"}
      />
      <Wire
        points={[[765, RD2[1]], [765, 660], [980, 660], [980, MEM_WD[1]], MEM_WD]}
        look={look(c?.memWrite === true)}
        bus
        title={v ? `write data = ${hex(v.readData2)}` : "Write data"}
      />
      <Dot at={[765, RD2[1]]} look={look(c?.memWrite === true)} />

      {/* Extended immediate → ALUSrc mux input 1, and → shift left 2 → branch adder */}
      <Wire
        points={[
          extendOut,
          [790, extendOut[1]],
          [790, muxInput(ALU_SRC, 1)[1]],
          muxInput(ALU_SRC, 1),
        ]}
        look={look(c?.aluSrc === "imm" || branch)}
        bus
        title={v ? `extended immediate = ${hex(v.decoded.extImm)}` : "Extended immediate"}
      />
      <BusWidth at={[712, extendOut[1]]} bits={32} />
      <Wire
        points={[
          [790, muxInput(ALU_SRC, 1)[1]],
          [790, BRANCH_SHIFT.cy],
          ovalEdge(BRANCH_SHIFT, BRANCH_SHIFT.cy, "left"),
        ]}
        look={look(branch)}
        bus
        title={v ? `extended immediate = ${hex(v.decoded.extImm)}` : "Extended immediate"}
      />
      <Dot at={[790, muxInput(ALU_SRC, 1)[1]]} look={look(branch)} />
      <OvalUnit {...BRANCH_SHIFT} lines={["Shift", "left 2"]} look={look(branch)} />
      <Wire
        points={[[BRANCH_SHIFT.cx + BRANCH_SHIFT.rx, BRANCH_SHIFT.cy], branchB]}
        look={look(branch)}
        bus
        title={v ? `offset × 4 = ${hex((v.decoded.extImm << 2) >>> 0)}` : "Immediate << 2"}
      />

      {/* ── ALU, ALU control ───────────────────────────────────────────────────────────── */}
      <Mux
        {...ALU_SRC}
        selected={usesAlu && c ? (c.aluSrc === "imm" ? 1 : 0) : null}
        inputLabels={["0", "1"]}
        look={look(usesAlu)}
        title="ALUSrc: register or immediate"
      />
      <Wire points={[muxOutput(ALU_SRC), ALU_B]} look={look(usesAlu)} bus />
      <Alu {...ALU} label="ALU" look={look(usesAlu)} title="ALU" />
      <PortLabel at={ALU_ZERO} lines={["Zero"]} anchor="end" look={look(usesAlu)} />
      <PortLabel
        at={[ALU_OUT[0], ALU_OUT[1] + 22]}
        lines={["result"]}
        anchor="end"
        look={look(usesAlu)}
      />
      <OvalUnit {...ALU_CONTROL} lines={["ALU", "control"]} look={look(usesAlu)} />
      <Wire
        points={[
          [aluControlX, aluControlTop],
          [aluControlX, 598],
        ]}
        look={look(usesAlu)}
        title={c ? `ALU operation = ${c.aluOp}` : "ALU operation"}
      />

      {/* Zero → AND gate → branch mux select */}
      <Wire
        points={[ALU_ZERO, [945, ALU_ZERO[1]], [945, andBottom[1]], andBottom]}
        look={look(branch)}
        title={v ? `Zero = ${v.zero ? 1 : 0}` : "Zero"}
      />
      <AndGate
        {...AND}
        look={look(branch)}
        invertBottom={c?.branch === "ne"}
        title="Branch AND Zero (bne: not Zero): take the branch"
      />
      <Wire
        points={[andOut, [muxBottom(BRANCH_MUX)[0], andOut[1]], muxBottom(BRANCH_MUX)]}
        look={look(v?.pcSource === "branch")}
        title={v ? `PCSrc = ${v.branchTaken ? 1 : 0}` : "PCSrc"}
      />

      {/* ALU result → data memory address and MemtoReg input 0 (under the memory) */}
      <Wire
        points={[ALU_OUT, ADDRESS]}
        look={look(usesMem)}
        bus
        title={v ? `ALU result = ${hex(v.aluResult)}` : "ALU result"}
      />
      <Wire
        points={[
          [950, ALU_OUT[1]],
          [950, 645],
          [1160, 645],
          [1160, muxInput(MEM_TO_REG, 3)[1]],
          muxInput(MEM_TO_REG, 3),
        ]}
        look={look(writes && c?.memToReg === "alu")}
        bus
        title={v ? `ALU result = ${hex(v.aluResult)}` : "ALU result"}
      />
      <Dot at={[950, ALU_OUT[1]]} look={look(writes && c?.memToReg === "alu")} />

      {/* ── Branch adder, branch mux, jump mux ─────────────────────────────────────────── */}
      <Alu
        {...ADD_BRANCH}
        label="Add"
        look={look(branch)}
        title="Branch target: PC + 4 + offset × 4"
      />
      <Wire
        points={[
          branchOut,
          [1040, branchOut[1]],
          [1040, muxInput(BRANCH_MUX, 1)[1]],
          muxInput(BRANCH_MUX, 1),
        ]}
        look={look(v?.pcSource === "branch")}
        bus
        title={v ? `branch target = ${hex(v.branchTarget)}` : "Branch target"}
      />
      <Mux
        {...BRANCH_MUX}
        selected={v && !jump && !jr ? (v.pcSource === "branch" ? 1 : 0) : null}
        inputLabels={["0", "1"]}
        look={look(on && !jump && !jr)}
        title="PCSrc: PC + 4 or the branch target"
      />
      <Wire
        points={[muxOutput(BRANCH_MUX), muxInput(JUMP_MUX, 1)]}
        look={look(on && !jump && !jr)}
        bus
      />
      <Mux
        {...JUMP_MUX}
        selected={c ? PC_TARGET_INPUT[c.jump] : null}
        inputLabels={["1", "0", "2"]}
        look={look(on)}
        title="Jump: the jump address, PC + 4 / branch target, or R[rs]"
      />

      {/* ── Data memory ────────────────────────────────────────────────────────────────── */}
      <Unit {...DMEM} label="" look={look(usesMem)} title="Data memory" />
      <PortLabel at={ADDRESS} lines={["Address"]} anchor="start" look={look(usesMem)} />
      <PortLabel at={MEM_WD} lines={["Write", "data"]} anchor="start" look={look(usesMem)} />
      <PortLabel at={MEM_RD} lines={["Read", "data"]} anchor="end" look={look(usesMem)} />
      <text
        x={DMEM.x + DMEM.width - 6}
        y={DMEM.y + DMEM.height - 22}
        textAnchor="end"
        fontSize={FONT}
        className={`font-sans font-semibold ${TEXT[look(usesMem)]}`}
      >
        <tspan x={DMEM.x + DMEM.width - 6}>Data</tspan>
        <tspan x={DMEM.x + DMEM.width - 6} dy={FONT * 1.15}>
          memory
        </tspan>
      </text>
      <Wire
        points={[MEM_RD, muxInput(MEM_TO_REG, 2)]}
        look={look(c?.memRead === true)}
        bus
        title={v?.memReadData != null ? `read data = ${hex(v.memReadData)}` : "Read data"}
      />

      {/* ── MemtoReg mux → register file write data (along the bottom) ─────────────────── */}
      <Wire
        points={[[1150, muxInput(MEM_TO_REG, 0)[1]], muxInput(MEM_TO_REG, 0)]}
        look={look(c?.memToReg === "pc+8")}
        title={v ? `PC + 8 = ${hex((v.pc + 8) >>> 0)}` : "PC + 8 (jal)"}
      />
      <ValueTag at={[1148, muxInput(MEM_TO_REG, 0)[1] + 4]} text="PC+8" anchor="end" />
      <Wire
        points={[[1150, muxInput(MEM_TO_REG, 1)[1]], muxInput(MEM_TO_REG, 1)]}
        look={look(c?.memToReg === "sc")}
        title="sc: 1 if the store happened, else 0"
      />
      <ValueTag at={[1148, muxInput(MEM_TO_REG, 1)[1] + 4]} text="sc" anchor="end" />
      <Mux
        {...MEM_TO_REG}
        selected={writes && c ? MEM_TO_REG_INPUT[c.memToReg] : null}
        inputLabels={["2", "3", "1", "0"]}
        look={look(writes)}
        title="MemtoReg: what is written to the register"
      />
      <Wire
        points={[
          muxOutput(MEM_TO_REG),
          [1240, muxOutput(MEM_TO_REG)[1]],
          [1240, 760],
          [560, 760],
          [560, WD[1]],
          WD,
        ]}
        look={look(writes)}
        bus
        title={v?.writeData != null ? `write data = ${hex(v.writeData)}` : "Write data"}
      />

      {/* ── Values, drawn last so no part covers them ──────────────────────────────────── */}
      {v && (
        <>
          <ValueTag at={[PC.x + PC.width / 2, PC.y + PC.height + 16]} text={hex(v.pc, 4)} />
          <ValueTag
            at={[16, IMEM.y + IMEM.height + 22]}
            anchor="start"
            text={disassemble(v.decoded, v.pc)}
          />
          <ValueTag at={[330, PC4_Y - 6]} text={hex(v.pcPlus4, 4)} />
          <ValueTag at={[700, 12]} text={`next PC ${hex(v.nextPc, 4)}`} />
          {readsRs && <ValueTag at={[805, RD1[1] - 6]} text={hex(v.readData1)} />}
          {readsRt && (
            <ValueTag at={[RD2[0] + 2, RD2[1] - 8]} text={hex(v.readData2)} anchor="start" />
          )}
          {usesImm && (
            <ValueTag at={[720, extendOut[1] - 8]} text={hex(v.decoded.extImm)} anchor="start" />
          )}
          {usesAlu && (
            <>
              <ValueTag at={[955, 606]} text={hex(v.aluResult)} />
              <ValueTag at={[945, 440]} text={`Zero ${v.zero ? 1 : 0}`} kind="control" />
              {c && <ValueTag at={[aluControlX, 640]} text={c.aluOp} kind="control" />}
            </>
          )}
          {jump && (
            <ValueTag
              at={[880, FIELD.target - 8]}
              text={hex(((v.pcPlus4 & 0xf000_0000) | (v.decoded.target << 2)) >>> 0)}
            />
          )}
          {branch && (
            <>
              <ValueTag at={[1000, branchOut[1] - 8]} text={hex(v.branchTarget, 4)} />
              <ValueTag
                at={[AND.x + AND.width / 2, AND.y + AND.height + 14]}
                text={v.branchTaken ? "taken" : "not taken"}
                kind="control"
              />
            </>
          )}
          {v.memReadData != null && (
            <ValueTag at={[DMEM.x + DMEM.width / 2, 565]} text={`rd ${hex(v.memReadData)}`} />
          )}
          {v.memWriteData != null && (
            <ValueTag at={[DMEM.x + DMEM.width / 2, 583]} text={`wr ${hex(v.memWriteData)}`} />
          )}
          {writes && v.writeRegister !== null && v.writeData !== null && (
            <ValueTag at={[900, 760]} text={`${reg(v.writeRegister)} ← ${hex(v.writeData)}`} />
          )}
        </>
      )}

      {!v && (
        <text
          x={WIDTH / 2}
          y={HEIGHT - 2}
          textAnchor="middle"
          fontSize={14}
          className="fill-muted font-sans"
        >
          Assemble and step to see the data flow.
        </text>
      )}
    </svg>
  );
}
