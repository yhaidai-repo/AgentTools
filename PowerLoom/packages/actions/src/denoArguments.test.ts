import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { denoArguments } from "./denoArguments";
import { nothingDeclared } from "./testing/actionFixture";

const SCRIPT = { bundlePath: "bundle.js", declares: nothingDeclared(), timeoutSeconds: 5 };

describe("the flags a script runs with", () => {
  it("allow each declared host in the form it was checked in, with its port", () => {
    const hosts = ["API.Example.com:0443", "0x08.8.8.8", "example.com:80", "[2606:4700:0:0::1111]:443"];

    const flags = denoArguments({ ...SCRIPT, declares: { ...nothingDeclared(), hosts } });

    assert.ok(flags.includes("--allow-net=api.example.com:443,8.8.8.8,example.com:80,[2606:4700::1111]:443"));
  });

  it("deny the network without a declared host", () => {
    const flags = denoArguments(SCRIPT);

    assert.ok(flags.includes("--deny-net"));
    assert.ok(!flags.some((flag) => flag.startsWith("--allow")));
  });

  it("limit the heap to 256 MB unless told otherwise", () => {
    assert.ok(denoArguments(SCRIPT).includes("--v8-flags=--max-old-space-size=256"));
    assert.ok(denoArguments(SCRIPT, 64).includes("--v8-flags=--max-old-space-size=64"));
  });
});
