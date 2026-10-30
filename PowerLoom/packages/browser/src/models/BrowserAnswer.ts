// The browser service's answer: the value, or why not. `denied` = the service refused the token.
export type BrowserAnswer<T> = { ok: true; value: T } | { ok: false; message: string; denied: boolean };
