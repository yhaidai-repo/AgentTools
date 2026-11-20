import type { DevHubSources } from "./models/DevHubSources";
import { importSources } from "./sourcesImport";
import { planSources } from "./sourcesPlan";

export const DEV_HUB_SOURCES: DevHubSources = { plan: planSources, import: importSources };
