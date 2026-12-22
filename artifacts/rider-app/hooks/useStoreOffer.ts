import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/apiBase";

export interface StoreOffer { enabled: boolean; amount: number }

/** Whether riders are offered store credit for racing, and how much. Null until known, or when it can't be loaded. */
export function useStoreOffer(): StoreOffer | null {
  const [offer, setOffer] = useState<StoreOffer | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/public/store-credit`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: StoreOffer | null) => { if (!cancelled && d && typeof d.amount === "number") setOffer(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return offer;
}
