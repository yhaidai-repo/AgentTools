import type { SandboxAnswer, SqlHostAddress } from "@powerloom/sandbox";
import type { ProvisionedHostsSource } from "@powerloom/sql";

// The containers PowerLoom started, as the sandbox service vouches for them: running containers under the name their label
// derives, each with its address on the instances' network. A stopped one, one whose real name differs, and one without an
// address are not there. Where the host has no sandbox service, or it doesn't answer, none counts.
export function sandboxHosts(list: (() => Promise<SandboxAnswer<SqlHostAddress[]>>) | null): ProvisionedHostsSource {
  return async () => {
    if (!list) {
      return [];
    }

    const listed = await list();

    return listed.ok ? listed.value.map((entry) => ({ name: entry.host, address: entry.address })) : [];
  };
}
