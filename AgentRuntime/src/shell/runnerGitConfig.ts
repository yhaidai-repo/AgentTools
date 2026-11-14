// git runs a program for a hook, a file-system monitor, a credential or signing helper, an ssh command or an askpass, each
// named in a config file the agent's own git can write (the repo's shared config is one). Git settings given on the
// command line or in GIT_CONFIG_* beat every config file, so these settings keep such a program from being run, whatever
// the files say. A command line `-c` beats GIT_CONFIG_* again; the runner's own git never takes one from an agent, whose commands run in its sandbox.

/** `/dev/null` is not a folder: git finds no hook in it, and nobody can create, change or move it (an empty folder in the
 *  temp folder could be changed by the agent's own shell, and a hook slipped in before git looked). */
export const NO_HOOKS_PATH = "/dev/null";

/** The `-c` settings of every git call of the runner. `core.sshCommand=ssh` is git's own default, `credential.helper=`
 *  ends the helper list, and the repo's own `http.extraHeader` sign-in is unaffected. */
export const RUNNER_GIT_CONFIG: readonly string[] = [
  `core.hooksPath=${NO_HOOKS_PATH}`,
  // A folder with no .git is not searched for a bare repo (HEAD, config, objects and refs written there by a run).
  "safe.bareRepository=explicit",
  "core.fsmonitor=false",
  "core.sshCommand=ssh",
  "core.askPass=",
  "credential.helper=",
  "commit.gpgSign=false",
  "log.showSignature=false",
  // The program that checks or makes a signature is named per format: openpgp (gpg.program), x509 and ssh.
  "gpg.program=false",
  "gpg.x509.program=false",
  "gpg.ssh.program=false",
  // A promisor remote or a url rewrite in a planted config could name an `ext::` command.
  "protocol.ext.allow=never",
  // A gitlink in a worktree names a folder with a `.git` the agent wrote: diff and status must not run git inside it.
  "diff.ignoreSubmodules=all",
  "submodule.recurse=false",
];

/** Arguments that keep a diff, log or show from running a program named in config or attributes (textconv, external diff, a
 *  signature check). */
export const NO_DIFF_PROGRAMS: readonly string[] = ["--no-textconv", "--no-ext-diff", "--no-show-signature"];
