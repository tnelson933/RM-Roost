import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { makeKey, modelKey } from "@workspace/pricing/bikeLibrary";
import { Bike, Check, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { groupBikeRequests, type BikeRequest, type BikeRequestGroup } from "@/lib/bikeRequests";

// RM Roost admin: the bikes riders can pick for their garage, and the bikes they
// typed because theirs wasn't shown. Super admin only. Server: api-server routes/bike-library.ts.

interface LibraryRow {
  id: number; category: string; make: string; model: string; racingClass: string | null; cc: string | null; stroke: string | null;
  yearStart: number; yearEnd: number | null;
}
interface BikesData { bikes: LibraryRow[]; requests: BikeRequest[] }
interface BikeForm { category: string; make: string; model: string; racingClass: string; cc: string; stroke: string; yearStart: string; yearEnd: string }

const KEY = ["admin-bikes"];
const PAGE = 100;
const BLANK: BikeForm = { category: "Dirt Bike", make: "", model: "", racingClass: "", cc: "", stroke: "", yearStart: "", yearEnd: "" };
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/admin/bikes${path}`, { credentials: "include", cache: "no-store", ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Something went wrong. Try again.");
  return body as T;
}

const yearsText = (b: { yearStart: number; yearEnd: number | null }) =>
  b.yearEnd == null ? `${b.yearStart} to now` : b.yearEnd === b.yearStart ? `${b.yearStart}` : `${b.yearStart} to ${b.yearEnd}`;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const covers = (b: LibraryRow, year: number) => b.yearStart <= year && (b.yearEnd == null || b.yearEnd >= year);

/** Add a bike (maybe answering a request) or edit one. */
function BikeDialog({ bike, request, bikes, onClose, onSaved }: {
  bike: LibraryRow | null; request: BikeRequestGroup | null; bikes: LibraryRow[]; onClose: () => void; onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<BikeForm>(() => bike
    ? { category: bike.category, make: bike.make, model: bike.model, racingClass: bike.racingClass ?? "", cc: bike.cc ?? "", stroke: bike.stroke ?? "", yearStart: String(bike.yearStart), yearEnd: bike.yearEnd == null ? "" : String(bike.yearEnd) }
    : request
      ? { ...BLANK, make: bikes.find(b => makeKey(b.make) === makeKey(request.make))?.make ?? request.make, model: request.model, yearStart: String(request.years[0]), yearEnd: String(request.years.at(-1)) }
      : BLANK);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof BikeForm, value: string) => setForm(f => ({ ...f, [key]: value }));
  const options = (key: "make" | "racingClass" | "stroke") => [...new Set(bikes.map(b => b[key]).filter((v): v is string => !!v))].sort();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const out = await call<{ bike: LibraryRow }>(bike ? `/${bike.id}` : "", {
        method: bike ? "PATCH" : "POST", body: JSON.stringify({ ...form, ...(request ? { requestIds: request.ids } : {}) }),
      });
      onSaved(`${out.bike.make} ${out.bike.model} ${bike ? "saved" : "added"}`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const input = (key: keyof BikeForm, label: string, placeholder: string, list?: string[]) => (
    <div className="space-y-1.5">
      <Label htmlFor={`bike-${key}`}>{label}</Label>
      <Input id={`bike-${key}`} value={form[key]} maxLength={60} placeholder={placeholder} list={list ? `bike-${key}-list` : undefined}
        inputMode={key.startsWith("year") ? "numeric" : undefined} onChange={e => set(key, e.target.value)} />
      {list && <datalist id={`bike-${key}-list`}>{list.map(v => <option key={v} value={v} />)}</datalist>}
    </div>
  );

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading uppercase">{bike ? "Edit bike" : "Add a bike"}</DialogTitle>
          <DialogDescription>
            {bike ? "Riders who already have this bike keep the name it was saved with."
              : request ? `Asked for by ${request.riders.join(", ")} (${request.years.join(", ")}). Check the spelling and set every year it was sold.`
              : "Riders can pick it as soon as it's added."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bike-category">Type</Label>
            <select id="bike-category" className={selectClass} value={form.category} onChange={e => set("category", e.target.value)}>
              <option>Dirt Bike</option><option>Quad</option>
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {input("make", "Make", "e.g. KTM", options("make"))}
            {input("model", "Model", "e.g. 450 SX-F")}
            {input("yearStart", "First year", "e.g. 2007")}
            {input("yearEnd", "Last year (blank if still made)", "Still made")}
            {input("cc", "Engine size (optional)", "e.g. 450")}
            {input("stroke", "Engine (optional)", "e.g. 4-Stroke", options("stroke"))}
          </div>
          {input("racingClass", "Racing type (optional)", "e.g. Motocross", options("racingClass"))}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}{bike ? "Save" : "Add bike"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The rider's bike is listed under another name: pick which one it is. */
function MatchDialog({ request, bikes, onClose, onSaved }: { request: BikeRequestGroup; bikes: LibraryRow[]; onClose: () => void; onSaved: (message: string) => void }) {
  const sameMake = bikes.some(b => makeKey(b.make) === makeKey(request.make));
  const [q, setQ] = useState(sameMake ? request.make : "");
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only bikes sold in every year asked for: another one would leave the rider's bike as typed.
  const hits = search(bikes, q).filter(b => request.years.every(y => covers(b, y)));

  async function pick(b: LibraryRow) {
    setBusy(b.id);
    setError(null);
    try {
      await call("/requests/resolve", { method: "POST", body: JSON.stringify({ requestIds: request.ids, bikeId: b.id }) });
      onSaved(`Matched to ${b.make} ${b.model}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && busy === null) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading uppercase">Which bike is it?</DialogTitle>
          <DialogDescription>
            Riders typed {request.years.join(", ")} {request.make} {request.model}. Their garage changes to the bike you pick. Only bikes sold in {request.years.length === 1 ? "that year" : "those years"} are shown.
          </DialogDescription>
        </DialogHeader>
        <Input aria-label="Search bikes" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search make or model" />
        <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
          {hits.map(b => (
            <li key={b.id}>
              <button type="button" disabled={busy !== null} onClick={() => void pick(b)} className="flex min-h-[44px] w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-60">
                <span className="font-medium">{b.make} {b.model}</span>
                <span className="text-muted-foreground">{busy === b.id ? <Loader2 size={14} className="animate-spin" /> : yearsText(b)}</span>
              </button>
            </li>
          ))}
          {hits.length === 0 && <li className="p-3 text-sm text-muted-foreground">No bikes match. If it's listed for the wrong years, edit its years first.</li>}
        </ul>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}

