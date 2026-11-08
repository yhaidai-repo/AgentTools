import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrefsStorage } from "@/models/PrefsStorage";
import { readCollapsed, readPaletteFolded, readViewport, writeCollapsed, writePaletteFolded, writeViewport } from "./workspacePrefs";

function memoryStorage(): PrefsStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();

  return { values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

const throwing: PrefsStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("the workspace's per-viewer preferences", () => {
  it("remember the collapsed pipelines and the viewport per vault", () => {
    const storage = memoryStorage();

    writeCollapsed("work", new Set(["FL-001", "FL-003"]), storage);
    writeViewport("work", { x: -40, y: 12.5, zoom: 0.6 }, storage);

    assert.deepEqual([...readCollapsed("work", storage)], ["FL-001", "FL-003"]);
    assert.deepEqual(readViewport("work", storage), { x: -40, y: 12.5, zoom: 0.6 });
    assert.deepEqual([...readCollapsed("home", storage)], []);
    assert.equal(readViewport("home", storage), null);
  });

  it("remember the folded agent panel for the viewer, whatever the vault", () => {
    const storage = memoryStorage();

    assert.equal(readPaletteFolded(storage), false);
    writePaletteFolded(true, storage);
    assert.equal(readPaletteFolded(storage), true);
    writePaletteFolded(false, storage);
    assert.equal(readPaletteFolded(storage), false);
    storage.setItem("powerloom-flow:palette-folded", "not json");
    assert.equal(readPaletteFolded(storage), false);
  });

  it("ignore what is stored but not usable", () => {
    const storage = memoryStorage();

    storage.setItem("powerloom-flow:work:collapsed", "not json");
    storage.setItem("powerloom-flow:work:viewport", JSON.stringify({ x: 1, y: "2", zoom: 1 }));

    assert.deepEqual([...readCollapsed("work", storage)], []);
    assert.equal(readViewport("work", storage), null);
    storage.setItem("powerloom-flow:work:collapsed", JSON.stringify(["FL-001", 7, null]));
    assert.deepEqual([...readCollapsed("work", storage)], ["FL-001"]);
  });

  it("work without storage and when the storage throws", () => {
    writeCollapsed("work", new Set(["FL-001"]), throwing);
    writeViewport("work", { x: 0, y: 0, zoom: 1 }, throwing);
    writeCollapsed("work", new Set(["FL-001"]), null);
    writePaletteFolded(true, throwing);

    assert.deepEqual([...readCollapsed("work", throwing)], []);
    assert.equal(readViewport("work", throwing), null);
    assert.deepEqual([...readCollapsed("work", null)], []);
    assert.equal(readViewport("work", null), null);
    assert.equal(readPaletteFolded(throwing), false);
  });
});
