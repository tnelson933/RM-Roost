import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Bike } from "lucide-react";

/**
 * Super-admin sidebar link to /admin/bikes, with a count of riders' bike requests
 * waiting. Render it only for super admins (the count route is super admin only).
 */
export function BikesNavLink({ onClick }: { onClick?: () => void }) {
  const [location] = useLocation();
  const active = location.startsWith("/admin/bikes");
  const { data } = useQuery<{ count: number }>({
    queryKey: ["bike-request-count"],
    queryFn: async () => {
      const res = await fetch("/api/admin/bikes/request-count", { credentials: "include", cache: "no-store" });
      return res.ok ? res.json() : { count: 0 };
    },
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });
  const n = data?.count ?? 0;
  return (
    <Link
      href="/admin/bikes"
      onClick={onClick}
      className={`flex items-center gap-3 px-3 py-2 rounded-md font-medium text-sm transition-colors ${
        active
          ? "bg-sidebar-primary text-sidebar-primary-foreground"
          : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      }`}
    >
      <Bike size={18} />
      <span className="flex-1">Bikes</span>
      {n > 0 && (
        <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${active ? "bg-white text-primary" : "bg-primary text-white"}`} aria-label={`${n} bike request${n === 1 ? "" : "s"}`}>
          {n > 99 ? "99+" : n}
        </span>
      )}
    </Link>
  );
}
