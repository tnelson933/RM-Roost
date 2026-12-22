import { useState } from "react";
import { Laptop, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useToast } from "@/hooks/use-toast";
import { errorText, responseErrorMessage } from "@/lib/friendlyErrors";

export interface RunElsewhere { name: string; lastSeenAt: string | null }

/**
 * On a race (or `practice`) another computer is running: where, and a way to take
 * over. Only the computer in charge can change a race until its results are official,
 * or a practice until it ends. A practice takes laps from every computer.
 */
export function RunElsewhereNotice({ motoId, motoName, running, runner, practice = false, onTakenOver }: { practice?: boolean; motoId: number; motoName: string; running: boolean; runner: RunElsewhere; onTakenOver: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const lastSeen = runner.lastSeenAt ? new Date(runner.lastSeenAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;

  const takeOver = async () => {
    if (!(await confirmAction({
      title: `Take over "${motoName}"?`,
      description: practice
        ? `You can end it and change it here. ${runner.name.charAt(0).toUpperCase()}${runner.name.slice(1)} can't any more, but laps it reads still count.`
        : `${running ? "Timing moves here, so reads need to come to this computer or the website from now on. " : ""}${runner.name.charAt(0).toUpperCase()}${runner.name.slice(1)} can't change this race any more. Laps it hasn't sent yet will show here as possible missed laps.`,
      confirmLabel: "Take over",
    }))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/${practice ? "practice" : "motos"}/${motoId}/take-over`, { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error(responseErrorMessage(res.status, await res.json().catch(() => null)));
      toast({ title: `You're running "${motoName}" now` });
      onTakenOver();
    } catch (err) {
      toast({ title: "Couldn't take over", description: errorText(err), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-sky-50 px-4 py-2.5 text-sm text-sky-950">
      <Laptop size={15} aria-hidden className="shrink-0" />
      <span className="min-w-0 flex-1 basis-40">
        <span className="font-semibold">Run on {runner.name}</span>
        <span className="block text-xs">Change it there, or take over.{lastSeen ? ` Last heard from at ${lastSeen}.` : ""}</span>
      </span>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void takeOver()}>
        {busy ? <Loader2 size={14} className="animate-spin" aria-label="Taking over" /> : "Take over"}
      </Button>
    </div>
  );
}
