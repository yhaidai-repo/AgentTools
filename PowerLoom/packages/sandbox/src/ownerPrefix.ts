// A stack of its own on a shared Docker host (the dev stack next to the live one) puts its prefix in front of every
// owner name it creates and sweeps, so a sweep by one stack never reaches another's stacks, browser cases or sandboxes.
// Empty (unset) keeps every owner name as it always was.
export const OWNER_PREFIX_ENV = "POWERLOOM_OWNER_PREFIX";

const ALLOWED = /^[A-Za-z0-9._-]*$/;

// Read at each call: the prefix is the process's environment. An owner name also ends up in folder names, URLs and
// Docker volume names, hence the narrow alphabet.
export function ownerPrefix(env: NodeJS.ProcessEnv = process.env): string {
  const prefix = (env[OWNER_PREFIX_ENV] ?? "").trim();

  if (!ALLOWED.test(prefix)) {
    throw new Error(`${OWNER_PREFIX_ENV} may hold only letters, digits, '.', '_' and '-'.`);
  }

  return prefix;
}
