import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useToast } from "@/hooks/use-toast";
import { errorText, responseErrorMessage } from "@/lib/friendlyErrors";

interface RefusedRead {
  id: number;
  tag: string;
  riderName: string | null;
  crossingTime: string;
  reason: string;
  readerName: string | null;
  cannotAdd: string | null;
  missed: boolean;
}

const at = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

const refusedReadsKey = (motoId: number) => ["refused-reads", motoId];

function useRefusedReads(motoId: number, running: boolean) {
  return useQuery<{ missed: number; reads: RefusedRead[] }>({
    queryKey: refusedReadsKey(motoId),
    queryFn: async () => {
      const res = await fetch(`/api/motos/${motoId}/refused-reads`, { credentials: "include" });
      if (!res.ok) throw new Error(responseErrorMessage(res.status, await res.json().catch(() => null)));
      return res.json();
    },
    refetchInterval: running ? 10_000 : 60_000,
    retry: false,
  });
}

/** On a race's closed card: only when a lap looks missed. Opens the race. */
export function MissedLapsNotice({ motoId, running, onOpen }: { motoId: number; running: boolean; onOpen: () => void }) {
  const { data } = useRefusedReads(motoId, running);
  if (!data?.missed) return null;
  return (
    <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center gap-2 border-t bg-amber-50 px-4 py-2 text-left text-sm font-semibold text-amber-900 hover:bg-amber-100">
      <AlertTriangle size={15} aria-hidden className="shrink-0" />
      <span className="flex-1">{data.missed === 1 ? "1 possible missed lap" : `${data.missed} possible missed laps`}</span>
      <span className="underline">Review</span>
    </button>
  );
}

/**
 * Reads that reached RM Roost during this race but weren't counted. Hidden when
 * there are none; opens by itself when some look like missed laps.
 */
export function RefusedReads({ motoId, running, onAdded }: { motoId: number; running: boolean; onAdded: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = refusedReadsKey(motoId);
  const [open, setOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const { data } = useRefusedReads(motoId, running);
  useEffect(() => setOpen(null), [motoId]);

  if (!data?.reads?.length) return null;
  const expanded = open ?? data.missed > 0;
  const reads = [...data.reads].sort((a, b) => Number(b.missed) - Number(a.missed));

  const act = async (read: RefusedRead, action: "add" | "dismiss") => {
    if (action === "add" && !(await confirmAction({
      title: `Add a lap for ${read.riderName ?? read.tag} at ${at(read.crossingTime)}?`,
      description: running ? "Their laps and everyone's places are worked out again." : "This race is finished. Its laps, places and points are worked out again.",
      confirmLabel: "Add lap",
    }))) return;
    setBusy(read.id);
    try {
      const res = await fetch(`/api/motos/${motoId}/refused-reads/${read.id}/${action}`, { method: "POST", credentials: "include" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(responseErrorMessage(res.status, body));
      if (action === "add") {
        toast({ title: `Lap ${body.lapNumber} added`, description: `${read.riderName ?? read.tag} at ${at(read.crossingTime)}` });
        onAdded();
      }
    } catch (err) {
      toast({ title: action === "add" ? "Couldn't add the lap" : "Couldn't dismiss it", description: errorText(err), variant: "destructive" });
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  return (
    <div className="border-t">
      <button
        type="button"
        onClick={() => setOpen(!expanded)}
        aria-expanded={expanded}
        className={`flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-bold uppercase tracking-widest ${data.missed > 0 ? "bg-amber-50 text-amber-900" : "bg-muted/30 text-muted-foreground"}`}
      >
        <AlertTriangle size={14} aria-hidden />
        {data.missed > 0 ? `${data.missed} possible missed lap${data.missed === 1 ? "" : "s"}` : `Reads not counted (${data.reads.length})`}
        <ChevronDown size={14} aria-hidden className={`ml-auto transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <ul className="max-h-72 divide-y overflow-y-auto" aria-label="Reads not counted">
          {reads.map((read) => (
            <li key={read.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="tabular-nums font-semibold">{at(read.crossingTime)}</span>
              <span className="min-w-0 flex-1 basis-40">
                <span className="font-medium">{read.riderName ?? <>Unknown rider <span className="break-all">({read.tag})</span></>}</span>
                <span className="block text-xs text-muted-foreground">{read.cannotAdd ?? read.reason}</span>
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-1">
              {!read.cannotAdd && (
                <Button size="sm" variant={read.missed ? "default" : "outline"} disabled={busy !== null} onClick={() => void act(read, "add")}>
                  {busy === read.id ? <Loader2 size={14} className="animate-spin" /> : "Add lap"}
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void act(read, "dismiss")} aria-label={`Dismiss the read at ${at(read.crossingTime)}`}>
                Dismiss
              </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
