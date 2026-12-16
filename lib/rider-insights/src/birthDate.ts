// Birth dates on the registration forms (website and rider app): shown and typed
// as MM/DD/YYYY with the slashes added for the rider, sent as YYYY-MM-DD.

/**
 * The birth date box after a keystroke: `next` is what's now in the box and
 * `prev` what was there before. Slashes appear by themselves, a month or day that
 * can only be one digit gets its zero (5 -> 05/), and a pasted or autofilled
 * YYYY-MM-DD is turned around. Deleting never adds anything back.
 */
export function typeBirthDate(next: string, prev = ""): string {
  const iso = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})/.exec(next);
  if (iso) return `${iso[2].padStart(2, "0")}/${iso[3].padStart(2, "0")}/${iso[1]}`;
  const text = next.replace(/[.\-\s]/g, "/").replace(/[^\d/]/g, "");
  if (next.length < prev.length && !/^\d{8}$/.test(text)) return text;

  const parts = ["", "", ""];
  let i = 0;
  [...text].forEach((ch, at) => {
    const last = at === text.length - 1;
    if (ch === "/") {
      // A slash typed right after ours changes nothing; "1/" means month 01.
      if (i === 2 || (last && !parts[i])) return;
      if (last && /^[1-9]$/.test(parts[i])) parts[i] = `0${parts[i]}`;
      if (last && parts[i].length < 2) return;
      i++;
      return;
    }
    if (i < 2 && parts[i].length === 2) i++;
    if (i === 2 && parts[2].length === 4) return;
    parts[i] += ch;
    if (i < 2 && parts[i].length === 1 && ch > (i === 0 ? "1" : "3")) parts[i] = `0${ch}`;
  });
  const [month, day, year] = parts;
  const reached = year || i === 2 || (i === 1 && day.length === 2) ? 2 : day || i === 1 || month.length === 2 ? 1 : 0;
  return [month, day, year].slice(0, reached + 1).join("/");
}

/** A saved birth date (YYYY-MM-DD, or already MM/DD/YYYY) as the form shows it. */
export function showBirthDate(saved: string | null | undefined): string {
  const t = (saved ?? "").trim();
  return /^\d{4}-\d{1,2}-\d{1,2}/.test(t) ? typeBirthDate(t) : t;
}

/** MM/DD/YYYY as YYYY-MM-DD for saving; anything else (blank, partly hidden) unchanged. */
export function saveBirthDate(shown: string | null | undefined): string {
  const t = (shown ?? "").trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  return us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : t;
}

/** What's wrong with a typed birth date, or null. Blank is fine, and so is a partly hidden one. */
export function typedBirthDateProblem(shown: string | null | undefined, today = new Date()): string | null {
  const t = (shown ?? "").trim();
  if (!t || t.includes("*")) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(saveBirthDate(t));
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  if (!m || !d || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3] || +m[1] < 1900) {
    return "Enter the date of birth as MM/DD/YYYY, like 05/21/2008.";
  }
  return d > today ? "Date of birth can't be in the future." : null;
}
