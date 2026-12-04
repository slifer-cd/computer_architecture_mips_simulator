// The example programs (examples/*.asm), bundled into the app as text by Vite
// (import.meta.glob with ?raw): adding a file to examples/ adds it to the Examples list.

export interface Example {
  /** File name without .asm, e.g. "array-sum". */
  id: string;
  /** The first line of the header comment, e.g. "Array sum". */
  title: string;
  source: string;
}

const files = import.meta.glob<string>("../../examples/*.asm", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Teaching order; examples not listed here come after, by name. */
const ORDER = [
  "array-sum",
  "function-call",
  "recursion",
  "forwarding",
  "branch-prediction",
  "ll-sc",
];

const rank = (id: string) => {
  const i = ORDER.indexOf(id);
  return i === -1 ? ORDER.length : i;
};

export const EXAMPLES: readonly Example[] = Object.entries(files)
  .map(([path, source]) => {
    const id = path.slice(path.lastIndexOf("/") + 1, -".asm".length);
    const first = source.split("\n", 1)[0];
    const title = first.startsWith("#") ? first.slice(1).trim() : id;
    return { id, title, source };
  })
  .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));

/** The example with this id, if there is one. */
export function findExample(id: string): Example | undefined {
  return EXAMPLES.find((example) => example.id === id);
}
