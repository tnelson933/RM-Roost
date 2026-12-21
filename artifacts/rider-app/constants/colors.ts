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
  mutedForeground: "#666666", // a shade under Muted #707070, so it passes 4.5:1 on the gray fills too
  accent: "#ECECEC", // Hairline
  accentForeground: "#333333", // Ink
  destructive: "#B30000", // RM Red
  destructiveForeground: "#FFFFFF",
  border: "#D1D1D1", // Divider: rule lines between rows
  input: "#999999", // Gray 999 (field borders)
  /** Accent-colored text and icons. */
  accentText: "#242424", // Charcoal: accent text and icons are dark, not red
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
  fieldHint: "#666666",
  /** Screen ground, and text and icons that sit straight on it, outside any panel. */
  ground: "#FFFFFF", // White
  onGround: "#333333", // Ink
  onGroundMuted: "#454545", // darker than Muted: it sits on the photo, not on white
  onGroundAccent: "#242424", // Charcoal
  /** The logo row, inner-screen header bars and the strip behind the status bar. */
  chrome: "#FFFFFF", // White
  outline: "transparent",
  onChrome: "#242424", // Charcoal: logo and header text
  onChromeMuted: "#707070", // Muted
  onChromeAccent: "#242424", // Charcoal
  /** Outline of cards and boxes. */
  /** Glass boxes, on pages that have the photo behind them. */
  cardOverlay: "#FFFFFF", // solid white, lifted off the pale photo by a drop shadow
  /** Small label chips inside a box, such as race classes. */
  /** Stat boxes and unselected filter buttons that sit directly on the photo. */
  /** First and second place text. Light mode darkens them to pass 4.5:1 on white. */
  podiumGold: "#8A5A00",
  podiumSilver: "#5F6B7A",
  control: "#333333", // Ink
  /** A `control`-style box that sits inside a card instead of on the photo. */
  controlInset: "#333333",
  onControl: "#FFFFFF",
  /** Icons and text on a solid RM Red mark (icon boxes, badges, chips). */
  onMark: "#FFFFFF",
  onControlMuted: "#D1D1D1",
  chip: "#ECECEC",
  /** A chip or icon box one step stronger than `chip`, for the lead item in a row. */
  chipStrong: "#D7D7D7",
  onChip: "#666666",
  cardBorder: "#F2F2F2", // same as the card: boxes have no visible outline
  // Tokens the developers' screens use (from main). `primaryText` is our `accentText`.
  primaryText: "#242424", // Charcoal: accent text and icons are dark, not red
  successTint: "#dcfce7",
  warning: "#d97706",
  warningTint: "#fef3c7",
  dangerTint: "#fee2e2",
  primaryTint: "#ECECEC", // Hairline: a neutral quiet fill, not pink
  /** Charts: the rider's own line, the rest of the field, their best, a teammate. */
  chartYou: "#242424",
  chartField: "#A3A3A0",
  chartBest: "#B8860B",
  chartTeammate: "#2F6FD6",
  chartArea: "rgba(179,0,0,0.14)",
  chartGrid: "#E4E4E2",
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
  mutedForeground: "#D1D1D1", // a shade under white, so secondary text stays readable on glass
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
  onGroundMuted: "#D1D1D1", // a shade under white, so secondary text stays readable on glass
  onGroundAccent: "#FFFFFF", // accent text on black is white
  chrome: "#000000", // header bands, status bar band and tab bar stay black
  outline: "transparent",
  onChrome: "#FFFFFF",
  onChromeMuted: "#D1D1D1", // a shade under white, so secondary text stays readable on glass
  onChromeAccent: "#FFFFFF",
  cardOverlay: "rgba(255,255,255,0.10)", // frosted glass: a faint white film the dirt shows through
  podiumGold: "#f59e0b",
  podiumSilver: "#94a3b8",
  control: "#333333",
  controlInset: "rgba(0,0,0,0.45)", // darker than the frosted card it sits in
  onControl: "#FFFFFF",
  /** Icons and text on a solid RM Red mark (icon boxes, badges, chips). */
  onMark: "#FFFFFF",
  onControlMuted: "#D1D1D1",
  chip: "#000000", // black, so the label stands out on glass
  chipStrong: "#000000",
  onChip: "#FFFFFF",
  cardBorder: "#242424", // same as the card: charcoal boxes have no visible outline on black
  primaryText: "#FFFFFF",
  successTint: "rgba(34,197,94,0.15)",
  warning: "#f59e0b",
  warningTint: "rgba(245,158,11,0.15)",
  dangerTint: "rgba(239,68,68,0.15)",
  primaryTint: "rgba(179,0,0,0.22)",
  chartYou: "#FFFFFF",
  chartField: "#7A7A7A",
  chartBest: "#F5B700",
  chartTeammate: "#7FB2FF",
  chartArea: "rgba(179,0,0,0.35)",
  chartGrid: "#3A3A3A",
};

const colors = {
  light,
  dark,
  /** Smallest surface radius in the system (6 / 10 / 14 / 16). */
  radius: 6,
};

export default colors;
