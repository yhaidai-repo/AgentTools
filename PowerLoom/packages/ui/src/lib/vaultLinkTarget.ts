export interface VaultLinkTarget {
  /** The page without the `vault` parameter: a path on this origin, never a full address. */
  path: string;
  /** The vault to select; null when the link names one this install doesn't have, so the page opens as it would without it. */
  vault: string | null;
}

// A page link may carry `?vault=<name>` so it opens in the vault the link was made for (the MCP tools' page links).
export function vaultLinkTarget(pathname: string, search: URLSearchParams, knownVaults: string[]): VaultLinkTarget {
  const requested = search.get("vault") ?? "";
  const rest = new URLSearchParams(search);

  rest.delete("vault");

  return { path: `${sameOriginPath(pathname)}${rest.size > 0 ? `?${rest}` : ""}`, vault: knownVaults.includes(requested) ? requested : null };
}

// One leading slash only: "//host/x" would send the browser to another site.
function sameOriginPath(pathname: string): string {
  return `/${pathname.replace(/^[/\\]+/, "")}`;
}
