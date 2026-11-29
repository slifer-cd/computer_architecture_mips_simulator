# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A MIPS assembler with two ways to simulate the assembled program:

- **Without pipelining**: one instruction at a time.
- **With a 5-stage pipeline**.

No reference assembler: the output is checked against the green sheet.

## Pipeline

- **Branches**: no architectural delay slot. The hardware inserts the bubble (stall / flush),
  so a program gives the same result in both modes.
- **Hazards**: forwarding and load-use stalls. Forwarding is a setting: when it is off, the
  hazard unit stalls until the value is written back.
- **Branch settings** (chosen by the user in the UI):
  - resolution stage: ID, EX or MEM;
  - prediction on or off;
  - prediction type: static not taken, static taken, dynamic 1-bit, dynamic 2-bit.
- **Jumps** (`j`, `jal`, `jr`) are resolved in ID; the branch resolution setting only applies
  to `beq` / `bne`.
- **Register file**: written in the first half of the cycle, read in the second half, so WB and
  ID in the same cycle don't conflict.
- **Forwarding off**: the dependent instruction waits in ID until the value is written back.
- **Cycle chart trace**: the last 256 cycles are kept (the trace is copied for Step Back).
- **Prediction off** behaves like static not taken: fetch sequentially, flush on a taken branch.
- **Branch target buffer** in IF gives the target early (static taken and the dynamic
  predictors). The first time a branch is seen it has no entry, so the prediction can't be used.
  The BTB is shown in the UI. Fixed size: 16 entries, direct-mapped by PC.

## Program end

No syscalls. The program stops when the PC runs past the last instruction. Results are read from
the registers and memory.

## UI

- A **schematic (SVG)** of the datapath that shows the data flow. Two schematics, one per mode:
  the single-cycle datapath, and the pipelined one (IF/ID, ID/EX, EX/MEM, MEM/WB registers,
  forwarding and hazard units). It shows:
  - the active paths, highlighted;
  - live values on the wires (PC, register values, ALU result, memory data, mux selections);
  - the control signals and their values;
  - in pipeline mode, the instruction in each stage, with stalls, flushes and forwarding in
    their own colours.
- **Pipeline cycle chart**: instruction × cycle (IF ID EX MEM WB per row), with stalls,
  bubbles, flushes and forwarding.
- **Statistics, registers, memory**: hidden by default; the user opens them (a button or
  similar) when they want to see them.
- **Controls**: Step / Run / Reset, Step Back, Examples list.
- **Code editor**: syntax highlighting, line numbers, assembler errors marked at their lines
  and listed, a marker on the line being executed.

## Deploy

GitHub Pages: a workflow builds and deploys on every push to `main`.

## Architecture (planned)

```
src/isa/         facts about MIPS, shared by everything (lookups only, no logic)
src/assembler/   source text -> AssemblyResult          (pure TS, no React)
src/simulator/   AssemblyResult -> running machine       (pure TS, no React)
src/components/  React panels; App.tsx owns all state and wires everything together
src/utils/       helpers for the UI
examples/        .asm programs, each with a header comment saying what it does
```

### `isa/`

- `instructions.ts`: the 31 instructions as data: mnemonic, format (R / I / J), opcode, funct,
  operand shape (`rd, rs, rt` / `rt, imm(rs)` / `label` ...), immediate kind (sign / zero
  extended).
- `registers.ts`: the 32 register names (`$zero` … `$ra`), numbers, `$0`–`$31` aliases.
- `pseudo.ts`: `blt bgt ble bge` and their expansions (`slt $at …` + `bne` / `beq`).
- `control.ts`: main control unit table (RegDst, ALUSrc, MemtoReg, RegWrite, MemRead, MemWrite,
  Branch, Jump, ALUOp) and ALU control; used by both simulators and the schematics.
- `memoryMap.ts`: `.text` / `.data` start addresses, memory size, start values of `$sp` / `$gp`.

### `assembler/` (`assembler.ts` runs the stages)

- `types.ts`: Token, Statement, AssemblerMessage, AssemblyResult.
- `lexer.ts`: line → tokens (label, mnemonic, register, number, directive, comma, parens,
  comment). Reused for syntax highlighting.
- `parser.ts`: tokens → statements; checks operands against `isa/instructions.ts`.
- `expand.ts`: pseudo-instructions → real instructions.
- `symbols.ts`: **pass 1**: address counter per segment, symbol table, address per statement.
- `encoder.ts`: **pass 2**: machine words and data bytes (branch offsets in words from PC + 4,
  jump targets, range checks).
- `assembler.ts`: runs every stage even after errors; returns the text image, data image,
  source line ↔ address map and messages.

### `simulator/`

