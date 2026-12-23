import { useEffect, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Type a class name and add it (button or Enter). Safe inside another form. */
export function NewClassInput({ existing, onAdd, saving = false, autoFocus = false, addOnLeave = false }: {
  /** Classes already on the event: typing one of them again is refused. */
  existing: readonly string[];
  /** Return false to keep what was typed (the add failed). */
  onAdd: (name: string) => void | Promise<boolean | void>;
  saving?: boolean;
  autoFocus?: boolean;
  /** Add what was typed when the organizer moves on without pressing Add Class. */
  addOnLeave?: boolean;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const pointerDown = useRef(false);
  useEffect(() => {
    if (!addOnLeave) return;
    const down = () => { pointerDown.current = true; };
    const up = () => { pointerDown.current = false; };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, [addOnLeave]);

  // Adding a class makes the list taller. Adding it the moment the mouse goes
  // down would move the button being clicked (Next, Create), and the click
  // would miss: add it as the click lands, just before that button acts.
  const addAsLeaving = () => {
    if (!pointerDown.current) return void add();
    const once = () => { window.removeEventListener("click", once, true); clearTimeout(fallback); void add(); };
    const fallback = setTimeout(once, 1500);
    window.addEventListener("click", once, true);
  };

  const add = async () => {
    const clean = name.trim().replace(/\s+/g, " ");
    if (saving) return;
    if (!clean) return setError("Type a class name first.");
    if (existing.some(c => c.trim().toLowerCase() === clean.toLowerCase())) return setError(`${clean} is already on this event.`);
    setError(null);
    if (await onAdd(clean) !== false) setName("");
  };

  return (
    <div
      className="space-y-1"
      onBlur={e => { if (addOnLeave && name.trim() && !e.currentTarget.contains(e.relatedTarget)) addAsLeaving(); }}
    >
      <div className="flex gap-2">
        <Input
          value={name}
          maxLength={80}
          autoFocus={autoFocus}
          aria-label="New class name"
          aria-invalid={!!error}
          placeholder="Type a class, e.g. 250 Novice"
          onChange={e => { setName(e.target.value); setError(null); }}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void add(); } }}
        />
        <Button type="button" variant="outline" className="shrink-0 gap-1.5" disabled={saving} onClick={() => void add()}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add Class
        </Button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}
