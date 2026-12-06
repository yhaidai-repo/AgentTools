import { api, escapeHtml, iconButton, linkChip, optionsOf, submitChange } from "./core.js";

// An app's Start section: how a stack starts it (manifest.json), shown as text with Edit, or as a form. A save sends every
// field of the form; DevHub writes only those that changed, so fields the form doesn't show stay as they are.

const PHASES = [["beforeBuild", "before build"], ["beforeStart", "before start"], ["afterStart", "after start"], ["afterStop", "after stop"]];

export function renderStart(target, context) {
  const resource = context.app.resource;
  const rows = isContainer(resource) ? containerRows(context.app.name, resource) : projectRows(context.app.name, resource);

  target.innerHTML = `
    <div class="section-head"><h3>Start</h3><button type="button" class="small secondary push" data-edit>Edit</button></div>
    ${rows ? `<dl class="kv">${rows}</dl>` : ""}
    <p role="status" data-message></p>`;

  target.querySelector("[data-edit]").addEventListener("click", () => renderStartForm(target, context));
}

function isContainer(resource) {
  return resource.type === "container";
}

// --- View ---

function row(label, html) {
  return html ? `<dt>${escapeHtml(label)}</dt><dd>${html}</dd>` : "";
}

function projectRows(name, resource) {
  return [
    row("Project", resource.repo && resource.path ? `<span class="mono">${escapeHtml(resource.repo)} / ${escapeHtml(resource.path)}</span>` : ""),
    row("Launch profile", escapeHtml(resource.launchProfile ?? "")),
    row("Port", escapeHtml(resource.port ?? "")),
    row("Ready when", escapeHtml(readyText(name, resource.health))),
    row("Depends on", dependencyChips(resource.dependsOn)),
    row("Environment variables", Object.entries(resource.requiresEnv ?? {}).map(([variable, value]) => `<div class="mono">${escapeHtml(variable)}=${escapeHtml(value)}</div>`).join("")),
    resource.consumesBus ? row(" ", "Consumes the bus (adds the local broker)") : "",
    row("Hooks", hookText(resource.hooks)),
  ].join("");
}

function containerRows(name, resource) {
  return [
    row("Image", resource.path ? `<span class="mono">${escapeHtml(resource.path)}</span>` : ""),
    row("Port", escapeHtml(portText(resource))),
    row("Ready when", escapeHtml(readyText(name, resource.health))),
    row("Depends on", dependencyChips(resource.dependsOn)),
    row("Mounts", (resource.mounts ?? []).length === 0 ? "" : `<details><summary>${escapeHtml(mountSummary(resource.mounts))}</summary>${resource.mounts.map(mountText).join("")}</details>`),
    row("Hooks", hookText(resource.hooks)),
  ].join("");
}

// The usual check is the app's own local URL (the named value "<app>-url"); any other URL is named.
function readyText(name, health) {
  const checks = [
    [health?.tcp, `port ${health?.tcp} answers`],
    [health?.url, health?.url === defaultUrl(name) ? "URL answers" : `${health?.url} answers`],
    [health?.log, `log shows “${health?.log}”`],
    [health?.process, `process ${health?.process} runs`],
  ];

  return checks.filter(([isSet]) => isSet).map(([, text]) => text).join(" and ");
}

function defaultUrl(name) {
  return `@values:local:${name}-url`;
}

function portText(resource) {
  if (!resource.port) {
    return "";
  }

  const extras = Object.entries(resource.extraPorts ?? {}).map(([name, mapping]) => ` · ${name} ${mapping.port} → ${mapping.targetPort ?? mapping.port}`);

  return `${resource.port} → ${resource.targetPort ?? resource.port}${extras.join("")}`;
}

function mountSummary(mounts) {
  const isProjectFolder = mounts.every((mount) => String(mount.source).startsWith("{manifestDir}"));

  return isProjectFolder ? `${mounts.length} files from the project folder` : `${mounts.length} mounts`;
}

