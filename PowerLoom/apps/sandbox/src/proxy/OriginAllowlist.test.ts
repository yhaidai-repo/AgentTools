import assert from "node:assert/strict";
import { test } from "node:test";
import { OriginAllowlist } from "./OriginAllowlist";

test("an origin opens its own scheme, host and port only", () => {
  const allowlist = new OriginAllowlist(["http://localhost:5000", "https://app.example.com"]);

  assert.equal(allowlist.allows("http", "localhost", 5000), true);
  assert.equal(allowlist.allows("http", "LOCALHOST", 5000), true);
  assert.equal(allowlist.allows("http", "localhost", 5001), false);
  assert.equal(allowlist.allows("https", "localhost", 5000), false);
  assert.equal(allowlist.allows("https", "app.example.com", 443), true);
  assert.equal(allowlist.allows("http", "app.example.com", 80), false);
});

test("*. opens the subdomains of an origin's domain", () => {
  const allowlist = new OriginAllowlist(["https://*.example.com"]);

  assert.equal(allowlist.allows("https", "a.example.com", 443), true);
  assert.equal(allowlist.allows("https", "example.com", 443), false);
});

test("a tunnel opens for either scheme of the host and port", () => {
  const allowlist = new OriginAllowlist(["http://web:3000"]);

  assert.equal(allowlist.allowsTunnel("web", 3000), true);
  assert.equal(allowlist.allowsTunnel("web", 443), false);
});

test("an IPv6 loopback origin matches with or without brackets", () => {
  const allowlist = new OriginAllowlist(["http://[::1]:8080"]);

  assert.equal(allowlist.allows("http", "[::1]", 8080), true);
  assert.equal(allowlist.allows("http", "::1", 8080), true);
});

test("an entry that isn't an origin opens nothing", () => {
  const allowlist = new OriginAllowlist(["localhost:5000", "http://a.com/path", "ftp://a.com", ""]);

  assert.equal(allowlist.size, 0);
});
