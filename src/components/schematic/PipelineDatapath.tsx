// The pipelined datapath, drawn like Patterson & Hennessy's full pipeline figures (4.65 "Example:
// Branch Taken", with the control fields and port names of 4.51): the five stages, the IF/ID,
// ID/EX, EX/MEM and MEM/WB registers with their WB / M / EX control fields, the hazard detection
// unit, the control mux that inserts bubbles, the forwarding unit and its muxes.
//
// Drawn from the pipeline state after the last clock cycle:
// - Above each stage: the instruction that was in it during the last cycle.
// - Pipeline registers show the instruction they now hold (hover), striped when the pipeline
//   stalled and red when their instruction was flushed.
// - Values shown are the ones latched in the pipeline registers at the end of the cycle; WB shows
//   what MEM/WB will write back.
// - Forwarding paths are drawn in the forwarding colour when used; the hazard unit and its
//   PCWrite / IF/IDWrite / bubble signals light up on a stall.
//
// Additions to the book's figure, for this simulator:
// - The branch hardware follows the setting: compared in ID ("=", as in the book's figure), or
//   in EX / MEM (adder in EX and Branch AND Zero, as in the book's earlier figure).
// - A BTB in IF predicts taken branches; the PC mux takes PC + 4, the BTB's target, the target
//   from ID (branch, j / jal, jr) or the branch redirect from EX / MEM.
// - RegDst has a third input, 31 (jal); MemtoReg has PC + 8 (jal) and sc's 1 / 0.

import { REGISTER_NAMES } from "../../isa/registers.ts";
import { disassemble } from "../../simulator/decode.ts";
import {
  STAGES,
  type ForwardSource,
  type PipelineState,
  type Stage,
} from "../../simulator/pipeline/types.ts";
import { hex } from "../../utils/format.ts";
import {
  muxBottom,
  muxInput,
  muxOutput,
  muxSelect,
  ovalEdge,
  ovalTop,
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
  PipeRegister,
  PortLabel,
  SchematicDefs,
  Unit,
  ValueTag,
  Wire,
  WireLabel,
  type Look,
} from "./parts.tsx";

interface Props {
  /** The pipeline after the last cycle; null when no program is loaded. */
  state: PipelineState | null;
}

// ── Layout (SVG units) ───────────────────────────────────────────────────────────────────────

const WIDTH = 1640;
const HEIGHT = 880;

/** Pipeline registers: x of each, the data part from BAR_TOP to BAR_BOTTOM. */
const REG_W = 24;
const IF_ID = 300;
const ID_EX = 790;
const EX_MEM = 1170;
const MEM_WB = 1440;
const BAR_TOP = 200;
const BAR_BOTTOM = 800;
const out = (x: number) => x + REG_W;

/** Control fields: centre y of WB / M / EX in each register (24 high, stacked above BAR_TOP). */
const ID_EX_WB = 140;
const ID_EX_M = 164;
const ID_EX_EX = 188;
const EX_MEM_WB = 164;
const EX_MEM_M = 188;
const MEM_WB_WB = 188;

/** Centre of each stage, for its header. */
const STAGE_X: Record<Stage, number> = { IF: 150, ID: 545, EX: 990, MEM: 1310, WB: 1550 };

/** Header badge colours (written out in full so Tailwind finds them). */
const STAGE_FILL: Record<Stage, string> = {
  IF: "fill-stage-if",
  ID: "fill-stage-id",
  EX: "fill-stage-ex",
  MEM: "fill-stage-mem",
  WB: "fill-stage-wb",
};

/** Lines along the top back to the PC mux / register file. */
const TOP_EXMEM_REDIRECT = 50;
const TOP_ID_REDIRECT = 58;
const TOP_REG_WRITE = 66;

// IF
const PC = { x: 84, y: 420, width: 36, height: 70 };
const PC_Y = 455;
const IMEM = { x: 150, y: 400, width: 120, height: 130 };
const INSTR_Y = 470;
const ADD4 = { x: 160, y: 175, width: 40, height: 80 };
const PC4_Y = 215;
const BTB = { x: 112, y: 104, width: 90, height: 34 };

// ID
const SPINE_X = 335;
const HAZARD = { x: 346, y: 68, width: 184, height: 48 };
const CONTROL: Oval = { cx: 420, cy: 160, rx: 34, ry: 38 };
const CONTROL_MUX: MuxBox = { x: 700, y: 130, height: 60, inputs: 2 };
const REGS = { x: 480, y: 310, width: 140, height: 190 };
const RR1: Point = [REGS.x, 338];
const RR2: Point = [REGS.x, 380];
const WR: Point = [REGS.x, 430];
const WD: Point = [REGS.x, 470];
const RD1: Point = [REGS.x + REGS.width, 338];
const RD2: Point = [REGS.x + REGS.width, 448];
const EXTEND: Oval = { cx: 540, cy: 580, rx: 36, ry: 22 };
const JUMP = { x: 490, y: 610, width: 112, height: 28 };
const TARGET_MUX: MuxBox = { x: 740, y: 230, height: 90, inputs: 3 };
/** Forwarding EX/MEM → ID: up along FWD_ID_X, into "=" and onto the jr input at FWD_ID_JR_Y. */
const FWD_ID_X = 745;
const FWD_ID_JR_Y = 328;
const ADD_ID = { x: 685, y: muxInput(TARGET_MUX, 0)[1] - 32, width: 40, height: 64 };
const SHIFT_ID: Oval = { cx: 650, cy: ADD_ID.y + 48, rx: 20, ry: 14 };
const EQUAL: Oval = { cx: 700, cy: 393, rx: 13, ry: 17 };
/** Register numbers carried to ID/EX. */
const FIELD_RS = 690;
const FIELD_RT = 720;
const FIELD_RD = 740;

// EX
const FWD_A: MuxBox = { x: 856, y: 320, height: 72, inputs: 3 };
const FWD_B: MuxBox = { x: 856, y: 430, height: 72, inputs: 3 };
const ALU_SRC: MuxBox = { x: 914, y: 446, height: 60, inputs: 2 };
const ALU = { x: 956, y: 296, width: 70, height: 240 };
const ALU_A: Point = [ALU.x, ALU.y + ALU.height / 4];
const ALU_B: Point = [ALU.x, ALU.y + (ALU.height * 3) / 4];
const ALU_OUT: Point = [ALU.x + ALU.width, ALU.y + ALU.height / 2];
const ALU_ZERO: Point = [ALU.x + ALU.width, ALU.y + 84];
const ALU_CONTROL: Oval = { cx: 991, cy: 580, rx: 36, ry: 20 };
const STORE_Y = 550;
const FORWARDING = { x: 958, y: 640, width: 136, height: 46 };
const REG_DST: MuxBox = { x: 914, y: 700, height: 80, inputs: 3 };
const ADD_EX = { x: 1050, y: 225, width: 40, height: 64 };
const SHIFT_EX: Oval = { cx: 1000, cy: ADD_EX.y + 48, rx: 20, ry: 14 };
const AND_EX = { x: 1110, y: 322, width: 34, height: 34 };

// MEM
const DMEM = { x: 1258, y: 390, width: 100, height: 190 };
const ADDRESS: Point = [DMEM.x, ALU_OUT[1]];
const MEM_WD: Point = [DMEM.x, STORE_Y];
const MEM_RD: Point = [DMEM.x + DMEM.width, 470];
const AND_MEM = { x: 1232, y: 320, width: 34, height: 34 };
const ALU_RESULT_Y = 620; // ALU result carried to MEM/WB

// WB
const MEM_TO_REG: MuxBox = { x: 1530, y: 380, height: 150, inputs: 4 };

