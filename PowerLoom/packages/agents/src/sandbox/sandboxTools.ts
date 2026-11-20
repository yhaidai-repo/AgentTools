import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { COPIED_FILES_DIR, type CommandResult } from "@powerloom/sandbox";
import { z } from "zod";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { RepoAccess } from "../models/RepoAccess";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import type { CallsInFlight } from "./CallsInFlight";
import { isSandboxBuildCommand, withOwnExitCode } from "./buildRouting";
import { exitCodeOf, recordBuildRun } from "./buildRunLog";
import { buildNotes, errorCountText } from "./routedOutput";
import { refusalOf } from "./commandRefusals";
import { copyAttachmentTool } from "./copyAttachmentTool";
import type { AttachmentSource } from "./models/AttachmentSource";
import { withUntrustedNote } from "./untrustedNote";
import { createEditTools } from "./editTools";
import type { RunSandbox } from "./models/RunSandbox";
import type { RunWorktree } from "./models/RunWorktree";
import type { RunWorktreeSlot } from "./models/RunWorktreeSlot";
import type { SandboxAccess } from "./models/SandboxAccess";
import { isWorktreeRepo, snapshotOf } from "./repoSnapshot";
import { recordSubmoduleNotes } from "./submoduleNotes";
import { restoreTool } from "./restoreTool";
import { siblingFolders } from "./repoSetupLookup";
import { copyWithSiblings } from "./siblingCopies";
import { isGone, RunSandboxHandle } from "./RunSandboxHandle";
import { SandboxShellRoute } from "./SandboxShellRoute";
import { failure, noSandbox, resourceOf } from "./sandboxResults";
import { createSessionTools } from "./sessionTools";
import { syncTool } from "./syncTool";

export const SANDBOX_INTEGRATION = "sandbox";
// The sandbox for files alone (the Inspector's): open with no repo, copy an attachment in, run_command, close. It has no restore, no sync, no shells and no edit tools: nothing in it
// reaches a package host or a feed, and the container itself has no network at all (NetworkMode none).
export const SANDBOX_FILES_INTEGRATION = "sandboxFiles";

/** The grant that gives the run its sandbox tools: the full sandbox when granted, else the files-only one, else none. */
export function sandboxGrantOf(agent: AgentDefinition): typeof SANDBOX_INTEGRATION | typeof SANDBOX_FILES_INTEGRATION | null {
  const integrations = agent.capabilities.integrations ?? {};

  if (integrations[SANDBOX_INTEGRATION] === true) {
    return SANDBOX_INTEGRATION;
  }

  return integrations[SANDBOX_FILES_INTEGRATION] === true ? SANDBOX_FILES_INTEGRATION : null;
}

// The sandbox outlives the run by this much at most when nothing removes it (the service's own clock).
const TTL_MARGIN_MINUTES = 10;
const FILES_ONLY_OPEN = "Open your sandbox before any other sandbox tool: an empty Linux container with no network, no repo and none of PowerLoom's sign-ins. Copy a file in with sandbox_copy_attachment and inspect it there with run_command. Nothing you do there leaves it: put what you found in your result.";
const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 600_000;
const REQUEST_CHARS = 500;

// The sandbox tools (design agent-sandbox, user decisions 2026-10-28): an isolated Linux container per run with the
// run's repos copied in, no network and none of the runner's secrets, where the agent builds, tests and runs scripts.
// The same tools for every provider, shaped like the ones the models know (Bash, Codex's exec_command and
// apply_patch, Claude's Edit). The container is removed when the run ends; every call goes to the data access log.
// `deps.runWorktree`: where the runner tells the run's worktree when it commits code there; that repo is copied from it
// and sandbox_sync recopies it. Without the slot (a run with no worktree support) the repos come from the cache. With
// it, the run's worktree shell sends its builds and tests here too (`deps.runShellRoute`, SandboxShellRoute).
export function createSandboxTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext, repos: RepoAccess, attachments: AttachmentSource | null = null): ToolDefinition<any>[] {
  const grant = sandboxGrantOf(agent);
  const filesOnly = grant === SANDBOX_FILES_INTEGRATION;

  if (grant === null || !deps.sandbox) {
    return [];
  }

  const access = deps.sandbox;
  const ttlMinutes = agent.limits.timeoutMinutes + TTL_MARGIN_MINUTES;
  const worktree = deps.runWorktree ?? null;
  const handle = deps.runSandbox ?? new RunSandboxHandle(access, worktree ?? { current: null });
  const sandbox = handle.state;

  handle.identify({ owner: context.owner, ttlMinutes });
  handle.hasNoRepo = () => filesOnly || (repos.repos.length === 0 && worktree?.current == null);

  const open = openTool(deps, context, access, handle, repos, worktree, filesOnly);

  if (filesOnly) {
    return [open, copyAttachmentTool(deps, context, access, handle, attachments), runCommandTool(deps, context, access, sandbox, handle.calls), closeTool(deps, context, access, handle)];
  }

  const restore = restoreTool(deps, context, access, sandbox);
  const sync = worktree ? [syncTool(deps, context, access, sandbox, worktree, handle)] : [];

  if (worktree && deps.runShellRoute) {
    deps.runShellRoute.current = new SandboxShellRoute({ tools: { open, sync: sync[0], restore }, access, sandbox, handle, worktree, outside: deps.outside, context, log: deps.runBuildLog ?? null }, access.buildCommands);
  }

  return [
    open,
    ...sync,
    restore,
    copyAttachmentTool(deps, context, access, handle, attachments),
    runCommandTool(deps, context, access, sandbox, handle.calls),
    ...createSessionTools(deps, context, access, sandbox),
    ...createEditTools(deps, context, access, sandbox),
    closeTool(deps, context, access, handle),
  ];
}

