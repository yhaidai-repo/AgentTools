import assert from "node:assert/strict";
import { it } from "node:test";
import { hasRequests, performanceServiceOf, performanceServiceOptions } from "./performanceServices";

it("takes a known service from the URL and the API otherwise", () => {
  assert.equal(performanceServiceOf("mcp"), "mcp");
  assert.equal(performanceServiceOf("grafana"), "api");
  assert.equal(performanceServiceOf(undefined), "api");
});

it("offers the services with data in the dashboard's order, and the chosen one even without data", () => {
  assert.deepEqual(performanceServiceOptions(["browser", "api", "web"], "flow").map((option) => option.label), ["API", "Management", "Flow", "Browser"]);
});

it("shows request charts only for services whose request times mean something", () => {
  assert.deepEqual(["api", "mcp", "sandbox", "sandboxes", "browser"].map((service) => hasRequests(performanceServiceOf(service))), [true, true, false, false, false]);
});