function mountText(mount) {
  return `<div class="mono">${escapeHtml(mount.source)} → ${escapeHtml(mount.target)}${mount.readOnly ? " (read-only)" : ""}</div>`;
}

function dependencyChips(apps) {
  return (apps ?? []).map((app) => linkChip(app, `apps/${app}`)).join("");
}

function hookName(hook) {
  return typeof hook === "string" ? hook : hook?.name;
}

function hookText(hooks) {
  return PHASES
    .filter(([phase]) => (hooks?.[phase] ?? []).length > 0)
    .map(([phase, label]) => `<div><span class="muted">${label}</span> ${hooks[phase].map((hook) => `<span class="chip">${escapeHtml(hookName(hook))}</span>`).join("")}</div>`)
    .join("");
}

// --- Form ---

function renderStartForm(target, context) {
  const resource = context.app.resource;
  const fields = isContainer(resource) ? containerFields(context) : projectFields(context);

  target.innerHTML = `
    <div class="section-head"><h3>Start</h3></div>
    <form class="kv-form">
      <dl class="kv">
        <dt><label for="start-note">Description</label></dt><dd><input id="start-note" name="note" value="${escapeHtml(resource.note ?? "")}"></dd>
        ${fields}
        <dt>Depends on</dt><dd data-list="dependsOn">${(resource.dependsOn ?? []).map(dependencyEditChip).join("")}${addSelect("dependsOn", "+ app", otherApps(context))}</dd>
        <dt>Hooks</dt><dd>${hookEditor(resource.hooks, context.config.choices.hooks)}</dd>
      </dl>
      <div class="toolbar"><button type="submit" class="small">Save</button><button type="button" class="small secondary" data-cancel>Cancel</button></div>
      <p role="status" data-message></p>
    </form>`;

  const form = target.querySelector("form");
  const cancel = () => { renderStart(target, context); target.querySelector("[data-edit]").focus(); };

  form.querySelector("[data-cancel]").addEventListener("click", cancel);
  form.addEventListener("keydown", (event) => { if (event.key === "Escape") { cancel(); } });
  form.addEventListener("click", editListClick);
  form.addEventListener("change", (event) => editChange(event, form, context));
  form.addEventListener("submit", (event) => saveStart(event, form, context));
  refreshProjectLists(form, context);
  form.elements.note.focus();
}

function projectFields(context) {
  const resource = context.app.resource;
  const health = resource.health ?? {};
  const environment = Object.entries(resource.requiresEnv ?? {});

  return `
    <dt>Project</dt><dd class="inline-fields">
      <select name="repo" aria-label="Repo"><option value=""></option>${optionsOf(context.config.choices.repos, resource.repo)}</select>
      <input name="path" class="wide" value="${escapeHtml(resource.path ?? "")}" list="start-paths" aria-label="Project path" placeholder="Api/Api.csproj">
      <datalist id="start-paths"></datalist></dd>
    <dt><label for="start-profile">Launch profile</label></dt><dd><input id="start-profile" name="launchProfile" value="${escapeHtml(resource.launchProfile ?? "")}" list="start-profiles"><datalist id="start-profiles"></datalist></dd>
    <dt><label for="start-port">Port</label></dt><dd><input id="start-port" name="port" type="number" min="1" max="65535" class="short" value="${escapeHtml(resource.port ?? "")}"></dd>
    <dt>Ready when</dt><dd class="checks-column">
      ${readyCheck("url", "URL answers", health.url ?? defaultUrl(context.app.name), Boolean(health.url))}
      ${readyCheck("log", "log shows", health.log ?? "", Boolean(health.log), "Bus started")}
      ${readyCheck("process", "process runs", health.process ?? "", Boolean(health.process))}</dd>
    <dt>Environment variables</dt><dd data-list="requiresEnv">${environment.map(([variable, value]) => environmentRow(variable, value)).join("")}${environmentRow("", "")}${iconButton("+", "Add", `data-add-row="requiresEnv"`)}</dd>
    <dt></dt><dd><label class="inline"><input type="checkbox" name="consumesBus" ${resource.consumesBus ? "checked" : ""}> Consumes the bus (adds the local broker)</label></dd>`;
}

