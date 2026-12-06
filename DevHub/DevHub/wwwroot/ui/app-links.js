import { linkPattern } from "./config.js";
import { escapeHtml, linkChip } from "./core.js";
import { bindValueCells, valueCell } from "./value-cells.js";

// An app's Calls (the apps its settings call, and the apps that call it) and its Links: the values other apps read to
// reach it ("<app>-url", "<app>-key", …), one column per values file.

export function renderCalls(target, context) {
  const name = context.app.name;
  const apps = context.config.dependencies.apps;
  const calls = apps.find((app) => app.app === name)?.calls.map((call) => call.service) ?? [];
  const calledBy = apps.filter((app) => app.calls.some((call) => call.service === name)).map((app) => app.app);

  target.innerHTML = `
    <div class="section-head"><h3>Calls</h3></div>
    <div class="inline-fields">${appChips(calls)}<span class="muted called-by">Called by</span>${appChips(calledBy)}</div>`;
}

function appChips(apps) {
  return apps.length === 0 ? `<span class="muted">none</span>` : apps.map((app) => linkChip(app, `apps/${app}`)).join("");
}

export function renderLinks(target, context) {
  const names = linkNames(context);
  const files = context.config.files.map((file) => file.file);

  target.hidden = names.length === 0;

  if (target.hidden) {
    return;
  }

  target.innerHTML = `
    <div class="section-head"><h3>Links</h3></div>
    <p role="status" data-message></p>
    <table>
      <thead><tr><th></th>${files.map((file) => `<th>${escapeHtml(file)}</th>`).join("")}</tr></thead>
      <tbody>${names.map((name) => linkRow(context.config, name, files)).join("")}</tbody>
    </table>`;

  bindValueCells(target, (message, isError) => context.reload(message, "links", isError));
}

// Values named after the app, those other apps' settings read, and its local URL when the stack waits for it.
function linkNames(context) {
  const name = context.app.name;
  const pattern = linkPattern(name);
  const named = [...context.config.values.keys()].filter((value) => pattern.test(value));
  const read = context.config.dependencies.projects.flatMap((project) => project.settings).filter((setting) => setting.service === name).map((setting) => setting.endpoint);
  const waitedFor = context.app.resource.health?.url === `@values:local:${name}-url` ? [`${name}-url`] : [];

  return [...new Set([...named, ...read, ...waitedFor])].sort();
}

function linkRow(config, name, files) {
  const cells = files.map((file) => `<td class="nowrap">${valueCell(config, file, name, { withCopyAndDelete: false, absentWord: "missing" })}</td>`).join("");

  return `<tr><td class="mono nowrap">${escapeHtml(name)}</td>${cells}</tr>`;
}
