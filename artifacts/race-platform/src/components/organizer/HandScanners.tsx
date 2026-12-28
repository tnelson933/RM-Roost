import { useCallback, useEffect, useRef, useState } from "react";
import { confirmAction } from "@/components/ConfirmHost";
import { Link } from "wouter";
import { QRCodeSVG } from "qrcode.react";
import { ScanLine, Plus, Loader2, Trash2, Copy, Check, CheckCircle2, AlertTriangle, MapPin, KeyRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { usePublicOrigin } from "@/lib/publicOrigin";
import { responseErrorMessage } from "@/lib/friendlyErrors";
import { IconSwap } from "@/components/IconSwap";

// Handheld scanners send reads straight to RM Roost over cell signal or Wi-Fi,
// no laptop. Setting one up is two answers and a code: which race, where on the
// course, then install the RM Handheld app and type the 6-digit code into it. The spot is saved
// as the race's reader assignment, so it shows on the Course Map too.

type Placement = { eventId: number; eventName: string; eventDate: string; where: string };
type Scanner = { id: number; name: string; token: string; lastSeenAt: string | null; connectedAt: string | null; placements: Placement[] };
type Code = { code: string; expiresAt: string };
type Race = { id: number; name: string; date: string; enduro: boolean; spots: { key: string; label: string; takenBy: string | null }[] };
type Panel = { id: number; kind: "code"; code: Code | null; since: number } | { id: number; kind: "place" };

const LIVE_MS = 2 * 60_000;
const API = "/api/readers/hand-scanners";
const selectClass = "w-full h-11 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method, credentials: "include",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(responseErrorMessage(res.status, data));
  return data as T;
}

function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s} seconds ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const raceDate = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

