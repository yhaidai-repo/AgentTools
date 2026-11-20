import assert from "node:assert/strict";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { rawPowerLoomWritesIn, scanRawPowerLoomCalls } from "./scanRawPowerLoomCalls";

const REPOSITORY_ROOT = resolve(import.meta.dirname, "../../../../../..");

// The API refuses writes without the service token: every non-GET raw call to PowerLoom's API must go through withServiceToken (or
// createPowerLoomClient, callPowerLoom, postPowerLoom, which do). No other service's call needed an exception when this was written.
describe("raw writes to PowerLoom's API", () => {
  it("carry the service token", () => {
    assert.deepEqual(scanRawPowerLoomCalls(REPOSITORY_ROOT), [], "wrap the fetcher with withServiceToken from @powerloom/client, or use createPowerLoomClient");
  });
});

describe("the scan of one source", () => {
  it("flags a raw DELETE in a file that also has a wrapped call", () => {
    const source = `
      const ok = await withServiceToken(fetcher)(\`\${powerloomUrl}/api/a\`, { method: "POST" });
      const bad = await fetch(\`\${powerloomUrl}/api/b\`, { method: "DELETE" });`;

    assert.equal(rawPowerLoomWritesIn(source).length, 1);
  });

  it("flags the runner's callback when it loses the wrapper (this.baseUrl, not powerloomUrl)", () => {
    const wrapped = "const response = await withServiceToken()(`${this.baseUrl}/api/agent-runs/${id}/completed`, { method: \"POST\" });";
    const raw = "const response = await fetch(`${this.baseUrl}/api/agent-runs/${id}/completed`, { method: \"POST\", headers: {} });";

    assert.equal(rawPowerLoomWritesIn(wrapped).length, 0);
    assert.equal(rawPowerLoomWritesIn(raw).length, 1);
  });

  it("flags a fetcher parameter and a shorthand method, and a call to a plain /api/ path", () => {
    assert.equal(rawPowerLoomWritesIn("fetcher(`${url}/api/x`, { method, body })").length, 1);
    assert.equal(rawPowerLoomWritesIn("env.options.fetcher(`${baseUrl}${path}`, { method: 'PUT' })").length, 1);
  });

  it("leaves reads, calls without a PowerLoom target and other objects' fetch methods alone", () => {
    assert.equal(rawPowerLoomWritesIn("fetch(`${powerloomUrl}/api/x`, { method: \"GET\" })").length, 0);
    assert.equal(rawPowerLoomWritesIn("fetch(`${powerloomUrl}/api/x`)").length, 0);
    assert.equal(rawPowerLoomWritesIn("fetch('https://example.org/data', { method: 'POST' })").length, 0);
    assert.equal(rawPowerLoomWritesIn("attachments.fetch(`${baseUrl}/api/x`, { method: 'POST' })").length, 0);
  });
});
