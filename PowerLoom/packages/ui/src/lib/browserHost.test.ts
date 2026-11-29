import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostnameOfHostHeader, withBrowserHost } from "./browserHost";

describe("a link to another app keeps the host name the browser is on", () => {
  it("uses the page's host name when both are loopback names, keeping port and path", () => {
    assert.equal(withBrowserHost("http://127.0.0.1:3120/executions/FX-1?x=1", "localhost"), "http://localhost:3120/executions/FX-1?x=1");
    assert.equal(withBrowserHost("http://localhost:3130/settings", "127.0.0.1"), "http://127.0.0.1:3130/settings");
  });

  it("leaves the address alone when the page is on [::1], where the apps may not listen", () => {
    assert.equal(withBrowserHost("http://127.0.0.1:3120/runs/1", "[::1]"), "http://127.0.0.1:3120/runs/1");
    assert.equal(withBrowserHost("http://[::1]:3120/runs/1", "localhost"), "http://[::1]:3120/runs/1");
  });

  it("keeps an address without a path as it was written", () => {
    assert.equal(withBrowserHost("http://127.0.0.1:3120", "localhost"), "http://localhost:3120");
  });

  it("leaves a configured real host as it is", () => {
    assert.equal(withBrowserHost("https://flow.example.com/runs/1", "localhost"), "https://flow.example.com/runs/1");
  });

  it("leaves the address alone when the page is not on a loopback name", () => {
    assert.equal(withBrowserHost("http://127.0.0.1:3120/runs/1", "powerloom.example.com"), "http://127.0.0.1:3120/runs/1");
  });

  it("leaves relative and invalid addresses alone", () => {
    assert.equal(withBrowserHost("/not-installed/flow", "localhost"), "/not-installed/flow");
    assert.equal(withBrowserHost("", "localhost"), "");
  });
});

describe("the host name of a Host header", () => {
  it("drops the port", () => {
    assert.equal(hostnameOfHostHeader("localhost:3100"), "localhost");
    assert.equal(hostnameOfHostHeader("[::1]:3100"), "[::1]");
  });

  it("is empty when the header is missing", () => {
    assert.equal(hostnameOfHostHeader(null), "");
  });
});
