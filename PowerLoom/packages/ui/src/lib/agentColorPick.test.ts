import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NEUTRAL_HEX, PAGE_BACKGROUND_HEX, SERIES_HEX, agentHexOf, colorsOfOthers, isHardToRead, randomAgentColor } from "./agentColorPick";
import { agentColorOf } from "./agentColors";
import { contrastRatio, hexToOklch, hueDistance, oklchToHex } from "./oklch";

const HEX = /^#[0-9a-f]{6}$/;

// A seeded random source, so a run is repeatable.
function seeded(seed: number): () => number {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function cssToken(file: string, name: string): string {
  const css = readFileSync(new URL(file, import.meta.url), "utf8");

  return new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();
}

describe("the palette the picker offers", () => {
  it("is the twelve --series tokens of both apps", () => {
    const files = ["../app-base.css", "../../../../apps/web/app/globals.css"];

    files.forEach((file) => assert.deepEqual(SERIES_HEX.map((_, index) => cssToken(file, `--series-${index + 1}`)), [...SERIES_HEX]));
  });

  it("keeps the neutral grey equal to --muted in both apps", () => {
    ["../app-base.css", "../../../../apps/web/app/globals.css"].forEach((file) => assert.equal(cssToken(file, "--muted"), NEUTRAL_HEX));
  });

  it("is checked against the page background the dark theme sets", () => {
    assert.equal(cssToken("../app-base.css", "--bg"), PAGE_BACKGROUND_HEX);
  });

  it("is readable on the dark theme", () => {
    assert.deepEqual(SERIES_HEX.filter(isHardToRead), []);
  });
});

describe("isHardToRead", () => {
  it("flags a colour below 3:1 against the page and lets a lighter one through", () => {
    assert.equal(isHardToRead("#1a1a2e"), true);
    assert.equal(isHardToRead("#1e40af"), true);
    assert.equal(isHardToRead("#7dd3fc"), false);
  });
});

describe("OKLCH", () => {
  it("brings a colour back as it was", () => {
    SERIES_HEX.forEach((hex) => assert.equal(oklchToHex(hexToOklch(hex)), hex));
  });

  it("reduces a chroma the screen cannot show instead of clipping a channel", () => {
    const shown = oklchToHex({ l: 0.9, c: 0.4, h: 265 });

    assert.match(shown, HEX);
    assert.ok(Math.abs(hexToOklch(shown).h - 265) < 6);
  });

  it("measures the hue circle the short way round", () => {
    assert.equal(hueDistance(350, 10), 20);
    assert.equal(hueDistance(10, 350), 20);
    assert.equal(hueDistance(90, 270), 180);
  });
});

describe("randomAgentColor", () => {
  it("is a #rrggbb colour with the lightness and chroma of a palette hue", () => {
    const looks = SERIES_HEX.map(hexToOklch);

    for (let seed = 1; seed <= 50; seed++) {
      const made = hexToOklch(randomAgentColor([], seeded(seed)));

      assert.ok(looks.some((look) => Math.abs(look.l - made.l) < 0.02), `lightness ${made.l} of seed ${seed}`);
      assert.ok(looks.some((look) => made.c <= look.c + 0.01), `chroma ${made.c} of seed ${seed}`);
    }
  });

  it("always reads on the dark theme", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const color = randomAgentColor([], seeded(seed));

      assert.match(color, HEX);
      assert.ok(contrastRatio(color, PAGE_BACKGROUND_HEX) >= 3, `${color} of seed ${seed}`);
    }
  });

  it("keeps its hue at least 24 degrees from the other agents' hues", () => {
    const taken = ["#3b82f6", "#fb923c", "#22c55e", "#f472b6"];
    const hues = taken.map((hex) => hexToOklch(hex).h);

    for (let seed = 1; seed <= 200; seed++) {
      const hue = hexToOklch(randomAgentColor(taken, seeded(seed))).h;

      assert.ok(Math.min(...hues.map((other) => hueDistance(hue, other))) >= 22, `hue ${hue} of seed ${seed}`);
    }
  });

  it("takes the farthest hue it can find when the circle has no room left", () => {
    const evenly = Array.from({ length: 12 }, (_, step) => oklchToHex({ l: 0.7, c: 0.12, h: step * 30 }));
    const hues = evenly.map((hex) => hexToOklch(hex).h);
    const gaps = Array.from({ length: 100 }, (_, seed) => Math.min(...hues.map((other) => hueDistance(hexToOklch(randomAgentColor(evenly, seeded(seed + 1))).h, other))));

    assert.ok(gaps.every((gap) => gap >= 6), `smallest gap ${Math.min(...gaps)}`);
  });

  it("ignores grey agents, whose hue means nothing", () => {
    const withGrey = randomAgentColor(["#808080", "#b0b6c3"], seeded(7));

    assert.equal(withGrey, randomAgentColor([], seeded(7)));
  });

  it("differs from one draw to the next", () => {
    const draws = new Set(Array.from({ length: 20 }, (_, seed) => randomAgentColor([], seeded(seed + 1))));

    assert.ok(draws.size > 15);
  });
});

describe("the hexes of the agents", () => {
  const agents = [{ id: "a" }, { id: "b", color: "#010203" }, { id: "c" }];

  it("are the chosen colour, else the palette hue of the slot", () => {
    assert.equal(agentHexOf(agents, "a"), SERIES_HEX[0]);
    assert.equal(agentHexOf(agents, "b"), "#010203");
    assert.equal(agentHexOf(agents, "c"), SERIES_HEX[2]);
  });

  it("leave out the agent itself and keep the agents past the palette, each in its own hue", () => {
    const many = Array.from({ length: 14 }, (_, index) => ({ id: `agent-${index}` }));

    assert.deepEqual(colorsOfOthers(agents, "b"), [SERIES_HEX[0], SERIES_HEX[2]]);
    assert.equal(colorsOfOthers(many, "agent-0").length, 13);
    assert.equal(agentHexOf(many, "agent-12"), agentColorOf(many, "agent-12"));
  });
});
