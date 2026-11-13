import type { GitConfigValues } from "../models/GitConfigValues";

const BOOLEAN = /^(?:true|false)$/;
const REMOTE_URL = "remote.origin.url";

// Every key a `git clone --filter=blob:none --single-branch` of the runner's leaves in the config, with the values it can
// have, and the upstream settings its own `git worktree add` writes. Anything else was put there since. The `extensions.*`
// listed are the ones git needs to read the repo at all (its object and ref formats): dropped, the repo can not be read.
const CLONES_OWN: [RegExp, RegExp][] = [
  [/^core\.repositoryformatversion$/, /^[01]$/],
  [/^core\.bare$/, /^false$/],
  [/^core\.(?:filemode|symlinks|ignorecase|precomposeunicode|logallrefupdates)$/, BOOLEAN],
  [/^extensions\.partialclone$/, /^origin$/],
  [/^extensions\.(?:objectformat|compatobjectformat)$/, /^(?:sha1|sha256)$/],
  [/^extensions\.refstorage$/, /^(?:files|reftable)$/],
  [/^remote\.origin\.promisor$/, /^true$/],
  [/^remote\.origin\.partialclonefilter$/, /^blob:none$/],
  [/^remote\.origin\.fetch$/, /^\+refs\/heads\/[^:]+:refs\/remotes\/origin\/[^:]+$/],
  [/^branch\..+/, /.*/],
];

/** The values of the config that are not what the runner's own clone and worktrees write, by key. A key can hold several
 *  values (a second `fetch` spec next to the clone's own): only the foreign ones are listed, so the others stay. The remote's
 *  url, with `remoteUrl`, is the one value that must be exactly that; any other is foreign. */
export function foreignConfigValues(config: GitConfigValues, remoteUrl: string | null): GitConfigValues {
  const unwanted = Object.entries(config).map(([key, values]) => [key, values.filter((value) => !isClonesOwn(key, value, remoteUrl))] as const);

  return Object.fromEntries(unwanted.filter(([, values]) => values.length > 0));
}

function isClonesOwn(key: string, value: string, remoteUrl: string | null): boolean {
  if (key === REMOTE_URL) {
    return remoteUrl === null || value === remoteUrl;
  }

  const known = CLONES_OWN.find(([name]) => name.test(key));

  return known !== undefined && known[1].test(value);
}
