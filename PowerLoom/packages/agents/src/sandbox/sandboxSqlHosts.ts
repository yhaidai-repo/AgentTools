import type { SandboxClient } from "@powerloom/sandbox";
import type { ProvisionedHostsSource } from "@powerloom/sql";

// The SQL containers PowerLoom started, as the sandbox service vouches for them (GET /sql-local/hosts, every vault's, the
// same record the backend's host check reads): running containers under the name their label derives, each with its address
// on the instances' network. A stopped one, one whose real name differs, and one without an address are not there. Where the
// host has no sandbox service, or it doesn't answer, none counts.
export function sandboxSqlHosts(client: () => Pick<SandboxClient, "sqlHosts"> | null): ProvisionedHostsSource {
  return async () => {
    const sandbox = client();

    if (!sandbox) {
      return [];
    }

    const listed = await sandbox.sqlHosts();

    return listed.ok ? listed.value.map((entry) => ({ name: entry.host, address: entry.address })) : [];
  };
}
