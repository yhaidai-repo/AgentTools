import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";

const originalConfigUrl = process.env.CONFIG_URL;

function settingsRequest(path: string): [NextRequest, { params: Promise<{ path?: string[] }> }] {
  const segments = path.split("/").filter(Boolean);

  return [new NextRequest(`http://127.0.0.1:3100/settings/${path}?tab=ado`), { params: Promise.resolve({ path: segments }) }];
}

describe("the old /settings address", () => {
  afterEach(() => {
    if (originalConfigUrl === undefined) delete process.env.CONFIG_URL;
    else process.env.CONFIG_URL = originalConfigUrl;
  });

  it("redirects to the same page of the Configuration app", async () => {
    process.env.CONFIG_URL = "http://127.0.0.1:3130/";
    const response = await GET(...settingsRequest("integrations/confluence"));

    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "http://127.0.0.1:3130/settings/integrations/confluence?tab=ado");
  });

  it("falls back to the local Configuration address while nothing is set", async () => {
    delete process.env.CONFIG_URL;
    const response = await GET(...settingsRequest(""));

    assert.equal(response.headers.get("location"), "http://127.0.0.1:3130/settings?tab=ado");
  });

  it("shows a short note instead of a redirect when Configuration is not installed", async () => {
    process.env.CONFIG_URL = "";
    const response = await GET(...settingsRequest("integrations"));
    const body = await response.text();

    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type") ?? "", /text\/html/);
    assert.equal(response.headers.get("location"), null);
    assert.match(body, /Configuration is not installed/);
    assert.match(body, /Set-AiProviders\.ps1/);
    assert.match(body, /-Apps/);
  });
});
