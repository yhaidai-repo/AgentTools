import type { Oklch } from "../models/Oklch";

type Rgb = [number, number, number];

const CHROMA_STEPS = 20;

/** A `#rrggbb` colour in OKLCH (lightness 0..1, chroma, hue in degrees). */
export function hexToOklch(hex: string): Oklch {
  const [l, a, b] = linearToOklab(hexToLinear(hex));
  const hue = (Math.atan2(b, a) * 180) / Math.PI;

  return { l, c: Math.hypot(a, b), h: (hue + 360) % 360 };
}

/** The colour as `#rrggbb`; a chroma the screen cannot show at that lightness and hue is reduced until it can. */
export function oklchToHex(color: Oklch): string {
  const chroma = largestChromaInGamut(color);

  return linearToHex(oklabToLinear(...oklabOf({ ...color, c: chroma })));
}

/** WCAG contrast ratio of two `#rrggbb` colours, 1..21. */
export function contrastRatio(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);

  return (lighter + 0.05) / (darker + 0.05);
}

/** Shortest way round the hue circle between two hues, 0..180 degrees. */
export function hueDistance(first: number, second: number): number {
  const apart = Math.abs(first - second) % 360;

  return apart > 180 ? 360 - apart : apart;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToLinear(hex);

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hexToLinear(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => srgbToLinear(channel / 255)) as Rgb;
}

function linearToHex(linear: Rgb): string {
  const channels = linear.map((channel) => Math.round(Math.min(Math.max(linearToSrgb(channel), 0), 1) * 255));

  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel: number): number {
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

function linearToOklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear(lightness: number, a: number, b: number): Rgb {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function oklabOf({ l, c, h }: Oklch): Rgb {
  const radians = (h * Math.PI) / 180;

  return [l, c * Math.cos(radians), c * Math.sin(radians)];
}

// Bisection on the chroma: what shows at a smaller chroma shows at every smaller one.
function largestChromaInGamut(color: Oklch): number {
  if (isInGamut(color)) {
    return color.c;
  }

  let [low, high] = [0, color.c];

  for (let step = 0; step < CHROMA_STEPS; step++) {
    const middle = (low + high) / 2;

    [low, high] = isInGamut({ ...color, c: middle }) ? [middle, high] : [low, middle];
  }

  return low;
}

function isInGamut(color: Oklch): boolean {
  return oklabToLinear(...oklabOf(color)).every((channel) => channel >= -0.0005 && channel <= 1.0005);
}
