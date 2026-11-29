// The single-cycle datapath (Patterson & Hennessy, extended for this instruction set), drawn
// from the values of the last executed instruction (singleCycle.step()).
//
//   PC → instruction memory → control / register file / extender → ALU → data memory
//      → MemtoReg mux → back to the register file;  PC mux (PC+4, branch, jump, jr) → PC
//
// The parts the instruction used are drawn in the accent colour; the main values are always
// shown, the others when hovering a wire.

import { REGISTER_NAMES } from "../../isa/registers.ts";
import { disassemble } from "../../simulator/decode.ts";
import type { DatapathValues } from "../../simulator/singleCycle.ts";
import { hex } from "../../utils/format.ts";
import { muxInput, muxOutput, muxSelect, type MuxBox, type Point } from "./geometry.ts";
import { Alu, Dot, Mux, SchematicDefs, Unit, ValueTag, Wire, type Look } from "./parts.tsx";

interface Props {
  /** The values of the last executed instruction; null before the first step. */
  values: DatapathValues | null;
}

// ── Layout (SVG units) ───────────────────────────────────────────────────────────────────────

const WIDTH = 1100;
const HEIGHT = 520;

const PC = { x: 40, y: 230, width: 50, height: 60 };
const ADD4 = { x: 130, y: 60, width: 40, height: 70 };
const IMEM = { x: 130, y: 210, width: 110, height: 100 };
const BUS_X = 265; // the instruction's bits fan out from here
const CONTROL = { x: 300, y: 45, width: 100, height: 60 };
const REGS = { x: 400, y: 205, width: 120, height: 170 };
const REG_DST: MuxBox = { x: 340, y: 275, height: 70, inputs: 3 };
const EXTEND = { x: 410, y: 420, width: 80, height: 40 };
const ALU_SRC: MuxBox = { x: 580, y: 300, height: 60, inputs: 2 };
const ALU = { x: 640, y: 215, width: 60, height: 150 };
const ADD_BRANCH = { x: 700, y: 39, width: 40, height: 70 };
const JUMP = { x: 840, y: 105, width: 90, height: 32 };
const DMEM = { x: 760, y: 240, width: 100, height: 180 };
const MEM_TO_REG: MuxBox = { x: 930, y: 280, height: 120, inputs: 4 };
const PC_MUX: MuxBox = { x: 1000, y: 30, height: 110, inputs: 4 };

/** Register file ports. */
const RR1: Point = [REGS.x, 230];
const RR2: Point = [REGS.x, 260];
const WR: Point = [REGS.x, 310];
const WD: Point = [REGS.x, 350];
const RD1: Point = [REGS.x + REGS.width, 240];
const RD2: Point = [REGS.x + REGS.width, 320];

/** ALU inputs (upper and lower half) and output. */
const ALU_A: Point = [ALU.x, ALU.y + ALU.height / 4];
const ALU_B: Point = [ALU.x, ALU.y + (ALU.height * 3) / 4];
const ALU_OUT: Point = [ALU.x + ALU.width, ALU.y + ALU.height / 2];

const look = (on: boolean): Look => (on ? "active" : "idle");
const reg = (n: number) => REGISTER_NAMES[n];

