/**
 * The event's run order, as set on the Schedule tab. Schedule and Race Day
 * Management both use this, so a race keeps its place whatever its status
 * (a finished race doesn't move) and the two pages always match.
 *
 * Races linked in a staggered or combined start stay together at the group's
 * first race, in gate order.
 */
interface Scheduled {
  id: number;
  motoNumber?: number | null;
  staggeredGroupId?: number | null;
  staggeredOrder?: number | null;
}

export function inScheduleOrder<T extends object>(motos: readonly T[], localOrder?: readonly number[] | null): T[] {
  const s = (m: T) => m as unknown as Scheduled;
  const groupStart = new Map<number, number>();
  for (const m of motos) {
    const { staggeredGroupId, staggeredOrder, motoNumber } = s(m);
    if (staggeredGroupId && staggeredOrder === 1) groupStart.set(staggeredGroupId, motoNumber ?? 0);
  }
  const place = (m: T) => (s(m).staggeredGroupId ? groupStart.get(s(m).staggeredGroupId!) : undefined) ?? s(m).motoNumber ?? 0;
  const sorted = [...motos].sort((a, b) =>
    place(a) - place(b)
    || (s(a).staggeredOrder ?? 0) - (s(b).staggeredOrder ?? 0)
    || s(a).id - s(b).id);
  if (!localOrder) return sorted;
  // While a drag is being saved: the dragged order, then anything added since.
  const at = new Map(localOrder.map((id, i) => [id, i]));
  return sorted.sort((a, b) => (at.get(s(a).id) ?? Infinity) === (at.get(s(b).id) ?? Infinity)
    ? 0 : (at.get(s(a).id) ?? Infinity) - (at.get(s(b).id) ?? Infinity));
}
