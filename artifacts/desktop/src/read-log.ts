import fs from "fs";
import path from "path";

// Every tag read, written to disk before it's sent anywhere, so a crash or a
// dead battery can't lose one (owner, 2026-12-22: laps must be impossible to
// lose). One file per day, one JSON line per read, then a line once it's
// answered; a read with no answer line is sent again when the app starts.
//
// No Electron imports. artifacts/desktop/src/read-log.ts and artifacts/connector/src/read-log.ts are the same file:
// change both (RM Connect's tests check they match).

export interface LoggedRead<T> {
  id: string;
  at: number;
  read: T;
}

const SYNC_DELAY_MS = 200;
const CONTACT_EVERY_MS = 2_000;

export class ReadLog<T extends object> {
  private fd: number | null = null;
  private day = "";
  private counter = 0;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private warned = false;
  private contacts: Record<string, number> | null = null;
  private contactsSavedAt = 0;

  constructor(
    private readonly dir: string,
    private readonly opts: { keepDays?: number; now?: () => number; warn?: (message: string) => void } = {},
  ) {}

  /** Writes the read to disk and returns its id. Never throws: a full disk must not stop timing. */
  add(read: T): string {
    const at = this.now();
    const id = `${at.toString(36)}-${process.pid.toString(36)}-${(this.counter++).toString(36)}`;
    this.write({ id, at, read });
    return id;
  }

  /** The read was answered (saved, a duplicate, or refused) or handed to a queue that's on disk itself. */
  done(id: string, outcome: string): void {
    this.write({ id, done: outcome });
  }

  /** A read that isn't sent anywhere (no race running), kept for the record. */
  note(read: T): void {
    this.write({ at: this.now(), note: read });
  }

  /** Reads that were never answered, oldest first. */
  unanswered(maxAgeMs: number): LoggedRead<T>[] {
    const since = this.now() - maxAgeMs;
    const open = new Map<string, LoggedRead<T>>();
    for (const file of this.files().slice(-3)) {
      let text = "";
      try { text = fs.readFileSync(path.join(this.dir, file), "utf8"); } catch { continue; }
      for (const line of text.split("\n")) {
        if (!line) continue;
        // A power cut can leave half a line at the end.
        let entry: { id?: string; at?: number; read?: T; done?: string };
        try { entry = JSON.parse(line); } catch { continue; }
        if (!entry.id) continue;
        if (entry.done !== undefined) open.delete(entry.id);
        else if (entry.read && typeof entry.at === "number" && entry.at >= since) open.set(entry.id, { id: entry.id, at: entry.at, read: entry.read });
      }
    }
    return [...open.values()].sort((a, b) => a.at - b.at);
  }

  /** When this computer last heard from a reader; kept across restarts so the reader can resend what it saw since. */
  heardFrom(reader: string, at: number): void {
    const contacts = this.loadContacts();
    contacts[reader] = at;
    if (at - this.contactsSavedAt < CONTACT_EVERY_MS) return;
    this.contactsSavedAt = at;
    this.guard(() => {
      const file = path.join(this.dir, "last-contact.json");
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(contacts));
      fs.renameSync(`${file}.tmp`, file);
    });
  }

  lastHeardFrom(reader: string): number | null {
    const at = this.loadContacts()[reader];
    return typeof at === "number" && at <= this.now() ? at : null;
  }

  close(): void {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    if (this.fd !== null) this.guard(() => { fs.fsyncSync(this.fd!); fs.closeSync(this.fd!); });
    this.fd = null;
    this.day = "";
  }

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  private loadContacts(): Record<string, number> {
    if (!this.contacts) {
      try { this.contacts = JSON.parse(fs.readFileSync(path.join(this.dir, "last-contact.json"), "utf8")) as Record<string, number>; } catch { this.contacts = {}; }
    }
    return this.contacts;
  }

  private files(): string[] {
    try { return fs.readdirSync(this.dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).sort(); } catch { return []; }
  }

  private write(entry: object): void {
    this.guard(() => {
      const d = new Date(this.now());
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (this.fd === null || day !== this.day) this.open(day);
      fs.writeSync(this.fd!, `${JSON.stringify(entry)}\n`);
      // To the disk itself shortly after, in one go for a pack of riders.
      this.syncTimer ??= setTimeout(() => {
        this.syncTimer = null;
        if (this.fd !== null) fs.fsync(this.fd, () => {});
      }, SYNC_DELAY_MS);
      this.syncTimer.unref?.();
    });
  }

  private open(day: string): void {
    if (this.fd !== null) fs.closeSync(this.fd);
    this.fd = null;
    fs.mkdirSync(this.dir, { recursive: true });
    const file = path.join(this.dir, `${day}.jsonl`);
    this.fd = fs.openSync(file, "a");
    this.day = day;
    // Starts on a fresh line after a half-written one.
    if (fs.fstatSync(this.fd).size > 0) fs.writeSync(this.fd, "\n");
    for (const old of this.files().slice(0, -(this.opts.keepDays ?? 14))) fs.rmSync(path.join(this.dir, old), { force: true });
  }

  private guard(work: () => void): void {
    try {
      work();
    } catch (err) {
      if (this.warned) return;
      this.warned = true;
      (this.opts.warn ?? console.warn)(`[read-log] can't write to ${this.dir}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
