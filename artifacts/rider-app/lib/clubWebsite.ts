/**
 * A club types its own website into its profile ("myclub.com",
 * "https://myclub.com/races"), so it's checked before it becomes a link: only
 * a plain http(s) web address opens, and one without a scheme gets https://.
 * Anything else (javascript:, mailto:, an email address, "none") is null.
 *
 * Checked by pattern, not `new URL`: React Native's URL doesn't validate.
 */
export function clubWebsiteUrl(raw: string | null | undefined): string | null {
  const typed = (raw ?? "").trim();
  if (!typed || /[\s\\<>"]/.test(typed)) return null;
  const rest = typed.replace(/^(https?:)?\/\//i, "");
  const scheme = /^http:\/\//i.test(typed) ? "http" : "https";
  // host.tld, an optional port, then a path, query or anchor. No "user@host".
  const m = /^((?:[^\s/?#@:.]+\.)+[^\s/?#@:.]{2,})\.?(:\d{1,5})?([/?#].*)?$/.exec(rest);
  if (!m) return null;
  return `${scheme}://${m[1]!.toLowerCase()}${m[2] ?? ""}${m[3] ?? ""}`;
}

/** The address as riders read it: "myclub.com/races". */
export function websiteLabel(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}
