import type Docker from "dockerode";
import { PerformanceSampler, reportTargetOf, type ReportTarget } from "@powerloom/metrics";
import type { SandboxRegistry } from "../docker/SandboxRegistry";
import { ContainerGroupUsage } from "./ContainerGroupUsage";

const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
const COMPOSE_SERVICE_LABEL = "com.docker.compose.service";

// The containers that can't report themselves (KI-038): the runs' sandboxes, and the browser, whose only network leads to
// its egress proxy, never to PowerLoom. The service already reads Docker for its sandboxes, so it reads theirs too.
// Without the compose project (a service run outside compose) there is no browser of the stack to find.
export function startContainerMetrics(docker: Docker, registry: SandboxRegistry, composeProject: string | null): { stop(): Promise<void> } | null {
  const target = reportTargetOf(process.env);

  if (!target) {
    return null;
  }

  const samplers = [
    sandboxesSampler(docker, registry, target),
    ...(composeProject ? [browserSampler(docker, composeProject, target)] : []),
  ];

  samplers.forEach((sampler) => sampler.start());

  return { stop: async () => void (await Promise.all(samplers.map((sampler) => sampler.stop()))) };
}

function sandboxesSampler(docker: Docker, registry: SandboxRegistry, target: ReportTarget): PerformanceSampler {
  const usage = new ContainerGroupUsage(docker, () => registry.runningContainerIds(), true);

  return new PerformanceSampler({ service: "sandboxes", target, read: () => usage.read() });
}

function browserSampler(docker: Docker, composeProject: string, target: ReportTarget): PerformanceSampler {
  const usage = new ContainerGroupUsage(docker, () => browserContainerIds(docker, composeProject), false);

  return new PerformanceSampler({ service: "browser", target, read: () => usage.read() });
}

async function browserContainerIds(docker: Docker, composeProject: string): Promise<string[]> {
  const listed = await docker.listContainers({ filters: { label: [`${COMPOSE_PROJECT_LABEL}=${composeProject}`, `${COMPOSE_SERVICE_LABEL}=browser`], status: ["running"] } });

  return listed.map((container) => container.Id);
}
