// One case of `POST /api/vaults/{vault}/test-cases/save` as the API takes it.
export interface TestCaseDraftBody {
  id: string | null;
  feature: string;
  featureNotes: string[] | null;
  title: string;
  criterion: string;
  source: string;
  steps: string[];
  data: string | null;
  expected: string;
  origin: "agent" | "ado";
  identity: string | null;
  basedOn: string | null;
  changeReason: string | null;
  ran: boolean;
}
