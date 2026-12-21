// Light follows the RMATV Atomic Design System. Dark follows the RM Rides app:
// charcoal panels on a black ground (RM Rides uses black panels on sand), white form fields, RM Red actions, white
// accent text. Token names in comments are design-system colors.
const light = {
  text: "#333333", // Ink
  tint: "#B30000", // RM Red
  background: "#FFFFFF", // White
  foreground: "#333333", // Ink
  card: "#F2F2F2", // Panel Gray: borderless light gray boxes on the white ground
  cardForeground: "#333333", // Ink
  /** Primary action fill, with white text. Use `accentText` for red text. */
  primary: "#B30000", // RM Red
  primaryForeground: "#FFFFFF",
  secondary: "#1A8409", // Checkout Green
  secondaryForeground: "#FFFFFF",
  muted: "#ECECEC", // Hairline: one step darker than the Panel Gray boxes it sits in
  mutedForeground: "#707070", // Muted
  accent: "#ECECEC", // Hairline
  accentForeground: "#333333", // Ink
  destructive: "#B30000", // RM Red
  destructiveForeground: "#FFFFFF",
  border: "#D1D1D1", // Divider: rule lines between rows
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
  field: "#ECECEC", // Hairline: fields have no outline, so they need a fill that shows on white
  fieldInk: "#333333", // Ink
  fieldHint: "#707070", // Muted
  /** Screen ground, and text and icons that sit straight on it, outside any panel. */
  ground: "#FFFFFF", // White
  onGround: "#333333", // Ink
  onGroundMuted: "#707070", // Muted
  onGroundAccent: "#B30000", // RM Red
  /** Header bands and the strip behind the status bar: black in both modes. */
  chrome: "#000000",
  /** Outlines are not drawn: boxes, pills and fields are told apart by fill alone. */
  outline: "transparent",
  chromeSub: "#333333", // Ink: the band behind a page title, under the black logo row
  onChrome: "#FFFFFF", // text and icons on a header band
  onChromeMuted: "#999999", // Gray 999
  onChromeAccent: "#FFFFFF", // accent text on black is white
  /** Outline of cards and boxes. */
  cardBorder: "#F2F2F2", // same as the card: boxes have no visible outline
};

// Values marked "RM Rides" are that app's on-dark colors; the storefront design
// system has no dark theme, so they are not system tokens.
const dark: typeof light = {
  text: "#FFFFFF",
  tint: "#B30000", // RM Red
  background: "#000000", // RM Rides panel black
  foreground: "#FFFFFF",
  card: "#242424", // Charcoal panels on the black ground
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
  border: "#4A4A4A", // Footer Rule: rule lines between rows
  input: "#FFFFFF",
  accentText: "#FFFFFF", // RM Rides: accent text on black is white
  live: "#FFC629", // RM Rides timing yellow
  liveForeground: "#242424", // Charcoal
  success: "#3DD68C", // RM Rides success green
  errorFill: "#B30000", // RM Red
  errorText: "#FFFFFF",
  rmCash: "#FFFFFF",
  field: "#FFFFFF", // RM Rides: fields stay white on black
  fieldInk: "#000000",
  fieldHint: "#707070", // Muted
  ground: "#000000", // black screen ground
  onGround: "#FFFFFF",
  onGroundMuted: "#999999", // Gray 999
  onGroundAccent: "#FFFFFF", // accent text on black is white
  chrome: "#000000", // header bands, status bar band and tab bar stay black
  outline: "transparent",
  chromeSub: "#333333", // Ink: the band behind a page title, under the black logo row
  onChrome: "#FFFFFF",
  onChromeMuted: "#999999", // Gray 999
  onChromeAccent: "#FFFFFF",
  cardBorder: "#242424", // same as the card: charcoal boxes have no visible outline on black
};

const colors = {
  light,
  dark,
  /** Smallest surface radius in the system (6 / 10 / 14 / 16). */
  radius: 6,
};

export default colors;
