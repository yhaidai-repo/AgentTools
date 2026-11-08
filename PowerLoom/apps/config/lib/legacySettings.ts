type Params = Record<string, string | string[] | undefined>;

const TAB_ROUTES: Record<string, string> = {
  ado: "/integrations",
  github: "/integrations",
  sync: "/sync",
  repos: "/repos",
  data: "/data",
  devhub: "/devhub",
  agents: "/agents",
  ai: "/ai",
};

// Where an old /settings?tab=X link goes now (Management redirects its /settings here; bookmarks): the page of that area,
// with the other query values (show, drive) kept. No tab, or an unknown one, goes to Integrations, the old first tab.
export function legacySettingsTarget(params: Params): string {
  const { tab, ...rest } = params;
  const route = TAB_ROUTES[typeof tab === "string" ? tab : ""] ?? "/integrations";
  const query = new URLSearchParams(Object.entries(rest).filter((entry): entry is [string, string] => typeof entry[1] === "string"));

  return query.size > 0 ? `${route}?${query}` : route;
}
