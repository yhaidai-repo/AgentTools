import assert from "node:assert/strict";
import { test } from "node:test";
import { mcpArguments, mcpConfigOf, secretsFileText } from "./mcpLaunch";

const LAUNCH = { cli: "/mcp/cli.js", port: 8931, folder: "/recordings/powerloom-run-7/login", configFile: "/tmp/c.json", secretsFile: null, viewport: { width: 1440, height: 900 } };

test("the MCP runs headless on loopback with the case's config, recording into the case folder", () => {
  const args = mcpArguments(LAUNCH);

  assert.equal(args[0], "/mcp/cli.js");
  assert.ok(args.includes("--headless"));
  assert.ok(args.includes("--ignore-https-errors"));
  assert.deepEqual(args.slice(args.indexOf("--host"), args.indexOf("--host") + 4), ["--host", "127.0.0.1", "--port", "8931"]);
  assert.equal(args[args.indexOf("--output-dir") + 1], LAUNCH.folder);
  assert.equal(args[args.indexOf("--config") + 1], "/tmp/c.json");
  assert.equal(args[args.indexOf("--viewport-size") + 1], "1440x900");
  assert.equal(args.includes("--secrets"), false);
  assert.equal(mcpArguments({ ...LAUNCH, secretsFile: "/tmp/s.env" }).at(-1), "/tmp/s.env");
});

test("the config carries the proxy and the case's pass", () => {
  assert.deepEqual(mcpConfigOf("http://browser-egress:3129", "v1.x.y"), { browser: { launchOptions: { proxy: { server: "http://browser-egress:3129", username: "case", password: "v1.x.y" } } } });
});

test("each secret gets a name of its own; a value with a line break is left out", () => {
  assert.equal(secretsFileText(["pa55word", "two\nlines", "api-key-1"]), "SECRET_1=pa55word\nSECRET_2=api-key-1\n");
});