function containerFields(context) {
  const resource = context.app.resource;
  const health = resource.health ?? {};

  return `
    <dt><label for="start-image">Image</label></dt><dd><input id="start-image" name="path" class="wide" value="${escapeHtml(resource.path ?? "")}"></dd>
    <dt>Port</dt><dd data-list="extraPorts">
      <div class="inline-fields"><input name="port" type="number" min="1" max="65535" class="short" aria-label="Port" value="${escapeHtml(resource.port ?? "")}"> → <input name="targetPort" type="number" min="1" max="65535" class="short" aria-label="Target port" value="${escapeHtml(resource.targetPort ?? "")}"></div>
      ${Object.entries(resource.extraPorts ?? {}).map(([name, mapping]) => extraPortRow(name, mapping)).join("")}${iconButton("+", "Add", `data-add-row="extraPorts"`)}</dd>
    <dt>Ready when</dt><dd class="checks-column">
      ${readyCheck("tcp", "port answers", health.tcp ?? resource.port ?? "", Boolean(health.tcp))}
      ${readyCheck("url", "URL answers", health.url ?? "", Boolean(health.url))}</dd>
    <dt>Mounts</dt><dd><details><summary>${escapeHtml(mountSummary(resource.mounts ?? []))}</summary><div data-list="mounts">${(resource.mounts ?? []).map(mountRow).join("")}${iconButton("+", "Add", `data-add-row="mounts"`)}</div></details></dd>`;
}

// The text field stays in place when unticked (disabled), so ticking a check moves nothing.
function readyCheck(name, label, value, isOn, placeholder = "") {
  return `<div class="inline-fields"><label class="inline"><input type="checkbox" name="ready-${name}" ${isOn ? "checked" : ""}> ${label}</label>
    <input name="health-${name}" value="${escapeHtml(value)}" aria-label="${label}" placeholder="${escapeHtml(placeholder)}" ${isOn ? "" : "disabled"}></div>`;
}

function environmentRow(variable, value) {
  return `<div class="inline-fields" data-row="requiresEnv"><input name="env-name" value="${escapeHtml(variable)}" placeholder="NAME" aria-label="Variable name"><input name="env-value" value="${escapeHtml(value)}" placeholder="value" aria-label="Variable value">${iconButton("✕", "Delete", "data-remove-row")}</div>`;
}

function extraPortRow(name, mapping) {
  return `<div class="inline-fields" data-row="extraPorts"><input name="extra-name" value="${escapeHtml(name)}" placeholder="name" aria-label="Port name"><input name="extra-port" type="number" class="short" value="${escapeHtml(mapping.port ?? "")}" aria-label="Port"> → <input name="extra-target" type="number" class="short" value="${escapeHtml(mapping.targetPort ?? "")}" aria-label="Target port">${iconButton("✕", "Delete", "data-remove-row")}</div>`;
}

function mountRow(mount) {
  return `<div class="inline-fields" data-row="mounts"><input name="mount-source" class="wide" value="${escapeHtml(mount.source ?? "")}" aria-label="Source"> → <input name="mount-target" class="wide" value="${escapeHtml(mount.target ?? "")}" aria-label="Target"><label class="inline"><input type="checkbox" name="mount-readonly" ${mount.readOnly ? "checked" : ""}> read-only</label>${iconButton("✕", "Delete", "data-remove-row")}</div>`;
}

const NEW_ROWS = { requiresEnv: () => environmentRow("", ""), extraPorts: () => extraPortRow("", {}), mounts: () => mountRow({}) };

