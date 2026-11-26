import { appName } from "../lib/appHref";
import type { PowerLoomApp } from "../models/PowerLoomApp";
import { CopyButton } from "./CopyButton";

// What a link to an app that was not chosen at installation opens, in the app the user is in: which app is missing and the
// command that installs it (user decision 2026-11-26: no install button, PowerLoom gets no control of Docker).
export function NotInstalledPage({ app, command }: { app: PowerLoomApp; command: string }) {
  const name = appName(app);

  return (
    <>
      <h1>{name} is not installed</h1>
      <div className="card">
        <p>{name} was not chosen when PowerLoom was installed, so this link has nowhere to go.</p>
        <p>To install it, run this in PowerShell, in the PowerLoom folder of the repository. It keeps what is installed now and adds this app; the vault it names stays as it is.</p>
        <pre><code>{command}</code></pre>
        <CopyButton text={command} />
      </div>
    </>
  );
}
