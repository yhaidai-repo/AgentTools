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
    assert.equal(vaultLinkResponse(new NextRequest("http://127.0.0.1:3100//evil.example/x?vault=work"), KNOWN).headers.get("location"), "/evil.example/x");
  });
});

describe("vaultLinkResponse", () => {
  it("sets the vault cookie and redirects to the same page without the parameter", () => {
    const response = vaultLinkResponse(new NextRequest("http://127.0.0.1:3100/pbis/1?vault=work"), KNOWN);

    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "/pbis/1");
    assert.equal(response.cookies.get(VAULT_COOKIE)?.value, "work");
  });

  it("sets no cookie for an unknown vault but still redirects", () => {
    const response = vaultLinkResponse(new NextRequest("http://127.0.0.1:3100/pbis/1?vault=nope"), KNOWN);

    assert.equal(response.headers.get("location"), "/pbis/1");
    assert.equal(response.cookies.get(VAULT_COOKIE), undefined);
  });
});
