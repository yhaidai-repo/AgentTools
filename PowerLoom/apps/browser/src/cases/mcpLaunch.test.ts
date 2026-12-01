import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { configFromEnv, zoneOf } from "../config";
import { mcpArguments, mcpConfigOf, secretsFileText } from "./mcpLaunch";

const LAUNCH = { cli: "/mcp/cli.js", port: 8931, folder: "/recordings/powerloom-run-7/login", configFile: "/tmp/c.json", secretsFile: null, viewport: { width: 1280, height: 800 } };

test("the MCP runs headless on loopback with the case's config, recording into the case folder", () => {
  const args = mcpArguments(LAUNCH);

  assert.equal(args[0], "/mcp/cli.js");
  assert.ok(args.includes("--headless"));
  assert.ok(args.includes("--ignore-https-errors"));
  assert.deepEqual(args.slice(args.indexOf("--host"), args.indexOf("--host") + 4), ["--host", "127.0.0.1", "--port", "8931"]);
  assert.equal(args[args.indexOf("--output-dir") + 1], LAUNCH.folder);
  assert.equal(args[args.indexOf("--config") + 1], "/tmp/c.json");
  assert.equal(args[args.indexOf("--viewport-size") + 1], "1280x800");
  assert.equal(args.includes("--secrets"), false);
  assert.equal(mcpArguments({ ...LAUNCH, secretsFile: "/tmp/s.env" }).at(-1), "/tmp/s.env");
});

test("the config carries the proxy, the case's pass and the PC's time zone, so recordings show local times", () => {
  assert.deepEqual(mcpConfigOf("http://browser-egress:3129", "v1.x.y", "Asia/Bangkok"), { browser: { launchOptions: { proxy: { server: "http://browser-egress:3129", username: "case", password: "v1.x.y" } }, contextOptions: { timezoneId: "Asia/Bangkok" } } });
});

test("the service's zone is the PC's POWERLOOM_TIME_ZONE, UTC when none or unknown", () => {
  assert.equal(zoneOf(" Asia/Bangkok "), "Asia/Bangkok");
  assert.deepEqual([zoneOf(undefined), zoneOf(""), zoneOf("Mars/Base")], ["UTC", "UTC", "UTC"]);
});

test("compose passes this PC's zone to the browser service", () => {
  const compose = readFileSync(fileURLToPath(new URL("../../../../docker-compose.yml", import.meta.url)), "utf8");
  const service = compose.slice(compose.indexOf("  browser:"), compose.indexOf("  browser-egress:"));

  assert.match(service, /POWERLOOM_TIME_ZONE: \$\{POWERLOOM_TIME_ZONE:-\}/);
});

test("each secret gets a name of its own; a value with a line break is left out", () => {
  assert.equal(secretsFileText(["pa55word", "two\nlines", "api-key-1"]), "SECRET_1=pa55word\nSECRET_2=api-key-1\n");
});

test("every case opens at the Demonstration renderer's frame size, so renders never resize", () => {
  process.env.BROWSER_TOKEN = "t";
  process.env.BROWSER_PROXY_SECRET = "s";

  assert.deepEqual(configFromEnv().viewport, { width: 1280, height: 800 });
});
