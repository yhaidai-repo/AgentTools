import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

// Without the host mounted, confirmDialog falls back to the browser's native confirm, which embedded browsers swallow.
it("mounts the in-page confirm host, so Disconnect and the other confirms never use the native box", () => {
  const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");

  assert.match(layout, /<ConfirmHost \/>/);
});
