/** The still shown before the roost clip loads, and in its place with reduced motion. */
export const ROOST_POSTER = "/hero/roost-poster.jpg";

/**
 * The site's roost clip (the home page hero), looping silently behind a photo
 * block. Sits over a still of the same shot; hidden when the visitor asks for
 * reduced motion, which leaves the still.
 */
export function RoostClip() {
  return (
    <video
      className="absolute inset-0 h-full w-full object-cover motion-reduce:hidden"
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      poster={ROOST_POSTER}
      aria-hidden
      tabIndex={-1}
    >
      <source src="/hero/roost-540.mp4" type="video/mp4" />
    </video>
  );
}
