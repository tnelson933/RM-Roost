import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getEvent, getGetEventQueryKey, useUpdateEvent } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { apiErrorText } from "@/lib/friendlyErrors";
import { useAuth } from "@/contexts/AuthContext";
import { NewClassInput } from "./NewClassInput";

/**
 * Add a class to an event from wherever one is being picked (Schedule, Race Day
 * Management, adding a rider), so an event with no classes isn't a dead end. The
 * server also saves it to the club's classes for next time (not for staff,
 * who can't change those).
 */
export function AddEventClass({ eventId, classes, onAdded }: {
  eventId: number;
  classes: readonly string[];
  onAdded: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const update = useUpdateEvent();
  const [saving, setSaving] = useState(false);
  // Picked once the class list on the page has it: a dropdown drops a value it doesn't list yet.
  const [added, setAdded] = useState<string | null>(null);
  const pick = useRef(onAdded);
  pick.current = onAdded;
  useEffect(() => {
    if (!added || !classes.includes(added)) return;
    const t = setTimeout(() => { pick.current(added); setAdded(null); }, 0);
    return () => clearTimeout(t);
  }, [added, classes]);
  const none = classes.length === 0;

  const add = async (name: string) => {
    setSaving(true);
    try {
      // From the event as it is now, so a class added on another computer is kept.
      const current = ((await getEvent(eventId)).raceClasses as string[] | undefined) ?? [];
      const already = current.find(c => c.trim().toLowerCase() === name.toLowerCase());
      if (!already) await update.mutateAsync({ eventId, data: { raceClasses: [...current, name] } });
      await queryClient.invalidateQueries({ queryKey: getGetEventQueryKey(eventId) });
      setAdded(already ?? name);
      setOpen(false);
      return true;
    } catch (err) {
      toast({ title: "Class not added", description: apiErrorText(err), variant: "destructive" });
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (!none && !open) {
    return <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => setOpen(true)}>+ New class</button>;
  }
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">
        {none ? "This event has no classes yet. Type one to add it." : "Adds a class to this event."} {user?.role !== "staff" && "It's also saved to your club's classes."}
      </p>
      <NewClassInput existing={classes} onAdd={add} saving={saving} autoFocus={!none} />
    </div>
  );
}
