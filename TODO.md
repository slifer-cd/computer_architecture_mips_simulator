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

## Later

- [ ] Tests: none yet. The most useful one to keep: the pipeline-vs-single-cycle comparison
      (same final registers and memory) over all settings.
