// The folder every sandbox works in; the only writable place besides /tmp and the home folder.
export const WORKSPACE = "/workspace";

// Where a sandbox sees the packages its restores fetched: read-only for the agent, written only by a restore container.
export const PACKAGES = "/packages";

// A restore call carries the feeds' sign-ins here (base64 JSON of FeedCredential[]), never in the URL.
export const FEED_CREDENTIALS_HEADER = "x-feed-credentials";

// … and the hosts its vault's restores may reach (base64 JSON of string[]).
export const PACKAGE_HOSTS_HEADER = "x-package-hosts";

// Docker labels on a sandbox container: the service finds its own containers, their owner and expiry by them.
export const SANDBOX_LABEL = "powerloom.sandbox";
export const SANDBOX_OWNER_LABEL = "powerloom.owner";
// … and whose service made it (its ownerPrefix; empty for the live stack and for containers from before the label):
// a service's start removes only its own stack's leftovers, never another stack's on the same Docker host.
export const SANDBOX_STACK_LABEL = "powerloom.stack";
export const SANDBOX_EXPIRES_LABEL = "powerloom.expires";

// … and the NuGet packages it adds to projects first (base64 JSON of PackageAddition[]).
export const PACKAGE_ADDITIONS_HEADER = "x-package-additions";

// How long a restore call waits for its answer: the outermost limit of a restore, so the service refuses a restore time
// (SANDBOX_RESTORE_TIMEOUT_MS) it couldn't answer within.
export const RESTORE_CALL_TIMEOUT_MS = 30 * 60_000;
