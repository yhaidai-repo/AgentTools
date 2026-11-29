import type { AgentDefinition } from "@agenttools/config";
import type { SkillInfo } from "@agenttools/runtime";
import { AUTO_FLOW_GRANT, CAN_ASSIGN_GRANT, CAN_START_AGENTS_GRANT, EVERY_AGENT, JOINT_GRANT_SEPARATOR, NOT_ONLY_GRANTED_GRANT, ONLY_GRANTED_INTEGRATION, SKILLS_GRANT, WEB_ACCESS_GRANT, type CatalogTool, type OfferedTool } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../../agentDefaults";
import { createSessionTools } from "../../agentSessions/sessionTools";
import { CHAT_AGENT_ID } from "../../chat/models/ChatPrincipal";
import { createResolveItemTool } from "../../coordinator/resolveItemTool";
import { FIX_TASK_TYPE } from "../../fix/fixTaskType";
import { AGENT_SESSION_SOURCE, AUTO_COORDINATION_SOURCE, offeredTools } from "../toolSources";
import type { GrantedOffer } from "../models/GrantedOffer";
import type { GrantSwitch } from "../models/GrantSwitch";
import { chatOffersOf, defaultAgent, runToolsetOf, webDocumentTools } from "./everyTool";
import { anything, depsOf, integrationKeys } from "./standIns";

// Every tool PowerLoom has, with what gives it to an agent and to a chat: the tool definitions are built with stand-in
// services, once with nothing granted (what everyone has) and once per switch of an agent's Config (what that switch
// adds), so a grant is found from the toolset itself and never listed by hand. A run of each kind of task whose toolset
// differs is built.
const RUN_KINDS = ["planning", FIX_TASK_TYPE];

const LOADED_SKILLS: SkillInfo[] = [{ name: "csv-export", description: "Export CSV", body: "# CSV export" }];

/** Every tool a run or a chat can be given, by name, with the grants that give a run, and a chat, the tool. */
export async function catalogTools(): Promise<CatalogTool[]> {
  const tools = new Map<string, CatalogTool>();

  (await runOffers()).forEach((offer) => addOffer(tools, offer, "grants"));
  (await chatOffers()).forEach((offer) => addOffer(tools, offer, "chatGrants"));

  return [...tools.values()].sort((left, right) => left.name.localeCompare(right.name));
}

async function runOffers(): Promise<GrantedOffer[]> {
  const agent = nothingGranted(defaultAgent("planning"));
  const everyAgent = await offeredToRun(agent, []);
  const kept = new Set((await offeredToRun(withIntegration(agent, ONLY_GRANTED_INTEGRATION), [])).map((tool) => tool.name));
  const offers: GrantedOffer[] = [{ grant: null, tools: everyAgent.filter((tool) => kept.has(tool.name)) }, { grant: NOT_ONLY_GRANTED_GRANT, tools: everyAgent.filter((tool) => !kept.has(tool.name)) }];
  const known = new Set(everyAgent.map((tool) => tool.name));

  for (const { grant, agent: granted, skills } of runSwitches()) {
    offers.push({ grant, tools: (await offeredToRun(granted, skills)).filter((tool) => !known.has(tool.name)) });
  }

  const alone = [...offers, ...extraRunOffers()];

  return [...alone, ...(await jointOffers(agent, (granted) => offeredToRun(granted, []), namesOf(alone)))];
}

function namesOf(offers: GrantedOffer[]): Set<string> {
  return new Set(offers.flatMap((offer) => offer.tools.map((tool) => tool.name)));
}

// What a run of each kind is offered, built one after the other: the stand-ins share state.
async function offeredToRun(agent: AgentDefinition, skills: SkillInfo[]): Promise<OfferedTool[]> {
  const offers: OfferedTool[] = [];

  for (const kind of RUN_KINDS) {
    offers.push(...(await runToolsetOf(agent, kind, {}, depsOf(), skills)).offered);
  }

  return firstOfEach(offers);
}

function firstOfEach(tools: OfferedTool[]): OfferedTool[] {
  return [...new Map([...tools].reverse().map((tool) => [tool.name, tool])).values()].reverse();
}

function runSwitches(): GrantSwitch[] {
  const agent = nothingGranted(defaultAgent("planning"));

  return [...integrationSwitches(agent), { grant: CAN_ASSIGN_GRANT, agent: { ...agent, canAssign: ["research"] }, skills: [] }, { grant: SKILLS_GRANT, agent, skills: LOADED_SKILLS }];
}

function integrationSwitches(agent: AgentDefinition): GrantSwitch[] {
  return [...new Set(integrationKeys())].map((key) => ({ grant: key, agent: withIntegration(agent, key), skills: [] }));
}

