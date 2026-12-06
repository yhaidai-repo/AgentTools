import { READ_ONLY_VALUES, isInherited } from "./config.js";
import { api, escapeHtml, iconButton } from "./core.js";

// One named value in one values file, as a table cell: masked, with Show, Copy, Replace and Delete as icons. Used by the
// Values tab and each app's Links. The value itself is fetched only on Show or Copy.

const MASK = "••••••••";

// withCopyAndDelete: the Values tab; an app's links only show and replace. absentWord: what a value the file lacks shows.
export function valueCell(config, file, name, { withCopyAndDelete, absentWord }) {
  const secret = config.values.get(name)?.[file];
  const ids = `data-file="${escapeHtml(file)}" data-name="${escapeHtml(name)}"`;

  if (!secret && READ_ONLY_VALUES.includes(name)) {
    return `<span class="muted">—</span>`;
  }

  if (!secret) {
    const word = isInherited(config, file, name) ? "—" : absentWord;
    const css = word === "—" ? "muted" : "warning";

    return `<span class="${css}">${escapeHtml(word)}</span>${iconButton("✎", "Add", `data-act="replace" ${ids}`)}`;
  }

  return `${stateOf(secret)}${actionsOf(name, ids, withCopyAndDelete)}`;
}

function stateOf(secret) {
  if (secret.state === "set") {
    return `<span class="muted mono" data-value-text>${MASK}</span>`;
  }

  return `<span class="warning" data-value-text>${escapeHtml(secret.state)}</span>`;
}

function actionsOf(name, ids, withCopyAndDelete) {
  const show = iconButton("◉", "Show", `data-act="show" ${ids}`);
  const copy = withCopyAndDelete ? iconButton("⧉", "Copy", `data-act="copy" ${ids}`) : "";

  if (READ_ONLY_VALUES.includes(name)) {
    return `${show}${copy}<span class="muted" title="Change it in the file, restart DevHub, update PowerLoom's DevHub settings">read-only</span>`;
  }

  const remove = withCopyAndDelete ? iconButton("✕", "Delete", `data-act="delete" ${ids}`) : "";

  return `${show}${copy}${iconButton("✎", "Replace", `data-act="replace" ${ids}`)}${remove}`;
}

// One click handler for every value cell in the container. changed(message, isError) draws the page again.
export function bindValueCells(container, changed) {
  container.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-act]");

    if (!button || !container.contains(button)) {
      return;
    }

    const actions = { show: showValue, copy: copyValue, replace: openEditor, delete: deleteValue };

    actions[button.dataset.act](button, changed);
  });
}

async function readValue(button) {
  const { file, name } = button.dataset;

  return (await api(`/config/secrets/${encodeURIComponent(file)}/${encodeURIComponent(name)}`)).value;
}

async function showValue(button) {
  const text = button.parentElement.querySelector("[data-value-text]");
  const isShown = button.getAttribute("aria-pressed") === "true";

  text.textContent = isShown ? MASK : await readValue(button);
  text.classList.toggle("secret-value", !isShown);
  button.setAttribute("aria-pressed", String(!isShown));
  button.title = isShown ? "Show" : "Hide";
  button.setAttribute("aria-label", button.title);
}

async function copyValue(button) {
  await navigator.clipboard.writeText(await readValue(button));
  button.title = "Copied";
  setTimeout(() => { button.title = "Copy"; }, 1500);
}

// The editor opens in a row under the value's row; Cancel or Escape closes it and returns to the button.
function openEditor(button, changed) {
  const { file, name } = button.dataset;
  const row = button.closest("tr");

  row.parentElement.querySelectorAll("tr.editor").forEach((editor) => editor.remove());
  row.insertAdjacentHTML("afterend", `
    <tr class="editor"><td colspan="${row.children.length}">
      <form class="toolbar">
        <input name="value" type="password" autocomplete="off" placeholder="new value" aria-label="${escapeHtml(name)} in values.${escapeHtml(file)}.json">
        <button type="submit" class="small">Save</button>
        <button type="button" class="small secondary" data-cancel>Cancel</button>
      </form>
    </td></tr>`);

  const editor = row.nextElementSibling;
  const form = editor.querySelector("form");
  const close = () => { editor.remove(); button.focus(); };

  form.querySelector("[data-cancel]").addEventListener("click", close);
  form.addEventListener("keydown", (event) => { if (event.key === "Escape") { close(); } });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveValue(file, name, form.elements.value.value, changed);
  });
  form.elements.value.focus();
}

export async function saveValue(file, name, value, changed) {
  try {
    await api(`/config/secrets/${encodeURIComponent(file)}/${encodeURIComponent(name)}`, "PUT", { value });
    await changed(`${name} saved in values.${file}.json.`, false);
  } catch (error) {
    await changed(error.message, true);
  }
}

async function deleteValue(button, changed) {
  const { file, name } = button.dataset;

  if (!confirm(`Delete ${name} from values.${file}.json? A backup of the file is kept.`)) {
    return;
  }

  try {
    await api(`/config/secrets/${encodeURIComponent(file)}/${encodeURIComponent(name)}`, "DELETE");
    await changed(`${name} deleted from values.${file}.json.`, false);
  } catch (error) {
    await changed(error.message, true);
  }
}
