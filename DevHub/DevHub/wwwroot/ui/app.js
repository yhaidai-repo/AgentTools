import { renderApps } from "./apps.js";
import { TABS, byId, escapeHtml, forgetToken, saveToken, showTokenForm, token } from "./core.js";
import { renderProblems } from "./problems.js";
import { renderStack } from "./stack.js";
import { renderValues } from "./values.js";

// The DevHub UI: the local stack, the apps (manifest.json and their settings in map.json), the named values
// (values.*.json) and what the scripts would refuse. This file only switches tabs and holds the token. The hash names the
// tab and what in it: "#apps/pvs-api/links", "#values/vapi-key".

const loaders = { stack: renderStack, apps: renderApps, values: renderValues, problems: renderProblems };

async function openTab(tab, route) {
  byId("token-form").hidden = true;
  byId("tabs").hidden = false;
  byId("sign-out").hidden = false;
  TABS.forEach((name) => { byId(name).hidden = name !== tab; });
  document.querySelectorAll("nav button").forEach((button) => button.classList.toggle("active", button.dataset.tab === tab));
  document.querySelectorAll("nav button").forEach((button) => button.setAttribute("aria-current", button.dataset.tab === tab ? "page" : "false"));

  const section = byId(tab);

  section.innerHTML = `<p class="muted">Loading…</p>`;

  try {
    await loaders[tab](section, route);
  } catch (error) {
    if (error.message !== "unauthorized") {
      section.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`;
    }
  }
}

function fromHash() {
  const [tab, ...route] = decodedHash().split("/");

  return TABS.includes(tab) ? { tab, route: route.join("/") } : { tab: TABS[0], route: "" };
}

// A hand-typed hash with a stray "%" opens the first tab instead of failing.
function decodedHash() {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
}

function openFromHash() {
  const { tab, route } = fromHash();

  return openTab(tab, route);
}

window.addEventListener("hashchange", () => {
  if (token()) {
    openFromHash();
  }
});

byId("token-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  saveToken(byId("token").value.trim());
  byId("token").value = "";
  await openFromHash();
});

byId("sign-out").addEventListener("click", () => {
  forgetToken();
  showTokenForm();
});

// A tab button sets the hash; clicking the open tab again reloads it.
document.querySelectorAll("nav button").forEach((button) => button.addEventListener("click", () => {
  if (location.hash === `#${button.dataset.tab}`) {
    openTab(button.dataset.tab, "");
  } else {
    location.hash = button.dataset.tab;
  }
}));

if (token()) {
  openFromHash();
} else {
  showTokenForm();
}
