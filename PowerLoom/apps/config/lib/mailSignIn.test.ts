import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSameOrigin, refusalPage, signInResponse, type SignInStart } from "./mailSignIn";

const page = "http://127.0.0.1:3130";

function post(mailbox: string, headers: Record<string, string>): Request {
  const body = new URLSearchParams({ mailbox });

  return new Request(`${page}/settings/mail/start`, { method: "POST", body, headers: { host: "127.0.0.1:3130", ...headers } });
}

const starter = (answer: SignInStart, asked: string[][] = []) => async (vault: string, id: string): Promise<SignInStart> => (asked.push([vault, id]), answer);

describe("starting a mailbox's sign-in", () => {
  it("accepts only a post from this app's own page", () => {
    assert.equal(isSameOrigin(new Headers({ host: "127.0.0.1:3130", origin: page })), true);
    assert.equal(isSameOrigin(new Headers({ host: "127.0.0.1:3130", origin: "https://evil.example" })), false);
    assert.equal(isSameOrigin(new Headers({ host: "127.0.0.1:3130" })), false);
    assert.equal(isSameOrigin(new Headers({ host: "web:3000", "x-forwarded-host": "powerloom.example", "x-forwarded-proto": "https", origin: "https://powerloom.example" })), true);
    assert.equal(isSameOrigin(new Headers({ host: "127.0.0.1:3130", origin: "not a url" })), false);
  });

  it("sends the browser to the provider's sign-in with a 303, for the mailbox the form named", async () => {
    const asked: string[][] = [];
    const response = await signInResponse(post("mbx-1", { origin: page }), "work", starter({ data: { url: "https://accounts.example/auth?state=s" }, response: new Response() }, asked));

    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "https://accounts.example/auth?state=s");
    assert.deepEqual(asked, [["work", "mbx-1"]]);
  });

  it("starts nothing for a post from another site", async () => {
    const asked: string[][] = [];
    const response = await signInResponse(post("mbx-1", { origin: "https://evil.example" }), "work", starter({ data: { url: "https://accounts.example" }, response: new Response() }, asked));

    assert.equal(response.status, 403);
    assert.deepEqual(asked, []);
  });

  it("shows PowerLoom's refusal on a page, escaped", async () => {
    const response = await signInResponse(post("mbx-1", { origin: page }), "work", starter({ error: { detail: "Enter the <b>Google</b> OAuth app & secret first." }, response: new Response(null, { status: 400 }) }));
    const html = await response.text();

    assert.equal(response.status, 400);
    assert.match(html, /Enter the &lt;b>Google&lt;\/b> OAuth app &amp; secret first\./);
    assert.doesNotMatch(html, /<b>/);
  });

  it("escapes a refusal's text", () => {
    assert.match(refusalPage("a < b & c"), /<p>a &lt; b &amp; c<\/p>/);
  });
});