// Feedback along the bottom
const FWD_EX_MEM_Y = 815; // EX/MEM ALU result → forwarding muxes
const FWD_MEM_WB_Y = 830; // write-back value → forwarding muxes
const WB_REG_Y = 840; // write register → register file
const WB_DATA_Y = 850; // write data → register file

/** Forwarding mux inputs top to bottom, as in the book: 00 ID/EX, 01 MEM/WB, 10 EX/MEM. */
const FWD_INPUT: Record<ForwardSource, number> = { none: 0, "MEM/WB": 1, "EX/MEM": 2 };
/** MemtoReg inputs top to bottom. */
const MEM_TO_REG_INPUT = { "pc+8": 0, sc: 1, mem: 2, alu: 3 } as const;
const REG_DST_INPUT = { rt: 0, rd: 1, ra: 2 } as const;

const look = (on: boolean): Look => (on ? "active" : "idle");
const reg = (n: number) => REGISTER_NAMES[n];

/** The input at height `y` of an AND gate box (1/4 or 3/4 of its height). */
const andInput = (g: typeof AND_EX, which: "top" | "bottom"): Point => [
  g.x,
  g.y + (which === "top" ? g.height / 4 : (g.height * 3) / 4),
];
const andOutput = (g: typeof AND_EX): Point => [g.x + g.width, g.y + g.height / 2];