- `memory.ts`: byte-addressed, big-endian; alignment and range checks stop the run.
- `decode.ts`: word → fields (opcode, rs, rt, rd, shamt, funct, imm, target) + instruction entry.
- `alu.ts`: ALU operations with overflow detection; shared by both simulators.
- `state.ts`: the one plain, copyable state object (PC, registers, memory, pipeline registers,
  predictor, statistics) and its copy function. Any new hidden state goes here, or Step Back
  breaks.
- `singleCycle.ts`: `step()` runs one instruction and returns the wire values for the schematic.
- `pipeline/types.ts`: IF/ID, ID/EX, EX/MEM, MEM/WB register types; pipeline settings.
- `pipeline/hazards.ts`: forwarding unit and hazard detection (load-use, forwarding off).
- `pipeline/predictor.ts`: not taken / taken / 1-bit / 2-bit prediction and the BTB.
- `pipeline/pipeline.ts`: `step()` advances one clock cycle over the 5 stages, handles flushes,
  records each cycle for the chart.
- `history.ts`: ring buffer of states for Step Back.

### `components/` and `utils/`

- `Toolbar.tsx`: Assemble, mode switch, Step / Run / Reset / Step Back, Examples, panel toggles.
- `CodeEditor.tsx`: editor with line numbers, highlighting, error marks, current-line markers.
- `Messages.tsx`: assembler and runtime messages.
- `PipelineSettings.tsx`: forwarding, branch resolution stage, prediction type.
- `CycleChart.tsx`: instruction × cycle chart.
- `schematic/parts.tsx`: shared SVG pieces (wire, mux, unit box, pipeline register).
- `schematic/SingleCycleDatapath.tsx`, `schematic/PipelineDatapath.tsx`: the two schematics.
- `RegistersPanel.tsx`, `MemoryPanel.tsx`, `StatsPanel.tsx`, `BtbPanel.tsx`: hidden by default.
- `utils/highlight.ts`: lexer tokens → coloured spans.
- `utils/examples.ts`: bundles `examples/*.asm` (`import.meta.glob` + `?raw`).
- `utils/format.ts`: hex / binary formatting.
- `index.css`: Tailwind import and the theme (colours, text size).

### Build order

`isa/instructions.ts` → `isa/registers.ts` → `isa/pseudo.ts` → `isa/memoryMap.ts` →
`isa/control.ts` → the assembler, from `lexer.ts` onward.

## Working rules (set by the user)

- Code is written **one file at a time**. Never add or change code in more than one file in a
  single step.
- Don't write tests unless asked.
- All coding happens on the `dev` branch only. Never create other branches.

## Technologies

- **Vite+** (`vp` global CLI)
- **React 19**
- **TypeScript**
- **Tailwind CSS v4**

## Instruction set

- Reference: `MIPS_Green_Sheet.pdf` (Patterson & Hennessy, 4th ed.).
- Supported: the left column of page 1, the core instruction set (31 instructions). No
  floating-point instructions.
  - R: `add addu sub subu and or nor slt sltu sll srl jr`
  - I: `addi addiu andi ori slti sltiu lui beq bne lw lbu lhu ll sw sb sh sc`
  - J: `j jal`
- Memory is big-endian (green sheet, Data Alignment).
- Pseudo-instructions: `blt`, `bgt`, `ble`, `bge`.
- Directives: `.text`, `.data`, `.word`, `.half`, `.byte`.
- Numbers: decimal (`42`, `-3`), hex (`0x1f`), binary (`0b101`).
- Labels: a label definition must end with a colon (`loop:` or `loop :`, spaces allowed
  before the colon); without it the word is read as a mnemonic. Labels go on their own line (the label then belongs to the next statement) or on the same line
  as an instruction / directive.
- Addresses: `.text` starts at `0x00000000`, `.data` at `0x00002000`; `$gp = 0x00002000`,
  `$sp = 0x00003ffc`. Students won't rely on these values.
- `jal`: `R[31] = PC + 8`, as on the green sheet. The assembler automatically puts a `nop`
  (`sll $zero, $zero, 0` = `0x00000000`) after every `jal`, so `jr $ra` returns past it and
  nothing useful is skipped. Pass 1 counts `jal` as 2 words.
- Overflow on `add`, `addi`, `sub` does not stop the run: the result wraps around.
- `ll` / `sc`: `ll` sets the link to its address; any store touching the linked word clears
  it; `sc` stores and writes 1 only if the link is still set to its address, otherwise stores
  nothing and writes 0; `sc` always clears the link.
- `.text` is read-only: a store below `.data` is a runtime error.
- `$ra` starts at 0 (like the other registers except `$sp` / `$gp`), so a `jr $ra` in main
  jumps back to the first instruction and the program starts again (registers and memory are
  not reset).

## Runtime errors

A misaligned access, an address outside memory or an invalid instruction stops the simulation
with a message that names the instruction.
