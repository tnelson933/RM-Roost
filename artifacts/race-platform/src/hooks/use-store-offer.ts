import { useQuery } from "@tanstack/react-query";

/** Whether riders are offered store credit for racing, and how much. Undefined offline or when it can't be loaded. */
export function useStoreOffer() {
  return useQuery<{ enabled: boolean; amount: number }>({
    queryKey: ["store-offer"],
    queryFn: async () => {
      const res = await fetch("/api/public/store-credit");
      if (!res.ok) throw new Error("store credit offer unavailable");
      return res.json();
    },
    staleTime: 10 * 60_000,
    retry: false,
  }).data;
}
