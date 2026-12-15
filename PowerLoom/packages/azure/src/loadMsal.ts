type Msal = typeof import("@azure/msal-node");

let library: Promise<Msal> | undefined;

/** The Microsoft sign-in library, loaded on first use: a vault without an Azure sign-in never needs it. */
export function loadMsal(): Promise<Msal> {
  library ??= import("@azure/msal-node");

  return library;
}