function dependencyEditChip(app) {
  return `<span class="chip ref" data-chip="${escapeHtml(app)}">${escapeHtml(app)}${iconButton("✕", `Remove ${app}`, "data-remove-chip")}</span>`;
}

function hookEditChip(hook) {
  return `<span class="chip" data-chip="${escapeHtml(JSON.stringify(hook))}">${escapeHtml(hookName(hook))}${iconButton("✕", `Remove ${hookName(hook)}`, "data-remove-chip")}</span>`;
}

function addSelect(list, placeholder, choices) {
  return `<select data-add-chip="${list}" aria-label="${escapeHtml(placeholder)}"><option value="">${escapeHtml(placeholder)}</option>${optionsOf(choices)}</select>`;
}

function otherApps(context) {
  return context.config.apps.map((app) => app.name).filter((name) => name !== context.app.name);
}

function hookEditor(hooks, choices) {
  const summary = PHASES.map(([phase, label]) => `${label}: ${(hooks?.[phase] ?? []).length}`).join(" · ");
  const phases = PHASES.map(([phase, label]) => `<div class="inline-fields" data-list="hooks-${phase}"><span class="muted phase">${label}</span>${(hooks?.[phase] ?? []).map(hookEditChip).join("")}${addSelect(`hooks-${phase}`, "+ hook", choices)}</div>`);

  return `<details><summary>${escapeHtml(summary)}</summary>${phases.join("")}</details>`;
}

function editListClick(event) {
  const button = event.target.closest("button");

  if (!button) {
    return;
  }

  if (button.hasAttribute("data-remove-chip")) {
    button.closest("[data-chip]").remove();
  } else if (button.hasAttribute("data-remove-row")) {
    button.closest("[data-row]").remove();
  } else if (button.dataset.addRow) {
    button.insertAdjacentHTML("beforebegin", NEW_ROWS[button.dataset.addRow]());
  }
}

function editChange(event, form, context) {
  const element = event.target;

  if (element.name?.startsWith("ready-")) {
    form.elements[`health-${element.name.slice("ready-".length)}`].disabled = !element.checked;
  } else if (element.dataset.addChip) {
    addChip(element);
  } else if (element.name === "repo" || element.name === "path") {
    refreshProjectLists(form, context);
  }
}

function addChip(select) {
  const value = select.value;
  const isDependency = select.dataset.addChip === "dependsOn";

  select.value = "";

  if (!value) {
    return;
  }

  select.insertAdjacentHTML("beforebegin", isDependency ? dependencyEditChip(value) : hookEditChip(value));
}

// The paths map.json knows for the chosen repo, and the launch profiles of the chosen project.
async function refreshProjectLists(form, context) {
  const repo = form.elements.repo?.value;

  if (repo === undefined) {
    return;
  }

  const prefix = `${repo}/`;
  const paths = context.config.dependencies.projects.map((project) => project.project).filter((project) => project.startsWith(prefix));

  form.querySelector("#start-paths").innerHTML = paths.map((project) => `<option value="${escapeHtml(project.slice(prefix.length))}">`).join("");

  const path = form.elements.path.value.trim();
  const profiles = repo && path ? await api(`/config/launch-profiles?project=${encodeURIComponent(`${repo}/${path}`)}`) : [];

  form.querySelector("#start-profiles").innerHTML = profiles.map((profile) => `<option value="${escapeHtml(profile)}">`).join("");
}

// --- Save ---

async function saveStart(event, form, context) {
  event.preventDefault();

  const name = context.app.name;
  const fields = isContainer(context.app.resource) ? containerFieldsOf(form, context) : projectFieldsOf(form, context);
  const message = form.querySelector("[data-message]");
  const done = await submitChange(form.querySelector("button[type=submit]"), message, () => api(`/config/apps/${encodeURIComponent(name)}`, "PUT", { fields }), `${name} saved.`);

  if (done) {
    await context.reload(done, "start");
  }
}

