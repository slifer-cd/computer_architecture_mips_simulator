// A segmented button group: one choice out of a few, the chosen one filled in the accent colour.
// Used by the toolbar (mode), the pipeline settings (branch stage) and the memory panel (region,
// number format).

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** This option can't be chosen (the others still can). */
  disabled?: boolean;
  title?: string;
}

export function Segmented<T extends string>(props: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** The whole group can't be used (e.g. while running). */
  disabled?: boolean;
  /** Toolbar height (the same padding as the toolbar's buttons). */
  tall?: boolean;
  /** Name of the group for screen readers. */
  label?: string;
}) {
  return (
    <div
      className="flex overflow-hidden rounded border border-border"
      role="group"
      aria-label={props.label}
    >
      {props.options.map((option) => {
        const chosen = props.value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={props.disabled === true || option.disabled === true}
            title={option.title}
            aria-pressed={chosen}
            onClick={() => props.onChange(option.value)}
            className={`px-2 enabled:cursor-pointer disabled:opacity-40 ${props.tall ? "py-0.5" : ""} ${
              chosen ? "bg-accent text-white" : "bg-panel enabled:hover:bg-accent-soft"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
