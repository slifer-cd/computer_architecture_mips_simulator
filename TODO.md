# TODO

## Next

- [ ] **Examples**: write `examples/*.asm` (array sum, function call + stack, recursion,
      load-use / forwarding demo, branch prediction loop, `ll` / `sc`), each with a header
      comment saying what to look at; check every comment against a real run.
- [ ] `src/utils/examples.ts`: bundle them with `import.meta.glob` + `?raw`.
- [ ] Examples list in `Toolbar.tsx` + loading an example in `App.tsx`.
- [ ] **Deploy**: turn on GitHub Pages (Settings → Pages → Source: GitHub Actions), merge
      `dev` into `main`, check that the workflow run succeeds and the page works.
- [ ] Update `README.md` to describe what is built (it still says "planned").
- [ ] `index.html`: real page title (still `computer_architecture_mips_simulator`) and a favicon.

## Smaller fixes

- [ ] Clicking a message should jump to its line (`Messages` has `onSelectLine`, not wired; the
      editor needs a way to scroll to / select a line).
- [ ] `CodeEditor`: the gutter gets wider (code shifts right) when an error dot appears; reserve
      the dot's space.
- [ ] Side panels repeat their tab name as a header (Registers / Memory / Statistics / BTB):
      remove the inner headers (4 files).
- [ ] Schematic size: better since the narrower editor, `FONT` 14 and the Datapath / Cycle
      chart tabs (single-cycle ≈ 14 px, pipeline ≈ 10 px on a 1600 × 900 window). The pipeline
      drawing is still the smaller one (it is denser); options: zoom / pan, or hiding the editor.
- [ ] The narrower editor cuts long comment lines (the sample's `# $t0 = …`); widen the clamp
      or shorten the sample's comments.
- [ ] Step Back after Run reaches the end: the first Step Back changes nothing (the Run loop
      records the state before the final `advance` that returns false; 51 cycles needed 52
      Step Backs).
- [ ] Run speed setting (Run is always full speed). Pipeline Run is limited by copying the state
      (with the 256-cycle trace) for Step Back (~0.5 ms per cycle); keep the trace outside the
      copied state if it gets slow.
- [ ] Use `utils/format.ts` `hex()` in `memory.ts`, `decode.ts`, `singleCycle.ts`,
      `pipeline/pipeline.ts` (each has a local copy).
- [ ] The segmented button group is written three times (`Toolbar`, `MemoryPanel`,
      `PipelineSettings`); a shared component would remove the copies.
- [ ] `CycleRecord` only records forwarding into EX; forwarding into ID (branch comparator / `jr`)
      isn't shown in the chart or the pipeline schematic (its RD1 / RD2 tags show the register
      file values, before forwarding).
- [ ] `assembler/types.ts`: `labels` as `{ name, line }[]` so `SymbolInfo.line` is right for a
      label alone on its line.
- [ ] Pre-commit hook (`vp config` + `staged` in `vite.config.ts`, as in the PIC project).

## Open questions

- [ ] Should the BTB also remember jumps (no bubble for known `j` / `jal`)? Currently `beq` /
      `bne` only.
- [ ] Editor marker in pipeline mode shows all instructions in flight (one label per stage):
      keep, or show only one?
- [ ] Tests: none yet (only when asked). The pipeline-vs-single-cycle comparison over all
      settings would be the most useful one to keep.
