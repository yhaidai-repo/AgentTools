import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shellEnvironment } from "./shellEnvironment";

const RUNNER_ENV = {
  PATH: "/usr/bin",
  LANG: "C.UTF-8",
  LC_ALL: "C.UTF-8",
  TERM: "xterm",
  HOME: "/root",
  DATABASE_URL: "postgres://user:password@db/app",
  CLAUDE_CODE_OAUTH_TOKEN: "oauth-token",
  ANTHROPIC_API_KEY: "api-key",
  SANDBOX_TOKEN: "sandbox-token",
  BROWSER_TOKEN: "browser-token",
  CONFLUENCE_API_TOKEN: "confluence-token",
  POSTGRES_PASSWORD: "password",
  SESSION_SECRET: "secret",
  NODE_OPTIONS: "--no-network-family-autoselection",
  GSD_CORE_DIR: "/repos/gsd-core",
  CLAUDE_CONFIG_DIR: "/agent-sessions",
};
const RUN_ENV = { GIT_AUTHOR_NAME: "Ada User", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada User", GIT_COMMITTER_EMAIL: "ada@example.test" };

function build(runnerEnv: NodeJS.ProcessEnv = RUNNER_ENV, runEnv: Record<string, string> = RUN_ENV) {
  return shellEnvironment(runnerEnv, runEnv, "/tmp/run-home", "/tmp");
}

describe("shellEnvironment", () => {
  it("carries no variable of the runner but the language, terminal and time zone settings", () => {
    const env = build();

    assert.equal(env.LANG, "C.UTF-8");
    assert.equal(env.LC_ALL, "C.UTF-8");
    assert.equal(env.TERM, "xterm");
    assert.equal(env.NODE_OPTIONS, "--no-network-family-autoselection");

    for (const secret of ["DATABASE_URL", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "SANDBOX_TOKEN", "BROWSER_TOKEN", "CONFLUENCE_API_TOKEN", "POSTGRES_PASSWORD", "SESSION_SECRET", "GSD_CORE_DIR", "CLAUDE_CONFIG_DIR"]) {
      assert.equal(env[secret], undefined, secret);
    }
  });

  it("gives the shell the run's own temp folder as its home and temp folder, never the runner's", () => {
    const env = build();

    assert.equal(env.HOME, "/tmp/run-home");
    assert.equal(env.USERPROFILE, "/tmp/run-home");
    assert.equal(env.TMPDIR, "/tmp");
    assert.equal(env.TMP, "/tmp");
    assert.equal(env.TEMP, "/tmp");
  });

  it("never asks for a git credential or a terminal", () => {
    assert.equal(build().GIT_TERMINAL_PROMPT, "0");
    assert.equal(build({}).TERM, "dumb");
  });

  it("passes on the run's commit identity and GSD's variables, and nothing else of the run's", () => {
    const env = build(RUNNER_ENV, { ...RUN_ENV, GSD_HOME: "/gsd", EXTRA_TOKEN: "leak", OPENAI_API_KEY: "leak" });

    assert.equal(env.GIT_AUTHOR_NAME, "Ada User");
    assert.equal(env.GIT_COMMITTER_EMAIL, "ada@example.test");
    assert.equal(env.GSD_HOME, "/gsd");
    assert.equal(env.EXTRA_TOKEN, undefined);
    assert.equal(env.OPENAI_API_KEY, undefined);
  });

  it("turns git's hooks and file-system monitor off and its bare-repository discovery to explicit, through git's config variables", () => {
    const env = build();
    const settings = Array.from({ length: Number(env.GIT_CONFIG_COUNT) }, (_, index) => [env[`GIT_CONFIG_KEY_${index}`], env[`GIT_CONFIG_VALUE_${index}`]]);

    assert.equal(env.GIT_CONFIG_COUNT, "5");
    assert.deepEqual(settings.find(([key]) => key === "safe.bareRepository"), ["safe.bareRepository", "explicit"]);
    assert.deepEqual(settings.find(([key]) => key === "core.hooksPath"), ["core.hooksPath", "/dev/null"]);
    assert.deepEqual(settings.find(([key]) => key === "core.fsmonitor"), ["core.fsmonitor", "false"]);
    assert.deepEqual(settings.find(([key]) => key === "diff.ignoreSubmodules"), ["diff.ignoreSubmodules", "all"]);
    assert.deepEqual(settings.find(([key]) => key === "submodule.recurse"), ["submodule.recurse", "false"]);
  });
});
