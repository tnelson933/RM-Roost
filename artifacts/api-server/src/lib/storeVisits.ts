import { db, storeVisitsTable } from "@workspace/db";
import { gte, sql } from "drizzle-orm";
import { approvedLink } from "./approvedLinks";

/**
 * Links to the store go through /api/public/store?from=<place>&to=<page>: the
 * visit is counted (a number per day and place, never who) and the store sees
 * where it came from (utm tags), so its own reports can show what those visitors buy.
 */
export const STORE_VISIT_SOURCES = ["store_credit", "maintenance", "mechanic", "credit_email", "results_email"] as const;
const HOME = "https://www.rockymountainatvmc.com/";

/** The store page to open. Anything that isn't the store's opens its front page. */
export function storeDestination(to: unknown, from: string): string {
  let url = new URL(HOME);
  if (typeof to === "string" && to.trim()) {
    try {
      const wanted = new URL(to, HOME);
      const link = wanted.protocol === "https:" ? approvedLink(wanted.href) : null;
      if (link && new URL(link).hostname === "www.rockymountainatvmc.com") url = new URL(link);
    } catch { /* the front page */ }
  }
  url.searchParams.set("utm_source", "rmroost");
  url.searchParams.set("utm_medium", from.endsWith("_email") ? "email" : "app");
  url.searchParams.set("utm_campaign", from);
  return url.href;
}

export function visitSource(from: unknown): string {
  return (STORE_VISIT_SOURCES as readonly string[]).includes(String(from)) ? String(from) : "other";
}

export async function countStoreVisit(source: string): Promise<void> {
  await db.insert(storeVisitsTable).values({ day: new Date().toISOString().slice(0, 10), source, visits: 1 })
    .onConflictDoUpdate({ target: [storeVisitsTable.day, storeVisitsTable.source], set: { visits: sql`${storeVisitsTable.visits} + 1` } });
}

/** Visits by place over the last 30 days. */
export async function recentStoreVisits(): Promise<Array<{ source: string; visits: number }>> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  return db.select({ source: storeVisitsTable.source, visits: sql<number>`sum(${storeVisitsTable.visits})::int` }).from(storeVisitsTable)
    .where(gte(storeVisitsTable.day, since)).groupBy(storeVisitsTable.source).orderBy(sql`2 desc`);
}
