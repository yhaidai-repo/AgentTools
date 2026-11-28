import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomClient } from "@powerloom/client";
import { loadLinkJob, loadMail, loadSenders, loadTrusted } from "./mailSettings";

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

describe("the Sync page's link job", () => {
  it("reads the vault's link job, and null while PowerLoom can't answer", async () => {
    const asked: unknown[] = [];
    const job = { mailboxId: "mbx-1", subjects: ["Sprint Planning"] };
    const answering = { GET: async (url: string, options: unknown) => (asked.push([url, options]), { data: job }) } as unknown as PowerLoomClient;
    const down = { GET: async () => { throw new TypeError("fetch failed"); } } as unknown as PowerLoomClient;

    assert.deepEqual(await loadLinkJob("work", answering), job);
    assert.deepEqual(asked, [["/api/vaults/{vault}/mail/link-job", { params: { path: { vault: "work" } } }]]);
    assert.equal(await loadLinkJob("work", down), null);
  });
});

describe("the whole PowerLoom's mail settings", () => {
  it("reads the trusted addresses and the senders, and null while PowerLoom can't answer", async () => {
    const trusted = { addresses: ["a@x.com"], reportAddress: null };
    const senders = { default: null, needsChoice: false, senders: [] };
    const answering = { GET: async (url: string) => ({ data: url === "/api/mail/trusted" ? trusted : senders }) } as unknown as PowerLoomClient;
    const down = { GET: async () => { throw new TypeError("fetch failed"); } } as unknown as PowerLoomClient;

    assert.deepEqual([await loadTrusted(answering), await loadSenders(answering)], [trusted, senders]);
    assert.deepEqual([await loadTrusted(down), await loadSenders(down)], [null, null]);
  });
});
