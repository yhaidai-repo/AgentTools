// A vault's Browser integration (Configuration → Agents → Browser, docs/browser-service.md): whether its agents get the
// browser tools, and the origins their browser and http_request may reach through the egress proxy.
export interface BrowserSettings {
  enabled: boolean;
  /** `http(s)://host[:port]` without a path; `*.domain` in the host for its subdomains. */
  allowedOrigins: string[];
}
