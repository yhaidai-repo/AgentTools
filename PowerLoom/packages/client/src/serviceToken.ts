// PowerLoom's API accepts writes only from its own callers: they send the shared service token (POWERLOOM_SERVICE_TOKEN, from the
// .env through compose) as `Authorization: Bearer <token>`. Server-side code only: the browser never calls the API and never holds it.
export const SERVICE_TOKEN_VARIABLE = "POWERLOOM_SERVICE_TOKEN";

// The person token (POWERLOOM_PERSON_TOKEN) is held only by the person-facing apps (web, flow, config): the API lets a caller act as
// "human" (the actor header) only with it, so an agent-facing caller, which has the service token alone, cannot claim to be a person.
export const PERSON_TOKEN_VARIABLE = "POWERLOOM_PERSON_TOKEN";
export const ACTOR_HEADER = "x-powerloom-actor";
export const PERSON_TOKEN_HEADER = "x-powerloom-person-token";
const PERSON_ACTOR = "human";

function tokenFromEnvironment(): string | undefined {
  return process.env[SERVICE_TOKEN_VARIABLE]?.trim() || undefined;
}

// A caller that has no token yet (a test, a local script before the .env has one) sends nothing; the API decides.
export function serviceTokenHeaders(token: string | undefined = tokenFromEnvironment()): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {};
}

function personTokenFromEnvironment(): string | undefined {
  return process.env[PERSON_TOKEN_VARIABLE]?.trim() || undefined;
}

export const REQUEST_TIMEOUT_MS = 30_000;
export const LONG_REQUEST_TIMEOUT_MS = 10 * 60_000;

// A fetch that adds the service token to every request, unless the request has an Authorization of its own, and stops a plain call the
// API does not answer within 30 s. A caller's own signal is kept as it is. A Request always carries a signal, so its timeout is set by
// whoever builds it (createPowerLoomClient does, per call).
export function withServiceToken(fetcher: typeof fetch = globalThis.fetch, token?: string, timeoutMs: number = REQUEST_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    if (input instanceof Request) {
      addServiceToken(input.headers, token);
      addPersonToken(input.headers);

      return fetcher(input, init);
    }

    const headers = new Headers(init?.headers);

    addServiceToken(headers, token);
    addPersonToken(headers);

    return fetcher(input, { ...init, headers, signal: init?.signal ?? AbortSignal.timeout(timeoutMs) });
  };
}

function addServiceToken(headers: Headers, token: string | undefined): void {
  if (headers.has("authorization")) {
    return;
  }

  Object.entries(serviceTokenHeaders(token)).forEach(([name, value]) => headers.set(name, value));
}

function addPersonToken(headers: Headers): void {
  const token = personTokenFromEnvironment();

  if (!token || headers.get(ACTOR_HEADER) !== PERSON_ACTOR || headers.has(PERSON_TOKEN_HEADER)) {
    return;
  }

  headers.set(PERSON_TOKEN_HEADER, token);
}
