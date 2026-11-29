import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { catalogTools } from "../src/toolset/catalog/catalogTools";
import { TOOL_CATALOG_FILE, toolCatalogModule } from "../src/toolset/catalog/toolCatalogModule";

// Writes the Tools tab's catalog of every tool into core from the tool definitions (npm run tool-catalog).
const agentsRoot = new URL("../", import.meta.url);
const target = fileURLToPath(new URL(TOOL_CATALOG_FILE, agentsRoot));
const tools = await catalogTools();

await writeFile(target, toolCatalogModule(tools), "utf8");
console.log(`${tools.length} tools written to ${target}`);
