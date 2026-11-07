export interface LinkTarget {
  /** The link's resolved address (an anchor's `href` property). */
  href: string;
  target: string | null;
  download: boolean;
}

/** Whether following the link takes the viewer off the page they are on (a new tab, a download and a #hash do not). */
export function leavesPage(link: LinkTarget, currentHref: string): boolean {
  if (link.target === "_blank" || link.download) {
    return false;
  }

  const to = new URL(link.href);
  const from = new URL(currentHref);

  return to.origin !== from.origin || to.pathname !== from.pathname || to.search !== from.search;
}
