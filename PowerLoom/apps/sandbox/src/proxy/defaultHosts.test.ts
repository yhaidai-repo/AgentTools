import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PACKAGE_HOSTS } from "./defaultHosts";
import { HostAllowlist } from "./HostAllowlist";

const allowlist = HostAllowlist.fromList(DEFAULT_PACKAGE_HOSTS);

test("the default hosts cover the registries a restore needs: NuGet, npm, Deno's std and JSR", () => {
  for (const host of ["api.nuget.org", "registry.npmjs.org", "deno.land", "cdn.deno.land", "jsr.io", "npm.jsr.io", "api.jsr.io"]) {
    assert.equal(allowlist.allows(host), true, host);
  }
});

test("the default hosts open nothing else, nor a host that only ends like one", () => {
  for (const host of ["example.com", "evildeno.land", "jsr.io.evil.com", "nuget.org", "registry.npmjs.org.evil.com"]) {
    assert.equal(allowlist.allows(host), false, host);
  }
});
