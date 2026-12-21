// Light follows the RMATV Atomic Design System. Dark follows the RM Rides app:
// black panels on a sand ground, white form fields, RM Red actions, white
// accent text. Token names in comments are design-system colors.
const light = {
  text: "#333333", // Ink
  tint: "#B30000", // RM Red
  background: "#FFFFFF", // White
  foreground: "#333333", // Ink
  card: "#FFFFFF", // White
  cardForeground: "#333333", // Ink
  /** Primary action fill, with white text. Use `accentText` for red text. */
  primary: "#B30000", // RM Red
  primaryForeground: "#FFFFFF",
  secondary: "#1A8409", // Checkout Green
  secondaryForeground: "#FFFFFF",
  muted: "#F2F2F2", // Panel Gray
  mutedForeground: "#707070", // Muted
  accent: "#F2F2F2", // Panel Gray
  accentForeground: "#333333", // Ink
  destructive: "#B30000", // RM Red
  destructiveForeground: "#FFFFFF",
  border: "#ECECEC", // Hairline
  input: "#999999", // Gray 999 (field borders)
  /** Accent-colored text and icons. */
  accentText: "#B30000", // RM Red
  /** Live state: fills, dots and text. */
  live: "#B30000", // RM Red
  liveForeground: "#FFFFFF",
  success: "#1A8409", // Checkout Green
  errorFill: "#FEDEDE", // Error Fill
  errorText: "#B30000", // RM Red
  rmCash: "#015F2D", // RM Cash Green
  /** Form fields. */
  field: "#FFFFFF",
  fieldInk: "#333333", // Ink
  fieldHint: "#707070", // Muted
  /** Screen ground, and text and icons that sit straight on it, outside any panel. */
  ground: "#FFFFFF", // White
  onGround: "#333333", // Ink
  onGroundMuted: "#707070", // Muted
  onGroundAccent: "#B30000", // RM Red
};

// Values marked "RM Rides" are that app's on-dark colors; the storefront design
// system has no dark theme, so they are not system tokens.
const dark: typeof light = {
  text: "#FFFFFF",
  tint: "#B30000", // RM Red
  background: "#000000", // RM Rides panel black
  foreground: "#FFFFFF",
  card: "#000000",
  cardForeground: "#FFFFFF",
  primary: "#B30000", // RM Red
  primaryForeground: "#FFFFFF",
  secondary: "#3DD68C", // RM Rides success green
  secondaryForeground: "#242424",
  muted: "#333333", // RM Rides quiet controls and chips
  mutedForeground: "#999999", // Gray 999
  accent: "#333333",
  accentForeground: "#FFFFFF",
  destructive: "#B30000", // RM Red
  destructiveForeground: "#FFFFFF",
  border: "#BFB8A8", // RM Rides sand: box outlines and divider rules
  input: "#FFFFFF",
  accentText: "#FFFFFF", // RM Rides: accent text on black is white
  live: "#FFC629", // RM Rides timing yellow
  liveForeground: "#242424", // Charcoal
  success: "#3DD68C", // RM Rides success green
  errorFill: "#B30000", // RM Red
  errorText: "#FFFFFF",
  rmCash: "#3DD68C",
  field: "#FFFFFF", // RM Rides: fields stay white on black
  fieldInk: "#000000",
  fieldHint: "#707070", // Muted
  ground: "#BFB8A8", // RM Rides sand screen ground
  onGround: "#000000", // RM Rides: text on the sand ground is black
  onGroundMuted: "#000000", // RM Rides: secondary text on sand is black too
  onGroundAccent: "#8F0000", // Red Hover: holds 4.5:1 on sand
};

const colors = {
  light,
  dark,
  /** Smallest surface radius in the system (6 / 10 / 14 / 16). */
  radius: 6,
};

export default colors;
