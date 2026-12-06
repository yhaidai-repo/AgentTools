import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { it } from "node:test";
import type { PerformanceSample } from "./models/PerformanceSample";
import type { ServiceMetricsOptions } from "./models/ServiceMetricsOptions";
import { startServiceMetrics } from "./startServiceMetrics";

async function listening(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function closed(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks).toString();
}

// Starts the metrics against a collecting API, makes one call to an app server, stops (the final flush posts the
// minute) and answers the posted samples.
async function samplesPostedWith(options: ServiceMetricsOptions): Promise<PerformanceSample[]> {
  const posted: PerformanceSample[] = [];
  const api = createServer(async (request, response) => {
    posted.push(...(JSON.parse(await bodyOf(request)) as { samples: PerformanceSample[] }).samples);
    response.writeHead(204).end();
  });
  const app = createServer((_request, response) => response.end("ok"));
  const apiUrl = await listening(api);
  const appUrl = await listening(app);
  const metrics = startServiceMetrics("sandbox", { ...options, env: { POWERLOOM_URL: apiUrl } });

  try {
    await (await fetch(appUrl)).text();
    await new Promise((resolve) => setImmediate(resolve));
    await metrics?.stop();

    return posted;
  } finally {
    await closed(app);
    await closed(api);
  }
}

function requestsOf(samples: PerformanceSample[]): number {
  return samples.reduce((total, sample) => total + sample.requests, 0);
}

it("times the service's requests by default", async () => {
  assert.equal(requestsOf(await samplesPostedWith({})), 1);
});

it("posts memory and CPU but no requests for a service that doesn't time them", async () => {
  const samples = await samplesPostedWith({ timesRequests: false });

  assert.ok(samples.length > 0);
  assert.ok(samples.every((sample) => sample.workingSetBytes !== null));
  assert.equal(requestsOf(samples), 0);
});

it("starts nothing when metrics are off", () => {
  assert.equal(startServiceMetrics("sandbox", { env: { POWERLOOM_URL: "http://api", PERFORMANCE_METRICS: "off" } }), null);
});
