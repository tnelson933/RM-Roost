import { makeKey, modelKey } from "@workspace/pricing/bikeLibrary";

/** A rider's "Bike not shown" request, as GET /api/admin/bikes sends it. */
export interface BikeRequest {
  id: number; year: number; make: string; model: string; riderId: number; riderName: string; createdAt: string;
}

export interface BikeRequestGroup {
  key: string; make: string; model: string; ids: number[]; years: number[]; riders: string[]; firstAsked: string;
}

/** One row per bike however riders wrote it, most-asked first, then oldest. */
export function groupBikeRequests(requests: BikeRequest[]): BikeRequestGroup[] {
  const groups = new Map<string, BikeRequestGroup>();
  for (const r of requests) {
    const key = `${makeKey(r.make)}|${modelKey(r.model)}`;
    const g = groups.get(key) ?? { key, make: r.make, model: r.model, ids: [], years: [], riders: [], firstAsked: r.createdAt };
    g.ids.push(r.id);
    if (!g.years.includes(r.year)) g.years.push(r.year);
    if (!g.riders.includes(r.riderName)) g.riders.push(r.riderName);
    if (r.createdAt < g.firstAsked) g.firstAsked = r.createdAt;
    groups.set(key, g);
  }
  for (const g of groups.values()) g.years.sort((a, b) => a - b);
  return [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || a.firstAsked.localeCompare(b.firstAsked));
}
