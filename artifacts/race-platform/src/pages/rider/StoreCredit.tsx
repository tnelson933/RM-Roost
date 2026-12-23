import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Gift, Loader2 } from "lucide-react";
import { RiderLayout } from "@/components/layout/RiderLayout";
import { useToast } from "@/hooks/use-toast";
import { errorText, responseErrorMessage } from "@/lib/friendlyErrors";
import { formatMoney } from "@/lib/money";
import { storeCreditAgreement } from "@/lib/storeCredit";

type CreditState = "added" | "on_the_way" | "needs_ok" | "needs_info";
interface RiderCredits {
  riderId: number;
  name: string;
  isMinor: boolean;
  consent: "yes" | "no" | null;
  missing: string[];
  credits: Array<{ eventId: number; eventName: string; eventDate: string; amount: number; state: CreditState }>;
}
interface StoreCredits { enabled: boolean; amount: number; riders: RiderCredits[] }

const STATE: Record<CreditState, { label: string; tone: string }> = {
  added: { label: "Sent to the store", tone: "text-[#4ade80]" },
  on_the_way: { label: "On its way", tone: "text-white" },
  needs_ok: { label: "Needs your OK", tone: "text-[#fbbf24]" },
  needs_info: { label: "Profile incomplete", tone: "text-[#fbbf24]" },
};

const day = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });

/** Rocky Mountain ATV/MC credits for racing, and each rider's OK to share the details the store needs. */
export default function StoreCredit() {
  const { data, isLoading, isError, refetch } = useQuery<StoreCredits>({
    queryKey: ["store-credits"],
    queryFn: async () => {
      const res = await fetch("/api/rider/store-credits", { credentials: "include" });
      if (!res.ok) throw new Error(responseErrorMessage(res.status, await res.json().catch(() => null)));
      return res.json();
    },
  });

  return (
    <RiderLayout showBack backTo="/rider/portal" backLabel="My Profiles" title="Store credit" subtitle="Race, and Rocky Mountain ATV/MC gives you credit to spend.">
      <div className="mx-auto flex max-w-xl flex-col gap-5">
        {isLoading ? <Loader2 className="mx-auto my-10 animate-spin text-[#A8A8A8]" aria-label="Loading" />
          : isError ? (
            <p className="rounded-2xl shadow-[0_3px_6px_rgba(0,0,0,0.4)] bg-[#242424] p-6 text-center text-[15px] text-[#A8A8A8]">
              Your credits couldn't be loaded. <button type="button" className="font-semibold text-white underline" onClick={() => void refetch()}>Try again</button>
            </p>
          ) : !data?.enabled ? (
            <p className="rounded-2xl shadow-[0_3px_6px_rgba(0,0,0,0.4)] bg-[#242424] p-6 text-center text-[15px] text-[#A8A8A8]">Store credits aren't available right now.</p>
          ) : data.riders.length === 0 ? (
            <p className="rounded-2xl shadow-[0_3px_6px_rgba(0,0,0,0.4)] bg-[#242424] p-6 text-center text-[15px] text-[#A8A8A8]">
              Every event you race earns {formatMoney(data.amount)}. <Link href="/events" className="font-semibold text-white underline">Find a race</Link>
            </p>
          ) : data.riders.map((r) => <RiderCard key={r.riderId} rider={r} amount={data.amount} />)}
        {data?.enabled && (
          <a href="/api/public/store?from=store_credit" target="_blank" rel="noopener" className="flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-[#B30000] font-heading text-[17px] font-extrabold uppercase tracking-[1px] text-white transition-colors hover:bg-[#990000]">
            Shop Rocky Mountain ATV/MC <ExternalLink size={17} aria-hidden />
          </a>
        )}
      </div>
    </RiderLayout>
  );
}

function RiderCard({ rider, amount }: { rider: RiderCredits; amount: number }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const waiting = rider.credits.filter((c) => c.state === "needs_ok").reduce((sum, c) => sum + c.amount, 0);
  const boxId = `share-${rider.riderId}`;

  const answer = async (choice: "yes" | "no") => {
    setBusy(true);
    try {
      const res = await fetch(`/api/rider/store-credits/${rider.riderId}/consent`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice, asGuardian: rider.isMinor && choice === "yes" }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(responseErrorMessage(res.status, body));
      queryClient.setQueryData(["store-credits"], body);
      setAgreed(false);
    } catch (err) {
      toast({ title: "Couldn't save your answer", description: errorText(err), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={rider.name} className="overflow-hidden rounded-2xl shadow-[0_3px_6px_rgba(0,0,0,0.4)] bg-[#242424]">
      <h2 className="m-0 flex items-center gap-2 px-5 pt-5 font-heading text-[20px] font-bold text-white"><Gift size={18} aria-hidden /> {rider.name}</h2>

      {rider.consent !== "yes" && (
        <div className="space-y-4 px-5 py-4">
          <p className="text-[15px] leading-relaxed text-[#D0D0D0]">
            {waiting > 0 ? <><strong className="text-white">{formatMoney(waiting)}</strong> is waiting.</> : <>Every event {rider.name} races earns <strong className="text-white">{formatMoney(amount)}</strong>.</>} The store needs a few details to add it.
          </p>
          <label htmlFor={boxId} className="flex cursor-pointer items-start gap-3 text-[14px] leading-relaxed text-[#D0D0D0]">
            <input id={boxId} type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#B30000]" />
            <span>{storeCreditAgreement(rider.name, rider.isMinor)} <Link href="/privacy" className="underline">Privacy policy</Link></span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!agreed || busy} onClick={() => void answer("yes")} className="min-h-11 rounded-full bg-[#B30000] px-5 text-[14px] font-bold text-white hover:bg-[#990000] disabled:opacity-50">Get my credit</button>
            {rider.consent === null && <button type="button" disabled={busy} onClick={() => void answer("no")} className="min-h-11 rounded-full px-5 text-[14px] font-bold text-[#D0D0D0] hover:text-white">No thanks</button>}
          </div>
        </div>
      )}

      {rider.consent === "yes" && rider.missing.length > 0 && (
        <p className="px-5 py-4 text-[15px] text-[#fbbf24]">
          The store also needs: {rider.missing.join(", ").toLowerCase()}. <Link href={`/rider/portal/${rider.riderId}`} className="font-semibold underline">Update the profile</Link>
        </p>
      )}

      {rider.credits.length > 0 ? (
        <ul className="mt-3 divide-y divide-[#3A3A3A] border-t border-[#3A3A3A]">
          {rider.credits.map((c) => (
            <li key={c.eventId} className="flex items-center gap-3 px-5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-white">{c.eventName}</span>
                <span className="text-[13px] text-[#A8A8A8]">{day(c.eventDate)}</span>
              </span>
              <span className="text-right">
                <span className="block text-[15px] font-bold tabular-nums text-white">{formatMoney(c.amount)}</span>
                <span className={`text-[13px] ${STATE[c.state].tone}`}>{STATE[c.state].label}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : rider.consent === "yes" ? <p className="px-5 py-4 text-[15px] text-[#A8A8A8]">No credits yet. They show up here after each race.</p> : null}

      {rider.consent === "yes" && (
        <div className="border-t border-[#3A3A3A] px-5 py-3 text-[13px] text-[#A8A8A8]">
          You agreed to share these details with the store. <button type="button" disabled={busy} onClick={() => void answer("no")} className="min-h-6 font-semibold text-white underline">Stop sharing</button>
        </div>
      )}
    </section>
  );
}
