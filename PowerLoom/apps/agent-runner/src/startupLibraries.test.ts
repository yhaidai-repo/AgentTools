import assert from "node:assert/strict";
import { it } from "node:test";
import { deferredLibrariesLoadedBy } from "@powerloom/core/src/testing/deferredLibraries";

it("loads no heavy library while the service starts", async () => {
  const loaded = await deferredLibrariesLoadedBy(new URL("./main.ts", import.meta.url), (specifier) => import(specifier));

  assert.deepEqual(loaded, []);
});
