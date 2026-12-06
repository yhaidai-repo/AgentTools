import { PARTS, linkOwner, linkPattern, projectsOf } from "./config.js";
import { addSelect, api, escapeHtml, iconButton, linkChip, optionsOf, shortProject, submitChange } from "./core.js";

// An app's Settings section: the config keys of its projects (map.json). A setting reads a named value, or calls another
// app: that app's link ("vapi url-2" reads the value "vapi-url-2"). The editor opens under the setting's own row. The
// app's projects are its "configProjects": one is added from the projects of map.json no app lists, and taken off with its
// settings kept in map.json.

export function renderSettings(target, context) {
  const projects = projectsOf(context.config, context.app.name);
  const free = freeProjects(context.config);

  target.hidden = projects.length === 0 && free.length === 0;

  if (target.hidden) {
    return;
  }

  const count = projects.reduce((total, project) => total + project.settings.length, 0);

  target.innerHTML = `
    <div class="section-head"><h3>Settings</h3><span class="muted">${count}</span>${projects.length > 0 ? `<button type="button" class="small push" data-add>Add setting</button>` : ""}</div>
    <div class="project-list"><span class="muted">Projects</span>${projects.map((project) => projectChip(project.project, projectLabel(project.project, projects), context.app)).join("")}${free.length > 0 ? addSelect("data-add-project", "+ project", free, "Add project") : ""}</div>
    <div data-add-form></div>
    <p role="status" data-message></p>
    ${projects.map((project) => projectTable(project, projects)).join("")}
    <datalist id="setting-values">${valueNames(context.config).map((name) => `<option value="${escapeHtml(name)}">`).join("")}</datalist>`;

  target.querySelector("[data-add]")?.addEventListener("click", (event) => openAddForm(target, context, event.currentTarget));
  target.querySelector("[data-add-project]")?.addEventListener("change", (event) => addProject(event.currentTarget, target, context));
  target.addEventListener("click", (event) => rowAction(event, target, context));
}

// The projects of map.json that no app lists yet.
function freeProjects(config) {
  return config.dependencies.projects.filter((project) => !project.app).map((project) => project.project);
}

// The file name, or the whole path when another project of the app has the same file name (two repos).
function projectLabel(project, projects) {
  const isShared = projects.filter((entry) => shortProject(entry.project) === shortProject(project)).length > 1;

  return isShared ? project : shortProject(project);
}

// The project an app starts can't be taken off it: the server refuses, so the ✕ says why instead.
function projectChip(project, label, app) {
  const isStarted = app.run?.project === project;
  const remove = isStarted
    ? iconButton("✕", `${app.name} starts ${label}: change what it starts first`, "disabled")
    : iconButton("✕", `Remove ${label}`, `data-act="remove-project" data-project="${escapeHtml(project)}"`);

  return `<span class="chip" title="${escapeHtml(project)}">${escapeHtml(label)}${remove}</span>`;
}

function valueNames(config) {
  return [...config.values.keys()].filter((name) => !linkOwner(config, name));
}

function projectTable(project, projects) {
  if (project.settings.length === 0) {
    return "";
  }

  const heading = projects.length > 1 ? `<h4 class="mono" title="${escapeHtml(project.project)}">${escapeHtml(projectLabel(project.project, projects))}</h4>` : "";

  return `${heading}<table><thead><tr><th>Key</th><th>Source</th><th></th></tr></thead><tbody>${project.settings.map((setting) => settingRow(project.project, setting)).join("")}</tbody></table>`;
}

function settingRow(project, setting) {
  const ids = `data-project="${escapeHtml(project)}" data-key="${escapeHtml(setting.key)}"`;

  return `
    <tr>
      <td class="mono">${escapeHtml(setting.key)}</td>
      <td>${sourceChip(setting)}</td>
      <td class="row-icons">${iconButton("✎", "Edit", `data-act="edit" ${ids}`)}${iconButton("✕", "Delete", `data-act="delete" ${ids}`)}</td>
    </tr>`;
}

function sourceChip(setting) {
  if (!setting.service) {
    return linkChip(setting.valueName, `values/${setting.valueName}`);
  }

  return linkChip(`${setting.service} ${linkOf(setting)}`, `apps/${setting.service}/links`);
}

// "vapi-url-2" of the app vapi → "url-2".
function linkOf(setting) {
  return setting.endpoint.slice(setting.service.length + 1);
}

function rowAction(event, target, context) {
  const button = event.target.closest("button[data-act]");

  if (!button) {
    return;
  }

  const { project, key } = button.dataset;

  if (button.dataset.act === "remove-project") {
    removeProject(button, target, context, project);

    return;
  }

  const setting = projectsOf(context.config, context.app.name).find((entry) => entry.project === project).settings.find((entry) => entry.key === key);

  if (button.dataset.act === "edit") {
    openEditForm(button, context, project, setting);
  } else {
    deleteSetting(button, target, context, project, key);
  }
}

// --- Editor ---

function openAddForm(target, context, opener) {
  const holder = target.querySelector("[data-add-form]");

  holder.innerHTML = settingForm(context, null, null);
  bindForm(holder.querySelector("form"), context, null, () => { holder.innerHTML = ""; opener.focus(); });
}

