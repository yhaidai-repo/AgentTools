export interface SandboxRequestOptions {
  body?: BodyInit;
  contentType?: string;
  timeoutMs: number;
  headers?: Record<string, string>;
  /** Aborts the call from outside, besides its timeout. */
  signal?: AbortSignal;
}
