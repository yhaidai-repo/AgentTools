// PowerLoom's API accepts writes only from its own callers: they send the shared service token (POWERLOOM_SERVICE_TOKEN, from the
// .env through compose) as `Authorization: Bearer <token>`. Server-side code only: the browser never calls the API and never holds it.
export const SERVICE_TOKEN_VARIABLE = "POWERLOOM_SERVICE_TOKEN";

function tokenFromEnvironment(): string | undefined {
  return process.env[SERVICE_TOKEN_VARIABLE]?.trim() || undefined;
}

// A caller that has no token yet (a test, a local script before the .env has one) sends nothing; the API decides.
export function serviceTokenHeaders(token: string | undefined = tokenFromEnvironment()): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {};
}

// A fetch that adds the service token to every request, unless the request has an Authorization of its own.
export function withServiceToken(fetcher: typeof fetch = globalThis.fetch, token?: string): typeof fetch {
  return (input, init) => {
    if (input instanceof Request) {
      addServiceToken(input.headers, token);

      return fetcher(input, init);
    }

    const headers = new Headers(init?.headers);

    addServiceToken(headers, token);

    return fetcher(input, { ...init, headers });
  };
}

function addServiceToken(headers: Headers, token: string | undefined): void {
  if (headers.has("authorization")) {
    return;
  }

  Object.entries(serviceTokenHeaders(token)).forEach(([name, value]) => headers.set(name, value));
}