function commonFieldsOf(form, context) {
  return {
    note: form.elements.note.value,
    path: form.elements.path.value,
    port: numberOf(form.elements.port.value),
    dependsOn: chipsOf(form, "dependsOn"),
    hooks: hooksOf(form, context.app.resource.hooks),
  };
}

function projectFieldsOf(form, context) {
  const fields = {
    ...commonFieldsOf(form, context),
    repo: form.elements.repo.value,
    launchProfile: form.elements.launchProfile.value,
    health: healthOf(form, context.app.resource.health, ["url", "log", "process"]),
    requiresEnv: Object.fromEntries(rowsOf(form, "requiresEnv").map((row) => [row.querySelector("[name=env-name]").value.trim(), row.querySelector("[name=env-value]").value]).filter(([variable]) => variable)),
    consumesBus: form.elements.consumesBus.checked,
  };

  return withStartedProject(fields, context.app);
}

// Only an app's own projects get their settings: a newly started project joins them (none leaves).
function withStartedProject(fields, app) {
  const project = fields.repo && fields.path.trim() ? `${fields.repo}/${fields.path.trim()}` : null;

  if (!project || app.projects.includes(project)) {
    return fields;
  }

  return { ...fields, configProjects: [...app.projects, project] };
}

function containerFieldsOf(form, context) {
  return {
    ...commonFieldsOf(form, context),
    targetPort: numberOf(form.elements.targetPort.value),
    extraPorts: Object.fromEntries(rowsOf(form, "extraPorts").map(extraPortOf).filter(([name]) => name)),
    health: healthOf(form, context.app.resource.health, ["tcp", "url"]),
    mounts: rowsOf(form, "mounts").map(mountOf).filter((mount) => mount.source && mount.target),
  };
}

function extraPortOf(row) {
  const mapping = { port: numberOf(row.querySelector("[name=extra-port]").value), targetPort: numberOf(row.querySelector("[name=extra-target]").value) };

  return [row.querySelector("[name=extra-name]").value.trim(), mapping.targetPort ? mapping : { port: mapping.port }];
}

function mountOf(row) {
  const mount = { source: row.querySelector("[name=mount-source]").value.trim(), target: row.querySelector("[name=mount-target]").value.trim() };

  return row.querySelector("[name=mount-readonly]").checked ? { ...mount, readOnly: true } : mount;
}

// Starts from the current health, so its keys keep their order and anyResponse stays as it is for a kept URL.
function healthOf(form, current, checks) {
  const health = { ...(current ?? {}) };

  checks.forEach((check) => setCheck(health, check, form.elements[`ready-${check}`].checked, form.elements[`health-${check}`].value.trim()));

  return health;
}

function setCheck(health, check, isOn, value) {
  const isNewUrl = check === "url" && isOn && value !== health.url;

  if (!isOn || !value) {
    delete health[check];
  } else {
    health[check] = check === "tcp" ? numberOf(value) : value;
  }

  if (check === "url" && !health.url) {
    delete health.anyResponse;
  } else if (isNewUrl) {
    health.anyResponse = true;
  }
}

// A hook added here is its name; one written as { name, path } stays exactly as it was.
function hooksOf(form, current) {
  const hooks = { ...(current ?? {}) };

  PHASES.forEach(([phase]) => { hooks[phase] = chipsOf(form, `hooks-${phase}`).map(parseHook); });

  return Object.fromEntries(Object.entries(hooks).filter(([, list]) => list.length > 0));
}

function parseHook(chip) {
  try {
    return JSON.parse(chip);
  } catch {
    return chip;
  }
}

function chipsOf(form, list) {
  return [...form.querySelectorAll(`[data-list="${list}"] [data-chip]`)].map((chip) => chip.dataset.chip);
}

function rowsOf(form, list) {
  return [...form.querySelectorAll(`[data-row="${list}"]`)];
}

function numberOf(text) {
  return String(text).trim() === "" ? null : Number(text);
}
