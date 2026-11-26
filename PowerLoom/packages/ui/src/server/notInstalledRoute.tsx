import { notFound } from "next/navigation";
import { NotInstalledPage } from "../components/NotInstalledPage";
import { isPowerLoomApp } from "../lib/appHref";
import { notInstalledCommand } from "./notInstalledCommand";

type NotInstalledParams = { params: Promise<{ app: string }> };

// The /not-installed/[app] page of every app, where links to an app that was not chosen at installation land (appHref);
// each app passes how it reads the current vault, which the install command names.
export function notInstalledRoute(currentVault: () => Promise<string | null>) {
  return async function NotInstalledRoute({ params }: NotInstalledParams) {
    const { app } = await params;

    if (!isPowerLoomApp(app)) {
      notFound();
    }

    return <NotInstalledPage app={app} command={notInstalledCommand(app, await currentVault())} />;
  };
}
