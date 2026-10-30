import { BrowserEgressProxy } from "./BrowserEgressProxy";

// The browser cases' egress proxy (compose service browser-egress, docs/browser-service.md): the only route out of the
// browser container's internal network. Each case's pass is signed by the browser service with BROWSER_PROXY_SECRET.
const secret = process.env.BROWSER_PROXY_SECRET;

if (!secret) {
  throw new Error("BROWSER_PROXY_SECRET is not set");
}

const port = Number(process.env.BROWSER_PROXY_PORT ?? "3129");
const loopbackHost = process.env.BROWSER_LOOPBACK_HOST || "host.docker.internal";
const proxy = new BrowserEgressProxy(secret, loopbackHost);

proxy.listen(port);
console.log(`browser egress proxy started on ${port}; localhost goes to ${loopbackHost}`);

process.once("SIGTERM", stop);
process.once("SIGINT", stop);

async function stop(): Promise<void> {
  await proxy.close();
  process.exit(0);
}
