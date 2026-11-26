// A PBI after pbi.update: the fields that changed and the patchable fields as they are now.
export interface UpdatedPbi {
  adoId: number;
  changed: string[];
  branchType: string | null;
  base: string | null;
}