/** Every word must match the make or model ("yam 250" finds the YZ250F); a year finds bikes sold that year. */
function search(bikes: LibraryRow[], q: string): LibraryRow[] {
  const words = q.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return bikes;
  const whole = modelKey(q);
  return bikes.filter(b => {
    const text = modelKey(`${b.make}${b.model}`);
    return text.includes(whole) || words.every(w => text.includes(modelKey(w)) || (/^(19|20)\d\d$/.test(w) && covers(b, Number(w))));
  });
}

export default function BikesAdmin() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const isAdmin = user?.role === "super_admin";
  const [q, setQ] = useState("");
  const [make, setMake] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<{ bike: LibraryRow | null; request: BikeRequestGroup | null } | null>(null);
  const [matching, setMatching] = useState<BikeRequestGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, isLoading, error } = useQuery<BikesData>({ queryKey: KEY, queryFn: () => call(""), enabled: isAdmin, refetchInterval: 120_000 });

  const bikes = data?.bikes ?? [];
  const requests = useMemo(() => groupBikeRequests(data?.requests ?? []), [data?.requests]);
  const makes = useMemo(() => [...new Set(bikes.map(b => b.make))], [bikes]);
  const shown = useMemo(
    () => search(bikes, q).filter(b => (!make || b.make === make) && (!category || b.category === category)),
    [bikes, q, make, category],
  );

  if (!isAdmin) return <div className="p-8 text-muted-foreground">Only RM Roost admins can manage bikes.</div>;

  const refresh = async (message: string) => {
    setEditing(null);
    setMatching(null);
    toast({ title: message });
    await Promise.all([KEY, ["bike-request-count"], ["bike-library"]].map(queryKey => qc.invalidateQueries({ queryKey })));
  };
  const run = async (work: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await work();
      await refresh(message);
    } catch (err) {
      toast({ title: "Couldn't save", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  const dismiss = async (r: BikeRequestGroup) => {
    if (!await confirmAction({ title: "Dismiss this request?", description: `${r.make} ${r.model} won't be added to the list. The rider keeps the bike they typed.`, confirmLabel: "Dismiss" })) return;
    await run(() => call("/requests/resolve", { method: "POST", body: JSON.stringify({ requestIds: r.ids }) }), "Request dismissed");
  };
  const remove = async (b: LibraryRow) => {
    if (!await confirmAction({ title: `Remove ${b.make} ${b.model}?`, description: "Riders can't pick it anymore. Anyone who already has it keeps it.", confirmLabel: "Remove", destructive: true })) return;
    await run(() => call(`/${b.id}`, { method: "DELETE" }), `${b.make} ${b.model} removed`);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-heading font-bold uppercase tracking-tight"><Bike className="text-primary" /> Bikes</h1>
          <p className="mt-1 text-muted-foreground">The bikes riders can pick for their garage, by year, make and model.</p>
        </div>
        <Button onClick={() => setEditing({ bike: null, request: null })} disabled={!data}><Plus size={16} className="mr-1.5" /> Add bike</Button>
      </div>

      {isLoading && <Loader2 className="animate-spin text-muted-foreground" />}
      {error && <p className="text-destructive">{(error as Error).message}</p>}

      {data && (
        <>
          <section aria-labelledby="bike-requests" className="space-y-3">
            <h2 id="bike-requests" className="font-heading text-lg font-bold uppercase">Rider requests ({requests.length})</h2>
            {requests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No requests waiting. A bike a rider types in shows up here.</p>
            ) : requests.map(r => (
              <article key={r.key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/60 bg-card p-4">
                <div className="min-w-0">
                  <h3 className="font-heading text-lg font-bold">{r.years.join(", ")} {r.make} {r.model}</h3>
                  <p className="text-sm text-muted-foreground">{r.riders.join(", ")} · Asked {when(r.firstAsked)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={() => setEditing({ bike: null, request: r })}><Plus size={14} className="mr-1" /> Add to list</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setMatching(r)}><Check size={14} className="mr-1" /> Already listed</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void dismiss(r)}>Dismiss</Button>
                </div>
              </article>
            ))}
          </section>

          <section aria-labelledby="bike-library" className="space-y-3">
            <h2 id="bike-library" className="font-heading text-lg font-bold uppercase">Bike library ({bikes.length})</h2>
            <div className="grid gap-2 sm:grid-cols-[1fr_180px_140px]">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input aria-label="Search bikes" className="pl-9" value={q} onChange={e => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search make, model or year" />
              </div>
              <select aria-label="Make" className={selectClass} value={make} onChange={e => { setMake(e.target.value); setLimit(PAGE); }}>
                <option value="">All makes</option>
                {makes.map(m => <option key={m}>{m}</option>)}
              </select>
              <select aria-label="Type" className={selectClass} value={category} onChange={e => { setCategory(e.target.value); setLimit(PAGE); }}>
                <option value="">All types</option><option>Dirt Bike</option><option>Quad</option>
              </select>
            </div>
            <p className="text-sm text-muted-foreground" aria-live="polite">{shown.length === bikes.length ? `${bikes.length} bikes` : `${shown.length} of ${bikes.length} bikes`}</p>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50 text-left">
                  <tr>
                    <th className="px-3 py-2">Make</th><th className="px-3 py-2">Model</th><th className="px-3 py-2">Years</th>
                    <th className="hidden px-3 py-2 md:table-cell">Type</th><th className="hidden px-3 py-2 md:table-cell">Engine</th>
                    <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.slice(0, limit).map(b => (
                    <tr key={b.id}>
                      <td className="px-3 py-2">{b.make}</td>
                      <td className="px-3 py-2 font-medium">{b.model}</td>
                      <td className="whitespace-nowrap px-3 py-2">{yearsText(b)}</td>
                      <td className="hidden px-3 py-2 md:table-cell">{[b.category, b.racingClass].filter(Boolean).join(", ")}</td>
                      <td className="hidden whitespace-nowrap px-3 py-2 md:table-cell">{b.cc === "Electric" ? "Electric" : [b.cc && `${b.cc}cc`, b.stroke].filter(Boolean).join(" ")}</td>
                      <td className="whitespace-nowrap px-1 py-1 text-right">
                        <Button size="icon" variant="ghost" disabled={busy} aria-label={`Edit ${b.make} ${b.model}`} onClick={() => setEditing({ bike: b, request: null })}><Pencil size={15} /></Button>
                        <Button size="icon" variant="ghost" disabled={busy} aria-label={`Remove ${b.make} ${b.model}`} onClick={() => void remove(b)}><Trash2 size={15} /></Button>
                      </td>
                    </tr>
                  ))}
                  {shown.length === 0 && <tr><td colSpan={6} className="p-4 text-muted-foreground">No bikes match.</td></tr>}
                </tbody>
              </table>
            </div>
            {shown.length > limit && <Button variant="outline" onClick={() => setLimit(l => l + PAGE)}>Show more ({shown.length - limit} left)</Button>}
          </section>
        </>
      )}

      {editing && <BikeDialog bike={editing.bike} request={editing.request} bikes={bikes} onClose={() => setEditing(null)} onSaved={m => void refresh(m)} />}
      {matching && <MatchDialog request={matching} bikes={bikes} onClose={() => setMatching(null)} onSaved={m => void refresh(m)} />}
    </div>
  );
}