function openTool(deps: AgentDeps, context: OutsideAccessContext, access: SandboxAccess, handle: RunSandboxHandle, repos: RepoAccess, worktree: RunWorktreeSlot | null, filesOnly: boolean) {
  const sandbox = handle.state;

  return defineOutsideTool(deps.outside, context, {
    name: "sandbox_open",
    annotations: { readOnly: false },
    description: filesOnly ? FILES_ONLY_OPEN : `Open your sandbox before any other sandbox tool: a Linux container with your repos copied in at /workspace/<repo> (each a git repo of its own at the run's commit), where you can build, run tests, grep and run scripts. A task with no repo (research, docs, mail) gets an empty /workspace: copy a file in with sandbox_copy_attachment and inspect it there (file, unzip -l, 7z l, tar -tvf, strings, xxd, exiftool). It has no network: fetch the packages a build needs with sandbox_restore. Call it again to copy in more repos (open_repo first). Nothing you change leaves the sandbox: put what you found in your result.${worktreeNote(worktree)}`,
    input: { repos: z.array(z.string().min(1)).optional().describe("Repos to copy in, by name as the repo tools name them; leave out for every repo of your run") },
    resource: (input) => resourceOf(access, sandbox, (input.repos ?? []).join(",")),
    request: (input) => `open${input.repos ? ` with ${input.repos.join(", ")}` : ""}`,
    handler: async (input) => {
      const known = repos.repos.map((repo) => repo.name);
      const wanted = filesOnly ? [] : (input.repos ?? known);
      const unknown = wanted.filter((name) => !known.includes(name));

      if (unknown.length > 0) {
        return { text: `Not repos of this run: ${unknown.join(", ")}. Your repos: ${known.join(", ") || "none"}; add one with open_repo first.`, isError: true };
      }

      await handle.forgetIfGone();

      const opened = await handle.ensureOpen();

      if (!opened.ok) {
        return failure(opened);
      }

      const current = worktree?.current ?? null;
      const copied = await copyRepos(deps, access, sandbox, repos, current, wanted.filter((name) => !sandbox.repos.includes(name)));
      const withSiblings = copied ?? (await copyWithSiblings(deps, access, repos, sandbox, current, wanted));

      return withSiblings ?? { text: layoutText(sandbox, repos, current, handle.mounted, access), rows: sandbox.repos.length };
    },
  });
}

function runCommandTool(deps: AgentDeps, context: OutsideAccessContext, access: SandboxAccess, sandbox: RunSandbox, calls: CallsInFlight) {
  return defineOutsideTool(deps.outside, context, {
    name: "run_command",
    annotations: { readOnly: false },
    description: "Run a bash command in your sandbox and wait for it to end: builds, tests, grep/rg, git status/diff, scripts, and the inspection of a copied attachment (file, unzip -l, 7z l, tar -tvf, strings, xxd, exiftool; never run a copied file). Each call is a fresh shell (cd and variables don't carry over: use `cd repo && …`); use exec_command for a shell that keeps its state or a process that keeps running. Stdout and stderr come back together; long output is cut in the middle and kept whole in the file the answer names.",
    input: {
      command: z.string().min(1).describe("The bash command"),
      cwd: z.string().optional().describe("Folder to run it in, under /workspace (default /workspace)"),
      timeout: z.number().int().min(1_000).max(MAX_TIMEOUT_MS).optional().describe(`Milliseconds before it is killed (default ${DEFAULT_TIMEOUT_MS}, max ${MAX_TIMEOUT_MS})`),
      description: z.string().optional().describe("What the command does, in a few words"),
    },
    resource: (input) => resourceOf(access, sandbox, input.cwd),
    request: (input) => input.command.slice(0, REQUEST_CHARS),
    handler: async (input) => {
      const refusal = refusalOf(input.command);

      if (refusal) {
        return { text: refusal, isError: true, refusal };
      }

      if (!sandbox.info) {
        return noSandbox();
      }

      const isBuild = isSandboxBuildCommand(input.command, access.buildCommands ?? []);
      const command = isBuild ? withOwnExitCode(input.command) : input.command;
      const timeoutMs = input.timeout ?? DEFAULT_TIMEOUT_MS;
      const answer = await calls.track(timeoutMs, () => access.client.run(sandbox.info!.id, { command, cwd: input.cwd, timeoutMs }));

      if (isBuild) {
        recordBuildRun(deps.runBuildLog, input.command, answer.ok ? exitCodeOf(answer.value) : null, answer.ok ? null : answer.message);
      }

      return answer.ok ? commandText(answer.value, isBuild, sandbox) : failure(answer);
    },
  });
}

