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
- **Prediction off** behaves like static not taken: fetch sequentially, flush on a taken branch.
- **Branch target buffer** in IF gives the target early (static taken and the dynamic
  predictors). The first time a branch is seen it has no entry, so the prediction can't be used.
  The BTB is shown in the UI.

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
- Addresses: `.text` starts at `0x00000000`; `.data` is a separate area (start address to
  decide).

## Runtime errors

A misaligned access, an address outside memory or an invalid instruction stops the simulation
with a message that names the instruction.
