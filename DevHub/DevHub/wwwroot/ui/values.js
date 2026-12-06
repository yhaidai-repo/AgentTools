import { linkOwner, loadConfig, readersOf } from "./config.js";
import { byId, escapeHtml, linkChip, optionsOf, showMessage } from "./core.js";
import { bindValueCells, saveValue, valueCell } from "./value-cells.js";

// Every named value that is not an app's link (those are on the app's page), one column per values file, so what a file
// overrides or lacks shows at a glance. "#values/<name>" opens the tab filtered to that value.

let config = null;

export async function renderValues(section, route) {
  config = await loadConfig();

  section.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="value-filter" placeholder="Filter by name or setting" aria-label="Filter by name or setting">
        <button type="button" id="add-value" class="push">Add value</button>
      </div>
      <div id="add-value-form"></div>
      <p id="values-message" role="status"></p>
      <div id="value-table"></div>
    </div>`;

  const filter = byId("value-filter");

  filter.value = route ?? "";
  filter.addEventListener("input", drawTable);
  byId("add-value").addEventListener("click", openAddForm);
  bindValueCells(byId("value-table"), reloadValues);
  drawTable();
}

async function reloadValues(message, isError) {
  const filter = byId("value-filter").value;

  await renderValues(byId("values"), filter);
  showMessage(byId("values-message"), message, isError);
}

function drawTable() {
  const filter = byId("value-filter").value.trim().toLowerCase();
  const names = [...config.values.keys()].filter((name) => !linkOwner(config, name) && matches(name, filter));
  const files = config.files.map((file) => file.file);

  byId("value-table").innerHTML = names.length === 0
    ? `<p class="muted">No values${filter ? " match" : ""}.</p>`
    : `<table><thead><tr><th>Name</th>${files.map((file) => `<th>${escapeHtml(file)}</th>`).join("")}<th>Used by</th></tr></thead><tbody>${names.map((name) => valueRow(name, files)).join("")}</tbody></table>`;
}

function matches(name, filter) {
  return !filter || name.includes(filter) || usedBy(name).some((use) => use.toLowerCase().includes(filter));
}

function usedBy(name) {
  return Object.values(config.values.get(name))[0]?.usedBy ?? [];
}

function valueRow(name, files) {
  const cells = files.map((file) => `<td class="nowrap">${valueCell(config, file, name, { withCopyAndDelete: true, absentWord: "—" })}</td>`).join("");

  return `<tr><td class="mono nowrap">${escapeHtml(name)}</td>${cells}<td>${readersCell(name)}</td></tr>`;
}

function readersCell(name) {
  const readers = readersOf(config, usedBy(name));

  if (readers.length === 0) {
    return `<span class="warning">unused</span>`;
  }

  return readers.map((reader) => reader.app ? linkChip(reader.app, `apps/${reader.app}`) : `<span class="chip">${escapeHtml(reader.text)}</span>`).join("");
}

// --- Add value ---

function openAddForm() {
  const target = byId("add-value-form");

  target.innerHTML = `
    <form class="toolbar">
      <input name="name" placeholder="new-value-name" aria-label="Name" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="64" required>
      <select name="file" aria-label="Values file">${optionsOf(config.files.map((file) => file.file), "local")}</select>
      <input name="value" type="password" autocomplete="off" placeholder="value" aria-label="Value">
      <button type="submit" class="small">Save</button>
      <button type="button" class="small secondary" data-cancel>Cancel</button>
    </form>`;

  const form = target.querySelector("form");
  const close = () => { target.innerHTML = ""; byId("add-value").focus(); };

  form.querySelector("[data-cancel]").addEventListener("click", close);
  form.addEventListener("keydown", (event) => { if (event.key === "Escape") { close(); } });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveValue(form.elements.file.value, form.elements.name.value.trim(), form.elements.value.value, reloadValues);
  });
  form.elements.name.focus();
}
