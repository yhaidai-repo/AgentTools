import { escapeRegex, linkPattern } from "./config.js";
import { api, byId, escapeHtml, linkChip } from "./core.js";

// What a start would refuse (the scripts' check per values file) and loose ends worth a look. "Where" opens what a problem
// is about: an app's links, a value, or the app itself; otherwise it names the file.
export async function renderProblems(section) {
  section.innerHTML = `<p class="muted">Checking with Use-DevSecrets.ps1 -Check…</p>`;

  const [problems, apps, files] = await Promise.all([api("/config/problems"), api("/config/apps"), api("/config/secrets")]);
  const errors = problems.filter((problem) => problem.level === "error");
  const names = { apps: longestFirst(apps.map((app) => app.name)), values: longestFirst(files.flatMap((file) => file.secrets.map((secret) => secret.name))) };

  updateProblemCount(errors.length);

  section.innerHTML = problems.length === 0
    ? `<div class="card"><p class="ok">No problems: every project resolves with every values file.</p></div>`
    : `<div class="card"><table><thead><tr><th>Level</th><th>Where</th><th>Problem</th></tr></thead><tbody>${problems.map((problem) => problemRow(problem, names)).join("")}</tbody></table></div>`;
}

function problemRow(problem, names) {
  return `<tr><td class="${problem.level}">${escapeHtml(problem.level)}</td><td class="nowrap">${whereOf(problem, names)}</td><td>${escapeHtml(problem.message)}</td></tr>`;
}

function whereOf(problem, names) {
  const linkApp = names.apps.find((app) => mentions(problem.message, linkPattern(app).source.slice(1, -1)));

  if (linkApp) {
    return linkChip(`${linkApp} · Links`, `apps/${linkApp}/links`);
  }

  const value = names.values.find((name) => mentions(problem.message, escapeRegex(name)));

  if (value) {
    return linkChip(`Values · ${value}`, `values/${value}`);
  }

  const app = names.apps.find((name) => mentions(problem.message, escapeRegex(name)));

  return app ? linkChip(app, `apps/${app}`) : `<span class="mono">${escapeHtml(problem.source)}</span>`;
}

// A whole name: not part of a longer one ("pvs-api" is not in "pvs-api-key").
function mentions(message, pattern) {
  return new RegExp(`(?<![\\w-])${pattern}(?![\\w-])`).test(message);
}

function longestFirst(names) {
  return [...new Set(names)].sort((first, second) => second.length - first.length);
}

function updateProblemCount(count) {
  byId("problem-count").hidden = count === 0;
  byId("problem-count").textContent = String(count);
}
