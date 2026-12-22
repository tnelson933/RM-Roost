import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { confirmAction } from "@/components/ConfirmHost";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { BatteryLow, BatteryMedium, Cable, Copy, Download, Loader2, PenLine, Usb } from "lucide-react";

// RM Roost admin, desktop app only: the USB tag writer. Set an RM TrackR
// transponder on it to see its number and battery, or give it a new number.
// The writer itself is in artifacts/desktop/src/tag-writer.ts.

interface WriterTag { number: string; voltage: number; signal: number; lastSeenAt: string }
interface WriterStatus { connected: boolean; portPath: string | null; error: string | null; tags: WriterTag[]; writing: { from: string; to: string } | null }
interface WriterPort { path: string; label: string; likelyWriter: boolean }
interface WriteResult { status: "ok" | "fail" | "timeout" | "unknown" | "not_verified"; from: string; to: string; voltage: number | null; message: string }
interface TagWriterApi {
  listPorts(): Promise<WriterPort[]>;
  connect(path: string): Promise<void>;
  disconnect(): Promise<void>;
  getStatus(): Promise<WriterStatus>;
  write(from: string, to: string): Promise<WriteResult>;
  onStatus(cb: (s: WriterStatus) => void): () => void;
}

/** Below this the transponder needs a new battery (owner's rule, 2026-12-15). */
const LOW_VOLTS = 2.6;

interface LogRow { at: string; number: string; voltage: number | null; action: string }

const writerApi = (): TagWriterApi | null =>
  (window as unknown as { electronAPI?: { tagWriter?: TagWriterApi } }).electronAPI?.tagWriter ?? null;

const clean = (raw: string) => raw.replace(/[\s:_-]/g, "").toLowerCase();
const isNumber = (raw: string) => /^[0-9a-f]{8}$/.test(clean(raw));

/** "1abc0101-1abc0110", one number per line, or commas: the batch to write, in order. */
function parseBatch(text: string): { numbers: string[]; bad: string[] } {
  const numbers: string[] = [];
  const bad: string[] = [];
  for (const part of text.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean)) {
    const range = part.match(/^([0-9a-f]{8})\s*(?:-|to)\s*([0-9a-f]{8})$/i);
    if (range) {
      const a = parseInt(range[1], 16), b = parseInt(range[2], 16);
      if (b < a || b - a > 999) { bad.push(part); continue; }
      for (let n = a; n <= b; n++) numbers.push(n.toString(16).padStart(8, "0"));
    } else if (isNumber(part)) numbers.push(clean(part));
    else bad.push(part);
  }
  return { numbers: [...new Set(numbers)], bad };
}

