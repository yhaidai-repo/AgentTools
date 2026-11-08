import Link from "next/link";
import type { ReactNode } from "react";
import { isExternalHref } from "../lib/isExternalHref";
import { ExternalLink } from "./ExternalLink";

interface HrefLinkProps {
  href: string;
  className?: string;
  title?: string;
  /** Render a plain anchor (a full page load) for the app's own pages, e.g. for files to download. */
  plain?: boolean;
  children: ReactNode;
}

// A link to an address an app gave the shared views: its own pages stay in this tab, a page of another app opens a new one.
export function HrefLink({ href, className, title, plain, children }: HrefLinkProps) {
  if (isExternalHref(href)) {
    return <ExternalLink href={href} className={className} title={title}>{children}</ExternalLink>;
  }

  return plain ? <a href={href} className={className} title={title}>{children}</a> : <Link href={href} className={className} title={title}>{children}</Link>;
}
