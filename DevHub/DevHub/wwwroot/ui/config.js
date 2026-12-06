import { api } from "./core.js";

// The configuration as the Apps and Values tabs read it: apps (manifest.json), projects and their settings (map.json),
// the named values per values file (without the values) and what the editor offers to pick. An app's links are the values
// named "<app>-url", "<app>-key", "<app>-user" or "<app>-connection" (with "-2", "-3", … for further addresses).

export const PARTS = ["url", "key", "user", "connection"];

// DevHub's own token: changed in the file and by restarting DevHub, never here.
export const READ_ONLY_VALUES = ["dev-hub-token"];

export async function loadConfig() {
  const [apps, dependencies, files, choices] = await Promise.all([api("/config/apps"), api("/config/dependencies"), api("/config/secrets"), api("/config/choices")]);

  return { apps, dependencies, files, choices, values: valueTable(files) };
}

// Value name → { file name → the value's state }, in name order.
function valueTable(files) {
  const table = new Map();

  files.flatMap((file) => file.secrets).forEach((secret) => {
    if (!table.has(secret.name)) {
      table.set(secret.name, {});
    }

    table.get(secret.name)[secret.file] = secret;
  });

  return new Map([...table].sort(([first], [second]) => first.localeCompare(second)));
}

// The app whose link this value name is, if any.
export function linkOwner(config, name) {
  const match = config.apps
    .map((app) => app.name)
    .sort((first, second) => second.length - first.length)
    .find((app) => linkPattern(app).test(name));

  return match ?? null;
}

export function linkPattern(app) {
  return new RegExp(`^${escapeRegex(app)}-(${PARTS.join("|")})(-\\d+)?$`);
}

export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function projectsOf(config, app) {
  return config.dependencies.projects.filter((project) => project.app === app);
}

// The apps (or, for a script, its own words) that read a value: a setting is "project: key".
export function readersOf(config, usedBy) {
  const appOf = new Map(config.dependencies.projects.map((project) => [project.project, project.app]));
  const readers = usedBy.map((use) => {
    const app = appOf.get(use.split(": ")[0]);

    return app ? { app } : { text: use };
  });

  return readers.filter((reader, index) => readers.findIndex((other) => other.app === reader.app && other.text === reader.text) === index);
}

// A value a file doesn't hold can still come from the file it overrides ("—"); otherwise a link is missing there.
export function isInherited(config, file, name) {
  const extended = config.files.find((entry) => entry.file === file)?.extends;

  if (!extended) {
    return false;
  }

  return Boolean(config.values.get(name)?.[extended]) || isInherited(config, extended, name);
}
