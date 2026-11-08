// An address that leaves the app: the apps hand the shared views relative paths for their own pages and absolute http(s)
// addresses for pages of the other apps.
export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}
