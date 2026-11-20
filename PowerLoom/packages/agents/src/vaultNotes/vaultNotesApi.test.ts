import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, mock } from "node:test";
import { docsVaultOf } from "../deps/docsVaultOf";
import { deleteDraftVia, trashNoteVia, writeNoteVia } from "./vaultNotesApi";

interface Call {
  path: string;
  body: Record<string, unknown>;
}

function fakeNotesApi(answer: { changed?: boolean; refusal?: { status: number; detail: string } } = {}) {
  const calls: Call[] = [];
  const fetcher = (async (input: Request | string | URL) => {
    const request = input as Request;

    calls.push({ path: new URL(request.url).pathname, body: (await request.json()) as Record<string, unknown> });

    return answer.refusal
      ? new Response(JSON.stringify({ status: answer.refusal.status, detail: answer.refusal.detail }), { status: answer.refusal.status, headers: { "content-type": "application/problem+json" } })
      : new Response(JSON.stringify({ changed: answer.changed ?? true }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  return { calls, fetcher };
}

describe("the note endpoints as the runner calls them", () => {
  it("write sends the vault, the path and the whole text, and says whether the vault changed", async () => {
    const api = fakeNotesApi({ changed: false });

    const changed = await writeNoteVia("http://powerloom:8080", "docs", "shop/orders.md", "# Orders\n", false, api.fetcher);

    assert.equal(changed, false);
    assert.deepEqual(api.calls, [{ path: "/api/vaults/docs/notes/write", body: { path: "shop/orders.md", content: "# Orders\n", createOnly: false } }]);
  });

  it("create sends createOnly", async () => {
    const api = fakeNotesApi();

    await writeNoteVia("http://powerloom:8080", "docs", ".sql-snapshots/shop/x/01.sql", "CREATE", true, api.fetcher);

    assert.equal(api.calls[0].body.createOnly, true);
  });

  it("trash and delete send the path", async () => {
    const api = fakeNotesApi();

    await trashNoteVia("http://powerloom:8080", "docs", "shop/old.md", api.fetcher);
    await deleteDraftVia("http://powerloom:8080", "docs", "draft/DT-1.md", api.fetcher);

    assert.deepEqual(api.calls, [
      { path: "/api/vaults/docs/notes/trash", body: { path: "shop/old.md" } },
      { path: "/api/vaults/docs/notes/delete-draft", body: { path: "draft/DT-1.md" } },
    ]);
  });

  it("a refusal fails the call with PowerLoom's reason", async () => {
    const api = fakeNotesApi({ refusal: { status: 400, detail: "not a path inside the vault: ../x.md" } });

    await assert.rejects(() => writeNoteVia("http://powerloom:8080", "docs", "../x.md", "x", false, api.fetcher), /refused to write docs\/\.\.\/x\.md.*not a path inside the vault/);
  });
});

describe("a vault for the runner", () => {
  async function inFolder(work: (root: string) => Promise<void>): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), "docs-vault-"));

    try {
      await mkdir(join(folder, "shop"), { recursive: true });
      await writeFile(join(folder, "shop", "orders.md"), "on disk", "utf8");
      await work(folder);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  it("reads from its folder, null for a missing note, and refuses a path outside it", async () => {
    await inFolder(async (root) => {
      const vault = docsVaultOf(root, "docs", "http://powerloom:8080");

      assert.equal(await vault.readNote("shop/orders.md"), "on disk");
      assert.equal(await vault.readNote("shop/none.md"), null);
      await assert.rejects(() => vault.readNote("../outside.md"), /outside the Vault folder/);
    });
  });

  it("changes notes through PowerLoom only, and leaves the files alone", async () => {
    const api = fakeNotesApi();
    const fetchMock = mock.method(globalThis, "fetch", api.fetcher);

    try {
      await inFolder(async (root) => {
        const vault = docsVaultOf(root, "docs", "http://powerloom:8080");

        await vault.writeNote("shop/orders.md", "new text");
        await vault.createNote("shop/new.md", "created");
        await vault.trashNote("shop/orders.md");
        await vault.deleteDraft("draft/DT-1.md");

        assert.equal(await vault.readNote("shop/orders.md"), "on disk");
      });
    } finally {
      fetchMock.mock.restore();
    }

    assert.deepEqual(api.calls.map((call) => call.path), ["/api/vaults/docs/notes/write", "/api/vaults/docs/notes/write", "/api/vaults/docs/notes/trash", "/api/vaults/docs/notes/delete-draft"]);
  });
});
