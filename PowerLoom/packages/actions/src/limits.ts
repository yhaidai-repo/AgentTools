export const MAX_TIMEOUT_SECONDS = 120;
// The built-in actions one call may ask for, so a looping script can't flood PowerLoom with reads or writes.
export const MAX_INVOKES = 20;
// A result travels on to an agent, and everything printed is held in memory until the call ends.
export const MAX_STDOUT_BYTES = 1024 * 1024;
export const MAX_STDERR_BYTES = 64 * 1024;
export const DEFAULT_MAX_HEAP_MEGABYTES = 256;
// How long a failed call waits for the built-in actions it told to stop.
export const INVOKE_GRACE_MILLISECONDS = 5000;
