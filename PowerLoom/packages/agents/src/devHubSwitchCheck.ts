import type { DevHubClient } from "@powerloom/devhub";

const LOCAL_TARGET = "local";

// Why `switch_dependency … local` can't work, or null when it may go on: a dependency that DevHub can run but this stack
// doesn't, since the service would then point at a service that isn't running. A dependency DevHub doesn't list at all
// is left to DevHub (its name may differ from the service's); so is any question this check can't answer.
export async function missingLocalDependency(client: Pick<DevHubClient, "services" | "status">, dependency: string, target: string): Promise<string | null> {
  if (target !== LOCAL_TARGET) {
    return null;
  }

  const status = await client.status();

  if (!status.ok || status.value.services.some((service) => service.name === dependency)) {
    return null;
  }

  const catalog = await client.services();

  return catalog.ok && catalog.value.some((service) => service.name === dependency) ? refusalOf(dependency) : null;
}

function refusalOf(dependency: string): string {
  return `${dependency} isn't in your stack, so there is no local ${dependency} to point at: nothing was switched. Start it first with start_service ${dependency}, then switch.`;
}
