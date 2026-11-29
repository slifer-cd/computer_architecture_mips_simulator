# MIPS Assembler & Pipeline Simulator

A browser-based assembler and simulator for **MIPS**. Write MIPS assembly, assemble it, then run
it one instruction at a time or through a 5-stage pipeline, while a datapath schematic shows how
the data flows.

**Live:** https://slifer-cd.github.io/computer_architecture_mips_simulator/

> Work in progress: the features below are planned and being built step by step.

## Features

**Assembler**

- The core instruction set from the MIPS green sheet (`MIPS_Green_Sheet.pdf`, page 1, left
  column), no floating point
- Pseudo-instructions: `blt`, `bgt`, `ble`, `bge`
- Directives: `.text`, `.data`, `.word`, `.half`, `.byte`
- Errors shown at their lines

**Simulator**

- Two modes: without pipelining (one instruction at a time) and a 5-stage pipeline
  (IF, ID, EX, MEM, WB)
- Pipeline settings: forwarding on / off, the stage where branches are resolved (ID, EX, MEM),
  and branch prediction (off, static not taken, static taken, dynamic 1-bit, dynamic 2-bit)
  with a branch target buffer
- Datapath schematic for each mode, with the active paths, live values, control signals and,
  in pipeline mode, the instruction in each stage
- Pipeline cycle chart with stalls, bubbles, flushes and forwarding
- Step, Run, Reset, Step Back, and an Examples list
- Statistics, registers and memory, shown on request

## Development

The project uses [Vite+](https://viteplus.dev) (the `vp` CLI), React 19, TypeScript and
Tailwind CSS.

```sh
vp install        # install dependencies
vp dev            # start the dev server
vp run build      # type check + production build into dist/
vp check          # format, lint and type check
vp test           # run the tests
```

Every push to `main` is built and deployed to GitHub Pages by
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
