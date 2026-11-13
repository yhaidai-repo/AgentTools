import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomClient } from "@powerloom/client";
import { loadMail } from "./mailSettings";

describe("Integrations → Mail's data", () => {
  it("reads the vault's mail summary, and null while PowerLoom can't answer", async () => {
    const asked: unknown[] = [];
    const summary = { oAuth: { googleClientId: "g", hasGoogleSecret: true, microsoftClientId: "", hasMicrosoftSecret: false, microsoftTenant: "common" }, mailboxes: [], redirectUri: "http://127.0.0.1:8080/api/mail/oauth/callback" };
    const answering = { GET: async (url: string, options: unknown) => (asked.push([url, options]), { data: summary }) } as unknown as PowerLoomClient;
    const down = { GET: async () => ({ error: undefined }) } as unknown as PowerLoomClient;

    assert.deepEqual(await loadMail("work", answering), summary);
    assert.deepEqual(asked, [["/api/vaults/{vault}/mail", { params: { path: { vault: "work" } } }]]);
    assert.equal(await loadMail("work", down), null);
    assert.equal(await loadMail("work", { GET: async () => { throw new TypeError("fetch failed"); } } as unknown as PowerLoomClient), null);
  });
});
