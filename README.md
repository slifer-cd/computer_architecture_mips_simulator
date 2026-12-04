# MIPS Assembler & Pipeline Simulator

A browser-based assembler and simulator for **MIPS**. Write MIPS assembly, assemble it, then run
it one instruction at a time (single-cycle) or through a 5-stage pipeline, while a datapath
schematic, drawn like the figures of Patterson & Hennessy's _Computer Organization and Design_,
shows how the data flows.

**Live:** https://slifer-cd.github.io/computer_architecture_mips_simulator/

It can be installed as a desktop app (Chrome / Edge: the **Install** button in the address
bar) and then works offline; it updates itself when a new version is deployed.

## Features

**Assembler**

- The core instruction set from the MIPS green sheet (`MIPS_Green_Sheet.pdf`, page 1, left
  column; 31 instructions), no floating point
- Pseudo-instructions: `blt`, `bgt`, `ble`, `bge`
- Directives: `.text`, `.data`, `.word`, `.half`, `.byte`
- Every error and warning listed and marked at its line; click a message to jump to it

**Simulator**

- Two modes: single-cycle (one instruction per step) and a 5-stage pipeline (IF, ID, EX, MEM,
  WB); both give the same final registers and memory
- Pipeline settings: forwarding on / off, the stage where `beq` / `bne` are resolved (ID, EX,
  MEM), and branch prediction (off, static not taken, static taken, dynamic 1-bit, dynamic
  2-bit) with a 16-entry branch target buffer
- Datapath schematics for both modes: the active paths, live values on the wires, control
  signals, and in pipeline mode the instruction in each stage, the pipeline registers with their
  WB / M / EX control fields, the hazard detection unit (stalls, bubbles), the forwarding unit
  and flushes
- Pipeline cycle chart (instruction × cycle) with stalls, flushes, forwarding and branch
  predictions
- Step, Run (with a speed setting), Step Back, Reset
- Registers, memory (data, stack, text), statistics (CPI, stalls, mispredictions) and the BTB,
  shown on request
- An Examples menu: array sum, function call and the stack, recursion, forwarding and stalls,
  branch prediction, `ll` / `sc`; each example's header comment says what to look at

## Development

The project uses [Vite+](https://viteplus.dev) (the `vp` CLI), React 19, TypeScript and
Tailwind CSS.

```sh
vp install        # install dependencies (also installs the pre-commit hook)
vp dev            # start the dev server
vp run build      # type check + production build into dist/
vp check          # format, lint and type check
vp test           # run the tests
```

- Tests (`*.test.ts` next to the code) cover the instruction encodings, what each instruction
  does, Step Back, and every example program; the pipeline must end with the same registers and
  memory as the single-cycle simulator in all 30 setting combinations.

- The pre-commit hook runs `vp check --fix` on the staged files.
- Example programs live in [`examples/`](examples); a new `.asm` file there appears in the
  Examples menu.
- Every push to `main` is built and deployed to GitHub Pages by
  [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
