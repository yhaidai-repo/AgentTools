import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAIL_SIGN_IN_COOKIE, callbackResponse, connectedPage, failedPage, isSameOrigin, mailRedirectUriOf, refusalPage, signInResponse, type SignInCompletion, type SignInStart } from "./mailSignIn";

const page = "http://127.0.0.1:3130";

function post(mailbox: string, headers: Record<string, string>): Request {
  const body = new URLSearchParams({ mailbox });

  return new Request(`${page}/settings/mail/start`, { method: "POST", body, headers: { host: "127.0.0.1:3130", ...headers } });
}

const starter = (answer: SignInStart, asked: string[][] = []) => async (vault: string, id: string, redirectUri: string): Promise<SignInStart> => (asked.push([vault, id, redirectUri]), answer);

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
    assert.deepEqual(asked, [["work", "mbx-1", "http://127.0.0.1:3130/settings/mail/callback"]]);
  });

  it("asks for the redirect on this app's own address, as the browser reached it", async () => {
    const asked: string[][] = [];
    const behindProxy = new Request("http://web:3000/settings/mail/start", { method: "POST", body: new URLSearchParams({ mailbox: "mbx-1" }), headers: { host: "web:3000", "x-forwarded-host": "powerloom.example", "x-forwarded-proto": "https", origin: "https://powerloom.example" } });

    await signInResponse(behindProxy, "work", starter({ data: { url: "https://accounts.example/auth" }, response: new Response() }, asked));

    assert.deepEqual(asked, [["work", "mbx-1", "https://powerloom.example/settings/mail/callback"]]);
    assert.equal(mailRedirectUriOf("http://127.0.0.1:3130"), "http://127.0.0.1:3130/settings/mail/callback");
  });

  it("binds the sign-in to this browser with a short-lived cookie that holds its state", async () => {
    const response = await signInResponse(post("mbx-1", { origin: page }), "work", starter({ data: { url: "https://accounts.example/auth?client_id=c&state=s.1" }, response: new Response() }));
    const cookie = response.headers.get("set-cookie") ?? "";

    assert.equal(cookie, `${MAIL_SIGN_IN_COOKIE}=s.1; HttpOnly; SameSite=Lax; Path=/settings/mail; Max-Age=900`);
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

describe("the return of a Gmail sign-in", () => {
  const returned = (query: string, cookie?: string) => new Request(`http://web:3000/settings/mail/callback?${query}`, { headers: cookie ? { cookie } : {} });
  const completer = (answer: SignInCompletion, asked: unknown[] = []) => async (given: unknown): Promise<SignInCompletion> => (asked.push(given), answer);

  it("hands the state and the code to PowerLoom and says which mailbox is connected", async () => {
    const asked: unknown[] = [];
    const response = await callbackResponse(returned("state=s.1&code=the-code", `other=1; ${MAIL_SIGN_IN_COOKIE}=s.1`), completer({ data: { mailbox: "Receipts" }, response: new Response() }, asked));

    assert.equal(response.status, 200);
    assert.match(await response.text(), /Receipts is connected\./);
    assert.deepEqual(asked, [{ state: "s.1", code: "the-code", error: null }]);
    assert.match(response.headers.get("set-cookie") ?? "", /Max-Age=0/);
  });

  it("completes nothing when the cookie holds another state or is missing, and deletes it", async () => {
    const asked: unknown[] = [];
    const answer = completer({ data: { mailbox: "Receipts" }, response: new Response() }, asked);
    const mismatch = await callbackResponse(returned("state=s.1&code=c", `${MAIL_SIGN_IN_COOKIE}=s.2`), answer);
    const missing = await callbackResponse(returned("state=s.1&code=c"), answer);
    const noState = await callbackResponse(returned("code=c", `${MAIL_SIGN_IN_COOKIE}=`), answer);

    for (const response of [mismatch, missing, noState]) {
      assert.equal(response.status, 400);
      assert.match(await response.text(), /expired or didn&#39;t start|expired or didn't start/);
      assert.match(response.headers.get("set-cookie") ?? "", /Max-Age=0/);
    }

    assert.deepEqual(asked, []);
  });

  it("passes the provider's refusal on and shows why the sign-in failed, escaped", async () => {
    const asked: unknown[] = [];
    const response = await callbackResponse(returned("state=s.1&error=access_denied", `${MAIL_SIGN_IN_COOKIE}=s.1`), completer({ error: { detail: "The provider did not sign in: <access_denied>." }, response: new Response(null, { status: 400 }) }, asked));
    const html = await response.text();

    assert.equal(response.status, 400);
    assert.match(html, /The provider did not sign in: &lt;access_denied>\./);
    assert.deepEqual(asked, [{ state: "s.1", code: null, error: "access_denied" }]);
  });

  it("escapes what the pages show", () => {
    assert.match(connectedPage("a < b"), /<p>a &lt; b is connected\.<\/p>/);
    assert.match(failedPage("x & y"), /<p>x &amp; y<\/p>/);
  });
});
