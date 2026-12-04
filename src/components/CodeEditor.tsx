// The code editor: a transparent textarea on top of a highlighted copy of the same text.
//
//   ┌ gutter ─────────────┬ code ─────────────────────────────────┐
//   │ [IF][EX] ●  12      │ highlighted lines (behind)            │
//   │                     │ textarea, transparent text (on top)   │
//   └─────────────────────┴───────────────────────────────────────┘
//
// - The highlighted layer sets the size; the textarea is stretched over it and never scrolls by
//   itself. The outer box scrolls both, and the gutter with them (it sticks to the left edge).
// - Both layers must use the same font, size, line height, padding and tab size, or the
//   characters stop lining up.
// - Line backgrounds (current line, errors) are drawn in the highlighted layer, so they show
//   through the transparent textarea.
// - The parent can call `goToLine` through `ref` (e.g. when a message is clicked).

import { useImperativeHandle, useRef, type KeyboardEvent, type Ref } from "react";
import type { AssemblerMessage } from "../assembler/types.ts";
import { highlight } from "../utils/highlight.ts";

/** A marker on a source line, e.g. the instruction being executed, or a pipeline stage. */
export interface LineMarker {
  line: number;
  /** Short text shown in the gutter, e.g. "IF" (may be empty). */
  label: string;
  /** Tailwind classes for the label, e.g. "bg-stage-if text-white". */
  className: string;
}

/** What the parent can do through `ref`. */
export interface CodeEditorHandle {
  /** Focuses the editor, selects line `line` (1-based) and scrolls it into view. */
  goToLine: (line: number) => void;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Assembler messages, marked at their lines. */
  messages: AssemblerMessage[];
  /** Lines being executed. */
  markers: LineMarker[];
  readOnly?: boolean;
  ref?: Ref<CodeEditorHandle>;
}

/** Height of one line; the same in the gutter, the highlighted layer and the textarea. */
const LINE = "h-[1.5em]";

export function CodeEditor({ value, onChange, messages, markers, readOnly = false, ref }: Props) {
  const lines = highlight(value);
  const scroller = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({
    goToLine(line: number) {
      const textarea = area.current;
      if (!textarea) return;
      const texts = textarea.value.split("\n");
      const index = Math.min(Math.max(line, 1), texts.length) - 1;
      const start = texts.slice(0, index).reduce((sum, text) => sum + text.length + 1, 0);
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(start, start + texts[index].length);
      // The textarea never scrolls itself: scroll the outer box to the line in the other layer
      layer.current?.children[index]?.scrollIntoView({ block: "center" });
      if (scroller.current) scroller.current.scrollLeft = 0;
    },
  }));

  const messagesAt = new Map<number, AssemblerMessage[]>();
  for (const message of messages) {
    messagesAt.set(message.line, [...(messagesAt.get(message.line) ?? []), message]);
  }
  const markersAt = new Map<number, LineMarker[]>();
  for (const marker of markers) {
    markersAt.set(marker.line, [...(markersAt.get(marker.line) ?? []), marker]);
  }

  /** Tab inserts a tab character instead of moving the focus. */
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab" || event.shiftKey || readOnly) return;
    event.preventDefault();
    const area = event.currentTarget;
    area.setRangeText("\t", area.selectionStart, area.selectionEnd, "end");
    onChange(area.value);
  };

  return (
    <div
      ref={scroller}
      className="h-full overflow-auto bg-panel font-mono text-ui leading-[1.5] [tab-size:4]"
    >
      <div className="flex min-h-full min-w-max">
        {/* Gutter: markers, message mark, line number */}
        <div className="sticky left-0 z-10 shrink-0 border-r border-border bg-panel py-1 text-muted select-none">
          {lines.map((_, i) => {
            const line = i + 1;
            const lineMessages = messagesAt.get(line);
            const hasError = lineMessages?.some((m) => m.severity === "error");
            return (
              <div key={line} className={`${LINE} flex items-center justify-end gap-1 pr-2 pl-1`}>
                {markersAt.get(line)?.map((marker) =>
                  marker.label ? (
                    <span
                      key={marker.label}
                      className={`rounded px-1 leading-tight ${marker.className}`}
                    >
                      {marker.label}
                    </span>
                  ) : null,
                )}
                {/* Always there (empty without a message), so the gutter never changes width */}
                <span
                  className={`w-[1ch] text-center ${hasError ? "text-error" : "text-warning"}`}
                  title={lineMessages?.map((m) => m.text).join("\n")}
                >
                  {lineMessages ? "●" : ""}
                </span>
                <span className="min-w-[3ch] text-right">{line}</span>
              </div>
            );
          })}
        </div>

        {/* Code: highlighted layer behind, textarea on top */}
        <div className="relative grow">
          <div ref={layer} aria-hidden className="py-1 whitespace-pre">
            {lines.map((segments, i) => {
              const line = i + 1;
              const lineMessages = messagesAt.get(line);
              const background = markersAt.has(line)
                ? "bg-current-line"
                : lineMessages?.some((m) => m.severity === "error")
                  ? "bg-error/10"
                  : lineMessages
                    ? "bg-warning/10"
                    : "";
              return (
                <div key={line} className={`${LINE} px-2 ${background}`}>
                  {segments.length === 0
                    ? " "
                    : segments.map((segment, k) => (
                        <span key={k} className={segment.className}>
                          {segment.text}
                        </span>
                      ))}
                </div>
              );
            })}
          </div>

          <textarea
            ref={area}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="Assembly code"
            className="absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent px-2 py-1 whitespace-pre text-transparent caret-text outline-none [tab-size:4] selection:bg-accent/30"
          />
        </div>
      </div>
    </div>
  );
}
