// One request the service sends through the egress proxy for the runner (http_request); secrets are already filled in
// and listed in `redact`, so the answer comes back without them.
export interface HttpRequestInput {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  contentType: string | null;
  allowedOrigins: string[];
  redact: string[];
}
