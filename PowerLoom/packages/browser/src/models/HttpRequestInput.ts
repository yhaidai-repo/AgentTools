// POST /http-request: one request sent through the egress proxy with the origins' pass; secrets are filled in by the
// caller and listed in `redact`, so the answer comes back without them.
export interface HttpRequestInput {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  contentType?: string;
  allowedOrigins: string[];
  redact: string[];
}
