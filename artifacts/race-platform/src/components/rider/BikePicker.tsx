import { useQuery } from "@tanstack/react-query";
import { bikeMakes, bikeModels, bikeYears, type BikeChoice } from "@workspace/pricing/bikeLibrary";
import { riderApi } from "@/lib/rider-api";

const fieldClass = "h-11 w-full rounded-lg border border-[#3A3A3A] bg-[#242424] px-3 text-[15px] text-white placeholder:text-[#8A8A8A] outline-none focus:border-[#FAFAFA] disabled:opacity-50";
const linkClass = "min-h-[44px] text-left text-[14px] font-semibold text-white underline underline-offset-4 hover:text-[#A8A8A8]";

/**
 * Pick a bike by year, then make, then model from the bike library, or type one
 * that isn't in it (the server then asks RM Roost's admins to add it). Dark rider
 * pages only. Rules: @workspace/pricing/bikeLibrary, shared with the rider app.
 */
export function BikePicker({ value, onChange, disabled }: { value: BikeChoice; onChange: (next: BikeChoice) => void; disabled?: boolean }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["bike-library"], queryFn: () => riderApi.getBikeLibrary(), staleTime: 10 * 60_000,
  });
  const bikes = data?.bikes ?? [];

  if (value.notListed) {
    return (
      <div className="space-y-2">
        <p className="text-[14px] text-[#A8A8A8]">Type your bike. It saves right away, and we'll look at adding it to the list.</p>
        <input aria-label="Year" inputMode="numeric" maxLength={4} placeholder="Year (e.g. 2024)" className={fieldClass} disabled={disabled}
          value={value.year} onChange={e => onChange({ ...value, year: e.target.value.replace(/\D/g, "") })} />
        <input aria-label="Make" maxLength={60} placeholder="Make (e.g. KTM)" className={fieldClass} disabled={disabled}
          value={value.make} onChange={e => onChange({ ...value, make: e.target.value })} />
        <input aria-label="Model" maxLength={60} placeholder="Model (e.g. 450 SX-F)" className={fieldClass} disabled={disabled}
          value={value.model} onChange={e => onChange({ ...value, model: e.target.value })} />
        <button type="button" className={linkClass} disabled={disabled} onClick={() => onChange({ year: "", make: "", model: "", notListed: false })}>
          Pick from the list instead
        </button>
      </div>
    );
  }

  const year = Number(value.year);
  const models = value.year && value.make ? bikeModels(bikes, year, value.make) : [];
  return (
    <div className="space-y-2">
      <select aria-label="Year" className={fieldClass} value={value.year} disabled={disabled || bikes.length === 0}
        onChange={e => onChange({ year: e.target.value, make: "", model: "", notListed: false })}>
        <option value="">{isLoading ? "Loading bikes…" : "Year"}</option>
        {bikeYears(bikes).map(y => <option key={y} value={y}>{y}</option>)}
      </select>
      <select aria-label="Make" className={fieldClass} value={value.make} disabled={disabled || !value.year}
        onChange={e => onChange({ ...value, make: e.target.value, model: "" })}>
        <option value="">Make</option>
        {value.year ? bikeMakes(bikes, year).map(m => <option key={m} value={m}>{m}</option>) : null}
      </select>
      <select aria-label="Model" className={fieldClass} value={value.model} disabled={disabled || !value.make}
        onChange={e => onChange({ ...value, model: e.target.value })}>
        <option value="">Model</option>
        {models.length === 1
          ? models[0].models.map(m => <option key={m} value={m}>{m}</option>)
          : models.map(g => <optgroup key={g.category} label={`${g.category}s`}>{g.models.map(m => <option key={m} value={m}>{m}</option>)}</optgroup>)}
      </select>
      {isError && (
        <p role="alert" className="text-[14px] text-[#ffb4b4]">
          The bike list didn't load. <button type="button" className="font-semibold underline underline-offset-4" onClick={() => void refetch()}>Try again</button>
        </p>
      )}
      <button type="button" className={linkClass} disabled={disabled} onClick={() => onChange({ ...value, notListed: true })}>
        Bike not shown? Type it in
      </button>
    </div>
  );
}
