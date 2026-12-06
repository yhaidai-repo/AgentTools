import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { devHubBrowserUrl, devHubStateOf, isDevHubAnswering, loadDevHubState } from "./devHubState";

const INSTALLED = { url: "http://host.docker.internal:5190", installationUrl: "http://host.docker.internal:5190", ownUrl: "" };
const OWN = { url: "http://host.docker.internal:6000", installationUrl: null, ownUrl: "http://host.docker.internal:6000" };
const NEITHER = { url: "http://host.docker.internal:5190", installationUrl: null, ownUrl: "" };

describe("devHubStateOf", () => {
  it("says where the browser reaches it, with nothing to start", () => {
    assert.deepEqual(devHubStateOf(INSTALLED, true), { kind: "running", headline: "DevHub is running at http://127.0.0.1:5190.", howToStart: null });
  });

  it("says an installed DevHub isn't running, and how to start it now", () => {
    const state = devHubStateOf(INSTALLED, false);

    assert.deepEqual([state.kind, state.headline], ["not-running", "DevHub isn't running."]);
    assert.match(state.howToStart!, /Start-ScheduledTask -TaskName 'PowerLoom DevHub'/);
    assert.match(state.howToStart!, /DevHub\/Start-DevHub\.ps1/);
  });

  it("names the address a vault's own DevHub should answer at", () => {
    const state = devHubStateOf(OWN, false);

    assert.deepEqual([state.kind, state.headline, state.howToStart], ["not-running", "DevHub isn't running at http://host.docker.internal:6000.", "Start it: run DevHub/Start-DevHub.ps1 in the AgentTools repo."]);
  });

  it("says DevHub isn't installed when there is neither an installation nor an address of the vault's own, and how to install it", () => {
    const state = devHubStateOf(NEITHER, false);

    assert.deepEqual([state.kind, state.headline], ["not-installed", "DevHub isn't installed on this PC."]);
    assert.match(state.howToStart!, /scripts\/install\.ps1 \(add devhub to -Apps\)/);
  });
});

describe("isDevHubAnswering", () => {
  it("is true for any answer, a refusal of the missing token included", async () => {
    const asked: string[] = [];
    const fetcher = (async (url: string) => (asked.push(url), new Response("", { status: 401 }))) as unknown as typeof fetch;

    assert.equal(await isDevHubAnswering("http://hub:1/", fetcher), true);
    assert.deepEqual(asked, ["http://hub:1/health"]);
  });

  it("is false when the connection is refused", async () => {
    const fetcher = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;

    assert.equal(await isDevHubAnswering("http://hub:1", fetcher), false);
  });

  it("is what loadDevHubState reads", async () => {
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;

    assert.equal((await loadDevHubState(INSTALLED, down)).kind, "not-running");
  });
});

describe("devHubBrowserUrl", () => {
  it("is the loopback address for the address from inside Docker, without a trailing slash", () => {
    assert.equal(devHubBrowserUrl("http://host.docker.internal:47811/"), "http://127.0.0.1:47811");
  });

  it("keeps any other address and its path", () => {
    assert.equal(devHubBrowserUrl("http://localhost:6000/hub/"), "http://localhost:6000/hub");
  });

  it("leaves what isn't a URL as it is", () => {
    assert.equal(devHubBrowserUrl("not a url"), "not a url");
  });
});
