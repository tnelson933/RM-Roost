import { SerialPort } from "serialport";
import {
  TAG_WRITER_BAUD,
  buildWriteFrame,
  decodeFrame,
  normalizeNumber,
  takeFrames,
  type WriteStatus,
} from "./tag-writer-protocol";

/** A tag the writer can see: it reports each one about once a second. */
export interface WriterTag {
  number: string;
  voltage: number;
  signal: number;
  lastSeenAt: string;
}

export interface TagWriterStatus {
  connected: boolean;
  portPath: string | null;
  error: string | null;
  /** Tags heard in the last few seconds, newest first. */
  tags: WriterTag[];
  writing: { from: string; to: string } | null;
}

export interface TagWriteResult {
  status: WriteStatus | "not_verified";
  from: string;
  to: string;
  /** The tag's battery when it reported its new number. */
  voltage: number | null;
  message: string;
}

export interface TagWriterPort {
  path: string;
  label: string;
  /** A CH340 USB serial chip: what the writer uses. */
  likelyWriter: boolean;
}

/** A tag counts as on the writer while it reported within this long. */
const PRESENT_MS = 3500;
/** The writer gives up after 5 s; wait a little longer for its answer. */
const RESULT_TIMEOUT_MS = 7000;
/** After a write, how long to wait for the tag to report its new number. */
const VERIFY_TIMEOUT_MS = 6000;

type Listener = (status: TagWriterStatus) => void;

export class TagWriter {
  private port: SerialPort | null = null;
  private portPath: string | null = null;
  private error: string | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private seen = new Map<string, WriterTag>();
  private writing: { from: string; to: string } | null = null;
  private resultWaiter: ((status: WriteStatus) => void) | null = null;
  private tagWaiters = new Set<(tag: WriterTag) => void>();
  private ticker: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly onStatus: Listener) {}

  static async listPorts(): Promise<TagWriterPort[]> {
    const ports = await SerialPort.list().catch(() => []);
    return ports.map((p) => {
      const likelyWriter = (p.vendorId ?? "").toLowerCase() === "1a86" || /ch34/i.test(`${p.manufacturer ?? ""} ${p.pnpId ?? ""}`);
      return { path: p.path, label: [p.path, p.manufacturer].filter(Boolean).join(" · "), likelyWriter };
    }).sort((a, b) => Number(b.likelyWriter) - Number(a.likelyWriter));
  }

  status(): TagWriterStatus {
    const cutoff = Date.now() - PRESENT_MS;
    const tags = [...this.seen.values()]
      .filter((t) => Date.parse(t.lastSeenAt) >= cutoff)
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
    return { connected: this.port?.isOpen ?? false, portPath: this.portPath, error: this.error, tags, writing: this.writing };
  }

  async connect(portPath: string): Promise<void> {
    await this.disconnect();
    this.error = null;
    const port = new SerialPort({ path: portPath, baudRate: TAG_WRITER_BAUD, autoOpen: false });
    await new Promise<void>((resolve, reject) => port.open((err) => (err ? reject(err) : resolve())))
      .catch((err: Error) => {
        this.error = /access denied|busy/i.test(err.message)
          ? `${portPath} is in use by another program. Close the writer's own tool, then try again.`
          : `Couldn't open ${portPath}: ${err.message}`;
        this.emit();
        throw new Error(this.error);
      });
    this.port = port;
    this.portPath = portPath;
    port.on("data", (chunk: Buffer) => this.receive(chunk));
    port.on("error", (err) => { this.error = err.message; this.emit(); });
    port.on("close", () => {
      if (this.port === port) {
        this.port = null;
        this.error ??= "The writer was unplugged.";
        this.failWaiters();
        this.emit();
      }
    });
    // Tags drop off the list when they stop reporting, so refresh it every second.
    this.ticker = setInterval(() => this.emit(), 1000);
    this.emit();
  }

  async disconnect(): Promise<void> {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    const port = this.port;
    this.port = null;
    this.portPath = null;
    this.seen.clear();
    this.failWaiters();
    if (port?.isOpen) await new Promise<void>((resolve) => port.close(() => resolve()));
    this.emit();
  }

  /**
   * Changes the number of the tag on the writer, then waits for the tag to
   * report its new number so the change is confirmed, not just accepted.
   */
  async write(fromRaw: string, toRaw: string): Promise<TagWriteResult> {
    const port = this.port;
    if (!port?.isOpen) throw new Error("Connect the writer first.");
    if (this.writing) throw new Error("A write is already in progress.");
    const frame = buildWriteFrame(fromRaw, toRaw);
    const from = normalizeNumber(fromRaw)!;
    const to = normalizeNumber(toRaw)!;
    this.writing = { from, to };
    this.emit();
    try {
      const resultPromise = new Promise<WriteStatus>((resolve) => {
        this.resultWaiter = resolve;
        setTimeout(() => resolve("timeout"), RESULT_TIMEOUT_MS);
      });
      await new Promise<void>((resolve, reject) => port.write(frame, (err) => (err ? reject(err) : resolve())));
      const status = await resultPromise;
      this.resultWaiter = null;
      if (status !== "ok") {
        return {
          status, from, to, voltage: null,
          message: status === "timeout"
            ? "The tag didn't answer. Keep it flat on the writer and try again."
            : "The writer said the change failed. Try again.",
        };
      }
      this.seen.delete(from);
      const tag = await this.waitForTag(to, VERIFY_TIMEOUT_MS);
      if (!tag) {
        return { status: "not_verified", from, to, voltage: null, message: `The writer accepted ${to}, but the tag hasn't reported it yet. Leave it on the writer and check the list.` };
      }
      return { status: "ok", from, to, voltage: tag.voltage, message: `${from} is now ${to}.` };
    } finally {
      this.resultWaiter = null;
      this.writing = null;
      this.emit();
    }
  }

  private waitForTag(number: string, ms: number): Promise<WriterTag | null> {
    return new Promise((resolve) => {
      const done = (tag: WriterTag | null) => { this.tagWaiters.delete(waiter); clearTimeout(timer); resolve(tag); };
      const waiter = (tag: WriterTag) => { if (tag.number === number) done(tag); };
      const timer = setTimeout(() => done(null), ms);
      this.tagWaiters.add(waiter);
    });
  }

  private failWaiters(): void {
    this.resultWaiter?.("fail");
    this.resultWaiter = null;
  }

  private receive(chunk: Buffer): void {
    const { frames, rest } = takeFrames(Buffer.concat([this.buffer, chunk]));
    // Never let noise grow the buffer without end.
    this.buffer = rest.length > 4096 ? Buffer.alloc(0) : rest;
    let changed = false;
    for (const frame of frames) {
      const decoded = decodeFrame(frame);
      if (decoded.kind === "tag") {
        const tag: WriterTag = { number: decoded.number, voltage: decoded.voltage, signal: decoded.signal, lastSeenAt: new Date().toISOString() };
        const isNew = !this.seen.has(tag.number);
        this.seen.set(tag.number, tag);
        for (const waiter of [...this.tagWaiters]) waiter(tag);
        if (isNew) changed = true;
      } else if (decoded.kind === "writeResult") {
        this.resultWaiter?.(decoded.status);
      }
    }
    if (changed) this.emit();
  }

  private emit(): void {
    this.onStatus(this.status());
  }
}
