// Memory layout. Code starts at 0 (simpler numbers than MARS); students won't rely on these
// values.
//
//   0x0000 ┌──────────────┐  TEXT_BASE    .text (code), 2048 instructions at most
//          │    .text     │
//   0x2000 ├──────────────┤  DATA_BASE    .data, $gp
//          │    .data  ↓  │
//          │              │
//          │    stack  ↑  │
//   0x3ffc └──────────────┘  SP_INIT      $sp (last word)
//   0x4000                   MEMORY_SIZE  (first address outside memory)

/** Start of the `.text` segment. */
export const TEXT_BASE = 0x0000_0000;

/** Start of the `.data` segment; also the end of the room for `.text`. */
export const DATA_BASE = 0x0000_2000;

/** Total memory in bytes (16 KiB). Addresses from here on are outside memory. */
export const MEMORY_SIZE = 0x0000_4000;

/** Start value of `$gp`. */
export const GP_INIT = DATA_BASE;

/** Start value of `$sp`: the last word of memory. The stack grows down from here. */
export const SP_INIT = MEMORY_SIZE - 4;
