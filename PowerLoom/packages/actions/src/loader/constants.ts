export const MANIFEST_FILE = "action.json";
export const SDK_SPECIFIER = "@powerloom/action-sdk";
export const LINKED_ACTION_FOLDER = "The action's folder is a link: it must be a folder of the vault.";
export const CODE_FILE = /\.([cm]?[jt]s|[jt]sx)$/;
// A file of another kind could be bundled as code that the syntax check never read as code.
export const IMPORTABLE_FILE = /\.([cm]?[jt]s|[jt]sx|json)$/;
export const COMMAND_TIMEOUT_SECONDS = 60;
// Longer than the commands of one build take together at their limits, so that every load gets at least one further.
export const LOAD_TIMEOUT_SECONDS = 300;
export const PROBE_FAILURE_SECONDS = 5 * 60;
export const MAX_COMMAND_OUTPUT_BYTES = 16 * 1024 * 1024;
export const MAX_ERROR_CHARACTERS = 4000;
// A folder is read into memory and hashed at every load; a v1 action is a few TypeScript files.
export const MAX_ACTION_FILES = 200;
export const MAX_ACTION_FOLDERS = 200;
export const MAX_ACTION_BYTES = 5 * 1024 * 1024;
// The description, the declaration and the input schema are shown to people and to agents.
export const MAX_DESCRIPTION_CHARACTERS = 2000;
export const MAX_DECLARED_NAMES = 20;
export const MAX_SCHEMA_BYTES = 64 * 1024;
// Part of the cache's key beside the package's sources: raise it when cached builds must be made again without them changing.
export const BUILD_RULES_VERSION = 1;
