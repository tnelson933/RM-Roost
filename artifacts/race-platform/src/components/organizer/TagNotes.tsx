import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useToast } from "@/hooks/use-toast";
import { errorText, responseErrorMessage } from "@/lib/friendlyErrors";

interface TagNote {
  id: number;
  tag: string;
  riderNumber: string | null;
  note: string | null;
  readerName: string | null;
  scannedAt: string;
  handled: boolean;
  /** Who has this tag in the race now. */
  rider: { id: number; name: string; bib: string | null } | null;
}
interface Rider { id: number; name: string; bib: string | null; scanned: boolean }

const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
const number = (value: string | null | undefined) => (value ?? "").trim().replace(/^#/, "").toLowerCase();
const label = (r: { name: string; bib: string | null }) => `${r.bib ? `#${number(r.bib)} ` : ""}${r.name}`;

async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { credentials: "include", ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(responseErrorMessage(res.status, data));
  return data as T;
}

/**
 * Tags a handheld read that no rider in this race has, with what the volunteer
 * saw. Giving the tag to a rider is the same as at check-in. Hidden with no notes.
 */
export function TagNotes({ eventId }: { eventId: number }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ["tag-notes", eventId];
  const [showDone, setShowDone] = useState(false);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const { data } = useQuery<TagNote[]>({ queryKey, queryFn: () => api(`/api/events/${eventId}/tag-notes`), enabled: !!eventId, refetchInterval: 30_000, retry: false });
  const notes = Array.isArray(data) ? data : [];
  const { data: entered } = useQuery<Rider[]>({ queryKey: ["tag-notes-riders", eventId], queryFn: () => api(`/api/events/${eventId}/tag-notes/riders`), enabled: notes.some(n => !n.handled && !n.rider), refetchInterval: 30_000, retry: false });
  if (notes.length === 0) return null;

  const everyone = Array.isArray(entered) ? entered : [];
  // Only riders with no scans yet (owner, 2026-12-28): the others have a tag that works.
  const riders = everyone.filter(r => !r.scanned)
    .sort((a, b) => (Number(number(a.bib)) || Infinity) - (Number(number(b.bib)) || Infinity) || a.name.localeCompare(b.name));
  const isDone = (n: TagNote) => n.handled || n.rider !== null;
  const open = notes.filter(n => !isDone(n));
  const done = notes.filter(isDone);
  /** The one rider with the number the volunteer saw. */
  const suggested = (n: TagNote) => {
    const same = riders.filter(r => number(r.bib) !== "" && number(r.bib) === number(n.riderNumber));
    return same.length === 1 ? same[0].id : 0;
  };

  const alreadyScanned = (n: TagNote) => everyone.find(r => r.scanned && number(r.bib) !== "" && number(r.bib) === number(n.riderNumber));

  const run = async (n: TagNote, title: string, work: () => Promise<unknown>) => {
    setBusy(n.id);
    try { await work(); } catch (err) { toast({ title, description: errorText(err), variant: "destructive" }); } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["tag-notes-riders", eventId] });
      void queryClient.invalidateQueries({ queryKey: ["refused-reads"] });
    }
  };
  const give = async (n: TagNote, riderId: number) => {
    const rider = riders.find(r => r.id === riderId);
    if (!rider || !(await confirmAction({
      title: `Give this tag to ${label(rider)}?`,
      description: "If they already have a tag for this race, this one replaces it. Their missed scans are sent again when the handheld has service.",
      confirmLabel: "Give tag",
    }))) return;
    await run(n, "Couldn't give them the tag", async () => {
      await api("/api/rfid", { riderId, rfidNumber: n.tag, eventId });
      toast({ title: `Tag given to ${label(rider)}` });
    });
  };
  const mark = (n: TagNote, handled: boolean) => run(n, "Couldn't change the note", () => api(`/api/events/${eventId}/tag-notes/${n.id}`, { handled }));

  const said = (n: TagNote) => (
    <div className="min-w-0 flex-1 basis-64">
      <p className="font-semibold">{n.riderNumber ? `#${number(n.riderNumber)}` : "No number seen"}</p>
      {n.note && <p className="break-words text-sm">{n.note}</p>}
      <p className="text-xs text-muted-foreground">{when(n.scannedAt)}{n.readerName ? `, ${n.readerName}` : ""} · tag ending {n.tag.slice(-6)}</p>
    </div>
  );

  return (
    <section className="rounded-xl border bg-card" aria-labelledby="tag-notes-title">
      <div className="p-4">
        <h2 id="tag-notes-title" className="flex items-center gap-2 font-heading text-lg font-bold"><Tag size={18} aria-hidden className="text-primary" /> Tags not found ({open.length})</h2>
        <p className="mt-1 text-sm text-muted-foreground">{open.length > 0 ? "A handheld read these tags, but no rider in this race has them. Pick the rider to give them the tag. Only riders who haven't been scanned yet are listed." : "Every tag with a note has been sorted out."}</p>
      </div>
      {open.length > 0 && (
        <ul className="divide-y border-t" aria-label="Tags not found">
          {open.map(n => {
            const choice = picked[n.id] ?? suggested(n);
            const riderId = riders.some(r => r.id === choice) ? choice : 0;
            const taken = alreadyScanned(n);
            return (
              <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  {said(n)}
                  {taken && <p className="mt-1 text-sm font-medium text-amber-800 dark:text-amber-300">{label(taken)} has already been scanned. Check the number.</p>}
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
                  <select
                    aria-label={`Rider for the tag ending ${n.tag.slice(-6)}`}
                    className="h-11 min-w-0 flex-1 basis-52 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={riderId}
                    disabled={riders.length === 0}
                    onChange={e => setPicked(p => ({ ...p, [n.id]: Number(e.target.value) }))}
                  >
                    <option value={0}>{entered && riders.length === 0 ? "Every rider has been scanned" : "Choose the rider"}</option>
                    {riders.map(r => <option key={r.id} value={r.id}>{label(r)}</option>)}
                  </select>
                  <Button className="h-11" disabled={!riderId || busy !== null} onClick={() => void give(n, riderId)}>
                    {busy === n.id ? <Loader2 size={16} className="animate-spin" /> : "Give tag"}
                  </Button>
                  <Button className="h-11" variant="ghost" disabled={busy !== null} onClick={() => void mark(n, true)}>Done</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {done.length > 0 && (
        <div className="border-t px-4 py-2">
          <Button variant="link" className="h-11 px-0" aria-expanded={showDone} onClick={() => setShowDone(v => !v)}>{showDone ? "Hide" : "Show"} {done.length} sorted out</Button>
          {showDone && (
            <ul className="divide-y" aria-label="Sorted out">
              {done.map(n => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 py-3">
                  {said(n)}
                  {n.rider
                    ? <span className="flex items-center gap-1.5 text-sm font-medium"><CheckCircle2 size={16} aria-hidden className="text-green-700" /> {label(n.rider)}</span>
                    : <Button variant="outline" className="h-11" disabled={busy !== null} onClick={() => void mark(n, false)}>Put back</Button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
