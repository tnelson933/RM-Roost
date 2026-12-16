import { Check } from "lucide-react";

export interface FormStep { id: string; label: string; short: string; hint: string }

/** The numbered progress bar of a stepped form (Create Event, Edit Event). */
export function FormSteps<S extends FormStep>({ steps, current, name, reachable, finished, onSelect }: {
  steps: readonly S[];
  current: S["id"];
  /** "Create event steps", for screen readers. */
  name: string;
  /** Whether step `i` can be opened by clicking it. */
  reachable: (i: number) => boolean;
  /** Whether step `i` gets a check mark. Editing has no finished steps. */
  finished?: (i: number) => boolean;
  onSelect: (id: S["id"]) => void;
}) {
  return (
    <ol className="flex items-center gap-1.5" aria-label={name}>
      {steps.map((s, i) => {
        const isCurrent = s.id === current;
        const done = finished?.(i) ?? false;
        const open = reachable(i);
        return (
          <li key={s.id} className={`flex items-center gap-1.5 min-w-0 ${i < steps.length - 1 ? "flex-auto" : ""}`}>
            <button
              type="button"
              disabled={isCurrent || !open}
              onClick={() => onSelect(s.id)}
              aria-current={isCurrent ? "step" : undefined}
              aria-label={`Step ${i + 1}: ${s.label}`}
              className="flex items-center gap-1.5 min-w-0 shrink-0 disabled:cursor-default enabled:hover:opacity-80"
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                isCurrent ? "bg-primary text-primary-foreground"
                  : done || open ? "bg-foreground text-background"
                  : "border-2 border-input text-muted-foreground"
              }`}>
                {done ? <Check size={12} /> : i + 1}
              </span>
              <span className={`hidden lg:inline text-[11px] font-heading font-bold uppercase tracking-wider truncate ${isCurrent ? "text-foreground" : "text-muted-foreground"}`}>{s.short}</span>
            </button>
            {i < steps.length - 1 && <span aria-hidden className={`h-0.5 min-w-3 flex-1 rounded-full ${done ? "bg-foreground" : "bg-border"}`} />}
          </li>
        );
      })}
    </ol>
  );
}
