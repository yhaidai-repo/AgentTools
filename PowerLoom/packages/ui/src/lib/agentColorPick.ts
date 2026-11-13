import type { AgentColorSource } from "../models/AgentColorSource";
import { agentSlotOf, chosenColorOf } from "./agentColors";
import type { Oklch } from "../models/Oklch";
import { contrastRatio, hexToOklch, hueDistance, oklchToHex } from "./oklch";

// --series-1 … --series-12 as written in app-base.css and web's globals.css (a test keeps them equal): the presets of the
// picker, and the lightness and chroma Random takes.
export const SERIES_HEX = ["#3b82f6", "#fb923c", "#22c55e", "#f472b6", "#fde047", "#a78bfa", "#67e8f9", "#14b8a6", "#bef264", "#c026d3", "#818cf8", "#d4a373"] as const;

// --muted: how an agent past the palette is drawn while no colour is chosen (a test keeps it equal to the token).
export const NEUTRAL_HEX = "#b0b6c3";

// --bg of the dark theme: what a colour has to be read against.
export const PAGE_BACKGROUND_HEX = "#07080b";

// Below this contrast against the page a colour is flagged as hard to read (about WCAG's 3:1 for large text and graphics).
export const MIN_READABLE_CONTRAST = 3;

// A new colour keeps at least this far from every other agent's hue when the circle has room for it.
const MIN_HUE_GAP = 24;
const HUE_TRIES = 40;
// A chroma below this is a grey: its hue means nothing, so it keeps no other colour away.
const GREY_CHROMA = 0.02;

const SERIES_LOOKS: readonly Oklch[] = SERIES_HEX.map(hexToOklch);

export function isHardToRead(hex: string): boolean {
  return contrastRatio(hex, PAGE_BACKGROUND_HEX) < MIN_READABLE_CONTRAST;
}

/** The `#rrggbb` an agent is drawn in: the chosen one, else its slot's palette hue; null past the palette (drawn grey). */
export function agentHexOf(agents: readonly AgentColorSource[], agentId: string): string | null {
  return chosenColorOf(agents, agentId) ?? SERIES_HEX[agentSlotOf(agents, agentId)] ?? null;
}

/** The hexes the other agents are drawn in, for Random to keep its hue away from. */
export function colorsOfOthers(agents: readonly AgentColorSource[], agentId: string): string[] {
  return agents.filter((agent) => agent.id !== agentId).flatMap((agent) => agentHexOf(agents, agent.id) ?? []);
}

/**
 * A new colour in OKLCH: the lightness and chroma of one of the palette hues, so it sits with them and reads on the dark
 * theme, at a random hue that keeps away from the hues in `taken` (`#rrggbb`). A crowded circle gets the farthest hue found.
 */
export function randomAgentColor(taken: readonly string[], random: () => number = Math.random): string {
  const { l, c } = SERIES_LOOKS[Math.floor(random() * SERIES_LOOKS.length)];

  return oklchToHex({ l, c, h: hueAwayFrom(huesOf(taken), random) });
}

function hueAwayFrom(taken: number[], random: () => number): number {
  const candidates = Array.from({ length: HUE_TRIES }, () => random() * 360);

  return candidates.find((hue) => nearestGap(hue, taken) >= MIN_HUE_GAP) ?? farthest(candidates, taken);
}

function farthest(candidates: number[], taken: number[]): number {
  return candidates.reduce((best, hue) => (nearestGap(hue, taken) > nearestGap(best, taken) ? hue : best));
}

function nearestGap(hue: number, taken: number[]): number {
  return Math.min(Infinity, ...taken.map((other) => hueDistance(hue, other)));
}

function huesOf(hexes: readonly string[]): number[] {
  return hexes.map(hexToOklch).filter((color) => color.c >= GREY_CHROMA).map((color) => color.h);
}
