import type { ProvisionedHost } from "./models/ProvisionedHost";

// The SQL Server containers PowerLoom itself started (user decision 2026-11-06): a Local SQL connection may point at one of
// them besides the loopback addresses. The source answers from PowerLoom's own record of the running containers (the sandbox
// service), never from a connection row or anything a person or an agent typed. It never throws: a record that can't be
// read answers none, so the host is refused rather than guessed.
export type ProvisionedHostsSource = () => Promise<readonly ProvisionedHost[]>;

/** No container counts: where the host has no record to ask. */
export const noProvisionedHosts: ProvisionedHostsSource = async () => [];

const DEFAULT_CACHE_MS = 10_000;

// A burst of checks (every call of a script run) makes one call to the record.
export function cachedProvisionedHosts(source: ProvisionedHostsSource, cacheMs = DEFAULT_CACHE_MS, now: () => number = Date.now): ProvisionedHostsSource {
  let hosts: readonly ProvisionedHost[] = [];
  let validUntil = 0;

  return async () => {
    if (now() >= validUntil) {
      hosts = await answerOrNone(source);
      validUntil = now() + cacheMs;
    }

    return hosts;
  };
}

/** The source's answer, or none when it fails. */
export async function answerOrNone(source: ProvisionedHostsSource): Promise<readonly ProvisionedHost[]> {
  try {
    return await source();
  } catch {
    return [];
  }
}
