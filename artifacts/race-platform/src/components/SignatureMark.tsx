import { drawingPath, type SignatureDrawing } from "@workspace/race-day-engine/signature-drawing";

/** A signature drawn with a finger in the rider app. */
export function SignatureMark({ drawing, className }: { drawing: SignatureDrawing; className?: string }) {
  return (
    <svg viewBox={`0 0 ${drawing.width} ${drawing.height}`} preserveAspectRatio="xMinYMid meet" className={className} role="img" aria-label="Drawn signature">
      <path d={drawingPath(drawing.strokes)} fill="none" stroke="#1d4ed8" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
