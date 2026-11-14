import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { everyTool } from "../src/toolset/catalog/everyTool";
import { TOOL_EFFECTS_FILE, toolEffectsModule, toolEffectsOf } from "../src/toolset/catalog/toolEffects";

// Writes the Tools tab's catalog of tool effects into core from the tool definitions (npm run tool-effects).
const agentsRoot = new URL("../", import.meta.url);
const target = fileURLToPath(new URL(TOOL_EFFECTS_FILE, agentsRoot));
const effects = toolEffectsOf(await everyTool());

await writeFile(target, toolEffectsModule(effects), "utf8");
console.log(`${effects.length} tools written to ${target}`);
