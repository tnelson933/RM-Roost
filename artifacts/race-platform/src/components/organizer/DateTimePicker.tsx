import { timeOptions, withDay } from "@/lib/dateTimePicker";

function formatHour(t: string) {
  const [h, m] = t.split(":").map(Number);
  const ampm = h < 12 ? "AM" : "PM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${ampm}`;
}

/**
 * A day and a time, as the local "YYYY-MM-DDTHH:mm". With `endOfDay`, picking a
 * day sets 11:59 PM (registration closes at the end of the day picked).
 */
export function DateTimePicker({ value, onChange, endOfDay = false }: { value: string; onChange: (v: string) => void; endOfDay?: boolean }) {
  const datePart = value ? value.split("T")[0] : "";
  const timePart = value ? (value.split("T")[1] ?? "").substring(0, 5) : "";
  const handleDate = (d: string) => onChange(withDay(d, timePart, endOfDay));
  const handleTime = (t: string) => {
    onChange(datePart && t ? `${datePart}T${t}` : withDay(datePart, "", endOfDay));
  };

  return (
    <div className="flex gap-2">
      <input
        type="date"
        value={datePart}
        onChange={e => handleDate(e.target.value)}
        className="flex h-9 min-w-0 flex-1 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      <select
        value={timePart}
        onChange={e => handleTime(e.target.value)}
        disabled={!datePart}
        className="flex h-9 w-32 rounded-md border border-input bg-transparent px-2 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
      >
        <option value="">Time</option>
        {timeOptions(timePart, endOfDay).map(t => (
          <option key={t} value={t}>{formatHour(t)}</option>
        ))}
      </select>
    </div>
  );
}
