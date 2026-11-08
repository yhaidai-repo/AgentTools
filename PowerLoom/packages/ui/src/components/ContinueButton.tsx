"use client";

import type { ChatTarget } from "@powerloom/core";
import type { ListChats } from "../models/ListChats";
import type { OpenChat } from "../models/OpenChat";
import { ChatMenu } from "./ChatMenu";
import { ChatOutcome } from "./ChatOutcome";
import { Dropdown } from "./Dropdown";
import { useOpenChat } from "./useOpenChat";

// "Continue with <agent>" (or "Configure with <agent>"): the button opens a new chat in the configured agent app; for
// a PBI or item the arrow beside it also offers an existing chat. Disabled with the reason while no chat can open.
// `openChat` and `listChats` are the app's server actions.
export function ContinueButton({ target, label, problem, verb, openChat, listChats }: { target: ChatTarget; label: string; problem: string | null; verb: string; openChat: OpenChat; listChats: ListChats }) {
  const launch = useOpenChat(openChat);
  const { open, isPending } = launch;
  const canPick = target.kind !== "vault" && target.kind !== "import" && problem === null;

  const main = <button type="button" onClick={() => { launch.reset(); void open(target); }} disabled={isPending || problem !== null} title={problem ?? undefined}>{isPending ? "Opening…" : `${verb} with ${label}`}</button>;

  return (
    <span className="actions">
      {canPick ? (
        <span className="split-button">
          {main}
          <Dropdown label="More ways to continue" align="right" trigger={null}>
            {(close) => <ChatMenu target={target} launch={launch} close={close} listChats={listChats} />}
          </Dropdown>
        </span>
      ) : main}
      <ChatOutcome launch={launch} problem={problem} />
    </span>
  );
}
