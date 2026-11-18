// The hosts a restore may reach when no pass names others (SANDBOX_PACKAGE_HOSTS unset): the registries of the ecosystems a restore knows (NuGet, npm, Deno's std and
// JSR). Download hosts a feed redirects to, and private feeds, are the vault's own entries.
export const DEFAULT_PACKAGE_HOSTS = "api.nuget.org,registry.npmjs.org,deno.land,*.deno.land,jsr.io,*.jsr.io";