async function chatOffers(): Promise<GrantedOffer[]> {
  const agent = nothingGranted(defaultAgent(CHAT_AGENT_ID));
  const everyone = chatOffersOf(agent);
  const known = new Set(everyone.map((tool) => tool.name));
  const switched = integrationSwitches(agent).map(({ grant, agent: granted }) => ({ grant, tools: chatOffersOf(granted).filter((tool) => !known.has(tool.name)) }));
  const alone = [{ grant: null, tools: everyone }, ...switched];

  return [...alone, ...(await jointOffers(agent, async (granted) => chatOffersOf(granted), namesOf(alone)))];
}

// A tool that needs two switches together (the Mongo seed) shows with all of them on, and goes with each switch whose
// removal takes it away.
async function jointOffers(agent: AgentDefinition, offersOf: (granted: AgentDefinition) => Promise<OfferedTool[]>, known: ReadonlySet<string>): Promise<GrantedOffer[]> {
  const joint = (await offersOf(withEveryIntegration(agent, null))).filter((tool) => !known.has(tool.name));

  if (joint.length === 0) {
    return [];
  }

  const without = await namesWithoutEach(agent, offersOf);

  return joint.map((tool) => ({ grant: without.filter(({ names }) => !names.has(tool.name)).map(({ key }) => key).sort().join(JOINT_GRANT_SEPARATOR), tools: [tool] }));
}

// Built one after the other: the stand-ins share state.
async function namesWithoutEach(agent: AgentDefinition, offersOf: (granted: AgentDefinition) => Promise<OfferedTool[]>): Promise<{ key: string; names: Set<string> }[]> {
  const without: { key: string; names: Set<string> }[] = [];

  for (const key of [...new Set(integrationKeys())].filter((other) => other !== ONLY_GRANTED_INTEGRATION)) {
    without.push({ key, names: new Set((await offersOf(withEveryIntegration(agent, key))).map((tool) => tool.name)) });
  }

  return without;
}

function withEveryIntegration(agent: AgentDefinition, except: string | null): AgentDefinition {
  const keys = integrationKeys().filter((key) => key !== ONLY_GRANTED_INTEGRATION && key !== except);

  return { ...agent, capabilities: { ...agent.capabilities, integrations: Object.fromEntries(keys.map((key) => [key, true])) } };
}

function nothingGranted(agent: AgentDefinition): AgentDefinition {
  const specs = new Map(AGENT_DEFAULTS.flatMap((other) => other.integrationSpecs ?? []).map((spec) => [spec.key, spec]));

  return { ...agent, canAssign: [], canStartAgents: [], skills: [], integrationSpecs: [...specs.values()], capabilities: { ...agent.capabilities, integrations: {} } };
}

function withIntegration(agent: AgentDefinition, key: string): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { [key]: true } } };
}

// The tools a run gets only in a situation its toolset isn't built for here: while its PBI has unread web pages, with
// agents it may start, or as the entry of an Auto flow.
function extraRunOffers(): GrantedOffer[] {
  const worker = { id: "planning", label: "Planning", description: "Plans." };

  return [
    { grant: [WEB_ACCESS_GRANT, NOT_ONLY_GRANTED_GRANT].join(JOINT_GRANT_SEPARATOR), tools: offeredTools([{ source: EVERY_AGENT, tools: webDocumentTools() }]) },
    { grant: CAN_START_AGENTS_GRANT, tools: offeredTools([{ source: AGENT_SESSION_SOURCE, tools: createSessionTools(anything(), [worker]) }]) },
    { grant: AUTO_FLOW_GRANT, tools: offeredTools([{ source: AUTO_COORDINATION_SOURCE, tools: [createResolveItemTool(anything())] }]) },
  ];
}

// A tool seen first in the runs' offers keeps their source, summary and parameters.
function addOffer(tools: Map<string, CatalogTool>, offer: GrantedOffer, givenTo: "grants" | "chatGrants"): void {
  for (const tool of offer.tools) {
    const known = tools.get(tool.name) ?? { ...definedTool(tool), grants: null, chatGrants: null };

    tools.set(tool.name, { ...known, [givenTo]: mergedGrants(known[givenTo], grantsOf(offer)) });
  }
}

// No grant at all is the tools everyone has.
function grantsOf(offer: GrantedOffer): string[] {
  return offer.grant === null ? [] : [offer.grant];
}

// Having no grant to need takes in the others.
function mergedGrants(known: string[] | null, added: string[]): string[] {
  if (known === null) {
    return added;
  }

  return known.length === 0 || added.length === 0 ? [] : [...new Set([...known, ...added])].sort();
}

function definedTool({ name, summary, source, parameters, annotations }: OfferedTool): OfferedTool {
  return { name, summary, source, ...(parameters ? { parameters } : {}), ...(annotations ? { annotations: hintsOf(annotations) } : {}) };
}

function hintsOf({ readOnly, destructive }: NonNullable<OfferedTool["annotations"]>): NonNullable<OfferedTool["annotations"]> {
  return { ...(readOnly === undefined ? {} : { readOnly }), ...(destructive === undefined ? {} : { destructive }) };
}
