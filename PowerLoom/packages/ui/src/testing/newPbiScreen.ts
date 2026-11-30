import type { ReactNode } from "react";
import { componentScreen, fieldNames, find, linkPort, shown, textOf } from "./componentScreen";
import { loadModule } from "./moduleLoader";

// What both apps' New PBI show and send: each app's tests check its own page and action against these, so the two stay
// the same without reading each other's files.
export const PBI_FIELDS = ["title", "descriptionMd", "acceptanceCriteriaMd", "type", "priority", "parent", "files"];
export const BUG_FIELDS = ["title", "reproStepsMd", "expectedResultMd", "actualResultMd", "type", "priority", "parent", "files"];

/** The shared package as an app's page imports it, running on a test screen's `react`. */
export function newPbiUiPort(react: unknown) {
  const ports = { react, "next/link": linkPort };
  const source = (path: string) => loadModule(new URL(path, import.meta.url), ports);

  return {
    ...source("../pbi/NewPbiForm.tsx"),
    ...source("../tasks/TaskForm.tsx"),
    ...source("../components/Field.tsx"),
    appHref: (_app: string, base: string, path: string) => `${base}${path}`,
  };
}

/** What an app's New PBI page shows for a PBI and a bug; `pageOf` builds the page on the screen's `react`. */
export async function shownNewPbi(pageOf: (react: unknown) => () => ReactNode) {
  const screen = componentScreen();
  const element = pageOf(screen.reactPort);
  const opened = await screen.render(element());

  find(opened, "button", (button) => textOf(button) === "PBI").props.onClick();

  const pbi = await screen.render(element());

  find(pbi, "button", (button) => textOf(button) === "Bug").props.onClick();

  const bug = await screen.render(element());

  return {
    pbiFields: fieldNames(pbi),
    bugFields: fieldNames(bug),
    repos: shown(pbi).filter((node) => node.props.className === "repo-chip").map(textOf),
    cancel: find(pbi, "a", (link) => textOf(link) === "Cancel").props.href,
  };
}

/** The backend behind a New PBI action, keeping what it was sent. */
export function recordingPbiBackend() {
  const sent: unknown[] = [];
  const powerloom = {
    createPbi: async (input: unknown) => (sent.push(input), { ok: true, value: { adoId: 9 } }),
    savePbiRepos: async (adoId: number, repos: string[]) => (sent.push({ adoId, repos }), { ok: true, value: repos.length }),
  };

  return { sent: () => JSON.parse(JSON.stringify(sent)), context: () => ({ powerloom, actor: "human" }) };
}

export function filledBugForm(): FormData {
  const form = new FormData();
  const fields = [["title", "Save fails"], ["type", "Bug"], ["priority", "3"], ["parent", "#102"], ["repo", "repo-one"], ["repo", "repo-two"], ["reproStepsMd", "Press save"]];

  for (const [name, value] of fields) {
    form.append(name, value);
  }

  return form;
}

/** What the backend receives for `filledBugForm`, in the vault "synthetic". */
export const SENT_FOR_FILLED_BUG = [
  { vault: "synthetic", title: "Save fails", type: "Bug", priority: 3, descriptionMd: "### Repro steps\n\nPress save", acceptanceCriteriaMd: null, parentId: 102 },
  { adoId: 9, repos: ["repo-one", "repo-two"] },
];
