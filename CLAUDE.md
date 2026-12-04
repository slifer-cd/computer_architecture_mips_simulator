# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A browser-based **MIPS assembler and simulator** (TypeScript + React 19) with two ways to run the
assembled program, each with its own datapath schematic:

- **Single-cycle**: one instruction per step.
- **5-stage pipeline** (IF, ID, EX, MEM, WB): one clock cycle per step, with forwarding,
  stalls, flushes and branch prediction.

Status: the assembler, both simulators, the UI (editor, messages, toolbar, both schematics,
cycle chart, Registers / Memory / Statistics / BTB panels) and the examples work; the README,
page title and favicon (`public/favicon.svg`) are done, and the site is live on GitHub Pages
(https://slifer-cd.github.io/computer_architecture_mips_simulator/); installable and offline
(PWA); tests with `vp test`. Still to do: see `TODO.md`.

No reference assembler: the output is checked against the green sheet (`MIPS_Green_Sheet.pdf`).

## Working rules (set by the user)

- Code is written **one file at a time**. Never add or change code in more than one file in a
  single step. (A change that must touch two files is split into two steps.)
- Propose the next small step; the user says "go ahead" / "next step" to continue.
- Don't write tests unless asked.
- All coding happens on the `dev` branch only. Never create other branches. Commit / push only
  when asked.
- Keep this file and `TODO.md` up to date.

## Toolchain

- **Vite+** (`vp` global CLI) with pnpm; `AGENTS.md` holds the generic Vite+ rules.
  - `vp install`, `vp dev`, `vp run build` (`tsc -b && vp build`; plain `vp build` skips the
    type check), `vp check` (Oxfmt + Oxlint, type-aware), `vp check --fix`.
  - Run TS scripts with `vpx <file>`; don't add `tsx` / `ts-node`.
  - Pre-commit hook: `.vite-hooks/pre-commit` runs `vp staged`, which runs `vp check --fix` on
    the staged files (`staged` in `vite.config.ts`); a lint / type error stops the commit.
    `prepare` (`vp config --no-agent`) installs it on `vp install`; `vp hooks status` /
    `enable` / `disable`. `--no-agent` so installs don't rewrite `AGENTS.md` / `CLAUDE.md`.
- **React 19** with the React Compiler (Babel preset in `vite.config.ts`).
- **TypeScript** (strict; `verbatimModuleSyntax`, `erasableSyntaxOnly`: no `enum`, use
  `import type`, relative imports with the `.ts` / `.tsx` extension).
- **Tailwind CSS v4** (`@tailwindcss/vite`), theme in `src/index.css`.
- **Deploy**: `.github/workflows/deploy.yml` builds and deploys to GitHub Pages on every push to
  `main` (`--base` = repo path). Pages is enabled (source: GitHub Actions). Release = merge
  `dev` into `main` and push; check the workflow run with `gh run list`.
- **Installable / offline (PWA)**: `vite-plugin-pwa` in `vite.config.ts` (`pwaOptions`) makes
  `manifest.webmanifest` (icons `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`,
  rendered from `favicon.svg`) and a Workbox service worker that precaches every built file;
  `registerType: "autoUpdate"` (a new version is used from the next start). Only active in
  `vp run build` / `vp preview`, not in `vp dev`. Checked: Chrome reports no installability
  errors, and the built app reloads and runs with the network off.

## Tests

`vp test` (Vitest, built into Vite+; import from `vite-plus/test`, no config needed). Test files
sit next to the code as `*.test.ts`; about 0.5 s for all of them. Run `vp test` after changing
the assembler or a simulator; when the user asks for a new feature, add tests only if asked.

- `src/simulator/examples.test.ts`: every example assembles and gives what its header comment
  says (results, stalls, CPI, wrong predictions per predictor, instruction count, lowest
  `$sp`); and the pipeline in all 30 settings ends with the same registers, memory and
  instruction count as single-cycle. **Change an example's header → change this test.**
- `src/assembler/assembler.test.ts`: the word of every instruction (worked out by hand from the
  green sheet formats, not copied from the assembler's output), pseudo-instructions, data
  directives (big-endian, alignment), labels, `lineOf`, errors and immediate ranges.
- `src/simulator/singleCycle.test.ts`: instruction behaviour (overflow wraps, signed / unsigned
  compares, zero-extension, shifts, byte / half loads and stores, `ll` / `sc`, `jal` PC + 8),
  program end, runtime errors.
- `src/simulator/history.test.ts`: `History` ring buffer, `copyState` independence and sharing,
  Step Back = a fresh run to the same cycle (pipeline past `TRACE_LIMIT`, and single-cycle).

Checked that they catch bugs: removing MEM/WB forwarding fails 9 tests. UI checks are done by
hand in a headless browser (Playwright, installed in the session scratchpad, not in the
project).

## Conventions and gotchas

- **Tailwind only generates classes written out in full in the source.** Never build class
  names at runtime (`"stroke-x".replace(...)`); use literal maps (see `schematic/parts.tsx`
  `STROKE` / `FILL`, `STAGE_CLASS` in `App.tsx` / `CycleChart.tsx`).
- **React Compiler**: don't reassign a variable from a callback inside an effect (the page goes
  blank); keep such state in a local object (`last.values = ...` in the Run loop).
- Components files export only components (Fast Refresh); helpers go in `.ts` files
  (e.g. `schematic/geometry.ts`).
- All 32-bit values in the simulator are **unsigned** numbers (0 .. 2^32 - 1); use `| 0` for
  the signed view.
- One text size (`text-ui`, 13 px) and one set of colours (light + dark, `--c-*` custom
  properties → `bg-panel`, `text-muted`, `bg-stage-ex`, `text-syntax-register`, ...).

## Instruction set and assembler syntax

- Supported: the left column of green sheet page 1 (31 instructions), no floating point.
  - R: `add addu sub subu and or nor slt sltu sll srl jr`
  - I: `addi addiu andi ori slti sltiu lui beq bne lw lbu lhu ll sw sb sh sc`
  - J: `j jal`
- Pseudo-instructions: `blt bgt ble bge` → `slt $at, …` + `bne` / `beq` (2 words). No `nop`,
  `li`, `move` for the user.
- Directives: `.text`, `.data`, `.word` (numbers or labels), `.half`, `.byte`. `.word` / `.half`
  are aligned automatically.
- Numbers: decimal, `0x` hex, `0b` binary, optional sign. No octal (`010` = 10).
- Labels end with a colon (`loop:` or `loop :`); several per line allowed; a label alone on a
  line belongs to the next statement; labels at the end mark the end address. Labels are
  case-sensitive and can't be instruction names; mnemonics / registers are case-insensitive.
- Immediates: sign-extended -32768..32767; `andi` / `ori` / `lui` 0..65535; `shamt` 0..31.
- Memory map: `.text` at `0x0000`, `.data` at `0x2000`, 16 KiB total; `$gp = 0x2000`,
  `$sp = 0x3ffc`; all other registers start at 0. Big-endian.
- `jal` writes `PC + 8` (green sheet); the assembler (`expand.ts`) puts a `nop`
  (`0x00000000`) after every `jal`, so returning skips nothing.
- Overflow on `add` / `addi` / `sub` wraps around (no trap).
- `ll` / `sc`: `ll` sets the link; any store touching the linked word clears it; `sc` stores and
  writes 1 only if the link is still set to its address, else stores nothing and writes 0; `sc`
  always clears the link.
- Program end: no syscalls; the run ends when the PC passes the last instruction. A `jr $ra` in
  main jumps to 0 and the program starts again (registers / memory not reset).
- Runtime errors (unaligned access, address outside memory, store into `.text`, invalid
  instruction) stop the run with a message naming the instruction.

## Pipeline behaviour

- No delay slot: the hardware stalls / flushes, so both modes give the same final registers and
  memory (checked on 7 programs × all 30 setting combinations).
- Register file written in the first half of a cycle, read in the second (WB + ID same cycle is
  fine).
- Settings (UI, changing one restarts the program): forwarding on / off; `beq` / `bne` resolved
  in ID, EX or MEM; prediction off / static not taken / static taken / 1-bit / 2-bit.
- Hazards: load-use = 1 stall; branch in ID needing a value from EX (1 stall) or a load in MEM
  (stall); forwarding off = wait in ID until the producer reaches WB.
- Jumps (`j`, `jal`, `jr`) are always resolved in ID (1 bubble); `jr` may stall for its register.
- Prediction off = static not taken. The BTB (16 entries, direct-mapped, `beq` / `bne` only)
  gives the target in IF for taken / 1-bit / 2-bit; a miss fetches PC + 4. New 2-bit entries start
  weakly in the direction seen. The BTB hit count includes wrong-path fetches. Decided: the BTB
  does not remember jumps (`j` / `jal` always cost 1 bubble).
- The trace keeps the last 256 cycles. Its records are never changed once added, so `copyState`
  shares them (a copy is ~20 µs instead of ~440 µs per cycle).

## Architecture

```
src/isa/         facts about MIPS (lookups only)
src/assembler/   source text -> AssemblyResult        (pure TS, no React)
src/simulator/   AssemblyResult -> running machine     (pure TS, no React)
src/components/  React; App.tsx owns all state
src/utils/       helpers: formatting (also used by the simulator), highlighting, examples
examples/        .asm programs, each with a header comment saying what to look at
```

### `examples/`

`array-sum`, `function-call`, `recursion` (Fibonacci), `forwarding` (forwarding on / off,
load-use), `branch-prediction` (nested loops, the 5 predictors), `ll-sc`. Rules: lines ≤ 30
characters (they must fit the editor, gutter markers included); code indented 7 columns; every
number in a header comment checked against a real run, and every example gives the same final
registers and memory in single-cycle and in all 30 pipeline settings.

### `isa/`

- `instructions.ts`: `INSTRUCTIONS` (mnemonic, format, opcode, funct, operand shape, immediate
  kind), `findByMnemonic`, `findByCode(opcode, funct)`.
- `registers.ts`: `REGISTER_NAMES`, `REG` (zero, at, gp, sp, fp, ra), `registerNumber("$t0" | "$8")`.
- `pseudo.ts`: `PSEUDO_INSTRUCTIONS` (expansions as data), `findPseudo`.
- `memoryMap.ts`: `TEXT_BASE`, `DATA_BASE`, `MEMORY_SIZE`, `GP_INIT`, `SP_INIT`.
- `control.ts`: `controlFor(mnemonic)` → RegDst, ALUSrc, ExtOp, **aluOp (the ALU operation
  directly, no 2-bit ALUOp + ALU control)**, MemRead, MemWrite, memSize, MemtoReg (alu / mem /
  pc+8 / sc), RegWrite, Branch (eq / ne), Jump (target / register), atomic (ll / sc).

### `assembler/` (`assemble(source)` in `assembler.ts`)

lex → parse → expand → pass 1 → pass 2; every stage runs even after errors; messages sorted by
line; `ok` = no errors.

- `types.ts`: Token, AssemblerMessage, Operand, Statement, SymbolInfo, AssemblyResult (`tokens`,
  `statements`, `symbols`, `text` words, `data` bytes, `lineOf` address → line, `messages`).
- `lexer.ts`: `lex`, `lexLine` (also used by syntax highlighting), `parseNumber`. Token `text`
  is always the exact source slice.
- `parser.ts`: `parse` → statements + `endLabels`; checks mnemonics, registers, operand shapes,
  directives, labels. A bad line gives no statement but keeps its labels for the next one.
- `expand.ts`: pseudo-instructions → real ones; `nop` after `jal`; `expandedFrom` marks them.
- `symbols.ts`: `pass1` → addresses per statement + symbol table; segment errors, size limits.
- `encoder.ts`: `pass2` → machine words / data bytes, range checks, undefined labels.
- Labels are `LabelDef { name, line }`: each keeps the line it is written on, so
  `SymbolInfo.line` is right for a label alone on its line and for end labels.

### `simulator/`

- `memory.ts`: one `Uint8Array` for the whole address space; `createMemory`, `load`, `store`,
  `fetch`; throws `MemoryError`.
- `decode.ts`: `decode(word)` (fields, `extImm`, `def`, `control`), `branchTarget`, `jumpTarget`,
  `disassemble`.
- `alu.ts`: `alu(op, a, b, shamt)` → result, zero, overflow.
- `state.ts`: `MachineState` (pc, registers, memory, link, textEnd, halted, error, cycles,
  instructions), `createState`, `copyState` (`structuredClone`, except the items of
  `trace` / `traceInstructions`, which are shared), `writeRegister`. **Any new hidden state must
  be in the state object, or Step Back breaks; never change a trace item after adding it.**
- `singleCycle.ts`: `step(state)` → `DatapathValues` (every wire of the datapath) or null.
- `history.ts`: `History` ring buffer (1000 entries) for Step Back.
- `pipeline/types.ts`: settings, `IfId` / `IdEx` / `ExMem` / `MemWb` (null = bubble), `BtbEntry`,
  `CycleRecord` (stages, stall, flushed, forwardA / B into EX, forwardIdA / B into ID,
  resolved), `PipelineState` (extends MachineState), `BTB_SIZE`, `TRACE_LIMIT`.
- `pipeline/hazards.ts`: `detectHazard`, `forwardEx`, `forwardId`, `forwardedValue`.
- `pipeline/predictor.ts`: `createBtb`, `predict`, `updateBtb`, `counterMeaning`.
- `pipeline/pipeline.ts`: `createPipelineState`, `step(state)` → `CycleRecord`. Order in a
  cycle: WB, MEM, EX, ID (hazards), IF (BTB), then resolved branches / jumps oldest first (a wrong
  prediction flushes younger instructions and redirects the PC).

### UI

- `App.tsx`: starts with the `array-sum` example; the toolbar's **Examples** menu loads one into
  the editor and assembles it (asks first if the editor's code was changed since the last load).
  The live machine is in a ref; React renders snapshots `{ now, before }` (panels
  highlight what changed); `datapath` = last single-cycle `DatapathValues`; Run =
  `setInterval`: at Speed "Max" 16 ms ticks with a 12 ms budget each, at 1 / 2 / 5 / 10 / 25
  steps per second one step per tick (Speed menu next to Run, can change while running); mode /
  settings changes restart the program.
  Layout: toolbar; pipeline settings bar (pipeline mode); editor + messages on the left
  (`clamp(22rem, 22vw, 26rem)`; the examples keep lines ≤ 30 characters so they fit;
  the toolbar's **Code** button hides the column, hidden with CSS so the editor keeps its
  state, and an Assemble with errors shows it again);
  main area = single-cycle schematic, or in pipeline mode tabs **Datapath / Cycle chart** (one
  at a time, full height); one side column with tabs
  (Registers / Memory / Statistics / BTB), closed by default.
- `components/`: `Toolbar`, `Segmented` (the one segmented button group: mode, branch stage,
  memory region / format), `CodeEditor` (transparent textarea over the highlighted text, gutter
  with stage-labelled markers, one per stage in pipeline mode (decided: keep); `goToLine`
  through `ref`), `Messages` (click → line),
  `PipelineSettings`, `CycleChart` (the whole trace, up to `TRACE_LIMIT` cycles; each row has
  cells only for its instruction's cycles, the rest is one spanning cell; stays scrolled to the
  newest), `RegistersPanel`, `MemoryPanel`, `StatsPanel`, `BtbPanel`.
- `components/schematic/`: drawn like the figures of Patterson & Hennessy 6th ed., chapter 4
  (the slides are in `Patterson6e_MIPS_Ch04.pdf`, git-ignored, not redistributed).
  - `parts.tsx`: shared SVG pieces: Wire, Dot, Unit, Alu, Mux, OvalUnit, AndGate,
    PipeRegister (with WB / M / EX control fields on top), PortLabel, WireLabel, BusWidth,
    ValueTag; `FONT` = 14 SVG units for every label.
  - `geometry.ts`: connection points: `muxInput` / `muxOutput` / `muxSelect` / `muxBottom`,
    `Oval`, `ovalEdge`, `ovalTop`.
  - `SingleCycleDatapath.tsx`: book figure 4.24 ("Datapath With Jumps Added", slide 32): the
    Control oval with every signal as a labelled wire with its value, branch adder + AND gate →
    branch mux → jump mux. Additions: jump mux input 2 = R[rs] (`jr`), RegDst input 31,
    MemtoReg PC + 8 / sc, ExtOp (sign / zero extend), bubble on the AND gate's Zero for `bne`.
    ALUOp shows `funct` for R-format (the ALU control decodes it), else the operation.
  - `PipelineDatapath.tsx`: book figure 4.65 ("Example: Branch Taken", slide 88) with the port
    names / control fields of 4.51 (slide 69): hazard detection unit (PCWrite, IF/IDWrite,
    control mux → bubble), forwarding unit + 00 / 01 / 10 muxes, RegDst mux in EX, the
    EX/MEM → ID forwarding path (into "=" and onto the `jr` input). The branch
    hardware follows the setting: "=" + adder in ID, or adder in EX with Branch AND Zero in EX /
    MEM. PC mux: PC + 4, BTB target, target from ID (branch / `j` / `jr` mux), redirect from EX /
    MEM. Values shown are those latched at the end of the cycle; WB shows what MEM/WB will
    write.
  - After changing a schematic, check it in a browser at the real size: labels collide easily
    (port names inside units, value tags next to units).
- `utils/`: `format.ts` (hex, signed, unsigned, binary; the one `hex` used everywhere, also by
  the simulator), `highlight.ts` (lexer → coloured segments), `examples.ts` (`EXAMPLES`:
  `examples/*.asm` bundled with `import.meta.glob` + `?raw`, in teaching order, title = first
  header comment line; `findExample`).
