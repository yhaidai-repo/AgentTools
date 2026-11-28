import type { UpdateStatus } from "./UpdateStatus";

// The answer to Update in the popup; `status` is null when PowerLoom didn't send one (it was unreachable).
export interface UpdateRequestAnswer {
  ok: boolean;
  message: string;
  status: UpdateStatus | null;
}
