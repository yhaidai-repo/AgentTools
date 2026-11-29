import type { Oklch } from "../models/Oklch";
import { hexToOklch, hueDistance, oklchToHex } from "./oklch";
import { SERIES_HEX } from "./seriesHex";

const SERIES_LOOKS: readonly Oklch[] = SERIES_HEX.map(hexToOklch);
const HUE_STEPS = 360;

// Built once per slot and kept: the colour of a slot depends only on the slots before it.
const extraHues: number[] = [];

// The agents past the palette's twelve hues each get a hue of their own (user decision 2026-11-29: they were all the same
// grey): the middle of the widest gap the palette and the earlier extra agents leave on the hue circle, at the lightness and
// chroma of a palette colour so it sits with them and reads on the dark theme. The same slot always gets the same colour.
export function extraAgentHex(extra: number): string {
  const { l, c } = SERIES_LOOKS[extra % SERIES_LOOKS.length];

  return oklchToHex({ l, c, h: extraHueOf(extra) });
}

function extraHueOf(extra: number): number {
  while (extraHues.length <= extra) {
    extraHues.push(widestGapHue([...SERIES_LOOKS.map((look) => look.h), ...extraHues]));
  }

  return extraHues[extra];
}

function widestGapHue(taken: number[]): number {
  const candidates = Array.from({ length: HUE_STEPS }, (_, step) => (step * 360) / HUE_STEPS);

  return candidates.reduce((best, hue) => (nearestGap(hue, taken) > nearestGap(best, taken) ? hue : best));
}

function nearestGap(hue: number, taken: number[]): number {
  return Math.min(...taken.map((other) => hueDistance(hue, other)));
}
