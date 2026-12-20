/**
 * Colours for the 3D scenes and SVG drawings, which can't read CSS variables.
 * These mirror the tokens in src/index.css (@theme and :root[data-theme="dark"]) — change both together.
 */
export const theme = {
  viewer: '#cfd4c8',
  canvas: '#eceee7',
  surface: '#f6f7f2',
  ink: '#121a30',
  inkMuted: '#4a5267',
  inkFaint: '#5f6679',
  line: '#d4d8cd',
  lineStrong: '#b5bbae',
  paper: '#f6f7f2',
  band: '#121a30',
  bandInk: '#f6f7f2',
  accent: '#f5b301',
  valley: '#2f56c8',
  mountain: '#d6402a',
  paperEdge: '#121a30',
  /** Default paper when a file doesn't give colours: white front, marigold back. */
  paperFront: '#fbfbf8',
  paperBack: '#f5b301',
  /** High-contrast paper (Help → Display): near-black coloured side, white other side; 18:1, and still 3:1 or more against both crease colours. */
  contrastPaperFront: '#101216',
  /** Mid-slate crease colour visible on both near-black and white paper (Learn high-contrast mode). */
  creaseOnContrast: '#7f8799',
  /** Hemisphere light: white sky, cool paper-coloured bounce from below. */
  lightSky: '#ffffff',
  lightGround: '#cfd4c8',
} as const;

export const DARK_THEME = {
  viewer: '#38445e',
  canvas: '#111829',
  surface: '#182136',
  ink: '#eef0ea',
  inkMuted: '#b2bacd',
  inkFaint: '#8e98b0',
  line: '#28334e',
  lineStrong: '#3b496b',
  paper: '#f6f7f2',
  band: '#0b101d',
  bandInk: '#f0f2ec',
  accent: '#f5b301',
  valley: '#6c96ff',
  mountain: '#ff7059',
  paperEdge: '#e6e9e1',
  paperFront: '#fbfbf8',
  paperBack: '#f5b301',
  contrastPaperFront: '#101216',
  creaseOnContrast: '#7f8799',
  lightSky: '#ffffff',
  lightGround: '#4a5670',
} as const;

export type ThemeColors = { [K in keyof typeof theme]: string };

/** The same colours as 0–1 RGB triples, for vertex-colour buffers. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** True when a #rrggbb colour has low relative luminance (< 0.22), so dark ink lines won't read on it. */
export function isDarkColor(hex: string): boolean {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return false;
  const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.22;
}
