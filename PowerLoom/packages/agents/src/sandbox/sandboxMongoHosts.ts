import type { SandboxClient } from "@powerloom/sandbox";
import type { ProvisionedHostsSource } from "@powerloom/sql";
import { sandboxHosts } from "./sandboxHosts";

// The Mongo containers PowerLoom started (GET /mongo-local/hosts, every vault's, the same record the backend's host check reads).
export function sandboxMongoHosts(client: () => Pick<SandboxClient, "mongoHosts"> | null): ProvisionedHostsSource {
  return async () => {
    const sandbox = client();

    return sandboxHosts(sandbox ? () => sandbox.mongoHosts() : null)();
  };
}
