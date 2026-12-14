import { createContext, useContext, ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { riderApi, type RiderAccount } from "@/lib/rider-api";

interface RiderAuthContextType {
  account: RiderAccount | null;
  isLoading: boolean;
  /** Signed in with a verified email. */
  isAuthenticated: boolean;
  /** Signed in, but the email isn't confirmed yet: the sign-in page asks for the code. */
  needsVerification: boolean;
  invalidate: () => void;
}

// Organizer screens never use the rider account, so they don't ask for it: that only
// logged a 401 on every organizer page (QA WEB-DASH-X01).
const ORGANIZER_PAGES = /^\/(dashboard|events|riders|rfid|offline-mode|series|points-tables|payments|discount-codes|practice|notifications|race-day-display|team|staff|admin|gate|gate-mobile|no-access)(\/|$)/;
const BASE = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "");

const RiderAuthContext = createContext<RiderAuthContextType | undefined>(undefined);

export function RiderAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [location] = useLocation();
  const path = BASE && location.startsWith(BASE) ? location.slice(BASE.length) || "/" : location;
  const onOrganizerPage = ORGANIZER_PAGES.test(path);

  const { data: account, isLoading } = useQuery<RiderAccount>({
    queryKey: ["rider-auth-me"],
    queryFn: () => riderApi.me(),
    retry: false,
    staleTime: 60_000,
    enabled: !onOrganizerPage,
  } as any);

  const value: RiderAuthContextType = {
    account: account ?? null,
    isLoading,
    // Older servers don't send emailVerified: treat that as verified.
    isAuthenticated: !!account && account.emailVerified !== false,
    needsVerification: !!account && account.emailVerified === false,
    invalidate: () => queryClient.invalidateQueries({ queryKey: ["rider-auth-me"] }),
  };

  return <RiderAuthContext.Provider value={value}>{children}</RiderAuthContext.Provider>;
}

export function useRiderAuth() {
  const ctx = useContext(RiderAuthContext);
  if (!ctx) throw new Error("useRiderAuth must be used within RiderAuthProvider");
  return ctx;
}
