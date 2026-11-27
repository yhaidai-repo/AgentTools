import { defineAction, z, type ActionScriptContext, type Outcome } from "@powerloom/action-sdk";

// pbi.list answers at most 200 rows; searching for the whole id leaves only the few PBIs whose id or title holds it.
const MOST_ROWS = 200;

const pbiList = z.object({
  pbis: z.array(z.object({ adoId: z.number(), title: z.string(), pipelineStatus: z.string() })),
});

async function echoPbi(context: ActionScriptContext, id: number): Promise<Outcome<unknown>> {
  // No vault in the input: PowerLoom sets the action's own.
  const listed = await context.call("pbi.list", { search: String(id), limit: MOST_ROWS });

  if (!listed.ok) {
    return listed;
  }

  return pbiAmong(pbiList.parse(listed.value).pbis, id);
}

function pbiAmong(pbis: z.infer<typeof pbiList>["pbis"], id: number): Outcome<unknown> {
  const pbi = pbis.find((candidate) => candidate.adoId === id);

  if (!pbi) {
    return { ok: false, error: `This vault has no PBI ${id}.` };
  }

  return { ok: true, value: { id, title: pbi.title, status: pbi.pipelineStatus } };
}

await defineAction({
  input: z.object({ id: z.number().int().positive().describe("The PBI's id, e.g. 38519") }),
  run: (context, { id }) => echoPbi(context, id),
});
