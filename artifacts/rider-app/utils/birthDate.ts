/**
 * Date of birth is stored as YYYY-MM-DD but typed and shown as MM/DD/YYYY.
 */

/** Stored value -> what the rider sees. Anything not in the stored shape passes through. */
export function birthDateToDisplay(stored: string | null | undefined): string {
  if (!stored) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(stored);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : stored;
}

/** Whatever was typed -> MM/DD/YYYY, adding the slashes as the digits come in. */
export function maskBirthDate(typed: string): string {
  const d = typed.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** What the rider sees -> stored value. An incomplete date is sent as typed, as before. */
export function birthDateToStored(shown: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(shown.trim());
  return m ? `${m[3]}-${m[1]}-${m[2]}` : shown.trim();
}