function Battery({ volts }: { volts: number | null }) {
  if (volts == null) return <span className="text-muted-foreground">—</span>;
  const low = volts < LOW_VOLTS;
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${low ? "text-red-600" : "text-emerald-700"}`}>
      {low ? <BatteryLow size={16} /> : <BatteryMedium size={16} />}
      {volts.toFixed(2)} V{low && " · replace battery"}
    </span>
  );
}

export default function TagProgrammer() {
  const { user } = useAuth();
  const api = writerApi();
  // RM Roost admins only, like the registry (owner 2026-11-30): the route lets organizers through.
  const allowed = user?.role === "super_admin" || ((user as { permissions?: string[] } | null)?.permissions ?? []).includes("trackr_registry");
  if (!allowed) {
    return <p className="text-muted-foreground">The Tag Programmer is for RM Roost admins.</p>;
  }
  if (!api) {
    return (
      <div className="space-y-4 max-w-3xl">
        <h1 className="text-3xl font-heading font-bold uppercase tracking-tight flex items-center gap-2"><Usb className="text-primary" /> Tag Programmer</h1>
        <p className="text-muted-foreground">
          The tag writer plugs into a computer by USB, so this page works only in the RM Roost desktop app. Open it there,
          signed in as an RM Roost admin.
        </p>
        <Link href="/admin/trackr-registry" className="text-primary underline text-sm">Back to the RM TrackR Registry</Link>
      </div>
    );
  }
  return <Programmer api={api} />;
}

function Programmer({ api }: { api: TagWriterApi }) {
  const { toast } = useToast();
  const [status, setStatus] = useState<WriterStatus>({ connected: false, portPath: null, error: null, tags: [], writing: null });
  const [ports, setPorts] = useState<WriterPort[]>([]);
  const [portPath, setPortPath] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [newNumber, setNewNumber] = useState("");
  const [batchText, setBatchText] = useState("");
  const [batchDone, setBatchDone] = useState<string[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [lastResult, setLastResult] = useState<WriteResult | null>(null);
  const checked = useRef(new Set<string>());

  const refreshPorts = async () => {
    const list = await api.listPorts();
    setPorts(list);
    setPortPath((current) => current && list.some((p) => p.path === current) ? current : (list.find((p) => p.likelyWriter) ?? list[0])?.path ?? "");
    return list;
  };

  useEffect(() => {
    const off = api.onStatus(setStatus);
    void api.getStatus().then(setStatus);
    void refreshPorts();
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every tag set on the writer goes in the battery log once per visit.
  useEffect(() => {
    const now = new Date().toISOString();
    const fresh = status.tags.filter((t) => !checked.current.has(t.number));
    for (const t of fresh) checked.current.add(t.number);
    if (fresh.length) setLog((rows) => [...fresh.map((t) => ({ at: now, number: t.number, voltage: t.voltage, action: "Checked" })), ...rows]);
    // Follow the tag on the writer: pick it when it's the only one.
    if (status.tags.length === 1) setSelected(status.tags[0].number);
    else if (selected && !status.tags.some((t) => t.number === selected)) setSelected(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.tags]);

  const selectedTag = status.tags.find((t) => t.number === selected) ?? null;
  const batch = useMemo(() => parseBatch(batchText), [batchText]);
  const nextInBatch = batch.numbers.find((n) => !batchDone.includes(n)) ?? null;

  const connect = async () => {
    if (!portPath) return;
    setConnecting(true);
    try { await api.connect(portPath); }
    catch (err) { toast({ title: "Couldn't connect", description: (err as Error).message, variant: "destructive" }); }
    finally { setConnecting(false); }
  };

  const write = async (to: string, fromBatch: boolean) => {
    if (!selectedTag) return;
    const target = clean(to);
    if (!isNumber(target)) { toast({ title: "Check the new number", description: "8 characters, 0–9 and a–f, like 1abc0101.", variant: "destructive" }); return; }
    if (target.slice(0, 2) !== selectedTag.number.slice(0, 2)) {
      toast({ title: "Check the new number", description: `The writer can only change the last 6 characters, so it must start with "${selectedTag.number.slice(0, 2)}".`, variant: "destructive" });
      return;
    }
    if (status.tags.some((t) => t.number === target)) {
      toast({ title: "That number is on the writer already", description: "Another tag in range already has it. Take it off first.", variant: "destructive" });
      return;
    }
    if (!fromBatch && !(await confirmAction({
      title: `Change ${selectedTag.number} to ${target}?`,
      description: "The transponder is renumbered for good (you can change it again later). Riders and the registry that use the old number need updating.",
      confirmLabel: "Write new number",
    }))) return;
    try {
      const result = await api.write(selectedTag.number, target);
      setLastResult(result);
      setLog((rows) => [{ at: new Date().toISOString(), number: `${result.from} → ${result.to}`, voltage: result.voltage, action: result.status === "ok" ? "Renumbered" : result.status === "not_verified" ? "Written, not confirmed" : "Failed" }, ...rows]);
      if (result.status === "ok" || result.status === "not_verified") {
        checked.current.add(result.to);
        if (fromBatch) setBatchDone((d) => [...d, result.to]);
        setNewNumber("");
      }
    } catch (err) {
      setLastResult({ status: "fail", from: selectedTag.number, to: target, voltage: null, message: (err as Error).message });
    }
  };

  const renumbered = log.filter((r) => r.action === "Renumbered" || r.action === "Written, not confirmed").map((r) => r.number.split(" → ")[1]);
  const copyNumbers = async () => {
    await navigator.clipboard.writeText(renumbered.join("\n"));
    toast({ title: `Copied ${renumbered.length} number${renumbered.length === 1 ? "" : "s"}`, description: "Paste them into the registry's Add transponders box." });
  };
  const downloadCsv = () => {
    const lines = ["Time,Transponder,Battery (V),What happened", ...log.map((r) => [new Date(r.at).toLocaleString(), r.number, r.voltage?.toFixed(2) ?? "", r.action].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `tag-programmer-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const writing = !!status.writing;

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-heading font-bold uppercase tracking-tight flex items-center gap-2"><Usb className="text-primary" /> Tag Programmer</h1>
        <p className="text-muted-foreground mt-1">
          Set an RM TrackR transponder on the USB tag writer to see its number and battery, or give it a new number.
          New numbers still need adding to the <Link href="/admin/trackr-registry" className="text-primary underline">RM TrackR Registry</Link>.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><Cable size={18} /> Writer</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {status.connected ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Connected on {status.portPath}</span>
              <Button variant="outline" size="sm" onClick={() => void api.disconnect()} disabled={writing}>Disconnect</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="writer-port">USB port</Label>
                <select id="writer-port" className="h-9 rounded-md border border-input bg-background px-2 text-sm min-w-[16rem]" value={portPath} onChange={(e) => setPortPath(e.target.value)}>
                  {ports.length === 0 && <option value="">No USB serial devices found</option>}
                  {ports.map((p) => <option key={p.path} value={p.path}>{p.label}{p.likelyWriter ? " (tag writer)" : ""}</option>)}
                </select>
              </div>
              <Button onClick={() => void connect()} disabled={!portPath || connecting}>{connecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Connect</Button>
              <Button variant="outline" onClick={() => void refreshPorts()}>Look again</Button>
            </div>
          )}
          {status.error && <p className="text-sm text-red-600">{status.error}</p>}
          {!status.connected && ports.length === 0 && (
            <p className="text-sm text-muted-foreground">Plug the writer into this computer by USB, then click Look again. Close the writer's own program first: only one program can use it.</p>
          )}
        </CardContent>
      </Card>

      {status.connected && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">On the writer</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {status.tags.length === 0 ? (
              <p className="text-sm text-muted-foreground">Set a transponder flat on the writer. It shows up here within a couple of seconds.</p>
            ) : (
              <div className="divide-y rounded-md border">
                {status.tags.map((t) => (
                  <label key={t.number} className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${t.number === selected ? "bg-primary/5" : ""}`}>
                    <input type="radio" name="writer-tag" checked={t.number === selected} onChange={() => setSelected(t.number)} />
                    <span className="font-mono text-lg font-semibold w-32">{t.number}</span>
                    <Battery volts={t.voltage} />
                    <span className="ml-auto text-xs text-muted-foreground">signal {t.signal}</span>
                  </label>
                ))}
              </div>
            )}
            {status.tags.length > 1 && <p className="text-sm text-amber-700">More than one transponder is in range. Pick the one to change, or take the others away.</p>}
          </CardContent>
        </Card>
      )}

      {status.connected && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><PenLine size={18} /> Give it a new number</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="new-number">New number</Label>
                <Input id="new-number" className="font-mono" placeholder={selectedTag ? `${selectedTag.number.slice(0, 2)}…` : "1abc0101"} value={newNumber}
                  onChange={(e) => setNewNumber(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void write(newNumber, false); }} disabled={!selectedTag || writing} />
                <p className="text-xs text-muted-foreground">8 characters. Only the last 6 can change{selectedTag ? `: it must start with "${selectedTag.number.slice(0, 2)}"` : ""}.</p>
              </div>
              <Button onClick={() => void write(newNumber, false)} disabled={!selectedTag || !newNumber.trim() || writing}>
                {writing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Write new number
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Number a batch</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="batch">Numbers, in order</Label>
                <Textarea id="batch" rows={3} className="font-mono" placeholder={"1abc0101-1abc0150\nor one number per line"} value={batchText}
                  onChange={(e) => { setBatchText(e.target.value); setBatchDone([]); }} disabled={writing} />
                {batch.bad.length > 0 && <p className="text-xs text-red-600">Not numbers: {batch.bad.slice(0, 5).join(", ")}{batch.bad.length > 5 ? "…" : ""}</p>}
              </div>
              {batch.numbers.length > 0 && (
                <>
                  <p className="text-sm">{batchDone.length} of {batch.numbers.length} done.{nextInBatch ? <> Next: <span className="font-mono font-semibold">{nextInBatch}</span></> : " All done."}</p>
                  <Button onClick={() => nextInBatch && void write(nextInBatch, true)} disabled={!selectedTag || !nextInBatch || writing}>
                    {writing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Write {nextInBatch ?? "next"} to this tag
                  </Button>
                  <p className="text-xs text-muted-foreground">Set the next blank tag on the writer, then click. Swap tags between writes.</p>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {lastResult && (
        <p className={`rounded-md border px-3 py-2 text-sm ${lastResult.status === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : lastResult.status === "not_verified" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-red-300 bg-red-50 text-red-900"}`}>
          {lastResult.message}
        </p>
      )}

      {log.length > 0 && (
        <Card>
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">This session</CardTitle>
            <div className="flex gap-2">
              {renumbered.length > 0 && <Button variant="outline" size="sm" onClick={() => void copyNumbers()}><Copy className="mr-1 h-4 w-4" /> Copy new numbers</Button>}
              <Button variant="outline" size="sm" onClick={downloadCsv}><Download className="mr-1 h-4 w-4" /> Download CSV</Button>
            </div>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">Time</th><th className="font-medium">Transponder</th><th className="font-medium">Battery</th><th className="font-medium">What happened</th></tr></thead>
              <tbody>
                {log.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1.5">{new Date(r.at).toLocaleTimeString()}</td>
                    <td className="font-mono">{r.number}</td>
                    <td><Battery volts={r.voltage} /></td>
                    <td>{r.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