export function PipelineDatapath({ state }: Props) {
  const record = state?.trace.at(-1) ?? null;
  const textOf = (id: number | null | undefined) =>
    id === null || id === undefined
      ? null
      : (state?.traceInstructions.find((instruction) => instruction.id === id)?.text ?? null);

  /** The stage held an instruction during the last cycle (and it wasn't flushed). */
  const busy = (stage: Stage) => {
    const id = record?.stages[stage];
    return id !== null && id !== undefined && !record?.flushed.includes(id);
  };

  /** A register whose incoming instruction was flushed this cycle. */
  const flushedInto = (stageBefore: Stage) => {
    const id = record?.stages[stageBefore];
    return id !== null && id !== undefined && record?.flushed.includes(id) === true;
  };

  const ifId = state?.ifId ?? null;
  const idEx = state?.idEx ?? null;
  const exMem = state?.exMem ?? null;
  const memWb = state?.memWb ?? null;
  const settings = state?.settings;
  const branchStage = settings?.branchStage ?? "ID";
  const stalled = record?.stall !== null && record?.stall !== undefined;

  // What each stage did (the instruction it handed on)
  const id = idEx?.control; // ID → ID/EX (null on a stall: a bubble)
  const ex = exMem?.control; // EX → EX/MEM
  const mem = memWb?.control; // MEM → MEM/WB (and WB next)
  const idOn = busy("ID");
  /** ID latched an instruction into ID/EX (not a stall bubble). */
  const idPasses = idEx !== null && idOn;
  const exOn = busy("EX") && ex !== undefined;
  const memOn = busy("MEM") && mem !== undefined;
  const writes = mem?.regWrite === true;

  // Forwarding
  const fwdA = record?.forwardA ?? "none";
  const fwdB = record?.forwardB ?? "none";
  const forwarding = fwdA !== "none" || fwdB !== "none";
  const fromExMem = fwdA === "EX/MEM" || fwdB === "EX/MEM";
  const fromMemWb = fwdA === "MEM/WB" || fwdB === "MEM/WB";
  // Forwarding into ID (always from EX/MEM): the comparator of a branch resolved in ID, or jr
  const fwdIdA = record?.forwardIdA ?? "none";
  const fwdIdB = record?.forwardIdB ?? "none";
  const idForwarding = fwdIdA !== "none" || fwdIdB !== "none";
  const jrForward = fwdIdA !== "none" && idEx?.control.jump === "register";
  const compareForward = idForwarding && !jrForward;

  // Branches and jumps: which stage resolved one this cycle, and whether it redirected the PC
  const resolved = record?.resolved ?? null;
  const resolvedStage: Stage | null = resolved
    ? (STAGES.find((stage) => record?.stages[stage] === resolved.id) ?? null)
    : null;
  const resolvedInstruction =
    [idEx, exMem, memWb].find((slot) => slot !== null && slot.id === resolved?.id) ?? null;
  const resolvedJump = resolvedInstruction?.control.jump ?? "none";
  const redirected = resolved?.mispredicted === true;
  const idRedirect = redirected && resolvedStage === "ID";
  const lateRedirect = redirected && resolvedStage !== "ID";
  const idBranch = branchStage === "ID";
  const idDecides = resolvedStage === "ID";

  /** PC mux inputs: PC + 4, BTB target, target from ID, branch redirect from EX / MEM. */
  const pcMux: MuxBox = { x: 48, y: 395, height: 120, inputs: idBranch ? 3 : 4 };
  const pcSelected = !state
    ? null
    : redirected
      ? idRedirect
        ? 2
        : 3
      : stalled
        ? null
        : ifId?.predictedTaken
          ? 1
          : 0;
  const targetSelected = idDecides
    ? resolvedJump === "target"
      ? 1
      : resolvedJump === "register"
        ? 2
        : 0
    : null;

  // Where the late (EX / MEM) branch redirect leaves its stage
  const lateRedirectX = branchStage === "EX" ? 1124 : 1276;

  const resolvedTag = resolved
    ? `${resolvedJump !== "none" ? "jump" : resolved.taken ? "taken" : "not taken"}${resolved.mispredicted ? " ✗ flush" : " ✓"}`
    : null;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Pipelined datapath"
    >
      <SchematicDefs />

      {/* ── Stage headers: the instruction in each stage during the last cycle ──────────── */}
      {STAGES.map((stage) => {
        const inStage = record?.stages[stage];
        const text = textOf(inStage);
        const flushed =
          inStage !== null && inStage !== undefined && record?.flushed.includes(inStage);
        const stall = stage === "ID" && stalled;
        return (
          <g key={stage}>
            <rect
              x={STAGE_X[stage] - 22}
              y={4}
              width={44}
              height={FONT * 1.4}
              rx={3}
              className={STAGE_FILL[stage]}
            />
            <text
              x={STAGE_X[stage]}
              y={4 + FONT * 1.05}
              textAnchor="middle"
              fontSize={FONT}
              className="fill-white font-sans font-semibold"
            >
              {stage}
            </text>
            <text
              x={stage === "WB" ? WIDTH - 4 : STAGE_X[stage]}
              y={38}
              textAnchor={stage === "WB" ? "end" : "middle"}
              fontSize={FONT}
              className={`font-mono ${text ? (flushed ? "fill-flush line-through" : "fill-text") : "fill-muted"}`}
            >
              {text ?? "(bubble)"}
              {stall ? " — stall" : ""}
              {flushed ? " — flushed" : ""}
            </text>
          </g>
        );
      })}
      {[IF_ID, ID_EX, EX_MEM, MEM_WB].map((x) => (
        <line
          key={x}
          x1={x + REG_W / 2}
          y1={2}
          x2={x + REG_W / 2}
          y2={44}
          className="stroke-border"
          strokeWidth={1}
          strokeDasharray="4 3"
        />
      ))}

      {/* ── Pipeline registers ─────────────────────────────────────────────────────────── */}
      <PipeRegister
        x={IF_ID}
        y={BAR_TOP}
        height={BAR_BOTTOM - BAR_TOP}
        width={REG_W}
        label="IF/ID"
        labelDx={-28}
        holds={ifId ? disassemble(ifId.decoded, ifId.pc) : null}
        state={flushedInto("IF") ? "flushed" : stalled ? "stalled" : null}
      />
      <PipeRegister
        x={ID_EX}
        y={BAR_TOP}
        height={BAR_BOTTOM - BAR_TOP}
        width={REG_W}
        label="ID/EX"
        sections={["WB", "M", "EX"]}
        holds={idEx ? disassemble(idEx.decoded, idEx.pc) : null}
        state={flushedInto("ID") ? "flushed" : null}
      />
      <PipeRegister
        x={EX_MEM}
        y={BAR_TOP}
        height={BAR_BOTTOM - BAR_TOP}
        width={REG_W}
        label="EX/MEM"
        sections={["WB", "M"]}
        holds={exMem ? disassemble(exMem.decoded, exMem.pc) : null}
        state={flushedInto("EX") ? "flushed" : null}
      />
      <PipeRegister
        x={MEM_WB}
        y={BAR_TOP}
        height={BAR_BOTTOM - BAR_TOP}
        width={REG_W}
        label="MEM/WB"
        sections={["WB"]}
        holds={memWb ? disassemble(memWb.decoded, memWb.pc) : null}
      />

      {/* ── IF ─────────────────────────────────────────────────────────────────────────── */}
      <Mux
        {...pcMux}
        selected={pcSelected}
        inputLabels={idBranch ? ["0", "1", "2"] : ["0", "1", "2", "3"]}
        look={look(state !== null && !stalled)}
        title="Next PC: PC + 4 (0), the BTB's target (1), the target from ID (2) or the branch redirect from EX / MEM (3)"
      />
      <Wire points={[muxOutput(pcMux), [PC.x, PC_Y]]} look={look(state !== null && !stalled)} bus />
      <Unit {...PC} label="PC" look={look(busy("IF"))} />
      <Wire
        points={[
          [PC.x + PC.width, PC_Y],
          [IMEM.x, PC_Y],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Wire
        points={[
          [132, PC_Y],
          [132, ADD4.y + ADD4.height / 4],
          [ADD4.x, ADD4.y + ADD4.height / 4],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Dot at={[132, PC_Y]} look={look(busy("IF"))} />
      <Wire
        points={[
          [132, ADD4.y + ADD4.height / 4],
          [132, BTB.y + BTB.height],
        ]}
        look={look(busy("IF") && (settings?.prediction ?? "none") !== "none")}
        bus
        title="PC → BTB lookup"
      />
      <Dot at={[132, ADD4.y + ADD4.height / 4]} look={look(busy("IF"))} />
      <Wire
        points={[
          [144, ADD4.y + (ADD4.height * 3) / 4],
          [ADD4.x, ADD4.y + (ADD4.height * 3) / 4],
        ]}
      />
      <ValueTag at={[141, ADD4.y + (ADD4.height * 3) / 4 + 4]} text="4" anchor="end" />
      <Alu {...ADD4} label="Add" look={look(busy("IF"))} title="PC + 4" />
      <Unit
        {...BTB}
        label="BTB"
        look={look(ifId?.predictedTaken === true)}
        title="Branch target buffer: predicts taken branches in IF"
      />
      <Wire
        points={[
          [BTB.x, BTB.y + BTB.height / 2],
          [32, BTB.y + BTB.height / 2],
          [32, muxInput(pcMux, 1)[1]],
          muxInput(pcMux, 1),
        ]}
        look={look(ifId?.predictedTaken === true && !redirected && !stalled)}
        bus
        title="Predicted target (BTB)"
      />
      <Unit {...IMEM} label="" look={look(busy("IF"))} title="Instruction memory" />
      <PortLabel
        at={[IMEM.x, PC_Y]}
        lines={["Read", "address"]}
        anchor="start"
        look={look(busy("IF"))}
      />
      <text
        x={IMEM.x + IMEM.width / 2}
        y={IMEM.y + IMEM.height - 26}
        textAnchor="middle"
        fontSize={FONT}
        className={`font-sans font-semibold ${busy("IF") ? "fill-text" : "fill-muted"}`}
      >
        <tspan x={IMEM.x + IMEM.width / 2}>Instruction</tspan>
        <tspan x={IMEM.x + IMEM.width / 2} dy={FONT * 1.15}>
          memory
        </tspan>
      </text>
      <Wire
        points={[
          [IMEM.x + IMEM.width, INSTR_Y],
          [IF_ID, INSTR_Y],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Wire
        points={[
          [ADD4.x + ADD4.width, PC4_Y],
          [IF_ID, PC4_Y],
        ]}
        look={look(busy("IF"))}
        bus
        title="PC + 4"
      />
      <Wire
        points={[
          [240, PC4_Y],
          [240, 165],
          [40, 165],
          [40, muxInput(pcMux, 0)[1]],
          muxInput(pcMux, 0),
        ]}
        look={look(pcSelected === 0)}
        bus
        title="PC + 4"
      />
      <Dot at={[240, PC4_Y]} look={look(busy("IF"))} />

      {/* ── ID: hazard detection unit ──────────────────────────────────────────────────── */}
      <Unit
        {...HAZARD}
        label="Hazard detection unit"
        lines={stalled && record?.stall ? [`stall: ${record.stall.reason}`] : []}
        look={look(stalled)}
        title="Stalls the instruction in ID when a value it needs isn't ready: holds the PC and IF/ID, and sends a bubble into ID/EX"
      />
      <Wire
        points={[
          [HAZARD.x, 80],
          [PC.x + PC.width / 2, 80],
          [PC.x + PC.width / 2, PC.y],
        ]}
        look={look(stalled)}
        title={stalled ? "PCWrite = 0 (hold the PC)" : "PCWrite"}
      />
      <WireLabel at={[200, 80]} text="PCWrite" kind="control" />
      <Wire
        points={[
          [HAZARD.x, 108],
          [IF_ID + REG_W / 2, 108],
          [IF_ID + REG_W / 2, BAR_TOP],
        ]}
        look={look(stalled)}
        title={stalled ? "IF/IDWrite = 0 (hold IF/ID)" : "IF/IDWrite"}
      />
      <Wire
        points={[
          [SPINE_X, 94],
          [HAZARD.x, 94],
        ]}
        look={look(idOn || stalled)}
        title="IF/ID.RegisterRs, IF/ID.RegisterRt"
      />
      <Wire
        points={[
          [822, ID_EX_M],
          [822, 82],
          [HAZARD.x + HAZARD.width, 82],
        ]}
        look={look(stalled && record?.stall?.reason === "load-use")}
        title="ID/EX.MemRead"
      />
      <Dot at={[822, ID_EX_M]} look={look(stalled && record?.stall?.reason === "load-use")} />
      <WireLabel at={[640, 82]} text="ID/EX.MemRead" kind="control" />
      <Wire
        points={[
          [828, FIELD_RT],
          [828, 96],
          [HAZARD.x + HAZARD.width, 96],
        ]}
        look={look(stalled)}
        title="ID/EX.RegisterRt"
      />
      <Dot at={[828, FIELD_RT]} look={look(stalled)} />
      <Wire
        points={[
          [HAZARD.x + HAZARD.width, 110],
          [muxSelect(CONTROL_MUX)[0], 110],
          muxSelect(CONTROL_MUX),
        ]}
        look={look(stalled)}
        title={stalled ? "Bubble: zero the control signals" : "Control mux select"}
      />

      {/* ── ID: instruction fields, control, control mux ───────────────────────────────── */}
      <Wire
        points={[
          [out(IF_ID), INSTR_Y],
          [SPINE_X, INSTR_Y],
        ]}
        look={look(idOn || stalled)}
        bus
        arrow={false}
      />
      <Wire
        points={[
          [SPINE_X, 94],
          [SPINE_X, FIELD_RD],
        ]}
        look={look(idOn || stalled)}
        bus
        arrow={false}
      />
      {[
        INSTR_Y,
        CONTROL.cy,
        RR1[1],
        RR2[1],
        EXTEND.cy,
        JUMP.y + JUMP.height / 2,
        FIELD_RS,
        FIELD_RT,
      ].map((y) => (
        <Dot key={y} at={[SPINE_X, y]} look={look(idOn || stalled)} />
      ))}
      <Wire
        points={[[SPINE_X, CONTROL.cy], ovalEdge(CONTROL, CONTROL.cy, "left")]}
        look={look(idOn)}
        title="opcode [31:26]"
      />
      <OvalUnit {...CONTROL} lines={["Control"]} look={look(idOn)} />
      <Wire
        points={[ovalEdge(CONTROL, muxInput(CONTROL_MUX, 0)[1]), muxInput(CONTROL_MUX, 0)]}
        look={look(idOn && !stalled)}
        bus
        title="control signals"
      />
      <Wire
        points={[[686, muxInput(CONTROL_MUX, 1)[1]], muxInput(CONTROL_MUX, 1)]}
        look={look(stalled)}
      />
      <ValueTag at={[683, muxInput(CONTROL_MUX, 1)[1] + 4]} text="0" anchor="end" />
      <Mux
        {...CONTROL_MUX}
        selected={idOn ? (stalled ? 1 : 0) : null}
        inputLabels={["", ""]}
        look={look(idOn)}
        title="Control mux: the control signals, or 0 (a bubble) on a stall"
      />
      <Wire
        points={[muxOutput(CONTROL_MUX), [760, muxOutput(CONTROL_MUX)[1]]]}
        look={look(idOn)}
        bus
        arrow={false}
      />
      <Wire
        points={[
          [760, ID_EX_WB],
          [760, ID_EX_EX],
        ]}
        look={look(idOn)}
        bus
        arrow={false}
      />
      {[ID_EX_WB, ID_EX_M, ID_EX_EX].map((y) => (
        <Wire
          key={y}
          points={[
            [760, y],
            [ID_EX, y],
          ]}
          look={look(idOn)}
          bus
        />
      ))}

      {/* ── ID: register file, sign-extend, jump address ───────────────────────────────── */}
      <Wire points={[[SPINE_X, RR1[1]], RR1]} look={look(idOn)} title="rs [25:21]" />
      <WireLabel at={[SPINE_X + 6, RR1[1]]} text="Instruction [25–21]" />
      <Wire points={[[SPINE_X, RR2[1]], RR2]} look={look(idOn)} title="rt [20:16]" />
      <WireLabel at={[SPINE_X + 6, RR2[1]]} text="Instruction [20–16]" />
      <Unit {...REGS} label="" look={look(idOn || writes)} title="Register file" />
      {(() => {
        const l = look(idOn || writes);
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
              className={`font-sans font-semibold ${l === "active" ? "fill-text" : "fill-muted"}`}
            >
              Registers
            </text>
          </>
        );
      })()}
      <Wire
        points={[RD1, [ID_EX, RD1[1]]]}
        look={look(idPasses)}
        bus
        title={idEx ? `R[rs] = ${hex(idEx.readData1)}` : "Read data 1"}
      />
      <Wire
        points={[RD2, [ID_EX, RD2[1]]]}
        look={look(idPasses)}
        bus
        title={idEx ? `R[rt] = ${hex(idEx.readData2)}` : "Read data 2"}
      />
      <Wire
        points={[[SPINE_X, EXTEND.cy], ovalEdge(EXTEND, EXTEND.cy, "left")]}
        look={look(idOn)}
        title="immediate [15:0]"
      />
      <WireLabel at={[SPINE_X + 6, EXTEND.cy]} text="Instruction [15–0]" />
      <BusWidth at={[490, EXTEND.cy]} bits={16} />
      <OvalUnit
        {...EXTEND}
        lines={id?.extOp === "zero" ? ["Zero-", "extend"] : ["Sign-", "extend"]}
        look={look(idOn)}
      />
      <Wire
        points={[
          [EXTEND.cx + EXTEND.rx, EXTEND.cy],
          [ID_EX, EXTEND.cy],
        ]}
        look={look(idPasses)}
        bus
        title={idEx ? `extended immediate = ${hex(idEx.decoded.extImm)}` : "Extended immediate"}
      />
      <BusWidth at={[592, EXTEND.cy]} bits={32} />
      <Wire
        points={[
          [SPINE_X, JUMP.y + JUMP.height / 2],
          [JUMP.x, JUMP.y + JUMP.height / 2],
        ]}
        look={look(resolvedJump === "target" && idDecides)}
        title="address [25:0]"
      />
      <WireLabel at={[SPINE_X + 6, JUMP.y + JUMP.height / 2]} text="Instruction [25–0]" />
      <Unit
        {...JUMP}
        label="Jump address"
        look={look(resolvedJump === "target" && idDecides)}
        title="(PC + 4)[31:28] : address : 00"
      />
      <Wire
        points={[
          [out(IF_ID), PC4_Y],
          [ID_EX, PC4_Y],
        ]}
        look={look(idPasses)}
        bus
        title="PC + 4"
      />

      {/* Register numbers to ID/EX (hazard detection and forwarding use them in EX) */}
      <Wire
        points={[
          [SPINE_X, FIELD_RS],
          [ID_EX, FIELD_RS],
        ]}
        look={look(idPasses)}
        title="rs"
      />
      <WireLabel at={[600, FIELD_RS]} text="IF/ID.RegisterRs" />
      <Wire
        points={[
          [SPINE_X, FIELD_RT],
          [ID_EX, FIELD_RT],
        ]}
        look={look(idPasses)}
        title="rt"
      />
      <WireLabel at={[600, FIELD_RT]} text="IF/ID.RegisterRt" />
      <Wire
        points={[
          [SPINE_X, FIELD_RD],
          [ID_EX, FIELD_RD],
        ]}
        look={look(idPasses)}
        title="rd"
      />
      <WireLabel at={[600, FIELD_RD]} text="IF/ID.RegisterRd" />

      {/* ── ID: targets (branch when resolved in ID, j / jal, jr) → PC mux input 2 ──────── */}
      {idBranch && (
        <>
          <Wire
            points={[
              [668, PC4_Y],
              [668, ADD_ID.y + ADD_ID.height / 4],
              [ADD_ID.x, ADD_ID.y + ADD_ID.height / 4],
            ]}
            look={look(idDecides && resolvedJump === "none")}
            bus
          />
          <Dot at={[668, PC4_Y]} look={look(idDecides && resolvedJump === "none")} />
          <Wire
            points={[[650, EXTEND.cy], ovalTop(SHIFT_ID, SHIFT_ID.cx, "bottom")]}
            look={look(idDecides && resolvedJump === "none")}
            bus
          />
          <Dot at={[650, EXTEND.cy]} look={look(idDecides && resolvedJump === "none")} />
          <OvalUnit
            {...SHIFT_ID}
            lines={["<<2"]}
            look={look(idDecides && resolvedJump === "none")}
            title="Shift left 2"
          />
          <Wire
            points={[
              [SHIFT_ID.cx + SHIFT_ID.rx, SHIFT_ID.cy],
              [ADD_ID.x, SHIFT_ID.cy],
            ]}
            look={look(idDecides && resolvedJump === "none")}
            bus
          />
          <Alu
            {...ADD_ID}
            label="Add"
            look={look(idDecides && resolvedJump === "none")}
            title="Branch target: PC + 4 + offset × 4"
          />
          <Wire
            points={[
              [ADD_ID.x + ADD_ID.width, muxInput(TARGET_MUX, 0)[1]],
              muxInput(TARGET_MUX, 0),
            ]}
            look={look(targetSelected === 0)}
            bus
            title="Branch target"
          />
          {/* The comparator: R[rs] = R[rt] */}
          <Wire
            points={[
              [EQUAL.cx, RD1[1]],
              [EQUAL.cx, EQUAL.cy - EQUAL.ry],
            ]}
            look={look(idDecides && resolvedJump === "none")}
          />
          <Dot at={[EQUAL.cx, RD1[1]]} look={look(idDecides && resolvedJump === "none")} />
          <Wire
            points={[
              [EQUAL.cx, RD2[1]],
              [EQUAL.cx, EQUAL.cy + EQUAL.ry],
            ]}
            look={look(idDecides && resolvedJump === "none")}
          />
          <Dot at={[EQUAL.cx, RD2[1]]} look={look(idDecides && resolvedJump === "none")} />
          <OvalUnit
            {...EQUAL}
            lines={["="]}
            look={look(idDecides && resolvedJump === "none")}
            title="Branch comparator (branches resolved in ID)"
          />
        </>
      )}
      <Wire
        points={[
          [JUMP.x + JUMP.width, JUMP.y + JUMP.height / 2],
          [718, JUMP.y + JUMP.height / 2],
          [718, muxInput(TARGET_MUX, 1)[1]],
          muxInput(TARGET_MUX, 1),
        ]}
        look={look(targetSelected === 1)}
        bus
        title="Jump address"
      />
      <Wire
        points={[[730, RD1[1]], [730, muxInput(TARGET_MUX, 2)[1]], muxInput(TARGET_MUX, 2)]}
        look={look(targetSelected === 2)}
        bus
        title="R[rs] (jr)"
      />
      <Dot at={[730, RD1[1]]} look={look(targetSelected === 2)} />
      <Mux
        {...TARGET_MUX}
        selected={targetSelected}
        inputLabels={[idBranch ? "br" : "", "j", "jr"]}
        look={look(idDecides)}
        title={
          idBranch
            ? "Target from ID: branch target, jump address or R[rs]"
            : "Target from ID: jump address or R[rs]"
        }
      />
      <Wire
        points={[
          muxOutput(TARGET_MUX),
          [772, muxOutput(TARGET_MUX)[1]],
          [772, TOP_ID_REDIRECT],
          [24, TOP_ID_REDIRECT],
          [24, muxInput(pcMux, 2)[1]],
          muxInput(pcMux, 2),
        ]}
        look={look(idRedirect)}
        bus
        title="Target from ID → PC"
      />

      {/* ── EX: forwarding muxes, ALUSrc, ALU, ALU control ─────────────────────────────── */}
      <Wire
        points={[[out(ID_EX), RD1[1]], muxInput(FWD_A, 0)]}
        look={look(exOn && fwdA === "none")}
        bus
      />
      <Wire
        points={[[out(ID_EX), RD2[1]], muxInput(FWD_B, 0)]}
        look={look(exOn && fwdB === "none")}
        bus
      />
      <Mux
        {...FWD_A}
        selected={exOn ? FWD_INPUT[fwdA] : null}
        inputLabels={["00", "01", "10"]}
        look={fwdA !== "none" ? "forward" : look(exOn)}
        title="ForwardA: ID/EX (00), MEM/WB (01) or EX/MEM (10)"
      />
      <Mux
        {...FWD_B}
        selected={exOn ? FWD_INPUT[fwdB] : null}
        inputLabels={["00", "01", "10"]}
        look={fwdB !== "none" ? "forward" : look(exOn)}
        title="ForwardB: ID/EX (00), MEM/WB (01) or EX/MEM (10)"
      />
      <Wire points={[muxOutput(FWD_A), ALU_A]} look={look(exOn)} bus />
      <Wire
        points={[muxOutput(FWD_B), muxInput(ALU_SRC, 0)]}
        look={look(exOn && ex?.aluSrc === "reg")}
        bus
      />
      <Wire
        points={[
          [892, muxOutput(FWD_B)[1]],
          [892, STORE_Y],
          [EX_MEM, STORE_Y],
        ]}
        look={look(exOn && ex?.memWrite === true)}
        bus
        title={exMem ? `store data = ${hex(exMem.storeData)}` : "store data"}
      />
      <Dot at={[892, muxOutput(FWD_B)[1]]} look={look(exOn && ex?.memWrite === true)} />
      <Wire
        points={[[out(ID_EX), EXTEND.cy], ovalEdge(ALU_CONTROL, EXTEND.cy, "left")]}
        look={look(exOn)}
        bus
        title="extended immediate (funct for ALU control)"
      />
      <Wire
        points={[[904, EXTEND.cy], [904, muxInput(ALU_SRC, 1)[1]], muxInput(ALU_SRC, 1)]}
        look={look(exOn && ex?.aluSrc === "imm")}
        bus
      />
      <Dot at={[904, EXTEND.cy]} look={look(exOn && ex?.aluSrc === "imm")} />
      <Mux
        {...ALU_SRC}
        selected={exOn && ex ? (ex.aluSrc === "imm" ? 1 : 0) : null}
        inputLabels={["0", "1"]}
        look={look(exOn)}
        title="ALUSrc"
      />
      <Wire points={[muxOutput(ALU_SRC), ALU_B]} look={look(exOn)} bus />
      <Alu {...ALU} label="ALU" look={look(exOn)} title={ex ? `ALU: ${ex.aluOp}` : "ALU"} />
      <PortLabel
        at={[ALU_OUT[0], ALU_OUT[1] + 22]}
        lines={["result"]}
        anchor="end"
        look={look(exOn)}
      />
      <OvalUnit {...ALU_CONTROL} lines={["ALU", "control"]} look={look(exOn)} />
      <Wire
        points={[ovalTop(ALU_CONTROL, ALU_CONTROL.cx), [ALU_CONTROL.cx, ALU.y + ALU.height * 0.85]]}
        look={look(exOn)}
        title={ex ? `ALU operation = ${ex.aluOp}` : "ALU operation"}
      />
      <Wire
        points={[ALU_OUT, [EX_MEM, ALU_OUT[1]]]}
        look={look(exOn)}
        bus
        title={exMem ? `ALU result = ${hex(exMem.aluResult)}` : "ALU result"}
      />

      {/* EX control field → ALUSrc, ALUOp, RegDst */}
      <Wire
        points={[[out(ID_EX), 180], [muxSelect(ALU_SRC)[0], 180], muxSelect(ALU_SRC)]}
        look={look(exOn)}
        title="ALUSrc"
      />
      <WireLabel at={[930, 180]} text="ALUSrc" kind="control" />
      <Wire
        points={[
          [out(ID_EX), ID_EX_EX],
          [1046, ID_EX_EX],
          [1046, ALU_CONTROL.cy],
          ovalEdge(ALU_CONTROL, ALU_CONTROL.cy),
        ]}
        look={look(exOn)}
        title={ex ? `ALUOp: ${ex.aluOp}` : "ALUOp"}
      />
      <WireLabel at={[990, ID_EX_EX]} text="ALUOp" kind="control" />
      <Wire
        points={[
          [out(ID_EX), 196],
          [1156, 196],
          [1156, 800],
          [muxBottom(REG_DST)[0], 800],
          muxBottom(REG_DST),
        ]}
        look={look(exOn && ex?.regWrite === true)}
        title="RegDst"
      />
      <WireLabel at={[1152, 515]} text="RegDst" kind="control" anchor="end" />

      {/* RegDst mux (rt, rd, 31) → EX/MEM write register */}
      <Wire
        points={[[out(ID_EX), FIELD_RT], muxInput(REG_DST, 0)]}
        look={look(exOn && ex?.regWrite === true && ex.regDst === "rt")}
      />
      <Wire
        points={[[out(ID_EX), FIELD_RD], muxInput(REG_DST, 1)]}
        look={look(exOn && ex?.regWrite === true && ex.regDst === "rd")}
      />
      <Wire
        points={[[898, muxInput(REG_DST, 2)[1]], muxInput(REG_DST, 2)]}
        look={look(exOn && ex?.regDst === "ra")}
      />
      <ValueTag at={[895, muxInput(REG_DST, 2)[1] + 4]} text="31" anchor="end" />
      <Mux
        {...REG_DST}
        selected={exOn && ex?.regWrite ? REG_DST_INPUT[ex.regDst] : null}
        inputLabels={["0", "1", "2"]}
        look={look(exOn && ex?.regWrite === true)}
        title="RegDst: rt, rd or $ra"
      />
      <Wire
        points={[muxOutput(REG_DST), [EX_MEM, muxOutput(REG_DST)[1]]]}
        look={look(exOn && ex?.regWrite === true)}
        title={
          exMem?.writeRegister != null
            ? `write register = ${reg(exMem.writeRegister)}`
            : "write register"
        }
      />

      {/* ── EX: forwarding unit ────────────────────────────────────────────────────────── */}
      <Wire
        points={[
          [out(ID_EX), FIELD_RS],
          [946, FIELD_RS],
          [946, FORWARDING.y + 16],
          [FORWARDING.x, FORWARDING.y + 16],
        ]}
        look={look(exOn)}
        title="ID/EX.RegisterRs"
      />
      <Wire
        points={[
          [886, FIELD_RT],
          [886, FORWARDING.y + 32],
          [FORWARDING.x, FORWARDING.y + 32],
        ]}
        look={look(exOn)}
        title="ID/EX.RegisterRt"
      />
      <Dot at={[886, FIELD_RT]} look={look(exOn)} />
      <Unit
        {...FORWARDING}
        label="Forwarding unit"
        look={forwarding ? "forward" : "idle"}
        title="Chooses where the ALU inputs come from: ID/EX, EX/MEM or MEM/WB"
      />
      <Wire
        points={[
          [980, FORWARDING.y],
          [980, 622],
          [882, 622],
          [882, 410],
          [muxBottom(FWD_A)[0], 410],
          muxBottom(FWD_A),
        ]}
        look={fwdA !== "none" ? "forward" : "idle"}
        title={`ForwardA = ${fwdA}`}
      />
      <Wire
        points={[[996, FORWARDING.y], [996, 630], [muxBottom(FWD_B)[0], 630], muxBottom(FWD_B)]}
        look={fwdB !== "none" ? "forward" : "idle"}
        title={`ForwardB = ${fwdB}`}
      />

      {/* ── EX: branch adder (branches resolved in EX or MEM) ──────────────────────────── */}
      {!idBranch && (
        <>
          <Wire
            points={[
              [out(ID_EX), PC4_Y],
              [1036, PC4_Y],
              [1036, ADD_EX.y + ADD_EX.height / 4],
              [ADD_EX.x, ADD_EX.y + ADD_EX.height / 4],
            ]}
            look={look(exOn && ex?.branch !== "none")}
            bus
            title="PC + 4"
          />
          <Wire
            points={[[942, EXTEND.cy], [942, SHIFT_EX.cy], ovalEdge(SHIFT_EX, SHIFT_EX.cy, "left")]}
            look={look(exOn && ex?.branch !== "none")}
            bus
          />
          <Dot at={[942, EXTEND.cy]} look={look(exOn && ex?.branch !== "none")} />
          <OvalUnit
            {...SHIFT_EX}
            lines={["<<2"]}
            look={look(exOn && ex?.branch !== "none")}
            title="Shift left 2"
          />
          <Wire
            points={[
              [SHIFT_EX.cx + SHIFT_EX.rx, SHIFT_EX.cy],
              [ADD_EX.x, SHIFT_EX.cy],
            ]}
            look={look(exOn && ex?.branch !== "none")}
            bus
          />
          <Alu
            {...ADD_EX}
            label="Add"
            look={look(exOn && ex?.branch !== "none")}
            title="Branch target: PC + 4 + offset × 4"
          />
          <PortLabel
            at={ALU_ZERO}
            lines={["Zero"]}
            anchor="end"
            look={look(exOn && ex?.branch !== "none")}
          />
        </>
      )}
      {branchStage === "EX" && (
        <>
          <Wire
            points={[[1100, ID_EX_M], [1100, andInput(AND_EX, "top")[1]], andInput(AND_EX, "top")]}
            look={look(exOn && ex?.branch !== "none")}
            title="Branch"
          />
          <Dot at={[1100, ID_EX_M]} look={look(exOn && ex?.branch !== "none")} />
          <Wire
            points={[
              ALU_ZERO,
              [1080, ALU_ZERO[1]],
              [1080, andInput(AND_EX, "bottom")[1]],
              [AND_EX.x - (ex?.branch === "ne" ? 8 : 0), andInput(AND_EX, "bottom")[1]],
            ]}
            look={look(exOn && ex?.branch !== "none")}
            title={exMem ? `Zero = ${exMem.zero ? 1 : 0}` : "Zero"}
          />
          <AndGate
            {...AND_EX}
            look={look(exOn && ex?.branch !== "none")}
            invertBottom={ex?.branch === "ne"}
            title="Branch AND Zero (bne: not Zero)"
          />
          <Wire
            points={[andOutput(AND_EX), [andOutput(AND_EX)[0] + 16, andOutput(AND_EX)[1]]]}
            look={look(resolvedStage === "EX")}
            title="PCSrc"
          />
          <Wire
            points={[
              [ADD_EX.x + ADD_EX.width, ADD_EX.y + ADD_EX.height / 2],
              [lateRedirectX, ADD_EX.y + ADD_EX.height / 2],
              [lateRedirectX, TOP_EXMEM_REDIRECT],
              [16, TOP_EXMEM_REDIRECT],
              [16, muxInput(pcMux, 3)[1]],
              muxInput(pcMux, 3),
            ]}
            look={look(lateRedirect)}
            bus
            title="Branch redirect from EX → PC"
          />
        </>
      )}
      {branchStage === "MEM" && (
        <>
          <Wire
            points={[
              [ADD_EX.x + ADD_EX.width, ADD_EX.y + ADD_EX.height / 2],
              [EX_MEM, ADD_EX.y + ADD_EX.height / 2],
            ]}
            look={look(exOn && ex?.branch !== "none")}
            bus
            title="Branch target"
          />
          <Wire
            points={[ALU_ZERO, [EX_MEM, ALU_ZERO[1]]]}
            look={look(exOn && ex?.branch !== "none")}
            title={exMem ? `Zero = ${exMem.zero ? 1 : 0}` : "Zero"}
          />
        </>
      )}

      {/* ── ID/EX → EX/MEM → MEM/WB control fields ─────────────────────────────────────── */}
      <Wire
        points={[
          [out(ID_EX), ID_EX_WB],
          [1150, ID_EX_WB],
          [1150, EX_MEM_WB],
          [EX_MEM, EX_MEM_WB],
        ]}
        look={look(exOn)}
        bus
        title="WB control"
      />
      <Wire
        points={[
          [out(ID_EX), ID_EX_M],
          [1140, ID_EX_M],
          [1140, EX_MEM_M],
          [EX_MEM, EX_MEM_M],
        ]}
        look={look(exOn)}
        bus
        title="M control"
      />
      <Wire
        points={[
          [out(EX_MEM), EX_MEM_WB],
          [1420, EX_MEM_WB],
          [1420, MEM_WB_WB],
          [MEM_WB, MEM_WB_WB],
        ]}
        look={look(memOn)}
        bus
        title="WB control"
      />

      {/* ── MEM: data memory ───────────────────────────────────────────────────────────── */}
      <Wire
        points={[
          [out(EX_MEM), 188],
          [DMEM.x + DMEM.width / 2, 188],
          [DMEM.x + DMEM.width / 2, DMEM.y],
        ]}
        look={look(mem?.memWrite === true)}
        title="MemWrite"
      />
      <WireLabel at={[1230, 188]} text="MemWrite" kind="control" />
      <Wire
        points={[
          [out(EX_MEM), 196],
          [1396, 196],
          [1396, 600],
          [DMEM.x + DMEM.width / 2, 600],
          [DMEM.x + DMEM.width / 2, DMEM.y + DMEM.height],
        ]}
        look={look(mem?.memRead === true)}
        title="MemRead"
      />
      <WireLabel at={[1392, 300]} text="MemRead" kind="control" anchor="end" />
      <Wire
        points={[[out(EX_MEM), ALU_OUT[1]], ADDRESS]}
        look={look(memOn && (mem.memRead || mem.memWrite))}
        bus
        title={memWb ? `address = ${hex(memWb.aluResult)}` : "Address"}
      />
      <Wire
        points={[[out(EX_MEM), STORE_Y], MEM_WD]}
        look={look(mem?.memWrite === true)}
        bus
        title="Write data"
      />
      <Unit
        {...DMEM}
        label=""
        look={look(memOn && (mem.memRead || mem.memWrite))}
        title="Data memory"
      />
      {(() => {
        const l = look(memOn && (mem.memRead || mem.memWrite));
        return (
          <>
            <PortLabel at={ADDRESS} lines={["Address"]} anchor="start" look={l} />
            <PortLabel at={MEM_WD} lines={["Write", "data"]} anchor="start" look={l} />
            <PortLabel at={MEM_RD} lines={["Read", "data"]} anchor="end" look={l} />
            <text
              x={DMEM.x + DMEM.width / 2}
              y={DMEM.y + DMEM.height / 2 + 22}
              textAnchor="middle"
              fontSize={FONT}
              className={`font-sans font-semibold ${l === "active" ? "fill-text" : "fill-muted"}`}
            >
              <tspan x={DMEM.x + DMEM.width / 2}>Data</tspan>
              <tspan x={DMEM.x + DMEM.width / 2} dy={FONT * 1.15}>
                memory
              </tspan>
            </text>
          </>
        );
      })()}
      <Wire
        points={[MEM_RD, [MEM_WB, MEM_RD[1]]]}
        look={look(mem?.memRead === true)}
        bus
        title={memWb?.memData != null ? `read data = ${hex(memWb.memData)}` : "Read data"}
      />
      <Wire
        points={[
          [1236, ALU_OUT[1]],
          [1236, ALU_RESULT_Y],
          [MEM_WB, ALU_RESULT_Y],
        ]}
        look={look(memOn && !mem.memRead && !mem.memWrite)}
        bus
        title={memWb ? `ALU result = ${hex(memWb.aluResult)}` : "ALU result"}
      />
      <Dot at={[1236, ALU_OUT[1]]} look={look(memOn)} />
      <Wire
        points={[
          [out(EX_MEM), muxOutput(REG_DST)[1]],
          [MEM_WB, muxOutput(REG_DST)[1]],
        ]}
        look={look(memOn && mem.regWrite)}
        title={
          memWb?.writeRegister != null
            ? `write register = ${reg(memWb.writeRegister)}`
            : "write register"
        }
      />

      {/* MEM: Branch AND Zero (branches resolved in MEM) */}
      {branchStage === "MEM" && (
        <>
          <Wire
            points={[
              [out(EX_MEM), 180],
              [1215, 180],
              [1215, andInput(AND_MEM, "top")[1]],
              andInput(AND_MEM, "top"),
            ]}
            look={look(memOn && mem.branch !== "none")}
            title="Branch"
          />
          <WireLabel at={[1219, 300]} text="Branch" kind="control" />
          <Wire
            points={[
              [out(EX_MEM), ALU_ZERO[1]],
              [1222, ALU_ZERO[1]],
              [1222, andInput(AND_MEM, "bottom")[1]],
              [AND_MEM.x - (mem?.branch === "ne" ? 8 : 0), andInput(AND_MEM, "bottom")[1]],
            ]}
            look={look(memOn && mem.branch !== "none")}
            title="Zero"
          />
          <AndGate
            {...AND_MEM}
            look={look(memOn && mem.branch !== "none")}
            invertBottom={mem?.branch === "ne"}
            title="Branch AND Zero (bne: not Zero)"
          />
          <Wire
            points={[andOutput(AND_MEM), [andOutput(AND_MEM)[0] + 14, andOutput(AND_MEM)[1]]]}
            look={look(resolvedStage === "MEM")}
            title="PCSrc"
          />
          <Wire
            points={[
              [out(EX_MEM), ADD_EX.y + ADD_EX.height / 2],
              [lateRedirectX, ADD_EX.y + ADD_EX.height / 2],
              [lateRedirectX, TOP_EXMEM_REDIRECT],
              [16, TOP_EXMEM_REDIRECT],
              [16, muxInput(pcMux, 3)[1]],
              muxInput(pcMux, 3),
            ]}
            look={look(lateRedirect)}
            bus
            title="Branch redirect from MEM → PC"
          />
        </>
      )}

      {/* ── WB: MemtoReg mux → register file ───────────────────────────────────────────── */}
      <Wire
        points={[[out(MEM_WB), MEM_RD[1]], muxInput(MEM_TO_REG, 2)]}
        look={look(writes && mem?.memToReg === "mem")}
        bus
      />
      <Wire
        points={[
          [out(MEM_WB), ALU_RESULT_Y],
          [1510, ALU_RESULT_Y],
          [1510, muxInput(MEM_TO_REG, 3)[1]],
          muxInput(MEM_TO_REG, 3),
        ]}
        look={look(writes && mem?.memToReg === "alu")}
        bus
      />
      <Wire
        points={[[1508, muxInput(MEM_TO_REG, 0)[1]], muxInput(MEM_TO_REG, 0)]}
        look={look(writes && mem?.memToReg === "pc+8")}
        title="PC + 8 (jal)"
      />
      <ValueTag at={[1505, muxInput(MEM_TO_REG, 0)[1] + 4]} text="PC+8" anchor="end" />
      <Wire
        points={[[1508, muxInput(MEM_TO_REG, 1)[1]], muxInput(MEM_TO_REG, 1)]}
        look={look(writes && mem?.memToReg === "sc")}
        title="sc: 1 if the store happened, else 0"
      />
      <ValueTag at={[1505, muxInput(MEM_TO_REG, 1)[1] + 4]} text="sc" anchor="end" />
      <Mux
        {...MEM_TO_REG}
        selected={writes && mem ? MEM_TO_REG_INPUT[mem.memToReg] : null}
        inputLabels={["2", "3", "1", "0"]}
        look={look(writes)}
        title="MemtoReg"
      />
      <Wire
        points={[[out(MEM_WB), 184], [muxSelect(MEM_TO_REG)[0], 184], muxSelect(MEM_TO_REG)]}
        look={look(writes)}
        title="MemtoReg"
      />
      <WireLabel at={[1545, 300]} text="MemtoReg" kind="control" />
      <Wire
        points={[
          [out(MEM_WB), 194],
          [1600, 194],
          [1600, TOP_REG_WRITE],
          [540, TOP_REG_WRITE],
          [540, REGS.y],
        ]}
        look={look(writes)}
        title="RegWrite"
      />
      <WireLabel at={[1300, TOP_REG_WRITE]} text="RegWrite" kind="control" />
      <Wire
        points={[
          muxOutput(MEM_TO_REG),
          [1615, muxOutput(MEM_TO_REG)[1]],
          [1615, WB_DATA_Y],
          [460, WB_DATA_Y],
          [460, WD[1]],
          WD,
        ]}
        look={look(writes)}
        bus
        title={memWb?.writeData != null ? `write data = ${hex(memWb.writeData)}` : "write data"}
      />
      <Wire
        points={[
          [out(MEM_WB), muxOutput(REG_DST)[1]],
          [1486, muxOutput(REG_DST)[1]],
          [1486, WB_REG_Y],
          [450, WB_REG_Y],
          [450, WR[1]],
          WR,
        ]}
        look={look(writes)}
        title={
          memWb?.writeRegister != null
            ? `write register = ${reg(memWb.writeRegister)}`
            : "write register"
        }
      />

      {/* ── Forwarding: register numbers into the unit, values back to the muxes ───────── */}
      <Wire
        points={[
          [1210, muxOutput(REG_DST)[1]],
          [1210, 664],
          [FORWARDING.x + FORWARDING.width, 664],
        ]}
        look={fromExMem ? "forward" : "idle"}
        title="EX/MEM.RegisterRd"
      />
      <Dot at={[1210, muxOutput(REG_DST)[1]]} look={fromExMem ? "forward" : "idle"} />
      <Wire
        points={[
          [1475, muxOutput(REG_DST)[1]],
          [1475, 676],
          [FORWARDING.x + FORWARDING.width, 676],
        ]}
        look={fromMemWb ? "forward" : "idle"}
        title="MEM/WB.RegisterRd"
      />
      <Dot at={[1475, muxOutput(REG_DST)[1]]} look={fromMemWb ? "forward" : "idle"} />
      <Wire
        points={[
          [1226, ALU_OUT[1]],
          [1226, FWD_EX_MEM_Y],
          [842, FWD_EX_MEM_Y],
          [842, muxInput(FWD_A, 2)[1]],
          muxInput(FWD_A, 2),
        ]}
        look={fwdA === "EX/MEM" ? "forward" : "idle"}
        bus
        title="Forward from EX/MEM"
      />
      <Dot at={[1226, ALU_OUT[1]]} look={fromExMem ? "forward" : "idle"} />
      <Wire
        points={[[842, FWD_EX_MEM_Y], [842, muxInput(FWD_B, 2)[1]], muxInput(FWD_B, 2)]}
        look={fwdB === "EX/MEM" ? "forward" : "idle"}
        bus
      />
      <Wire
        points={[
          [1615, FWD_MEM_WB_Y],
          [836, FWD_MEM_WB_Y],
          [836, muxInput(FWD_A, 1)[1]],
          muxInput(FWD_A, 1),
        ]}
        look={fwdA === "MEM/WB" ? "forward" : "idle"}
        bus
        title="Forward from MEM/WB"
      />
      <Dot at={[1615, FWD_MEM_WB_Y]} look={fromMemWb ? "forward" : "idle"} />
      <Wire
        points={[[836, FWD_MEM_WB_Y], [836, muxInput(FWD_B, 1)[1]], muxInput(FWD_B, 1)]}
        look={fwdB === "MEM/WB" ? "forward" : "idle"}
        bus
      />

      {/* EX/MEM → ID: the comparator (branches resolved in ID) and jr */}
      <Wire
        points={[
          [842, FWD_EX_MEM_Y],
          [FWD_ID_X, FWD_EX_MEM_Y],
          [FWD_ID_X, idBranch ? EQUAL.cy : FWD_ID_JR_Y],
          ...(idBranch ? [[EQUAL.cx + EQUAL.rx, EQUAL.cy] as const] : []),
        ]}
        look={idBranch ? (compareForward ? "forward" : "idle") : jrForward ? "forward" : "idle"}
        arrow={idBranch}
        bus
        title={idBranch ? "Forward EX/MEM → ID (branch comparator)" : "Forward EX/MEM → ID (jr)"}
      />
      <Dot at={[842, FWD_EX_MEM_Y]} look={idForwarding ? "forward" : "idle"} />
      <Wire
        points={[
          [FWD_ID_X, idBranch ? EQUAL.cy : FWD_ID_JR_Y],
          [FWD_ID_X, FWD_ID_JR_Y],
          [731, FWD_ID_JR_Y],
        ]}
        look={jrForward ? "forward" : "idle"}
        bus
        title="Forward EX/MEM → ID (jr)"
      />
      {idBranch && <Dot at={[FWD_ID_X, EQUAL.cy]} look={idForwarding ? "forward" : "idle"} />}

      {/* ── Values latched in the pipeline registers (drawn last, on top) ──────────────── */}
      {state && (
        <ValueTag at={[PC.x + PC.width / 2, PC.y + PC.height + 16]} text={hex(state.pc, 4)} />
      )}
      {idEx && (
        <>
          <ValueTag at={[RD1[0] + 2, RD1[1] - 8]} text={hex(idEx.readData1)} anchor="start" />
          <ValueTag at={[RD2[0] + 2, RD2[1] - 8]} text={hex(idEx.readData2)} anchor="start" />
        </>
      )}
      {exMem && <ValueTag at={[1100, ALU_OUT[1] - 8]} text={hex(exMem.aluResult)} />}
      {exOn && ex && <ValueTag at={[ALU_CONTROL.cx, 548]} text={ex.aluOp} kind="control" />}
      {memWb?.memData != null && (
        <ValueTag
          at={[DMEM.x + DMEM.width + 1, MEM_RD[1] - 8]}
          text={hex(memWb.memData)}
          anchor="start"
        />
      )}
      {memWb && memWb.writeRegister !== null && memWb.writeData !== null && (
        <ValueTag
          at={[1000, WB_DATA_Y]}
          text={`${reg(memWb.writeRegister)} ← ${hex(memWb.writeData)}`}
        />
      )}
      {idForwarding && memWb?.writeData != null && (
        <ValueTag
          at={[FWD_ID_X - 2, 520]}
          text={`→ ID ${hex(memWb.writeData)}`}
          anchor="end"
          look="forward"
          title={`Forwarded into ID from EX/MEM: ${[fwdIdA !== "none" ? "rs" : "", fwdIdB !== "none" ? "rt" : ""].filter(Boolean).join(", ")}`}
        />
      )}
      {forwarding && (
        <ValueTag
          at={[FORWARDING.x + FORWARDING.width / 2, FORWARDING.y + FORWARDING.height + 14]}
          text={`A: ${fwdA}  B: ${fwdB}`}
          look="forward"
        />
      )}
      {resolvedTag && resolvedStage === "ID" && (
        <ValueTag
          at={[ID_EX - 2, TARGET_MUX.y - 20]}
          anchor="end"
          text={resolvedTag}
          kind="control"
        />
      )}
      {resolvedTag && resolvedStage === "EX" && (
        <ValueTag
          at={[AND_EX.x + AND_EX.width / 2, AND_EX.y + AND_EX.height + 14]}
          text={resolvedTag}
          kind="control"
        />
      )}
      {resolvedTag && resolvedStage === "MEM" && (
        <ValueTag
          at={[AND_MEM.x + AND_MEM.width / 2, AND_MEM.y + AND_MEM.height + 14]}
          text={resolvedTag}
          kind="control"
        />
      )}
      {settings && (
        <ValueTag
          at={[WIDTH - 6, HEIGHT - 8]}
          text={`forwarding ${settings.forwarding ? "on" : "off"} · branches in ${settings.branchStage} · ${settings.prediction}`}
          anchor="end"
        />
      )}

      {!state && (
        <text
          x={WIDTH / 2}
          y={HEIGHT - 4}
          textAnchor="middle"
          fontSize={14}
          className="fill-muted font-sans"
        >
          Assemble and step to see the pipeline.
        </text>
      )}
    </svg>
  );
}