function openEditForm(button, context, project, setting) {
  const row = button.closest("tr");

  row.parentElement.querySelectorAll("tr.editor").forEach((editor) => editor.remove());
  row.insertAdjacentHTML("afterend", `<tr class="editor"><td colspan="3">${settingForm(context, project, setting)}</td></tr>`);

  const editor = row.nextElementSibling;

  bindForm(editor.querySelector("form"), context, setting, () => { editor.remove(); button.focus(); });
}

function settingForm(context, project, setting) {
  const projects = projectsOf(context.config, context.app.name).map((entry) => entry.project);
  const isCall = Boolean(setting?.service);
  const projectField = project || projects.length === 1
    ? `<input type="hidden" name="project" value="${escapeHtml(project ?? projects[0])}">`
    : `<label>Project<select name="project">${optionsOf(projects)}</select></label>`;

  return `
    <form class="setting-form">
      <div class="form-grid">
        ${projectField}
        <label>Key<input name="key" value="${escapeHtml(setting?.key ?? "")}" ${setting ? "readonly" : ""} placeholder="ConnectionStrings:cache" required></label>
        <div class="inline-fields">
          <label class="inline"><input type="radio" name="source" value="value" ${isCall ? "" : "checked"}> A named value</label>
          <label class="inline"><input type="radio" name="source" value="call" ${isCall ? "checked" : ""}> A call to an app</label>
        </div>
        <label data-source="value">Value name<input name="valueName" value="${escapeHtml(setting?.valueName ?? "")}" list="setting-values"></label>
        <label data-source="call">App<select name="service">${optionsOf(context.config.apps.map((app) => app.name), setting?.service)}</select></label>
        <label data-source="call">Link<select name="link"></select></label>
      </div>
      <div class="toolbar"><button type="submit" class="small">Save</button><button type="button" class="small secondary" data-cancel>Cancel</button></div>
      <p role="status" data-message></p>
    </form>`;
}

function bindForm(form, context, setting, close) {
  form.querySelectorAll("input[name=source]").forEach((radio) => radio.addEventListener("change", () => showSource(form)));
  form.elements.service.addEventListener("change", () => fillLinks(form, context, null));
  form.querySelector("[data-cancel]").addEventListener("click", close);
  form.addEventListener("keydown", (event) => { if (event.key === "Escape") { close(); } });
  form.addEventListener("submit", (event) => saveSetting(event, form, context));
  fillLinks(form, context, setting?.service ? linkOf(setting) : null);
  showSource(form);
  (form.elements.key.readOnly ? form.querySelector("input[name=source]:checked") : form.elements.key).focus();
}

function showSource(form) {
  const source = new FormData(form).get("source");

  form.querySelectorAll("[data-source]").forEach((field) => { field.hidden = field.dataset.source !== source; });
}

// The app's parts, and the further addresses its values already have ("url-2").
function fillLinks(form, context, selected) {
  const app = form.elements.service.value;
  const pattern = linkPattern(app);
  const existing = [...context.config.values.keys()].filter((name) => pattern.test(name)).map((name) => name.slice(app.length + 1));
  const links = [...new Set([...PARTS, ...existing])];

  form.elements.link.innerHTML = optionsOf(links, selected ?? "url");
}

// "url-2" → part url, instance 2.
function settingRequest(form) {
  const data = new FormData(form);
  const isCall = data.get("source") === "call";
  const [part, instance] = String(data.get("link")).split("-");

  return {
    project: data.get("project"),
    key: String(data.get("key")).trim(),
    valueName: isCall ? null : String(data.get("valueName")).trim(),
    service: isCall ? data.get("service") : null,
    part: isCall ? part : null,
    instance: isCall ? Number(instance ?? 1) : null,
  };
}

async function saveSetting(event, form, context) {
  event.preventDefault();

  const request = settingRequest(form);
  const done = await submitChange(form.querySelector("button[type=submit]"), form.querySelector("[data-message]"), () => api("/config/settings", "PUT", request), `${request.key} saved.`);

  if (done) {
    await context.reload(done, "settings");
  }
}

async function deleteSetting(button, target, context, project, key) {
  if (!confirm(`Delete ${key} from ${project}?`)) {
    return;
  }

  const done = await submitChange(button, target.querySelector("[data-message]"), () => api(`/config/settings?project=${encodeURIComponent(project)}&key=${encodeURIComponent(key)}`, "DELETE"), `${key} deleted.`);

  if (done) {
    await context.reload(done, "settings");
  }
}

// --- Projects ---

async function saveProjects(target, context, projects, success) {
  const request = { fields: { configProjects: projects } };
  const controls = [...target.querySelectorAll(".project-list select, .project-list button")];

  controls.forEach((control) => { control.disabled = true; });

  const done = await submitChange(document.createElement("button"), target.querySelector("[data-message]"), () => api(`/config/apps/${encodeURIComponent(context.app.name)}`, "PUT", request), success);

  controls.forEach((control) => { control.disabled = false; });

  if (done) {
    await context.reload(done, "settings");
  }
}

async function addProject(select, target, context) {
  const project = select.value;

  if (!project) {
    return;
  }

  await saveProjects(target, context, [...context.app.projects, project], `${shortProject(project)} added.`);
}

async function removeProject(button, target, context, project) {
  const count = projectsOf(context.config, context.app.name).find((entry) => entry.project === project).settings.length;

  if (count > 0 && !confirm(`Remove ${shortProject(project)}? Its settings stay in map.json, but ${context.app.name} no longer gets them.`)) {
    return;
  }

  await saveProjects(target, context, context.app.projects.filter((entry) => entry !== project), `${shortProject(project)} removed.`);
}
