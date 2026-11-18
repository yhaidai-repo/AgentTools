import { commitRunOutputs } from "./commitRunOutputs";

// Refinement's recommendation replaces the PBI's skills only until the user saved a list; PowerLoom decides and answers
// whether it did.
export async function recommendPbiSkills(powerloomUrl: string, adoId: number, skills: { name: string; reason: string }[], fetcher?: typeof fetch): Promise<boolean> {
  const committed = await commitRunOutputs(powerloomUrl, 0, null, [{ kind: "pbi-skills", payload: { adoId, skills: skills.map(({ name, reason }) => ({ name, reason })) } }], fetcher);

  return (committed.results[0] as { saved: boolean }).saved;
}
