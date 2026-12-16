import { useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetClubSettingsQueryKey, useGetClubSettings, usePutClubSettings } from "@workspace/api-client-react";
import { ExternalLink, FileText, Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { responseErrorMessage } from "@/lib/friendlyErrors";

const MAX_PDF_BYTES = 20 * 1024 * 1024;

type SettingsPatch = { waiverPdfUrl?: string; liabilityWaiverPdfUrl?: string; riderAcknowledgement?: string };

/** One form: require it for this event, see it, or add it when the club has none yet. */
function WaiverRow({ label, about, pdfUrl, text, required, onRequiredChange, canAdd, canType, onAdd }: {
  label: string;
  about: string;
  pdfUrl: string | null;
  text: string | null;
  required: boolean;
  onRequiredChange: (v: boolean) => void;
  canAdd: boolean;
  /** The acknowledgement can be typed instead of uploaded. */
  canType: boolean;
  /** Saves the new form for the club; resolves with what went wrong, or null. */
  onAdd: (form: { pdfUrl: string } | { text: string }) => Promise<string | null>;
}) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [showText, setShowText] = useState(false);
  const hasForm = !!pdfUrl || !!text?.trim();

  const add = async (form: () => Promise<{ pdfUrl: string } | { text: string }>) => {
    setBusy(true);
    setError(null);
    try {
      const problem = await onAdd(await form());
      if (problem) { setError(problem); return; }
      setTyping(false);
      // It was added from this event, so this event asks for it.
      onRequiredChange(true);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't upload the PDF. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const upload = (file: File) => add(async () => {
    if (!/\.pdf$/i.test(file.name)) throw new Error("Choose a PDF file.");
    if (file.size > MAX_PDF_BYTES) throw new Error("That PDF is over 20 MB. Choose a smaller one.");
    const res = await fetch("/api/storage/uploads/file", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/pdf", "x-file-name": encodeURIComponent(file.name), "x-content-type": "application/pdf" },
      body: file,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(responseErrorMessage(res.status, body));
    return { pdfUrl: `/api/storage${body.objectPath}` };
  });

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <div className="flex items-start gap-2">
        <Checkbox id={id} className="mt-0.5" checked={required} disabled={!hasForm && !required} onCheckedChange={v => onRequiredChange(v === true)} />
        <div className="space-y-0.5">
          <label htmlFor={id} className={`text-sm font-medium ${hasForm || required ? "cursor-pointer" : ""}`}>{label}</label>
          <p className="text-xs text-muted-foreground">{about}</p>
        </div>
      </div>

      {required && !hasForm && (
        <p role="alert" className="pl-6 text-sm font-medium text-destructive">The club's form was removed. Add it again, or uncheck this to save the event.</p>
      )}

      {hasForm ? (
        <div className="pl-6 text-sm">
          {pdfUrl ? (
            <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
              <FileText size={14} /> View PDF <ExternalLink size={12} />
            </a>
          ) : (
            <>
              <button type="button" aria-expanded={showText} onClick={() => setShowText(v => !v)} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                <FileText size={14} /> {showText ? "Hide text" : "View text"}
              </button>
              {showText && <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs">{text}</p>}
            </>
          )}
        </div>
      ) : canAdd ? (
        <div className="pl-6 space-y-2">
          {typing ? (
            <>
              <Textarea aria-label="Acknowledgement text" rows={5} value={draft} onChange={e => setDraft(e.target.value)} placeholder="What riders read and accept before they register…" />
              <div className="flex gap-2">
                <Button type="button" size="sm" disabled={busy || !draft.trim()} onClick={() => void add(async () => ({ text: draft }))}>
                  {busy ? <><Loader2 size={14} className="mr-2 animate-spin" /> Saving…</> : "Save Text"}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setTyping(false)}>Cancel</Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-label={`${label} PDF`}
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
                {busy ? <><Loader2 size={14} className="mr-2 animate-spin" /> Uploading…</> : <><UploadCloud size={14} className="mr-2" /> Upload PDF</>}
              </Button>
              {canType && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setTyping(true)}>Type It Instead</Button>}
            </div>
          )}
        </div>
      ) : (
        <p className="pl-6 text-xs text-muted-foreground">Your club hasn't added this form yet. Ask your club's organizer to add it.</p>
      )}
      {error && <p role="alert" className="pl-6 text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}

/**
 * The acknowledgement and liability waiver part of the Create and Edit Event
 * forms. The forms belong to the club (Team → Forms); each event chooses
 * whether riders must accept them.
 */
export function EventWaivers({ clubId, requireWaiver, requireLiabilityWaiver, onRequireWaiver, onRequireLiabilityWaiver }: {
  clubId: number | null | undefined;
  requireWaiver: boolean;
  requireLiabilityWaiver: boolean;
  onRequireWaiver: (v: boolean) => void;
  onRequireLiabilityWaiver: (v: boolean) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useGetClubSettings(clubId ?? 0, { query: { enabled: !!clubId } as any });
  const put = usePutClubSettings();
  const settings = data as { riderAcknowledgement?: string | null; waiverPdfUrl?: string | null; liabilityWaiverPdfUrl?: string | null } | undefined;
  const isOrganizer = user?.role === "club_organizer";
  const canAdd = isOrganizer || user?.role === "super_admin";

  const save = async (patch: SettingsPatch): Promise<string | null> => {
    if (!clubId) return "Choose the club first.";
    try {
      const saved = await put.mutateAsync({ clubId, data: patch as any });
      queryClient.setQueryData(getGetClubSettingsQueryKey(clubId), saved);
      return null;
    } catch (err) {
      const { status, data: body } = (err ?? {}) as { status?: number; data?: unknown };
      return status ? responseErrorMessage(status, body) : "Couldn't save the form. Check your connection and try again.";
    }
  };

  return (
    <section aria-labelledby="event-waivers" className="space-y-3 border-t pt-4">
      <div>
        <h4 id="event-waivers" className="text-sm font-bold">Waivers & Acknowledgements</h4>
        <p className="text-xs text-muted-foreground mt-0.5">
          Riders complete the ones you check before they can finish registering. Forms are shared by all of the club's events
          {isOrganizer ? <>; change or remove them in <a href="/team?tab=forms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">Team → Forms</a>.</> : "."}
        </p>
      </div>
      {!clubId ? (
        <p className="text-sm text-muted-foreground">Choose a club in Event Basics to see its forms.</p>
      ) : isLoading ? (
        <p role="status" className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading the club's forms…</p>
      ) : isError ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load the club's forms. <button type="button" className="font-semibold underline" onClick={() => void refetch()}>Try again</button>
        </p>
      ) : (
        <>
          <WaiverRow
            key={`ack-${clubId}`}
            label="Require rider acknowledgement form"
            about="Club rules or a notice that riders read and accept."
            pdfUrl={settings?.waiverPdfUrl ?? null}
            text={settings?.riderAcknowledgement ?? null}
            required={requireWaiver}
            onRequiredChange={onRequireWaiver}
            canAdd={canAdd}
            canType
            onAdd={f => save("text" in f ? { riderAcknowledgement: f.text } : { waiverPdfUrl: f.pdfUrl })}
          />
          <WaiverRow
            key={`liability-${clubId}`}
            label="Require liability waiver e-signature"
            about="A release of liability that riders sign online. A parent or guardian signs for riders under 18."
            pdfUrl={settings?.liabilityWaiverPdfUrl ?? null}
            text={null}
            required={requireLiabilityWaiver}
            onRequiredChange={onRequireLiabilityWaiver}
            canAdd={canAdd}
            canType={false}
            onAdd={f => save("pdfUrl" in f ? { liabilityWaiverPdfUrl: f.pdfUrl } : {})}
          />
        </>
      )}
    </section>
  );
}
