import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { startChainedPoll } from "./chainedPoll";
import { canRefresh } from "./refreshGate";

async function settle(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

describe("a chained poll", () => {
  it("asks once at start and again a delay after each answer", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });

    try {
      let asked = 0;
      const stop = startChainedPoll(async () => void (asked += 1), 1000, () => true);

      await settle();
      assert.equal(asked, 1);

      mock.timers.tick(1000);
      await settle();
      assert.equal(asked, 2);

      stop();
    } finally {
      mock.timers.reset();
    }
  });

  it("starts no second ask while the first is unanswered", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });

    try {
      let asked = 0;
      const stop = startChainedPoll(() => new Promise<void>(() => void (asked += 1)), 1000, () => true);

      await settle();
      mock.timers.tick(5000);
      await settle();
      assert.equal(asked, 1);

      stop();
    } finally {
      mock.timers.reset();
    }
  });

  it("skips the ask while the page is hidden and goes on after", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });

    try {
      let asked = 0;
      let isVisible = false;
      const stop = startChainedPoll(async () => void (asked += 1), 1000, () => isVisible);

      await settle();
      assert.equal(asked, 0);

      isVisible = true;
      mock.timers.tick(1000);
      await settle();
      assert.equal(asked, 1);

      stop();
    } finally {
      mock.timers.reset();
    }
  });

  it("stops asking once stopped", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });

    try {
      let asked = 0;
      const stop = startChainedPoll(async () => void (asked += 1), 1000, () => true);

      await settle();
      stop();
      mock.timers.tick(5000);
      await settle();
      assert.equal(asked, 1);
    } finally {
      mock.timers.reset();
    }
  });
});

describe("the auto refresh gate", () => {
  it("refreshes only a visible page with no refresh pending", () => {
    assert.equal(canRefresh(true, false), true);
    assert.equal(canRefresh(false, false), false);
    assert.equal(canRefresh(true, true), false);
  });
});