export function HandScanners() {
  const { toast } = useToast();
  const origin = usePublicOrigin();
  const [scanners, setScanners] = useState<Scanner[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [appUrl, setAppUrl] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => api<Scanner[]>(API).then(s => { setScanners(s); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api<{ url: string | null; version?: string | null }>("/api/config/handheld-release")
      .then(r => { setAppUrl(r.url ? `${origin}/api/handheld-app` : null); setAppVersion(r.version ?? null); }).catch(() => {});
  }, [origin]);

  // Refresh quickly while a code is showing, so it turns green as soon as it's typed in.
  const waiting = panel?.kind === "code";
  useEffect(() => {
    const poll = setInterval(load, waiting ? 2000 : 15_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [waiting, load]);

  const problem = (title: string, err: unknown) => toast({ title, description: err instanceof Error ? err.message : undefined, variant: "destructive" });

  const showCode = async (id: number) => {
    const since = Date.now();
    setPanel({ id, kind: "code", code: null, since });
    try {
      const code = await api<Code>(`${API}/${id}/code`, "POST");
      await load(); // the new code isn't used yet, so an earlier connection must not show as this one
      setPanel(p => (p?.id === id && p.kind === "code" ? { ...p, code } : p));
    } catch (err) {
      setPanel(null);
      problem("Couldn't create a code", err);
    }
  };

  const remove = async (s: Scanner) => {
    if (!(await confirmAction({ title: `Remove "${s.name}"?`, description: "This handheld stops sending scans and comes off its races.", confirmLabel: "Remove", destructive: true }))) return;
    try {
      await api(`/api/readers/${s.id}`, "DELETE");
      if (panel?.id === s.id) setPanel(null);
      void load();
    } catch (err) { problem("Couldn't remove the handheld", err); }
  };

  const leaveRace = async (s: Scanner, p: Placement) => {
    if (!(await confirmAction({ title: `Take "${s.name}" off ${p.eventName}?`, description: "Its scans won't count in that race.", confirmLabel: "Take off", destructive: true }))) return;
    try { await api(`${API}/${s.id}/places/${p.eventId}`, "DELETE"); void load(); } catch (err) { problem("Couldn't change the race", err); }
  };

  if (!scanners) {
    return failed
      ? <div className="rounded-xl border p-5 text-sm space-y-3"><p>Couldn't load your handhelds. Check your connection and try again.</p><Button variant="outline" onClick={() => load()}>Try again</Button></div>
      : <div className="rounded-xl border p-8 flex justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  }

  return (
    <section className="rounded-xl border-2 border-primary/25 bg-card p-5 space-y-4" aria-labelledby="handhelds-title">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 id="handhelds-title" className="font-heading font-bold uppercase tracking-tight text-lg flex items-center gap-2"><ScanLine size={18} className="text-primary" /> Handheld scanners</h2>
          <p className="text-sm text-muted-foreground mt-1">For checkpoints and finish lines worked by a person. They send scans over cell signal or Wi-Fi, and keep them when there's no service.</p>
        </div>
        {!adding && <Button onClick={() => { setAdding(true); setPanel(null); }} className="gap-1.5"><Plus size={16} /> Add a handheld</Button>}
      </div>

      {/* Always open (owner, 2026-12-28): every handheld needs it, and scanning it again updates one. */}
      <div className="rounded-lg border bg-muted/40 p-4 space-y-3" role="region" aria-labelledby="handheld-app-title">
        <div>
          <h3 id="handheld-app-title" className="font-semibold">RM Handheld app</h3>
          <p className="text-sm text-muted-foreground">Every handheld uses this app. Scan the code again any time to update.{appVersion && ` Newest version: ${appVersion}.`}</p>
        </div>
        <GetApp appUrl={appUrl} />
      </div>

      {adding && (
        <PlacePicker
          mode="add"
          onCancel={() => setAdding(false)}
          onSave={async (body) => {
            const made = await api<{ id: number; code: Code | null }>(API, "POST", body);
            setAdding(false);
            setPanel({ id: made.id, kind: "code", code: made.code, since: Date.now() });
            await load();
          }}
        />
      )}

      {scanners.length === 0 && !adding && (
        <ol className="rounded-lg bg-muted/40 p-4 text-sm space-y-1.5 list-decimal pl-9">
          <li>Pick the race and where the handheld will be.</li>
          <li>Scan the QR code above with the handheld to install the app.</li>
          <li>Type the 6-digit code into the app. That's it.</li>
        </ol>
      )}

      {scanners.map(s => {
        const code = panel?.id === s.id && panel.kind === "code" ? panel : null;
        const placing = panel?.id === s.id && panel.kind === "place";
        const connected = !!s.connectedAt || !!s.lastSeenAt;
        // The newest code is the one on screen, so "connected" means this one was typed in.
        const justConnected = !!code?.code && !!s.connectedAt;
        const placed = s.placements.length > 0;
        const live = !!s.lastSeenAt && now - new Date(s.lastSeenAt).getTime() < LIVE_MS;
        return (
          <div key={s.id} className="rounded-lg border p-4 space-y-3" data-testid={`handheld-${s.id}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold truncate">{s.name}</p>
                <p className={`text-sm flex items-center gap-1.5 ${connected && placed ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}`}>
                  {connected && placed ? <CheckCircle2 size={15} className="shrink-0" /> : <AlertTriangle size={15} className="shrink-0" />}
                  {!connected ? (code ? "Not connected yet" : "Not connected yet: get a code") : !placed ? "Connected, but not on a race yet" : live ? "Ready, sending scans" : "Ready"}
                </p>
                {s.lastSeenAt && <p className="text-xs text-muted-foreground mt-0.5">Last heard from {ago(s.lastSeenAt, now)}</p>}
              </div>
              <button onClick={() => remove(s)} className="p-2 -m-1 rounded text-muted-foreground hover:text-destructive" aria-label={`Remove ${s.name}`} title="Remove this handheld"><Trash2 size={16} /></button>
            </div>

            {placed && (
              <ul className="space-y-1">
                {groupByRace(s.placements).map(g => (
                  <li key={g.eventId} className="flex items-center gap-2 text-sm">
                    <MapPin size={14} className="text-primary shrink-0" />
                    <span className="min-w-0"><strong>{g.eventName}</strong> <span className="text-muted-foreground">{raceDate(g.eventDate)} · {g.where.join(", ")}</span></span>
                    <button onClick={() => leaveRace(s, g.first)} className="p-1 rounded text-muted-foreground hover:text-destructive shrink-0" aria-label={`Take ${s.name} off ${g.eventName}`} title="Take off this race"><X size={14} /></button>
                  </li>
                ))}
              </ul>
            )}

            {!code && !placing && (
              <div className="flex gap-2 flex-wrap">
                <Button size="sm" variant={connected ? "outline" : "default"} className="gap-1.5" onClick={() => { setAdding(false); void showCode(s.id); }}>
                  <KeyRound size={14} /> {connected ? "New code" : "Get a code"}
                </Button>
                <Button size="sm" variant={placed ? "outline" : "default"} className="gap-1.5" onClick={() => { setAdding(false); setPanel({ id: s.id, kind: "place" }); }}>
                  <MapPin size={14} /> {placed ? "Change or add a race" : "Choose the race"}
                </Button>
              </div>
            )}

            {placing && (
              <PlacePicker
                mode="place"
                readerId={s.id}
                onCancel={() => setPanel(null)}
                onSave={async (body) => { await api(`${API}/${s.id}/places`, "POST", body); setPanel(null); await load(); toast({ title: "Race saved", description: "The handheld picks it up within a minute." }); }}
              />
            )}

            {code && (justConnected ? (
              <div role="status" className="rounded-lg border border-green-600/40 bg-green-50 dark:bg-green-950/40 p-4 space-y-2 text-green-900 dark:text-green-200">
                <p className="font-bold flex items-center gap-2"><CheckCircle2 size={20} /> {s.name} is connected</p>
                <p className="text-sm">{placed
                  ? "It's ready. On the handheld tap Start Reader. To check it, tap the settings icon, then Simulate Scan. Its scans count once the race is running."
                  : "Last step: choose the race it will work."}</p>
                <Button size="sm" onClick={() => setPanel(placed ? null : { id: s.id, kind: "place" })}>{placed ? "Done" : "Choose the race"}</Button>
              </div>
            ) : (
              <ConnectPanel firstTime={!connected} code={code.code} now={now} onNewCode={() => showCode(s.id)} onClose={() => setPanel(null)} />
            ))}
          </div>
        );
      })}

    </section>
  );
}

function groupByRace(placements: Placement[]) {
  const groups: { eventId: number; eventName: string; eventDate: string; where: string[]; first: Placement }[] = [];
  for (const p of placements) {
    const g = groups.find(x => x.eventId === p.eventId);
    if (g) g.where.push(p.where);
    else groups.push({ eventId: p.eventId, eventName: p.eventName, eventDate: p.eventDate, where: [p.where], first: p });
  }
  return groups;
}

/** Which race, and where on its course. The next race is already picked. */
function PlacePicker({ mode, readerId, onSave, onCancel }: {
  mode: "add" | "place"; readerId?: number;
  onSave: (body: { name?: string; eventId?: number; spot?: string }) => Promise<void>; onCancel: () => void;
}) {
  const [races, setRaces] = useState<Race[] | null>(null);
  const [error, setError] = useState("");
  const [eventId, setEventId] = useState<number | null>(null);
  const [spot, setSpot] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    api<Race[]>(`${API}/races${readerId ? `?readerId=${readerId}` : ""}`)
      .then(r => { setRaces(r); setEventId(r[0]?.id ?? null); setTimeout(() => first.current?.focus(), 0); })
      .catch(err => { setRaces([]); setError(err.message); });
  }, [readerId]);

  const race = races?.find(r => r.id === eventId) ?? null;
  // Only one free place to be: pick it.
  useEffect(() => { setSpot(race?.spots.length === 1 ? race.spots[0].key : ""); }, [race]);
  const picked = race?.spots.find(s => s.key === spot);
  const ready = race ? !!picked : mode === "add" && !!name.trim();

  const save = async () => {
    if (picked?.takenBy && !(await confirmAction({
      title: `Replace ${picked.takenBy}?`,
      description: `${picked.takenBy} is already at ${picked.label}. This handheld takes over that spot.`,
      confirmLabel: "Replace", destructive: true,
    }))) return;
    setBusy(true);
    setError("");
    try {
      await onSave({ ...(name.trim() ? { name: name.trim() } : {}), ...(race && picked ? { eventId: race.id, spot: picked.key } : {}) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
      setBusy(false);
    }
  };

  if (!races) return <div className="rounded-lg bg-muted/40 p-6 flex justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>;

  return (
    <form className="rounded-lg bg-muted/40 border p-4 space-y-4" onSubmit={e => { e.preventDefault(); if (ready && !busy) void save(); }}>
      {races.length > 0 ? (
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">Which race?</span>
          <select ref={first} className={selectClass} value={eventId ?? ""} onChange={e => setEventId(Number(e.target.value) || null)}>
            {races.map(r => <option key={r.id} value={r.id}>{r.name} ({raceDate(r.date)})</option>)}
            {mode === "add" && <option value="">Choose the race later</option>}
          </select>
        </label>
      ) : (
        <p className="text-sm">{error || <>You don't have an upcoming race yet. <Link href="/events" className="underline font-medium">Create one</Link>{mode === "add" && ", or name this handheld and choose the race later"}.</>}</p>
      )}

      {race && (race.spots.length > 0 ? (
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">Where will it be?</span>
          <select className={selectClass} value={spot} onChange={e => setSpot(e.target.value)}>
            <option value="" disabled>Pick a spot</option>
            {race.spots.map(s => <option key={s.key} value={s.key}>{s.label}{s.takenBy ? ` · ${s.takenBy} is here now` : ""}</option>)}
          </select>
        </label>
      ) : (
        <p className="text-sm">This enduro has no tests or time checks yet. <Link href={`/events/${race.id}/schedule`} className="underline font-medium">Add them on its Schedule</Link>, then come back.</p>
      ))}

      {mode === "add" && (
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">Name {race && <span className="font-normal text-muted-foreground">(optional)</span>}</span>
          <Input className="h-11" value={name} onChange={e => setName(e.target.value.slice(0, 60))} placeholder={picked ? picked.label.replace(/ \(.*\)$/, "") : "Section 4"} />
        </label>
      )}

      {error && races.length > 0 && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={!ready || busy} className="gap-1.5">{busy && <Loader2 size={14} className="animate-spin" />}{mode === "add" ? "Next: get the code" : "Save"}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function ConnectPanel({ firstTime, code, now, onNewCode, onClose }: {
  firstTime: boolean; code: Code | null; now: number; onNewCode: () => void; onClose: () => void;
}) {
  const secondsLeft = code ? Math.max(0, Math.round((new Date(code.expiresAt).getTime() - now) / 1000)) : 0;
  return (
    <div className="rounded-lg bg-muted/40 border p-4 space-y-4">
      {firstTime && (
        <div className="border-b pb-4">
          <p className="font-semibold">1. Put the RM Handheld app on the scanner</p>
          <p className="text-sm text-muted-foreground">Scan the QR code under <a href="#handheld-app-title" className="font-medium underline">RM Handheld app</a> at the top. Already on it? Go to step 2.</p>
        </div>
      )}
      <div className="space-y-1">
        <p className="font-semibold">{firstTime && "2. "}Type this code into the app</p>
        <p className="text-sm text-muted-foreground">Open <strong>RM Handheld</strong>, tap the settings icon at the top right, then <strong>Connection</strong>. Type the code and tap <strong>Connect</strong>. This turns green.</p>
      </div>
      <div className="text-center space-y-1">
        {!code ? <Loader2 className="animate-spin text-muted-foreground mx-auto my-4" />
          : secondsLeft > 0 ? (
            <>
              <p className="font-mono text-5xl font-bold tracking-[0.15em] py-1" data-testid="handheld-code">{code.code.slice(0, 3)} {code.code.slice(3)}</p>
              <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Waiting for the handheld · {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")} left</p>
            </>
          ) : <Button onClick={onNewCode} className="my-2">That code ran out. Get a new one</Button>}
      </div>
      <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
    </div>
  );
}

/** The QR code always gives the newest app, so it also updates a scanner that has an old one. */
function GetApp({ appUrl }: { appUrl: string | null }) {
  if (!appUrl) return <p className="text-sm text-muted-foreground">The app isn't ready to download here yet. Ask RM Roost support for it.</p>;
  return (
    <div className="flex gap-5 items-center flex-wrap">
      <div className="bg-white p-3 rounded-md border"><QRCodeSVG value={appUrl} size={168} level="M" title="QR code: get the RM Handheld app" /></div>
      <div className="flex-1 min-w-[14rem] space-y-3">
        <ol className="text-sm space-y-1 list-decimal pl-5">
          <li>Scan this with the scanner's camera and open the link.</li>
          <li>When it has downloaded, tap <strong>Open</strong>, then <strong>Install</strong>.</li>
          <li>If Android asks, allow installing from this source.</li>
        </ol>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">No camera? Type this into the scanner's browser:</p>
          <CopyLine text={appUrl.replace(/^https?:\/\//, "")} />
        </div>
      </div>
    </div>
  );
}

function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  return (
    <div className="flex items-center gap-1.5">
      <code className="flex-1 min-w-0 break-all rounded bg-background border px-2 py-1.5 font-mono text-xs text-foreground">{text}</code>
      <button type="button" onClick={copy} className="p-2 rounded hover:text-foreground" aria-label="Copy address"><IconSwap swapKey={copied}>{copied ? <Check size={15} className="text-green-600" /> : <Copy size={15} />}</IconSwap></button>
    </div>
  );
}
