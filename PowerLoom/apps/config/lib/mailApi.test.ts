import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomClient } from "@powerloom/client";
import { disconnectMailbox, linkJobBody, mailOAuthBody, mailboxBody, saveDefaultSender, saveLinkJob, saveMailOAuth, saveMailbox, saveTrusted, sendTestMail, testMailbox } from "./mailApi";
import { senderValue } from "./mailSender";

interface Call {
  method: string;
  url: string;
  options: { params?: { path?: Record<string, string> }; body?: any };
}

// A PowerLoom that records each call and answers with what the test gives for it.
function answering(calls: Call[], answer: { data?: any; error?: any; status?: number }): PowerLoomClient {
  const respond = (method: string) => async (url: string, options: Call["options"]) => {
    calls.push({ method, url, options });

    return { data: answer.data, error: answer.error, response: new Response(null, { status: answer.status ?? 200 }) };
  };

  return { GET: respond("GET"), PUT: respond("PUT"), POST: respond("POST"), DELETE: respond("DELETE") } as unknown as PowerLoomClient;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();

  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }

  return data;
}

describe("the OAuth apps form", () => {
  it("sends the ids and the tenant, and a secret left empty as null so PowerLoom keeps the saved one", () => {
    const body = mailOAuthBody(form({ googleClientId: " g-id ", googleClientSecret: "", microsoftClientId: "m-id", microsoftClientSecret: " m-secret ", microsoftTenant: "" }));

    assert.deepEqual(body, { googleClientId: "g-id", googleClientSecret: null, microsoftClientId: "m-id", microsoftClientSecret: "m-secret", microsoftTenant: null });
  });

  it("saves for the vault and says so, or shows PowerLoom's refusal", async () => {
    const calls: Call[] = [];
    const saved = await saveMailOAuth("work", form({ googleClientId: "g" }), answering(calls, { data: {} }));
    const refused = await saveMailOAuth("work", form({}), answering([], { error: { detail: "Nope." }, status: 400 }));

    assert.deepEqual([calls[0].method, calls[0].url, calls[0].options.params?.path], ["PUT", "/api/vaults/{vault}/mail/oauth", { vault: "work" }]);
    assert.deepEqual(saved, { ok: true, message: "Saved. Gmail and Microsoft 365 mailboxes sign in with these apps." });
    assert.deepEqual(refused, { ok: false, message: "Nope." });
  });
});

describe("the mailbox form", () => {
  it("reads an IMAP mailbox: the port defaults to 993, TLS is the ticked box, an empty password stays null", () => {
    const body = mailboxBody(form({ name: " Work ", kind: "imap", folder: "INBOX.Orders", imapHost: "imap.example.com", imapPort: "", imapUser: "pat", imapPassword: "", dmarcAuthservId: "mx.example.com", smtpHost: " smtp.example.com ", smtpPort: "", smtpSecurity: "starttls", imapSsl: "on" }));

    assert.deepEqual(body, { id: null, name: "Work", kind: "imap", enabled: true, folder: "INBOX.Orders", imapHost: "imap.example.com", imapPort: 993, imapSsl: true, imapUser: "pat", imapPassword: null, dmarcAuthservId: "mx.example.com", smtpHost: "smtp.example.com", smtpPort: 465, smtpSecurity: "starttls" });
  });

  it("keeps a mailbox's id and its off switch, and an unticked TLS box means STARTTLS", () => {
    const body = mailboxBody(form({ id: "mbx-1", name: "Work", kind: "imap", enabled: "false", imapPort: "143", imapPassword: "app-password" }));

    assert.deepEqual([body.id, body.enabled, body.imapPort, body.imapSsl, body.imapPassword], ["mbx-1", false, 143, false, "app-password"]);
  });

  it("tells a Gmail or Microsoft mailbox that is not signed in yet to sign in, and shows the password-again refusal as it is", async () => {
    const notConnected = await saveMailbox("work", form({ name: "Gmail", kind: "gmail" }), answering([], { data: { isConnected: false } }));
    const connected = await saveMailbox("work", form({ name: "Work", kind: "imap" }), answering([], { data: { isConnected: true } }));
    const refused = await saveMailbox("work", form({ id: "mbx-1" }), answering([], { error: { detail: "The IMAP host, port or user changed: enter the app password again." }, status: 400 }));

    assert.equal(notConnected.message, "Saved. Sign in to connect it.");
    assert.equal(connected.message, "Saved.");
    assert.deepEqual(refused, { ok: false, message: "The IMAP host, port or user changed: enter the app password again." });
  });
});

