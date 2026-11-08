import type { AnchorHTMLAttributes } from "react";

type ExternalLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "target" | "rel"> & { href: string };

// A link that leaves the current app (another PowerLoom app, Azure DevOps, GitHub, Confluence, any outside site): it opens
// a new tab, so the page the user is on stays where it was. Links to the app's own pages are plain Link or relative hrefs.
export function ExternalLink({ children, ...anchor }: ExternalLinkProps) {
  return <a {...anchor} target="_blank" rel="noreferrer">{children}</a>;
}
