import { HostAllowlist } from "./HostAllowlist";

const DEFAULT_PORTS: Record<string, number> = { http: 80, https: 443 };
const ORIGIN = /^(https?):\/\/(\[[^\]]+\]|[^/:?#]+)(?::(\d{1,5}))?\/?$/i;

interface OriginEntry {
  scheme: string;
  port: number;
  hosts: HostAllowlist;
}

// The origins a browser case may reach (the vault's Browser integration), `scheme://host[:port]`; the host part matches
// as HostAllowlist does (`*.domain`, `*` inside a label). An entry that isn't an origin opens nothing.
export class OriginAllowlist {
  private readonly entries: OriginEntry[];

  constructor(origins: string[]) {
    this.entries = origins.map(entryOf).filter((entry): entry is OriginEntry => entry !== null);
  }

  allows(scheme: string, host: string, port: number): boolean {
    return this.entries.some((entry) => entry.scheme === scheme && entry.port === port && entry.hosts.allows(withoutBrackets(host)));
  }

  // A tunnel is opaque: it may carry HTTPS or a WebSocket of an HTTP origin, so either scheme on that host and port opens it.
  allowsTunnel(host: string, port: number): boolean {
    return this.entries.some((entry) => entry.port === port && entry.hosts.allows(withoutBrackets(host)));
  }

  get size(): number {
    return this.entries.length;
  }
}

function entryOf(origin: string): OriginEntry | null {
  const match = ORIGIN.exec(origin.trim());

  if (!match) {
    return null;
  }

  const scheme = match[1].toLowerCase();

  return { scheme, port: match[3] ? Number(match[3]) : DEFAULT_PORTS[scheme], hosts: new HostAllowlist([withoutBrackets(match[2])]) };
}

function withoutBrackets(host: string): string {
  return host.replace(/^\[|\]$/g, "");
}
