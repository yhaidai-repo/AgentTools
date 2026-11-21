import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { everyTool } from "./everyTool";
import { TOOL_EFFECTS_FILE, toolEffectsModule, toolEffectsOf } from "./toolEffects";

const AGENTS_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

describe("the tool catalog in core", () => {
  it("matches the tool definitions; after changing one, run npm run tool-effects -w @powerloom/agents", async () => {
    const written = await readFile(new URL(TOOL_EFFECTS_FILE, `file:///${AGENTS_ROOT.replace(/\\/g, "/")}`), "utf8");
    const expected = toolEffectsModule(toolEffectsOf(await everyTool()));

    assert.equal(written.replace(/\r\n/g, "\n"), expected.replace(/\r\n/g, "\n"));
    assert.match(written, /"execution_budget": \{ readOnly: true, destructive: false \}/);
  });

  it("knows the effect of a reader, a writer and a destructive tool", async () => {
    const effects = new Map(toolEffectsOf(await everyTool()));

    assert.deepEqual([effects.get("read_note"), effects.get("write_note"), effects.get("github_delete_file")], [{ readOnly: true }, { readOnly: false }, { destructive: true }]);
  });
});
