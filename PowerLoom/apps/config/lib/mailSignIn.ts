import { problemDetail } from "@powerloom/client";
import { browserOriginOf } from "@/lib/googleSignIn";

// Where the provider sends the browser back after a Gmail sign-in: this app's own page, as Google's Desktop client (the Google
// account's) accepts a loopback address (user decision 2026-11-29). Microsoft 365 returns to PowerLoom's own callback instead.
export const MAIL_CALLBACK_PATH = "/settings/mail/callback";

export function mailRedirectUriOf(origin: string): string {
  return `${origin}${MAIL_CALLBACK_PATH}`;
}

// The sign-in is bound to the browser that started it, as Google's is: the state waits in a short-lived cookie, and the callback
// accepts only a return that carries the same one.
export const MAIL_SIGN_IN_COOKIE = "powerloom-mail-sign-in";
const COOKIE_PATH = "/settings/mail";
const COOKIE_SECONDS = 15 * 60;

// What PowerLoom answers when asked to start a mailbox's sign-in: the provider's address, or why not.
export interface SignInStart {
  data?: { url: string };
  error?: unknown;
  response: Response;
}

export type SignInStarter = (vault: string, mailboxId: string, redirectUri: string) => Promise<SignInStart>;

// The provider's answer as the callback got it, and what PowerLoom answers when asked to finish the sign-in: the mailbox, or why not.
export interface SignInAnswer {
  state: string | null;
  code: string | null;
  error: string | null;
}

export interface SignInCompletion {
  data?: { mailbox: string };
  error?: unknown;
  response: Response;
}

export type SignInCompleter = (answer: SignInAnswer) => Promise<SignInCompletion>;

// Starting a sign-in changes state (PowerLoom remembers it), so it is a POST from this app's own page: a form of another site is refused.
export function isSameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");

  return origin !== null && URL.canParse(origin) && new URL(origin).host === new URL(browserOriginOf(headers)).host;
}

// "Sign in" of a Gmail or Microsoft 365 mailbox: the browser goes to the provider's sign-in address (303, so it GETs it), and the provider
// returns to this app's callback (Gmail) or PowerLoom's own (Microsoft 365). A refusal (no Google account client saved yet...) is shown as it is.
export async function signInResponse(request: Request, vault: string, start: SignInStarter): Promise<Response> {
  if (!isSameOrigin(request.headers)) {
    return refusal("This sign-in must be started from Configuration's own page.", 403);
  }

  const mailboxId = String((await request.formData()).get("mailbox") ?? "");
  const started = await start(vault, mailboxId, mailRedirectUriOf(browserOriginOf(request.headers)));

  return started.data ? redirectBound(started.data.url) : refusal(problemDetail(started.error, started.response), 400);
}

function redirectBound(url: string): Response {
  const state = new URL(url).searchParams.get("state") ?? "";
  const headers = { location: url, "set-cookie": cookie(encodeURIComponent(state), COOKIE_SECONDS) };

  return new Response(null, { status: 303, headers });
}

// Gmail's return: the code goes to PowerLoom (with its state, which names the vault and the mailbox) to be traded there, so the secret and
// the tokens never reach the browser; the page says how it went.
export async function callbackResponse(request: Request, complete: SignInCompleter): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const state = params.get("state");

  if (!state || cookieValue(request.headers.get("cookie"), MAIL_SIGN_IN_COOKIE) !== state) {
    return html(failedPage("The sign-in expired or didn't start in this browser: start it again from Configuration."), 400);
  }

  const done = await complete({ state, code: params.get("code"), error: params.get("error") });

  return done.data ? html(connectedPage(done.data.mailbox), 200) : html(failedPage(problemDetail(done.error, done.response)), 400);
}

function cookie(value: string, seconds: number): string {
  return `${MAIL_SIGN_IN_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=${COOKIE_PATH}; Max-Age=${seconds}`;
}

function cookieValue(header: string | null, name: string): string | null {
  const found = (header ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));

  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function refusal(detail: string, status: number): Response {
  return html(refusalPage(detail), status);
}

// A page that ends the sign-in: the cookie is deleted whatever the answer.
function html(body: string, status: number): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "set-cookie": cookie("", 0) } });
}

export function refusalPage(detail: string): string {
  return messagePage("Sign-in not started", detail, "Close this tab and fix it in Configuration.");
}

export function failedPage(detail: string): string {
  return messagePage("Sign-in failed", detail, "Close this tab and start the sign-in again from Configuration.");
}

export function connectedPage(mailbox: string): string {
  return messagePage("Mailbox connected", `${mailbox} is connected.`, "You can close this tab and go back to Configuration.");
}

function messagePage(title: string, detail: string, hint: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>PowerLoom mail</title></head><body style="font-family:sans-serif;max-width:40rem;margin:4rem auto"><h1>${title}</h1><p>${escapeHtml(detail)}</p><p>${hint}</p></body></html>`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}
