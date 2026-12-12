import assert from "node:assert/strict";
import { test } from "node:test";
import type { RestoreStepResult } from "@powerloom/sandbox";
import { runWithTransientRetry } from "./runWithTransientRetry";
import { isTransientNetworkFailure } from "./transientNetworkFailure";

const TLS_EOF = "error: JSR package manifest for '@std/path' failed to load. error sending request for url (https://jsr.io/@std/path/meta.json): client error (Connect): tls handshake eof";

function runner(results: Array<Pick<RestoreStepResult, "exitCode" | "output">>) {
  const waits: number[] = [];
  let runs = 0;
  const run = (): Promise<RestoreStepResult> => Promise.resolve({ label: "deno install", durationMs: 1, ...results[Math.min(runs++, results.length - 1)] });
  const options = { backoffMs: [10, 20], sleep: (ms: number) => Promise.resolve(void waits.push(ms)) };

  return { run, options, waits, runs: () => runs };
}

test("a step that fails on a TLS handshake EOF is run again after a wait and its second answer stands", async () => {
  const { run, options, waits, runs } = runner([{ exitCode: 1, output: TLS_EOF }, { exitCode: 0, output: "Installed" }]);

  const result = await runWithTransientRetry(run, options);

  assert.equal(result.exitCode, 0);
  assert.match(result.output, /^\[Retried 1 time after a dropped connection \(TLS handshake or reset\), then it worked\.\]\nInstalled$/);
  assert.deepEqual(waits, [10]);
  assert.equal(runs(), 2);
});

test("tries three times in all, with growing waits, and then reports the last failure", async () => {
  const { run, options, waits, runs } = runner([{ exitCode: 1, output: TLS_EOF }]);

  const result = await runWithTransientRetry(run, options);

  assert.equal(result.exitCode, 1);
  assert.match(result.output, /^\[Retried 2 times after a dropped connection \(TLS handshake or reset\), and it still failed\.\]/);
  assert.deepEqual(waits, [10, 20]);
  assert.equal(runs(), 3);
});

test("a failure the registry or the proxy answered is not run again", async () => {
  for (const output of ["error NU1301: Unable to load the service index. Response status code does not indicate success: 403 (Forbidden).", "403 Forbidden\r\njsr.io:443 is not one of the vault's package hosts", "error NU1101: Unable to find package Polly.", "error TS2304: Cannot find name 'x'."]) {
    const { run, options, runs } = runner([{ exitCode: 1, output }]);

    const result = await runWithTransientRetry(run, options);

    assert.equal(runs(), 1, output);
    assert.equal(result.output, output);
  }
});

test("a step that worked is not run again, whatever its output says", async () => {
  const { run, options, runs } = runner([{ exitCode: 0, output: `warning: ${TLS_EOF}` }]);

  await runWithTransientRetry(run, options);

  assert.equal(runs(), 1);
});

test("stops retrying when the restore has no time for the wait", async () => {
  const { run, options, runs } = runner([{ exitCode: 1, output: TLS_EOF }]);

  await runWithTransientRetry(run, { ...options, hasTimeFor: () => false });

  assert.equal(runs(), 1);
});

test("knows the dropped-connection messages of Deno, npm and NuGet", () => {
  for (const output of [TLS_EOF, "npm ERR! code ECONNRESET", "npm ERR! network socket disconnected before secure TLS connection was established", "error NU1301: The SSL connection could not be established", "System.IO.IOException: The response ended prematurely.", "peer closed connection without sending TLS close_notify", "getaddrinfo EAI_AGAIN registry.npmjs.org"]) {
    assert.equal(isTransientNetworkFailure(output), true, output);
  }
});

test("a status number inside a path, a line number or a duration does not make a dropped connection final", () => {
  for (const output of ["/usr/share/dotnet/sdk/8.0.403/NuGet.targets(132,5): error: peer closed connection without sending TLS close_notify", "Program.cs:403 TLS handshake eof after 4.01s"]) {
    assert.equal(isTransientNetworkFailure(output), true, output);
  }
});

test("a dropped connection stays transient only when no status was answered", () => {
  assert.equal(isTransientNetworkFailure("TLS handshake eof\nResponse status code does not indicate success: 403 (Forbidden)."), false);
  assert.equal(isTransientNetworkFailure("TLS handshake eof\nHTTP/1.1 407 Proxy Authentication Required"), false);
});
