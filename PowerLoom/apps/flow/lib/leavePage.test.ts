import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leavesPage } from "./leavePage";

const here = "http://127.0.0.1:3170/?flow=FL-001";
const link = (href: string, target: string | null = null, download = false) => ({ href, target, download });

describe("leavesPage", () => {
  it("is true for another page of the app or another site", () => {
    assert.equal(leavesPage(link("http://127.0.0.1:3170/executions"), here), true);
    assert.equal(leavesPage(link("http://127.0.0.1:3170/?flow=FL-002"), here), true);
    assert.equal(leavesPage(link("http://127.0.0.1:3150/tasks"), here), true);
  });

  it("is false for the page itself, a #hash on it, a new tab and a download", () => {
    assert.equal(leavesPage(link("http://127.0.0.1:3170/?flow=FL-001"), here), false);
    assert.equal(leavesPage(link("http://127.0.0.1:3170/?flow=FL-001#top"), here), false);
    assert.equal(leavesPage(link("http://127.0.0.1:3170/executions", "_blank"), here), false);
    assert.equal(leavesPage(link("http://127.0.0.1:3170/file.csv", null, true), here), false);
  });
});
