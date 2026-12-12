import { Dropdown } from "../../components/Dropdown";
import type { PbiPageActions } from "../../models/PbiPageActions";
import { ClosePbiButton } from "./ClosePbiButton";
import { DeletePbiButton } from "./DeletePbiButton";

interface MoreActionsProps {
  adoId: number;
  closedByUser: boolean;
  isClosed: boolean;
  hasAdo: boolean;
  actions: Pick<PbiPageActions, "close" | "reopen" | "deletePbi">;
}

// The header's ⋯ menu (user decision 2026-10-18): the rare and the destructive actions, out of the way of Start.
export function MoreActions({ adoId, closedByUser, isClosed, hasAdo, actions }: MoreActionsProps) {
  return (
    <Dropdown label="More actions" align="right" pill trigger={<span aria-hidden="true">⋯</span>}>
      <ClosePbiButton adoId={adoId} closedByUser={closedByUser} isClosed={isClosed} hasAdo={hasAdo} close={actions.close} reopen={actions.reopen} inMenu />
      <div className="menu-sep" />
      <DeletePbiButton adoId={adoId} hasAdo={hasAdo} deletePbi={actions.deletePbi} inMenu />
    </Dropdown>
  );
}
