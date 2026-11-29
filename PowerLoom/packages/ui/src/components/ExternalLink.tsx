"use client";

import { type AnchorHTMLAttributes, useEffect, useState } from "react";
import { withBrowserHost } from "../lib/browserHost";

type ExternalLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "target" | "rel"> & { href: string };

// A link that leaves the current app (another PowerLoom app, Azure DevOps, GitHub, Confluence, any outside site): it opens
// a new tab, so the page the user is on stays where it was. Links to the app's own pages are plain Link or relative hrefs.
// A link to another app on this PC keeps the host name of this page, so the chosen vault (a cookie) carries over; the
// server renders the configured address and the browser corrects it after hydration.
export function ExternalLink({ children, href, ...anchor }: ExternalLinkProps) {
  const [browserHref, setBrowserHref] = useState(href);

  useEffect(() => {
    setBrowserHref(withBrowserHost(href, window.location.hostname));
  }, [href]);

  return <a href={browserHref} {...anchor} target="_blank" rel="noreferrer">{children}</a>;
}
