import { APPS_NOTE, CHOOSE_APPS_COMMAND } from "@/lib/appsNote";

// The foot of every page: what only the .env sets, and how to add or remove an app. (Confluence is a per-vault integration now:
// Integrations page.)
export function EnvLine() {
  return (
    <p className="env-line">
      From .env, restart to change: backlog vault <code>{process.env.VAULT_PATH ?? "not set"}</code> (a folder per vault). {APPS_NOTE} <code>{CHOOSE_APPS_COMMAND}</code> on the PC.
    </p>
  );
}
