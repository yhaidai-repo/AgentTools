import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { GitCommandError } from "./GitCommandError";
import { isTransientGitFailure, isTransientGitOutput, withGitNetworkRetry } from "./gitNetworkRetry";

const TLS_DROP = "fatal: unable to access 'https://dev.azure.com/org/project/_git/app/': TLS connect error: error:0A000126:SSL routines::unexpected eof while reading";
const NO_RETRY_WAIT = { attempts: 4, firstDelayMs: 0 };

function gitFailure(stderr: string, timedOut = false): GitCommandError {
  return new GitCommandError(`git fetch origin main: exit code 128: ${stderr.slice(0, 500)}`, stderr, timedOut);
}

// A git call that fails with the given stderr, one per try, and answers "done" after them.
function failingThen(stderrs: string[]): { call: () => Promise<string>; tries: () => number } {
  let tries = 0;

  const call = async () => {
    const stderr = stderrs[tries];

    tries += 1;

    if (stderr) {
      throw gitFailure(stderr);
    }

    return "done";
  };

  return { call, tries: () => tries };
}

describe("isTransientGitOutput", () => {
  it("counts a dropped connection, a timeout and a server error as transient", () => {
    const transient = [
      TLS_DROP,
      "fatal: unable to access 'https://dev.azure.com/x/': Recv failure: Connection reset by peer",
      "fatal: unable to access 'https://dev.azure.com/x/': Failed to connect to dev.azure.com port 443 after 21000 ms: Connection timed out",
      "fatal: unable to access 'https://dev.azure.com/x/': The requested URL returned error: 503",
      "error: RPC failed; HTTP 502 curl 22 The requested URL returned error: 502\nfatal: the remote end hung up unexpectedly",
      "fetch-pack: unexpected disconnect while reading sideband packet\nfatal: early EOF",
    ];

    assert.deepEqual(transient.filter((stderr) => !isTransientGitOutput(stderr)), []);
  });

  it("does not count a refusal of the remote or the runner's own timeout", () => {
    const permanent = [
      "fatal: Authentication failed for 'https://dev.azure.com/x/'",
      "fatal: unable to access 'https://dev.azure.com/x/': The requested URL returned error: 404",
      "remote: TF401019: The Git repository with name or identifier app does not exist\nfatal: repository 'https://dev.azure.com/x/' not found",
      "fatal: couldn't find remote ref refs/heads/feature-9",
      "fatal: unable to access 'https://dev.azure.com/x/': SSL certificate problem: unable to get local issuer certificate",
      "error: RPC failed; HTTP 413 curl 22 The requested URL returned error: 413\nsend-pack: unexpected disconnect while reading sideband packet\nfatal: the remote end hung up unexpectedly",
    ];

    assert.deepEqual(permanent.filter(isTransientGitOutput), []);
  });
});

describe("isTransientGitFailure", () => {
  it("judges on all git said, past what the message keeps", () => {
    const progress = "remote: Counting objects: 100% (5000/5000), done.\n".repeat(20);

    assert.ok(isTransientGitFailure(gitFailure(`${progress}${TLS_DROP}`)));
  });

  it("does not count the runner's own timeout or a failure that is no git command", () => {
    assert.equal(isTransientGitFailure(gitFailure(TLS_DROP, true)), false);
    assert.equal(isTransientGitFailure(new Error(TLS_DROP)), false);
  });
});

describe("withGitNetworkRetry", () => {
  let warnings: ReturnType<typeof mock.method>;

  beforeEach(() => {
    mock.restoreAll();
    warnings = mock.method(console, "warn", () => undefined);
  });

  it("tries a transient failure again and answers with the try that worked", async () => {
    const git = failingThen([TLS_DROP, TLS_DROP]);

    const output = await withGitNetworkRetry(git.call, "git fetch", NO_RETRY_WAIT);

    assert.equal(output, "done");
    assert.equal(git.tries(), 3);
    assert.equal(warnings.mock.callCount(), 2);
    assert.match(String(warnings.mock.calls[0].arguments[0]), /git fetch: transient network failure on try 1 of 4/);
  });

  it("fails at once on a failure that is not transient", async () => {
    const git = failingThen(["fatal: Authentication failed for 'https://dev.azure.com/x/'"]);

    await assert.rejects(withGitNetworkRetry(git.call, "git fetch", NO_RETRY_WAIT), /Authentication failed/);
    assert.equal(git.tries(), 1);
    assert.equal(warnings.mock.callCount(), 0);
  });

  it("gives up after the last try and throws its failure", async () => {
    const git = failingThen([TLS_DROP, TLS_DROP, TLS_DROP, `${TLS_DROP} (last)`]);

    await assert.rejects(withGitNetworkRetry(git.call, "git clone", NO_RETRY_WAIT), /unexpected eof while reading \(last\)/);
    assert.equal(git.tries(), 4);
  });

  it("waits twice as long before each later try", async () => {
    const git = failingThen([TLS_DROP, TLS_DROP]);

    const started = Date.now();

    await withGitNetworkRetry(git.call, "git fetch", { attempts: 3, firstDelayMs: 50 });

    assert.ok(Date.now() - started >= 140, "50 ms, then 100 ms");
    assert.equal(git.tries(), 3);
  });
});
