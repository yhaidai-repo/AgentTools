import { renderCalls, renderLinks } from "./app-links.js";
import { renderSettings } from "./app-settings.js";
import { renderStart } from "./app-start.js";
import { loadConfig } from "./config.js";
import { api, byId, escapeHtml, optionsOf, showMessage, submitChange } from "./core.js";

// The Apps tab: the apps of manifest.json on the left, the chosen one's page on the right ("#apps/<name>", a section with
// "#apps/<name>/<section>"). A page has four sections: Start, Settings, Calls, Links. A save is checked by the scripts
// first and refused when it would break a start.

const SECTIONS = { start: renderStart, settings: renderSettings, calls: renderCalls, links: renderLinks };
const TYPES = ["dotnet", "container"];

let config = null;

export async function renderApps(section, route) {
  const [name, part] = (route ?? "").split("/");

  config = await loadConfig();

  const app = config.apps.find((entry) => entry.name === name) ?? config.apps[0] ?? null;

  section.innerHTML = `
    <div class="master-detail">
      <nav class="card app-list" aria-label="Apps">
        <input id="app-filter" placeholder="Filter" aria-label="Filter apps">
        <ul id="app-links"></ul>
        <button type="button" id="add-app" class="small">Add app</button>
      </nav>
      <div id="app-page"></div>
    </div>`;

  byId("app-filter").addEventListener("input", () => drawList(app?.name));
  byId("add-app").addEventListener("click", openAddForm);
  drawList(app?.name);
  drawPage(app);
  focusSection(part);
}

function drawList(selected) {
  const filter = byId("app-filter").value.trim().toLowerCase();
  const apps = config.apps.filter((app) => !filter || app.name.includes(filter));

  byId("app-links").innerHTML = apps.map((app) => `
    <li><a href="#apps/${escapeHtml(app.name)}" ${app.name === selected ? `aria-current="page"` : ""}>${escapeHtml(app.name)}${app.resource.type === "container" ? `<small>container</small>` : ""}</a></li>`).join("");
}

function drawPage(app) {
  const page = byId("app-page");

  if (!app) {
    page.innerHTML = "";

    return;
  }

  page.innerHTML = `
    <div class="toolbar page-head">
      <h2>${escapeHtml(app.name)}</h2>
      <span class="muted">${escapeHtml(app.note ?? "")}</span>
      <button type="button" id="delete-app" class="small secondary push">Delete</button>
    </div>
    <p id="app-message" role="status"></p>
    ${Object.keys(SECTIONS).map((key) => `<section class="card" id="section-${key}"></section>`).join("")}`;

  const context = { config, app, reload: (message, section, isError = false) => reloadPage(app.name, message, section, isError) };

  Object.entries(SECTIONS).forEach(([key, render]) => render(byId(`section-${key}`), context));
  byId("delete-app").addEventListener("click", (event) => deleteApp(event.currentTarget, app.name));
}

// After a save: the page again, with the outcome in the section that saved.
async function reloadPage(name, message, section, isError) {
  await renderApps(byId("apps"), name);

  const target = byId(`section-${section}`)?.querySelector("[data-message]") ?? byId("app-message");

  showMessage(target, message, isError);
}

// A link from another tab ("pvs-api · Links" on Problems) lands on that section.
function focusSection(part) {
  const target = part ? byId(`section-${part}`) : null;

  if (!target || target.hidden) {
    return;
  }

  target.tabIndex = -1;
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
}

// --- Add and delete ---

function openAddForm() {
  byId("app-page").innerHTML = `
    <form class="card" id="add-app-form">
      <h2>Add app</h2>
      <div class="form-grid">
        <label>Name<input name="name" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="64" required></label>
        <label>Type<select name="type">${optionsOf(TYPES, "dotnet")}</select></label>
      </div>
      <div class="toolbar"><button type="submit" class="small">Save</button><button type="button" class="small secondary" data-cancel>Cancel</button></div>
      <p role="status" data-message></p>
    </form>`;

  const form = byId("add-app-form");
  const close = () => renderApps(byId("apps"), "").then(() => byId("add-app").focus());

  form.querySelector("[data-cancel]").addEventListener("click", close);
  form.addEventListener("keydown", (event) => { if (event.key === "Escape") { close(); } });
  form.addEventListener("submit", (event) => addApp(event, form));
  form.elements.name.focus();
}

async function addApp(event, form) {
  event.preventDefault();

  const name = form.elements.name.value.trim();
  const fields = { type: form.elements.type.value };
  const done = await submitChange(form.querySelector("button[type=submit]"), form.querySelector("[data-message]"), () => api(`/config/apps/${encodeURIComponent(name)}`, "PUT", { fields, isNew: true }), `${name} saved.`);

  if (done) {
    openApp(name);
  }
}

async function deleteApp(button, name) {
  if (!confirm(`Delete the app ${name} from manifest.json? Its projects stay in map.json.`)) {
    return;
  }

  const done = await submitChange(button, byId("app-message"), () => api(`/config/apps/${encodeURIComponent(name)}`, "DELETE"), `${name} deleted.`);

  if (done) {
    openApp("");
  }
}

// The hash drives the page; the same hash again fires no hashchange, so the page is drawn here then.
function openApp(name) {
  const hash = name ? `#apps/${name}` : "#apps";

  if (location.hash === hash) {
    renderApps(byId("apps"), name);

    return;
  }

  location.hash = hash;
}