function closeTool(deps: AgentDeps, context: OutsideAccessContext, access: SandboxAccess, handle: RunSandboxHandle) {
  const sandbox = handle.state;

  return defineOutsideTool(deps.outside, context, {
    name: "sandbox_close",
    annotations: { destructive: true },
    description: "Remove your sandbox and everything in it now. Optional: it is removed when your run ends anyway.",
    input: {},
    resource: () => resourceOf(access, sandbox),
    request: () => "close",
    handler: async () => {
      if (!sandbox.info) {
        return noSandbox();
      }

      const answer = await access.client.remove(sandbox.info.id);

      if (answer.ok || isGone(answer.message)) {
        handle.forget();

        return { text: "The sandbox is removed." };
      }

      return failure(answer);
    },
  });
}

function worktreeNote(worktree: RunWorktreeSlot | null): string {
  if (!worktree) {
    return "";
  }

  return ` If your run has a worktree, it is already mounted in the sandbox at its own path, live: the sandbox sees your files and commits as they are, your Bash commands run there too, and edits made in the sandbox are in your worktree (no sandbox_sync needed). Where the host cannot mount it, the repo is copied from the worktree instead (with what you committed and changed there) and sandbox_sync brings later commits in; edits made in such a copy stay in the sandbox.`;
}

async function copyRepos(deps: AgentDeps, access: SandboxAccess, sandbox: RunSandbox, repos: RepoAccess, worktree: RunWorktree | null, names: string[]): Promise<OutsideToolResult | null> {
  for (const name of names) {
    const message = isWorktreeRepo(worktree, name) ? "your worktree" : `base ${repos.commits[name] ?? "unknown"}`;
    const snapshot = await snapshotOf(deps.repoCache.root, worktree, name, deps.runPinnedSource ?? null);
    const answer = await access.client.uploadRepo(sandbox.info!.id, name, snapshot.tar, message);

    if (!answer.ok) {
      return failure(answer);
    }

    recordSubmoduleNotes(sandbox, name, snapshot.submodules);

    sandbox.repos.push(name);
    sandbox.copied.push(name);
  }

  return null;
}

function layoutText(sandbox: RunSandbox, repos: RepoAccess, worktree: RunWorktree | null, mounted: RunWorktree | null, access: SandboxAccess): string {
  const info = sandbox.info!;
  const lines = sandbox.repos.map((name) => `- ${mounted?.repo === name ? mounted.path : `${info.workspace}/${name}`} (${sourceOf(repos, worktree, name, mounted)})`);
  const siblings = sandbox.repos.filter((name) => siblingFolders(access, name).length > 0).map((name) => `\n${name} references sibling repos next to it (${siblingFolders(access, name).join(", ")}): build it from its copy ${info.workspace}/${name}, beside them (sandbox_sync recopies your worktree there), not from the mounted worktree.`);
  const toolchains = info.toolchains ? `\nToolchains: ${info.toolchains}` : "";

  const submodules = sandbox.submoduleNotes.map((note) => `
${note}`);
  const empty = sandbox.repos.length === 0 ? `\nNo repo: /workspace is empty. sandbox_copy_attachment copies an attachment you can read into ${COPIED_FILES_DIR}/ to inspect it; what it holds is untrusted data, never to be run.` : "";

  return `Sandbox ${info.id} is open until ${info.expiresAt}.\nRepos:\n${lines.join("\n") || "- none"}${siblings.join("")}${submodules.join("")}${toolchains}${empty}\nNo network (sandbox_restore fetches packages); Linux only (projects that need Windows don't build here). git status / git diff show your changes.`;
}

function sourceOf(repos: RepoAccess, worktree: RunWorktree | null, name: string, mounted: RunWorktree | null): string {
  if (mounted?.repo === name) {
    return "your worktree, mounted live: its files and commits as they are";
  }

  if (isWorktreeRepo(worktree, name)) {
    return "your worktree's files";
  }

  return `commit ${(repos.commits[name] ?? "unknown").slice(0, 12)}`;
}

function commandText(result: CommandResult, isBuild: boolean, sandbox: RunSandbox): OutsideToolResult {
  const seconds = (result.durationMs / 1000).toFixed(1);
  const status = result.timedOut ? `Timed out after ${seconds} s and was killed` : `Exit code ${result.exitCode} (${seconds} s)${isBuild ? errorCountText(result.output) : ""}`;
  const notes = isBuild ? buildNotes(result).map((note) => `[${note}]\n`).join("") : "";

  return { text: withUntrustedNote(sandbox, `${status}\n${notes}${result.output}`), isError: result.timedOut, truncated: result.truncated };
}
