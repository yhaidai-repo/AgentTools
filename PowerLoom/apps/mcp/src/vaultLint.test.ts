import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { AzureUserLogin } from "@powerloom/azure";
import type { ChatSessions } from "./ChatSessions";
import { McpHttpServer } from "./McpHttpServer";

const VAULT = "notes";

// The lint route over HTTP, on a throwaway vaults root with one vault.
async function lintServer(t: TestContext) {
  const vaultsRoot = await mkdtemp(join(tmpdir(), "mcp-lint-"));
  const http = new McpHttpServer({ token: "test", sessions: {} as ChatSessions, azureLogin: {} as AzureUserLogin, azureTokenSecret: "test-only", vaults: async () => [VAULT], vaultsRoot });
  const server = (http as unknown as { server: Server }).server;

  await mkdir(join(vaultsRoot, VAULT));
  await writeFile(join(vaultsRoot, VAULT, "POWERLOOM.md"), "# PowerLoom tools\n");
  http.listen(0);
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await http.close();
    await rm(vaultsRoot, { recursive: true, force: true });
  });

  const address = server.address();

  assert.ok(address && typeof address !== "string");

  return async (body: object, headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/vault/lint`, {
      method: "POST",
      headers: { authorization: "Bearer test", "x-powerloom-vault": VAULT, "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

    return { status: response.status, body: (await response.json()) as { files?: { path: string; issues: { severity: string }[] }[]; error?: string } };
  };
}

describe("POST /vault/lint", () => {
  it("returns the errors the content adds", async (t) => {
    const lint = await lintServer(t);

    const answer = await lint({ path: "shop/new.md", content: "See [[gone]]." });

    assert.equal(answer.status, 200);
    assert.ok(answer.body.files?.some((file) => file.path === "shop/new.md" && file.issues.some((issue) => issue.severity === "error")));
  });

  it("refuses a path outside the vault", async (t) => {
    const lint = await lintServer(t);

    const answer = await lint({ path: "../outside.md", content: "x" });

    assert.equal(answer.status, 400);
    assert.match(answer.body.error!, /outside the vault/);
  });

  it("needs the token, a known vault and a path with content", async (t) => {
    const lint = await lintServer(t);
    const written = { path: "a.md", content: "x" };

    assert.equal((await lint(written, { authorization: "Bearer other" })).status, 401);
    assert.equal((await lint(written, { "x-powerloom-vault": "other" })).status, 400);
    assert.equal((await lint(written, { "x-powerloom-vault": "" })).status, 400);
    assert.equal((await lint({ path: "a.md" })).status, 400);
  });
});
