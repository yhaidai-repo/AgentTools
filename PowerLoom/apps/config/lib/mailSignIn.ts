import { problemDetail } from "@powerloom/client";
import { browserOriginOf } from "@/lib/googleSignIn";

// What PowerLoom answers when asked to start a mailbox's sign-in: the provider's address, or why not.
export interface SignInStart {
  data?: { url: string };
  error?: unknown;
  response: Response;
}

export type SignInStarter = (vault: string, mailboxId: string) => Promise<SignInStart>;

// Starting a sign-in changes state (PowerLoom remembers it), so it is a POST from this app's own page: a form of another site is refused.
export function isSameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");

  return origin !== null && URL.canParse(origin) && new URL(origin).host === new URL(browserOriginOf(headers)).host;
}

// "Sign in" of a Gmail or Microsoft 365 mailbox: the browser goes to the provider's sign-in address (303, so it GETs it), and the provider
// returns to PowerLoom's own callback. A refusal (no OAuth app saved yet...) is shown as it is.
export async function signInResponse(request: Request, vault: string, start: SignInStarter): Promise<Response> {
  if (!isSameOrigin(request.headers)) {
    return refusal("This sign-in must be started from Configuration's own page.", 403);
  }

  const mailboxId = String((await request.formData()).get("mailbox") ?? "");
  const started = await start(vault, mailboxId);

  return started.data ? Response.redirect(started.data.url, 303) : refusal(problemDetail(started.error, started.response), 400);
}

function refusal(detail: string, status: number): Response {
  return new Response(refusalPage(detail), { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function refusalPage(detail: string): string {
  const text = detail.replace(/&/g, "&amp;").replace(/</g, "&lt;");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>PowerLoom mail</title></head><body style="font-family:sans-serif;max-width:40rem;margin:4rem auto"><h1>Sign-in not started</h1><p>${text}</p><p>Close this tab and fix it in Configuration.</p></body></html>`;
}
