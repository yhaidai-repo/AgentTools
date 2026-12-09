import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SystemStatus } from "@/lib/systemStatus";
import { DeadLetterTile } from "./DeadLetterTile";

Object.assign(globalThis, { React });

const messaging = (deadLetters: number, deadLettersLast24h: number) => ({ deadLetters, deadLettersLast24h, incoming: 3, deadLetterKinds: [] }) as unknown as SystemStatus["messaging"];
const html = (value: SystemStatus["messaging"]) => renderToStaticMarkup(createElement(DeadLetterTile, { messaging: value }));

describe("DeadLetterTile", () => {
  it("shows the last 24 hours as the big number with the total small beside it", () => {
    const shown = html(messaging(40, 2));

    assert.match(shown, /class="tile-value">2<span class="tile-value-unit">40 in total<\/span>/);
    assert.match(shown, /in 24 h · 3 waiting/);
    assert.match(shown, /tone-warn/);
  });

  it("stays plain when only older dead letters are left", () => {
    assert.doesNotMatch(html(messaging(40, 0)), /tone-warn/);
  });
});
