// The "$" from the Race Gas logo (Racegas.svg), on its own, for use as an icon.
// It takes the surrounding text color, like the other sidebar icons.
export function RaceGasIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="511 277 68 68" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M575.9,309.1c-.3-1-.7-2-1.3-2.7-.6-.8-1.4-1.4-2.4-1.9-1-.5-2.1-.7-3.4-.7h-38.1l.6-3.2-4.4-3.1h46.3l2.1-11.8h-21.3l1.1-6.1h-10.5l-1.1,6.1h-13.2c-1.1,0-2.2.2-3.4.7-1.1.4-2.1,1-3.1,1.8-.9.8-1.7,1.7-2.3,2.8-.7,1.1-1.1,2.2-1.3,3.5l-2.2,12.5c-.2,1.1-.2,2.2,0,3.3.3,1,.7,2,1.3,2.7.6.8,1.4,1.4,2.4,1.9,1,.5,2.1.7,3.4.7h38.1l-1.3,7.4h-46.8l-2.1,11.8h20.7l-1,6h10.5l1-6h19.2c1.1,0,2.2-.2,3.4-.7,1.1-.4,2.1-1.1,3.1-1.8.9-.8,1.7-1.7,2.3-2.8.7-1.1,1.1-2.2,1.3-3.5l2.4-13.6c.2-1.1.2-2.2,0-3.3Z" />
    </svg>
  );
}
