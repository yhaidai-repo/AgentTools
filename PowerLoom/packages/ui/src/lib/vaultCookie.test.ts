import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COOKIE_MAX_AGE_SECONDS, VAULT_COOKIE, vaultCookieText } from "./vaultCookie";

describe("vaultCookieText", () => {
  it("selects the vault for every page of every app on this host", () => {
    assert.equal(vaultCookieText("work-projects"), `${VAULT_COOKIE}=work-projects; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`);
  });

  it("encodes a vault name that is not cookie-safe", () => {
    assert.match(vaultCookieText("my vault;x"), /^powerloom_vault=my%20vault%3Bx; /);
  });
});
