// The pipelined datapath: the five stages, the four pipeline registers, the forwarding unit and
// the hazard detection unit, drawn from the pipeline state after the last clock cycle.
//
// - Above each stage: the instruction that was in it during the last cycle.
// - Pipeline registers show the instruction they now hold (hover), striped when the pipeline
//   stalled and red when their instruction was flushed.
// - Values shown are the ones latched in the pipeline registers at the end of the cycle.
// - Forwarding paths are drawn in the forwarding colour when used; the hazard unit lights up on
//   a stall; the stage where branches are decided (setting) is marked, and a wrong prediction
//   lights the redirect path back to the PC.

import { REGISTER_NAMES } from "../../isa/registers.ts";
import { disassemble } from "../../simulator/decode.ts";
import { STAGES, type PipelineState, type Stage } from "../../simulator/pipeline/types.ts";
import { hex } from "../../utils/format.ts";
import { muxInput, muxOutput, type MuxBox, type Point } from "./geometry.ts";
import {
  Alu,
  Dot,
  FONT,
  Mux,
  PipeRegister,
  SchematicDefs,
  Unit,
  ValueTag,
  Wire,
  type Look,
} from "./parts.tsx";

interface Props {
  /** The pipeline after the last cycle; null when no program is loaded. */
  state: PipelineState | null;
}

// ── Layout (SVG units) ───────────────────────────────────────────────────────────────────────

const WIDTH = 1200;
const HEIGHT = 580;
const REG_TOP = 64;
const REG_HEIGHT = 470;
const REG_WIDTH = 16;

/** x of the four pipeline registers. */
const IF_ID = 235;
const ID_EX = 505;
const EX_MEM = 775;
const MEM_WB = 995;

/** Centre of each stage, for its header. */
const STAGE_X: Record<Stage, number> = { IF: 125, ID: 375, EX: 645, MEM: 890, WB: 1100 };

/** Header badge colours (written out in full so Tailwind finds them). */
const STAGE_FILL: Record<Stage, string> = {
  IF: "fill-stage-if",
  ID: "fill-stage-id",
  EX: "fill-stage-ex",
  MEM: "fill-stage-mem",
  WB: "fill-stage-wb",
};

// IF
const PC_MUX: MuxBox = { x: 14, y: 250, height: 90, inputs: 3 };
const PC = { x: 45, y: 265, width: 45, height: 60 };
const IMEM = { x: 115, y: 245, width: 100, height: 100 };
const ADD4 = { x: 115, y: 130, width: 36, height: 60 };
const BTB = { x: 60, y: 75, width: 110, height: 34 };
// ID
const HAZARD = { x: 270, y: 76, width: 150, height: 30 };
const CONTROL = { x: 275, y: 122, width: 90, height: 40 };
const REGS = { x: 300, y: 235, width: 110, height: 150 };
const EXTEND = { x: 310, y: 420, width: 80, height: 32 };
const ID_TARGET = { x: 425, y: 118, width: 65, height: 30 };
const ID_COMPARE = { x: 425, y: 175, width: 65, height: 30 };
// EX
const FWD_A: MuxBox = { x: 545, y: 245, height: 60, inputs: 3 };
const FWD_B: MuxBox = { x: 545, y: 320, height: 60, inputs: 3 };
const ALU_SRC: MuxBox = { x: 590, y: 335, height: 50, inputs: 2 };
const ALU = { x: 630, y: 230, width: 60, height: 170 };
const FORWARDING = { x: 560, y: 440, width: 150, height: 30 };
const EX_BRANCH = { x: 700, y: 175, width: 65, height: 30 };
// MEM
const DMEM = { x: 830, y: 260, width: 110, height: 170 };
const MEM_BRANCH = { x: 860, y: 175, width: 70, height: 30 };
// WB
const MEM_TO_REG: MuxBox = { x: 1040, y: 300, height: 120, inputs: 4 };

/** Register file ports. */
const RR1: Point = [REGS.x, 260];
const RR2: Point = [REGS.x, 300];
const WR: Point = [REGS.x, 345];
const WD: Point = [REGS.x, 370];
const RD1: Point = [REGS.x + REGS.width, 260];
const RD2: Point = [REGS.x + REGS.width, 335];

const ALU_A: Point = [ALU.x, ALU.y + ALU.height / 4];
const ALU_B: Point = [ALU.x, ALU.y + (ALU.height * 3) / 4];
const ALU_OUT: Point = [ALU.x + ALU.width, 315];