describe("the link job form", () => {
  it("sends the chosen mailbox and the subjects one per line, and Off as no mailbox", () => {
    const chosen = linkJobBody(form({ mailboxId: "mbx-1", subjects: " Backlog Refinement \r\n\r\n Sprint Planning " }));
    const off = linkJobBody(form({ mailboxId: "", subjects: "" }));

    assert.deepEqual(chosen, { mailboxId: "mbx-1", subjects: ["Backlog Refinement", "Sprint Planning"] });
    assert.deepEqual(off, { mailboxId: null, subjects: [] });
  });

  it("saves for the vault and says so, or shows PowerLoom's refusal", async () => {
    const calls: Call[] = [];
    const saved = await saveLinkJob("work", form({ mailboxId: "mbx-1", subjects: "Grooming" }), answering(calls, { data: {} }));
    const refused = await saveLinkJob("work", form({ mailboxId: "mbx-9" }), answering([], { error: { detail: "Mailbox mbx-9 isn't connected to work." }, status: 400 }));

    assert.deepEqual([calls[0].method, calls[0].url, calls[0].options.params?.path, calls[0].options.body], ["PUT", "/api/vaults/{vault}/mail/link-job", { vault: "work" }, { mailboxId: "mbx-1", subjects: ["Grooming"] }]);
    assert.deepEqual([saved, refused], [{ ok: true, message: "Saved." }, { ok: false, message: "Mailbox mbx-9 isn't connected to work." }]);
  });
});

describe("testing and disconnecting a mailbox", () => {
  it("shows the test's own answer, ok or not, and a refusal when PowerLoom gives none", async () => {
    const calls: Call[] = [];
    const worked = await testMailbox("work", "mbx-1", answering(calls, { data: { ok: true, message: "Signed in; the Inbox opens." } }));
    const failed = await testMailbox("work", "mbx-1", answering([], { data: { ok: false, message: "refused the connection" } }));
    const missing = await testMailbox("work", "mbx-9", answering([], { error: { detail: "Mailbox mbx-9 isn't connected to work." }, status: 404 }));

    assert.deepEqual([calls[0].method, calls[0].url, calls[0].options.params?.path], ["POST", "/api/vaults/{vault}/mail/mailboxes/{id}/test", { vault: "work", id: "mbx-1" }]);
    assert.deepEqual([worked, failed, missing], [{ ok: true, message: "Signed in; the Inbox opens." }, { ok: false, message: "refused the connection" }, { ok: false, message: "Mailbox mbx-9 isn't connected to work." }]);
  });

  it("disconnects by id and says what went with it", async () => {
    const calls: Call[] = [];
    const removed = await disconnectMailbox("work", "mbx-1", answering(calls, { data: {} }));

    assert.deepEqual([calls[0].method, calls[0].url, calls[0].options.params?.path], ["DELETE", "/api/vaults/{vault}/mail/mailboxes/{id}", { vault: "work", id: "mbx-1" }]);
    assert.equal(removed.ok, true);
    assert.match(removed.message, /sync position and the mails it recorded are gone/);
  });
});

describe("sending", () => {
  it("sends a test mail for the mailbox and shows the server's answer, or its refusal", async () => {
    const calls: Call[] = [];
    const worked = await sendTestMail("work", "mbx-1", answering(calls, { data: { ok: true, detail: "Sent to pat@example.com." } }));
    const refused = await sendTestMail("work", "mbx-1", answering([], { error: { detail: "No SMTP host." }, status: 400 }));

    assert.deepEqual([calls[0].method, calls[0].url, calls[0].options.params?.path], ["POST", "/api/vaults/{vault}/mail/mailboxes/{id}/test-mail", { vault: "work", id: "mbx-1" }]);
    assert.deepEqual([worked, refused], [{ ok: true, message: "Sent to pat@example.com." }, { ok: false, message: "No SMTP host." }]);
  });

  it("saves the trusted addresses one per line and shows a bad entry's message", async () => {
    const calls: Call[] = [];
    const saved = await saveTrusted(form({ addresses: " a@x.com \n\nb@x.com " }), answering(calls, { data: {} }));
    const refused = await saveTrusted(form({ addresses: "nope" }), answering([], { error: { detail: "nope is not an address." }, status: 400 }));

    assert.deepEqual([calls[0].method, calls[0].url, calls[0].options.body], ["PUT", "/api/mail/trusted", { addresses: ["a@x.com", "b@x.com"] }]);
    assert.deepEqual([saved.ok, refused], [true, { ok: false, message: "nope is not an address." }]);
  });

  it("saves the chosen default mailbox, and asks for a choice when none is made", async () => {
    const calls: Call[] = [];
    const saved = await saveDefaultSender(form({ sender: senderValue({ vault: "work", mailboxId: "mbx-1" }) }), answering(calls, { data: {} }));
    const none = await saveDefaultSender(form({ sender: "" }), answering(calls, { data: {} }));

    assert.deepEqual([calls.length, calls[0].method, calls[0].url, calls[0].options.body], [1, "PUT", "/api/mail/default", { vault: "work", mailboxId: "mbx-1" }]);
    assert.deepEqual([saved.ok, none], [true, { ok: false, message: "Choose a mailbox." }]);
  });
});
