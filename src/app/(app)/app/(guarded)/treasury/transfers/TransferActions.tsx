"use client";

import { ActionPanel } from "../../ActionPanel";
import type { ActionSpec } from "../../ActionPanel";
import { actOnTransferAction, requestTransferReversalAction } from "./actions";

export type TransferActionKind = "review" | "sendBack" | "reject" | "cancel" | "reverse";
export type TransferActionSpec = ActionSpec<TransferActionKind>;

type Props = {
  id: string;
  specs: TransferActionSpec[];
  summary: string;
};

export function TransferActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestTransferReversalAction({ id, reason: reason ?? "" })
          : actOnTransferAction({ id, action, ...(reason ? { reason } : {}) })
      }
    />
  );
}
