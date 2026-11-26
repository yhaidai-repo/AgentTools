import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { mcpState } from "./mcpHealth";

const originalUrl = process.env.MCP_URL;

afterEach(() => {
  mock.restoreAll();

  if (originalUrl === undefined) {
    delete process.env.MCP_URL;
  } else {
    process.env.MCP_URL = originalUrl;
  }
});

describe("the MCP server's state", () => {
  // The installer sets MCP_URL empty when the MCP server isn't installed: it isn't asked, and isn't a failure.
  it("is not installed when MCP_URL is empty, without asking the server", async () => {
    process.env.MCP_URL = "";

    const fetchMock = mock.method(globalThis, "fetch", async () => new Response("ok"));

    assert.equal(await mcpState(), "not installed");
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it("answers when the installed server's health check does", async () => {
    process.env.MCP_URL = "http://127.0.0.1:3110/mcp";
    mock.method(globalThis, "fetch", async () => new Response("ok"));

    assert.equal(await mcpState(), "answers");
  });

  it("gives no answer when the installed server can't be reached", async () => {
    delete process.env.MCP_URL;
    mock.method(globalThis, "fetch", async () => {
      throw new TypeError("fetch failed");
    });

    assert.equal(await mcpState(), "no answer");
  });
});
