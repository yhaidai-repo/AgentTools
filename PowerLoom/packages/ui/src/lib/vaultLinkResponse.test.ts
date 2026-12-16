import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { VAULT_COOKIE } from "./vaultCookie";
import { vaultLinkResponse } from "./vaultLinkResponse";
import { vaultLinkTarget } from "./vaultLinkTarget";

const KNOWN = ["work", "personal"];

function target(path: string) {
  const url = new URL(path, "http://127.0.0.1:3100");

  return vaultLinkTarget(url.pathname, url.searchParams, KNOWN);
}

function respond(path: string) {
  const request = new NextRequest(`http://127.0.0.1:3100${path}`);
  const response = vaultLinkResponse(request, KNOWN);
  const location = new URL(response.headers.get("location") ?? "");

  return { response, sameOrigin: location.origin === request.nextUrl.origin, path: `${location.pathname}${location.search}` };
}

describe("vaultLinkTarget", () => {
  it("selects a known vault and drops the parameter", () => {
    assert.deepEqual(target("/pbis/1?vault=work"), { path: "/pbis/1", vault: "work" });
  });

  it("keeps the other parameters", () => {
    assert.deepEqual(target("/reviews/7?v=2&vault=personal"), { path: "/reviews/7?v=2", vault: "personal" });
  });

  it("selects nothing for a vault the install does not have", () => {
    assert.deepEqual(target("/pbis/1?vault=nope"), { path: "/pbis/1", vault: null });
  });

  it("never leaves the origin, whatever the path starts with", () => {
    assert.equal(vaultLinkTarget("//evil.example/x", new URLSearchParams("vault=work"), KNOWN).path, "/evil.example/x");
    assert.equal(vaultLinkTarget("/\\evil.example/x", new URLSearchParams("vault=work"), KNOWN).path, "/evil.example/x");
    const { sameOrigin, path } = respond("//evil.example/x?vault=work");

    assert.equal(sameOrigin, true);
    assert.equal(path, "/evil.example/x");
  });
});

describe("vaultLinkResponse", () => {
  it("sets the vault cookie and redirects to the same page without the parameter", () => {
    const { response, sameOrigin, path } = respond("/pbis/1?vault=work");

    assert.equal(response.status, 307);
    assert.equal(sameOrigin, true);
    assert.equal(path, "/pbis/1");
    assert.equal(response.cookies.get(VAULT_COOKIE)?.value, "work");
  });

  it("sets no cookie for an unknown vault but still redirects", () => {
    const { response, path } = respond("/pbis/1?vault=nope");

    assert.equal(path, "/pbis/1");
    assert.equal(response.cookies.get(VAULT_COOKIE), undefined);
  });
});
