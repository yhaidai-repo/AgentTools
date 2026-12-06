import Docker from "dockerode";
import { startServiceMetrics } from "@powerloom/metrics";
import { configFromEnv, mongoLocalConfigFromEnv, sqlLocalConfigFromEnv } from "./config";
import { SandboxRegistry } from "./docker/SandboxRegistry";
import { httpServerOptions } from "./http/requestTimeouts";
import { SandboxHttpServer } from "./http/SandboxHttpServer";
import { SandboxRoutes } from "./http/SandboxRoutes";
import { startContainerMetrics } from "./metrics/startContainerMetrics";
import { MongoLocalRoutes } from "./mongolocal/MongoLocalRoutes";
import { MongoLocalService } from "./mongolocal/MongoLocalService";
import { SqlLocalRoutes } from "./sqllocal/SqlLocalRoutes";
import { SqlLocalService } from "./sqllocal/SqlLocalService";

const REAP_EVERY_MS = 60_000;

// The sandbox service (design agent-sandbox, 2026-10-28): the one PowerLoom service with Docker access (through the
// socket proxy), starting one isolated container per run for the agents' commands. The agent-runner reaches it with a
// token and never gets Docker itself.
const config = configFromEnv();
const docker = new Docker({ host: config.dockerHost, port: config.dockerPort });
const registry = new SandboxRegistry(docker, config);

await registry.removeLeftovers();

const sqlLocal = new SqlLocalRoutes(new SqlLocalService(docker, sqlLocalConfigFromEnv(config.token)));
const mongoLocal = new MongoLocalRoutes(new MongoLocalService(docker, mongoLocalConfigFromEnv(config.token)));
const server = new SandboxHttpServer(new SandboxRoutes(registry, sqlLocal, mongoLocal), docker, config.token, httpServerOptions(config));
const reaper = setInterval(() => void reapExpired(), REAP_EVERY_MS);
const metrics = startServiceMetrics("sandbox", { timesRequests: false });
const containerMetrics = startContainerMetrics(docker, registry, config.composeProject);

server.listen(config.port);
console.log(`sandbox service started on ${config.port}; images from ${config.imageCatalogPath ?? "the general image only"}${config.runtime ? `, runtime ${config.runtime}` : ""}`);

process.once("SIGTERM", stop);
process.once("SIGINT", stop);

async function reapExpired(): Promise<void> {
  try {
    const owners = await registry.reap();

    owners.forEach((owner) => console.log(`removed the expired sandbox of ${owner}`));
  } catch (error) {
    console.error("removing expired sandboxes failed:", error);
  }
}

// A stop removes every sandbox: their sessions live in this process and can't be picked up again. Removing them first
// ends the requests still waiting on a command, so the server can close.
async function stop(): Promise<void> {
  clearInterval(reaper);
  await registry.removeWhere(() => true);
  await server.close();
  await Promise.all([metrics?.stop(), containerMetrics?.stop()]);
  process.exit(0);
}