const look = (on: boolean): Look => (on ? "active" : "idle");
const reg = (n: number) => REGISTER_NAMES[n];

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

  const idEx = state?.idEx ?? null;
  const exMem = state?.exMem ?? null;
  const memWb = state?.memWb ?? null;
  const settings = state?.settings;
  const stalled = record?.stall !== null && record?.stall !== undefined;
  const fwdA = record?.forwardA ?? "none";
  const fwdB = record?.forwardB ?? "none";
  const forwarding = fwdA !== "none" || fwdB !== "none";
  const exMemForward = fwdA === "EX/MEM" || fwdB === "EX/MEM";
  const memWbForward = fwdA === "MEM/WB" || fwdB === "MEM/WB";
  const redirected = record?.resolved?.mispredicted === true;
  const branchStage = settings?.branchStage ?? "ID";

  /** A register whose incoming instruction was flushed this cycle. */
  const flushedInto = (stageBefore: Stage) => {
    const id = record?.stages[stageBefore];
    return id !== null && id !== undefined && record?.flushed.includes(id) === true;
  };

  const fwdIndex = { none: 0, "EX/MEM": 1, "MEM/WB": 2 } as const;
  const memToRegIndex = { alu: 0, mem: 1, "pc+8": 2, sc: 3 } as const;

  // Where the redirect to the PC comes from (the stage that resolved the branch / jump)
  const resolvedStage: Stage | null =
    record?.resolved && state
      ? (STAGES.find((stage) => record.stages[stage] === record.resolved?.id) ?? null)
      : null;
  const redirectX =
    resolvedStage === "EX"
      ? EX_BRANCH.x + EX_BRANCH.width / 2
      : resolvedStage === "MEM"
        ? MEM_BRANCH.x + MEM_BRANCH.width / 2
        : ID_TARGET.x + ID_TARGET.width / 2;
  const redirectY =
    resolvedStage === "EX" ? EX_BRANCH.y : resolvedStage === "MEM" ? MEM_BRANCH.y : ID_TARGET.y;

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
        const id = record?.stages[stage];
        const text = textOf(id);
        const flushed = id !== null && id !== undefined && record?.flushed.includes(id);
        const stall = stage === "ID" && stalled;
        return (
          <g key={stage}>
            <rect
              x={STAGE_X[stage] - 22}
              y={8}
              width={44}
              height={FONT * 1.4}
              rx={3}
              className={STAGE_FILL[stage]}
            />
            <text
              x={STAGE_X[stage]}
              y={8 + FONT * 1.05}
              textAnchor="middle"
              fontSize={FONT}
              className="fill-white font-sans font-semibold"
            >
              {stage}
            </text>
            <text
              x={STAGE_X[stage]}
              y={42}
              textAnchor="middle"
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

      {/* ── Pipeline registers ─────────────────────────────────────────────────────────── */}
      <PipeRegister
        x={IF_ID}
        y={REG_TOP}
        height={REG_HEIGHT}
        label="IF/ID"
        holds={state?.ifId ? disassemble(state.ifId.decoded, state.ifId.pc) : null}
        state={flushedInto("IF") ? "flushed" : stalled ? "stalled" : null}
      />
      <PipeRegister
        x={ID_EX}
        y={REG_TOP}
        height={REG_HEIGHT}
        label="ID/EX"
        holds={idEx ? disassemble(idEx.decoded, idEx.pc) : null}
        state={flushedInto("ID") ? "flushed" : null}
      />
      <PipeRegister
        x={EX_MEM}
        y={REG_TOP}
        height={REG_HEIGHT}
        label="EX/MEM"
        holds={exMem ? disassemble(exMem.decoded, exMem.pc) : null}
        state={flushedInto("EX") ? "flushed" : null}
      />
      <PipeRegister
        x={MEM_WB}
        y={REG_TOP}
        height={REG_HEIGHT}
        label="MEM/WB"
        holds={memWb ? disassemble(memWb.decoded, memWb.pc) : null}
      />

      {/* ── IF ─────────────────────────────────────────────────────────────────────────── */}
      <Mux
        {...PC_MUX}
        selected={state ? (redirected ? 2 : state.ifId?.predictedTaken ? 1 : 0) : null}
        inputLabels={["+4", "btb", "fix"]}
        look={look(busy("IF") || redirected)}
        title="Next PC: PC + 4, the BTB's prediction, or the corrected address after a wrong prediction"
      />
      <Wire
        points={[muxOutput(PC_MUX), [PC.x, muxOutput(PC_MUX)[1]]]}
        look={look(busy("IF"))}
        bus
      />
      <Unit {...PC} label="PC" look={look(busy("IF"))} lines={state ? [hex(state.pc, 4)] : []} />
      <Wire
        points={[
          [PC.x + PC.width, 295],
          [IMEM.x, 295],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Wire
        points={[
          [102, 295],
          [102, ADD4.y + 15],
          [ADD4.x, ADD4.y + 15],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Wire
        points={[
          [102, ADD4.y + 15],
          [102, BTB.y + BTB.height],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Dot at={[102, 295]} look={look(busy("IF"))} />
      <Wire
        points={[
          [100, ADD4.y + 45],
          [ADD4.x, ADD4.y + 45],
        ]}
      />
      <ValueTag at={[97, ADD4.y + 49]} text="4" anchor="end" />
      <Alu {...ADD4} label="+" look={look(busy("IF"))} title="PC + 4" />
      <Unit
        {...BTB}
        label="BTB"
        look={look(state?.ifId?.predictedTaken === true)}
        title="Branch target buffer: predicts taken branches in IF"
      />
      <Unit {...IMEM} label="Instruction" lines={["memory"]} look={look(busy("IF"))} />
      <Wire
        points={[
          [IMEM.x + IMEM.width, 295],
          [IF_ID, 295],
        ]}
        look={look(busy("IF"))}
        bus
      />
      <Wire
        points={[
          [ADD4.x + ADD4.width, ADD4.y + 30],
          [IF_ID, ADD4.y + 30],
        ]}
        look={look(busy("IF"))}
        bus
        title="PC + 4"
      />
      {/* PC + 4 → PC mux input 0; BTB prediction → input 1 */}
      <Wire
        points={[
          [170, ADD4.y + 30],
          [170, 228],
          [6, 228],
          [6, muxInput(PC_MUX, 0)[1]],
          muxInput(PC_MUX, 0),
        ]}
        look={look(busy("IF") && !redirected && !state?.ifId?.predictedTaken)}
        bus
      />
      <Dot at={[170, ADD4.y + 30]} look={look(busy("IF"))} />
      <Wire
        points={[
          [BTB.x, BTB.y + BTB.height / 2],
          [2, BTB.y + BTB.height / 2],
          [2, muxInput(PC_MUX, 1)[1]],
          muxInput(PC_MUX, 1),
        ]}
        look={look(state?.ifId?.predictedTaken === true && !redirected)}
        bus
        title="Predicted target (BTB)"
      />

      {/* Redirect after a wrong prediction (from the stage that resolved it) */}
      <Wire
        points={[
          [redirectX, redirectY],
          [redirectX, 2],
          [8, 2],
          [8, muxInput(PC_MUX, 2)[1]],
          muxInput(PC_MUX, 2),
        ]}
        look={look(redirected)}
        bus
        title="Corrected PC after a wrong prediction (flush)"
      />

      {/* ── ID ─────────────────────────────────────────────────────────────────────────── */}
      <Unit
        {...HAZARD}
        label={
          stalled && record?.stall ? `Hazard: stall (${record.stall.reason})` : "Hazard detection"
        }
        look={look(stalled)}
        title="Stalls the instruction in ID when a value it needs isn't ready"
      />
      <Unit {...CONTROL} label="Control" round look={look(busy("ID"))} />
      <Unit {...REGS} label="Registers" look={look(busy("ID") || busy("WB"))} />
      <Unit {...EXTEND} label="Extend" round look={look(busy("ID"))} />
      <Unit
        {...ID_TARGET}
        label="Target"
        look={look(resolvedStage === "ID")}
        title="Jump target / branch target (PC + 4 + offset × 4)"
      />
      <Unit
        {...ID_COMPARE}
        label="= ?"
        look={look(branchStage === "ID" && resolvedStage === "ID")}
        title={
          branchStage === "ID"
            ? "Branches are compared here (ID)"
            : "Not used: branches resolve later"
        }
      />
      <Wire
        points={[
          [IF_ID + REG_WIDTH, 142],
          [CONTROL.x, 142],
        ]}
        look={look(busy("ID"))}
        title="opcode"
      />
      <Wire points={[[IF_ID + REG_WIDTH, RR1[1]], RR1]} look={look(busy("ID"))} title="rs" />
      <Wire points={[[IF_ID + REG_WIDTH, RR2[1]], RR2]} look={look(busy("ID"))} title="rt" />
      <Wire
        points={[
          [IF_ID + REG_WIDTH, 436],
          [EXTEND.x, 436],
        ]}
        look={look(busy("ID"))}
        title="immediate"
      />
      <Wire
        points={[
          [IF_ID + REG_WIDTH, ADD4.y + 30],
          [410, ADD4.y + 30],
          [410, ID_TARGET.y + 15],
          [ID_TARGET.x, ID_TARGET.y + 15],
        ]}
        look={look(resolvedStage === "ID")}
        bus
        title="PC + 4"
      />
      <Wire
        points={[
          [RD1[0], RD1[1]],
          [ID_EX, RD1[1]],
        ]}
        look={look(busy("ID"))}
        bus
        title={idEx ? `R[rs] = ${hex(idEx.readData1)}` : "Read data 1"}
      />
      <Wire
        points={[
          [RD2[0], RD2[1]],
          [ID_EX, RD2[1]],
        ]}
        look={look(busy("ID"))}
        bus
        title={idEx ? `R[rt] = ${hex(idEx.readData2)}` : "Read data 2"}
      />
      <Wire
        points={[
          [EXTEND.x + EXTEND.width, 436],
          [ID_EX, 436],
        ]}
        look={look(busy("ID"))}
        bus
      />
      <Wire
        points={[
          [CONTROL.x + CONTROL.width, 142],
          [ID_EX, 142],
        ]}
        look={look(busy("ID"))}
        bus
        title="control signals"
      />
      <Wire
        points={[
          [450, RD1[1]],
          [450, ID_COMPARE.y + ID_COMPARE.height],
        ]}
        look={look(branchStage === "ID" && resolvedStage === "ID")}
        arrow={false}
      />
      <Wire
        points={[
          [470, RD2[1]],
          [470, ID_COMPARE.y + ID_COMPARE.height],
        ]}
        look={look(branchStage === "ID" && resolvedStage === "ID")}
        arrow={false}
      />

      {/* ── EX ─────────────────────────────────────────────────────────────────────────── */}
      <Mux
        {...FWD_A}
        selected={busy("EX") ? fwdIndex[fwdA] : null}
        inputLabels={["reg", "mem", "wb"]}
        look={fwdA !== "none" ? "forward" : look(busy("EX"))}
        title="Forward A: register value, EX/MEM or MEM/WB"
      />
      <Mux
        {...FWD_B}
        selected={busy("EX") ? fwdIndex[fwdB] : null}
        inputLabels={["reg", "mem", "wb"]}
        look={fwdB !== "none" ? "forward" : look(busy("EX"))}
        title="Forward B: register value, EX/MEM or MEM/WB"
      />
      <Wire
        points={[[ID_EX + REG_WIDTH, RD1[1]], muxInput(FWD_A, 0)]}
        look={look(busy("EX") && fwdA === "none")}
        bus
      />
      <Wire
        points={[[ID_EX + REG_WIDTH, RD2[1]], muxInput(FWD_B, 0)]}
        look={look(busy("EX") && fwdB === "none")}
        bus
      />
      <Wire
        points={[muxOutput(FWD_A), [600, muxOutput(FWD_A)[1]], [600, ALU_A[1]], ALU_A]}
        look={look(busy("EX"))}
        bus
      />
      <Wire
        points={[
          muxOutput(FWD_B),
          [580, muxOutput(FWD_B)[1]],
          [580, muxInput(ALU_SRC, 0)[1]],
          muxInput(ALU_SRC, 0),
        ]}
        look={look(busy("EX"))}
        bus
      />
      <Mux
        {...ALU_SRC}
        selected={busy("EX") && exMem ? (exMem.control.aluSrc === "imm" ? 1 : 0) : null}
        inputLabels={["0", "1"]}
        look={look(busy("EX"))}
        title="ALUSrc"
      />
      <Wire
        points={[
          [ID_EX + REG_WIDTH, 436],
          [585, 436],
          [585, muxInput(ALU_SRC, 1)[1]],
          muxInput(ALU_SRC, 1),
        ]}
        look={look(busy("EX") && exMem?.control.aluSrc === "imm")}
        bus
      />
      <Wire
        points={[muxOutput(ALU_SRC), [615, muxOutput(ALU_SRC)[1]], [615, ALU_B[1]], ALU_B]}
        look={look(busy("EX"))}
        bus
      />
      <Alu
        {...ALU}
        label={busy("EX") && exMem ? exMem.control.aluOp.toUpperCase() : "ALU"}
        look={look(busy("EX"))}
      />
      <Wire
        points={[ALU_OUT, [EX_MEM, ALU_OUT[1]]]}
        look={look(busy("EX"))}
        bus
        title={exMem ? `ALU result = ${hex(exMem.aluResult)}` : "ALU result"}
      />
      {/* Store data: forwarded rt to EX/MEM */}
      <Wire
        points={[
          [575, muxOutput(FWD_B)[1]],
          [575, 410],
          [EX_MEM, 410],
        ]}
        look={look(busy("EX") && exMem?.control.memWrite === true)}
        bus
        title="store data"
      />
      <Dot
        at={[575, muxOutput(FWD_B)[1]]}
        look={look(busy("EX") && exMem?.control.memWrite === true)}
      />
      <Unit
        {...FORWARDING}
        label="Forwarding unit"
        look={forwarding ? "forward" : "idle"}
        title="Chooses where the ALU inputs come from"
      />
      <Unit
        {...EX_BRANCH}
        label="Branch?"
        look={look(branchStage === "EX" && resolvedStage === "EX")}
        title={
          branchStage === "EX"
            ? "Branches are decided here (ALU zero)"
            : "Not used: branches resolve in another stage"
        }
      />
      <Wire
        points={[
          [ALU.x + ALU.width - 10, ALU.y + 40],
          [EX_BRANCH.x + 20, EX_BRANCH.y + EX_BRANCH.height],
        ]}
        look={look(branchStage === "EX" && resolvedStage === "EX")}
        arrow={false}
      />
      <Wire
        points={[
          [ID_EX + REG_WIDTH, 142],
          [EX_MEM, 142],
        ]}
        look={look(busy("EX"))}
        bus
        title="control signals"
      />
      <Wire
        points={[
          [ID_EX + REG_WIDTH, 490],
          [EX_MEM, 490],
        ]}
        look={look(busy("EX") && exMem?.writeRegister != null)}
        title="destination register"
      />

      {/* Forwarding paths: EX/MEM (ALU result) and MEM/WB (write-back value) */}
      <Wire
        points={[
          [800, ALU_OUT[1]],
          [800, 505],
          [538, 505],
          [538, muxInput(FWD_A, 1)[1]],
          muxInput(FWD_A, 1),
        ]}
        look={exMemForward ? "forward" : "idle"}
        bus
        title="Forward from EX/MEM"
      />
      <Wire
        points={[[538, muxInput(FWD_B, 1)[1]], muxInput(FWD_B, 1)]}
        look={fwdB === "EX/MEM" ? "forward" : "idle"}
        bus
      />
      <Dot at={[538, muxInput(FWD_B, 1)[1]]} look={exMemForward ? "forward" : "idle"} />
      <Dot at={[800, ALU_OUT[1]]} look={exMemForward ? "forward" : "idle"} />
      <Wire
        points={[
          [1075, 360],
          [1075, 520],
          [530, 520],
          [530, muxInput(FWD_A, 2)[1]],
          muxInput(FWD_A, 2),
        ]}
        look={memWbForward ? "forward" : "idle"}
        bus
        title="Forward from MEM/WB"
      />
      <Wire
        points={[[530, muxInput(FWD_B, 2)[1]], muxInput(FWD_B, 2)]}
        look={fwdB === "MEM/WB" ? "forward" : "idle"}
        bus
      />
      <Dot at={[530, muxInput(FWD_B, 2)[1]]} look={memWbForward ? "forward" : "idle"} />

      {/* ── MEM ────────────────────────────────────────────────────────────────────────── */}
      <Unit
        {...DMEM}
        label="Data"
        lines={["memory"]}
        look={look(
          busy("MEM") && memWb !== null && (memWb.control.memRead || memWb.control.memWrite),
        )}
      />
      <Wire
        points={[
          [EX_MEM + REG_WIDTH, ALU_OUT[1]],
          [DMEM.x, ALU_OUT[1]],
        ]}
        look={look(busy("MEM"))}
        bus
      />
      <Wire
        points={[
          [EX_MEM + REG_WIDTH, 410],
          [DMEM.x, 410],
        ]}
        look={look(busy("MEM") && memWb?.control.memWrite === true)}
        bus
      />
      <Wire
        points={[
          [815, ALU_OUT[1]],
          [815, 460],
          [MEM_WB, 460],
        ]}
        look={look(busy("MEM"))}
        bus
        title="ALU result"
      />
      <Dot at={[815, ALU_OUT[1]]} look={look(busy("MEM"))} />
      <Wire
        points={[
          [DMEM.x + DMEM.width, 340],
          [MEM_WB, 340],
        ]}
        look={look(busy("MEM") && memWb?.control.memRead === true)}
        bus
        title="read data"
      />
      <Wire
        points={[
          [EX_MEM + REG_WIDTH, 142],
          [MEM_WB, 142],
        ]}
        look={look(busy("MEM"))}
        bus
        title="control signals"
      />
      <Wire
        points={[
          [EX_MEM + REG_WIDTH, 490],
          [MEM_WB, 490],
        ]}
        look={look(busy("MEM") && memWb?.writeRegister != null)}
        title="destination register"
      />
      <Unit
        {...MEM_BRANCH}
        label="Branch?"
        look={look(branchStage === "MEM" && resolvedStage === "MEM")}
        title={
          branchStage === "MEM"
            ? "Branches are decided here"
            : "Not used: branches resolve in another stage"
        }
      />

      {/* ── WB ─────────────────────────────────────────────────────────────────────────── */}
      <Mux
        {...MEM_TO_REG}
        selected={memWb?.control.regWrite ? memToRegIndex[memWb.control.memToReg] : null}
        inputLabels={["alu", "mem", "+8", "sc"]}
        look={look(memWb?.control.regWrite === true)}
        title="MemtoReg"
      />
      <Wire
        points={[
          [MEM_WB + REG_WIDTH, 460],
          [1030, 460],
          [1030, muxInput(MEM_TO_REG, 0)[1]],
          muxInput(MEM_TO_REG, 0),
        ]}
        look={look(memWb?.control.memToReg === "alu" && memWb.control.regWrite)}
        bus
      />
      <Wire
        points={[
          [MEM_WB + REG_WIDTH, 340],
          [1025, 340],
          [1025, muxInput(MEM_TO_REG, 1)[1]],
          muxInput(MEM_TO_REG, 1),
        ]}
        look={look(memWb?.control.memToReg === "mem")}
        bus
      />
      {/* Write back: value and register, along the bottom to the register file */}
      <Wire
        points={[
          muxOutput(MEM_TO_REG),
          [1090, muxOutput(MEM_TO_REG)[1]],
          [1090, 545],
          [285, 545],
          [285, WD[1]],
          WD,
        ]}
        look={look(memWb?.control.regWrite === true)}
        bus
        title={memWb?.writeData != null ? `write data = ${hex(memWb.writeData)}` : "write data"}
      />
      <Dot
        at={[1075, 360]}
        look={memWbForward ? "forward" : look(memWb?.control.regWrite === true)}
      />
      <Wire
        points={[[MEM_WB + REG_WIDTH, 490], [1110, 490], [1110, 560], [275, 560], [275, WR[1]], WR]}
        look={look(memWb?.writeRegister != null)}
        title="write register"
      />

      {/* ── Values latched in the pipeline registers (drawn last, on top) ──────────────── */}
      {idEx && (
        <>
          <ValueTag at={[458, RD1[1] - 8]} text={hex(idEx.readData1)} />
          <ValueTag at={[458, RD2[1] - 8]} text={hex(idEx.readData2)} />
        </>
      )}
      {exMem && <ValueTag at={[ALU_OUT[0] + 42, ALU_OUT[1] - 8]} text={hex(exMem.aluResult)} />}
      {exMem && exMem.control.branch !== "none" && (
        <ValueTag
          at={[ALU_OUT[0] + 42, ALU.y + 60]}
          text={`zero=${exMem.zero ? 1 : 0}`}
          kind="control"
        />
      )}
      {memWb?.memData != null && <ValueTag at={[968, 332]} text={hex(memWb.memData)} />}
      {memWb && memWb.writeRegister !== null && memWb.writeData !== null && (
        <ValueTag at={[690, 545]} text={`${reg(memWb.writeRegister)} ← ${hex(memWb.writeData)}`} />
      )}
      {forwarding && (
        <ValueTag
          at={[FORWARDING.x + FORWARDING.width / 2, FORWARDING.y + FORWARDING.height + 14]}
          text={`A: ${fwdA}  B: ${fwdB}`}
          look="forward"
        />
      )}
      {record?.resolved && (
        <ValueTag
          at={[redirectX, redirectY - 10]}
          text={`${record.resolved.taken ? "taken" : "not taken"}${record.resolved.mispredicted ? " ✗ flush" : " ✓"}`}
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
