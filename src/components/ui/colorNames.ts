/**
 * Words for colours, so colour swatches have names a screen reader can say ("Colour: red", not
 * "#b8232f"), and so a colour is never the only thing that tells two choices apart.
 */
const NAMED: Record<string, string> = {
  '#fbfbf8': 'white',
  '#ffffff': 'white',
  '#b8232f': 'red',
  '#2f56c8': 'blue',
  '#2f7a52': 'green',
  '#2a704b': 'green',
  '#f5b301': 'marigold',
  '#9c5a2b': 'brown',
  '#121a30': 'indigo',
  '#6b4fa0': 'purple',
  '#0e7490': 'teal',
  '#f4ead8': 'cream',
  '#d6402a': 'vermilion',
  '#101216': 'black',
};

const HUES: [number, string][] = [
  [15, 'red'],
  [40, 'orange'],
  [65, 'yellow'],
  [160, 'green'],
  [195, 'teal'],
  [255, 'blue'],
  [290, 'purple'],
  [335, 'pink'],
  [360, 'red'],
];

export function colorName(hex: string): string {
  const h = hex.toLowerCase();
  if (NAMED[h]) return NAMED[h];
  const m = /^#([0-9a-f]{6})$/.exec(h);
  if (!m) return 'custom colour';
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (sat < 0.12) return l > 0.9 ? 'white' : l < 0.12 ? 'black' : l > 0.6 ? 'light grey' : l < 0.35 ? 'dark grey' : 'grey';
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  const name = HUES.find(([lim]) => hue < lim)?.[1] ?? 'red';
  const tone = l > 0.72 ? 'light ' : l < 0.3 ? 'dark ' : '';
  return name === 'orange' && l < 0.4 ? 'brown' : tone + name;
}
