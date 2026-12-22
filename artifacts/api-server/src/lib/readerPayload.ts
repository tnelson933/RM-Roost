/** Tag reads in any payload format the facility URL accepts. */
export function tagsFromPayload(body: any): Array<{ rfidNumber: string; time: unknown }> {
  if (Array.isArray(body?.events)) {
    return body.events
      .filter((e: any) => e?.type === "tagInventoryEvent" && e?.tagInventoryEvent?.epcHex)
      .map((e: any) => ({ rfidNumber: String(e.tagInventoryEvent.epcHex).toUpperCase(), time: e.tagInventoryEvent.firstSeenTime }));
  }
  if (Array.isArray(body)) {
    return body
      .filter((e: any) => e?.eventType === "tagInventory" && e?.tagInventoryEvent?.epc)
      .map((e: any) => ({
        rfidNumber: Buffer.from(String(e.tagInventoryEvent.epc).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("hex").toUpperCase(),
        time: e.tagInventoryEvent.lastSeenTime ?? e.timestamp,
      }));
  }
  const zebra: any[] = Array.isArray(body?.data?.tags) ? body.data.tags : Array.isArray(body?.tags) ? body.tags : [];
  if (zebra.length) {
    return zebra
      .map(t => ({ rfidNumber: String(t.idHex || t.epc || "").toUpperCase(), time: t.firstSeenTimestamp }))
      .filter(t => t.rfidNumber);
  }
  const id = body?.rfidNumber ?? body?.transponder ?? body?.transponderId ?? body?.id;
  return id ? [{ rfidNumber: String(id), time: body?.crossingTime ?? body?.passingTime ?? body?.timestamp ?? body?.passTime }] : [];
}