export function SingleCycleDatapath({ values: v }: Props) {
  const c = v?.control;
  const shape = v?.decoded.def?.operands;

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

  const pcSourceIndex = { "pc+4": 0, branch: 1, jump: 2, register: 3 } as const;
  const memToRegIndex = { alu: 0, mem: 1, "pc+8": 2, sc: 3 } as const;
  const regDstIndex = { rt: 0, rd: 1, ra: 2 } as const;

  const add4Out: Point = [ADD4.x + ADD4.width, ADD4.y + ADD4.height / 2];
  const branchOut: Point = [ADD_BRANCH.x + ADD_BRANCH.width, ADD_BRANCH.y + ADD_BRANCH.height / 2];
  const branchA: Point = [ADD_BRANCH.x, ADD_BRANCH.y + ADD_BRANCH.height / 4];
  const branchB: Point = [ADD_BRANCH.x, ADD_BRANCH.y + (ADD_BRANCH.height * 3) / 4];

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
          muxOutput(PC_MUX),
          [1045, muxOutput(PC_MUX)[1]],
          [1045, 8],
          [20, 8],
          [20, 260],
          [PC.x, 260],
        ]}
        look={look(v !== null)}
        bus
        title={v ? `next PC = ${hex(v.nextPc)}` : "next PC"}
      />
      <Unit {...PC} label="PC" look={look(v !== null)} lines={v ? [hex(v.pc, 4)] : []} />
      <Wire
        points={[
          [PC.x + PC.width, 260],
          [IMEM.x, 260],
        ]}
        look={look(v !== null)}
        bus
      />
      <Wire
        points={[
          [110, 260],
          [110, ADD4.y + ADD4.height / 4],
          [ADD4.x, ADD4.y + ADD4.height / 4],
        ]}
        look={look(v !== null)}
        bus
      />
      <Dot at={[110, 260]} look={look(v !== null)} />
      <Wire
        points={[
          [100, ADD4.y + (ADD4.height * 3) / 4],
          [ADD4.x, ADD4.y + (ADD4.height * 3) / 4],
        ]}
      />
      <ValueTag at={[96, ADD4.y + (ADD4.height * 3) / 4 + 4]} text="4" anchor="end" />
      <Alu {...ADD4} label="+" look={look(v !== null)} title="PC + 4" />
      <Unit
        {...IMEM}
        label="Instruction"
        lines={["memory"]}
        look={look(v !== null)}
        title="Instruction memory"
      />
      {v && (
        <ValueTag
          at={[IMEM.x + IMEM.width / 2, IMEM.y + IMEM.height + 40]}
          text={disassemble(v.decoded, v.pc)}
        />
      )}

      {/* PC + 4 → PC mux input 0 and the branch adder (along the top) */}
      <Wire
        points={[
          add4Out,
          [185, add4Out[1]],
          [185, 20],
          [980, 20],
          [980, muxInput(PC_MUX, 0)[1]],
          muxInput(PC_MUX, 0),
        ]}
        look={look(v?.pcSource === "pc+4")}
        bus
        title={v ? `PC + 4 = ${hex(v.pcPlus4)}` : "PC + 4"}
      />
      <Wire
        points={[[680, 20], [680, branchA[1]], branchA]}
        look={look(branch)}
        bus
        title={v ? `PC + 4 = ${hex(v.pcPlus4)}` : "PC + 4"}
      />
      <Dot at={[680, 20]} look={look(branch)} />

      {/* ── Instruction bits fan out ───────────────────────────────────────────────────── */}
      <Wire
        points={[
          [IMEM.x + IMEM.width, 260],
          [BUS_X, 260],
        ]}
        look={look(v !== null)}
        bus
        arrow={false}
      />
      <Wire
        points={[
          [BUS_X, 75],
          [BUS_X, 440],
        ]}
        look={look(v !== null)}
        bus
        arrow={false}
      />
      <Wire
        points={[
          [BUS_X, 75],
          [CONTROL.x, 75],
        ]}
        look={look(v !== null)}
        title={v ? `opcode = ${v.decoded.opcode}, funct = ${v.decoded.funct}` : "opcode [31:26]"}
      />
      <Wire
        points={[[BUS_X, RR1[1]], RR1]}
        look={look(readsRs)}
        title={v ? `rs [25:21] = ${reg(v.decoded.rs)}` : "rs [25:21]"}
      />
      <Wire
        points={[[BUS_X, RR2[1]], RR2]}
        look={look(readsRt || (writes && c?.regDst === "rt"))}
        title={v ? `rt [20:16] = ${reg(v.decoded.rt)}` : "rt [20:16]"}
      />
      <Wire
        points={[[300, RR2[1]], [300, muxInput(REG_DST, 0)[1]], muxInput(REG_DST, 0)]}
        look={look(writes && c?.regDst === "rt")}
      />
      <Dot at={[300, RR2[1]]} look={look(writes && c?.regDst === "rt")} />
      <Wire
        points={[[BUS_X, muxInput(REG_DST, 1)[1]], muxInput(REG_DST, 1)]}
        look={look(writes && c?.regDst === "rd")}
        title={v ? `rd [15:11] = ${reg(v.decoded.rd)}` : "rd [15:11]"}
      />
      <Wire
        points={[[318, muxInput(REG_DST, 2)[1]], muxInput(REG_DST, 2)]}
        look={look(writes && c?.regDst === "ra")}
      />
      <ValueTag at={[316, muxInput(REG_DST, 2)[1] + 4]} text="31" anchor="end" />
      <Wire
        points={[
          [BUS_X, 440],
          [EXTEND.x, 440],
        ]}
        look={look(usesImm)}
        title={v ? `immediate [15:0] = ${hex(v.decoded.imm, 4)}` : "immediate [15:0]"}
      />
      <Wire
        points={[
          [BUS_X, 190],
          [820, 190],
          [820, JUMP.y + JUMP.height / 2],
          [JUMP.x, JUMP.y + JUMP.height / 2],
        ]}
        look={look(jump)}
        title={v ? `address [25:0] = ${hex(v.decoded.target, 7)}` : "address [25:0]"}
      />
      {v && (
        <>
          {readsRs && <ValueTag at={[335, RR1[1] - 4]} text={`rs ${reg(v.decoded.rs)}`} />}
          {(readsRt || (writes && c?.regDst === "rt")) && (
            <ValueTag at={[335, RR2[1] - 4]} text={`rt ${reg(v.decoded.rt)}`} />
          )}
        </>
      )}

      {/* ── Control unit and its signals ───────────────────────────────────────────────── */}
      <Unit {...CONTROL} label="Control" round look={look(v !== null)} />
      {c && (
        <g>
          {[
            `RegDst=${c.regDst}`,
            `ALUSrc=${c.aluSrc}`,
            `ExtOp=${c.extOp}`,
            `ALUOp=${c.aluOp}`,
            `MemRead=${c.memRead ? 1 : 0}`,
            `MemWrite=${c.memWrite ? 1 : 0}`,
            `MemtoReg=${c.memToReg}`,
            `RegWrite=${c.regWrite ? 1 : 0}`,
            `Branch=${c.branch}`,
            `Jump=${c.jump}`,
          ].map((text, i) => (
            <ValueTag
              key={text}
              at={[i < 5 ? 410 : 505, 50 + (i % 5) * 17]}
              text={text}
              anchor="start"
              kind="control"
            />
          ))}
        </g>
      )}

      {/* ── Register file, RegDst mux, extender ────────────────────────────────────────── */}
      <Mux
        {...REG_DST}
        selected={writes && c ? regDstIndex[c.regDst] : null}
        inputLabels={["rt", "rd", "ra"]}
        look={look(writes)}
        title="RegDst: which register is written"
      />
      <Wire
        points={[muxOutput(REG_DST), [380, muxOutput(REG_DST)[1]], [380, WR[1]], WR]}
        look={look(writes)}
      />
      <Unit
        {...REGS}
        label="Registers"
        look={look(readsRs || readsRt || writes)}
        lines={writes && v?.writeRegister !== null && v ? [`write ${reg(v.writeRegister)}`] : []}
      />
      <Unit
        {...EXTEND}
        label={c?.extOp === "zero" ? "Zero-ext" : "Sign-ext"}
        round
        look={look(usesImm)}
      />

      {/* Read data 1 → ALU A (and jr → PC mux) */}
      <Wire
        points={[RD1, [600, RD1[1]], [600, ALU_A[1]], ALU_A]}
        look={look(readsRs && usesAlu)}
        bus
        title={v ? `R[rs] = ${hex(v.readData1)}` : "Read data 1"}
      />
      <Wire
        points={[
          [560, RD1[1]],
          [560, 145],
          [985, 145],
          [985, muxInput(PC_MUX, 3)[1]],
          muxInput(PC_MUX, 3),
        ]}
        look={look(jr)}
        bus
        title={v ? `R[rs] = ${hex(v.readData1)} (jr)` : "jr target"}
      />
      <Dot at={[560, RD1[1]]} look={look(jr)} />
      {v && readsRs && <ValueTag at={[560, RD1[1] - 8]} text={hex(v.readData1)} />}

      {/* Read data 2 → ALUSrc mux and data memory write data */}
      <Wire
        points={[RD2, muxInput(ALU_SRC, 0)]}
        look={look(readsRt && c?.aluSrc === "reg")}
        bus
        title={v ? `R[rt] = ${hex(v.readData2)}` : "Read data 2"}
      />
      <Wire
        points={[
          [550, RD2[1]],
          [550, 395],
          [DMEM.x, 395],
        ]}
        look={look(c?.memWrite === true)}
        bus
        title={v ? `write data = ${hex(v.readData2)}` : "Write data"}
      />
      <Dot at={[550, RD2[1]]} look={look(c?.memWrite === true)} />
      {v && readsRt && (
        <ValueTag at={[ALU_SRC.x - 2, RD2[1] - 8]} text={hex(v.readData2)} anchor="end" />
      )}

      {/* Extended immediate → ALUSrc mux, and (<< 2) → branch adder */}
      <Wire
        points={[
          [EXTEND.x + EXTEND.width, 440],
          [560, 440],
          [560, muxInput(ALU_SRC, 1)[1]],
          muxInput(ALU_SRC, 1),
        ]}
        look={look(c?.aluSrc === "imm")}
        bus
        title={v ? `extended immediate = ${hex(v.decoded.extImm)}` : "Extended immediate"}
      />
      <Wire
        points={[[560, 440], [620, 440], [620, branchB[1]], branchB]}
        look={look(branch)}
        bus
        title={v ? `offset × 4 = ${hex((v.decoded.extImm << 2) >>> 0)}` : "Immediate << 2"}
      />
      <Dot at={[560, 440]} look={look(branch)} />
      <ValueTag at={[662, branchB[1] - 4]} text="<<2" />

      {/* ── ALU ────────────────────────────────────────────────────────────────────────── */}
      <Mux
        {...ALU_SRC}
        selected={usesAlu && c ? (c.aluSrc === "imm" ? 1 : 0) : null}
        inputLabels={["0", "1"]}
        look={look(usesAlu)}
        title="ALUSrc: register or immediate"
      />
      <Wire
        points={[muxOutput(ALU_SRC), [615, muxOutput(ALU_SRC)[1]], [615, ALU_B[1]], ALU_B]}
        look={look(usesAlu)}
        bus
      />
      <Alu {...ALU} label={c ? c.aluOp.toUpperCase() : "ALU"} look={look(usesAlu)} title="ALU" />
      {v && usesAlu && (
        <ValueTag
          at={[ALU_OUT[0] + 30, ALU.y + 18]}
          text={`zero=${v.zero ? 1 : 0}${v.overflow ? " ovf" : ""}`}
          kind="control"
        />
      )}

      {/* ALU result → data memory address and MemtoReg input 0 */}
      <Wire
        points={[ALU_OUT, [DMEM.x, ALU_OUT[1]]]}
        look={look(usesMem)}
        bus
        title={v ? `ALU result = ${hex(v.aluResult)}` : "ALU result"}
      />
      <Wire
        points={[
          [730, ALU_OUT[1]],
          [730, 455],
          [910, 455],
          [910, muxInput(MEM_TO_REG, 0)[1]],
          muxInput(MEM_TO_REG, 0),
        ]}
        look={look(writes && c?.memToReg === "alu")}
        bus
        title={v ? `ALU result = ${hex(v.aluResult)}` : "ALU result"}
      />
      <Dot at={[730, ALU_OUT[1]]} look={look(writes && c?.memToReg === "alu")} />

      {/* ── Branch target, jump target ─────────────────────────────────────────────────── */}
      <Alu
        {...ADD_BRANCH}
        label="+"
        look={look(branch)}
        title="Branch target: PC + 4 + offset × 4"
      />
      <Wire
        points={[branchOut, muxInput(PC_MUX, 1)]}
        look={look(v?.pcSource === "branch")}
        bus
        title={v ? `branch target = ${hex(v.branchTarget)}` : "Branch target"}
      />
      <Unit
        {...JUMP}
        label="Jump address"
        look={look(jump)}
        title="(PC + 4)[31:28] : address : 00"
      />
      <Wire
        points={[
          [JUMP.x + JUMP.width, JUMP.y + JUMP.height / 2],
          [970, JUMP.y + JUMP.height / 2],
          [970, muxInput(PC_MUX, 2)[1]],
          muxInput(PC_MUX, 2),
        ]}
        look={look(jump)}
        bus
      />

      {/* ── PC mux ─────────────────────────────────────────────────────────────────────── */}
      <Mux
        {...PC_MUX}
        selected={v ? pcSourceIndex[v.pcSource] : null}
        inputLabels={["+4", "br", "j", "jr"]}
        look={look(v !== null)}
        title="PC source: PC + 4, branch target, jump target or R[rs]"
      />
      {v && (
        <>
          <ValueTag
            at={[muxSelect(PC_MUX)[0], PC_MUX.y - 8]}
            text={`PCSrc=${v.pcSource}`}
            kind="control"
          />
          <ValueTag at={[1060, muxOutput(PC_MUX)[1] + 22]} text={hex(v.nextPc, 4)} />
          {branch && (
            <ValueTag
              at={[ADD_BRANCH.x + 20, ADD_BRANCH.y + ADD_BRANCH.height + 14]}
              text={v.branchTaken ? "taken" : "not taken"}
              kind="control"
            />
          )}
        </>
      )}

      {/* ── Data memory ────────────────────────────────────────────────────────────────── */}
      <Unit {...DMEM} label="Data" lines={["memory"]} look={look(usesMem)} />
      <Wire
        points={[
          [DMEM.x + DMEM.width, 320],
          [900, 320],
          [900, muxInput(MEM_TO_REG, 1)[1]],
          muxInput(MEM_TO_REG, 1),
        ]}
        look={look(c?.memRead === true)}
        bus
        title={v?.memReadData != null ? `read data = ${hex(v.memReadData)}` : "Read data"}
      />

      {/* ── MemtoReg mux → register file write data (along the bottom) ─────────────────── */}
      <Wire
        points={[[895, muxInput(MEM_TO_REG, 2)[1]], muxInput(MEM_TO_REG, 2)]}
        look={look(c?.memToReg === "pc+8")}
      />
      <ValueTag at={[893, muxInput(MEM_TO_REG, 2)[1] + 4]} text="PC+8" anchor="end" />
      <Wire
        points={[[895, muxInput(MEM_TO_REG, 3)[1]], muxInput(MEM_TO_REG, 3)]}
        look={look(c?.memToReg === "sc")}
      />
      <ValueTag at={[893, muxInput(MEM_TO_REG, 3)[1] + 4]} text="sc 1/0" anchor="end" />
      <Mux
        {...MEM_TO_REG}
        selected={writes && c ? memToRegIndex[c.memToReg] : null}
        inputLabels={["alu", "mem", "+8", "sc"]}
        look={look(writes)}
        title="MemtoReg: what is written to the register"
      />
      <Wire
        points={[
          muxOutput(MEM_TO_REG),
          [1070, muxOutput(MEM_TO_REG)[1]],
          [1070, 500],
          [380, 500],
          [380, WD[1]],
          WD,
        ]}
        look={look(writes)}
        bus
        title={v?.writeData != null ? `write data = ${hex(v.writeData)}` : "Write data"}
      />
      {v && writes && v.writeRegister !== null && v.writeData !== null && (
        <ValueTag at={[720, 500]} text={`${reg(v.writeRegister)} ← ${hex(v.writeData)}`} />
      )}

      {/* Values drawn last so no box covers them */}
      {v && usesAlu && <ValueTag at={[755, ALU_OUT[1] - 8]} text={hex(v.aluResult)} anchor="end" />}
      {v?.memReadData != null && (
        <ValueTag at={[DMEM.x + DMEM.width / 2, 345]} text={`rd ${hex(v.memReadData)}`} />
      )}
      {v?.memWriteData != null && (
        <ValueTag at={[DMEM.x + DMEM.width / 2, 365]} text={`wr ${hex(v.memWriteData)}`} />
      )}

      {!v && (
        <text
          x={WIDTH / 2}
          y={HEIGHT - 4}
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
