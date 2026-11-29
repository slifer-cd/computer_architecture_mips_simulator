// The messages panel: the assembler's errors and warnings, and the runtime error that stopped
// the run. Clicking a message selects its line (if the parent passes `onSelectLine`).

import type { AssemblerMessage } from "../assembler/types.ts";

/** The runtime error, with the source line of the instruction that caused it (if known). */
export interface RuntimeMessage {
  text: string;
  line: number | null;
}

interface Props {
  messages: AssemblerMessage[];
  runtimeError: RuntimeMessage | null;
  /** Shown when there is nothing else to show, e.g. "Assembled: 12 instructions, 16 bytes". */
  summary?: string;
  onSelectLine?: (line: number) => void;
}

export function Messages({ messages, runtimeError, summary, onSelectLine }: Props) {
  const errors = messages.filter((m) => m.severity === "error").length;
  const warnings = messages.length - errors;

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-2 py-1">
        <span className="font-semibold">Messages</span>
        {errors > 0 && <span className="text-error">{plural(errors, "error")}</span>}
        {warnings > 0 && <span className="text-warning">{plural(warnings, "warning")}</span>}
      </div>

      <ul className="min-h-0 grow overflow-auto py-1">
        {runtimeError && (
          <Row
            line={runtimeError.line}
            kind="Runtime error"
            className="text-error"
            text={runtimeError.text}
            onSelectLine={onSelectLine}
          />
        )}
        {messages.map((message, i) => (
          <Row
            key={i}
            line={message.line}
            kind={message.severity === "error" ? "Error" : "Warning"}
            className={message.severity === "error" ? "text-error" : "text-warning"}
            text={message.text}
            onSelectLine={onSelectLine}
          />
        ))}
        {!runtimeError && messages.length === 0 && summary && (
          <li className="px-2 text-success">{summary}</li>
        )}
      </ul>
    </div>
  );
}

interface RowProps {
  line: number | null;
  kind: string;
  className: string;
  text: string;
  onSelectLine?: (line: number) => void;
}

function Row({ line, kind, className, text, onSelectLine }: RowProps) {
  const clickable = line !== null && onSelectLine !== undefined;
  return (
    <li>
      <button
        type="button"
        disabled={!clickable}
        onClick={() => line !== null && onSelectLine?.(line)}
        className="flex w-full gap-2 px-2 text-left enabled:cursor-pointer enabled:hover:bg-accent-soft"
      >
        <span className="w-16 shrink-0 text-right text-muted">
          {line !== null ? `line ${line}` : ""}
        </span>
        <span className={`shrink-0 ${className}`}>{kind}</span>
        <span>{text}</span>
      </button>
    </li>
  );
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
