import type { RecordWorkContext } from "@powerloom/vault";
import type { AgentConfigStore } from "@agenttools/config";
import type { UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import type { ActionAgentRun } from "./ActionAgentRun";
import type { ActionSecrets } from "./ActionSecrets";
import type { HostFolder } from "./HostFolder";
import type { Outcome } from "./Outcome";
import type { PersonApprover } from "./PersonApprover";
import type { PowerLoomPort } from "./PowerLoomPort";
import type { SkillCatalog } from "./SkillCatalog";
import type { SqlGrant } from "./SqlGrant";
import type { TestCaseGrant } from "./TestCaseGrant";
import type { UserActionCatalog } from "./UserActionCatalog";

// What every command runs with. Each caller (the web today, an MCP server later) supplies its own adapters.
export interface ActionContext {
  /** Trusted caller context; MCP supplies its actual session id. */
  recordContext?: RecordWorkContext;
  /** The vault a chat session or an agent run works in; a reader that looks into the docs vaults (ref.read on a fact) stays inside it. */
  sessionVault?: string;
  /** A chat session's vaults: its own and the ones the Other vaults for chats setting allows it, read again at each call.
   *  Absent for an agent run and a user action's built-ins, which keep to `sessionVault`, and for the person on the web. */
  allowedVaults?: () => Promise<readonly string[]>;
  db: PowerLoomDb;
  actor: string; // who acts, for status_history: "human" from the web
  powerloom: PowerLoomPort;
  skills: SkillCatalog;
  /** Where the rendered backlogs of all vaults are mounted (BACKLOG_MOUNT): commands read PBI notes from it. */
  backlogMount: string;
  /** The agent definitions, for the commands that create or change agents; absent where a caller may not (an agent run). */
  agents?: AgentConfigStore;
  /** The runs' usage records and traces (AgentUsage), for the read commands on runs and costs; absent in an agent run. */
  usage?: UsageStore;
  /** The PC folders this caller can read files from (the MCP's vaults and repos mounts), for a file named by its PC path. */
  hostFolders?: HostFolder[];
  /** The names of every tool the host serves this caller besides the commands (the agents' readers: sql_*, logs_read, start_stack, …); failure.report accepts them as PowerLoom's tools. Filled once the session's tools are built. */
  servedTools?: ReadonlySet<string>;
  /** The vaults' user actions, for actions.list; absent where the caller loads none (the web). */
  userActions?: UserActionCatalog;
  /** What a user action's call gets its secrets and redaction values from: the caller's vault's DevHub; absent where it is off. */
  secrets?: ActionSecrets;
  /** Asks the person before an action that needs their yes; absent where nobody can be asked, and then it doesn't run. */
  approver?: PersonApprover;
  /** The SQL connections the caller's grant lets it read; absent where it has none, and then the SQL readers refuse. */
  sql?: SqlGrant;
  /** Azure DevOps Test Cases as the caller's grant reads them; absent where it has none. */
  testCases?: TestCaseGrant;
  /** The agent run that makes the call; absent for a person and a chat. */
  run?: ActionAgentRun;
  /** The same run, set only on a call its agent makes through the action's run form (`Action.inRun`): the action keeps
   *  its run rules for such a call. A built-in a user action's script invokes has none, so it answers as in a chat. */
  callingRun?: ActionAgentRun;
  /** For an endpoint that takes one, in a run only: `<runId>:<tool call id>` for a tool call, with `:<n>` added for the
   *  n-th built-in that call's user action invokes (from 0). No endpoint honours it yet. */
  idempotencyKey?: string;
  /** Set for an action that takes its person's yes itself: it calls this once what it runs has started. */
  takePersonsYes?: () => Promise<Outcome<void>>;
  /** Told when a user action's call goes to its running script: from then on it may reach its hosts. */
  onScriptStarted?: () => void;
  /** Set for a built-in a user action invoked: aborts when that action's call fails, and the built-in stops then, as far as it can. */
  signal?: AbortSignal;
}
